"""THĂM DÒ NHANH theo buổi học: giảng viên hỏi lớp "Bạn đã hiểu bài ở mức nào?" để điều chỉnh cách giảng.
- Bảng polls (thăm dò) và poll_votes (phiếu). Mỗi học viên 1 phiếu/thăm dò, đổi được khi thăm dò còn mở.
- Chỉ giảng viên chủ khóa tạo/sửa/mở/đóng/xóa và xem kết quả. Học viên chỉ bỏ phiếu ở buổi đang hiện cho học viên (lesson.live)
  của khóa đã xuất bản, và chỉ thấy số đếm chung sau khi đã bỏ phiếu.
- Thăm dò ẩn tên: API KHÔNG bao giờ trả tên hay ID người bỏ phiếu (kể cả cho giảng viên), chỉ trả số đếm.
- Gợi ý hành động là luật đơn giản (so khớp từ khóa) đặt trong hàm goi_y_hanh_dong(), sau này thay bằng mô hình thật.
Khác với "quiz nhanh" của bàn học nhóm (study.py, lưu trong bộ nhớ): thăm dò gắn với buổi học và lưu database."""
import unicodedata
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import JSON, Boolean, Integer, String, Text, UniqueConstraint, delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, Session, mapped_column

from . import models as m
from . import access
from .db import Base, get_db

# Mẫu mặc định và giới hạn nhập liệu
DEFAULT_QUESTION = "Bạn đã hiểu bài ở mức nào?"
DEFAULT_OPTIONS = ["Đã hiểu", "Cần thêm ví dụ", "Chưa rõ"]
MIN_OPTIONS, MAX_OPTIONS = 2, 6
MAX_QUESTION_LEN, MAX_OPTION_LEN = 200, 80
now = lambda: datetime.now().strftime("%Y-%m-%d %H:%M")


# ---------- Bảng dữ liệu ----------
# Thăm dò: gắn khóa + buổi; status: nhap (chưa mở) / mo (đang nhận phiếu) / dong (đã đóng).
class Poll(Base):
    __tablename__ = "polls"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    course_id: Mapped[str] = mapped_column(String, index=True)  # không đặt ForeignKey: xóa khóa thì delete_for_courses() dọn thăm dò
    lesson_id: Mapped[str] = mapped_column(String, index=True)
    question: Mapped[str] = mapped_column(Text)
    options: Mapped[list] = mapped_column(JSON, default=list)  # danh sách chuỗi lựa chọn
    anonymous: Mapped[bool] = mapped_column(Boolean, default=True)  # True = ẩn tên người bỏ phiếu
    status: Mapped[str] = mapped_column(String, default="nhap")
    created_by: Mapped[str] = mapped_column(String)
    created_at: Mapped[str] = mapped_column(String)
    opened_at: Mapped[str | None] = mapped_column(String, nullable=True)  # lần mở đầu tiên (để chỉ gửi thông báo một lần)
    closed_at: Mapped[str | None] = mapped_column(String, nullable=True)


