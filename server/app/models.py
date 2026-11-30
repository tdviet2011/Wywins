"""Bảng dữ liệu. Khớp với src/types/domain.ts bên giao diện."""
from sqlalchemy import JSON, Boolean, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .db import Base


# Người dùng: giảng viên (role=giang-vien) hoặc học viên (role=hoc-vien). Đăng nhập bằng SĐT, email hoặc tên đăng nhập.
class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    name: Mapped[str] = mapped_column(String)
    title: Mapped[str] = mapped_column(String, default="")
    role: Mapped[str] = mapped_column(String)  # giang-vien | hoc-vien
    unit: Mapped[str] = mapped_column(String, default="")  # khoa / bộ môn
    # Đăng nhập
    phone: Mapped[str | None] = mapped_column(String, unique=True, nullable=True)
    username: Mapped[str | None] = mapped_column(String, unique=True, nullable=True)
    password_hash: Mapped[str | None] = mapped_column(String, nullable=True)
    google_sub: Mapped[str | None] = mapped_column(String, unique=True, nullable=True)  # mã tài khoản Google (google_auth.py)
    # Email Google đã xác minh, ghi lại mỗi lần đăng nhập Google. Khác trường email (người dùng tự sửa được ở Hồ sơ):
    # chỉ trường này được dùng để cấp quyền xem bài giảng theo email (access.py).
    google_email: Mapped[str | None] = mapped_column(String, nullable=True, index=True)
    created_at: Mapped[str] = mapped_column(String, default="")
    # Thông tin cá nhân
    birth_date: Mapped[str] = mapped_column(String, default="")  # YYYY-MM-DD
    gender: Mapped[str] = mapped_column(String, default="")
    email: Mapped[str] = mapped_column(String, default="")
    email_notify: Mapped[bool] = mapped_column(Boolean, default=True)  # nhận email nhắc lịch (reminders.py); học viên tự tắt ở Hồ sơ
    address: Mapped[str] = mapped_column(String, default="")
    # Hồ sơ giảng dạy
    school: Mapped[str] = mapped_column(String, default="")  # trường / cơ sở đào tạo
    major: Mapped[str] = mapped_column(String, default="")  # ngành dạy
    specialty: Mapped[str] = mapped_column(String, default="")  # chuyên môn, môn phụ trách
    years: Mapped[int] = mapped_column(Integer, default=0)  # số năm giảng dạy
    bio: Mapped[str] = mapped_column(Text, default="")


