"""LỊCH NHẮC + GỬI EMAIL CHO HỌC VIÊN (giảng viên đặt lịch: buổi học, hạn nộp, nhắc học).

Luồng:
1. Giảng viên tạo lịch: loại, tiêu đề, giờ diễn ra (event_at), giờ gửi (send_at), khóa học (tùy chọn), ghi chú.
2. Đến giờ gửi, process_due() gửi thông báo trong web + email cho từng học viên có email và đang bật nhận mail.
3. Ai chạy process_due()?
   - Vòng lặp nền trong server (mỗi 60 giây) khi server đang thức.
   - (Tùy chọn) POST /api/cron/send-due (bảo vệ bằng CRON_SECRET) để một dịch vụ hẹn giờ ngoài gọi định kỳ:
     vừa đánh thức Render gói free (hay ngủ sau 15 phút) vừa gửi mail đến hạn.
Mỗi người nhận được ghi vào bảng email_logs, nên gọi nhiều lần / server khởi động lại cũng KHÔNG gửi trùng.
Hạn mức/ngày (MAIL_DAILY_LIMIT, mặc định 100 với Gmail, 300 với Brevo): chạm hạn mức thì dừng, hôm sau gửi tiếp phần còn lại.
Người nhận: chưa có ghi danh khóa học nên "tất cả học viên" (giống thông báo cập nhật học liệu ở revise.py)."""
import hmac
import html
import re
import os
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel
from sqlalchemy import JSON, Boolean, Integer, String, Text, delete, func, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from . import mailer
from . import models as m
from .db import Base, SessionLocal, get_db

VN = timezone(timedelta(hours=7))
KINDS = {"buoi-hoc": "Lịch học", "han-nop": "Hạn nộp", "nhac-hoc": "Nhắc học"}
MAX_TITLE, MAX_NOTE = 150, 2000
MAX_EXTRA = 200  # tối đa số email nhập thêm cho một lịch
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
STALE_HOURS = 24  # quá giờ gửi hơn 24 giờ (server ngủ quá lâu) thì bỏ qua, không gửi mail cũ
utcnow = lambda: datetime.now(timezone.utc)
iso = lambda d: d.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
LOCK = threading.Lock()  # tránh vòng lặp nền và cron gửi cùng lúc trong một tiến trình


# ---------- Bảng dữ liệu ----------
# status: cho (chờ đến giờ) / dang-gui (đang gửi dở, ví dụ chạm hạn mức ngày) / da-gui / bo-qua (quá hạn lâu)
class EmailReminder(Base):
    __tablename__ = "email_reminders"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    owner_id: Mapped[str] = mapped_column(String, index=True)
    course_id: Mapped[str | None] = mapped_column(String, nullable=True)
    kind: Mapped[str] = mapped_column(String)
    title: Mapped[str] = mapped_column(String)
    note: Mapped[str] = mapped_column(Text, default="")
    link: Mapped[str] = mapped_column(String, default="")  # đường dẫn trong web, ví dụ /hoc/<khóa>/<buổi>
    event_at: Mapped[str] = mapped_column(String)  # UTC 2026-11-25T13:00:00Z
    send_at: Mapped[str] = mapped_column(String, index=True)
    status: Mapped[str] = mapped_column(String, default="cho", index=True)
    sent_count: Mapped[int] = mapped_column(Integer, default=0)
    fail_count: Mapped[int] = mapped_column(Integer, default=0)
    no_email_count: Mapped[int] = mapped_column(Integer, default=0)  # học viên chưa có email hoặc đã tắt nhận mail
    last_error: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[str] = mapped_column(String)
    sent_at: Mapped[str | None] = mapped_column(String, nullable=True)
    # Người nhận: audience "tat-ca" = mọi học viên; "chon" = chỉ học viên trong learner_ids. Cộng thêm extra_emails (nhập tay).
    audience: Mapped[str] = mapped_column(String, default="tat-ca")
    learner_ids: Mapped[list] = mapped_column(JSON, default=list)
    extra_emails: Mapped[list] = mapped_column(JSON, default=list)


# Nhật ký gửi: mỗi (lịch, người nhận) một dòng -> không gửi trùng; đếm số mail đã gửi trong ngày.
class EmailLog(Base):
    __tablename__ = "email_logs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    reminder_id: Mapped[str] = mapped_column(String, index=True)
    user_id: Mapped[str] = mapped_column(String)
    email: Mapped[str] = mapped_column(String, default="")
    ok: Mapped[bool] = mapped_column(Boolean, default=False)
    error: Mapped[str] = mapped_column(Text, default="")
    day: Mapped[str] = mapped_column(String, index=True)  # ngày theo giờ Việt Nam, để đếm hạn mức
    at: Mapped[str] = mapped_column(String)


