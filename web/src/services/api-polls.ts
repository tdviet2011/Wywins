/**
 * API THĂM DÒ NHANH (/api/polls): kiểu dữ liệu và hàm gọi server.
 * Thăm dò ẩn tên: server không gửi `voters`, giao diện chỉ có số đếm.
 */
import { req, body } from '@/services/api';

export type PollStatus = 'nhap' | 'mo' | 'dong';
/** Loại lựa chọn do server phân theo từ khóa: đã hiểu / cần thêm ví dụ / chưa rõ / khác. */
export type OptionKind = 'hieu' | 'vi-du' | 'chua-ro' | 'khac';

export interface Poll {
  id: string;
  courseId: string;
  lessonId: string;
  question: string;
  options: string[];
  anonymous: boolean;
  status: PollStatus;
  createdAt: string;
  openedAt: string | null;
  closedAt: string | null;
  lessonWeek: number | null;
  lessonTitle: string;
  courseCode: string;
  courseTitle: string;
  /** Số phiếu theo từng lựa chọn (giảng viên luôn có; học viên chỉ có sau khi bỏ phiếu). */
  counts?: number[];
  total?: number;
  /** Chỉ giảng viên: loại lựa chọn và gợi ý hành động (bản nháp do AI tạo). */
  kinds?: OptionKind[];
  suggestions?: string[];
  /** Chỉ giảng viên và chỉ khi KHÔNG ẩn tên. */
  voters?: { name: string; choice: number }[];
  /** Chỉ học viên: lựa chọn của mình (null = chưa bỏ phiếu). */
  myChoice?: number | null;
}

export interface PollDraft { question: string; options: string[]; anonymous: boolean }

/** Mẫu mặc định (khớp server/app/polls.py). */
export const POLL_TEMPLATE: PollDraft = { question: 'Bạn đã hiểu bài ở mức nào?', options: ['Đã hiểu', 'Cần thêm ví dụ', 'Chưa rõ'], anonymous: true };
export const POLL_LIMITS = { minOptions: 2, maxOptions: 6, question: 200, option: 80 };

export const pollApi = {
  list: (f: { lessonId?: string; courseId?: string } = {}) => {
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
    return req<Poll[]>(`/polls${q ? `?${q}` : ''}`);
  },
  get: (id: string) => req<Poll>(`/polls/${id}`),
  create: (b: { courseId: string; lessonId: string } & PollDraft) => req<Poll>('/polls', body('POST', b)),
  update: (id: string, b: Partial<PollDraft>) => req<Poll>(`/polls/${id}`, body('PATCH', b)),
  open: (id: string) => req<Poll>(`/polls/${id}/open`, body('POST')),
  close: (id: string) => req<Poll>(`/polls/${id}/close`, body('POST')),
  remove: (id: string) => req(`/polls/${id}`, body('DELETE')),
  vote: (id: string, choice: number) => req<Poll>(`/polls/${id}/vote`, body('POST', { choice })),
};