# Phiên đăng nhập: mỗi token ứng với một lần đăng nhập, hết hạn sau 30 ngày.
class AuthSession(Base):
    """Phiên đăng nhập: mỗi lần đăng nhập cấp một token."""
    __tablename__ = "auth_sessions"
    token: Mapped[str] = mapped_column(String, primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[str] = mapped_column(String)


# Khóa học của một giảng viên. status: nhap / dang-soan / cho-duyet / da-xuat-ban; step: bước soạn đang làm.
class Course(Base):
    __tablename__ = "courses"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    code: Mapped[str] = mapped_column(String)
    title: Mapped[str] = mapped_column(String)
    audience: Mapped[str] = mapped_column(Text, default="")
    weeks: Mapped[int] = mapped_column(Integer, default=9)
    status: Mapped[str] = mapped_column(String, default="nhap")
    step: Mapped[str] = mapped_column(String, default="tai-lieu")
    instructor_id: Mapped[str] = mapped_column(String, default="gv1")
    outcomes: Mapped[list] = mapped_column(JSON, default=list)
    updated_at: Mapped[str] = mapped_column(String)
    learners: Mapped[int] = mapped_column(Integer, default=0)
    # Ai được xem (access.py): "" = chưa chọn (phải chọn trước khi xuất bản), "cong-khai" = mọi học viên, "theo-lop" = lớp trong access_classes
    access_mode: Mapped[str] = mapped_column(String, default="")
    access_classes: Mapped[list] = mapped_column(JSON, default=list)  # mã lớp (của giảng viên chủ khóa) được xem khi access_mode = theo-lop
    lessons: Mapped[list["Lesson"]] = relationship(back_populates="course", cascade="all, delete-orphan", order_by="Lesson.week")
    documents: Mapped[list["Document"]] = relationship(back_populates="course", cascade="all, delete-orphan")


# Tài liệu gốc (PDF, Word, PowerPoint) giảng viên tải lên làm nguồn soạn bài.
class Document(Base):
    __tablename__ = "documents"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    course_id: Mapped[str] = mapped_column(ForeignKey("courses.id"))
    name: Mapped[str] = mapped_column(String)
    kind: Mapped[str] = mapped_column(String)
    size_kb: Mapped[int] = mapped_column(Integer, default=0)
    pages: Mapped[int] = mapped_column(Integer, default=0)
    uploaded_at: Mapped[str] = mapped_column(String)
    rights_confirmed: Mapped[bool] = mapped_column(Boolean, default=False)
    path: Mapped[str | None] = mapped_column(String, nullable=True)  # tệp thật trong data/uploads
    course: Mapped[Course] = relationship(back_populates="documents")


# Buổi học: slide + lời giảng (segments), quiz, bản thu giọng. state: chua-tao / ban-nhap / da-duyet / co-video / da-dang.
class Lesson(Base):
    __tablename__ = "lessons"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    course_id: Mapped[str] = mapped_column(ForeignKey("courses.id"))
    week: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String)
    outcome_ids: Mapped[list] = mapped_column(JSON, default=list)
    source_refs: Mapped[list] = mapped_column(JSON, default=list)
    state: Mapped[str] = mapped_column(String, default="chua-tao")
    ai_generated: Mapped[bool] = mapped_column(Boolean, default=False)
    duration_sec: Mapped[int] = mapped_column(Integer, default=0)
    clip_id: Mapped[str | None] = mapped_column(String, nullable=True)
    segments: Mapped[list] = mapped_column(JSON, default=list)
    quiz: Mapped[list] = mapped_column(JSON, default=list)
    avatar_id: Mapped[str | None] = mapped_column(String, nullable=True)
    audio_path: Mapped[str | None] = mapped_column(String, nullable=True)  # bản thu giọng giảng
    slide_media: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    video_job: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    live: Mapped[dict | None] = mapped_column(JSON, nullable=True)  # bản đang hiện cho học viên (chụp lúc xuất bản); None = học viên chưa thấy buổi này
    concept_map: Mapped[dict | None] = mapped_column(JSON, nullable=True)  # sơ đồ kiến thức giảng viên đang soạn (xem concepts.py); học viên xem bản trong live
    course: Mapped[Course] = relationship(back_populates="lessons")


class Question(Base):
    """Câu hỏi gắn mốc: ID clip + timestamp + nội dung."""
    __tablename__ = "questions"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    course_id: Mapped[str] = mapped_column(ForeignKey("courses.id"))
    lesson_id: Mapped[str] = mapped_column(ForeignKey("lessons.id"))
    clip_id: Mapped[str] = mapped_column(String, default="")
    timestamp_sec: Mapped[int] = mapped_column(Integer)
    learner_name: Mapped[str] = mapped_column(String)
    learner_id: Mapped[str | None] = mapped_column(String, nullable=True)  # tài khoản học viên đã hỏi (dữ liệu mẫu để trống)
    text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[str] = mapped_column(String)
    status: Mapped[str] = mapped_column(String, default="chua-tra-loi")
    replies: Mapped[list["Reply"]] = relationship(cascade="all, delete-orphan", order_by="Reply.at")


# Câu trả lời của giảng viên cho một câu hỏi.
class Reply(Base):
    __tablename__ = "replies"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    question_id: Mapped[str] = mapped_column(ForeignKey("questions.id"))
    author: Mapped[str] = mapped_column(String)
    text: Mapped[str] = mapped_column(Text)
    at: Mapped[str] = mapped_column(String)
    from_instructor: Mapped[bool] = mapped_column(Boolean, default=True)


# Thông báo (chuông): gửi cho một người (user_id) hoặc cả một vai trò (user_id trống).
class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    for_role: Mapped[str] = mapped_column(String)
    user_id: Mapped[str | None] = mapped_column(String, nullable=True, index=True)  # có giá trị = chỉ gửi cho người này; trống = gửi cả vai trò (dữ liệu mẫu)
    text: Mapped[str] = mapped_column(Text)
    link: Mapped[str] = mapped_column(String)
    at: Mapped[str] = mapped_column(String)
    read: Mapped[bool] = mapped_column(Boolean, default=False)


# --- Bàn học nhóm (Phase 2) ---
# Bàn học: tên, người mở bàn, mật khẩu (tùy chọn), sức chứa.
class StudyTable(Base):
    """Bàn học nhóm online (Phase 2 nhẹ: mới có danh sách bàn và người ngồi)."""
    __tablename__ = "study_tables"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    name: Mapped[str] = mapped_column(String)
    course_id: Mapped[str | None] = mapped_column(String, nullable=True)
    owner_id: Mapped[str] = mapped_column(String)
    created_at: Mapped[str] = mapped_column(String)
    capacity: Mapped[int] = mapped_column(Integer, default=6)
    password_hash: Mapped[str | None] = mapped_column(String, nullable=True)  # bàn có mật khẩu thì khác None
    members: Mapped[list["StudyMember"]] = relationship(cascade="all, delete-orphan", order_by="StudyMember.joined_at")


