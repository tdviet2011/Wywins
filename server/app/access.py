"""
PHÂN QUYỀN XEM BÀI GIẢNG (2026-11-29).

- Giảng viên có danh sách "Lớp của tôi": mỗi dòng là (mã lớp, email). Thêm bằng tệp Excel/CSV (cột Email + Mã lớp) hoặc nhập tay.
  Mã lớp là riêng của từng giảng viên. Lớp do giảng viên gán, KHÔNG ghi đè trường "Lớp" học viên tự khai ở Hồ sơ.
- Mỗi khóa học chọn chế độ xem trước khi xuất bản: "cong-khai" (mọi học viên) hoặc "theo-lop" (các mã lớp được tick).
- Trong từng khóa, giảng viên còn "thêm riêng" (kind=them) hoặc "chặn" (kind=chan) từng email, không ảnh hưởng lớp hay khóa khác.
- Học viên xem được khóa khi: khóa đã xuất bản VÀ (công khai HOẶC thuộc lớp được cấp HOẶC được thêm riêng) VÀ không bị chặn.
- Email dùng để khớp quyền là email Google ĐÃ XÁC MINH (User.google_email), không phải email tự khai ở Hồ sơ.
  Email chưa có tài khoản vẫn được giữ quyền: người đó đăng nhập Google lần đầu là xem được ngay.
- Tệp danh sách chỉ được máy chủ đọc, không gửi cho AI và không lưu lại.
"""
import csv
import io
import re
import unicodedata
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import Integer, String, UniqueConstraint, delete, func, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from . import models as m
from .db import get_db

MODES = ("cong-khai", "theo-lop")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
FILE_MAX_MB = 10
MAX_ROWS = 3000  # dòng tối đa mỗi lần nhập
MAX_MEMBERS = 20000  # tổng số dòng lớp của một giảng viên
CODE_MAX = 40
NO_ACCESS = "Bạn chưa được cấp quyền xem bài giảng này. Nếu bạn thuộc lớp học, hãy đăng nhập bằng đúng Gmail đã đăng ký với giảng viên."


