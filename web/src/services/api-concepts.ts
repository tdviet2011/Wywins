/**
 * API SƠ ĐỒ KIẾN THỨC (tính năng 5): đọc, lưu, nhờ "AI" soạn nháp sơ đồ khái niệm của một buổi học.
 * Server: server/app/concepts.py. Học viên chỉ nhận sơ đồ của bản đã đăng.
 */
import { req, body } from './api';

/** Một khái niệm trên sơ đồ. segIdx: slide liên quan (để tua video); quizIdx: vị trí câu quiz của buổi dùng để luyện tập. */
export interface ConceptNode {
  id: string;
  label: string;
  explain: string;
  examples: string[];
  segIdx: number | null;
  quizIdx: number[];
}
/** Liên kết có hướng giữa hai khái niệm, kèm nhãn ngắn (ví dụ "giao nhau"). */
export interface ConceptEdge { from: string; to: string; label: string }
export interface ConceptMap { nodes: ConceptNode[]; edges: ConceptEdge[]; aiGenerated?: boolean; updatedAt?: string }
/** map: bản đang soạn (giảng viên) hoặc bản đã đăng (học viên); liveMap: bản học viên đang xem (chỉ giảng viên nhận). */
export interface ConceptMapRes { map: ConceptMap | null; liveMap?: ConceptMap | null; state?: string }

export const conceptsApi = {
  get: (lessonId: string) => req<ConceptMapRes>(`/lessons/${lessonId}/concept-map`),
  save: (lessonId: string, map: ConceptMap | null) => req<ConceptMapRes>(`/lessons/${lessonId}/concept-map`, body('PUT', { map })),
  /** Gợi ý sơ đồ từ slide và quiz đã lưu (chưa lưu lại; giảng viên sửa rồi bấm Lưu). */
  draft: (lessonId: string) => req<{ map: ConceptMap }>(`/lessons/${lessonId}/concept-map/draft`, body('POST')),
};