# ---------- Tiện ích ----------
def parse_time(s: str | None, field: str) -> str:
    """Nhận '2026-11-25T13:00:00Z' / '...000Z' / có múi giờ; trả chuỗi UTC chuẩn."""
    try:
        d = datetime.fromisoformat((s or "").strip().replace("Z", "+00:00"))
    except ValueError:
        raise HTTPException(400, f"Thời gian {field} không hợp lệ")
    if d.tzinfo is None: d = d.replace(tzinfo=VN)  # không ghi múi giờ: hiểu là giờ Việt Nam
    return iso(d)


def vn(s: str) -> str:
    d = datetime.strptime(s, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc).astimezone(VN)
    return d.strftime("%H:%M ngày %d/%m/%Y")


def vn_day() -> str:
    return utcnow().astimezone(VN).strftime("%Y-%m-%d")


def sent_today(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(EmailLog).where(EmailLog.day == vn_day(), EmailLog.ok.is_(True))) or 0


def app_url() -> str:
    return (os.getenv("APP_URL") or "").strip().rstrip("/")


def build_email(r: EmailReminder, to_name: str, course: m.Course | None, teacher: m.User | None) -> tuple[str, str, str]:
    """Trả (tiêu đề, HTML, văn bản thường)."""
    label = KINDS.get(r.kind, "Thông báo")
    subject = f"[{label}] {r.title}"
    when = {"buoi-hoc": "Thời gian học", "han-nop": "Hạn nộp", "nhac-hoc": "Thời gian"}.get(r.kind, "Thời gian")
    gv = " ".join(x for x in ((teacher.title if teacher else ""), (teacher.name if teacher else "")) if x)
    rows = [(when, vn(r.event_at) + " (giờ Việt Nam)")]
    if course: rows.append(("Khóa học", f"{course.code} · {course.title}"))
    if gv: rows.append(("Giảng viên", gv))
    url = app_url() + (r.link or "/") if app_url() else ""
    e = html.escape
    note_html = "".join(f"<p style='margin:0 0 8px'>{e(line)}</p>" for line in r.note.splitlines() if line.strip())
    rows_html = "".join(f"<tr><td style='padding:4px 12px 4px 0;color:#5b6b82'>{e(k)}</td><td style='padding:4px 0'><b>{e(v)}</b></td></tr>" for k, v in rows)
    btn = f"<p style='margin:20px 0'><a href='{e(url)}' style='background:#0f766e;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none'>Mở trên web</a></p>" if url else ""
    body_html = f"""<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#0f1d33;max-width:560px">
<p>Chào {e(to_name)},</p>
<p style="margin:0 0 12px"><span style="background:#e6f6f4;color:#0f766e;padding:2px 8px;border-radius:6px;font-size:13px">{e(label)}</span> <b>{e(r.title)}</b></p>
<table style="border-collapse:collapse;margin:0 0 12px">{rows_html}</table>
{note_html}{btn}
<p style="color:#8a97ab;font-size:12px;margin-top:24px">Bạn nhận email này vì đã đăng ký học trên MOOC Trợ lý Giảng viên. Muốn tắt: vào Hồ sơ của tôi, bỏ chọn "Nhận email nhắc lịch".</p>
</div>"""
    text = "\n".join([f"Chào {to_name},", "", f"[{label}] {r.title}", *[f"{k}: {v}" for k, v in rows], "", r.note.strip(), "", url,
                      "", 'Muốn tắt email: vào Hồ sơ của tôi, bỏ chọn "Nhận email nhắc lịch".']).strip()
    return subject, body_html, text


def notify_in_app(db: Session, r: EmailReminder, learners: list[m.User]):
    text = f"{KINDS.get(r.kind, 'Thông báo')} · {r.title} · {vn(r.event_at)}"
    at = datetime.now().strftime("%Y-%m-%d %H:%M")
    for u in learners:
        db.add(m.Notification(id="n" + uuid.uuid4().hex[:8], for_role="hoc-vien", user_id=u.id, text=text, link=r.link or "/thong-bao", at=at))


