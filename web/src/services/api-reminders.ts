/** Gọi API lịch nhắc + gửi email (/api/reminders). Kiểu dữ liệu khớp server/app/reminders.py. */
import { req, body } from '@/services/api';

export type ReminderKind = 'buoi-hoc' | 'han-nop' | 'nhac-hoc';
export type ReminderStatus = 'cho' | 'dang-gui' | 'da-gui' | 'bo-qua';
export const REMINDER_KINDS: Record<ReminderKind, string> = { 'buoi-hoc': 'Lịch học', 'han-nop': 'Hạn nộp', 'nhac-hoc': 'Nhắc học' };

export interface Reminder {
  id: string; kind: ReminderKind; title: string; note: string; link: string;
  courseId: string | null; courseLabel: string;
  eventAt: string; sendAt: string; // UTC dạng 2026-11-25T13:00:00Z
  status: ReminderStatus; sentCount: number; failCount: number; noEmailCount: number;
  lastError: string; createdAt: string; sentAt: string | null;
  audience: Audience; learnerIds: string[]; extraEmails: string[];
}
/** tat-ca = mọi học viên; chon = chỉ học viên được tích chọn. Cả hai đều cộng thêm email nhập tay. */
export type Audience = 'tat-ca' | 'chon';
export interface ReminderInput { kind: ReminderKind; title: string; note: string; courseId: string | null; link: string; eventAt: string; sendAt: string; audience: Audience; learnerIds: string[]; extraEmails: string[] }
export interface LearnerOption { id: string; name: string; unit: string; hasEmail: boolean; emailOn: boolean }
export interface MailStatus {
  configured: boolean; mode: '' | 'gmail-script' | 'brevo-api' | 'smtp'; fromName: string; fromEmail: string;
  dailyLimit: number; sentToday: number; cron: boolean; learners: number; learnersWithEmail: number;
}

const P = '/reminders';
export const reminderApi = {
  status: () => req<MailStatus>(`${P}/status`),
  learners: () => req<LearnerOption[]>(`${P}/learners`),
  list: () => req<Reminder[]>(P),
  create: (b: ReminderInput) => req<Reminder>(P, body('POST', b)),
  update: (id: string, b: ReminderInput) => req<Reminder>(`${P}/${id}`, body('PATCH', b)),
  sendNow: (id: string) => req<Reminder>(`${P}/${id}/send-now`, body('POST')),
  remove: (id: string) => req<{ ok: boolean }>(`${P}/${id}`, body('DELETE')),
  test: () => req<{ ok: boolean; to: string }>(`${P}/test`, body('POST', {})),
};
