"""Bàn học nhóm online (Phase 2): mở/vào/rời bàn, chat kèm tệp, mic và camera qua WebRTC, lớp học 3D, trình chiếu đồng bộ, ra đề kiểm tra, đặt lịch.
Thời gian lưu dạng chuỗi UTC ISO để so sánh được."""
import asyncio
import hashlib
import os
import hmac
import secrets
import time
import uuid
from datetime import datetime, timedelta, timezone

from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from pydantic import BaseModel
from sqlalchemy import delete as sa_delete, func, select
from sqlalchemy.orm import Session

from . import models as m
from . import access
from . import storage
from .db import SessionLocal, get_db

# Thời gian (giây/phút/ngày) dùng để coi một người là online, dọn bàn bỏ trống và xóa tin nhắn cũ.
ONLINE_SEC = 90
GONE_SEC = 120
STALE_MIN = 30
CHAT_DAYS = 30
CHAT_MAX_MB = 25
CHAT_TYPES = {  # đuôi tệp -> loại hiển thị. Không nhận svg/html/exe để tránh mã độc.
    **{e: "image" for e in ("png", "jpg", "jpeg", "gif", "webp")},
    **{e: "video" for e in ("mp4", "webm", "mov", "m4v")},
    **{e: "file" for e in ("pdf", "docx", "doc", "pptx", "ppt", "xlsx", "xls", "txt", "csv", "zip")},
}
utcnow = lambda: datetime.now(timezone.utc)
iso = lambda d: d.strftime("%Y-%m-%dT%H:%M:%SZ")
parse = lambda s: datetime.strptime(s, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


class TableIn(BaseModel):
    name: str
    courseId: str | None = None
    password: str | None = None


class ScheduleIn(BaseModel):
    title: str
    startAt: str          # ISO, giờ UTC (giao diện đổi từ giờ máy)
    endAt: str | None = None  # giờ kết thúc (UTC); trống = bắt đầu + 60 phút
    usernames: list[str] = []
    openAll: bool = False     # True = mọi người đều thấy và tự tham gia được
    secretary: str | None = None  # tên đăng nhập thư ký; trống = chủ phòng kiêm thư ký


class SecretaryIn(BaseModel):
    userId: str | None = None


# Quy tắc đặt lịch phòng học (phút / giờ / ngày)
MIN_LEAD_MIN = 30     # giờ bắt đầu cách hiện tại ít nhất 30 phút
MIN_LEN_MIN = 30      # mỗi buổi dài ít nhất 30 phút
MAX_LEN_H = 8         # và dài nhất 8 giờ
DEFAULT_LEN_MIN = 60  # lịch cũ chưa có giờ kết thúc thì coi như dài 60 phút
OPEN_EARLY_MIN = 15   # chủ phòng mở bàn được từ 15 phút trước giờ bắt đầu
KEEP_DAYS = 7         # buổi đã kết thúc vẫn hiện 7 ngày để thư ký tải bản tổng hợp


class InviteUserIn(BaseModel):
    username: str


class ChatIn(BaseModel):
    text: str


class JoinIn(BaseModel):
    password: str | None = None


class PasswordIn(BaseModel):
    password: str | None = None  # để trống = bỏ mật khẩu


def hash_table_pw(pw: str) -> str:
    salt = secrets.token_hex(8)
    return f"{salt}${hashlib.pbkdf2_hmac('sha256', pw.encode(), salt.encode(), 60000).hex()}"


def check_table_pw(pw: str, stored: str) -> bool:
    try: salt, h = stored.split("$", 1)
    except ValueError: return False
    return hmac.compare_digest(hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 60000).hex(), h)


def clean_pw(pw: str | None) -> str | None:
    pw = (pw or "").strip()
    if not pw: return None
    if not (4 <= len(pw) <= 40): raise HTTPException(400, "Mật khẩu bàn cần 4-40 ký tự")
    return pw


ICE_CACHE: dict[str, tuple[float, dict]] = {}
JOIN_FAILS: dict[tuple[str, str], list[float]] = {}  # (người dùng, bàn hoặc "chat") -> thời điểm các lần nhập sai mật khẩu bàn / gửi tin nhắn gần đây


PRESENT: dict[str, dict] = {}  # bàn -> trạng thái trình chiếu {presenterId, presenterName, deck, index}
MOVE_LAST: dict[str, float] = {}
SEATS: dict[str, dict[str, int]] = {}  # bàn -> {mã người: số ghế đã chọn trong lớp 3D}
FX_LAST: dict[str, float] = {}  # lần ném tẩy gần nhất của từng người (giới hạn 1 giây)
ROOMS: dict[str, dict[str, WebSocket]] = {}  # bàn -> {mã người dùng -> kết nối} (báo hiệu cho gọi âm thanh/video, nằm trong bộ nhớ)


QUIZ: dict[str, dict] = {}              # bàn -> đề đang diễn ra hoặc vừa xong (câu hỏi nhanh hoặc đề kiểm tra trong buổi)
QUIZ_TASKS: dict[str, "asyncio.Task"] = {}
ROLES: dict[str, str] = {}
NAMES: dict[str, str] = {}


def clean_quiz(raw) -> dict | None:
    """Gọt đề giảng viên gửi lên: câu hỏi nhanh (1 câu, mặc định 30 giây) hoặc đề kiểm tra (tối đa 40 câu, thời gian theo phút)."""
    if not isinstance(raw, dict): return None
    kind = "test" if raw.get("kind") == "test" else "quick"
    qs = []
    for q in (raw.get("questions") or [])[: (40 if kind == "test" else 1)]:
        if not isinstance(q, dict): continue
        text = str(q.get("q") or "").strip()[:400]
        opts = [str(o).strip()[:200] for o in (q.get("options") or [])[:6]]
        try: ok = int(q.get("correct"))
        except (TypeError, ValueError): continue
        if not text or len(opts) < 2 or any(not o for o in opts) or not (0 <= ok < len(opts)): continue
        qs.append(dict(q=text, options=opts, correct=ok))
    if not qs: return None
    try:
        sec = max(10, min(300, int(raw.get("durationSec") or 30))) if kind == "quick" else max(1, min(180, int(raw.get("durationMin") or 15))) * 60
    except (TypeError, ValueError): return None
    title = str(raw.get("title") or ("Câu hỏi nhanh" if kind == "quick" else "Đề kiểm tra"))[:120]
    return dict(id=uuid.uuid4().hex[:8], kind=kind, title=title, questions=qs, durationSec=sec, endsAt=int(time.time() * 1000) + sec * 1000, status="open", answers={}, submitted=set())


def quiz_score(q: dict, uid: str) -> int:
    ans = q["answers"].get(uid, {})
    return sum(1 for i, x in enumerate(q["questions"]) if ans.get(i) == x["correct"])


def quiz_view(tid: str, uid: str) -> dict | None:
    q = QUIZ.get(tid)
    if not q: return None
    teacher, closed = ROLES.get(uid) == "giang-vien", q["status"] == "closed"
    v = dict(id=q["id"], kind=q["kind"], title=q["title"], status=q["status"], endsAt=q["endsAt"], now=int(time.time() * 1000), durationSec=q["durationSec"],
             questions=[dict(q=x["q"], options=x["options"]) for x in q["questions"]], answered=len(q["answers"]), submitted=len(q["submitted"]),
             mine={str(k): val for k, val in q["answers"].get(uid, {}).items()}, done=closed or uid in q["submitted"], total=len(q["questions"]))
    if teacher or closed: v["correct"] = [x["correct"] for x in q["questions"]]
    if uid in q["submitted"] or closed: v["myScore"] = quiz_score(q, uid)
    if closed:
        v["stats"] = [[sum(1 for a in q["answers"].values() if a.get(i) == o) for o in range(len(x["options"]))] for i, x in enumerate(q["questions"])]
        if teacher: v["board"] = sorted([dict(name=NAMES.get(u, "?"), score=quiz_score(q, u)) for u in q["answers"]], key=lambda r: -r["score"])
    return v


async def quiz_broadcast(tid: str, teachers_only: bool = False, only: str | None = None):
    for uid, o in list(ROOMS.get(tid, {}).items()):
        if only and uid != only: continue
        if teachers_only and ROLES.get(uid) != "giang-vien": continue
        try: await o.send_json(dict(type="quiz", state=quiz_view(tid, uid)))
        except Exception: pass


async def quiz_close(tid: str, qid: str):
    q = QUIZ.get(tid)
    if q and q["id"] == qid and q["status"] == "open":
        q["status"] = "closed"; await quiz_broadcast(tid)


async def quiz_timer(tid: str, qid: str, sec: int):
    await asyncio.sleep(sec + 1)
    await quiz_close(tid, qid)


