# Sửa lỗi sau khi rà code (2026-11-28)

Nhánh `sua-loi-ra-soat`. Chạy kỹ năng rà lỗi code trên 3 PR vừa merge (#12 FAQ/phụ đề/ghi chú/flashcards, #13 video, #14 Gemini), tìm 10 lỗi, sửa cả 10.

| # | Mức | File | Lỗi | Cách sửa |
|---|---|---|---|---|
| 1 | Chính | server/app/learning_tools.py `check_name` | Chặn nhầm FAQ bình thường: tên đệm "Văn" bỏ dấu thành "van" trùng "vấn đề", "Thị" trùng "thi" | Chỉ so cả họ tên (bỏ dấu) và tên gọi (chữ cuối, giữ dấu, viết hoa như tên riêng) |
| 2 | Chính | learning_tools.py `edit_faq` | Sửa FAQ sau khi đăng có thể chèn tên học viên vào | Sửa câu hỏi hoặc câu trả lời cũng chạy `check_name` |
| 3 | Chính | web/src/pages/LessonEditor.tsx `splitLong` | Chia slide gọi song song, vượt giới hạn 20 lần/phút thì mất hết kết quả và không báo lỗi | Gọi lần lượt từng slide, có `catch` để hiện lỗi |
| 4 | Chính | server/app/ai_text.py | Cắt bớt nội dung dài trước khi gửi AI, rồi thay cả ô nên mất phần cuối lời giảng | Nội dung quá dài thì trả 400 (giao diện dùng bản quy tắc); chia slide mà AI làm mất hơn 40% lời giảng thì bỏ kết quả |
| 5 | Chính | web/src/components/lesson-tabs/SubtitleTab.tsx | Tự cuộn phụ đề lệch, dòng đang phát có thể bị khuất | Dùng `el.offsetTop - 8` vì khung đã là position:relative |
| 6 | Chính | web/src/services/ai/server.ts, LessonEditor.tsx | Thông báo "tạm dùng bản quy tắc" sai do biến lỗi dùng chung, bị ghi đè | `resetAiError()` khi bắt đầu mỗi thao tác, ghi lại mọi lần phải lùi về quy tắc |
| 7 | Nhỏ | ai/server.ts, ai/types.ts | Prompt viết lại không có tên slide | Gửi kèm `slideTitle` |
| 8 | Nhỏ | lesson-tabs/CardsTab.tsx | Bấm đúp "Đã nhớ" ghi hai lần và bỏ qua một thẻ | Khóa nút khi đang gửi, hiện lỗi nếu gửi hỏng |
| 9 | Nhỏ | SubtitleTab.tsx | Ở khoảng trống hoặc hết buổi thì tô nhầm dòng đầu và cuộn lên đầu | Không tô dòng nào khi không có đoạn khớp |
| 10 | Nhỏ | learning_tools.py `list_faqs`, FaqTab.tsx | Giảng viên khác mở buổi đã đăng thấy tab FAQ trống (403) | Xem như học viên: chỉ FAQ đã công khai, không có nút sửa |

## Đã kiểm tra
Kiểm thử server FAQ/ghi chú (lặp lại bộ cũ, không lỗi), kiểm thử AI với Gemini giả, thêm thử: "Vấn đề…" với tên "Nguyễn Văn Nam" được đăng, sửa FAQ chèn tên bị chặn 400, giảng viên khác xem được FAQ công khai. `tsc --noEmit` sạch.
