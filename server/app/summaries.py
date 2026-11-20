"""Tổng kết buổi học nhóm: lưu ý thảo luận, kết luận và nhiệm vụ tiếp theo của một bàn học.
- "AI" soạn bản nháp từ tin nhắn chat của bàn (hiện là luật so khớp từ khóa, hàm ai_draft_from_messages; sau này thay bằng mô hình thật).
- Chỉ chủ bàn tạo, sửa, tích "đã kiểm tra" rồi duyệt & chia sẻ. Trước khi chia sẻ chỉ chủ bàn thấy.
- Lưu ở bảng riêng study_summaries, KHÔNG xóa theo bàn (bàn đóng/dọn thì tin nhắn mất nhưng bản tổng kết vẫn còn)."""
import re
import unicodedata
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import JSON, Boolean, String, Text, and_, cast, or_, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from . import models as m
from . import study
from .db import Base, get_db

utcnow = lambda: datetime.now(timezone.utc)
iso = lambda d: d.strftime("%Y-%m-%dT%H:%M:%SZ")
MAX_ITEMS, MAX_LEN = 30, 300


# Bảng tổng kết. Các danh sách lưu dạng JSON. Tên bàn và danh sách thành viên được lưu cứng vì bàn có thể bị xóa.
class StudySummary(Base):
    __tablename__ = "study_summaries"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    table_id: Mapped[str] = mapped_column(String, index=True)
    table_name: Mapped[str] = mapped_column(String, default="")
    course_id: Mapped[str | None] = mapped_column(String, nullable=True)
    owner_id: Mapped[str] = mapped_column(String, index=True)  # chủ bàn lúc tạo, người duy nhất được sửa và chia sẻ
    owner_name: Mapped[str] = mapped_column(String, default="")
    participants: Mapped[list] = mapped_column(JSON, default=list)  # [{userId, name}]
    discussion: Mapped[list] = mapped_column(JSON, default=list)  # [chuỗi]
    conclusions: Mapped[list] = mapped_column(JSON, default=list)  # [chuỗi]
    tasks: Mapped[list] = mapped_column(JSON, default=list)  # [{id, text, assigneeId, assigneeName, due, done}]
    status: Mapped[str] = mapped_column(String, default="nhap")  # nhap | da-chia-se
    ai_draft: Mapped[bool] = mapped_column(Boolean, default=False)  # nội dung ban đầu do AI soạn
    reviewed: Mapped[bool] = mapped_column(Boolean, default=False)  # chủ bàn đã tích "đã kiểm tra"
    source_from: Mapped[str] = mapped_column(String, default="")  # khoảng tin nhắn AI đã đọc (UTC ISO)
    source_count: Mapped[int] = mapped_column(default=0)
    note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[str] = mapped_column(String)
    updated_at: Mapped[str] = mapped_column(String)
    shared_at: Mapped[str | None] = mapped_column(String, nullable=True)


class DraftIn(BaseModel):
    tableId: str
    minutes: int = 180  # đọc tin nhắn trong bao nhiêu phút gần nhất
    ai: bool = True     # False = tạo bản trống để tự điền


class TaskIn(BaseModel):
    id: str | None = None
    text: str
    assigneeId: str | None = None
    assigneeName: str | None = None
    due: str | None = None  # YYYY-MM-DD
    done: bool = False


class SummaryIn(BaseModel):
    discussion: list[str] = []
    conclusions: list[str] = []
    tasks: list[TaskIn] = []
    reviewed: bool = False


class DoneIn(BaseModel):
    done: bool


# ---------------- "AI" soạn nháp (rule-based) ----------------
def fold(s: str) -> str:
    """Bỏ dấu tiếng Việt, chữ thường (để so khớp từ khóa và tên)."""
    s = s.replace("đ", "d").replace("Đ", "D")
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn").lower()