def kind_is_member(db, tid: str, uid: str) -> bool:
    t = db.get(m.StudyTable, tid)
    return bool(t and any(x.user_id == uid for x in t.members))


async def handle_quiz(tid: str, me: str, msg: dict):
    action, q = msg.get("action"), QUIZ.get(tid)
    teacher = ROLES.get(me) == "giang-vien"
    if action == "start" and teacher:
        new = clean_quiz(msg.get("quiz"))
        if not new: return
        old = QUIZ_TASKS.pop(tid, None)
        if old: old.cancel()
        QUIZ[tid] = new
        try:  # đề vừa đăng tự nhảy vào khung chat của bàn để ai vào muộn vẫn thấy
            with SessionLocal() as db:
                if kind_is_member(db, tid, me):
                    desc = f"📝 {NAMES.get(me, 'Giảng viên')} vừa ra {'đề kiểm tra «' + new['title'] + '» (' + str(len(new['questions'])) + ' câu, ' + str(new['durationSec'] // 60) + ' phút)' if new['kind'] == 'test' else 'câu hỏi nhanh, trả lời trong ' + str(new['durationSec']) + ' giây'}. Đề đã hiện trên màn hình, nếu lỡ đóng thì bấm «Làm bài» ở thanh thông báo phía trên."
                    db.add(m.StudyMessage(table_id=tid, user_id=me, text=desc[:500], at=iso(utcnow()))); db.commit()
        except Exception: pass
        QUIZ_TASKS[tid] = asyncio.create_task(quiz_timer(tid, new["id"], new["durationSec"]))
        await quiz_broadcast(tid)
    elif action == "close" and teacher and q: await quiz_close(tid, q["id"])
    elif action == "clear" and teacher and q and q["status"] == "closed":
        QUIZ.pop(tid, None); await quiz_broadcast(tid)
    elif action in ("answer", "submit") and q and q["status"] == "open" and not teacher and int(time.time() * 1000) <= q["endsAt"] + 1500:
        if me in q["submitted"]: return
        if action == "answer":
            qi, ch = msg.get("qi"), msg.get("choice")
            if isinstance(qi, int) and isinstance(ch, int) and not isinstance(qi, bool) and 0 <= qi < len(q["questions"]) and 0 <= ch < len(q["questions"][qi]["options"]):
                q["answers"].setdefault(me, {})[qi] = ch
                await quiz_broadcast(tid, teachers_only=True)
        else:
            q["answers"].setdefault(me, {}); q["submitted"].add(me)
            await quiz_broadcast(tid, only=me); await quiz_broadcast(tid, teachers_only=True)


DECK_FILES: dict[str, list[str]] = {}  # bàn -> đường dẫn ảnh các trang của tệp đang trình chiếu
DECK_MAX_MB = 25


def drop_deck_files(tid: str):
    for p in DECK_FILES.pop(tid, []):
        try: storage.delete(p)
        except Exception: pass


def clean_deck(raw, tid: str | None = None) -> dict | None:
    """Gọt lại bộ slide do người trình chiếu gửi lên: tối đa 80 slide, mỗi slide có tiêu đề và vài gạch đầu dòng ngắn."""
    if not isinstance(raw, dict): return None
    slides = []
    for s_ in (raw.get("slides") or [])[:80]:
        if not isinstance(s_, dict): continue
        bullets = [str(b)[:300] for b in (s_.get("bullets") or [])[:12] if str(b).strip()]
        img = s_.get("image")
        slide = dict(title=str(s_.get("title") or "")[:200], bullets=bullets)
        if tid and isinstance(img, str) and img.startswith(f"/api/study/tables/{tid}/deck/") and img[len(f"/api/study/tables/{tid}/deck/"):].isdigit(): slide["image"] = img  # chỉ nhận ảnh do máy chủ tạo ra từ tệp của bàn này
        slides.append(slide)
    if not slides: return None
    return dict(title=str(raw.get("title") or "Bài giảng")[:200], slides=slides)


async def handle_present(tid: str, room: dict, me: str, name: str, msg: dict):
    """Trình chiếu slide trong bàn: một người điều khiển, mọi người cùng bàn xem theo."""
    st, action = PRESENT.get(tid), msg.get("action")
    if action == "start":
        deck = clean_deck(msg.get("deck"), tid)
        if not deck or (st and st["presenterId"] != me): return
        PRESENT[tid] = dict(presenterId=me, presenterName=name, deck=deck, index=0)
    elif action == "goto" and st and st["presenterId"] == me:
        try: st["index"] = max(0, min(len(st["deck"]["slides"]) - 1, int(msg.get("index", 0))))
        except (TypeError, ValueError): return
    elif action == "stop" and st and st["presenterId"] == me:
        PRESENT.pop(tid, None); drop_deck_files(tid)
    else:
        return
    for other in list(room.values()):
        try: await other.send_json(dict(type="present", state=PRESENT.get(tid)))
        except Exception: pass


VN = timezone(timedelta(hours=7))

def notify(db: Session, u: m.User, text: str, link: str):
    db.add(m.Notification(id="n" + uuid.uuid4().hex[:8], for_role=u.role, user_id=u.id, text=text, link=link, at=datetime.now().strftime("%Y-%m-%d %H:%M")))

def vn_time(start: str) -> str:
    return parse(start).astimezone(VN).strftime("%H:%M ngày %d/%m")

def who(u: m.User) -> str:
    return " ".join(x for x in (u.title, u.name) if x)


def remind_due(db: Session):
    """Còn dưới 10 phút nữa đến giờ thì nhắc người đặt lịch và người được mời (chỉ nhắc một lần)."""
    soon = iso(utcnow() + timedelta(minutes=10))
    for sc in db.scalars(select(m.StudySchedule).where(m.StudySchedule.reminded.is_(False), m.StudySchedule.start_at <= soon, m.StudySchedule.start_at >= iso(utcnow() - timedelta(hours=3)))).all():
        sc.reminded = True
        for uid in {sc.owner_id, *(sc.invitees or []), *(sc.participants or [])}:
            u = db.get(m.User, uid)
            if u: notify(db, u, f"Sắp đến giờ học nhóm «{sc.title}» lúc {vn_time(sc.start_at)}", "/hoc-chung")
    db.commit()