# ---------- Gửi các lịch đến hạn ----------
def process_due(db: Session, only_id: str | None = None) -> dict:
    """Gửi mọi lịch đến hạn. Gọi lặp lại an toàn: ai đã có trong email_logs thì bỏ qua."""
    if not LOCK.acquire(blocking=False): return {"busy": True}
    try:
        now = utcnow()
        q = select(EmailReminder).where(EmailReminder.status.in_(("cho", "dang-gui")), EmailReminder.send_at <= iso(now)).order_by(EmailReminder.send_at)
        if only_id: q = q.where(EmailReminder.id == only_id)
        out = dict(reminders=0, sent=0, failed=0, limitReached=False)
        limit, used = mailer.daily_limit(), sent_today(db)
        for r in db.scalars(q).all():
            out["reminders"] += 1
            all_learners = db.scalars(select(m.User).where(m.User.role == "hoc-vien").order_by(m.User.id)).all()
            extra = [x.lower() for x in (r.extra_emails or [])]
            picked = set(r.learner_ids or [])
            # "Chọn học viên": thông báo trong web + mail chỉ tới học viên được chọn
            learners = [u for u in all_learners if u.id in picked] if r.audience == "chon" else all_learners
            if r.status == "cho":
                if now - datetime.strptime(r.send_at, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc) > timedelta(hours=STALE_HOURS):
                    r.status, r.last_error = "bo-qua", f"Quá giờ gửi hơn {STALE_HOURS} giờ (server không chạy) nên không gửi"
                    db.commit(); continue
                notify_in_app(db, r, learners)  # thông báo trong web: gửi một lần khi bắt đầu
                r.status = "dang-gui"; db.commit()
            done = set(db.scalars(select(EmailLog.user_id).where(EmailLog.reminder_id == r.id)).all())
            # Danh sách người nhận mail: (khóa ghi log, email, tên). Học viên theo tài khoản (tôn trọng tắt nhận mail),
            # rồi email nhập tay (luôn gửi vì giảng viên chủ động nhập). Trùng email thì chỉ gửi một lần.
            recipients, seen = [], set()
            for u in learners:
                em = (u.email or "").strip().lower()
                if em and u.email_notify is not False and em not in seen: recipients.append((u.id, u.email, u.name)); seen.add(em)
            for em in extra:
                if em not in seen:
                    u = next((x for x in all_learners if (x.email or "").lower() == em), None)
                    recipients.append((u.id if u else "email:" + em, em, u.name if u else em.split("@")[0])); seen.add(em)
            targets = [t for t in recipients if t[0] not in done]
            r.no_email_count = sum(1 for u in learners if not (u.email and u.email_notify is not False))
            if not mailer.configured():
                r.status, r.sent_at = "da-gui", iso(now)
                r.last_error = "Chưa cấu hình gửi mail: chỉ gửi thông báo trong web"
                db.commit(); continue
            course = db.get(m.Course, r.course_id) if r.course_id else None
            teacher = db.get(m.User, r.owner_id)
            stopped = False
            for key, to_email, to_name in targets:
                if used >= limit:
                    stopped = True; out["limitReached"] = True
                    r.last_error = f"Đã gửi đủ {limit} mail hôm nay (hạn mức). Phần còn lại sẽ gửi tiếp vào ngày mai."
                    break
                subject, body_html, body_text = build_email(r, to_name, course, teacher)
                ok, err = mailer.send(to_email, to_name, subject, body_html, body_text)
                db.add(EmailLog(reminder_id=r.id, user_id=key, email=to_email, ok=ok, error=err, day=vn_day(), at=iso(utcnow())))
                if ok: r.sent_count += 1; used += 1; out["sent"] += 1
                else: r.fail_count += 1; r.last_error = err; out["failed"] += 1
                db.commit()  # ghi từng người: server tắt giữa chừng cũng không gửi trùng
            if not stopped:
                r.status, r.sent_at = "da-gui", iso(utcnow())
                if r.fail_count == 0: r.last_error = ""
            db.commit()
        return out
    finally:
        LOCK.release()


def run_safely(only_id: str | None = None):
    try:
        with SessionLocal() as db: process_due(db, only_id)
    except Exception as e:  # không để lỗi làm chết vòng lặp nền
        print("[lich-gui-mail] lỗi:", e)


def start_background_loop(every_sec: int = 60):
    """Khi server đang thức: cứ every_sec giây kiểm tra lịch đến hạn một lần."""
    def loop():
        while True:
            run_safely(); time.sleep(every_sec)
    threading.Thread(target=loop, name="lich-gui-mail", daemon=True).start()


def delete_for_courses(db: Session, course_ids: list[str]):
    """Xóa khóa học thì xóa luôn lịch nhắc gắn với khóa đó (và nhật ký gửi)."""
    if not course_ids: return
    ids = db.scalars(select(EmailReminder.id).where(EmailReminder.course_id.in_(course_ids))).all()
    if ids:
        db.execute(delete(EmailLog).where(EmailLog.reminder_id.in_(ids)))
        db.execute(delete(EmailReminder).where(EmailReminder.id.in_(ids)))