CONCLUDE = ("ket luan", "vay la", "chot", "tom lai", "thong nhat")
TASK_STRONG = ("nhiem vu", "ve nha", "tim them")
TASK_WEAK = TASK_STRONG + ("lam",)
SELF = ("minh se", "toi se", "em se", "to se", "de minh", "de em", "de toi")


def split_sentences(text: str) -> list[str]:
    """Tách tin nhắn thành câu, giữ dấu ? / ! / . ở cuối câu."""
    parts = re.findall(r"[^.!?\n]+[.!?]*", text)
    return [p.strip() for p in parts if len(p.strip()) >= 3]


def has_word(folded: str, kw: str) -> bool:
    return re.search(r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])", folded) is not None


def find_person(sentence: str, people: list[dict]) -> tuple[dict | None, bool]:
    """Tìm người được nhắc trong câu. Trả (người, có_dùng_@). Ưu tiên @tên; sau đó tên gọi (từ cuối của họ tên) viết hoa đứng riêng."""
    for tok in re.findall(r"@([\wÀ-ỹ_.]+)", sentence):
        t = fold(tok).replace("_", "").replace(".", "")
        for p in people:
            full = fold(p["name"]).split()
            if t and (t == "".join(full) or (full and t == full[-1]) or t == fold(p.get("username") or "")):
                return p, True
    for p in people:
        given = (p["name"].split() or [""])[-1]
        if len(given) >= 2 and re.search(r"(?<![\wÀ-ỹ])" + re.escape(given) + r"(?![\wÀ-ỹ])", sentence):
            return p, False
    return None, False


def find_due(sentence: str, now: datetime) -> str | None:
    """Đọc hạn dạng dd/mm hoặc dd/mm/yyyy trong câu (nếu có)."""
    mt = re.search(r"\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?\b", sentence)
    if not mt: return None
    d, mo, y = int(mt[1]), int(mt[2]), int(mt[3] or now.year)
    try: dt = datetime(y, mo, d)
    except ValueError: return None
    if not mt[3] and dt.date() < now.date() - timedelta(days=30): dt = dt.replace(year=y + 1)
    return dt.strftime("%Y-%m-%d")


def ai_draft_from_messages(messages: list[dict], people: list[dict], now: datetime | None = None) -> dict:
    """GIAO DIỆN "AI" SOẠN NHÁP. Vào: tin nhắn [{userId, name, text}] theo thứ tự thời gian, người tham gia [{userId, name}].
    Ra: {discussion: [..], conclusions: [..], tasks: [{text, assigneeId, assigneeName, due}]}.
    Luật hiện tại (thay bằng mô hình thật sau này, giữ nguyên vào/ra):
      1. Câu có @tên khớp thành viên -> nhiệm vụ giao cho người đó.
      2. Câu có "kết luận", "vậy là", "chốt", "tóm lại", "thống nhất" -> kết luận.
      3. Câu có dấu ? -> ý thảo luận.
      4. Câu có "=" -> kết luận.
      5. Câu có "nhiệm vụ", "về nhà", "tìm thêm", "làm" kèm tên thành viên -> nhiệm vụ giao cho người đó;
         "mình/em/tôi sẽ ..." -> giao cho chính người nhắn; "nhiệm vụ/về nhà/tìm thêm" không kèm tên -> nhiệm vụ chưa giao."""
    now = now or datetime.now()
    out = dict(discussion=[], conclusions=[], tasks=[])
    seen: set[str] = set()

    def add(kind: str, text: str, **extra):
        text = " ".join(text.split())[:MAX_LEN]
        key = kind + fold(text)
        if not text or key in seen or len(out[kind]) >= MAX_ITEMS: return
        seen.add(key)
        out[kind].append(dict(text=text, **extra) if kind == "tasks" else text)

    for msg in messages:
        sender = next((p for p in people if p["userId"] == msg.get("userId")), None)
        for s in split_sentences(msg.get("text") or ""):
            f = fold(s)
            person, at = find_person(s, people)
            if at:
                rest = re.sub(r"@[\wÀ-ỹ_.]+[,:]?\s*", "", s).strip(" ,") or s
                add("tasks", rest[:1].upper() + rest[1:], assigneeId=person["userId"], assigneeName=person["name"], due=find_due(s, now))
            elif any(has_word(f, k) for k in CONCLUDE):
                add("conclusions", s)
            elif "?" in s:
                add("discussion", f"{msg.get('name', '')}: {s}" if msg.get("name") else s)
            elif "=" in s:
                add("conclusions", s)
            elif any(has_word(f, k) for k in TASK_WEAK) and person:
                add("tasks", s, assigneeId=person["userId"], assigneeName=person["name"], due=find_due(s, now))
            elif any(has_word(f, k) for k in TASK_WEAK) and sender and any(has_word(f, k) for k in SELF):
                add("tasks", s, assigneeId=sender["userId"], assigneeName=sender["name"], due=find_due(s, now))
            elif any(has_word(f, k) for k in TASK_STRONG):
                add("tasks", s, assigneeId=None, assigneeName=None, due=find_due(s, now))
    return out


