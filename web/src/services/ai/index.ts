// Chỗ cắm AI: hiện dùng bản giả (mock). Khi có mô hình thật, thay mockProviders bằng bản thật, các trang không phải sửa gì.
import { mockProviders } from './mock';
import { serverText } from './server';
import type { AiProviders } from './types';

/**
 * Điểm đăng ký duy nhất cho AI. Đổi `mockProviders` thành bản thật
 * (ví dụ gọi một API Python chạy mô hình open source) mà không phải sửa các trang.
 */
// Nút viết lại / chia slide: gọi AI thật qua server (Gemini), tự lùi về bản quy tắc khi chưa có khóa.
export const ai: AiProviders = { ...mockProviders, text: serverText };
export { aiStatus, lastAiSource, lastAiError, resetAiError, aiQuiz, QUIZ_FILE_MAX_MB, QUIZ_FILE_ACCEPT } from './server';
export type * from './types';