# ---------- API ----------
class ReminderIn(BaseModel):
    kind: str
    title: str
    note: str = ""
    courseId: str | None = None
    link: str = ""
    eventAt: str
    sendAt: str
    audience: str = "tat-ca"  # tat-ca | chon
    learnerIds: list[str] = []  # học viên được chọn khi audience = chon
    extraEmails: list[str] = []  # email nhập tay thêm


def clean_emails(raw: list[str]) -> list[str]:
    """Tách (cho phép dán cả chuỗi có dấu phẩy, chấm phẩy, xuống dòng), kiểm tra, bỏ trùng."""
    out = []
    for item in raw or []:
        for em in re.split(r"[\s,;]+", item or ""):
            em = em.strip().strip("<>").lower()
            if not em: continue
            if not EMAIL_RE.match(em): raise HTTPException(400, f"Email không hợp lệ: {em}")
            if em not in out: out.append(em)
    if len(out) > MAX_EXTRA: raise HTTPException(400, f"Tối đa {MAX_EXTRA} email nhập thêm cho một lịch")
    return out


class TestIn(BaseModel):
    to: str | None = None


def s_reminder(r: EmailReminder, course: m.Course | None) -> dict:
    return dict(id=r.id, kind=r.kind, title=r.title, note=r.note, link=r.link, courseId=r.course_id,
                courseLabel=f"{course.code} · {course.title}" if course else "", eventAt=r.event_at, sendAt=r.send_at,
                status=r.status, sentCount=r.sent_count, failCount=r.fail_count, noEmailCount=r.no_email_count,
                lastError=r.last_error, createdAt=r.created_at, sentAt=r.sent_at,
                audience=r.audience or "tat-ca", learnerIds=r.learner_ids or [], extraEmails=r.extra_emails or [])