class ClassMember(m.Base):
    """Một học viên (theo email) trong một lớp của giảng viên."""
    __tablename__ = "class_members"
    __table_args__ = (UniqueConstraint("teacher_id", "class_code", "email"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    teacher_id: Mapped[str] = mapped_column(String, index=True)
    class_code: Mapped[str] = mapped_column(String)
    email: Mapped[str] = mapped_column(String, index=True)
    created_at: Mapped[str] = mapped_column(String, default="")


class CourseAccess(m.Base):
    """Chỉnh riêng trong một khóa: them = thêm riêng email này, chan = chặn email này (kể cả khi thuộc lớp được cấp)."""
    __tablename__ = "course_access"
    __table_args__ = (UniqueConstraint("course_id", "email"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    course_id: Mapped[str] = mapped_column(String, index=True)
    email: Mapped[str] = mapped_column(String)
    kind: Mapped[str] = mapped_column(String)
    created_at: Mapped[str] = mapped_column(String, default="")


def now() -> str: return datetime.now().strftime("%Y-%m-%d %H:%M")
def norm_email(s) -> str: return str(s or "").strip().strip("<>;,").lower()
def norm_code(s) -> str: return " ".join(str(s or "").split()).upper()[:CODE_MAX]
def verified_email(u: m.User | None) -> str:
    """Email Google đã xác minh của tài khoản (rỗng nếu tài khoản chưa từng đăng nhập Google)."""
    return (u.google_email or "").strip().lower() if u is not None and u.google_sub else ""


# ---------- Quy tắc xem ----------
def _granted(db: Session, c: m.Course, email: str) -> bool:
    """Email này có được xem khóa c không (chưa xét chặn, chưa xét trạng thái xuất bản)."""
    if c.access_mode == "cong-khai": return True
    if not email: return False
    if db.scalar(select(CourseAccess.id).where(CourseAccess.course_id == c.id, CourseAccess.email == email, CourseAccess.kind == "them")): return True
    codes = [norm_code(x) for x in (c.access_classes or [])]
    return bool(c.access_mode == "theo-lop" and codes and db.scalar(select(ClassMember.id).where(
        ClassMember.teacher_id == c.instructor_id, ClassMember.email == email, ClassMember.class_code.in_(codes)).limit(1)))


def _blocked(db: Session, c: m.Course, email: str) -> bool:
    return bool(email and db.scalar(select(CourseAccess.id).where(CourseAccess.course_id == c.id, CourseAccess.email == email, CourseAccess.kind == "chan")))


def can_view(db: Session, user: m.User, c: m.Course | None) -> bool:
    """Người này có được xem nội dung đã đăng của khóa c không. Giảng viên chủ khóa luôn được."""
    if c is None: return False
    if user.role == "giang-vien" and c.instructor_id == user.id: return True
    if c.status != "da-xuat-ban" or c.access_mode not in MODES: return False
    email = verified_email(user)
    return not _blocked(db, c, email) and _granted(db, c, email)


def require_view(db: Session, user: m.User, c: m.Course | None, missing: str = "Không tìm thấy khóa học"):
    """404 nếu khóa không tồn tại hoặc chưa xuất bản (không lộ khóa chưa công bố); 403 nếu đã xuất bản nhưng không có quyền."""
    if c is None or (c.status != "da-xuat-ban" and not (user.role == "giang-vien" and c.instructor_id == user.id)): raise HTTPException(404, missing)
    if not can_view(db, user, c): raise HTTPException(403, NO_ACCESS)


def viewer_ids(db: Session, c: m.Course) -> list[str]:
    """Mã các tài khoản học viên đang xem được khóa c (để gửi thông báo đúng người)."""
    learners = db.scalars(select(m.User).where(m.User.role == "hoc-vien")).all()
    return [u.id for u in learners if can_view(db, u, c)]


def delete_for_courses(db: Session, course_ids: list[str]):
    if course_ids: db.execute(delete(CourseAccess).where(CourseAccess.course_id.in_(course_ids)))


# ---------- Đọc tệp danh sách (Excel / CSV) ----------
def _plain(s) -> str:
    s = unicodedata.normalize("NFD", str(s or "")).replace("đ", "d").replace("Đ", "D")
    return " ".join("".join(ch for ch in s if unicodedata.category(ch) != "Mn").lower().replace("_", " ").replace("-", " ").split())


def _is_email_head(h: str) -> bool: return any(k in h for k in ("email", "gmail", "e mail", "mail", "thu dien tu"))
def _is_class_head(h: str) -> bool: return h in ("lop", "class", "ma lop", "malop", "lop hoc", "ma lop hoc", "class code", "ten lop") or h.startswith(("ma lop", "lop "))


def _table_from_file(name: str, data: bytes) -> list[list[str]]:
    ext = Path(name or "").suffix.lower()
    if ext == ".xlsx":
        try:
            from openpyxl import load_workbook
            wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
            ws = wb.worksheets[0]
            rows = [["" if v is None else str(v).strip() for v in row] for _, row in zip(range(MAX_ROWS + 20), ws.iter_rows(values_only=True))]
            wb.close()
            return rows
        except Exception: raise HTTPException(400, "Không đọc được tệp Excel. Hãy kiểm tra tệp có bị hỏng hoặc đặt mật khẩu không")
    if ext == ".csv":
        for enc in ("utf-8-sig", "cp1258", "latin-1"):
            try: text = data.decode(enc); break
            except UnicodeDecodeError: continue
        try: dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t")
        except csv.Error: dialect = csv.excel
        return [[c.strip() for c in row] for _, row in zip(range(MAX_ROWS + 20), csv.reader(io.StringIO(text), dialect))]
    if ext == ".xls": raise HTTPException(400, "Tệp .xls đời cũ chưa hỗ trợ. Hãy mở bằng Excel rồi lưu lại thành .xlsx")
    raise HTTPException(400, "Chỉ nhận tệp Excel (.xlsx) hoặc .csv")


def rows_from_table(table: list[list[str]]) -> list[dict]:
    """Tìm cột Email và cột Mã lớp: theo dòng tiêu đề nếu có (trong 10 dòng đầu), nếu không thì đoán theo nội dung."""
    lines = [n for n, r in enumerate(table, start=1) if any(c for c in r)]  # số dòng thật trong tệp (để báo lỗi đúng dòng)
    table = [r for r in table if any(c for c in r)]
    if not table: raise HTTPException(400, "Tệp không có dữ liệu")
    head_i, e_col, c_col = None, None, None
    for i, row in enumerate(table[:10]):
        heads = [_plain(c) for c in row]
        e = next((j for j, h in enumerate(heads) if _is_email_head(h)), None)
        k = next((j for j, h in enumerate(heads) if j != e and _is_class_head(h)), None)
        if e is not None and k is not None: head_i, e_col, c_col = i, e, k; break
    if head_i is None:  # không có tiêu đề: cột có nhiều email nhất là Email, cột có dữ liệu còn lại đầu tiên là Mã lớp
        width = max(len(r) for r in table)
        score = [sum(1 for r in table if j < len(r) and EMAIL_RE.match(norm_email(r[j]))) for j in range(width)]
        if not score or max(score) == 0: raise HTTPException(400, "Không tìm thấy cột Email. Hãy đặt tiêu đề cột là \"Email\" và \"Mã lớp\"")
        e_col = score.index(max(score))
        c_col = next((j for j in range(width) if j != e_col and any(j < len(r) and r[j] for r in table)), None)
        if c_col is None: raise HTTPException(400, "Không tìm thấy cột Mã lớp. Hãy đặt tiêu đề cột là \"Email\" và \"Mã lớp\"")
        head_i = -1
    out = []
    for i in range(head_i + 1, len(table)):
        r, n = table[i], lines[i]
        email = r[e_col] if e_col < len(r) else ""
        code = r[c_col] if c_col < len(r) else ""
        if not email and not code: continue
        out.append(dict(line=n, email=email, classCode=code))
    if len(out) > MAX_ROWS: raise HTTPException(400, f"Tệp có quá nhiều dòng (tối đa {MAX_ROWS} dòng mỗi lần)")
    return out


def check_rows(db: Session, teacher_id: str, rows: list[dict]) -> dict:
    """Kiểm tra danh sách (email, mã lớp) trước khi lưu: hợp lệ / sai / trùng; email nào đã có tài khoản Google, dòng nào đã có sẵn."""
    valid, invalid, seen, dup = [], [], set(), 0
    for i, r in enumerate(rows):
        line = r.get("line") or i + 1
        email, code = norm_email(r.get("email")), norm_code(r.get("classCode"))
        if not email or not EMAIL_RE.match(email): invalid.append(dict(line=line, email=str(r.get("email") or "")[:120], classCode=code, reason="Email không hợp lệ")); continue
        if not code: invalid.append(dict(line=line, email=email, classCode="", reason="Thiếu mã lớp")); continue
        if (email, code) in seen: dup += 1; continue
        seen.add((email, code)); valid.append(dict(line=line, email=email, classCode=code))
    emails = list({v["email"] for v in valid})
    known = {}
    for i in range(0, len(emails), 500):
        for u in db.scalars(select(m.User).where(m.User.google_email.in_(emails[i:i + 500]), m.User.google_sub.is_not(None))): known[u.google_email.lower()] = u.name
    have = {(x.email, x.class_code) for x in db.scalars(select(ClassMember).where(ClassMember.teacher_id == teacher_id, ClassMember.email.in_(emails)))} if emails else set()
    for v in valid:
        v["name"] = known.get(v["email"]); v["registered"] = v["email"] in known; v["exists"] = (v["email"], v["classCode"]) in have
    return dict(valid=valid, invalid=invalid, duplicates=dup)


# ---------- API cho giảng viên ----------
class Row(BaseModel):
    email: str
    classCode: str


class RowsIn(BaseModel):
    rows: list[Row]


class MoveIn(BaseModel):
    email: str
    fromCode: str
    toCode: str


class AccessIn(BaseModel):
    mode: str
    classes: list[str] = []


class PersonIn(BaseModel):
    email: str
    kind: str  # them | chan


def build_router(teacher, own_course) -> APIRouter:
    r = APIRouter(prefix="/api")

    def names_for(db: Session, emails) -> dict[str, str]:
        emails, out = list(set(emails)), {}
        for i in range(0, len(emails), 500):
            for u in db.scalars(select(m.User).where(m.User.google_email.in_(emails[i:i + 500]), m.User.google_sub.is_not(None))): out[u.google_email.lower()] = u.name
        return out

    def class_summary(db: Session, tid: str) -> list[dict]:
        rows = db.execute(select(ClassMember.class_code, func.count()).where(ClassMember.teacher_id == tid).group_by(ClassMember.class_code).order_by(ClassMember.class_code)).all()
        return [dict(code=code, count=n) for code, n in rows]

    # ----- Lớp của tôi -----
    @r.get("/classes")
    def classes(user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        members = db.scalars(select(ClassMember).where(ClassMember.teacher_id == user.id).order_by(ClassMember.class_code, ClassMember.email)).all()
        names = names_for(db, [x.email for x in members])
        return dict(classes=class_summary(db, user.id),
                    members=[dict(email=x.email, classCode=x.class_code, name=names.get(x.email), registered=x.email in names, addedAt=x.created_at) for x in members])

    @r.post("/classes/preview-file")
    def preview_file(file: UploadFile = File(...), user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        data = file.file.read(FILE_MAX_MB * 1024 * 1024 + 1)
        if not data: raise HTTPException(400, "Tệp trống")
        if len(data) > FILE_MAX_MB * 1024 * 1024: raise HTTPException(413, f"Tệp quá lớn (tối đa {FILE_MAX_MB} MB)")
        return check_rows(db, user.id, rows_from_table(_table_from_file(file.filename or "", data)))

    @r.post("/classes/preview")
    def preview(body: RowsIn, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        if len(body.rows) > MAX_ROWS: raise HTTPException(400, f"Tối đa {MAX_ROWS} dòng mỗi lần")
        return check_rows(db, user.id, [dict(line=i + 1, email=x.email, classCode=x.classCode) for i, x in enumerate(body.rows)])

    @r.post("/classes/members")
    def add_members(body: RowsIn, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        """Lưu các dòng hợp lệ (bỏ qua dòng sai và dòng đã có). Dùng chung cho tệp Excel đã xem trước và nhập tay."""
        if len(body.rows) > MAX_ROWS: raise HTTPException(400, f"Tối đa {MAX_ROWS} dòng mỗi lần")
        res = check_rows(db, user.id, [dict(line=i + 1, email=x.email, classCode=x.classCode) for i, x in enumerate(body.rows)])
        new = [v for v in res["valid"] if not v["exists"]]
        total = db.scalar(select(func.count()).select_from(ClassMember).where(ClassMember.teacher_id == user.id)) or 0
        if total + len(new) > MAX_MEMBERS: raise HTTPException(400, f"Danh sách lớp của bạn vượt giới hạn {MAX_MEMBERS} dòng")
        at = now()
        for v in new: db.add(ClassMember(teacher_id=user.id, class_code=v["classCode"], email=v["email"], created_at=at))
        db.commit()
        return dict(added=len(new), skipped=len(res["valid"]) - len(new), invalid=len(res["invalid"]), classes=class_summary(db, user.id))

    @r.post("/classes/members/remove")
    def remove_members(body: RowsIn, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        n = 0
        for x in body.rows[:MAX_ROWS]:
            n += db.execute(delete(ClassMember).where(ClassMember.teacher_id == user.id, ClassMember.email == norm_email(x.email), ClassMember.class_code == norm_code(x.classCode))).rowcount or 0
        db.commit()
        return dict(removed=n, classes=class_summary(db, user.id))

    @r.post("/classes/members/move")
    def move_member(body: MoveIn, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        email, src, dst = norm_email(body.email), norm_code(body.fromCode), norm_code(body.toCode)
        if not dst: raise HTTPException(400, "Hãy nhập mã lớp mới")
        row = db.scalar(select(ClassMember).where(ClassMember.teacher_id == user.id, ClassMember.email == email, ClassMember.class_code == src))
        if not row: raise HTTPException(404, "Không tìm thấy học viên trong lớp này")
        if src != dst:
            if db.scalar(select(ClassMember.id).where(ClassMember.teacher_id == user.id, ClassMember.email == email, ClassMember.class_code == dst)): db.delete(row)
            else: row.class_code = dst
            db.commit()
        return dict(ok=True, classes=class_summary(db, user.id))

    @r.delete("/classes/{code}")
    def delete_class(code: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        n = db.execute(delete(ClassMember).where(ClassMember.teacher_id == user.id, ClassMember.class_code == norm_code(code))).rowcount or 0
        db.commit()
        return dict(removed=n, classes=class_summary(db, user.id))

    # ----- Quyền xem của một khóa -----
    def s_access(db: Session, c: m.Course) -> dict:
        codes = [norm_code(x) for x in (c.access_classes or [])]
        overrides = {x.email: x.kind for x in db.scalars(select(CourseAccess).where(CourseAccess.course_id == c.id))}
        members = db.scalars(select(ClassMember).where(ClassMember.teacher_id == c.instructor_id, ClassMember.class_code.in_(codes))).all() if c.access_mode == "theo-lop" and codes else []
        people: dict[str, dict] = {}
        for x in members: people.setdefault(x.email, dict(email=x.email, classes=[], added=False, blocked=False))["classes"].append(x.class_code)
        for email, kind in overrides.items():
            p = people.setdefault(email, dict(email=email, classes=[], added=False, blocked=False))
            p["added" if kind == "them" else "blocked"] = True
        names = names_for(db, people.keys())
        for p in people.values():
            p["name"], p["registered"] = names.get(p["email"]), p["email"] in names
            p["canView"] = not p["blocked"] and (c.access_mode == "cong-khai" or p["added"] or bool(p["classes"]))
        return dict(mode=c.access_mode or "", classes=codes, available=class_summary(db, c.instructor_id),
                    people=sorted(people.values(), key=lambda p: (p["blocked"], p["classes"][:1] or ["~"], p["email"])))

    @r.get("/courses/{cid}/access")
    def get_access(cid: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        return s_access(db, own_course(db, cid, user))

    @r.put("/courses/{cid}/access")
    def set_access(cid: str, body: AccessIn, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        c = own_course(db, cid, user)
        if body.mode not in MODES: raise HTTPException(400, "Hãy chọn Công khai hoặc Theo lớp")
        codes = list(dict.fromkeys(norm_code(x) for x in body.classes if norm_code(x)))
        if body.mode == "theo-lop":
            mine = {x["code"] for x in class_summary(db, user.id)}
            unknown = [x for x in codes if x not in mine]
            if unknown: raise HTTPException(400, f"Lớp {', '.join(unknown[:5])} chưa có trong danh sách lớp của bạn")
        c.access_mode, c.access_classes = body.mode, codes if body.mode == "theo-lop" else []
        db.commit()
        return s_access(db, c)

    @r.post("/courses/{cid}/access/people")
    def set_person(cid: str, body: PersonIn, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        c = own_course(db, cid, user)
        email = norm_email(body.email)
        if not EMAIL_RE.match(email): raise HTTPException(400, "Email không hợp lệ")
        if body.kind not in ("them", "chan"): raise HTTPException(400, "Thao tác không hợp lệ")
        row = db.scalar(select(CourseAccess).where(CourseAccess.course_id == c.id, CourseAccess.email == email))
        if row: row.kind, row.created_at = body.kind, now()
        else: db.add(CourseAccess(course_id=c.id, email=email, kind=body.kind, created_at=now()))
        db.commit()
        return s_access(db, c)

    @r.delete("/courses/{cid}/access/people")
    def clear_person(cid: str, email: str, user: m.User = Depends(teacher), db: Session = Depends(get_db)):
        """Bỏ chỉnh riêng (gỡ người được thêm riêng, hoặc bỏ chặn)."""
        c = own_course(db, cid, user)
        db.execute(delete(CourseAccess).where(CourseAccess.course_id == c.id, CourseAccess.email == norm_email(email)))
        db.commit()
        return s_access(db, c)

    return r