# ---------------- Router ----------------
def build_router(current_user) -> APIRouter:
    r = APIRouter(prefix="/api/study-summaries")

    def pids(s: StudySummary) -> set[str]:
        return {p.get("userId") for p in (s.participants or [])}

    def can_see(s: StudySummary, user: m.User) -> bool:
        """Chủ bàn luôn thấy; thành viên đã tham gia chỉ thấy sau khi chia sẻ."""
        return s.owner_id == user.id or (s.status == "da-chia-se" and user.id in pids(s))

    def ser(db: Session, s: StudySummary, user: m.User) -> dict:
        course = db.get(m.Course, s.course_id) if s.course_id else None
        return dict(id=s.id, tableId=s.table_id, tableName=s.table_name, courseId=s.course_id, courseCode=course.code if course else None,
                    ownerId=s.owner_id, ownerName=s.owner_name, participants=s.participants or [], discussion=s.discussion or [],
                    conclusions=s.conclusions or [], tasks=s.tasks or [], status=s.status, aiDraft=s.ai_draft, reviewed=s.reviewed,
                    sourceFrom=s.source_from, sourceCount=s.source_count, createdAt=s.created_at, updatedAt=s.updated_at, sharedAt=s.shared_at,
                    mine=s.owner_id == user.id, tableOpen=db.get(m.StudyTable, s.table_id) is not None)

    def get_visible(db: Session, sid: str, user: m.User) -> StudySummary:
        s = db.get(StudySummary, sid)
        if not s or not can_see(s, user): raise HTTPException(404, "Không tìm thấy bản tổng kết")
        return s

    def owned_draft(db: Session, sid: str, user: m.User) -> StudySummary:
        s = db.get(StudySummary, sid)
        if not s or not can_see(s, user): raise HTTPException(404, "Không tìm thấy bản tổng kết")
        if s.owner_id != user.id: raise HTTPException(403, "Chỉ chủ bàn mới sửa hoặc chia sẻ được bản tổng kết")
        if s.status != "nhap": raise HTTPException(409, "Bản tổng kết đã được chia sẻ, không sửa được nữa")
        return s

    def collect(db: Session, t: m.StudyTable, minutes: int) -> tuple[list[dict], list[dict], str]:
        """Lấy tin nhắn của bàn trong khoảng gần nhất và danh sách người tham gia (đang ngồi bàn + người đã nhắn)."""
        since = iso(utcnow() - timedelta(minutes=max(10, min(24 * 60, minutes))))
        since = max(since, t.created_at)
        rows = db.scalars(select(m.StudyMessage).where(m.StudyMessage.table_id == t.id, m.StudyMessage.at >= since).order_by(m.StudyMessage.id).limit(1000)).all()
        ids = [x.user_id for x in t.members] + [x.user_id for x in rows]
        uniq = list(dict.fromkeys(ids))
        users = {u.id: u for u in db.scalars(select(m.User).where(m.User.id.in_(uniq))).all()} if uniq else {}
        people = [dict(userId=u, name=users[u].name, username=users[u].username or "") for u in uniq if u in users]
        msgs = [dict(userId=x.user_id, name=users[x.user_id].name if x.user_id in users else "", text=x.text or "") for x in rows if (x.text or "").strip()]
        return msgs, people, since

    def clean_list(xs: list[str]) -> list[str]:
        return [" ".join(x.split())[:MAX_LEN] for x in xs if x and x.strip()][:MAX_ITEMS]

    # Chủ bàn bấm "AI soạn nháp" (hoặc tạo bản trống). Đã có bản nháp của bàn này thì soạn lại vào bản đó.
    @r.post("/draft")
    def draft(body: DraftIn, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        t = db.get(m.StudyTable, body.tableId)
        if not t or not any(x.user_id == user.id for x in t.members): raise HTTPException(404, "Bạn không ngồi ở bàn này")
        if t.owner_id != user.id: raise HTTPException(403, "Chỉ chủ bàn mới tạo được bản tổng kết")
        msgs, people, since = collect(db, t, body.minutes)
        content = ai_draft_from_messages(msgs, people) if body.ai else dict(discussion=[], conclusions=[], tasks=[])
        tasks = [dict(id=uuid.uuid4().hex[:8], text=x["text"], assigneeId=x["assigneeId"], assigneeName=x["assigneeName"], due=x["due"], done=False) for x in content["tasks"]]
        now = iso(utcnow())
        s = db.scalars(select(StudySummary).where(StudySummary.table_id == t.id, StudySummary.owner_id == user.id, StudySummary.status == "nhap")).first()
        if not s:
            s = StudySummary(id="tk" + uuid.uuid4().hex[:8], table_id=t.id, owner_id=user.id, created_at=now)
            db.add(s)
        s.table_name, s.course_id, s.owner_name = t.name, t.course_id, user.name
        s.participants = [dict(userId=p["userId"], name=p["name"]) for p in people]
        s.discussion, s.conclusions, s.tasks = content["discussion"], content["conclusions"], tasks
        s.ai_draft, s.reviewed, s.source_from, s.source_count, s.updated_at = body.ai, False, since, len(msgs), now
        db.commit()
        return ser(db, s, user)

    # Danh sách bản tổng kết của tôi: bản tôi tạo (cả nháp) và bản đã chia sẻ cho tôi.
    @r.get("/mine")
    def mine(user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        # Lọc ngay trong SQL (bản của tôi, hoặc bản đã chia sẻ có tên tôi trong danh sách tham gia) rồi mới giới hạn 500,
        # để bản cũ của tôi không bị rơi mất khi cả hệ thống có nhiều bản tổng kết. can_see kiểm tra lại cho chắc.
        mine_q = or_(StudySummary.owner_id == user.id,
                     and_(StudySummary.status == "da-chia-se", cast(StudySummary.participants, String).like(f'%"{user.id}"%')))
        rows = db.scalars(select(StudySummary).where(mine_q).order_by(StudySummary.updated_at.desc()).limit(500)).all()
        return [ser(db, s, user) for s in rows if can_see(s, user)]

    # Các bản tổng kết của một bàn mà tôi được xem (dùng cho tab "Tổng kết" trong bàn).
    @r.get("/table/{tid}")
    def by_table(tid: str, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        rows = db.scalars(select(StudySummary).where(StudySummary.table_id == tid).order_by(StudySummary.created_at.desc())).all()
        return [ser(db, s, user) for s in rows if can_see(s, user)]

    @r.get("/{sid}")
    def one(sid: str, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        return ser(db, get_visible(db, sid, user), user)

    # Chủ bàn sửa nội dung bản nháp. Người được giao phải là người đã tham gia bàn.
    @r.put("/{sid}")
    def update(sid: str, body: SummaryIn, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        s = owned_draft(db, sid, user)
        names = {p["userId"]: p["name"] for p in (s.participants or [])}
        tasks = []
        for x in body.tasks[:MAX_ITEMS]:
            text = " ".join(x.text.split())[:MAX_LEN]
            if not text: continue
            if x.assigneeId and x.assigneeId not in names: raise HTTPException(400, "Người được giao phải là thành viên đã tham gia bàn")
            due = x.due if x.due and re.fullmatch(r"\d{4}-\d{2}-\d{2}", x.due) else None
            tasks.append(dict(id=x.id if x.id and re.fullmatch(r"[0-9a-f]{8}", x.id) else uuid.uuid4().hex[:8], text=text, assigneeId=x.assigneeId or None,
                              assigneeName=names.get(x.assigneeId) if x.assigneeId else None, due=due, done=bool(x.done)))
        s.discussion, s.conclusions, s.tasks = clean_list(body.discussion), clean_list(body.conclusions), tasks
        s.reviewed, s.updated_at = bool(body.reviewed), iso(utcnow())
        db.commit()
        return ser(db, s, user)

    # Duyệt & chia sẻ: cần đã tích "Chủ bàn đã kiểm tra". Gửi thông báo cho từng người được giao nhiệm vụ.
    @r.post("/{sid}/share")
    def share(sid: str, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        s = owned_draft(db, sid, user)
        if not s.reviewed: raise HTTPException(400, "Hãy kiểm tra và tích \"Chủ bàn đã kiểm tra\" trước khi chia sẻ")
        if not (s.discussion or s.conclusions or s.tasks): raise HTTPException(400, "Bản tổng kết đang trống")
        now = iso(utcnow())
        s.status, s.shared_at, s.updated_at = "da-chia-se", now, now
        link = f"/hoc-chung/tong-ket?id={s.id}"
        count: dict[str, int] = {}
        for t in s.tasks or []:
            if t.get("assigneeId") and t["assigneeId"] != user.id: count[t["assigneeId"]] = count.get(t["assigneeId"], 0) + 1
        for uid, n in count.items():
            u = db.get(m.User, uid)
            if u: study.notify(db, u, f"{user.name} giao cho bạn {n} nhiệm vụ trong tổng kết buổi học «{s.table_name}»", link)
        db.commit()
        return ser(db, s, user)

    # Người được giao (hoặc chủ bàn) đánh dấu nhiệm vụ xong / chưa xong, chỉ khi bản đã chia sẻ.
    @r.post("/{sid}/tasks/{task_id}/done")
    def task_done(sid: str, task_id: str, body: DoneIn, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        s = get_visible(db, sid, user)
        if s.status != "da-chia-se": raise HTTPException(409, "Bản tổng kết chưa được chia sẻ")
        tasks = [dict(t) for t in (s.tasks or [])]
        t = next((x for x in tasks if x.get("id") == task_id), None)
        if not t: raise HTTPException(404, "Không tìm thấy nhiệm vụ")
        if user.id not in (t.get("assigneeId"), s.owner_id): raise HTTPException(403, "Chỉ người được giao mới đánh dấu được nhiệm vụ này")
        t["done"] = body.done
        s.tasks = tasks  # gán danh sách mới để SQLAlchemy biết cột JSON đã đổi
        s.updated_at = iso(utcnow())
        db.commit()
        return ser(db, s, user)

    @r.delete("/{sid}")
    def remove(sid: str, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        s = db.get(StudySummary, sid)
        if not s or not can_see(s, user): raise HTTPException(404, "Không tìm thấy bản tổng kết")
        if s.owner_id != user.id: raise HTTPException(403, "Chỉ chủ bàn mới xóa được bản tổng kết")
        db.delete(s); db.commit()
        return {"ok": True}

    return r