def build_router(current_user, teacher, own_course) -> APIRouter:
    rt = APIRouter()

    def own(db: Session, rid: str, user: m.User) -> EmailReminder:
        r = db.get(EmailReminder, rid)
        if not r or r.owner_id != user.id: raise HTTPException(404, "Không tìm thấy lịch")
        return r

    def clean(body: ReminderIn, db: Session, user: m.User) -> dict:
        if body.kind not in KINDS: raise HTTPException(400, "Loại lịch không hợp lệ")
        title = " ".join(body.title.split())
        if not (2 <= len(title) <= MAX_TITLE): raise HTTPException(400, f"Tiêu đề cần 2–{MAX_TITLE} ký tự")
        note = body.note.strip()
        if len(note) > MAX_NOTE: raise HTTPException(400, f"Ghi chú tối đa {MAX_NOTE} ký tự")
        if body.courseId: own_course(db, body.courseId, user)
        link = body.link.strip()
        if link and not link.startswith("/"): raise HTTPException(400, "Đường dẫn phải là đường dẫn trong web, bắt đầu bằng /")
        event_at, send_at = parse_time(body.eventAt, "diễn ra"), parse_time(body.sendAt, "gửi")
        if send_at < iso(utcnow() - timedelta(minutes=5)): raise HTTPException(400, "Giờ gửi đã qua. Chọn \"Gửi ngay\" hoặc một giờ sau hiện tại.")
        if send_at > event_at and body.kind != "nhac-hoc": raise HTTPException(400, "Giờ gửi phải trước (hoặc đúng) giờ diễn ra")
        extra = clean_emails(body.extraEmails)
        if body.audience not in ("tat-ca", "chon"): raise HTTPException(400, "Người nhận không hợp lệ")
        ids = []
        if body.audience == "chon":
            valid = set(db.scalars(select(m.User.id).where(m.User.role == "hoc-vien", m.User.id.in_(body.learnerIds or []))).all())
            ids = [i for i in dict.fromkeys(body.learnerIds or []) if i in valid]
            if not ids and not extra: raise HTTPException(400, "Hãy chọn ít nhất một học viên hoặc nhập một email")
        return dict(kind=body.kind, title=title, note=note, course_id=body.courseId or None, link=link, event_at=event_at,
                    send_at=send_at, audience=body.audience, learner_ids=ids, extra_emails=extra)

    def out(db: Session, r: EmailReminder) -> dict:
        return s_reminder(r, db.get(m.Course, r.course_id) if r.course_id else None)

    @rt.get("/api/reminders/status")
    def status(user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        name, addr = mailer.sender()
        learners = db.scalars(select(m.User).where(m.User.role == "hoc-vien")).all()
        return dict(configured=mailer.configured(), mode=mailer.mode(), fromName=name, fromEmail=(addr or ("Gmail của bạn" if mailer.mode() == "gmail-script" else "")) if mailer.configured() else "",
                    dailyLimit=mailer.daily_limit(), sentToday=sent_today(db), cron=bool(os.getenv("CRON_SECRET")),
                    learners=len(learners), learnersWithEmail=sum(1 for u in learners if u.email and u.email_notify is not False))

    # Danh sách học viên để giảng viên tích chọn người nhận. Không trả địa chỉ email, chỉ cho biết có email/đang nhận mail không.
    @rt.get("/api/reminders/learners")
    def learners(user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        us = db.scalars(select(m.User).where(m.User.role == "hoc-vien").order_by(m.User.name)).all()
        return [dict(id=u.id, name=u.name, unit=u.unit or "", hasEmail=bool(u.email), emailOn=bool(u.email) and u.email_notify is not False) for u in us]

    @rt.get("/api/reminders")
    def list_(user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        rs = db.scalars(select(EmailReminder).where(EmailReminder.owner_id == user.id).order_by(EmailReminder.send_at.desc())).all()
        return [out(db, r) for r in rs]

    @rt.post("/api/reminders")
    def create(body: ReminderIn, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        r = EmailReminder(id="em" + uuid.uuid4().hex[:10], owner_id=user.id, created_at=iso(utcnow()), **clean(body, db, user))
        db.add(r); db.commit()
        if r.send_at <= iso(utcnow()): threading.Thread(target=run_safely, args=(r.id,), daemon=True).start()  # "Gửi ngay"
        return out(db, r)

    @rt.patch("/api/reminders/{rid}")
    def update(rid: str, body: ReminderIn, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        r = own(db, rid, user)
        if r.status != "cho": raise HTTPException(409, "Lịch đã gửi, không sửa được. Hãy tạo lịch mới.")
        for k, v in clean(body, db, user).items(): setattr(r, k, v)
        db.commit()
        if r.send_at <= iso(utcnow()): threading.Thread(target=run_safely, args=(r.id,), daemon=True).start()
        return out(db, r)

    @rt.post("/api/reminders/{rid}/send-now")
    def send_now(rid: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        r = own(db, rid, user)
        if r.status not in ("cho", "dang-gui"): raise HTTPException(409, "Lịch này đã gửi xong")
        if r.status == "cho": r.send_at = iso(utcnow()); db.commit()
        threading.Thread(target=run_safely, args=(r.id,), daemon=True).start()
        return out(db, r)

    @rt.delete("/api/reminders/{rid}")
    def remove(rid: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        r = own(db, rid, user)
        db.execute(delete(EmailLog).where(EmailLog.reminder_id == r.id))
        db.delete(r); db.commit()
        return {"ok": True}

    @rt.post("/api/reminders/test")
    def test(body: TestIn, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        """Gửi thử 1 mail tới chính email của giảng viên (không tính vào lịch)."""
        if not mailer.configured(): raise HTTPException(400, "Server chưa cấu hình gửi mail (thiếu GMAIL_SCRIPT_URL / GMAIL_SCRIPT_SECRET)")
        to = (user.email or "").strip()
        if not to: raise HTTPException(400, "Hồ sơ của bạn chưa có email. Hãy thêm email ở Hồ sơ của tôi.")
        ok, err = mailer.send(to, user.name, "[Gửi thử] MOOC Trợ lý Giảng viên",
                              f"<p>Chào {html.escape(user.name)},</p><p>Đây là email gửi thử. Nếu bạn đọc được dòng này thì gửi mail đã chạy.</p>",
                              f"Chào {user.name},\n\nĐây là email gửi thử. Nếu bạn đọc được dòng này thì gửi mail đã chạy.")
        if not ok: raise HTTPException(502, f"Gửi thử không được: {err}")
        return {"ok": True, "to": to}

    # Cho dịch vụ hẹn giờ bên ngoài gọi (tùy chọn). Không cần đăng nhập, nhưng phải có header X-Cron-Key = CRON_SECRET.
    @rt.post("/api/cron/send-due")
    def cron(x_cron_key: str | None = Header(None), db: Session = Depends(get_db)):
        secret = (os.getenv("CRON_SECRET") or "").strip()
        if not secret: raise HTTPException(404, "Chưa bật (thiếu CRON_SECRET)")
        if not x_cron_key or not hmac.compare_digest(x_cron_key.strip(), secret): raise HTTPException(403, "Sai khóa")
        return process_due(db)

    return rt
