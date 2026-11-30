// Bản AI giả để chạy thử luồng: tạo lộ trình và khung bài trống từ thông tin khóa học, không gọi mô hình nào.
import type { AiProviders, RewriteMode } from './types';
import type { Segment } from '@/types/domain';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Bản giả: tạo khung nháp để giảng viên điền, chưa phải nội dung do AI thật sinh ra. */
const sentences = (t: string) => t.replace(/\s+/g, ' ').trim().split(/(?<=[.!?…])\s+/).filter(Boolean);
const clip = (x: string, n: number) => (x.length <= n ? x : x.slice(0, n).replace(/\s+\S*$/, '') + '…');
/** Bản giả theo quy tắc (không gọi mô hình): gọn hơn = cắt ngắn, dễ hiểu = tách câu, chi tiết = thêm câu dẫn. */
function rewriteText(t: string, mode: RewriteMode): string {
  const ss = sentences(t);
  if (!ss.length) return t;
  if (mode === 'gon') return ss.slice(0, Math.max(1, Math.ceil(ss.length * 0.6))).map((x) => clip(x, 120)).join(' ');
  if (mode === 'de-hieu') return ss.map((x) => x.replace(/,\s+/g, '. ')).join(' ');
  return ['Chúng ta cùng tìm hiểu kỹ ý này.', ...ss, 'Hãy ghi nhớ ý này trước khi sang phần tiếp theo.'].join(' ');
}

export const mockProviders: AiProviders = {
  text: {
    async rewriteBullets(bullets, mode) {
      await wait(250);
      return bullets.map((b) => (mode === 'gon' ? clip(b, 60) : mode === 'chi-tiet' && b.length < 40 ? `${b} (giải thích thêm trong lời giảng)` : b));
    },
    async rewriteTranscript(text, mode) { await wait(300); return rewriteText(text, mode); },
    async splitSegment(seg: Segment) {
      await wait(250);
      const bl = seg.bullets.filter(Boolean);
      const ss = sentences(seg.transcript);
      if (bl.length <= 4 && ss.length <= 6) return [seg];
      const parts = Math.max(Math.ceil(bl.length / 4), Math.ceil(ss.length / 5), 2);
      const bPer = Math.ceil(bl.length / parts) || 1, sPer = Math.ceil(ss.length / parts) || 1;
      return Array.from({ length: parts }, (_, i) => ({ ...seg, slideTitle: `${seg.slideTitle} (${i + 1}/${parts})`, bullets: bl.slice(i * bPer, (i + 1) * bPer), transcript: ss.slice(i * sPer, (i + 1) * sPer).join(' '), image: i === 0 ? seg.image : undefined }));
    },
  },
  documents: {
    async analyze({ documents, weeks }) {
      await wait(500);
      const refs = documents.length ? documents.map((d) => d.name) : ['Tài liệu gốc'];
      return {
        outcomes: [1, 2, 3].map((i) => ({ id: `KQ${i}`, text: `Kết quả học tập ${i}: (hãy sửa lại cho đúng nội dung môn học)` })),
        outline: Array.from({ length: weeks }, (_, i) => ({
          week: i + 1,
          title: `Chủ đề tuần ${i + 1}`,
          outcomeIds: [`KQ${Math.min(3, Math.floor((i * 3) / weeks) + 1)}`],
          sourceRefs: [refs[i % refs.length]],
        })),
      };
    },
  },
  lessons: {
    async generate({ lesson }) {
      await wait(400);
      const oc = lesson.outcomeIds[0] ?? 'KQ1';
      return {
        segments: [
          { start: 0, end: 0, slideTitle: 'Mục tiêu buổi học', bullets: ['Điều bạn sẽ học trong buổi này'], transcript: `Chào các bạn, buổi học hôm nay là: ${lesson.title}. Chúng ta cùng điểm qua mục tiêu của buổi.` },
          { start: 0, end: 0, slideTitle: 'Nội dung chính', bullets: ['Ý chính thứ nhất', 'Ý chính thứ hai'], transcript: 'Đây là phần nội dung chính. Hãy thay đoạn này bằng lời giảng của bạn, bám theo tài liệu gốc.' },
          { start: 0, end: 0, slideTitle: 'Tóm tắt', bullets: ['Những điều cần nhớ'], transcript: 'Tóm lại, chúng ta vừa đi qua các ý chính. Hãy làm quiz cuối buổi để tự kiểm tra.' },
        ],
        quiz: [{ id: 'q' + Date.now(), question: '(Câu hỏi mẫu) Hãy sửa câu hỏi này cho đúng nội dung buổi học.', options: ['Đáp án A', 'Đáp án B', 'Đáp án C', 'Đáp án D'], answer: 0, outcomeId: oc, bloom: 'Hiểu' }],
      };
    },
  },
};
