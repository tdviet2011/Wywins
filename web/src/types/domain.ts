/** Mô hình dữ liệu lõi của Phase 1. Khi có backend, các kiểu này là hợp đồng API. */

export type Role = 'giang-vien' | 'hoc-vien';

export interface User {
  id: string;
  name: string;
  title: string; // TS., ThS., ...
  role: Role;
  unit: string;      // khoa / bộ môn (giảng viên) hoặc lớp (học viên)
  phone: string;
  birthDate: string; // YYYY-MM-DD
  gender: string;
  email: string;
  emailNotify: boolean; // nhận email nhắc lịch (giảng viên đặt lịch ở /lich-gui-mail)
  username: string;
  address: string;
  school: string;    // trường / cơ sở đào tạo
  major: string;     // ngành dạy
  specialty: string; // chuyên môn, môn phụ trách
  years: number;     // số năm giảng dạy
  bio: string;
  createdAt: string;
}

/** Các bước trong luồng v4 (A. Giảng viên tạo buổi học). */
export type PipelineStep =
  | 'tai-lieu'      // 4. Tải tài liệu
  | 'ai-xu-ly'      // 5. AI xử lý tài liệu
  | 'duyet-1'       // 6. Duyệt lần 1
  | 'soan-thao'     // 7-8. AI sinh học liệu + soạn thảo từng buổi
  | 'kiem-tra'      // 9. Kiểm tra chất lượng
  | 'duyet-2'       // 10. Duyệt lần 2
  | 'thu-am'        // 11-13. Thu âm, hình tượng, video
  | 'xuat-ban';     // 14-15. Xuất bản, buổi học đã đăng

export type CourseStatus = 'nhap' | 'dang-soan' | 'cho-duyet' | 'da-xuat-ban';

export interface LearningOutcome {
  id: string;   // KQ1, KQ2...
  text: string;
}

export interface SourceDocument {
  id: string;
  courseId: string;
  courseCode?: string;
  courseTitle?: string;
  hasFile: boolean;
  name: string;
  kind: 'pdf' | 'docx' | 'pptx';
  sizeKb: number;
  pages: number;
  uploadedAt: string;
  rightsConfirmed: boolean;
}

export interface QuizItem {
  id: string;
  question: string;
  options: string[];
  answer: number;
  outcomeId: string;
  bloom: 'Nhớ' | 'Hiểu' | 'Vận dụng' | 'Phân tích' | 'Đánh giá';
}

export interface Segment {
  id?: string;
  audio?: { id: string; durationSec: number; kind: 'recorded' | 'tts'; stale: boolean; levels?: string; cues?: SubtitleCue[] };
  estimatedDuration?: number;
  source?: string;
  imageSource?: string;
  imageRights?: string;
  imageShare?: number;
  avatar?: SlideAvatar;
  /** Một đoạn bài giảng ứng với 1 slide, dùng cho video và mốc thời gian. */
  start: number; // giây
  end: number;
  slideTitle: string;
  bullets: string[];
  transcript: string;
  /** Bố cục slide (mặc định 'chu'); ảnh minh họa là link https hoặc ảnh nhỏ nhúng sẵn (data URL). */
  layout?: SlideLayout;
  image?: string;
}
export type SlideLayout = 'chu' | 'anh-phai' | 'anh-trai' | 'anh-tren' | 'anh-lon' | 'ly-thuyet' | 'so-sanh' | 'quy-trinh' | 'vi-du' | 'tong-ket';
export interface SubtitleCue { start: number; end: number; text: string }
export interface SlideAvatar { enabled: boolean; theme: 'chibi' | 'giang-duong'; corner: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'; size: 'nho' | 'vua' | 'lon' }

export type LessonState = 'chua-tao' | 'ban-nhap' | 'da-duyet' | 'co-video' | 'da-dang';

export interface Lesson {
  id: string;
  week: number;
  title: string;
  outcomeIds: string[];
  sourceRefs: string[];   // trích dẫn tài liệu gốc, ví dụ "Giáo trình tr.12-18"
  state: LessonState;
  aiGenerated: boolean;   // nhãn "do AI tạo"
  durationSec: number;
  clipId?: string;
  avatarId?: string | null;
  hasAudio?: boolean;
  isLive?: boolean;      // học viên đang xem bản đã đăng của buổi này (có thể khác bản đang sửa)
  revision?: string | null;
  mediaPending?: boolean;
  publishedVideo?: boolean;
  segments: Segment[];
  quiz: QuizItem[];
}

export interface Course {
  id: string;
  code: string;
  title: string;
  audience: string;
  weeks: number;
  status: CourseStatus;
  step: PipelineStep;
  instructorId: string;
  outcomes: LearningOutcome[];
  documents: SourceDocument[];
  lessons: Lesson[];
  updatedAt: string;
  learners: number;
  /** Ai được xem (chỉ giảng viên chủ khóa nhận): '' = chưa chọn, phải chọn trước khi xuất bản. */
  accessMode?: AccessMode | '';
  accessClasses?: string[];
}

/** Phân quyền xem bài giảng (server/app/access.py). */
export type AccessMode = 'cong-khai' | 'theo-lop';
export interface ClassRow { email: string; classCode: string }
export interface ClassSummary { code: string; count: number }
export interface ClassMember extends ClassRow { name: string | null; registered: boolean; addedAt: string }
export interface ClassCheck {
  valid: (ClassRow & { line: number; name: string | null; registered: boolean; exists: boolean })[];
  invalid: (ClassRow & { line: number; reason: string })[];
  duplicates: number;
}
export interface AccessPerson { email: string; name: string | null; registered: boolean; classes: string[]; added: boolean; blocked: boolean; canView: boolean }
export interface CourseAccessInfo { mode: AccessMode | ''; classes: string[]; available: ClassSummary[]; people: AccessPerson[] }

export type QuestionStatus = 'chua-tra-loi' | 'da-tra-loi';

/** Câu hỏi gắn mốc: lưu ID clip + timestamp + nội dung (Tính năng 2). */
export interface TimedQuestion {
  id: string;
  courseId: string;
  lessonId: string;
  clipId: string;
  timestampSec: number;
  learnerName: string;
  text: string;
  createdAt: string;
  status: QuestionStatus;
  replies: { author: string; text: string; at: string; fromInstructor: boolean }[];
}

export interface QualityWarning {
  id: string;
  lessonId?: string;
  level: 'cao' | 'vua' | 'thap';
  kind: 'do-phu' | 'muc-nhan-thuc' | 'can-bang' | 'nguon-dan';
  message: string;
}

export interface Notification {
  id: string;
  forRole: Role;
  text: string;
  link: string;
  at: string;
  read: boolean;
}

