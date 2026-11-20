/** Gọi API tổng kết buổi học nhóm (/api/study-summaries). Kiểu dữ liệu khớp server/app/summaries.py. */
import { req, body } from '@/services/api';

export interface SummaryTask { id: string; text: string; assigneeId: string | null; assigneeName: string | null; due: string | null; done: boolean }
export interface StudySummaryDoc {
  id: string; tableId: string; tableName: string; courseId: string | null; courseCode: string | null;
  ownerId: string; ownerName: string; participants: { userId: string; name: string }[];
  discussion: string[]; conclusions: string[]; tasks: SummaryTask[];
  status: 'nhap' | 'da-chia-se'; aiDraft: boolean; reviewed: boolean; sourceFrom: string; sourceCount: number;
  createdAt: string; updatedAt: string; sharedAt: string | null; mine: boolean; tableOpen: boolean;
}
export interface SummaryEdit { discussion: string[]; conclusions: string[]; tasks: SummaryTask[]; reviewed: boolean }

const P = '/study-summaries';
export const summariesApi = {
  /** Chủ bàn: AI soạn nháp từ tin nhắn trong `minutes` phút gần nhất (ai=false: bản trống). */
  draft: (tableId: string, minutes = 180, ai = true) => req<StudySummaryDoc>(`${P}/draft`, body('POST', { tableId, minutes, ai })),
  mine: () => req<StudySummaryDoc[]>(`${P}/mine`),
  byTable: (tableId: string) => req<StudySummaryDoc[]>(`${P}/table/${tableId}`),
  get: (id: string) => req<StudySummaryDoc>(`${P}/${id}`),
  save: (id: string, b: SummaryEdit) => req<StudySummaryDoc>(`${P}/${id}`, body('PUT', b)),
  share: (id: string) => req<StudySummaryDoc>(`${P}/${id}/share`, body('POST')),
  setDone: (id: string, taskId: string, done: boolean) => req<StudySummaryDoc>(`${P}/${id}/tasks/${taskId}/done`, body('POST', { done })),
  remove: (id: string) => req<{ ok: boolean }>(`${P}/${id}`, body('DELETE')),
};
