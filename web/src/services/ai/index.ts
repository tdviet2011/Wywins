// Chỗ cắm AI: hiện dùng bản giả (mock). Khi có mô hình thật, thay mockProviders bằng bản thật, các trang không phải sửa gì.
import { mockProviders } from './mock';
import type { AiProviders } from './types';

/**
 * Điểm đăng ký duy nhất cho AI. Đổi `mockProviders` thành bản thật
 * (ví dụ gọi một API Python chạy mô hình open source) mà không phải sửa các trang.
 */
export const ai: AiProviders = mockProviders;
export type * from './types';
