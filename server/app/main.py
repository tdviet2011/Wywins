"""API cho MOOC Trợ lý Giảng viên. Chạy: uvicorn app.main:app --reload --port 8000
JSON trả về dùng camelCase để khớp kiểu dữ liệu bên giao diện (src/types/domain.ts)."""
import hashlib
import hmac
import json
import os
import secrets
import re
import time
import uuid
from datetime import datetime, timedelta
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from starlette.requests import HTTPConnection
from sqlalchemy import and_, delete, func, inspect, or_, select, text
from pydantic import BaseModel
from sqlalchemy.orm import Session

from . import models as m
from . import slides as sl
from . import storage
from . import lesson_media
from . import video_export
from . import study
from . import polls  # Thăm dò nhanh: import trước create_all để tạo bảng polls, poll_votes
from . import summaries  # tổng kết buổi học nhóm (bảng study_summaries, phải import trước create_all)
from . import revise  # cập nhật giáo trình + thông báo cập nhật học liệu (phải import trước create_all)
from . import concepts
from . import google_auth  # đăng nhập / đăng ký bằng Google
from . import ai_text  # AI thật (Gemini) cho nút AI viết lại / chia slide; chưa có khóa thì giao diện dùng bản quy tắc
from . import learning_tools  # FAQ, ghi chú, flashcards của buổi học (bảng faqs, lesson_notes; import trước create_all)
from . import direct_messages  # nhắn tin trực tiếp (bảng direct_messages; import trước create_all)
from . import access  # phân quyền xem bài giảng theo lớp/email (bảng class_members, course_access; import trước create_all)
from . import reminders  # lịch nhắc + gửi email cho học viên (bảng email_reminders, email_logs; import trước create_all)
from .db import Base, SessionLocal, engine, get_db

MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "50"))
SESSION_DAYS = 30
PUBLIC_PATHS = {"/api/auth/register", "/api/auth/login", "/api/auth/google", "/api/auth/config", "/api/health", "/api/cron/send-due"}  # cron tự kiểm tra khóa CRON_SECRET (reminders.py)

Base.metadata.create_all(engine)


def auth_gate(request: HTTPConnection, db: Session = Depends(get_db)):
    """Mọi đường /api/* đều cần đăng nhập, trừ đăng ký, đăng nhập và kiểm tra sống (/api/health). WebSocket tự kiểm tra trong chính nó."""
    path = request.url.path.rstrip("/") or "/"
    if request.scope["type"] == "websocket": return
    if not (path == "/api" or path.startswith("/api/")) or path in PUBLIC_PATHS or request.scope.get("method") == "OPTIONS": return
    request.state.user = resolve_user(request, db)


app = FastAPI(title="MOOC Trợ lý Giảng viên API", dependencies=[Depends(auth_gate)])
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])

SEED = Path(__file__).with_name("seed_data.json")
now = lambda: datetime.now().strftime("%Y-%m-%d %H:%M")
today = lambda: datetime.now().strftime("%Y-%m-%d")

# Người dùng mặc định luôn có (tài khoản mẫu, chưa có đăng nhập thật)
# Tài khoản mẫu để thử: SĐT 0900000001 (giảng viên) / 0900000002 (học viên), mật khẩu 123456
DEFAULT_USERS = [
    dict(id="gv1", name="Nguyễn Minh Anh", title="TS.", role="giang-vien", unit="Khoa Kinh tế", phone="0900000001",
         birth_date="1985-03-12", gender="Nữ", school="Trường Đại học Kinh tế", major="Kinh tế học", specialty="Kinh tế vi mô, Nguyên lý kinh tế học", years=12),
    dict(id="hv1", name="Trần Hoài Nam", title="", role="hoc-vien", unit="Lớp KT-K47", phone="0900000002", birth_date="2004-08-20", gender="Nam"),
    # Thêm vài tài khoản thử để đăng nhập nhanh (chỉ có khi chạy trên máy với SEED_DEMO_USERS=1; mật khẩu đều là 123456)
    dict(id="gv2", name="Lê Quang Huy", title="ThS.", role="giang-vien", unit="Khoa Kinh tế", phone="0900000003",
         birth_date="1990-06-05", gender="Nam", school="Trường Đại học Kinh tế", major="Kinh tế học", specialty="Kinh tế vĩ mô", years=6),
    dict(id="hv2", name="Phạm Thu Hà", title="", role="hoc-vien", unit="Lớp KT-K47", phone="0900000004", birth_date="2004-02-11", gender="Nữ"),
    dict(id="hv3", name="Đỗ Gia Bảo", title="", role="hoc-vien", unit="Lớp KT-K47", phone="0900000005", birth_date="2003-11-30", gender="Nam"),
    dict(id="hv4", name="Vũ Khánh Linh", title="", role="hoc-vien", unit="Lớp KT-K46", phone="0900000006", birth_date="2003-09-18", gender="Nữ"),
]


# Băm mật khẩu bằng PBKDF2-SHA256 (200.000 vòng) kèm muối ngẫu nhiên. Database chỉ lưu chuỗi băm, không lưu mật khẩu gốc.
def hash_pw(pw: str) -> str:
    salt = secrets.token_hex(16)
    h = hashlib.pbkdf2_hmac("sha256", pw.encode(), bytes.fromhex(salt), 200_000).hex()
    return f"pbkdf2${salt}${h}"


MAX_PW_LEN = 128  # giới hạn độ dài mật khẩu: tránh bị gửi chuỗi khổng lồ bắt máy chủ băm tốn sức
DUMMY_HASH = None  # chuỗi băm giả (tạo lười), dùng để tài khoản không tồn tại cũng tốn thời gian như tài khoản có thật


# So mật khẩu nhập vào với chuỗi băm đã lưu (so sánh an toàn theo thời gian, tránh đoán dần).
def check_pw(pw: str, stored: str | None) -> bool:
    try:
        _, salt, h = (stored or "").split("$")
    except ValueError:
        return False
    return hmac.compare_digest(hashlib.pbkdf2_hmac("sha256", pw.encode(), bytes.fromhex(salt), 200_000).hex(), h)


def migrate():
    """Thêm cột mới vào database cũ (create_all không tự thêm cột)."""
    insp = inspect(engine)
    cols = [("lessons", "avatar_id", "VARCHAR"), ("lessons", "audio_path", "VARCHAR"),
            ("users", "phone", "VARCHAR"), ("users", "username", "VARCHAR"), ("users", "password_hash", "VARCHAR")]
    cols += [("users", c, "VARCHAR DEFAULT ''") for c in ("created_at", "birth_date", "gender", "email", "address", "school", "major", "specialty", "bio")]
    cols += [("users", "years", "INTEGER DEFAULT 0"), ("questions", "learner_id", "VARCHAR"), ("study_tables", "password_hash", "VARCHAR"), ("notifications", "user_id", "VARCHAR"),
            ("study_messages", "att_path", "VARCHAR"), ("study_messages", "att_name", "VARCHAR"), ("study_messages", "att_kind", "VARCHAR"), ("study_messages", "att_size", "INTEGER"), ("lessons", "live", "JSON")]
    cols += [("lessons", "concept_map", "JSON")]  # sơ đồ kiến thức (concepts.py)
    cols += [("lessons", "slide_media", "JSON")]
    cols += [("lessons", "video_job", "JSON")]
    cols += [("lesson_notes", "anchor", "JSON")]
    cols += [("users", "google_sub", "VARCHAR")]  # đăng nhập Google (google_auth.py)
    # Phân quyền xem bài giảng (access.py, 2026-11-29). Khóa có sẵn từ trước nhận 'cong-khai' để học viên đang học không bị mất bài.
    cols += [("users", "google_email", "VARCHAR"), ("courses", "access_mode", "VARCHAR DEFAULT 'cong-khai'"), ("courses", "access_classes", "JSON")]
    cols += [("users", "email_notify", "BOOLEAN DEFAULT TRUE")]  # nhận email nhắc lịch (reminders.py)
    cols += [("email_reminders", "extra_emails", "JSON"), ("email_reminders", "audience", "VARCHAR DEFAULT 'tat-ca'"), ("email_reminders", "learner_ids", "JSON")]  # ô nhập email người nhận (reminders.py)
    cols += [("study_schedules", "end_at", "VARCHAR"), ("study_schedules", "open_all", "BOOLEAN DEFAULT FALSE"), ("study_schedules", "secretary_id", "VARCHAR"), ("study_schedules", "participants", "JSON")]  # đặt lịch phòng học (study.py)
    for table, col, ddl in cols:
        if table in insp.get_table_names() and col not in [c["name"] for c in insp.get_columns(table)]:
            with engine.begin() as cx:
                cx.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}"))
                # Chỉ khóa ĐÃ xuất bản giữ 'cong-khai'; khóa chưa đăng phải được giảng viên chọn quyền xem lúc xuất bản.
                if (table, col) == ("courses", "access_mode"): cx.execute(text("UPDATE courses SET access_mode = '' WHERE status <> 'da-xuat-ban'"))


