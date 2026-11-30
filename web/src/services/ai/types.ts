import type { LearningOutcome, Lesson, QuizItem, Segment, SourceDocument } from '@/types/domain';

/**
 * Các điểm gắn AI của Phase 1. Mỗi interface có một bản giả (mock.ts) để luồng chạy được;
 * khi có mô hình thật, cài đặt interface và đăng ký ở index.ts, các trang không phải sửa.
 */
export interface DocumentProcessor {
  analyze(input: { documents: SourceDocument[]; weeks: number; audience: string }): Promise<{
    outcomes: LearningOutcome[];
    outline: { week: number; title: string; outcomeIds: string[]; sourceRefs: string[] }[];
  }>;
}
export interface LessonGenerator {
  generate(input: { lesson: Lesson; outcomes: LearningOutcome[] }): Promise<{ segments: Segment[]; quiz: QuizItem[] }>;
}
export type RewriteMode = 'gon' | 'de-hieu' | 'chi-tiet';
/** Công cụ viết lại và chia nội dung từng slide (nút "AI viết lại", "Chia lại slide"). */
export interface TextTools {
  rewriteBullets(bullets: string[], mode: RewriteMode, title?: string): Promise<string[]>;
  rewriteTranscript(text: string, mode: RewriteMode, title?: string): Promise<string>;
  /** Chia slide quá dài (nhiều ý hoặc lời giảng dài) thành nhiều slide gọn hơn. */
  splitSegment(seg: Segment): Promise<Segment[]>;
}
export interface AiProviders {
  text: TextTools;
  documents: DocumentProcessor;
  lessons: LessonGenerator;
}
