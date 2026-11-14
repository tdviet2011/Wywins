// Dữ liệu và hàm phụ cho hồ sơ người dùng: danh sách học vị, giới tính, ngành; tính % hồ sơ đã hoàn thiện.
import type { User } from '@/types/domain';

export const TITLES = ['', 'CN.', 'KS.', 'ThS.', 'TS.', 'PGS.TS.', 'GS.TS.'];
export const TITLE_LABELS: Record<string, string> = { '': 'Không có học vị', 'CN.': 'CN. (Cử nhân)', 'KS.': 'KS. (Kỹ sư)', 'ThS.': 'ThS. (Thạc sĩ)', 'TS.': 'TS. (Tiến sĩ)', 'PGS.TS.': 'PGS.TS. (Phó giáo sư, Tiến sĩ)', 'GS.TS.': 'GS.TS. (Giáo sư, Tiến sĩ)' };
export const GENDERS = ['', 'Nữ', 'Nam', 'Khác'];
export const MAJORS = [
  'Kinh tế học', 'Quản trị kinh doanh', 'Tài chính - Ngân hàng', 'Kế toán - Kiểm toán', 'Marketing', 'Thương mại điện tử',
  'Luật', 'Công nghệ thông tin', 'Khoa học máy tính', 'Kỹ thuật phần mềm', 'Điện - Điện tử', 'Cơ khí', 'Xây dựng',
  'Y khoa', 'Dược học', 'Điều dưỡng', 'Sư phạm', 'Ngôn ngữ Anh', 'Văn học - Ngữ văn', 'Toán học', 'Vật lý', 'Hóa học', 'Sinh học',
  'Báo chí - Truyền thông', 'Du lịch - Khách sạn', 'Nông nghiệp', 'Môi trường',
];

/** Các mục tính vào mức hoàn thiện hồ sơ, kèm nhãn để nhắc người dùng còn thiếu gì. */
export function profileChecklist(u: User): { label: string; done: boolean }[] {
  const base = [
    { label: 'Họ và tên', done: !!u.name.trim() },
    { label: 'Số điện thoại', done: !!u.phone },
    { label: 'Ngày sinh', done: !!u.birthDate },
    { label: 'Giới tính', done: !!u.gender },
    { label: 'Email', done: !!u.email },
  ];
  if (u.role !== 'giang-vien') return [...base, { label: 'Lớp', done: !!u.unit }];
  return [
    ...base,
    { label: 'Học vị', done: !!u.title },
    { label: 'Trường / cơ sở đào tạo', done: !!u.school },
    { label: 'Khoa / bộ môn', done: !!u.unit },
    { label: 'Ngành dạy', done: !!u.major },
    { label: 'Chuyên môn, môn phụ trách', done: !!u.specialty },
    { label: 'Số năm giảng dạy', done: u.years > 0 },
    { label: 'Giới thiệu ngắn', done: !!u.bio.trim() },
  ];
}

export function profilePercent(u: User) {
  const c = profileChecklist(u);
  return Math.round((c.filter((x) => x.done).length / c.length) * 100);
}

export const fullName = (u: { title?: string; name: string }) => `${u.title ? u.title + ' ' : ''}${u.name}`.trim();

/** Chuẩn hóa số điện thoại giống server: bỏ khoảng trắng, +84 → 0. */
export const normPhone = (p: string) => { let x = p.replace(/[\s.\-]/g, ''); if (x.startsWith('+84')) x = '0' + x.slice(3); return x; };
export const validEmail = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.trim());
export const validPhone = (p: string) => /^0\d{9,10}$/.test(normPhone(p));