def snapshot(l) -> dict:
    """Chụp nội dung buổi học lúc xuất bản. Học viên luôn xem bản chụp này, nên giảng viên sửa buổi đã đăng không làm học viên thấy bản chưa duyệt."""
    media = lesson_media.current_media(l.segments, l.slide_media)
    segments = lesson_media.timing(l.segments, media)
    job = l.video_job or {}
    video_path = job.get("path") if job.get("state") == "ready" and job.get("signature") == video_export.export_signature(l) else None
    return dict(title=l.title, segments=l.segments, quiz=l.quiz, durationSec=round(segments[-1]["end"]) if media else l.duration_sec, outcomeIds=l.outcome_ids, sourceRefs=l.source_refs,
                audioPath=l.audio_path, slideMedia=media, avatarId=l.avatar_id, revision=uuid.uuid4().hex,
                videoPath=video_path,
                conceptMap={**concepts.normalize(l.concept_map, len(l.segments or []), len(l.quiz or [])), "updatedAt": l.concept_map.get("updatedAt")} if l.concept_map else None)  # sơ đồ đi cùng bản đăng (đã lọc chỉ số sai); học viên không thấy sơ đồ nháp


def backfill_live(db: Session):
    """Database cũ (trước khi có cột live): buổi đang "Đã đăng" thì lấy nội dung hiện tại làm bản cho học viên."""
    for l in db.scalars(select(m.Lesson)):
        if any(not s.get("id") for s in l.segments or []):
            l.segments = lesson_media.identify(l.segments)
        if l.state == "da-dang" and l.live is None:
            l.live = snapshot(l)
        if l.live and "revision" not in l.live:
            live = dict(l.live)
            old = live.get("segments") or []
            # Identical legacy slides share IDs. Draft-only edits keep their own IDs.
            match = [next((d for d in l.segments if {k:v for k,v in d.items() if k != "id"} == s), s) for s in old]
            live.update(segments=lesson_media.identify(match), audioPath=l.audio_path, slideMedia={}, avatarId=l.avatar_id, revision=uuid.uuid4().hex)
            l.live = live


# Chạy một lần khi server khởi động: nâng cấp database cũ, bổ sung bản cho học viên, tạo 2 tài khoản dùng thử nếu SEED_DEMO_USERS=1.
@app.on_event("startup")
def ensure_users():
    migrate()
    with SessionLocal() as db:
        backfill_live(db); video_export.interrupted(db); db.commit()
    if os.getenv("SEED_DEMO_USERS", "0") != "1": return  # server công khai: không tạo tài khoản mẫu
    with SessionLocal() as db:
        for u in DEFAULT_USERS:
            ex = db.get(m.User, u["id"])
            if not ex and db.scalar(select(m.User.id).where(m.User.phone == u["phone"])): continue  # SĐT đã có người thật dùng: bỏ qua, không làm server lỗi khi khởi động
            if not ex:
                db.add(m.User(**u, password_hash=hash_pw("123456"), created_at=now()))
            elif not ex.password_hash:  # database cũ: bổ sung thông tin đăng nhập cho tài khoản mẫu
                for k, v in u.items():
                    if not getattr(ex, k, None): setattr(ex, k, v)
                ex.password_hash = hash_pw("123456")
        db.commit()


# Vòng lặp nền gửi email theo lịch (mỗi 60 giây khi server thức). Đặt REMINDER_LOOP=0 để tắt (ví dụ khi chạy kiểm thử).
@app.on_event("startup")
def start_reminder_loop():
    if os.getenv("REMINDER_LOOP", "1") != "0": reminders.start_background_loop()


# Các hàm s_* đổi bản ghi database thành JSON (tên trường kiểu camelCase) để gửi cho giao diện web.
# ---------- Serializer ----------
def s_user(u): return dict(id=u.id, username=u.username or "", name=u.name, title=u.title or "", role=u.role, unit=u.unit or "", phone=u.phone or "", birthDate=u.birth_date or "", gender=u.gender or "", email=u.email or "", emailNotify=u.email_notify is not False, address=u.address or "", school=u.school or "", major=u.major or "", specialty=u.specialty or "", years=u.years or 0, bio=u.bio or "", createdAt=u.created_at or "")
def s_doc(d): return dict(id=d.id, courseId=d.course_id, name=d.name, kind=d.kind, sizeKb=d.size_kb, pages=d.pages, uploadedAt=d.uploaded_at, rightsConfirmed=d.rights_confirmed, hasFile=storage.exists(d.path))
def s_lesson(l, learner=False):
    d = dict(id=l.id, week=l.week, title=l.title, outcomeIds=l.outcome_ids, sourceRefs=l.source_refs, state=l.state, aiGenerated=l.ai_generated, durationSec=l.duration_sec, clipId=l.clip_id, segments=l.segments, quiz=l.quiz, avatarId=l.avatar_id, hasAudio=bool(l.audio_path), isLive=l.live is not None)
    if learner and l.live:  # học viên xem bản đã duyệt và đăng, không xem bản giảng viên đang sửa dở
        d.update({k: v for k, v in l.live.items() if k in d}); d["state"] = "da-dang"
    live = l.live if learner else None
    media = live.get("slideMedia", {}) if live else l.slide_media
    d["segments"] = lesson_media.timing(d["segments"], media, expose_stale=not learner)
    if media and d["segments"]:
        d["durationSec"] = round(d["segments"][-1]["end"])
    d["hasAudio"] = bool(live.get("audioPath") if live else l.audio_path)
    d["revision"] = live.get("revision") if live else None
    d["publishedVideo"] = bool(live and live.get("videoPath"))
    d["mediaPending"] = bool(not learner and l.live and (
        lesson_media.current_media(l.segments, l.slide_media) != l.live.get("slideMedia", {}) or l.audio_path != l.live.get("audioPath") or l.avatar_id != l.live.get("avatarId")
        or (l.segments or []) != l.live.get("segments", [])
        or ((l.video_job or {}).get("state") == "ready" and (l.video_job or {}).get("path") != l.live.get("videoPath"))
    ))
    return d
def s_course(c, learner=False):
    """Học viên chỉ thấy các buổi đã đăng, và không thấy tài liệu gốc của giảng viên."""
    lessons = [l for l in c.lessons if l.live is not None] if learner else c.lessons
    docs = [] if learner else [s_doc(d) for d in c.documents]
    return dict(id=c.id, code=c.code, title=c.title, audience=c.audience, weeks=c.weeks, status=c.status, step=c.step, instructorId=c.instructor_id, outcomes=c.outcomes, documents=docs, lessons=[s_lesson(l, learner) for l in lessons], updatedAt=c.updated_at, learners=c.learners,
                **({} if learner else dict(accessMode=c.access_mode or "", accessClasses=c.access_classes or [])))
def s_reply(r): return dict(author=r.author, text=r.text, at=r.at, fromInstructor=r.from_instructor)
def s_q(q): return dict(id=q.id, courseId=q.course_id, lessonId=q.lesson_id, clipId=q.clip_id, timestampSec=q.timestamp_sec, learnerName=q.learner_name, text=q.text, createdAt=q.created_at, status=q.status, replies=[s_reply(r) for r in q.replies])
# Điều kiện lọc thông báo của một người: đúng vai trò, và gửi riêng cho người đó hoặc gửi chung cho cả vai trò.
def mine_n(user): return and_(m.Notification.for_role == user.role, or_(m.Notification.user_id.is_(None), m.Notification.user_id == user.id))


def s_n(n): return dict(id=n.id, forRole=n.for_role, text=n.text, link=n.link, at=n.at, read=n.read)


