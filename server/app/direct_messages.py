"""NHẮN TIN TRỰC TIẾP (thêm 2026-11-27): giảng viên và học viên tìm đúng tên người dùng rồi gửi tin nhắn riêng.
- Tìm người: theo họ tên hoặc tên đăng nhập (không phân biệt hoa thường), tối thiểu 2 ký tự.
- Mỗi cặp người dùng là một cuộc trò chuyện. Tin nhắn chỉ người gửi và người nhận xem được.
- Biểu tượng tin nhắn ở thanh trên hiện số tin chưa đọc (GET /api/dm/unread).
"""
import time
import unicodedata
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import Boolean, Integer, String, Text, and_, func, or_, select, update
from sqlalchemy.orm import Mapped, Session, mapped_column

from . import models as m
from .db import Base, get_db

MAX_LEN = 2000        # ký tự mỗi tin
PAGE = 200            # số tin tối đa trả về mỗi lần mở cuộc trò chuyện
RATE = (10, 15)       # tối đa 10 tin trong 15 giây
SENT: dict[str, list[float]] = {}


class DirectMessage(Base):
    """Một tin nhắn riêng giữa hai người dùng."""
    __tablename__ = "direct_messages"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    sender_id: Mapped[str] = mapped_column(String, index=True)
    receiver_id: Mapped[str] = mapped_column(String, index=True)
    text: Mapped[str] = mapped_column(Text)
    at: Mapped[str] = mapped_column(String)  # UTC 2026-11-27T13:00:00Z
    read: Mapped[bool] = mapped_column(Boolean, default=False)


class SendIn(BaseModel):
    text: str


iso_now = lambda: datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def plain(s: str) -> str:
    """Chữ thường, bỏ dấu tiếng Việt và khoảng trắng thừa để so khớp khi tìm tên."""
    s = unicodedata.normalize("NFD", " ".join(s.split()).lower().replace("đ", "d"))
    return "".join(c for c in s if unicodedata.category(c) != "Mn")


def s_person(u: m.User) -> dict:
    return dict(id=u.id, name=u.name, title=u.title or "", role=u.role, username=u.username or "", unit=u.unit or "")


def s_msg(x: DirectMessage, me: str) -> dict:
    return dict(id=x.id, text=x.text, at=x.at, mine=x.sender_id == me, read=bool(x.read))


def between(a: str, b: str):
    return or_(and_(DirectMessage.sender_id == a, DirectMessage.receiver_id == b), and_(DirectMessage.sender_id == b, DirectMessage.receiver_id == a))


def build_router(current_user) -> APIRouter:
    r = APIRouter(prefix="/api/dm")

    def other(db: Session, uid: str, me: m.User) -> m.User:
        u = db.get(m.User, uid)
        if not u or not u.password_hash: raise HTTPException(404, "Không tìm thấy người này")
        if u.id == me.id: raise HTTPException(400, "Không tự nhắn cho mình được")
        return u

    @r.get("/users")
    def search(q: str = "", user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        """Tìm người theo họ tên hoặc tên đăng nhập, không phân biệt hoa thường và dấu ("hoai nam" tìm ra "Trần Hoài Nam")."""
        key = plain(q)
        if len(key) < 2: return []
        hits = []
        for u in db.scalars(select(m.User).where(m.User.id != user.id, m.User.password_hash.is_not(None)).order_by(m.User.name).limit(5000)).all():
            name, uname = plain(u.name or ""), (u.username or "").lower()
            if key in name or key in uname or key in plain(" ".join(x for x in (u.title, u.name) if x)):
                hits.append((0 if name.startswith(key) or uname.startswith(key) or uname == key else 1, u))
        hits.sort(key=lambda h: h[0])
        return [s_person(u) for _, u in hits[:10]]

    @r.get("/unread")
    def unread(user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        n = db.scalar(select(func.count()).select_from(DirectMessage).where(DirectMessage.receiver_id == user.id, DirectMessage.read.is_(False)))
        return dict(count=n or 0)

    @r.get("/conversations")
    def conversations(user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        """Danh sách người đã nhắn với mình, mới nhất lên đầu, kèm tin cuối và số tin chưa đọc."""
        rows = db.scalars(select(DirectMessage).where(or_(DirectMessage.sender_id == user.id, DirectMessage.receiver_id == user.id)).order_by(DirectMessage.id.desc()).limit(2000)).all()
        seen: dict[str, dict] = {}
        for x in rows:
            pid = x.receiver_id if x.sender_id == user.id else x.sender_id
            c = seen.get(pid)
            if not c:
                p = db.get(m.User, pid)
                if not p: continue
                c = seen[pid] = dict(person=s_person(p), last=s_msg(x, user.id), unread=0)
            if x.receiver_id == user.id and not x.read: c["unread"] += 1
        return list(seen.values())

    @r.get("/with/{uid}")
    def thread(uid: str, after: int = 0, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        """Tin nhắn giữa mình và một người (after = chỉ lấy tin mới hơn id này). Mở ra là đánh dấu đã đọc."""
        p = other(db, uid, user)
        q = select(DirectMessage).where(between(user.id, uid))
        if after: q = q.where(DirectMessage.id > after).order_by(DirectMessage.id)
        else: q = q.order_by(DirectMessage.id.desc()).limit(PAGE)
        msgs = sorted(db.scalars(q).all(), key=lambda x: x.id)
        db.execute(update(DirectMessage).where(DirectMessage.sender_id == uid, DirectMessage.receiver_id == user.id, DirectMessage.read.is_(False)).values(read=True))
        db.commit()
        return dict(person=s_person(p), messages=[s_msg(x, user.id) for x in msgs])

    @r.post("/with/{uid}")
    def send(uid: str, body: SendIn, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        other(db, uid, user)
        text = body.text.strip()
        if not text: raise HTTPException(400, "Tin nhắn trống")
        if len(text) > MAX_LEN: raise HTTPException(400, f"Tin nhắn dài tối đa {MAX_LEN} ký tự")
        now = time.time()
        recent = [t for t in SENT.get(user.id, []) if now - t < RATE[1]]
        if len(recent) >= RATE[0]: raise HTTPException(429, "Bạn gửi nhanh quá, chờ vài giây nhé")
        SENT[user.id] = recent + [now]
        x = DirectMessage(sender_id=user.id, receiver_id=uid, text=text, at=iso_now(), read=False)
        db.add(x); db.commit()
        return s_msg(x, user.id)

    return r
