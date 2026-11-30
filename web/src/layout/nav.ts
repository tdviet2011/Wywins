/**
 * Cấu hình menu bên trái (dạng mảng). Muốn thêm một mục: thêm MỘT dòng vào mảng `items` của nhóm phù hợp.
 * - Mục đơn (NavItem): nhãn, đường dẫn, biểu tượng; `badge` hiện số (câu hỏi chờ / thông báo chưa đọc).
 * - Nhóm (NavGroup): bấm tên nhóm để xổ/thu; nhóm chứa trang đang mở tự mở ra.
 * - `widget: 'study'` gắn khối Bàn học nhóm (components/StudyTables) vào cuối nhóm.
 */
import type { LucideIcon } from 'lucide-react';
import { Home, BookOpen, FileText, Video, MessagesSquare, Bell, UserRound, GraduationCap, Presentation, Users, Megaphone, CircleUserRound, PlayCircle, BarChart3, ClipboardList, CalendarClock, School } from 'lucide-react';
import type { Course } from '@/types/domain';

/** Dữ liệu cần để tính đường dẫn động (ví dụ "Học tiếp" của học viên). */
export interface NavCtx { courses: Course[] }
export type BadgeKey = 'pending' | 'unread';

export interface NavItem {
  label: string;
  /** Đường dẫn cố định, hoặc hàm trả về đường dẫn (trả null thì ẩn mục). */
  to: string | ((c: NavCtx) => string | null);
  icon: LucideIcon;
  /** Chỉ sáng khi khớp đúng đường dẫn (dùng cho "/"). */
  end?: boolean;
  badge?: BadgeKey;
  /** Các tiền tố đường dẫn khác cũng tính là "đang ở mục này". */
  match?: string[];
}
export interface NavGroup { group: string; id: string; icon: LucideIcon; items: NavItem[]; widget?: 'study'; match?: string[] }
export type NavEntry = NavItem | NavGroup;
export const isGroup = (e: NavEntry): e is NavGroup => 'group' in e;

/** Buổi học đầu tiên đã đăng của khóa đã xuất bản (giống nút "Học tiếp" ở Trang chủ học viên). */
const nextLesson = ({ courses }: NavCtx) => {
  for (const c of courses) {
    if (c.status !== 'da-xuat-ban') continue;
    const l = c.lessons.find((x) => x.state === 'da-dang');
    if (l) return `/hoc/${c.id}/${l.id}`;
  }
  return null;
};

export const TEACHER_NAV: NavEntry[] = [
  { label: 'Trang chủ', to: '/', icon: Home, end: true },
  { group: 'Giảng dạy', id: 'gv-giang-day', icon: Presentation, items: [
    { label: 'Khóa học', to: '/khoa-hoc', icon: BookOpen, match: ['/hoc/'] },
    { label: 'Tài liệu', to: '/tai-lieu', icon: FileText },
    { label: 'Video và bản thu', to: '/video', icon: Video },
    { label: 'Lớp của tôi', to: '/lop-hoc', icon: School },  // gán học viên vào lớp để cấp quyền xem khóa học (pages/MyClasses.tsx)
  ] },
  { group: 'Tương tác', id: 'gv-tuong-tac', icon: Megaphone, items: [
    { label: 'Câu hỏi', to: '/hop-cau-hoi', icon: MessagesSquare, badge: 'pending' },
    { label: 'Thông báo', to: '/thong-bao', icon: Bell, badge: 'unread' },
    { label: 'Thăm dò nhanh', to: '/tham-do', icon: BarChart3 },
    { label: 'Lịch & gửi mail', to: '/lich-gui-mail', icon: CalendarClock },  // đặt lịch, hệ thống gửi email cho học viên (pages/Reminders.tsx)
  ] },
  { group: 'Học nhóm', id: 'gv-hoc-nhom', icon: Users, items: [
    { label: 'Tổng kết học nhóm', to: '/hoc-chung/tong-ket', icon: ClipboardList },
  ], widget: 'study', match: ['/hoc-chung'] },
  { group: 'Tài khoản', id: 'gv-tai-khoan', icon: CircleUserRound, items: [
    { label: 'Hồ sơ của tôi', to: '/ho-so', icon: UserRound },
  ] },
];

export const LEARNER_NAV: NavEntry[] = [
  { label: 'Trang chủ', to: '/', icon: Home, end: true },
  { group: 'Học tập', id: 'hv-hoc-tap', icon: GraduationCap, items: [
    // "Khóa học của tôi" chính là Trang chủ học viên nên không lặp lại ở đây.
    { label: 'Học tiếp', to: nextLesson, icon: PlayCircle, match: ['/hoc/'] },
    // { label: 'Tiến độ học tập', to: '/tien-do', icon: BarChart3 },  // chừa chỗ cho trang sau
  ] },
  { group: 'Tương tác', id: 'hv-tuong-tac', icon: Megaphone, items: [
    { label: 'Thông báo', to: '/thong-bao', icon: Bell, badge: 'unread' },
    { label: 'Câu hỏi của tôi', to: '/hop-cau-hoi', icon: MessagesSquare },
  ] },
  { group: 'Học nhóm', id: 'hv-hoc-nhom', icon: Users, items: [
    { label: 'Tổng kết học nhóm', to: '/hoc-chung/tong-ket', icon: ClipboardList },
  ], widget: 'study', match: ['/hoc-chung'] },
  { group: 'Tài khoản', id: 'hv-tai-khoan', icon: CircleUserRound, items: [
    { label: 'Hồ sơ của tôi', to: '/ho-so', icon: UserRound },
  ] },
];
