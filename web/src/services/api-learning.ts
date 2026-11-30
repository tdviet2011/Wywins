/**
 * API CÔNG CỤ HỌC TẬP (/api/learn): FAQ có kiểm duyệt, ghi chú theo mốc, flashcards. Máy chủ: server/app/learning_tools.py
 * Ghi chú và flashcards là cá nhân: chỉ chủ sở hữu thấy.
 */
import { req, body } from '@/services/api';

export interface LessonNote { id: string; lessonId: string; kind: 'note' | 'card'; atSec: number; text: string; back: string; level: number; createdAt: string; slideId?: string; offset?: number; slideTitle?: string; sourceChanged?: boolean; sourceMissing?: boolean }
export interface Faq { id: string; lessonId: string; atSec: number; question: string; answer: string; createdAt: string; published?: boolean; fromQuestion?: boolean; sourceQuestionId?: string | null }
export interface FaqDraft { lessonId: string; question: string; answer: string; atSec: number; sourceQuestionId?: string; confirm: boolean }

export const learnApi = {
  notes: (lessonId: string, kind?: 'note' | 'card') => req<LessonNote[]>(`/learn/notes?lessonId=${encodeURIComponent(lessonId)}${kind ? `&kind=${kind}` : ''}`),
  courseCards: (courseId: string) => req<LessonNote[]>(`/learn/notes?kind=card&courseId=${encodeURIComponent(courseId)}`),
  addNote: (b: { lessonId: string; kind: 'note' | 'card'; atSec: number; text: string; back?: string; slideId?: string; offset?: number }) => req<LessonNote>('/learn/notes', body('POST', b)),
  suggestCard: (b: { lessonId: string; slideId?: string; cueIndex?: number; noteId?: string }) => req<{ front: string; back: string }>('/learn/card-suggestion', body('POST', b)),
  editNote: (id: string, b: { text?: string; back?: string; atSec?: number }) => req<LessonNote>(`/learn/notes/${id}`, body('PATCH', b)),
  review: (id: string, known: boolean) => req<LessonNote>(`/learn/notes/${id}/review`, body('POST', { known })),
  delNote: (id: string) => req(`/learn/notes/${id}`, body('DELETE')),
  faqs: (lessonId: string) => req<Faq[]>(`/learn/faqs?lessonId=${encodeURIComponent(lessonId)}`),
  addFaq: (b: FaqDraft) => req<Faq>('/learn/faqs', body('POST', b)),
  editFaq: (id: string, b: { question?: string; answer?: string; atSec?: number; published?: boolean }) => req<Faq>(`/learn/faqs/${id}`, body('PATCH', b)),
  delFaq: (id: string) => req(`/learn/faqs/${id}`, body('DELETE')),
};
