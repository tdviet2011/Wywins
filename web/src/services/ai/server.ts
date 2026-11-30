// AI thật qua server (/api/ai, Gemini). Server chưa có khóa hoặc lỗi thì tự dùng bản quy tắc (mock.ts), giảng viên vẫn bấm được.
import { req } from '@/services/api';
import type { LearningOutcome, QuizItem, Segment } from '@/types/domain';
import { mockProviders } from './mock';
import type { TextTools } from './types';

const fallback = mockProviders.text;
let lastSource: 'ai' | 'quy-tac' = 'quy-tac';
let lastError = '';
/** Lý do phải dùng bản quy tắc kể từ lần resetAiError() gần nhất (rỗng nếu mọi lần gọi AI đều chạy được). */
export const lastAiError = () => lastError;
export const resetAiError = () => { lastError = ''; };
/** Lần bấm gần nhất do AI thật hay bản quy tắc xử lý (để hiện cho giảng viên biết). */
export const lastAiSource = () => lastSource;
const post = <T,>(path: string, body: unknown) => req<T>(path, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
const isLong = (s: Segment) => s.bullets.filter(Boolean).length > 4 || s.transcript.split(/(?<=[.!?…])\s+/).filter(Boolean).length > 6;

async function tryAi<T>(real: () => Promise<T>, rule: () => Promise<T>): Promise<T> {
  try { const r = await real(); lastSource = 'ai'; return r; } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    if (/quá nhanh/.test(msg)) throw e; // vượt giới hạn gọi: báo cho giảng viên, không lặng lẽ đổi sang quy tắc
    lastSource = 'quy-tac'; lastError = msg; return rule();
  }
}

export const serverText: TextTools = {
  rewriteBullets: (bullets, mode, title = '') => tryAi(async () => (await post<{ bullets: string[] }>('/ai/rewrite', { kind: 'bullets', mode, bullets, title })).bullets, () => fallback.rewriteBullets(bullets, mode)),
  rewriteTranscript: (text, mode, title = '') => tryAi(async () => (await post<{ text: string }>('/ai/rewrite', { kind: 'transcript', mode, text, title })).text, () => fallback.rewriteTranscript(text, mode)),
  async splitSegment(seg) {
    if (!isLong(seg)) return [seg];
    return tryAi(async () => (await post<{ slides: Pick<Segment, 'slideTitle' | 'bullets' | 'transcript'>[] }>('/ai/split', seg)).slides.map((x, i) => ({ ...seg, ...x, image: i === 0 ? seg.image : undefined, layout: i === 0 ? seg.layout : undefined })), () => fallback.splitSegment(seg));
  },
};

export async function aiStatus() {
  const status = await req<{ real: boolean; model: string | null }>('/ai/status');
  if (typeof status?.real !== 'boolean') throw new Error('Máy chủ trả trạng thái AI không hợp lệ');
  return status;
}

/** Dung lượng tối đa của tệp tải lên để AI tạo quiz (khớp QUIZ_MAX_MB ở server/app/ai_text.py). */
export const QUIZ_FILE_MAX_MB = 10;
export const QUIZ_FILE_ACCEPT = '.pdf,.docx,.pptx,.txt';
export interface AiQuizInput { title: string; segments: Segment[]; outcomeIds: string[]; outcomes: LearningOutcome[] }
/** AI tạo quiz nháp từ bài giảng hiện tại và/hoặc tệp tài liệu (không có bản quy tắc dự phòng: lỗi thì báo cho giảng viên). */
export function aiQuiz(input: AiQuizInput, count: number, file?: File | null) {
  const f = new FormData();
  f.append('lesson', JSON.stringify({
    title: input.title, outcomeIds: input.outcomeIds, outcomes: input.outcomes,
    segments: input.segments.map((s) => ({ slideTitle: s.slideTitle, bullets: s.bullets, transcript: s.transcript })),
  }));
  f.append('count', String(count));
  if (file) f.append('file', file);
  return req<{ quiz: Omit<QuizItem, 'id'>[] }>('/ai/quiz', { method: 'POST', body: f });
}