def build_router(current_user, resolve_user) -> APIRouter:
    r = APIRouter(prefix="/api/study")

    def teacher_user(user: m.User = Depends(current_user)) -> m.User:
        if user.role != "giang-vien": raise HTTPException(403, "Chỉ giảng viên mới xin tham gia bàn")
        return user

    def any_member(user: m.User = Depends(current_user)) -> m.User:
        return user

    def learner(user: m.User = Depends(current_user)) -> m.User:
        """Chỉ học viên được tạo, vào, rời bàn và xem ai ngồi ở đâu. Giảng viên chỉ xem tổng số bàn."""
        if user.role != "hoc-vien": raise HTTPException(403, "Chỉ học viên mới dùng được bàn học nhóm")
        return user

    def serialize(db: Session, t: m.StudyTable, me: m.User) -> dict:
        now = utcnow()
        members = []
        joined = any(x.user_id == me.id for x in t.members)
        hide = bool(t.password_hash) and not joined  # bàn có mật khẩu: người ngoài chỉ thấy số người, không thấy tên
        for mem in ([] if hide else t.members):
            u = db.get(m.User, mem.user_id)
            if not u: continue
            members.append(dict(userId=u.id, name=u.name, title=u.title or "", role=u.role, me=u.id == me.id,
                                online=(now - parse(mem.last_seen)).total_seconds() <= ONLINE_SEC, joinedAt=mem.joined_at))
        course = db.get(m.Course, t.course_id) if t.course_id else None
        pending = []
        if t.owner_id == me.id:
            for rq in db.scalars(select(m.StudyRequest).where(m.StudyRequest.table_id == t.id, m.StudyRequest.status == "cho").order_by(m.StudyRequest.id)).all():
                tu = db.get(m.User, rq.teacher_id)
                if tu: pending.append(dict(id=rq.id, name=tu.name, title=tu.title or "", unit=tu.unit or ""))
        return dict(pendingRequests=pending, id=t.id, name=t.name, courseId=t.course_id, courseCode=course.code if course else None, courseTitle=course.title if course else None,
                    ownerId=t.owner_id, capacity=t.capacity, createdAt=t.created_at, ageSec=max(0, int((now - parse(t.created_at)).total_seconds())), members=members,
                    memberCount=len(t.members), locked=bool(t.password_hash),
                    onlineCount=sum(1 for x in members if x["online"]), joined=joined)

    def purge(db: Session, t: m.StudyTable):
        """Xóa bàn cùng yêu cầu tham gia (tin nhắn vẫn giữ đến hết 30 ngày rồi mới bị dọn)."""
        db.execute(sa_delete(m.StudyRequest).where(m.StudyRequest.table_id == t.id))
        PRESENT.pop(t.id, None); drop_deck_files(t.id)
        db.delete(t)

    def led(db: Session, t: m.StudyTable) -> bool:
        """Bàn do giảng viên mở và giảng viên vẫn đang ngồi: được giữ dù chưa có học viên."""
        ow = db.get(m.User, t.owner_id) if t.owner_id else None
        return bool(ow and ow.role == "giang-vien" and any(x.user_id == ow.id for x in t.members))

    def sweep(db: Session):
        """Xóa bàn trống, và bàn không ai online quá 30 phút."""
        cutoff = iso(utcnow() - timedelta(days=CHAT_DAYS))
        for old in db.scalars(select(m.StudyMessage).where(m.StudyMessage.at < cutoff)).all():  # tin nhắn và tệp đính kèm chỉ lưu 30 ngày
            storage.delete(old.att_path); db.delete(old)
        limit = utcnow() - timedelta(minutes=STALE_MIN)
        gone = utcnow() - timedelta(seconds=GONE_SEC)
        for t in db.scalars(select(m.StudyTable)).all():
            for mem in list(t.members):  # thoát web (không còn ping, không còn kết nối gọi) quá GONE_SEC giây thì rời bàn
                try: away = parse(mem.last_seen) < gone
                except ValueError: away = True
                if away and mem.user_id not in ROOMS.get(t.id, {}):
                    who = db.get(m.User, mem.user_id)
                    t.members.remove(mem); db.flush()
                    if who: after_leave(db, t, who)
            if t in db.deleted: continue
            if not t.members or all(parse(x.last_seen) < limit for x in t.members) or not (any((u := db.get(m.User, x.user_id)) and u.role == "hoc-vien" for x in t.members) or led(db, t)):
                purge(db, t)
        db.commit()

    def seat(db: Session, t: m.StudyTable, user: m.User):
        now = iso(utcnow())
        t.members.append(m.StudyMember(table_id=t.id, user_id=user.id, joined_at=now, last_seen=now))

    def after_leave(db: Session, t: m.StudyTable, who: m.User):
        """Sau khi có người rời: bàn không còn học viên nào thì xóa; người mở bàn rời thì chuyển cho học viên khác (không chuyển cho giảng viên)."""
        learners = [x for x in t.members if (u := db.get(m.User, x.user_id)) and u.role == "hoc-vien"]
        if not learners and not led(db, t):
            purge(db, t)
        elif t.owner_id == who.id: t.owner_id = learners[0].user_id

    def leave_all(db: Session, user: m.User, except_id: str | None = None):
        for mem in db.scalars(select(m.StudyMember).where(m.StudyMember.user_id == user.id)).all():
            if mem.table_id == except_id: continue
            t = db.get(m.StudyTable, mem.table_id)
            t.members.remove(mem)
            db.flush()
            after_leave(db, t, user)

    # Tóm tắt cho thanh bên: tổng số bàn đang mở; giảng viên thấy thêm số và tên học viên đang ngồi.
    @r.get("/summary")
    def summary(user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        """Học viên: chỉ tổng số bàn. Giảng viên: thêm số học viên và tên học viên đang ngồi (kèm tên bàn), không có nội dung gì khác."""
        sweep(db)
        tables = db.scalars(select(m.StudyTable)).all()
        out = dict(total=len(tables))
        if user.role == "giang-vien":
            ids = {mb.user_id for t in tables for mb in t.members if mb.user_id != user.id}
            names = {u.id: u.name for u in db.scalars(select(m.User).where(m.User.id.in_(ids))).all()} if ids else {}
            now = utcnow()
            students = []
            for t in tables:
                for mb in t.members:
                    if mb.user_id == user.id: continue
                    try: online = (now - parse(mb.last_seen)).total_seconds() <= ONLINE_SEC
                    except ValueError: online = False
                    students.append(dict(name=names.get(mb.user_id, "Học viên"), table=t.name, tableId=t.id, online=online))
            reqs = {x.table_id: x.status for x in db.scalars(select(m.StudyRequest).where(m.StudyRequest.teacher_id == user.id).order_by(m.StudyRequest.id)).all()}
            mine = next((t.id for t in tables if any(mb.user_id == user.id for mb in t.members)), None)
            out.update(studentCount=len(ids), students=students, requests={k: v for k, v in reqs.items() if any(t.id == k for t in tables)}, myTableId=mine)
        return out

    @r.get("/tables")
    def tables(user: m.User = Depends(learner), db: Session = Depends(get_db)):
        sweep(db)
        ts = db.scalars(select(m.StudyTable).order_by(m.StudyTable.created_at)).all()
        out = [serialize(db, t, user) for t in ts]
        out.sort(key=lambda x: (not x["joined"], -x["onlineCount"], x["createdAt"]))
        return out

    # MỞ BÀN MỚI: rời bàn cũ (nếu có), tạo bàn, người mở ngồi ghế đầu tiên.
    @r.post("/tables")
    def create(body: TableIn, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        name = " ".join(body.name.split())
        if len(name) < 2: raise HTTPException(400, "Hãy đặt tên cho bàn")
        c = db.get(m.Course, body.courseId) if body.courseId else None
        # Chỉ gắn được khóa mình được xem (đã xuất bản và được cấp quyền) hoặc khóa của chính mình
        if body.courseId and not access.can_view(db, user, c): raise HTTPException(400, "Không tìm thấy khóa học")
        pw = clean_pw(body.password)
        leave_all(db, user)
        t = m.StudyTable(id="b" + uuid.uuid4().hex[:8], name=name[:60], course_id=body.courseId or None, owner_id=user.id, created_at=iso(utcnow()), capacity=6,
                         password_hash=hash_table_pw(pw) if pw else None)
        db.add(t); db.flush()
        seat(db, t, user)
        db.commit()
        return serialize(db, t, user)

    # VÀO BÀN: kiểm tra mật khẩu (sai 5 lần thì khóa 10 phút) và còn chỗ; giảng viên vào bàn học viên phải xin duyệt.
    @r.post("/tables/{tid}/join")
    def join(tid: str, body: JoinIn | None = None, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        t = db.get(m.StudyTable, tid)
        if not t: raise HTTPException(404, "Bàn này không còn nữa")
        if user.role == "giang-vien":  # giảng viên chỉ vào thẳng bàn của giảng viên khác; bàn của học viên phải xin và chờ duyệt
            ow = db.get(m.User, t.owner_id) if t.owner_id else None
            if not ow or ow.role != "giang-vien": raise HTTPException(403, "Bàn của học viên: hãy bấm Xin tham gia và chờ người mở bàn duyệt")
        if any(x.user_id == user.id for x in t.members):
            return serialize(db, t, user)
        if t.password_hash:
            key, now_t = (user.id, tid), time.time()
            fails = [x for x in JOIN_FAILS.get(key, []) if now_t - x < 600]
            if len(fails) >= 5: raise HTTPException(429, "Nhập sai mật khẩu bàn quá nhiều lần, hãy thử lại sau 10 phút")
            if not check_table_pw((body.password if body else "") or "", t.password_hash):
                JOIN_FAILS[key] = fails + [now_t]
                raise HTTPException(403, "Bàn này có mật khẩu, mật khẩu chưa đúng")
            JOIN_FAILS.pop(key, None)
        if len(t.members) >= t.capacity: raise HTTPException(409, "Bàn đã đủ người")
        leave_all(db, user, except_id=tid)
        db.refresh(t)
        seat(db, t, user)
        db.commit()
        return serialize(db, t, user)

    # KÊNH THỜI GIAN THỰC của bàn (WebSocket): trao đổi tín hiệu WebRTC cho mic/camera, trình chiếu slide đồng bộ, ghế 3D, ra đề kiểm tra.
    @r.websocket("/ws/{tid}")
    async def call_signal(ws: WebSocket, tid: str):
        """Kênh báo hiệu WebRTC cho mic/camera giữa những người cùng bàn. Âm thanh và hình ảnh đi thẳng giữa các trình duyệt, máy chủ chỉ chuyển tin nhắn thiết lập kết nối."""
        with SessionLocal() as db:
            try: user = resolve_user(ws, db)
            except HTTPException:
                await ws.close(code=4401); return
            t = db.get(m.StudyTable, tid)
            if not t or not any(x.user_id == user.id for x in t.members):
                await ws.close(code=4403); return
            me, name = user.id, user.name
            ROLES[me] = user.role; NAMES[me] = name
        await ws.accept()
        room = ROOMS.setdefault(tid, {})
        old = room.get(me)
        if old is not None:
            try: await old.close(code=4409)
            except Exception: pass
        room[me] = ws
        with SessionLocal() as db:
            peers = [dict(id=uid, name=(db.get(m.User, uid).name if db.get(m.User, uid) else "")) for uid in room if uid != me]
        await ws.send_json(dict(type="peers", peers=peers))
        await ws.send_json(dict(type="present", state=PRESENT.get(tid)))
        await ws.send_json(dict(type="seats", seats=SEATS.get(tid, {})))
        if QUIZ.get(tid): await ws.send_json(dict(type="quiz", state=quiz_view(tid, me)))
        for uid, other in list(room.items()):
            if uid != me:
                try: await other.send_json(dict(type="peer-joined", peer=dict(id=me, name=name)))
                except Exception: pass
        try:
            while True:
                msg = await ws.receive_json()
                if msg.get("type") == "ping":
                    await ws.send_json(dict(type="pong")); continue
                if msg.get("type") == "quiz":
                    await handle_quiz(tid, me, msg); continue
                if msg.get("type") == "present":
                    await handle_present(tid, room, me, name, msg)
                    continue
                if msg.get("type") == "fx" and msg.get("kind") == "move":  # vị trí đi lại của giảng viên, chuyển tiếp cho cả bàn
                    now = time.time()
                    try: x, z, ry = float(msg.get("x")), float(msg.get("z")), float(msg.get("ry", 0))
                    except (TypeError, ValueError): continue
                    if now - MOVE_LAST.get(me, 0) < 0.06 or abs(x) > 12 or abs(z) > 20: continue
                    MOVE_LAST[me] = now
                    for uid, o in list(room.items()):
                        if uid == me: continue
                        try: await o.send_json(dict(type="fx", kind="move", **{"from": me}, x=x, z=z, ry=ry))
                        except Exception: pass
                    continue
                if msg.get("type") == "fx" and msg.get("kind") == "seat":  # đổi chỗ ngồi: ghế phải còn trống
                    slot = msg.get("slot")
                    if isinstance(slot, int) and not isinstance(slot, bool) and 0 <= slot < 56:  # 56 = 8 dãy x 7 ghế, khớp NSEAT trong Classroom3D
                        seats = SEATS.setdefault(tid, {})
                        if not any(u != me and sl == slot for u, sl in seats.items()):
                            seats[me] = slot
                            for o in list(room.values()):
                                try: await o.send_json(dict(type="fx", kind="seat", **{"from": me}, slot=slot))
                                except Exception: pass
                        else:
                            await ws.send_json(dict(type="seats", seats=seats))
                    continue
                if msg.get("type") == "fx" and msg.get("kind") == "gesture":  # giơ tay / vẫy tay, cả bàn cùng thấy
                    g = msg.get("g")
                    if g in ("none", "raise", "wave", "hit"):
                        for uid, o in list(room.items()):
                            if uid == me: continue
                            try: await o.send_json(dict(type="fx", kind="gesture", **{"from": me}, g=g))
                            except Exception: pass
                    continue
                if msg.get("type") == "fx":  # trò vui: ném cục tẩy, cả bàn cùng thấy
                    to = msg.get("to")
                    now = time.time()
                    if msg.get("kind") == "throw" and isinstance(to, str) and to != me and to in room and now - FX_LAST.get(me, 0) >= 1.0:
                        FX_LAST[me] = now
                        for o in list(room.values()):
                            try: await o.send_json(dict(type="fx", kind="throw", **{"from": me}, to=to, n=int(now * 1000)))
                            except Exception: pass
                    continue
                target = room.get(msg.get("to"))
                if msg.get("type") == "signal" and target is not None and msg.get("to") != me:
                    await target.send_json(dict(type="signal", **{"from": me}, data=msg.get("data")))
        except (WebSocketDisconnect, RuntimeError, ValueError):
            pass
        finally:
            if room.get(me) is ws:
                room.pop(me, None)
                if SEATS.get(tid, {}).pop(me, None) is not None:  # nhả chỗ ngồi khi mất kết nối (nối lại sẽ xin lại)
                    for o in list(room.values()):
                        try: await o.send_json(dict(type="fx", kind="seat", **{"from": me}, slot=-1))
                        except Exception: pass
                if not room:
                    SEATS.pop(tid, None); QUIZ.pop(tid, None)
                    tk = QUIZ_TASKS.pop(tid, None)
                    if tk: tk.cancel()
                st = PRESENT.get(tid)
                if st and st["presenterId"] == me:
                    async def _drop(tid=tid, me=me):  # chờ 20 giây phòng người trình chiếu chỉ đứt mạng chớp nhoáng
                        await asyncio.sleep(20)
                        cur = PRESENT.get(tid)
                        if cur and cur["presenterId"] == me and me not in ROOMS.get(tid, {}):
                            PRESENT.pop(tid, None)
                            for o in list(ROOMS.get(tid, {}).values()):
                                try: await o.send_json(dict(type="present", state=None))
                                except Exception: pass
                    asyncio.create_task(_drop())
                for other in list(room.values()):
                    try: await other.send_json(dict(type="peer-left", id=me))
                    except Exception: pass
                if not room: ROOMS.pop(tid, None)

    def member_table(db: Session, tid: str, user: m.User) -> m.StudyTable:
        t = db.get(m.StudyTable, tid)
        if not t or not any(x.user_id == user.id for x in t.members): raise HTTPException(403, "Bạn không ngồi ở bàn này")
        return t

    @r.get("/tables/{tid}/messages")
    def messages(tid: str, after: int = 0, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        """Tin nhắn của bàn (chỉ người đang ngồi bàn xem được). after = mã tin cuối cùng đã có, để chỉ lấy tin mới."""
        member_table(db, tid, user)
        rows = db.scalars(select(m.StudyMessage).where(m.StudyMessage.table_id == tid, m.StudyMessage.id > after).order_by(m.StudyMessage.id.desc()).limit(200)).all()[::-1]
        ids = {x.user_id for x in rows}
        users = {u.id: u for u in db.scalars(select(m.User).where(m.User.id.in_(ids))).all()} if ids else {}
        return [dict(id=x.id, userId=x.user_id, name=(users[x.user_id].name if x.user_id in users else "Thành viên"), title=(users[x.user_id].title if x.user_id in users else "") or "",
                     role=(users[x.user_id].role if x.user_id in users else ""), text=x.text, at=x.at, me=x.user_id == user.id,
                     att=dict(name=x.att_name, kind=x.att_kind, size=x.att_size) if x.att_path else None) for x in rows]

    @r.post("/tables/{tid}/messages")
    def send_message(tid: str, body: ChatIn, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        member_table(db, tid, user)
        text_ = body.text.strip()
        if not text_: raise HTTPException(400, "Tin nhắn trống")
        if len(text_) > 500: raise HTTPException(400, "Tin nhắn tối đa 500 ký tự")
        key = (user.id, "chat"); now_t = time.time()
        recent = [x for x in JOIN_FAILS.get(key, []) if now_t - x < 10]
        if len(recent) >= 8: raise HTTPException(429, "Bạn gửi nhanh quá, chờ vài giây nhé")
        JOIN_FAILS[key] = recent + [now_t]
        msg = m.StudyMessage(table_id=tid, user_id=user.id, text=text_, at=iso(utcnow()))
        db.add(msg); db.commit()
        return dict(id=msg.id)

    @r.post("/tables/{tid}/messages/upload")
    def send_attachment(tid: str, file: UploadFile = File(...), text: str = Form(""), user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        """Gửi ảnh, video hoặc tệp vào chat của bàn (tối đa 25 MB)."""
        member_table(db, tid, user)
        ext = Path(file.filename or "").suffix.lower().lstrip(".")
        kind = CHAT_TYPES.get(ext)
        if not kind: raise HTTPException(400, "Chỉ gửi được ảnh (png, jpg, gif, webp), video (mp4, webm, mov) hoặc tệp pdf, Word, PowerPoint, Excel, txt, csv, zip")
        f = file.file; f.seek(0, 2); size = f.tell(); f.seek(0)
        if size == 0: raise HTTPException(400, "Tệp trống")
        if size > CHAT_MAX_MB * 1024 * 1024: raise HTTPException(413, f"Tệp quá lớn (tối đa {CHAT_MAX_MB} MB)")
        key, now_t = (user.id, "chat"), time.time()
        recent = [x for x in JOIN_FAILS.get(key, []) if now_t - x < 10]
        if len(recent) >= 8: raise HTTPException(429, "Bạn gửi nhanh quá, chờ vài giây nhé")
        JOIN_FAILS[key] = recent + [now_t]
        msg = m.StudyMessage(table_id=tid, user_id=user.id, text=text.strip()[:500], at=iso(utcnow()), att_name=(file.filename or f"tep.{ext}")[:120], att_kind=kind, att_size=size)
        db.add(msg); db.flush()
        msg.att_path = storage.save(file.file, f"chat-{msg.id}-{uuid.uuid4().hex[:6]}.{ext}")
        db.commit()
        return dict(id=msg.id)

    @r.get("/messages/{mid}/file")
    def message_file(mid: int, request: Request, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        msg = db.get(m.StudyMessage, mid)
        if not msg or not msg.att_path: raise HTTPException(404, "Không tìm thấy tệp")
        member_table(db, msg.table_id, user)  # chỉ người đang ngồi cùng bàn mới mở được
        ext = Path(msg.att_name or "").suffix.lower()
        import mimetypes
        mt = mimetypes.guess_type("x" + ext)[0] or "application/octet-stream"
        return storage.serve(msg.att_path, media_type=mt, filename=msg.att_name, inline=msg.att_kind in ("image", "video"), request=request)

    # Trình chiếu từ tệp: PDF đổi thành ảnh từng trang, PowerPoint lấy chữ và ảnh lớn nhất mỗi slide.
    # ---- AI gợi ý đề cho bàn học (2026-11-29): từ khóa học gắn với bàn và/hoặc tệp giảng viên tải lên (tối đa 10 MB) ----
    def quiz_teacher(db: Session, tid: str, user: m.User) -> m.StudyTable:
        t = member_table(db, tid, user)
        if user.role != "giang-vien": raise HTTPException(403, "Chỉ giảng viên mới ra đề")
        return t

    def quiz_lessons(db: Session, t: m.StudyTable, user: m.User) -> tuple[m.Course | None, list[tuple[m.Lesson, dict]]]:
        """Các buổi giảng viên được dùng làm nguồn: chủ khóa học dùng cả bản nháp, giảng viên khác chỉ dùng bản đã đăng và chỉ khi được cấp quyền xem khóa."""
        c = db.get(m.Course, t.course_id) if t.course_id else None
        if not c or not access.can_view(db, user, c): return None, []
        out = []
        for l in c.lessons:
            if c.instructor_id == user.id and l.segments: out.append((l, dict(title=l.title, segments=l.segments, quiz=l.quiz or [])))
            elif l.live: out.append((l, dict(title=l.live.get("title") or l.title, segments=l.live.get("segments") or [], quiz=l.live.get("quiz") or [])))
        return c, out

    @r.get("/tables/{tid}/quiz-sources")
    def quiz_sources(tid: str, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        t = quiz_teacher(db, tid, user)
        c, lessons = quiz_lessons(db, t, user)
        return dict(course=dict(id=c.id, code=c.code, title=c.title) if c else None,
                    lessons=[dict(id=l.id, week=l.week, title=v["title"]) for l, v in lessons])

    @r.post("/tables/{tid}/quiz-ai")
    def quiz_ai(tid: str, count: int = Form(5), lessonId: str = Form(""), useCourse: bool = Form(True), file: UploadFile | None = File(None),
                user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        """Trả đề nháp dạng {questions:[{q, options, correct}]} để giảng viên xem, sửa rồi mới đăng. Không lưu tệp, không đăng tự động."""
        from . import ai_text
        t = quiz_teacher(db, tid, user)
        c, lessons = quiz_lessons(db, t, user) if useCourse else (None, [])
        if lessonId:
            lessons = [x for x in lessons if x[0].id == lessonId]
            if not lessons: raise HTTPException(404, "Không tìm thấy buổi học này trong khóa của bàn")
        doc_text = ai_text.quiz_file_text(file) if file is not None and file.filename else ""
        items = ai_text.generate_quiz(user.id, count, title=(c.title if c else t.name), outcomes=(c.outcomes if c else []),
                                      lessons=[dict(title=f"Tuần {l.week}: {v['title']}", slides=v["segments"]) for l, v in lessons],
                                      existing=[q for _, v in lessons for q in v["quiz"]], doc_text=doc_text)
        return dict(questions=[dict(q=x["question"], options=x["options"], correct=x["answer"]) for x in items])

    @r.post("/tables/{tid}/deck-file")
    def deck_from_file(tid: str, file: UploadFile = File(...), user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        """Biến tệp PowerPoint (.pptx) hoặc PDF trên máy thành bộ slide để trình chiếu. PDF: mỗi trang thành một ảnh. PPTX: chữ của slide kèm ảnh lớn nhất trong slide."""
        import io
        member_table(db, tid, user)
        ext = Path(file.filename or "").suffix.lower().lstrip(".")
        if ext not in ("pptx", "pdf"): raise HTTPException(400, "Chỉ nhận tệp PowerPoint (.pptx) hoặc PDF. Tệp .ppt cũ hãy lưu lại thành .pptx")
        data = file.file.read(DECK_MAX_MB * 1024 * 1024 + 1)
        if not data: raise HTTPException(400, "Tệp trống")
        if len(data) > DECK_MAX_MB * 1024 * 1024: raise HTTPException(413, f"Tệp quá lớn (tối đa {DECK_MAX_MB} MB)")
        key, now_t = (user.id, "deck"), time.time()
        recent = [x for x in JOIN_FAILS.get(key, []) if now_t - x < 60]
        if len(recent) >= 4: raise HTTPException(429, "Bạn tải tệp trình chiếu nhanh quá, chờ một lát nhé")
        JOIN_FAILS[key] = recent + [now_t]
        st = PRESENT.get(tid)
        if st and st["presenterId"] != user.id: raise HTTPException(409, f"{st['presenterName']} đang trình chiếu, hãy chờ bạn ấy dừng")
        drop_deck_files(tid)
        files: list[str] = []
        def add_image(blob: bytes, ext_: str) -> str:
            files.append(storage.save(io.BytesIO(blob), f"deck-{tid}-{len(files)}-{uuid.uuid4().hex[:6]}.{ext_}"))
            return f"/api/study/tables/{tid}/deck/{len(files) - 1}"
        slides = []
        try:
            if ext == "pdf":
                import pypdfium2 as pdfium
                pdf = pdfium.PdfDocument(data)
                for i in range(min(len(pdf), 60)):
                    img = pdf[i].render(scale=1.5).to_pil().convert("RGB")
                    if img.width > 1600: img = img.resize((1600, int(img.height * 1600 / img.width)))
                    buf = io.BytesIO(); img.save(buf, "JPEG", quality=80)
                    slides.append(dict(title=f"Trang {i + 1}", bullets=[], image=add_image(buf.getvalue(), "jpg")))
            else:
                from pptx import Presentation
                from pptx.enum.shapes import MSO_SHAPE_TYPE
                prs = Presentation(io.BytesIO(data))
                for sl in list(prs.slides)[:80]:
                    title, bullets, best = "", [], None
                    tshape = sl.shapes.title
                    if tshape is not None and tshape.has_text_frame: title = tshape.text_frame.text.strip()
                    for sh in sl.shapes:
                        if sh.shape_type == MSO_SHAPE_TYPE.PICTURE and sh.image.ext.lower() in ("png", "jpg", "jpeg") and (best is None or sh.width * sh.height > best.width * best.height): best = sh
                        if sh is tshape or not getattr(sh, "has_text_frame", False) or not sh.has_text_frame: continue
                        for p in sh.text_frame.paragraphs:
                            t = "".join(r.text for r in p.runs).strip()
                            if t: bullets.append(t[:200])
                    if not title and bullets: title = bullets.pop(0)
                    slide = dict(title=title[:200] or f"Slide {len(slides) + 1}", bullets=bullets[:10])
                    if best is not None: slide["image"] = add_image(best.image.blob, "jpg" if best.image.ext.lower() in ("jpg", "jpeg") else "png")
                    slides.append(slide)
        except HTTPException: raise
        except Exception:
            for p in files: storage.delete(p)
            raise HTTPException(400, "Không đọc được tệp này. Hãy kiểm tra tệp không bị hỏng hoặc đặt mật khẩu")
        if not slides:
            raise HTTPException(400, "Tệp không có trang nào để chiếu")
        DECK_FILES[tid] = files
        return dict(title=Path(file.filename or "Bài giảng").stem[:200], slides=slides)

    @r.get("/tables/{tid}/deck/{idx}")
    def deck_image(tid: str, idx: int, request: Request, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        member_table(db, tid, user)
        files = DECK_FILES.get(tid, [])
        if idx < 0 or idx >= len(files): raise HTTPException(404, "Không có trang này")
        import mimetypes
        return storage.serve(files[idx], media_type=mimetypes.guess_type(files[idx])[0] or "image/jpeg", inline=True, request=request)

    # Cấu hình STUN/TURN cho WebRTC để mic/camera nối được giữa hai mạng khác nhau (Metered, Cloudflare hoặc tự cấu hình).
    @r.get("/ice")
    def ice(user: m.User = Depends(any_member)):
        """Cấu hình STUN/TURN cho cuộc gọi. Ưu tiên dịch vụ TURN riêng nếu đã đặt biến môi trường:
        - Metered: METERED_APP (ví dụ ten-app.metered.live) và METERED_API_KEY
        - Cloudflare: CF_TURN_KEY_ID và CF_TURN_API_TOKEN
        - Tự cấu hình: TURN_URLS (cách nhau dấu phẩy), TURN_USERNAME, TURN_CREDENTIAL
        Không đặt gì thì dùng máy chủ TURN công cộng (kém ổn định hơn)."""
        stun = dict(urls=["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"])
        cached = ICE_CACHE.get("v")
        if cached and time.time() - cached[0] < 600: return cached[1]
        out = None
        try:
            import httpx
            app_, key_ = os.getenv("METERED_APP", "").strip(), os.getenv("METERED_API_KEY", "").strip()
            cf_id, cf_tok = os.getenv("CF_TURN_KEY_ID", "").strip(), os.getenv("CF_TURN_API_TOKEN", "").strip()
            if app_ and key_:
                host = app_ if "." in app_ else f"{app_}.metered.live"
                rr = httpx.get(f"https://{host}/api/v1/turn/credentials", params={"apiKey": key_}, timeout=8)
                if rr.status_code == 200 and isinstance(rr.json(), list): out = dict(iceServers=[stun, *rr.json()], custom=True)
            elif cf_id and cf_tok:
                rr = httpx.post(f"https://rtc.live.cloudflare.com/v1/turn/keys/{cf_id}/credentials/generate-ice-servers", headers={"Authorization": f"Bearer {cf_tok}"}, json={"ttl": 86400}, timeout=8)
                if rr.status_code in (200, 201) and rr.json().get("iceServers"): out = dict(iceServers=[stun, *rr.json()["iceServers"]], custom=True)
        except Exception as e:  # dịch vụ TURN lỗi thì dùng cấu hình dự phòng bên dưới
            print(f"[ice] lỗi lấy TURN: {e!r}", flush=True)
        if out is None:
            urls = [u.strip() for u in os.getenv("TURN_URLS", "").split(",") if u.strip()]
            if urls and os.getenv("TURN_USERNAME") and os.getenv("TURN_CREDENTIAL"):
                out = dict(iceServers=[stun, dict(urls=urls, username=os.getenv("TURN_USERNAME"), credential=os.getenv("TURN_CREDENTIAL"))], custom=True)
            else:
                out = dict(iceServers=[stun, dict(urls=["turn:openrelay.metered.ca:80", "turn:openrelay.metered.ca:443", "turn:openrelay.metered.ca:443?transport=tcp"], username="openrelayproject", credential="openrelayproject")], custom=False)
        if out["custom"]: ICE_CACHE["v"] = (time.time(), out)
        return out

    @r.get("/mine")
    def my_table(user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        """Bàn đang ngồi của mình (học viên hoặc giảng viên đã được duyệt); không ngồi bàn nào thì trả null."""
        sweep(db)
        mem = db.scalar(select(m.StudyMember).where(m.StudyMember.user_id == user.id))
        t = db.get(m.StudyTable, mem.table_id) if mem else None
        return serialize(db, t, user) if t else None

    @r.post("/tables/{tid}/request")
    def request_join(tid: str, user: m.User = Depends(teacher_user), db: Session = Depends(get_db)):
        t = db.get(m.StudyTable, tid)
        if not t: raise HTTPException(404, "Bàn này không còn nữa")
        if any(x.user_id == user.id for x in t.members): return dict(status="duyet")
        ex = db.scalar(select(m.StudyRequest).where(m.StudyRequest.table_id == tid, m.StudyRequest.teacher_id == user.id, m.StudyRequest.status == "cho"))
        if ex: return dict(status="cho")
        db.add(m.StudyRequest(table_id=tid, teacher_id=user.id, status="cho", created_at=iso(utcnow()))); db.commit()
        return dict(status="cho")

    def owned_request(db: Session, rid: int, user: m.User) -> tuple[m.StudyRequest, m.StudyTable]:
        rq = db.get(m.StudyRequest, rid)
        t = db.get(m.StudyTable, rq.table_id) if rq else None
        if not rq or not t: raise HTTPException(404, "Yêu cầu này không còn nữa")
        if t.owner_id != user.id: raise HTTPException(403, "Chỉ người mở bàn mới duyệt được")
        return rq, t

    @r.post("/requests/{rid}/approve")
    def approve(rid: int, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        rq, t = owned_request(db, rid, user)
        if rq.status != "cho": return dict(status=rq.status)
        tu = db.get(m.User, rq.teacher_id)
        if not tu: raise HTTPException(404, "Không tìm thấy giảng viên")
        if len(t.members) >= t.capacity: raise HTTPException(409, "Bàn đã đủ người, chưa duyệt thêm được")
        leave_all(db, tu, except_id=t.id)
        db.refresh(t)
        seat(db, t, tu)
        rq.status = "duyet"; db.commit()
        return dict(status="duyet")

    @r.post("/requests/{rid}/decline")
    def decline(rid: int, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        rq, _ = owned_request(db, rid, user)
        if rq.status == "cho": rq.status = "tu-choi"; db.commit()
        return dict(status=rq.status)

    @r.get("/tables/{tid}/invite")
    def invite_info(tid: str, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        """Thông tin cho người nhận lời mời: tên bàn, có mật khẩu không, còn chỗ không (không lộ tên người ngồi)."""
        t = db.get(m.StudyTable, tid)
        if not t: raise HTTPException(404, "Bàn này không còn nữa")
        return dict(id=t.id, name=t.name, locked=bool(t.password_hash), memberCount=len(t.members), capacity=t.capacity,
                    joined=any(x.user_id == user.id for x in t.members))

    # ---------- Mời theo tên đăng nhập, đặt lịch bàn học, thông báo qua chuông ----------
    def find_users(db: Session, names: list[str]) -> list[m.User]:
        out, missing = [], []
        for raw in names:
            nm = raw.strip().lstrip("@").lower()
            if not nm: continue
            u = db.scalar(select(m.User).where(func.lower(m.User.username) == nm))
            if not u: missing.append(raw.strip()); continue
            if all(x.id != u.id for x in out): out.append(u)
        if missing: raise HTTPException(400, "Không tìm thấy tên đăng nhập: " + ", ".join(missing))
        return out

    # ---------- ĐẶT LỊCH PHÒNG HỌC (cập nhật 2026-11-27) ----------
    # Quy tắc: bắt đầu cách hiện tại ít nhất 30 phút; kết thúc sau bắt đầu; dài 30 phút đến 8 giờ;
    # một người không được ở hai phòng trùng giờ; có chủ phòng và thư ký;
    # tài liệu "trước buổi" do chủ phòng/thư ký tải lên trước giờ bắt đầu; bản "tổng hợp" chỉ thư ký tải sau giờ kết thúc.
    def sc_end(sc: m.StudySchedule) -> str:
        return sc.end_at or iso(parse(sc.start_at) + timedelta(minutes=DEFAULT_LEN_MIN))

    def sc_people(sc: m.StudySchedule) -> list[str]:
        """Chủ phòng + những người đã nhận tham gia (người bị coi là bận trong khung giờ này)."""
        return [sc.owner_id, *[u for u in (sc.participants or []) if u != sc.owner_id]]

    def sc_secretary(sc: m.StudySchedule) -> str:
        return sc.secretary_id or sc.owner_id

    def can_see(sc: m.StudySchedule, uid: str) -> bool:
        return sc.open_all or uid in sc_people(sc) or uid in (sc.invitees or [])

    def clash(db: Session, uid: str, start: str, end: str, skip: str | None = None) -> m.StudySchedule | None:
        """Tìm phòng khác mà người này đang ở và trùng giờ (giao nhau thật sự, nối tiếp nhau thì không tính)."""
        rows = db.scalars(select(m.StudySchedule).where(m.StudySchedule.start_at < end, m.StudySchedule.start_at >= iso(parse(start) - timedelta(hours=MAX_LEN_H)))).all()
        for sc in rows:
            if sc.id != skip and uid in sc_people(sc) and sc_end(sc) > start: return sc
        return None

    def clash_msg(sc: m.StudySchedule, prefix: str) -> str:
        return f"{prefix} đã tham gia phòng «{sc.title}» ({vn_time(sc.start_at)} – {parse(sc_end(sc)).astimezone(VN).strftime('%H:%M')}) trùng giờ với buổi này"

    def to_utc(raw: str) -> datetime:
        try:
            d = datetime.fromisoformat((raw or "").replace("Z", "+00:00"))
            return (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).astimezone(timezone.utc).replace(second=0, microsecond=0)
        except ValueError: raise HTTPException(400, "Thời gian không hợp lệ")

    def phase(sc: m.StudySchedule) -> str:
        now = iso(utcnow())
        return "sap-dien-ra" if now < sc.start_at else ("dang-dien-ra" if now < sc_end(sc) else "da-ket-thuc")

    def ser_file(db: Session, f: m.StudyScheduleFile) -> dict:
        u = db.get(m.User, f.uploader_id)
        return dict(id=f.id, kind=f.kind, name=f.name, size=f.size, at=f.at, uploader=who(u) if u else "")

    def ser_schedule(db: Session, sc: m.StudySchedule, me: m.User) -> dict:
        owner = db.get(m.User, sc.owner_id)
        mine = sc.owner_id == me.id
        tid = sc.table_id if sc.table_id and db.get(m.StudyTable, sc.table_id) else None
        user_of = lambda uid: db.get(m.User, uid)
        people = [dict(id=uid, name=who(u), username=u.username or "") for uid in sc_people(sc) if (u := user_of(uid))]
        invited = [who(u) for uid in (sc.invitees or []) if uid not in sc_people(sc) and (u := user_of(uid))]
        sec = user_of(sc_secretary(sc))
        joined = me.id in sc_people(sc)
        files = [ser_file(db, f) for f in db.scalars(select(m.StudyScheduleFile).where(m.StudyScheduleFile.schedule_id == sc.id).order_by(m.StudyScheduleFile.at)).all()] if (joined or me.id in (sc.invitees or [])) else []
        st = phase(sc)
        open_from = iso(parse(sc.start_at) - timedelta(minutes=OPEN_EARLY_MIN))
        return dict(id=sc.id, title=sc.title, startAt=sc.start_at, endAt=sc_end(sc), ownerName=who(owner) if owner else "", mine=mine,
                    invitees=invited, participants=people, openAll=bool(sc.open_all), secretaryId=sc_secretary(sc), secretaryName=who(sec) if sec else "",
                    isSecretary=sc_secretary(sc) == me.id, joined=joined, invited=me.id in (sc.invitees or []), phase=st,
                    canOpen=mine and st != "da-ket-thuc" and iso(utcnow()) >= open_from, openFrom=open_from, files=files, tableId=tid)

    def get_sc(db: Session, sid: str) -> m.StudySchedule:
        sc = db.get(m.StudySchedule, sid)
        if not sc: raise HTTPException(404, "Lịch này không còn nữa")
        return sc

    @r.post("/schedules")
    def create_schedule(body: ScheduleIn, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        title = " ".join(body.title.split())
        if len(title) < 2: raise HTTPException(400, "Hãy đặt tên cho buổi học nhóm")
        st = to_utc(body.startAt)
        en = to_utc(body.endAt) if body.endAt else st + timedelta(minutes=DEFAULT_LEN_MIN)
        now = utcnow()
        # cho lệch 1 phút vì giờ máy người dùng và máy chủ có thể chênh nhau
        if st < now + timedelta(minutes=MIN_LEAD_MIN - 1): raise HTTPException(400, f"Giờ bắt đầu phải cách hiện tại ít nhất {MIN_LEAD_MIN} phút (sớm nhất {(now + timedelta(minutes=MIN_LEAD_MIN)).astimezone(VN).strftime('%H:%M')})")
        if en <= st: raise HTTPException(400, "Giờ kết thúc phải sau giờ bắt đầu")
        if en - st < timedelta(minutes=MIN_LEN_MIN): raise HTTPException(400, f"Buổi học phải kéo dài ít nhất {MIN_LEN_MIN} phút")
        if en - st > timedelta(hours=MAX_LEN_H): raise HTTPException(400, f"Một buổi dài tối đa {MAX_LEN_H} giờ")
        if st > now + timedelta(days=90): raise HTTPException(400, "Chỉ đặt lịch trong vòng 90 ngày tới")
        if len(body.usernames) > 20: raise HTTPException(400, "Mời tối đa 20 người một buổi")
        if db.scalar(select(func.count()).select_from(m.StudySchedule).where(m.StudySchedule.owner_id == user.id, m.StudySchedule.start_at >= iso(now))) >= 20:
            raise HTTPException(400, "Bạn đang có quá nhiều lịch sắp tới, hãy xóa bớt")
        if (c := clash(db, user.id, iso(st), iso(en))): raise HTTPException(409, clash_msg(c, "Bạn"))
        guests = [u for u in find_users(db, body.usernames) if u.id != user.id]
        sec_id, parts = None, []
        if (body.secretary or "").strip():
            (sec,) = find_users(db, [body.secretary])
            if sec.id != user.id:
                if (c := clash(db, sec.id, iso(st), iso(en))): raise HTTPException(409, clash_msg(c, f"Thư ký {who(sec)}"))
                sec_id, parts = sec.id, [sec.id]  # thư ký được tính là đã tham gia
                if all(g.id != sec.id for g in guests): guests.append(sec)
        sc = m.StudySchedule(id="l" + uuid.uuid4().hex[:8], owner_id=user.id, title=title[:60], start_at=iso(st), end_at=iso(en), invitees=[u.id for u in guests],
                             participants=parts, secretary_id=sec_id, open_all=bool(body.openAll), created_at=iso(now))
        db.add(sc)
        when = f"{vn_time(sc.start_at)} – {en.astimezone(VN).strftime('%H:%M')}"
        for u in guests:
            notify(db, u, f"{who(user)} {'chọn bạn làm thư ký cho' if u.id == sec_id else 'mời bạn vào'} phòng học «{sc.title}» lúc {when}" + ("" if u.id == sec_id else ". Bấm «Tham gia» để giữ chỗ"), "/hoc-chung")
        db.commit()
        return ser_schedule(db, sc, user)

    @r.get("/schedules")
    def list_schedules(user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        remind_due(db)
        since = iso(utcnow() - timedelta(days=KEEP_DAYS))  # giữ buổi đã xong 7 ngày để thư ký kịp tải bản tổng hợp
        rows = db.scalars(select(m.StudySchedule).where(m.StudySchedule.start_at >= iso(parse(since) - timedelta(hours=MAX_LEN_H))).order_by(m.StudySchedule.start_at)).all()
        return [ser_schedule(db, sc, user) for sc in rows if sc_end(sc) >= since and can_see(sc, user.id)]

    @r.post("/schedules/{sid}/join")
    def join_schedule(sid: str, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        """Nhận tham gia một phòng đã đặt lịch: phải được mời (hoặc phòng mở cho mọi người) và không trùng giờ với phòng khác."""
        sc = get_sc(db, sid)
        if user.id in sc_people(sc): return ser_schedule(db, sc, user)
        if not (sc.open_all or user.id in (sc.invitees or [])): raise HTTPException(403, "Phòng này chỉ dành cho người được mời")
        if phase(sc) == "da-ket-thuc": raise HTTPException(400, "Buổi này đã kết thúc")
        if len(sc_people(sc)) >= 21: raise HTTPException(400, "Phòng đã đủ người")
        if (c := clash(db, user.id, sc.start_at, sc_end(sc), skip=sc.id)): raise HTTPException(409, clash_msg(c, "Bạn"))
        sc.participants = [*(sc.participants or []), user.id]
        if (o := db.get(m.User, sc.owner_id)): notify(db, o, f"{who(user)} đã nhận tham gia phòng «{sc.title}»", "/hoc-chung")
        db.commit()
        return ser_schedule(db, sc, user)

    @r.post("/schedules/{sid}/leave")
    def leave_schedule(sid: str, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        sc = get_sc(db, sid)
        if user.id == sc.owner_id: raise HTTPException(400, "Chủ phòng không rời được, hãy xóa lịch nếu muốn hủy")
        sc.participants = [u for u in (sc.participants or []) if u != user.id]
        if sc.secretary_id == user.id: sc.secretary_id = None  # thư ký rời thì chủ phòng kiêm thư ký
        if (o := db.get(m.User, sc.owner_id)): notify(db, o, f"{who(user)} đã rời phòng «{sc.title}»", "/hoc-chung")
        db.commit()
        return ser_schedule(db, sc, user)

    @r.post("/schedules/{sid}/secretary")
    def set_secretary(sid: str, body: SecretaryIn, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        """Chủ phòng chọn thư ký trong số người đã tham gia (để trống = chủ phòng kiêm thư ký)."""
        sc = get_sc(db, sid)
        if sc.owner_id != user.id: raise HTTPException(403, "Chỉ chủ phòng mới chọn thư ký")
        uid = body.userId or None
        if uid and uid not in sc_people(sc): raise HTTPException(400, "Thư ký phải là người đã tham gia phòng")
        sc.secretary_id = None if uid == sc.owner_id else uid
        if uid and uid != sc.owner_id and (u := db.get(m.User, uid)): notify(db, u, f"Bạn được chọn làm thư ký phòng «{sc.title}»", "/hoc-chung")
        db.commit()
        return ser_schedule(db, sc, user)

    @r.post("/schedules/{sid}/files")
    def upload_schedule_file(sid: str, file: UploadFile = File(...), kind: str = Form("truoc"), user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        sc = get_sc(db, sid)
        now = iso(utcnow())
        if kind == "truoc":
            if user.id not in (sc.owner_id, sc_secretary(sc)): raise HTTPException(403, "Chỉ chủ phòng hoặc thư ký mới tải tài liệu trước buổi")
            if now >= sc.start_at: raise HTTPException(400, "Đã đến giờ học, không tải thêm tài liệu trước buổi được nữa")
        elif kind == "tong-hop":
            if user.id != sc_secretary(sc): raise HTTPException(403, "Chỉ thư ký mới tải bản tổng hợp")
            if now < sc_end(sc): raise HTTPException(400, "Bản tổng hợp chỉ tải lên sau khi buổi học kết thúc")
        else: raise HTTPException(400, "Loại tệp không hợp lệ")
        ext = Path(file.filename or "").suffix.lower().lstrip(".")
        if CHAT_TYPES.get(ext) not in ("file", "image"): raise HTTPException(400, "Chỉ nhận tệp pdf, Word, PowerPoint, Excel, txt, csv, zip hoặc ảnh")
        f = file.file; f.seek(0, 2); size = f.tell(); f.seek(0)
        if size == 0: raise HTTPException(400, "Tệp trống")
        if size > CHAT_MAX_MB * 1024 * 1024: raise HTTPException(413, f"Tệp quá lớn (tối đa {CHAT_MAX_MB} MB)")
        if db.scalar(select(func.count()).select_from(m.StudyScheduleFile).where(m.StudyScheduleFile.schedule_id == sid)) >= 20: raise HTTPException(400, "Mỗi phòng tối đa 20 tệp")
        fid = "f" + uuid.uuid4().hex[:10]
        path = storage.save(f, f"lich-{sid}-{fid}.{ext}")
        db.add(m.StudyScheduleFile(id=fid, schedule_id=sid, kind=kind, name=(file.filename or f"tep.{ext}")[:120], path=path, size=size, uploader_id=user.id, at=now))
        if kind == "tong-hop":
            for uid in sc_people(sc):
                if uid != user.id and (u := db.get(m.User, uid)): notify(db, u, f"Thư ký đã tải bản tổng hợp phòng «{sc.title}»", "/hoc-chung")
        db.commit()
        return ser_schedule(db, sc, user)

    @r.get("/schedule-files/{fid}")
    def schedule_file(fid: str, request: Request, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        f = db.get(m.StudyScheduleFile, fid)
        sc = db.get(m.StudySchedule, f.schedule_id) if f else None
        if not f or not sc: raise HTTPException(404, "Không tìm thấy tệp")
        if not (user.id in sc_people(sc) or user.id in (sc.invitees or [])): raise HTTPException(403, "Chỉ thành viên phòng mới mở được tệp")
        import mimetypes
        return storage.serve(f.path, media_type=mimetypes.guess_type(f.name)[0] or "application/octet-stream", filename=f.name, request=request)

    @r.delete("/schedule-files/{fid}")
    def delete_schedule_file(fid: str, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        f = db.get(m.StudyScheduleFile, fid)
        if not f: return {"ok": True}
        sc = db.get(m.StudySchedule, f.schedule_id)
        if user.id not in (f.uploader_id, sc.owner_id if sc else None): raise HTTPException(403, "Chỉ người tải lên hoặc chủ phòng mới xóa được")
        storage.delete(f.path); db.delete(f); db.commit()
        return {"ok": True}

    @r.delete("/schedules/{sid}")
    def delete_schedule(sid: str, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        sc = db.get(m.StudySchedule, sid)
        if not sc: return {"ok": True}
        if sc.owner_id != user.id: raise HTTPException(403, "Chỉ chủ phòng mới xóa được")
        if phase(sc) == "sap-dien-ra":
            for uid in {*(sc.invitees or []), *(sc.participants or [])}:
                if u := db.get(m.User, uid): notify(db, u, f"{who(user)} đã hủy buổi học nhóm «{sc.title}»", "/hoc-chung")
        for f in db.scalars(select(m.StudyScheduleFile).where(m.StudyScheduleFile.schedule_id == sid)).all():
            storage.delete(f.path); db.delete(f)
        db.delete(sc); db.commit()
        return {"ok": True}

    @r.post("/schedules/{sid}/open")
    def open_schedule(sid: str, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        """Chủ phòng mở bàn cho buổi học (sớm nhất 15 phút trước giờ bắt đầu) và báo cho người tham gia, người được mời."""
        sc = get_sc(db, sid)
        if sc.owner_id != user.id: raise HTTPException(403, "Chỉ chủ phòng mới mở bàn được")
        if phase(sc) == "da-ket-thuc": raise HTTPException(400, "Buổi này đã kết thúc")
        if iso(utcnow()) < iso(parse(sc.start_at) - timedelta(minutes=OPEN_EARLY_MIN)): raise HTTPException(400, f"Chỉ mở bàn được từ {OPEN_EARLY_MIN} phút trước giờ bắt đầu")
        t = db.get(m.StudyTable, sc.table_id) if sc.table_id else None
        if not t:
            leave_all(db, user)
            t = m.StudyTable(id="b" + uuid.uuid4().hex[:8], name=sc.title[:60], course_id=None, owner_id=user.id, created_at=iso(utcnow()), capacity=6, password_hash=None)
            db.add(t); db.flush()
            seat(db, t, user)
            sc.table_id = t.id
            for uid in {*(sc.invitees or []), *(sc.participants or [])}:
                if u := db.get(m.User, uid): notify(db, u, f"Bàn «{sc.title}» đã mở, bấm để vào ngay", f"/hoc-chung?moi={t.id}")
            db.commit()
        return serialize(db, t, user)

    @r.post("/tables/{tid}/invite-user")
    def invite_user(tid: str, body: InviteUserIn, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        t = db.get(m.StudyTable, tid)
        if not t or not any(x.user_id == user.id for x in t.members): raise HTTPException(403, "Chỉ người đang ngồi trong bàn mới mời được")
        (u,) = find_users(db, [body.username]) or (None,)
        if not u: raise HTTPException(400, "Hãy nhập tên đăng nhập")
        if u.id == user.id: raise HTTPException(400, "Đó là tên đăng nhập của bạn")
        link = f"/hoc-chung?moi={t.id}"
        if db.scalar(select(m.Notification.id).where(m.Notification.user_id == u.id, m.Notification.link == link, m.Notification.read.is_(False))):
            return {"ok": True, "already": True}
        notify(db, u, f"{who(user)} mời bạn vào bàn «{t.name}»", link)
        db.commit()
        return {"ok": True, "name": who(u)}

    @r.post("/tables/{tid}/password")
    def set_password(tid: str, body: PasswordIn, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        t = db.get(m.StudyTable, tid)
        if not t: raise HTTPException(404, "Bàn này không còn nữa")
        if t.owner_id != user.id: raise HTTPException(403, "Chỉ người mở bàn mới đổi được mật khẩu")
        pw = clean_pw(body.password)
        t.password_hash = hash_table_pw(pw) if pw else None
        db.commit()
        return serialize(db, t, user)

    @r.post("/tables/{tid}/leave")
    def leave(tid: str, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        t = db.get(m.StudyTable, tid)
        if not t: return {"ok": True}
        mem = next((x for x in t.members if x.user_id == user.id), None)
        if mem:
            t.members.remove(mem); db.flush()
            after_leave(db, t, user)
            db.commit()
        return {"ok": True}

    @r.post("/tables/{tid}/ping")
    def ping(tid: str, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        t = db.get(m.StudyTable, tid)
        mem = next((x for x in t.members if x.user_id == user.id), None) if t else None
        if not mem: raise HTTPException(404, "Bạn không còn ngồi ở bàn này")
        mem.last_seen = iso(utcnow()); db.commit()
        return {"ok": True}

    @r.delete("/tables/{tid}")
    def delete(tid: str, user: m.User = Depends(any_member), db: Session = Depends(get_db)):
        t = db.get(m.StudyTable, tid)
        if not t: return {"ok": True}
        if t.owner_id != user.id: raise HTTPException(403, "Chỉ người mở bàn mới xóa được bàn")
        purge(db, t); db.commit()
        return {"ok": True}

    return r
