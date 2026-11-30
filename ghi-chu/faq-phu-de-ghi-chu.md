# FAQ, phụ đề bấm để tua, ghi chú, flashcards (2026-11-28)

Nhánh `faq-phu-de-ghi-chu`. Làm hai mục tô vàng trong Google Docs "Bổ sung tính năng": mục 7 (FAQ) và mục 8 (phụ đề, ghi chú, flashcards).

## Cách dùng
- Học viên xem buổi đã đăng: dưới trình phát có thêm 4 tab **Phụ đề**, **Ghi chú**, **Flashcards**, **FAQ**.
- Phụ đề: bấm một đoạn thì video tua tới đúng giây đó. Mỗi đoạn có nút "Ghi chú" và "Flashcard" để tạo nhanh, tự điền sẵn nội dung đoạn đó.
- Ghi chú và flashcard là RIÊNG TƯ của từng học viên (người khác gọi vào thì báo 404). Flashcard có chế độ "Ôn tập": Đã nhớ tăng cấp, Chưa nhớ về cấp 0, thẻ cấp thấp hiện trước.
- Giảng viên: ở trang Câu hỏi, câu đã trả lời có nút "Đưa vào FAQ". Form điền sẵn câu hỏi và câu trả lời để viết lại ẩn danh; phải tích ô xác nhận đã xin phép hoặc đã ẩn danh. Server từ chối nếu nội dung còn tên học viên (so khớp không dấu). Giảng viên ẩn/hiện/xóa FAQ ở tab FAQ, hoặc thêm tay.
- Học viên chỉ thấy FAQ đã công khai, không thấy ai hỏi, không thấy câu hỏi gốc.

## File và nhiệm vụ
| File | Nhiệm vụ |
|---|---|
| server/app/learning_tools.py (mới) | Bảng `lesson_notes`, `faqs`; API `/api/learn/notes` (GET/POST/PATCH/DELETE, `/{id}/review`), `/api/learn/faqs`; luật riêng tư, giới hạn 200 ghi chú và 50 FAQ mỗi buổi, kiểm tra tên học viên; hàm `delete_for_courses` |
| server/app/main.py dòng 30, 280, 299 | import (trước create_all), xóa dữ liệu khi xóa khóa, gắn router |
| web/src/services/api-learning.ts (mới) | Kiểu dữ liệu và hàm gọi API `learnApi` |
| web/src/components/lesson-tabs/SubtitleTab.tsx (mới) | Tab Phụ đề, bấm để tua, tô sáng đoạn đang phát |
| .../NotesTab.tsx, CardsTab.tsx (mới) | Tab Ghi chú, Flashcards (chỉ học viên) |
| .../FaqTab.tsx (mới) | Tab FAQ: học viên xem và bấm tua; giảng viên thêm, ẩn, xóa |
| .../draft.ts (mới) | Chuyển tab kèm nội dung nháp từ nút tắt ở Phụ đề |
| .../index.tsx dòng 10-14, 43-46, 57 | Đăng ký 4 tab và lắng nghe sự kiện chuyển tab |
| web/src/components/FaqEditor.tsx (mới) | Form viết FAQ ẩn danh |
| web/src/pages/QuestionInbox.tsx | Nút "Đưa vào FAQ" cho giảng viên |
| web/src/styles/lesson-tools.css (mới), main.tsx | Giao diện các tab, đã kiểm tra điện thoại 390px |

## Đã kiểm tra
Server: tạo/sửa/xóa, riêng tư giữa hai học viên, FAQ chưa trả lời bị từ chối 400, thiếu xác nhận 400, còn tên học viên 400, giảng viên khác khóa 404, học viên tạo FAQ 403, xóa khóa xóa luôn FAQ và ghi chú. Trình duyệt: cả luồng giảng viên và học viên, điện thoại không tràn ngang.

## Chưa làm / lưu ý
- "Xin phép học viên" mới là ô xác nhận của giảng viên, chưa có tin nhắn xin phép tự động tới học viên.
- Phụ đề lấy từ lời giảng từng slide (bản AI hiện là bản giả); khi có TTS/AI thật thì phụ đề sẽ theo.
- Mới thử SQLite; bảng mới tự tạo trên Supabase khi server khởi động.