# Phiếu: mỗi (poll_id, user_id) chỉ một dòng; đổi phiếu = cập nhật choice.
class PollVote(Base):
    __tablename__ = "poll_votes"
    __table_args__ = (UniqueConstraint("poll_id", "user_id", name="uq_poll_vote"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    poll_id: Mapped[str] = mapped_column(String, index=True)
    user_id: Mapped[str] = mapped_column(String)
    choice: Mapped[int] = mapped_column(Integer)  # chỉ số lựa chọn trong poll.options
    at: Mapped[str] = mapped_column(String)


# ---------- Dữ liệu gửi lên ----------
class PollIn(BaseModel):
    courseId: str
    lessonId: str
    question: str | None = None  # bỏ trống = dùng mẫu mặc định
    options: list[str] | None = None
    anonymous: bool = True  # mặc định ẩn tên (khớp quy tắc riêng tư và form trên web)


class PollPatch(BaseModel):
    question: str | None = None
    options: list[str] | None = None
    anonymous: bool | None = None


class VoteIn(BaseModel):
    choice: int


# ---------- Hàm phụ ----------
def _plain(s: str) -> str:
    """Bỏ dấu, viết thường để so khớp từ khóa tiếng Việt."""
    s = unicodedata.normalize("NFD", s.lower()).replace("đ", "d")
    return "".join(ch for ch in s if unicodedata.category(ch) != "Mn")


def option_kind(text: str) -> str:
    """Phân loại một lựa chọn theo từ khóa: chua-ro (chưa hiểu), vi-du (cần thêm ví dụ), hieu (đã hiểu), khac."""
    p = _plain(text)
    if any(k in p for k in ("chua ro", "chua hieu", "khong hieu", "mo ho", "kho hieu", "bi roi", "lan man")): return "chua-ro"
    if any(k in p for k in ("vi du", "minh hoa", "giai thich them", "them bai tap")): return "vi-du"
    if any(k in p for k in ("da hieu", "hieu roi", "hieu ro", "nam duoc", "ro rang", "de hieu")): return "hieu"
    return "khac"


def goi_y_hanh_dong(options: list[str], counts: list[int], lesson_title: str) -> list[str]:
    """GỢI Ý HÀNH ĐỘNG (luật đơn giản, bản nháp do AI tạo): từ tỉ lệ từng loại lựa chọn đưa ra câu gợi ý ngắn cho giảng viên.
    Giao diện hàm cố định để sau này thay bằng mô hình thật."""
    total = sum(counts)
    if total == 0: return []
    pct = lambda k: round(100 * sum(c for o, c in zip(options, counts) if option_kind(o) == k) / total)
    phan = f"“{lesson_title}”" if lesson_title else "vừa giảng"
    out = []
    if (x := pct("chua-ro")) >= 20: out.append(f"{x}% chưa rõ: cân nhắc giảng lại phần {phan}, chia nhỏ ý chính và hỏi lại lớp.")
    if (x := pct("vi-du")) >= 20: out.append(f"{x}% cần thêm ví dụ: bổ sung 1–2 ví dụ thực tế hoặc bài tập ngắn cho phần {phan}.")
    if (x := pct("hieu")) >= 70 and not out: out.append(f"{x}% đã hiểu: có thể chuyển sang nội dung tiếp theo.")
    if total < 3: out.append("Mới có ít phiếu, kết quả chưa đại diện cho cả lớp.")
    return out


def clean_question(q: str | None) -> str:
    q = (q or "").strip() or DEFAULT_QUESTION
    if len(q) > MAX_QUESTION_LEN: raise HTTPException(400, f"Câu hỏi tối đa {MAX_QUESTION_LEN} ký tự")
    return q


def clean_options(opts: list[str] | None) -> list[str]:
    """Kiểm tra lựa chọn: 2–6 mục, không trống, không trùng, mỗi mục tối đa 80 ký tự."""
    if opts is None: return list(DEFAULT_OPTIONS)
    opts = [o.strip() for o in opts if o and o.strip()]
    if not MIN_OPTIONS <= len(opts) <= MAX_OPTIONS: raise HTTPException(400, f"Cần từ {MIN_OPTIONS} đến {MAX_OPTIONS} lựa chọn")
    if any(len(o) > MAX_OPTION_LEN for o in opts): raise HTTPException(400, f"Mỗi lựa chọn tối đa {MAX_OPTION_LEN} ký tự")
    if len({o.lower() for o in opts}) != len(opts): raise HTTPException(400, "Các lựa chọn không được trùng nhau")
    return opts


def delete_for_courses(db: Session, course_ids: list[str]):
    """Gọi khi xóa khóa học: xóa thăm dò và phiếu của các khóa đó."""
    if not course_ids: return
    pids = select(Poll.id).where(Poll.course_id.in_(course_ids))
    db.execute(delete(PollVote).where(PollVote.poll_id.in_(pids)))
    db.execute(delete(Poll).where(Poll.course_id.in_(course_ids)))


def _counts(db: Session, p: Poll) -> list[int]:
    rows = dict(db.execute(select(PollVote.choice, func.count()).where(PollVote.poll_id == p.id).group_by(PollVote.choice)).all())
    return [rows.get(i, 0) for i in range(len(p.options))]


def _base(p: Poll, lesson: m.Lesson | None, course: m.Course | None) -> dict:
    return dict(id=p.id, courseId=p.course_id, lessonId=p.lesson_id, question=p.question, options=p.options, anonymous=p.anonymous, status=p.status,
                createdAt=p.created_at, openedAt=p.opened_at, closedAt=p.closed_at,
                lessonWeek=lesson.week if lesson else None, lessonTitle=lesson.title if lesson else "", courseCode=course.code if course else "", courseTitle=course.title if course else "")


def s_teacher(db: Session, p: Poll) -> dict:
    """Bản cho giảng viên chủ khóa: số đếm + gợi ý; danh sách người bỏ phiếu CHỈ khi không ẩn tên."""
    lesson, course = db.get(m.Lesson, p.lesson_id), db.get(m.Course, p.course_id)
    counts = _counts(db, p)
    d = _base(p, lesson, course)
    d.update(counts=counts, total=sum(counts), kinds=[option_kind(o) for o in p.options], suggestions=goi_y_hanh_dong(p.options, counts, lesson.title if lesson else ""))
    if not p.anonymous:  # ẩn tên thì tuyệt đối không có khóa "voters" trong JSON
        votes = db.execute(select(PollVote.choice, m.User.name).join(m.User, m.User.id == PollVote.user_id).where(PollVote.poll_id == p.id).order_by(PollVote.at)).all()
        d["voters"] = [dict(name=n, choice=c) for c, n in votes]
    return d


def s_learner(db: Session, p: Poll, user: m.User) -> dict:
    """Bản cho học viên: lựa chọn của mình; số đếm chung chỉ có sau khi đã bỏ phiếu. Không bao giờ có tên người khác."""
    lesson, course = db.get(m.Lesson, p.lesson_id), db.get(m.Course, p.course_id)
    d = _base(p, lesson, course)
    mine = db.scalar(select(PollVote.choice).where(PollVote.poll_id == p.id, PollVote.user_id == user.id))
    d["myChoice"] = mine
    if mine is not None:
        counts = _counts(db, p); d.update(counts=counts, total=sum(counts))
    return d


def build_router(current_user, teacher, own_course, own_lesson, notify) -> APIRouter:
    """Tạo router /api/polls. Hàm phân quyền truyền từ main.py để không import vòng."""
    r = APIRouter(prefix="/api/polls")

    def own_poll(db: Session, pid: str, user: m.User) -> Poll:
        """Thăm dò của khóa do chính giảng viên này phụ trách (giảng viên khác nhận 404, không lộ là có tồn tại)."""
        p = db.get(Poll, pid)
        c = db.get(m.Course, p.course_id) if p else None
        if not p or not c or c.instructor_id != user.id: raise HTTPException(404, "Không tìm thấy thăm dò")
        return p

    def visible_to_learner(db: Session, p: Poll, user: m.User) -> bool:
        """Học viên chỉ thấy thăm dò đã mở/đóng ở buổi đang hiện cho học viên của khóa đã xuất bản, và khi được cấp quyền xem khóa."""
        c, l = db.get(m.Course, p.course_id), db.get(m.Lesson, p.lesson_id)
        return bool(c and l and c.status == "da-xuat-ban" and l.course_id == c.id and l.live is not None and p.status in ("mo", "dong") and access.can_view(db, user, c))

    @r.get("/template")
    def template(user: m.User = Depends(teacher)):
        return dict(question=DEFAULT_QUESTION, options=DEFAULT_OPTIONS, minOptions=MIN_OPTIONS, maxOptions=MAX_OPTIONS, maxQuestionLen=MAX_QUESTION_LEN, maxOptionLen=MAX_OPTION_LEN)

    # DANH SÁCH: giảng viên thấy thăm dò trong các khóa của mình (lọc theo khóa/buổi nếu có); học viên thấy thăm dò của một buổi đang hiện.
    @r.get("")
    def list_polls(lessonId: str | None = None, courseId: str | None = None, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        q = select(Poll).order_by(Poll.created_at.desc(), Poll.id)
        if lessonId: q = q.where(Poll.lesson_id == lessonId)
        if courseId: q = q.where(Poll.course_id == courseId)
        if user.role == "giang-vien":
            q = q.where(Poll.course_id.in_(select(m.Course.id).where(m.Course.instructor_id == user.id)))
            return [s_teacher(db, p) for p in db.scalars(q)]
        if not lessonId: raise HTTPException(400, "Thiếu buổi học")
        return [s_learner(db, p, user) for p in db.scalars(q) if visible_to_learner(db, p, user)]

    @r.get("/{pid}")
    def get_poll(pid: str, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        if user.role == "giang-vien": return s_teacher(db, own_poll(db, pid, user))
        p = db.get(Poll, pid)
        if not p or not visible_to_learner(db, p, user): raise HTTPException(404, "Không tìm thấy thăm dò")
        return s_learner(db, p, user)

    # TẠO: giảng viên chủ khóa tạo thăm dò ở trạng thái nháp (chưa gửi cho học viên).
    @r.post("")
    def create(body: PollIn, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        own_course(db, body.courseId, user)
        l = own_lesson(db, body.lessonId, user)
        if l.course_id != body.courseId: raise HTTPException(400, "Buổi học không thuộc khóa này")
        p = Poll(id="p" + uuid.uuid4().hex[:10], course_id=body.courseId, lesson_id=l.id, question=clean_question(body.question), options=clean_options(body.options),
                 anonymous=bool(body.anonymous), status="nhap", created_by=user.id, created_at=now())
        db.add(p); db.commit()
        return s_teacher(db, p)

    # SỬA: chỉ khi còn nháp (chưa mở lần nào), để không đổi câu hỏi/lựa chọn/ẩn tên sau khi đã có phiếu.
    @r.patch("/{pid}")
    def patch(pid: str, body: PollPatch, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        p = own_poll(db, pid, user)
        if p.status != "nhap" or p.opened_at: raise HTTPException(400, "Chỉ sửa được thăm dò chưa mở")
        if body.question is not None: p.question = clean_question(body.question)
        if body.options is not None: p.options = clean_options(body.options)
        if body.anonymous is not None: p.anonymous = body.anonymous
        db.commit()
        return s_teacher(db, p)

    # MỞ: chỉ ở buổi đang hiện cho học viên của khóa đã xuất bản; lần mở đầu gửi thông báo cho từng học viên.
    @r.post("/{pid}/open")
    def open_poll(pid: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        p = own_poll(db, pid, user)
        c, l = db.get(m.Course, p.course_id), db.get(m.Lesson, p.lesson_id)
        if not c or c.status != "da-xuat-ban" or not l or l.live is None: raise HTTPException(400, "Buổi này chưa hiện cho học viên (cần xuất bản khóa và đăng buổi) nên chưa mở thăm dò được")
        first = p.opened_at is None
        p.status, p.closed_at = "mo", None
        if first:
            p.opened_at = now()
            # Chỉ gửi cho học viên đang được xem khóa (access.py).
            for u in db.scalars(select(m.User).where(m.User.id.in_(access.viewer_ids(db, c)))):
                notify(db, u, f"Thăm dò nhanh ở Buổi {l.week} – {c.code}: {p.question}", f"/hoc/{c.id}/{l.id}?tab=tham-do")
        db.commit()
        return s_teacher(db, p)

    @r.post("/{pid}/close")
    def close_poll(pid: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        p = own_poll(db, pid, user)
        if p.status != "mo": raise HTTPException(400, "Thăm dò không ở trạng thái đang mở")
        p.status, p.closed_at = "dong", now()
        db.commit()
        return s_teacher(db, p)

    @r.delete("/{pid}")
    def remove(pid: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        p = own_poll(db, pid, user)
        db.execute(delete(PollVote).where(PollVote.poll_id == p.id))
        db.delete(p); db.commit()
        return {"ok": True}

    # BỎ PHIẾU: chỉ học viên, chỉ khi thăm dò đang mở ở buổi học viên xem được; bỏ lại = đổi phiếu.
    @r.post("/{pid}/vote")
    def vote(pid: str, body: VoteIn, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        if user.role != "hoc-vien": raise HTTPException(403, "Chỉ học viên mới bỏ phiếu được")
        p = db.get(Poll, pid)
        if not p or not visible_to_learner(db, p, user): raise HTTPException(404, "Không tìm thấy thăm dò")
        if p.status != "mo": raise HTTPException(400, "Thăm dò đã đóng, không nhận phiếu nữa")
        if not 0 <= body.choice < len(p.options): raise HTTPException(400, "Lựa chọn không hợp lệ")
        v = db.scalar(select(PollVote).where(PollVote.poll_id == p.id, PollVote.user_id == user.id))
        if v: v.choice, v.at = body.choice, now()
        else: db.add(PollVote(poll_id=p.id, user_id=user.id, choice=body.choice, at=now()))
        try: db.commit()
        except IntegrityError:  # hai yêu cầu bỏ phiếu cùng lúc: phiếu đã có thì cập nhật
            db.rollback()
            v = db.scalar(select(PollVote).where(PollVote.poll_id == p.id, PollVote.user_id == user.id))
            v.choice, v.at = body.choice, now(); db.commit()
        return s_learner(db, p, user)

    return r