# ---------- Đăng ký / đăng nhập / hồ sơ ----------
PHONE_RE = re.compile(r"^0\d{9,10}$")


def norm_phone(p: str) -> str:
    p = re.sub(r"[\s.\-]", "", p or "")
    if p.startswith("+84"): p = "0" + p[3:]
    return p


EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def norm_email(e: str | None) -> str:
    return (e or "").strip().lower()


def email_taken(db: Session, email: str, except_id: str | None = None) -> bool:
    q = select(m.User).where(func.lower(m.User.email) == email)
    if except_id: q = q.where(m.User.id != except_id)
    return db.scalars(q).first() is not None


USERNAME_RE = re.compile(r"^(?=.*[a-z])[a-z0-9_.]{3,30}$")


def norm_username(u: str | None) -> str:
    return (u or "").strip().lower()


def username_taken(db: Session, name: str, except_id: str | None = None) -> bool:
    q = select(m.User).where(m.User.username == name)
    if except_id: q = q.where(m.User.id != except_id)
    return db.scalars(q).first() is not None


def check_username(db: Session, name: str, except_id: str | None = None):
    if not USERNAME_RE.match(name): raise HTTPException(400, "Tên đăng nhập gồm 3-30 ký tự: chữ không dấu, số, dấu _ hoặc dấu chấm (có ít nhất 1 chữ cái)")
    if username_taken(db, name, except_id): raise HTTPException(409, "Tên đăng nhập này đã có người dùng")


def _token(authorization: str | None) -> str:
    return (authorization or "").removeprefix("Bearer ").strip()


# XÁC THỰC: đọc token đăng nhập, kiểm tra phiên còn hạn (30 ngày) và trả về người dùng; sai hoặc hết hạn thì trả lỗi 401.
def resolve_user(request: Request, db: Session) -> m.User:
    """Lấy người dùng từ header Authorization: Bearer <token>, hoặc ?token= (cho thẻ audio và liên kết tải về)."""
    token = _token(request.headers.get("authorization")) or request.query_params.get("token", "").strip()
    sess = db.get(m.AuthSession, token) if token else None
    if sess:
        try: age = datetime.now() - datetime.strptime(sess.created_at, "%Y-%m-%d %H:%M")
        except ValueError: age = timedelta(0)
        if age > timedelta(days=SESSION_DAYS):
            db.delete(sess); db.commit(); sess = None
    user = db.get(m.User, sess.user_id) if sess else None
    if not user: raise HTTPException(401, "Phiên đăng nhập đã hết, hãy đăng nhập lại")
    return user


def current_user(request: Request, db: Session = Depends(get_db)) -> m.User:
    user = getattr(request.state, "user", None)
    return user if user is not None else resolve_user(request, db)


# PHÂN QUYỀN: dùng Depends(teacher) cho API chỉ giảng viên được gọi, Depends(learner_only) cho API chỉ học viên được gọi.
def teacher(user: m.User = Depends(current_user)) -> m.User:
    if user.role != "giang-vien": raise HTTPException(403, "Chỉ giảng viên mới làm được thao tác này")
    return user


def learner_only(user: m.User = Depends(current_user)) -> m.User:
    if user.role != "hoc-vien": raise HTTPException(403, "Chỉ học viên mới đặt được câu hỏi")
    return user


# Kiểm tra quyền sở hữu: giảng viên chỉ thao tác trên khóa học và buổi học của chính mình.
def own_course(db: Session, cid: str, user: m.User) -> m.Course:
    """Khóa học của chính giảng viên đang đăng nhập (404 nếu không có, 403 nếu của người khác)."""
    c = db.get(m.Course, cid)
    if not c: raise HTTPException(404, "Không tìm thấy khóa học")
    if c.instructor_id != user.id: raise HTTPException(403, "Đây không phải khóa học của bạn")
    return c


def own_lesson(db: Session, lid: str, user: m.User, lock=False) -> m.Lesson:
    l = db.get(m.Lesson, lid, with_for_update=lock, populate_existing=lock)
    if not l: raise HTTPException(404, "Không tìm thấy buổi học")
    if l.course.instructor_id != user.id: raise HTTPException(403, "Đây không phải khóa học của bạn")
    return l


def upload_size(file: UploadFile) -> int:
    f = file.file
    f.seek(0, 2); n = f.tell(); f.seek(0)
    if n > MAX_UPLOAD_MB * 1024 * 1024: raise HTTPException(413, f"Tệp quá lớn (tối đa {MAX_UPLOAD_MB} MB)")
    return n


# Xóa khóa học kèm câu hỏi, trả lời, bản thu và tệp tài liệu (tệp đang dùng chung với khóa khác thì giữ lại).
def delete_course_rows(db: Session, courses: list[m.Course]):
    """Xóa khóa học cùng câu hỏi, trả lời và tệp (tệp dùng chung với khóa khác thì giữ lại)."""
    ids = [c.id for c in courses]
    if not ids: return
    revise.cleanup(db, course_ids=ids)  # phiên bản tài liệu, lần rà soát, mô tả cập nhật của các khóa này
    qids = select(m.Question.id).where(m.Question.course_id.in_(ids))
    db.execute(delete(m.Reply).where(m.Reply.question_id.in_(qids)))
    db.execute(delete(m.Question).where(m.Question.course_id.in_(ids)))
    polls.delete_for_courses(db, ids)  # xóa thăm dò và phiếu của khóa
    reminders.delete_for_courses(db, ids)  # xóa lịch gửi mail gắn với khóa
    learning_tools.delete_for_courses(db, ids)  # xóa FAQ, ghi chú, flashcards của khóa
    access.delete_for_courses(db, ids)  # xóa chỉnh quyền riêng (thêm riêng / chặn) của khóa
    for c in courses:
        for l in c.lessons:
            for path in lesson_media.media_paths(l.slide_media, l.live) | {l.audio_path, (l.live or {}).get("audioPath")}:
                storage.delete(path)
            video_export.remove_files(l)
        for d in c.documents:
            if d.path and not db.scalar(select(m.Document.id).where(m.Document.path == d.path, m.Document.course_id != c.id)) \
                    and not db.scalar(select(revise.DocVersion.id).where(revise.DocVersion.path == d.path).limit(1)): storage.delete(d.path)  # cleanup ở trên đã xóa phiên bản của khóa này, còn lại là của khóa khác
        db.execute(delete(m.Notification).where(m.Notification.link.like(f"/hoc/{c.id}/%")))  # thông báo trỏ tới khóa đã xóa thì bỏ luôn, tránh bấm vào trang trống
        db.delete(c)
    db.flush()


app.include_router(study.build_router(current_user, resolve_user))
app.include_router(polls.build_router(current_user, teacher, own_course, own_lesson, study.notify))  # /api/polls
app.include_router(summaries.build_router(current_user))  # API tổng kết buổi học nhóm
app.include_router(revise.build_router(current_user, teacher, own_course, own_lesson, upload_size, s_doc, s_lesson))
app.include_router(concepts.build_router(current_user, own_lesson))  # sơ đồ kiến thức
app.include_router(reminders.build_router(current_user, teacher, own_course))  # lịch nhắc + gửi email (/api/reminders, /api/cron/send-due)
from . import calendar_view  # noqa: E402
app.include_router(calendar_view.build_router(current_user))  # lịch tổng quát /api/calendar (2026-11-27)
app.include_router(ai_text.build_router(teacher))  # /api/ai (2026-11-28)
app.include_router(access.build_router(teacher, own_course))  # /api/classes, /api/courses/{cid}/access: phân quyền xem bài giảng (2026-11-29)
app.include_router(learning_tools.build_router(current_user, teacher))  # FAQ, ghi chú, flashcards /api/learn (2026-11-28)
app.include_router(direct_messages.build_router(current_user))  # nhắn tin trực tiếp /api/dm (2026-11-27)
from . import slide_audio
app.include_router(slide_audio.build_router(current_user, teacher, own_lesson, upload_size, s_lesson))
app.include_router(video_export.build_router(current_user, teacher, own_lesson))


# Tạo phiên đăng nhập mới: sinh token ngẫu nhiên, lưu vào bảng auth_sessions, trả token cho trình duyệt.
def new_session(db: Session, user: m.User):
    token = secrets.token_urlsafe(32)
    db.add(m.AuthSession(token=token, user_id=user.id, created_at=now())); db.commit()
    return dict(token=token, user=s_user(user))


