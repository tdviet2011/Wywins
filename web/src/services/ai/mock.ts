// Bản AI giả để chạy thử luồng: tạo lộ trình và khung bài trống từ thông tin khóa học, không gọi mô hình nào.
import type { AiProviders } from './types';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Bản giả: tạo khung nháp để giảng viên điền, chưa phải nội dung do AI thật sinh ra. */
export const mockProviders: AiProviders = {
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
