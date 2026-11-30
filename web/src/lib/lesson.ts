import type { Course, Lesson, QualityWarning, QuizItem, Segment } from '@/types/domain';

/** Ước lượng thời gian đọc một đoạn lời giảng (khoảng 14 ký tự/giây, tối thiểu 15 giây). */
export const estimateSec = (text: string) => Math.max(15, Math.round(text.trim().length / 14));

/** Sắp lại mốc thời gian các slide liên tiếp theo độ dài lời giảng; trả về cả tổng thời lượng. */
// Xếp mốc thời gian cho các slide: mỗi slide dài theo độ dài lời giảng, slide sau nối tiếp slide trước.
export function layout(segments: Segment[]): { segments: Segment[]; durationSec: number } {
  let t = 0;
  const out = segments.map((s) => { const d = s.estimatedDuration ?? estimateSec(s.transcript); const seg = { ...s, start: t, end: t + d }; t += d; return seg; });
  return { segments: out, durationSec: Math.round(t) };
}

export const BLOOM: QuizItem['bloom'][] = ['Nhớ', 'Hiểu', 'Vận dụng', 'Phân tích', 'Đánh giá'];
const HIGH = new Set<QuizItem['bloom']>(['Vận dụng', 'Phân tích', 'Đánh giá']);

/** Kiểm tra chất lượng bằng luật đơn giản trên dữ liệu thật (không dùng AI). Chỉ là cảnh báo gợi ý. */
/**
 * KIỂM TRA CHẤT LƯỢNG (luật cố định, không dùng AI): kết quả học tập nào chưa có quiz, quiz mức cao (vận dụng trở lên),
 * buổi thiếu nguồn, buổi quá dài hoặc quá ngắn so với trung bình.
 */
export function checkQuality(course: Course): { warnings: QualityWarning[]; stats: { coverage: [number, number]; highPct: number; sourced: [number, number]; spread: number } } {
  const w: QualityWarning[] = [];
  const withContent = course.lessons.filter((l) => l.segments.length > 0);
  const outcomes = course.outcomes;
  let n = 0;
  const id = () => `w${++n}`;

  for (const l of course.lessons) if (l.segments.length === 0) w.push({ id: id(), lessonId: l.id, level: 'cao', kind: 'can-bang', message: `Buổi ${l.week} chưa có bài giảng.` });

  let covered = 0;
  for (const o of outcomes) {
    const inLessons = withContent.filter((l) => l.outcomeIds.includes(o.id));
    const quizzes = withContent.flatMap((l) => l.quiz).filter((q) => q.outcomeId === o.id);
    if (inLessons.length === 0) w.push({ id: id(), level: 'cao', kind: 'do-phu', message: `${o.id} chưa được buổi nào đề cập.` });
    else if (quizzes.length === 0) w.push({ id: id(), level: 'vua', kind: 'do-phu', message: `${o.id} có trong ${inLessons.length} buổi nhưng chưa có câu quiz nào đo.` });
    else covered++;
  }

  const quizzes = withContent.flatMap((l) => l.quiz);
  const highPct = quizzes.length ? Math.round((quizzes.filter((q) => HIGH.has(q.bloom)).length / quizzes.length) * 100) : 0;
  for (const l of withContent) {
    if (l.quiz.length === 0) w.push({ id: id(), lessonId: l.id, level: 'vua', kind: 'muc-nhan-thuc', message: `Buổi ${l.week} chưa có câu quiz nào.` });
    else if (!l.quiz.some((q) => HIGH.has(q.bloom))) w.push({ id: id(), lessonId: l.id, level: 'thap', kind: 'muc-nhan-thuc', message: `Buổi ${l.week}: quiz chỉ ở mức Nhớ/Hiểu, chưa có câu Vận dụng trở lên.` });
  }

  const durs = withContent.map((l) => l.segments.at(-1)?.end ?? 0);
  const mean = durs.length ? durs.reduce((a, b) => a + b, 0) / durs.length : 0;
  const spread = mean ? Math.round((Math.max(...durs) / mean) * 10) / 10 : 0;
  if (withContent.length > 1) for (const l of withContent) {
    const d = l.segments.at(-1)?.end ?? 0;
    if (d > mean * 1.5) w.push({ id: id(), lessonId: l.id, level: 'vua', kind: 'can-bang', message: `Buổi ${l.week} dài ${Math.round(d / 60)} phút, gấp ${(d / mean).toFixed(1)} lần trung bình.` });
    if (d < mean * 0.5) w.push({ id: id(), lessonId: l.id, level: 'thap', kind: 'can-bang', message: `Buổi ${l.week} chỉ dài ${Math.round(d / 60)} phút, ngắn hơn nhiều so với trung bình.` });
  }

  const sourced = withContent.filter((l) => l.sourceRefs.length > 0).length;
  for (const l of withContent) if (l.sourceRefs.length === 0) w.push({ id: id(), lessonId: l.id, level: 'vua', kind: 'nguon-dan', message: `Buổi ${l.week} chưa ghi nguồn trong tài liệu gốc.` });

  const rank = { cao: 0, vua: 1, thap: 2 } as const;
  w.sort((a, b) => rank[a.level] - rank[b.level]);
  return { warnings: w, stats: { coverage: [covered, outcomes.length], highPct, sourced: [sourced, withContent.length], spread } };
}

export const lessonReady = (l: Lesson) => l.segments.length > 0;