TITLES = ("", "CN.", "KS.", "ThS.", "TS.", "PGS.TS.", "GS.TS.")  # học vị cho phép (khớp TITLES ở web/src/lib/profile.ts)
app.include_router(google_auth.build_router(new_session, TITLES, now, current_user, s_user))  # /api/auth/config, /api/auth/google (2026-11-28)


class RegisterIn(BaseModel):
    name: str
    phone: str
    birthDate: str
    password: str
    role: str = "giang-vien"
    email: str | None = None
    username: str | None = None
    title: str | None = None
    gender: str | None = None
    className: str | None = None
    acceptTerms: bool = False
    acceptCopyright: bool = False


# ĐĂNG KÝ: kiểm tra điều khoản, SĐT, email, ngày sinh, mật khẩu, tên đăng nhập; tạo tài khoản rồi đăng nhập luôn.
@app.post("/api/auth/register")
def register(body: RegisterIn, db: Session = Depends(get_db)):
    if not body.acceptTerms: raise HTTPException(400, "Hãy đồng ý với Điều khoản sử dụng để đăng ký")
    if not body.acceptCopyright: raise HTTPException(400, "Hãy xác nhận ghi nhận bản quyền của Thân Đức Việt")
    phone = norm_phone(body.phone)
    name = " ".join(body.name.split())
    if len(name) < 2: raise HTTPException(400, "Hãy nhập họ và tên")
    if not PHONE_RE.match(phone): raise HTTPException(400, "Số điện thoại không hợp lệ (10 số, bắt đầu bằng 0)")
    try:
        bd = datetime.strptime(body.birthDate, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(400, "Ngày sinh không hợp lệ")
    if not (1930 <= bd.year <= datetime.now().year - 15): raise HTTPException(400, "Ngày sinh không hợp lệ")
    if len(body.password) < 6: raise HTTPException(400, "Mật khẩu cần ít nhất 6 ký tự")
    if len(body.password) > MAX_PW_LEN: raise HTTPException(400, f"Mật khẩu tối đa {MAX_PW_LEN} ký tự")
    if body.role not in ("giang-vien", "hoc-vien"): raise HTTPException(400, "Vai trò không hợp lệ")
    if db.scalar(select(m.User).where(m.User.phone == phone)): raise HTTPException(409, "Số điện thoại này đã có tài khoản")
    email = norm_email(body.email)
    if not email: raise HTTPException(400, "Hãy nhập email")
    if email:
        if not EMAIL_RE.match(email): raise HTTPException(400, "Email không hợp lệ")
        if email_taken(db, email): raise HTTPException(409, "Email này đã có tài khoản")
    username = norm_username(body.username)
    if username: check_username(db, username)
    title = (body.title or "").strip() if body.role == "giang-vien" else ""
    if title not in TITLES: raise HTTPException(400, "Học vị không hợp lệ")
    gender = (body.gender or "").strip()
    if gender not in ("", "Nam", "Nữ", "Khác"): raise HTTPException(400, "Giới tính không hợp lệ")
    if body.role == "hoc-vien" and not gender: raise HTTPException(400, "Hãy chọn giới tính")
    klass = " ".join((body.className or "").split())[:60] if body.role == "hoc-vien" else ""
    u = m.User(email=email, username=username or None, id=("gv-" if body.role == "giang-vien" else "hv-") + uuid.uuid4().hex[:8], name=name, title=title, role=body.role, unit=klass, gender=gender,
               phone=phone, password_hash=hash_pw(body.password), birth_date=body.birthDate, created_at=now())
    db.add(u); db.flush()
    return new_session(db, u)


class LoginIn(BaseModel):
    identifier: str | None = None  # số điện thoại hoặc email
    phone: str | None = None       # giữ để tương thích bản cũ
    password: str


# Chống dò mật khẩu: sai quá 8 lần trong 10 phút thì khóa tài khoản đó 10 phút (đếm trong bộ nhớ).
FAILS: dict[str, list[float]] = {}  # số điện thoại -> các lần đăng nhập sai gần đây (đếm trong bộ nhớ)
MAX_FAILS, FAIL_WINDOW = 8, 600


def recent_fails(phone: str) -> list[float]:
    t = time.time()
    lst = [x for x in FAILS.get(phone, []) if t - x < FAIL_WINDOW]
    if lst: FAILS[phone] = lst
    else: FAILS.pop(phone, None)
    if len(FAILS) > 5000:  # dọn bớt để bộ nhớ không phình ra
        for k in [k for k, v in FAILS.items() if t - v[-1] >= FAIL_WINDOW]: FAILS.pop(k, None)
    return lst


# ĐĂNG NHẬP bằng số điện thoại, email hoặc tên đăng nhập; đúng thì trả token phiên mới.
@app.post("/api/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    raw = (body.identifier or body.phone or "").strip()
    is_phone = bool(PHONE_RE.match(norm_phone(raw)))
    key = norm_email(raw) if "@" in raw else norm_phone(raw) if is_phone else norm_username(raw)
    if len(recent_fails(key)) >= MAX_FAILS: raise HTTPException(429, "Đăng nhập sai quá nhiều lần, hãy thử lại sau 10 phút")
    if "@" in raw:
        users = db.scalars(select(m.User).where(func.lower(m.User.email) == key)).all()
        u = users[0] if len(users) == 1 else None  # email trùng ở dữ liệu cũ thì không đăng nhập bằng email
    elif is_phone:
        u = db.scalar(select(m.User).where(m.User.phone == key))
    else:
        u = db.scalar(select(m.User).where(m.User.username == key))
    global DUMMY_HASH
    if u is None:  # không có tài khoản này: vẫn băm một lần để thời gian phản hồi không lộ tài khoản nào có thật
        DUMMY_HASH = DUMMY_HASH or hash_pw(secrets.token_hex(8))
        check_pw(body.password[:MAX_PW_LEN], DUMMY_HASH)
    if not u or len(body.password) > MAX_PW_LEN or not check_pw(body.password, u.password_hash):
        FAILS.setdefault(key, []).append(time.time())
        raise HTTPException(401, "Sai tài khoản (số điện thoại, email hoặc tên đăng nhập) hoặc mật khẩu")
    FAILS.pop(key, None)
    cutoff = (datetime.now() - timedelta(days=SESSION_DAYS)).strftime("%Y-%m-%d %H:%M")
    db.execute(delete(m.AuthSession).where(m.AuthSession.created_at < cutoff))  # dọn phiên đã hết hạn
    return new_session(db, u)


@app.post("/api/auth/logout")
def logout(authorization: str | None = Header(None), db: Session = Depends(get_db)):
    token = _token(authorization)
    s = db.get(m.AuthSession, token) if token else None
    if s: db.delete(s); db.commit()
    return {"ok": True}


@app.get("/api/auth/me")
def me(user: m.User = Depends(current_user)):
    return s_user(user)


class ProfileIn(BaseModel):
    name: str | None = None
    title: str | None = None
    birthDate: str | None = None
    gender: str | None = None
    email: str | None = None
    address: str | None = None
    unit: str | None = None
    school: str | None = None
    major: str | None = None
    specialty: str | None = None
    years: int | None = None
    bio: str | None = None
    username: str | None = None
    emailNotify: bool | None = None  # nhận email nhắc lịch


PROFILE_MAP = dict(emailNotify="email_notify", username="username", name="name", title="title", birthDate="birth_date", gender="gender", email="email", address="address", unit="unit", school="school", major="major", specialty="specialty", years="years", bio="bio")


# Cập nhật hồ sơ của chính mình (chỉ các trường gửi lên mới bị đổi).
@app.patch("/api/auth/me")
def update_me(body: ProfileIn, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    data = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None}
    if "name" in data:
        data["name"] = " ".join(data["name"].split())
        if len(data["name"]) < 2: raise HTTPException(400, "Hãy nhập họ và tên")
    if "username" in data:
        data["username"] = norm_username(data["username"])
        if data["username"]: check_username(db, data["username"], user.id)
        else: data["username"] = None
    if "email" in data:
        data["email"] = norm_email(data["email"])
        if data["email"] and not EMAIL_RE.match(data["email"]): raise HTTPException(400, "Email không hợp lệ")
        if data["email"] and email_taken(db, data["email"], user.id): raise HTTPException(409, "Email này đã có tài khoản khác dùng")
    if "years" in data and not (0 <= data["years"] <= 60): raise HTTPException(400, "Số năm giảng dạy không hợp lệ")
    # Kiểm tra giống lúc đăng ký: học viên không được tự gắn học vị, giới tính và ngày sinh phải hợp lệ
    if "title" in data:
        data["title"] = data["title"].strip() if user.role == "giang-vien" else ""
        if data["title"] not in TITLES: raise HTTPException(400, "Học vị không hợp lệ")
    if "gender" in data: data["gender"] = data["gender"].strip()
    if "gender" in data and data["gender"] not in ("", "Nam", "Nữ", "Khác"): raise HTTPException(400, "Giới tính không hợp lệ")
    if data.get("birthDate"):
        try: bd = datetime.strptime(data["birthDate"], "%Y-%m-%d")
        except ValueError: raise HTTPException(400, "Ngày sinh không hợp lệ")
        if not (1930 <= bd.year <= datetime.now().year - 15): raise HTTPException(400, "Ngày sinh không hợp lệ")
    for k, v in data.items(): setattr(user, PROFILE_MAP[k], v)
    db.commit()
    return s_user(user)


class PasswordIn(BaseModel):
    old: str
    new: str


@app.post("/api/auth/password")
def change_password(body: PasswordIn, request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    fkey = "pw:" + user.id  # chống dò mật khẩu cũ bằng token bị lộ: dùng chung bộ đếm lần sai với đăng nhập
    if len(recent_fails(fkey)) >= MAX_FAILS: raise HTTPException(429, "Nhập sai mật khẩu hiện tại quá nhiều lần, hãy thử lại sau 10 phút")
    if len(body.old) > MAX_PW_LEN or not check_pw(body.old, user.password_hash):
        FAILS.setdefault(fkey, []).append(time.time())
        raise HTTPException(400, "Mật khẩu hiện tại không đúng")
    FAILS.pop(fkey, None)
    if len(body.new) < 6: raise HTTPException(400, "Mật khẩu mới cần ít nhất 6 ký tự")
    if len(body.new) > MAX_PW_LEN: raise HTTPException(400, f"Mật khẩu mới tối đa {MAX_PW_LEN} ký tự")
    user.password_hash = hash_pw(body.new)
    keep = _token(request.headers.get("authorization")) or request.query_params.get("token", "").strip()
    db.execute(delete(m.AuthSession).where(m.AuthSession.user_id == user.id, m.AuthSession.token != keep))  # đổi mật khẩu thì các máy khác phải đăng nhập lại
    db.commit()
    return {"ok": True}


# ---------- Người dùng ----------
@app.get("/api/users")
def users(user: m.User = Depends(current_user)):
    return [s_user(user)]  # không công khai danh sách người dùng


# ---------- Khóa học ----------
# Danh sách khóa học: giảng viên thấy khóa của mình (mọi trạng thái), học viên thấy các khóa đã xuất bản.
@app.get("/api/courses")
def list_courses(user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    q = select(m.Course).order_by(m.Course.updated_at.desc())
    if user.role == "giang-vien": return [s_course(c) for c in db.scalars(q.where(m.Course.instructor_id == user.id))]
    return [s_course(c, learner=True) for c in db.scalars(q.where(m.Course.status == "da-xuat-ban")) if access.can_view(db, user, c)]  # chỉ khóa được cấp quyền


@app.get("/api/courses/{cid}")
def get_course(cid: str, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    c = db.get(m.Course, cid)
    if user.role == "giang-vien":
        if not c or c.instructor_id != user.id: raise HTTPException(404, "Không tìm thấy khóa học")
        return s_course(c)
    access.require_view(db, user, c)  # 404 nếu chưa xuất bản, 403 nếu không có quyền (kể cả mở bằng đường dẫn trực tiếp)
    return s_course(c, learner=True)


class CourseIn(BaseModel):
    code: str
    title: str
    audience: str = ""
    weeks: int = 9


# TẠO KHÓA: sinh mã khóa từ mã học phần, tạo sẵn N buổi trống (mặc định 9), bắt đầu ở bước Tài liệu.
@app.post("/api/courses")
def create_course(body: CourseIn, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    if not 1 <= body.weeks <= 52: raise HTTPException(400, "Số buổi phải từ 1 đến 52")
    cid = re.sub(r"[^a-z0-9]", "", body.code.lower()) or "kh"
    if db.get(m.Course, cid): cid = f"{cid}-{uuid.uuid4().hex[:4]}"
    c = m.Course(id=cid, code=body.code, title=body.title, audience=body.audience, weeks=body.weeks, status="nhap", step="tai-lieu", instructor_id=user.id, updated_at=today())
    for i in range(body.weeks):
        c.lessons.append(m.Lesson(id=f"{cid}-b{i+1}", week=i + 1, title=f"Buổi {i+1} (chưa đặt tên)"))
    db.add(c); db.commit()
    return s_course(c)


STEP_ORDER = ["tai-lieu", "duyet-1", "soan-thao", "kiem-tra", "duyet-2", "thu-am", "xuat-ban"]  # thứ tự các bước, khớp STEPS ở web/src/components/CourseStepper.tsx


class CoursePatch(BaseModel):
    code: str | None = None
    title: str | None = None
    audience: str | None = None
    status: str | None = None
    step: str | None = None
    outcomes: list | None = None


@app.patch("/api/courses/{cid}")
def patch_course(cid: str, body: CoursePatch, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    c = own_course(db, cid, user)
    data = body.model_dump(exclude_none=True)
    if "status" in data:
        if data["status"] not in ("nhap", "dang-soan", "cho-duyet", "da-xuat-ban"): raise HTTPException(400, "Trạng thái khóa học không hợp lệ")
        if data["status"] == "da-xuat-ban" and c.status != "da-xuat-ban": raise HTTPException(400, "Hãy dùng nút Xuất bản để đăng khóa học")
        # Khóa đã xuất bản: các nút chuyển bước (Duyệt, Tài liệu) không được âm thầm gỡ khóa khỏi học viên. Muốn gỡ thì dùng nút Hủy xuất bản.
        if c.status == "da-xuat-ban": data.pop("status")
    if "step" in data:
        if data["step"] not in STEP_ORDER: raise HTTPException(400, "Bước soạn khóa học không hợp lệ")
        # Bước chỉ tiến lên: bấm lại nút của bước trước không kéo khóa học lùi về (nút "Tiếp tục" vẫn trỏ đúng bước xa nhất).
        if STEP_ORDER.index(data["step"]) < STEP_ORDER.index(c.step if c.step in STEP_ORDER else "tai-lieu"): data.pop("step")
    for f in ("code", "title"):
        if f in data:
            data[f] = " ".join(data[f].split())
            if not data[f]: raise HTTPException(400, "Mã và tên khóa học không được để trống")
    for k, v in data.items(): setattr(c, k, v)
    c.updated_at = today(); db.commit()
    return s_course(c)


@app.delete("/api/courses/{cid}")
def delete_course(cid: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    c = own_course(db, cid, user)
    delete_course_rows(db, [c]); db.commit()
    return {"ok": True}


# ---------- Tài liệu (tải tệp thật) ----------
# TẢI TÀI LIỆU GỐC: chỉ nhận PDF, Word (.docx), PowerPoint (.pptx); tệp lưu ở ổ đĩa hoặc Supabase Storage (xem storage.py).
@app.post("/api/courses/{cid}/documents")
def upload_document(cid: str, file: UploadFile = File(...), rights: bool = Form(False), user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    c = own_course(db, cid, user)
    ext = Path(file.filename or "").suffix.lower().lstrip(".")
    if ext not in ("pdf", "docx", "pptx"): raise HTTPException(400, "Chỉ nhận PDF, Word (.docx), PowerPoint (.pptx)")
    size = upload_size(file)
    did = uuid.uuid4().hex[:10]
    path = storage.save(file.file, f"{did}.{ext}")
    d = m.Document(id=did, course_id=cid, name=file.filename, kind=ext, size_kb=max(1, size // 1024), pages=0, uploaded_at=today(), rights_confirmed=rights, path=path)
    db.add(d); c.updated_at = today(); db.commit()
    return s_doc(d)


@app.get("/api/documents")
def list_documents(user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    """Kho tài liệu: mọi tệp trong các khóa của giảng viên đang đăng nhập."""
    out = []
    q = select(m.Document).join(m.Course, m.Document.course_id == m.Course.id).where(m.Course.instructor_id == user.id).order_by(m.Document.uploaded_at.desc())
    for d in db.scalars(q):
        row = s_doc(d); row["courseCode"] = d.course.code; row["courseTitle"] = d.course.title
        out.append(row)
    return out


@app.get("/api/documents/{did}/file")
def document_file(did: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    d = db.get(m.Document, did)
    if not d or d.course.instructor_id != user.id: raise HTTPException(404, "Không tìm thấy tài liệu")
    if not storage.exists(d.path): raise HTTPException(404, "Tài liệu này không có tệp gốc (dữ liệu mẫu)")
    media = {"pdf": "application/pdf"}.get(d.kind, "application/octet-stream")
    return storage.serve(d.path, media_type=media, filename=d.name, inline=d.kind == "pdf")


@app.post("/api/courses/{cid}/documents/from/{did}")
def attach_document(cid: str, did: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    """Chọn một tài liệu có sẵn trong kho để dùng cho khóa này (dùng lại cùng tệp)."""
    c, src = own_course(db, cid, user), db.get(m.Document, did)
    if not src or src.course.instructor_id != user.id: raise HTTPException(404, "Không tìm thấy khóa học hoặc tài liệu")
    if any(x.path and x.path == src.path for x in c.documents) or any(x.name == src.name and x.size_kb == src.size_kb for x in c.documents):
        raise HTTPException(400, "Khóa này đã có tài liệu đó")
    d = m.Document(id=uuid.uuid4().hex[:10], course_id=cid, name=src.name, kind=src.kind, size_kb=src.size_kb, pages=src.pages, uploaded_at=today(), rights_confirmed=src.rights_confirmed, path=src.path)
    db.add(d); c.updated_at = today(); db.commit()
    return s_doc(d)


@app.delete("/api/documents/{did}")
def delete_document(did: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    d = db.get(m.Document, did)
    if not d: raise HTTPException(404, "Không tìm thấy tài liệu")
    if d.course.instructor_id != user.id: raise HTTPException(403, "Đây không phải khóa học của bạn")
    shared = d.path and (db.scalar(select(m.Document).where(m.Document.path == d.path, m.Document.id != d.id))
                         or db.scalar(select(revise.DocVersion.id).where(revise.DocVersion.path == d.path, revise.DocVersion.doc_id != d.id).limit(1)))  # bản cũ của tài liệu khác còn dùng tệp
    if d.path and not shared: storage.delete(d.path)
    revise.cleanup(db, doc_ids=[d.id])  # xóa luôn các phiên bản cũ của tài liệu
    db.delete(d); db.commit()
    return {"ok": True}


# ---------- Buổi học ----------
class LessonPatch(BaseModel):
    title: str | None = None
    state: str | None = None
    outcomeIds: list | None = None
    sourceRefs: list | None = None
    aiGenerated: bool | None = None
    durationSec: int | None = None
    segments: list | None = None
    quiz: list | None = None
    avatarId: str | None = None


FIELD = {"outcomeIds": "outcome_ids", "sourceRefs": "source_refs", "aiGenerated": "ai_generated", "durationSec": "duration_sec", "avatarId": "avatar_id"}


# SỬA BUỔI HỌC (tiêu đề, slide, lời giảng, quiz, trạng thái duyệt). Không cho tự đặt "Đã đăng": phải qua nút Xuất bản.
@app.patch("/api/lessons/{lid}")
def patch_lesson(lid: str, body: LessonPatch, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    l = own_lesson(db, lid, user, lock=True)
    data = body.model_dump(exclude_none=True)
    before_paths = lesson_media.media_paths(l.slide_media, l.live)
    if "segments" in data:
        if len(data["segments"]) > 200 or any(not isinstance(s, dict) for s in data["segments"]):
            raise HTTPException(400, "Danh sách slide không hợp lệ")
        for slide in data["segments"]:
            if slide.get("imageShare") is not None and (type(slide["imageShare"]) is not int or not 25 <= slide["imageShare"] <= 65):
                raise HTTPException(400, "Vùng ảnh phải chiếm từ 25% đến 65% slide")
            if slide.get("image") and not isinstance(slide["image"], str):
                raise HTTPException(400, "Hình minh họa không hợp lệ")
            if not isinstance(slide.get("bullets", []), list) or any(not isinstance(line, str) for line in slide.get("bullets", [])):
                raise HTTPException(400, "Nội dung slide không hợp lệ")
            if any(not isinstance(slide.get(key, ""), str) for key in ("slideTitle", "transcript")):
                raise HTTPException(400, "Tiêu đề hoặc lời giảng không hợp lệ")
        data["segments"] = lesson_media.identify([{k: v for k, v in s.items() if k != "audio"} for s in data["segments"]])
        ids = {s["id"] for s in data["segments"]}
        if l.slide_media:
            l.slide_media = {ident: track for ident, track in l.slide_media.items() if ident in ids}
    if "state" in data:
        if data["state"] not in ("chua-tao", "ban-nhap", "da-duyet", "co-video", "da-dang"): raise HTTPException(400, "Trạng thái buổi học không hợp lệ")
        if data["state"] == "da-dang" and l.state != "da-dang": raise HTTPException(400, "Hãy dùng nút Xuất bản để đăng buổi học")
    if "title" in data and not data["title"].strip(): raise HTTPException(400, "Tên buổi học không được để trống")
    if "durationSec" in data and not 0 <= data["durationSec"] <= 6 * 3600: raise HTTPException(400, "Thời lượng không hợp lệ")
    # Sửa nội dung buổi đã đăng: buổi về "Bản nháp" để duyệt lại; học viên vẫn xem bản cũ (cột live) tới khi đăng lại.
    changed = any(k in data and data[k] != getattr(l, FIELD.get(k, k)) for k in ("title", "quiz", "outcomeIds", "sourceRefs"))
    if "segments" in data:
        def content(segments):
            return [{k: v for k, v in s.items() if k not in {"layout", "imageShare", "start", "end", "estimatedDuration", "audio", "avatar"}} for s in segments]
        changed |= content(l.segments or []) != content(data["segments"])
    if l.state in ("da-dang", "da-duyet", "co-video") and changed:
        data["state"] = "chua-tao" if data.get("state") == "chua-tao" else "ban-nhap"
    # Slide hoặc câu quiz đổi vị trí/bị xóa: dời liên kết của sơ đồ kiến thức theo (xem concepts.remap).
    if ("segments" in data or "quiz" in data) and l.concept_map:
        l.concept_map = concepts.remap(l.concept_map, l.segments, data.get("segments", l.segments), l.quiz, data.get("quiz", l.quiz))
    for k, v in data.items(): setattr(l, FIELD.get(k, k), v)
    l.course.updated_at = today()
    db.commit()
    for path in before_paths - lesson_media.media_paths(l.slide_media, l.live) - video_export.in_use(l): storage.delete(path)
    return s_lesson(l)


# ---------- Gợi ý slide từ tài liệu và xuất PowerPoint ----------
# GỢI Ý SLIDE: đọc tài liệu gốc của khóa, cắt thành các slide có trích nguồn (logic nằm trong slides.py).
@app.post("/api/lessons/{lid}/suggest-slides")
def suggest_slides(lid: str, docs: str = "", scope: str = "", user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    """docs: danh sách id tài liệu cách nhau bằng dấu phẩy (bỏ trống = dùng mọi tài liệu của khóa)."""
    l = own_lesson(db, lid, user)
    want = {x for x in docs.split(",") if x}
    docs = []
    for d in l.course.documents:
        if want and d.id not in want: continue
        local = storage.open_local(d.path)  # cloud: tải về thư mục tạm để đọc
        if local: docs.append(dict(name=d.name, kind=d.kind, path=local))
    if not docs: return dict(slides=[], sourceRefs=[], note="Khóa này chưa có tệp tài liệu thật. Hãy tải giáo trình lên ở bước Tài liệu.")
    bounds = None
    if scope.strip():
        match = re.fullmatch(r"\s*([1-9][0-9]{0,4})(?:\s*[-–]\s*([1-9][0-9]{0,4}))?\s*", scope)
        if not match: raise HTTPException(400, "Nhập một số hoặc khoảng, ví dụ 12–18")
        bounds = int(match[1]), int(match[2] or match[1])
        if bounds[1] < bounds[0] or bounds[1] - bounds[0] >= 24:
            raise HTTPException(400, "Chọn tối đa 24 trang hoặc phần liên tiếp")
    objectives = [str(o.get("text", "")) for o in l.course.outcomes or [] if o.get("id") in (l.outcome_ids or [])]
    if ai_text.key(): ai_text._limit(user.id)
    return sl.suggest(docs, l.week, len(l.course.lessons) or l.course.weeks, l.title, bounds, objectives, ai_text.ask_json if ai_text.key() else None)


@app.get("/api/lessons/{lid}/slides.pptx")
def export_pptx(lid: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    l = own_lesson(db, lid, user)
    if not l.segments: raise HTTPException(400, "Buổi này chưa có slide")
    data = sl.to_pptx(l.course.title, l.title, l.week, l.segments)
    name = re.sub(r"[^A-Za-z0-9_-]+", "-", l.course.code).strip("-") or "khoa-hoc"
    return Response(data, media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation", headers={"Content-Disposition": f'attachment; filename="{name}-buoi-{l.week}.pptx"'})


# THU ÂM: lưu bản thu giọng giảng viên cho buổi học (thay bản cũ nếu có).
@app.post("/api/lessons/{lid}/audio")
def upload_audio(lid: str, file: UploadFile = File(...), user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    l = own_lesson(db, lid, user, lock=True)
    # Đúng quy trình: chỉ buổi đã duyệt (bước Duyệt) mới được thu âm
    if l.state not in ("da-duyet", "co-video", "da-dang") or not l.segments: raise HTTPException(400, "Chỉ thu âm được buổi đã soạn và đã duyệt")
    upload_size(file)
    ext = Path(file.filename or "").suffix.lower()
    if ext not in (".webm", ".ogg", ".mp3", ".m4a", ".wav", ".mp4"): ext = ".webm"
    old = l.audio_path
    l.audio_path = storage.save(file.file, f"audio-{lid}-{uuid.uuid4().hex[:6]}{ext}"); db.commit()
    if old and old != (l.live or {}).get("audioPath"): storage.delete(old)
    return s_lesson(l)


@app.get("/api/lessons/{lid}/audio")
def get_audio(lid: str, request: Request, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    l = db.get(m.Lesson, lid)
    if not l: raise HTTPException(404, "Chưa có bản thu")
    # giảng viên chủ khóa nghe được mọi bản thu; học viên chỉ nghe buổi đã đăng của khóa đã xuất bản
    if user.role == "giang-vien":
        if l.course.instructor_id != user.id: raise HTTPException(404, "Chưa có bản thu")
    elif l.course.status != "da-xuat-ban" or l.live is None: raise HTTPException(404, "Chưa có bản thu")
    else: access.require_view(db, user, l.course, "Chưa có bản thu")
    path = l.audio_path if user.role == "giang-vien" else l.live.get("audioPath")
    if not path: raise HTTPException(404, "Chưa có bản thu")
    response = storage.serve(path, request=request)
    response.headers["Cache-Control"] = "private, no-cache"
    return response


@app.delete("/api/lessons/{lid}/audio")
def delete_audio(lid: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    l = own_lesson(db, lid, user, lock=True)
    old = l.audio_path
    l.audio_path = None; db.commit()
    if old and old != (l.live or {}).get("audioPath"): storage.delete(old)
    return s_lesson(l)


@app.post("/api/courses/{cid}/publish")
def publish(cid: str, only: str = "", browser_fallback: bool = False, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    """Xuất bản: chỉ các buổi đã duyệt và có bài giảng; mỗi buổi nhận một ID clip.
    only = "id1,id2": chỉ đăng (lại) đúng các buổi này, các buổi đã duyệt khác giữ nguyên (dùng ở màn Rà soát học liệu)."""
    c = own_course(db, cid, user)
    if c.access_mode not in access.MODES: raise HTTPException(400, "Hãy chọn ai được xem khóa học (Công khai hoặc Theo lớp) trước khi xuất bản")
    pick = {x for x in only.split(",") if x}
    lessons = db.scalars(select(m.Lesson).where(m.Lesson.course_id == c.id).order_by(m.Lesson.id).with_for_update().execution_options(populate_existing=True))
    ready = [l for l in lessons if l.state in ("da-duyet", "co-video", "da-dang") and l.segments and (not pick or l.id in pick)]
    if not ready: raise HTTPException(400, "Chưa có buổi nào đã duyệt và có bài giảng")
    for l in ready:
        if not browser_fallback and l.slide_media and any(s.get("id") not in l.slide_media or l.slide_media[s["id"]]["script"] != lesson_media.signature(s) for s in l.segments):
            raise HTTPException(409, f"Buổi {l.week} còn slide thiếu âm thanh hoặc cần thu lại")
    obsolete = set()
    for l in ready:
        old_live = l.live
        l.state = "da-dang"
        l.live = snapshot(l)  # bản học viên sẽ xem
        obsolete |= lesson_media.media_paths(None, old_live) - lesson_media.media_paths(l.slide_media, l.live)
        old_audio = (old_live or {}).get("audioPath")
        if old_audio and old_audio != l.audio_path: obsolete.add(old_audio)
        old_video = (old_live or {}).get("videoPath")
        if old_video and old_video not in {l.live.get("videoPath"), (l.video_job or {}).get("path")}: obsolete.add(old_video)
        obsolete -= video_export.in_use(l)
        revise.after_publish(db, l, old_live)  # đăng lại bản mới: lưu mô tả thay đổi và báo cho học viên
        l.clip_id = l.clip_id or f"CLIP-{c.code.upper()}-{l.week:02d}"
    c.status = "da-xuat-ban"; c.step = "xuat-ban"; c.updated_at = today()
    db.commit()
    for path in obsolete: storage.delete(path)
    return s_course(c)


@app.post("/api/courses/{cid}/unpublish")
def unpublish(cid: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    c = own_course(db, cid, user)
    for l in c.lessons:
        if l.state == "da-dang": l.state = "da-duyet"
        l.live = None
    c.status = "dang-soan"; c.step = "duyet-2"; c.updated_at = today()
    db.commit()
    return s_course(c)


# ---------- Câu hỏi theo mốc ----------
@app.get("/api/questions")
def list_questions(user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    """Giảng viên: câu hỏi trong các khóa của mình. Học viên: chỉ câu hỏi của chính mình."""
    q = select(m.Question).order_by(m.Question.created_at.desc())
    if user.role == "giang-vien":
        q = q.where(m.Question.course_id.in_(select(m.Course.id).where(m.Course.instructor_id == user.id)))
    else:
        q = q.where(or_(m.Question.learner_id == user.id, and_(m.Question.learner_id.is_(None), m.Question.learner_name == user.name)))
    return [s_q(x) for x in db.scalars(q)]


class QuestionIn(BaseModel):
    courseId: str
    lessonId: str
    clipId: str = ""
    timestampSec: int
    text: str
    learnerName: str | None = None  # bỏ qua: tên người hỏi lấy từ tài khoản đăng nhập


# HỌC VIÊN HỎI TẠI MỐC THỜI GIAN: lưu khóa, buổi, ID clip, giây thứ mấy và nội dung; gửi thông báo cho giảng viên chủ khóa.
@app.post("/api/questions")
def ask(body: QuestionIn, user: m.User = Depends(learner_only), db: Session = Depends(get_db)):
    c, l = db.get(m.Course, body.courseId), db.get(m.Lesson, body.lessonId)
    # Chỉ hỏi được ở buổi đã đăng của khóa đã xuất bản (giống điều kiện học viên xem được buổi đó)
    if not c or c.status != "da-xuat-ban" or not l or l.course_id != c.id or l.live is None: raise HTTPException(404, "Không tìm thấy buổi học")
    access.require_view(db, user, c)
    text_ = body.text.strip()
    if not text_ or len(text_) > 2000: raise HTTPException(400, "Câu hỏi cần có nội dung (tối đa 2000 ký tự)")
    if body.timestampSec < 0: raise HTTPException(400, "Mốc thời gian không hợp lệ")
    q = m.Question(id="q" + uuid.uuid4().hex[:8], course_id=body.courseId, lesson_id=body.lessonId, clip_id=body.clipId, timestamp_sec=body.timestampSec, learner_name=user.name, learner_id=user.id, text=text_, created_at=now())
    db.add(q)
    mm, ss = divmod(body.timestampSec, 60)
    db.add(m.Notification(id="n" + uuid.uuid4().hex[:8], for_role="giang-vien", user_id=c.instructor_id, text=f"Câu hỏi mới tại phút {mm:02d}:{ss:02d}", link="/hop-cau-hoi", at=now()))
    db.commit()
    return s_q(q)


class ReplyIn(BaseModel):
    text: str
    author: str | None = None  # bỏ qua: tên người trả lời lấy từ tài khoản đăng nhập


# GIẢNG VIÊN THẬT TRẢ LỜI: lưu câu trả lời, đánh dấu đã trả lời, gửi thông báo kèm liên kết mở đúng mốc cho học viên.
@app.post("/api/questions/{qid}/replies")
def reply(qid: str, body: ReplyIn, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    q = db.get(m.Question, qid)
    if not q: raise HTTPException(404, "Không tìm thấy câu hỏi")
    own_course(db, q.course_id, user)
    if not body.text.strip(): raise HTTPException(400, "Hãy nhập nội dung trả lời")
    q.replies.append(m.Reply(author=f"{user.title} {user.name}".strip(), text=body.text.strip(), at=now(), from_instructor=True))
    q.status = "da-tra-loi"
    lesson = db.get(m.Lesson, q.lesson_id)
    mm, ss = divmod(q.timestamp_sec, 60)
    db.add(m.Notification(id="n" + uuid.uuid4().hex[:8], for_role="hoc-vien", user_id=q.learner_id, text=f"Giảng viên đã trả lời câu hỏi của bạn tại phút {mm:02d}:{ss:02d}, Buổi {lesson.week if lesson else ''}", link=f"/hoc/{q.course_id}/{q.lesson_id}?t={q.timestamp_sec}", at=now()))
    db.commit()
    return s_q(q)


# ---------- Thông báo ----------
@app.get("/api/notifications")
def notifications(role: str | None = None, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    """Thông báo theo vai trò của người đăng nhập (tham số role từ giao diện được bỏ qua)."""
    study.remind_due(db)  # nhắc buổi học nhóm sắp đến giờ
    return [s_n(n) for n in db.scalars(select(m.Notification).where(mine_n(user)).order_by(m.Notification.at.desc()))]


@app.post("/api/notifications/{nid}/read")
def mark_one_read(nid: str, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    """Bấm vào một thông báo thì chỉ thông báo đó được đánh dấu đã xem (trước đây đánh dấu tất cả)."""
    n = db.scalar(select(m.Notification).where(m.Notification.id == nid, mine_n(user)))
    if n: n.read = True; db.commit()
    return {"ok": True}


@app.post("/api/notifications/read")
def mark_read(role: str | None = None, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    for n in db.scalars(select(m.Notification).where(mine_n(user))): n.read = True
    db.commit()
    return {"ok": True}


# ---------- Dữ liệu mẫu: mặc định database TRỐNG, nạp khi cần demo ----------
def _seed() -> dict:
    return json.loads(SEED.read_text(encoding="utf-8"))


def _clear_demo(db: Session, user: m.User, d: dict):
    """Chỉ xóa các khóa mẫu của chính người gọi, không đụng khóa thật hay khóa của giảng viên khác."""
    ids = [c["id"] for c in d["courses"]]
    delete_course_rows(db, list(db.scalars(select(m.Course).where(m.Course.id.in_(ids), m.Course.instructor_id == user.id))))
    if not db.scalar(select(m.Course.id).limit(1)): db.execute(delete(m.Notification))  # không còn khóa nào thì dọn luôn thông báo


# Nạp dữ liệu mẫu (3 khóa kinh tế trong seed_data.json) vào tài khoản giảng viên đang đăng nhập, để xem thử.
@app.post("/api/demo/load")
def load_demo(user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    d = _seed()
    if db.scalar(select(m.Course.id).where(m.Course.id.in_([c["id"] for c in d["courses"]]), m.Course.instructor_id != user.id).limit(1)):
        raise HTTPException(409, "Dữ liệu mẫu đang được tài khoản giảng viên khác dùng")
    _clear_demo(db, user, d)
    for c in d["courses"]:
        course = m.Course(id=c["id"], code=c["code"], title=c["title"], audience=c["audience"], weeks=c["weeks"], status=c["status"], step=c["step"], instructor_id=user.id, outcomes=c["outcomes"], updated_at=c["updatedAt"], learners=c["learners"], access_mode="cong-khai")
        for x in c["documents"]:
            course.documents.append(m.Document(id=x["id"], name=x["name"], kind=x["kind"], size_kb=x["sizeKb"], pages=x["pages"], uploaded_at=x["uploadedAt"], rights_confirmed=x["rightsConfirmed"]))
        for l in c["lessons"]:
            course.lessons.append(m.Lesson(id=l["id"], week=l["week"], title=l["title"], outcome_ids=l["outcomeIds"], source_refs=l["sourceRefs"], state=l["state"], ai_generated=l["aiGenerated"], duration_sec=l["durationSec"], clip_id=l.get("clipId"), segments=l["segments"], quiz=l["quiz"], concept_map=l.get("conceptMap")))
        db.add(course)
    db.flush()
    backfill_live(db)  # buổi "Đã đăng" trong dữ liệu mẫu hiện luôn cho học viên
    for q in d["questions"]:
        qq = m.Question(id=q["id"], course_id=q["courseId"], lesson_id=q["lessonId"], clip_id=q["clipId"], timestamp_sec=q["timestampSec"], learner_name=q["learnerName"], text=q["text"], created_at=q["createdAt"], status=q["status"])
        for r in q["replies"]: qq.replies.append(m.Reply(author=r["author"], text=r["text"], at=r["at"], from_instructor=r["fromInstructor"]))
        db.add(qq)
    # Thông báo mẫu: tạo MỘT bản cho từng người (giảng viên = người nạp mẫu; học viên = mọi tài khoản học viên),
    # để một người bấm "đã đọc" không làm thông báo của người khác cũng thành đã đọc.
    learners = list(db.scalars(select(m.User.id).where(m.User.role == "hoc-vien")))
    for n in d["notifications"]:
        for uid in ([user.id] if n["forRole"] == "giang-vien" else learners):
            nid = f'{n["id"]}-{uid}'
            if db.get(m.Notification, nid): continue
            db.add(m.Notification(id=nid, for_role=n["forRole"], user_id=uid, text=n["text"], link=n["link"], at=n["at"], read=n["read"]))
    db.commit()
    return {"ok": True}


@app.post("/api/demo/clear")
def clear_demo(user: m.User = Depends(teacher), db: Session = Depends(get_db)):
    _clear_demo(db, user, _seed()); db.commit()
    return {"ok": True}


@app.get("/api/health")
def health():
    return {"ok": True}


# ---------- Phục vụ luôn giao diện web (nếu đã build: web/dist) ----------
def _find_web_dist() -> Path | None:
    here = Path(__file__).resolve().parent
    for p in [os.getenv("WEB_DIST", ""), str(here.parent.parent / "web" / "dist"), "/app/web-dist"]:
        if p and (Path(p) / "index.html").is_file(): return Path(p).resolve()
    return None


# Khi chạy online (Docker/Render), server phục vụ luôn giao diện web đã build; mọi đường dẫn lạ trả về index.html để React tự điều hướng.
WEB_DIR = _find_web_dist()
if WEB_DIR:
    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        if full_path == "api" or full_path.startswith("api/"): raise HTTPException(404, "Không tìm thấy")
        f = (WEB_DIR / full_path).resolve()
        if full_path and f.is_file() and f.is_relative_to(WEB_DIR):
            return FileResponse(f, headers={"Cache-Control": "public, max-age=31536000, immutable"} if full_path.startswith("assets/") else None)
        return FileResponse(WEB_DIR / "index.html", headers={"Cache-Control": "no-cache"})
