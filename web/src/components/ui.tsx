// Các thành phần giao diện nhỏ dùng lại nhiều nơi: tiêu đề trang, thẻ (Card), trạng thái trống, nhãn trạng thái khóa/buổi, nhân vật chibi.
import type { ReactNode } from 'react';
import type { CourseStatus, LessonState } from '@/types/domain';

/** Keep wide data inside its own keyboard-scrollable viewport. */
export function TableViewport({ children }: { children: ReactNode }) {
  return <div className="table-viewport" role="region" aria-label="Bảng dữ liệu, cuộn ngang để xem thêm" tabIndex={0}>{children}</div>;
}

export function PageHead({ title, lead, actions }: { title: string; lead?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{lead && <p className="lead">{lead}</p>}</div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

export function Card({ title, sub, aside, children, flush, foot }: { title?: ReactNode; sub?: ReactNode; aside?: ReactNode; children: ReactNode; flush?: boolean; foot?: ReactNode }) {
  return (
    <section className="card">
      {title && <div className="card-head"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{aside}</div>}
      {flush ? children : <div className="card-body">{children}</div>}
      {foot && <div className="card-head" style={{ borderTop: '1px solid var(--border)', borderBottom: 0 }}>{foot}</div>}
    </section>
  );
}

export const Empty = ({ icon, title, children, actions }: { icon?: ReactNode; title: string; children?: ReactNode; actions?: ReactNode }) => (
  <div className="empty">{icon}<h2>{title}</h2>{children && <p>{children}</p>}{actions && <div className="actions">{actions}</div>}</div>
);

const cs: Record<CourseStatus, [string, string]> = { 'nhap': ['Bản nháp', ''], 'dang-soan': ['Đang soạn', 'info'], 'cho-duyet': ['Chờ duyệt', 'warn'], 'da-xuat-ban': ['Đã xuất bản', 'ok'] };
export const CourseBadge = ({ s }: { s: CourseStatus }) => <span className={`badge ${cs[s][1]}`}>{cs[s][0]}</span>;

const ls: Record<LessonState, [string, string]> = { 'chua-tao': ['Chưa soạn', ''], 'ban-nhap': ['Bản nháp', 'warn'], 'da-duyet': ['Đã duyệt', 'info'], 'co-video': ['Có video', 'ok'], 'da-dang': ['Đã đăng', 'ok'] };
export const LessonBadge = ({ s }: { s: LessonState }) => <span className={`badge ${ls[s][1]}`}>{ls[s][0]}</span>;

export const AiTag = () => <span className="badge ai">Do AI tạo</span>;

/** Hình tượng giảng viên chibi (minh họa tĩnh; chỗ gắn video nhép miệng sau này). */
export function Chibi({ size = 150, talking = false, theme = 'chibi' }: { size?: number; talking?: boolean; theme?: 'chibi' | 'giang-duong' }) {
  return (
    <svg width={size} height={size * 1.15} viewBox="0 0 120 138" aria-label="Hình tượng giảng viên">
      <ellipse cx="60" cy="132" rx="38" ry="5" fill="#e3e6d8" />
      <path d="M22 132c0-26 17-40 38-40s38 14 38 40z" fill={theme === 'giang-duong' ? '#0891b2' : '#4e5a31'} />
      <path d="M50 94l10 14 10-14z" fill="#fff" />
      <path d="M57 100h6l-1 18h-4z" fill="#8c4f23" />
      <circle cx="60" cy="56" r="34" fill="#f3d9c2" />
      <path d="M26 54c0-24 16-34 34-34s34 10 34 34c-6-10-16-14-24-14-6 6-22 8-32 6-6 2-10 6-12 8z" fill="#2d2a26" />
      <circle cx="47" cy="60" r="9" fill="none" stroke="#2d2a26" strokeWidth="2" />
      <circle cx="73" cy="60" r="9" fill="none" stroke="#2d2a26" strokeWidth="2" />
      <path d="M56 60h8" stroke="#2d2a26" strokeWidth="2" />
      <circle cx="47" cy="61" r="2.6" fill="#2d2a26" />
      <circle cx="73" cy="61" r="2.6" fill="#2d2a26" />
      <circle cx="38" cy="72" r="4" fill="#efb9a3" opacity=".7" />
      <circle cx="82" cy="72" r="4" fill="#efb9a3" opacity=".7" />
      {talking
        ? <ellipse cx="60" cy="77" rx="5" ry="4" fill="#8a3b33"><animate attributeName="ry" values="1.5;4.5;2;4;1.5" dur="0.6s" repeatCount="indefinite" /></ellipse>
        : <path d="M54 76q6 5 12 0" stroke="#8a3b33" strokeWidth="2.2" fill="none" strokeLinecap="round" />}
    </svg>
  );
}
