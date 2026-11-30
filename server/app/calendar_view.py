"""LỊCH TỔNG QUÁT (Calendar), thêm 2026-11-27.
Gom mọi lịch liên quan tới người đang đăng nhập vào một danh sách sự kiện có giờ bắt đầu và kết thúc,
để giao diện vẽ mỗi lịch thành một thanh dài theo khoảng thời gian (xem theo tuần hoặc tháng).

Nguồn dữ liệu:
- Phòng học đã đặt lịch (study.py, bảng study_schedules): chủ phòng, người đã tham gia, người được mời (chưa nhận lời).
- Lịch của giảng viên ở trang "Lịch & gửi mail" (reminders.py, bảng email_reminders): giảng viên thấy lịch mình tạo,
  học viên thấy lịch gửi cho mọi học viên hoặc có tên mình. Lịch này chỉ có một mốc giờ, nên vẽ dài theo DEFAULT_LEN.
"""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models as m
from .db import get_db
from .reminders import KINDS, EmailReminder

# Độ dài vẽ trên lịch (phút) cho lịch chỉ có một mốc giờ.
DEFAULT_LEN = {"buoi-hoc": 60, "han-nop": 30, "nhac-hoc": 30}
ROOM_DEFAULT_MIN = 60  # phòng học cũ chưa có giờ kết thúc
MAX_RANGE_DAYS = 62    # mỗi lần hỏi tối đa ~2 tháng

iso = lambda d: d.strftime("%Y-%m-%dT%H:%M:%SZ")
parse = lambda s: datetime.strptime(s, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def to_utc(raw: str) -> datetime:
    try:
        d = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        return (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)
    except (ValueError, AttributeError): raise HTTPException(400, "Khoảng thời gian không hợp lệ")


def who(u: m.User | None) -> str:
    return " ".join(x for x in (u.title, u.name) if x) if u else ""


def build_router(current_user) -> APIRouter:
    r = APIRouter(prefix="/api")

    @r.get("/calendar")
    def calendar(start: str, end: str, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        """Sự kiện giao với khoảng [start, end). Mỗi sự kiện: id, nguồn, loại, tiêu đề, giờ bắt đầu/kết thúc (UTC), vai trò của mình, liên kết."""
        a, b = to_utc(start), to_utc(end)
        if b <= a or b - a > timedelta(days=MAX_RANGE_DAYS): raise HTTPException(400, "Khoảng thời gian không hợp lệ")
        A, B = iso(a), iso(b)
        out = []

        # 1) Phòng học đã đặt lịch: lấy rộng thêm 8 giờ về trước để bắt được buổi bắt đầu trước khoảng nhưng còn kéo dài vào trong.
        for sc in db.scalars(select(m.StudySchedule).where(m.StudySchedule.start_at < B, m.StudySchedule.start_at >= iso(a - timedelta(hours=8)))).all():
            sc_end = sc.end_at or iso(parse(sc.start_at) + timedelta(minutes=ROOM_DEFAULT_MIN))
            if sc_end <= A: continue
            parts = sc.participants or []
            if user.id == sc.owner_id: role = "chu-phong"
            elif user.id in parts: role = "thu-ky" if sc.secretary_id == user.id else "tham-gia"
            elif user.id in (sc.invitees or []): role = "duoc-moi"
            else: continue  # phòng mở cho mọi người nhưng mình chưa tham gia: không hiện cho đỡ rối
            owner = db.get(m.User, sc.owner_id)
            out.append(dict(id=sc.id, source="phong-hoc", kind="phong-hoc", kindLabel="Phòng học", title=sc.title, start=sc.start_at, end=sc_end,
                            role=role, people=1 + len(parts), owner=who(owner), link="/hoc-chung"))

        # 2) Lịch giảng viên tạo ở "Lịch & gửi mail".
        q = select(EmailReminder).where(EmailReminder.event_at < B, EmailReminder.event_at >= iso(a - timedelta(hours=2)))
        if user.role == "giang-vien": q = q.where(EmailReminder.owner_id == user.id)
        for rm in db.scalars(q).all():
            if user.role != "giang-vien" and not (rm.audience != "chon" or user.id in (rm.learner_ids or [])): continue
            en = iso(parse(rm.event_at) + timedelta(minutes=DEFAULT_LEN.get(rm.kind, 30)))
            if en <= A: continue
            course = db.get(m.Course, rm.course_id) if rm.course_id else None
            out.append(dict(id=rm.id, source="lich-gv", kind=rm.kind, kindLabel=KINDS.get(rm.kind, "Lịch"), title=rm.title, start=rm.event_at, end=en,
                            role="tao" if rm.owner_id == user.id else "nhan", course=course.code if course else "", note=(rm.note or "")[:200],
                            link=rm.link or ("/lich-gui-mail" if user.role == "giang-vien" else "/thong-bao"), pointInTime=True))

        out.sort(key=lambda e: (e["start"], e["end"]))
        return out

    return r
