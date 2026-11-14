# MOOC Trợ lý Giảng viên · Khung web Phase 1

Giao diện web cho luồng chức năng v4 (ô 1–25). Dữ liệu lưu ở backend `../server` (SQLite); web mặc định trống.
Chưa gắn AI thật: mọi điểm AI là interface có bản giả, thay bằng mô hình open source sau.

Cần chạy backend trước (xem `../MOOC-README.md`); web gọi API qua proxy `/api` → `localhost:8000`.

## Chạy thử

```bash
npm install
npm run dev        # mở http://localhost:5173
npm run build      # kiểm tra kiểu + đóng gói vào dist/
```

Cần Node.js 18 trở lên. Đăng nhập chọn vai **Giảng viên** hoặc **Học viên** (tài khoản mẫu, không cần mật khẩu thật).
Có thể đổi vai ở menu tên người dùng góc trên phải.

## Công nghệ và lý do

| Lựa chọn | Lý do |
|---|---|
| **Vite + React 18 + TypeScript** | Đơn giản, khởi động nhanh, chỉ cần `npm install`. TypeScript giữ hợp đồng dữ liệu rõ ràng khi đội lớn lên. |
| **React Router** | Mỗi bước trong luồng v4 là một đường dẫn riêng, dễ chia sẻ link (ví dụ mở clip tại mốc `?t=167`). |
| **CSS thuần + biến màu** (`src/styles/tokens.css`) | Không phụ thuộc thư viện UI; đổi màu, font ở một chỗ. |
| **Be Vietnam Pro + Source Serif 4** (đóng gói sẵn) | Hỗ trợ đầy đủ dấu tiếng Việt, chạy được cả khi không có mạng. Serif cho tiêu đề tạo cảm giác học thuật. |
| **lucide-react** | Bộ biểu tượng nét mảnh, nhất quán. |
| **FastAPI + SQLite** (thư mục `server/`) | Lưu thật khóa học, tệp tải lên, câu hỏi, trả lời, thông báo. SQLite chỉ là một file; AI open source phần lớn viết bằng Python nên gắn sau này dễ. |

Khi lên mạng: đổi SQLite sang PostgreSQL (biến `DATABASE_URL`), lưu video trên S3/MinIO.

## Cấu trúc thư mục

```
src/
  types/domain.ts          Mô hình dữ liệu: Course, Lesson, Segment, TimedQuestion...
  data/mock.ts             Tài khoản mẫu + nguồn tạo server/app/seed_data.json
  services/
    ai/types.ts            Interface các điểm gắn AI (ô 5, 7, 9, 11, 12–13)
    ai/mock.ts             Bản giả cho từng interface
    ai/index.ts            Điểm đăng ký duy nhất: đổi mock thành bản thật ở đây
    api.ts                 Gọi backend
    store/AppStore.tsx     Trạng thái hiển thị; thay đổi đi qua API
  layout/                  Khung chung: thanh bên, breadcrumb, dải trạng thái
  components/              Thẻ số liệu, nhãn, thanh 8 bước, hình tượng chibi
  pages/                   Các trang theo luồng v4
  styles/                  tokens.css (màu, font), base.css, components.css
```

## Các trang và ô tương ứng trên luồng v4

| Đường dẫn | Trang | Ô |
|---|---|---|
| `/dang-nhap` | Đăng nhập (giảng viên / học viên) | 1, 16 |
| `/` | Tổng quan giảng dạy, hoặc Khóa học của tôi (học viên) | 2, 17 |
| `/khoa-hoc` | Danh sách khóa học | 3 |
| `/khoa-hoc/moi` | Tạo khóa 9 tuần | 3 |
| `/khoa-hoc/:id` | Trang khóa: sửa thông tin, danh sách buổi, tài liệu, xuất bản/gỡ | 3, 14 |
| `/tai-lieu` | Kho tài liệu: nhập, chọn lại, xem, xóa | 4 |
| `/video` | Video và bản thu: xem lại, thu/thu lại | 11–13 |
| `/khoa-hoc/:id/tai-lieu` | Tải tài liệu, xác nhận quyền, AI xử lý | 4–5 |
| `/khoa-hoc/:id/duyet-1` | Duyệt lần 1: kết quả học tập, lộ trình | 6 |
| `/khoa-hoc/:id/soan-thao` | Soạn thảo từng buổi: bài giảng, quiz, ma trận | 7–8 |
| `/khoa-hoc/:id/kiem-tra` | Kiểm tra chất lượng | 9 |
| `/khoa-hoc/:id/duyet-2` | Duyệt lần 2, xuất bản | 10, 14 |
| `/khoa-hoc/:id/thu-am` | Thu âm, chọn hình tượng, tạo video | 11–13 |
| `/hoc/:courseId/:lessonId?t=` | Trình phát kiểu YouTube + “Hỏi tại đây” | 18–20, 25 |
| `/hop-cau-hoi` | Hộp câu hỏi, mở clip tại mốc (lùi 20 giây), trả lời | 21–24 |
| `/hoc-chung` | Học chung (Phase 2, chỉ để chỗ) | 26–30 |

## Gắn AI thật

Viết một lớp cài đặt interface trong `src/services/ai/types.ts`, ví dụ gọi API Python chạy mô hình open source, rồi đổi
`export const ai = mockProviders` trong `src/services/ai/index.ts`. Các trang không phải sửa.

Ứng viên open source (cần thử nghiệm tiếng Việt): Piper / F5-TTS / VieNeu-TTS (giọng), SadTalker / LivePortrait / MuseTalk (hình tượng nhép miệng),
Video.js hoặc Plyr (trình phát video thật), Rocket.Chat hoặc Matrix (chat), LiveKit / Jitsi (học chung, Phase 2).
