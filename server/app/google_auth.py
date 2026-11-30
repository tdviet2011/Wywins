"""
ĐĂNG NHẬP / ĐĂNG KÝ BẰNG GOOGLE (2026-11-28).
Trình duyệt dùng nút "Đăng nhập với Google" (Google Identity Services) lấy ID token, gửi lên đây.
Server hỏi Google (tokeninfo) để chắc token thật, đúng ứng dụng mình (aud = GOOGLE_CLIENT_ID), email đã xác minh.
Cấu hình trên Render: GOOGLE_CLIENT_ID (Client ID loại "Web application" trong Google Cloud Console; không phải bí mật).
"""
import os
import time
from datetime import datetime, timedelta
import uuid

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import models as m
from .db import get_db

TOKENINFO = "https://oauth2.googleapis.com/tokeninfo"


def client_id() -> str: return (os.getenv("GOOGLE_CLIENT_ID") or "").strip()


def verify(credential: str) -> dict:
    """Trả thông tin Google đã xác minh: sub, email, name. Sai gì cũng 401."""
    if not client_id(): raise HTTPException(503, "Chưa bật đăng nhập Google (thiếu GOOGLE_CLIENT_ID)")
    if not credential or len(credential) > 4096: raise HTTPException(400, "Thiếu mã đăng nhập Google")
    try:
        r = httpx.get(TOKENINFO, params={"id_token": credential}, timeout=10)
    except Exception:
        raise HTTPException(503, "Không kết nối được Google, hãy thử lại")
    if r.status_code != 200: raise HTTPException(401, "Phiên đăng nhập Google không hợp lệ, hãy thử lại")
    info = r.json()
    if info.get("aud") != client_id(): raise HTTPException(401, "Mã Google không dành cho ứng dụng này")
    if info.get("iss") not in ("accounts.google.com", "https://accounts.google.com"): raise HTTPException(401, "Mã Google không hợp lệ")
    if str(info.get("email_verified")).lower() != "true": raise HTTPException(401, "Email Google chưa được xác minh")
    if int(info.get("exp", 0)) < time.time(): raise HTTPException(401, "Phiên Google đã hết hạn, hãy bấm lại")
    if not info.get("sub") or not info.get("email"): raise HTTPException(401, "Thiếu thông tin tài khoản Google")
    return {"sub": str(info["sub"]), "email": str(info["email"]).strip().lower(), "name": " ".join(str(info.get("name") or "").split())}


class GoogleIn(BaseModel):
    credential: str
    mode: str = "login"  # login | register
    role: str | None = None
    title: str | None = None
    gender: str | None = None
    className: str | None = None
    acceptTerms: bool = False
    acceptCopyright: bool = False


def build_router(new_session, titles, now, current_user, s_user) -> APIRouter:
    r = APIRouter(prefix="/api/auth")

    @r.get("/config")
    def config():
        return {"googleClientId": client_id() or None}

    @r.post("/google")
    def google(body: GoogleIn, db: Session = Depends(get_db)):
        g = verify(body.credential)
        u = db.scalar(select(m.User).where(m.User.google_sub == g["sub"]))
        if not u:  # tài khoản cũ (đăng ký bằng SĐT) cùng email đã xác minh thì nối vào Google
            same = db.scalars(select(m.User).where(func.lower(m.User.email) == g["email"])).all()
            if len(same) == 1 and not same[0].google_sub: u = same[0]; u.google_sub = g["sub"]
        if u:
            u.google_email = g["email"]  # email Google đã xác minh mới nhất: dùng để cấp quyền xem bài giảng (access.py)
            return new_session(db, u)
        # Người mới: tự tạo tài khoản và vào luôn (không còn trang Đăng ký). Mặc định là học viên;
        # giảng viên bấm "Tôi là giảng viên" ngay sau lần đầu (POST /api/auth/choose-role).
        # Nút Google có dòng: đăng nhập là đồng ý Điều khoản sử dụng và ghi nhận bản quyền Thân Đức Việt.
        role = body.role if body.mode == "register" and body.role in ("giang-vien", "hoc-vien") else "hoc-vien"
        title = (body.title or "").strip() if role == "giang-vien" else ""
        if title not in titles: raise HTTPException(400, "Học vị không hợp lệ")
        name = g["name"] or g["email"].split("@")[0]
        u = m.User(id=("gv-" if role == "giang-vien" else "hv-") + uuid.uuid4().hex[:8], name=name, title=title, role=role, unit="", gender="",
                   email=g["email"], google_sub=g["sub"], google_email=g["email"], phone=None, password_hash=None, created_at=now())
        db.add(u); db.flush()
        return {**new_session(db, u), "isNew": True}

    class RoleIn(BaseModel):
        role: str
        title: str = ""

    @r.post("/choose-role")
    def choose_role(body: RoleIn, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
        """Chọn vai trò MỘT LẦN ngay sau khi tạo tài khoản bằng Google (trong 24 giờ, chưa có dữ liệu học tập/giảng dạy)."""
        if not user.google_sub or user.password_hash: raise HTTPException(403, "Chỉ tài khoản mới tạo bằng Google mới đổi vai trò ở đây")
        try: fresh = datetime.now() - datetime.strptime(user.created_at, "%Y-%m-%d %H:%M") < timedelta(hours=24)
        except ValueError: fresh = False
        if not fresh: raise HTTPException(403, "Đã quá thời gian chọn vai trò; hãy liên hệ quản trị")
        if body.role not in ("giang-vien", "hoc-vien"): raise HTTPException(400, "Vai trò không hợp lệ")
        title = body.title.strip() if body.role == "giang-vien" else ""
        if title not in titles: raise HTTPException(400, "Học vị không hợp lệ")
        if body.role != user.role and (db.scalar(select(m.Course.id).where(m.Course.instructor_id == user.id).limit(1)) or db.scalar(select(m.Question.id).where(m.Question.learner_id == user.id).limit(1))):
            raise HTTPException(400, "Tài khoản đã có dữ liệu, không đổi vai trò được")
        user.role, user.title = body.role, title
        db.commit()
        return s_user(user)

    return r