# Lịch học nhóm đặt trước, có danh sách người được mời.
class StudySchedule(Base):
    """Lịch hẹn học nhóm: người đặt lịch mời các tên đăng nhập, đến giờ người đặt mở bàn."""
    __tablename__ = "study_schedules"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    owner_id: Mapped[str] = mapped_column(String, index=True)
    title: Mapped[str] = mapped_column(String)
    start_at: Mapped[str] = mapped_column(String)  # UTC, dạng 2026-11-09T13:00:00Z
    invitees: Mapped[list] = mapped_column(JSON, default=list)  # danh sách mã người dùng được mời
    created_at: Mapped[str] = mapped_column(String)
    reminded: Mapped[bool] = mapped_column(Boolean, default=False)
    table_id: Mapped[str | None] = mapped_column(String, nullable=True)
    # Bổ sung 2026-11-27 (đặt lịch phòng học): giờ kết thúc, mở cho mọi người, thư ký, danh sách người đã nhận tham gia.
    end_at: Mapped[str | None] = mapped_column(String, nullable=True)  # UTC; lịch cũ chưa có thì coi như dài 60 phút
    open_all: Mapped[bool] = mapped_column(Boolean, default=False)  # True = mọi người dùng đều thấy và tự bấm tham gia được
    secretary_id: Mapped[str | None] = mapped_column(String, nullable=True)  # thư ký; trống = chủ phòng kiêm thư ký
    participants: Mapped[list] = mapped_column(JSON, default=list)  # mã người dùng đã bấm "Tham gia" (không tính chủ phòng)


class StudyScheduleFile(Base):
    """Tệp của một buổi đã đặt lịch: tài liệu gửi trước buổi (kind=truoc) hoặc bản tổng hợp sau buổi do thư ký tải (kind=tong-hop)."""
    __tablename__ = "study_schedule_files"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    schedule_id: Mapped[str] = mapped_column(String, index=True)
    kind: Mapped[str] = mapped_column(String)
    name: Mapped[str] = mapped_column(String)
    path: Mapped[str] = mapped_column(String)
    size: Mapped[int] = mapped_column(Integer, default=0)
    uploader_id: Mapped[str] = mapped_column(String)
    at: Mapped[str] = mapped_column(String)


# Tin nhắn chat trong bàn (có thể kèm ảnh, video, tệp; tự xóa sau 30 ngày).
class StudyMessage(Base):
    """Tin nhắn chat trong một bàn học nhóm (mất cùng bàn khi bàn đóng)."""
    __tablename__ = "study_messages"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    table_id: Mapped[str] = mapped_column(String, index=True)
    user_id: Mapped[str] = mapped_column(String)
    text: Mapped[str] = mapped_column(Text, default="")
    at: Mapped[str] = mapped_column(String)
    att_path: Mapped[str | None] = mapped_column(String, nullable=True)  # tệp đính kèm (ảnh, video, tài liệu)
    att_name: Mapped[str | None] = mapped_column(String, nullable=True)
    att_kind: Mapped[str | None] = mapped_column(String, nullable=True)  # image | video | file
    att_size: Mapped[int | None] = mapped_column(Integer, nullable=True)


# Giảng viên xin vào bàn của học viên; người mở bàn duyệt hoặc từ chối.
class StudyRequest(Base):
    """Giảng viên xin tham gia một bàn học nhóm; người mở bàn (học viên) duyệt hoặc từ chối."""
    __tablename__ = "study_requests"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    table_id: Mapped[str] = mapped_column(String, index=True)
    teacher_id: Mapped[str] = mapped_column(String, index=True)
    status: Mapped[str] = mapped_column(String, default="cho")  # cho | duyet | tu-choi
    created_at: Mapped[str] = mapped_column(String, default="")


# Ai đang ngồi bàn nào; last_seen dùng để biết còn online không.
class StudyMember(Base):
    __tablename__ = "study_members"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    table_id: Mapped[str] = mapped_column(ForeignKey("study_tables.id"))
    user_id: Mapped[str] = mapped_column(String)
    joined_at: Mapped[str] = mapped_column(String)
    last_seen: Mapped[str] = mapped_column(String)
