# AI thật (Gemini) cho các nút AI ở trang Soạn bài (2026-11-28)

Nhánh `ai-gemini`. Các nút "AI viết gọn", "AI viết lại: Gọn hơn / Dễ hiểu hơn / Chi tiết hơn" và "AI chia lại slide quá dài" nay gọi Google Gemini qua server.

## Cấu hình (Render > Environment)
- `GEMINI_API_KEY`: khóa tạo ở Google AI Studio. Không ghi vào code, không gửi qua chat.
- Khóa này dùng chung cho tạo quiz, AI soạn bài và giọng đọc. Backend cũng nhận `GOOGLE_API_KEY` nếu `GEMINI_API_KEY` trống. Nếu đã cấu hình giọng đọc trên cùng backend thì không cần tạo key mới.
- Sau khi thêm hoặc đổi key trên Render, chọn **Save and deploy** để tiến trình máy chủ nhận cấu hình mới.
- `GEMINI_MODEL` (không bắt buộc): mặc định `gemini-3.5-flash-lite`. Nhận cả tên ngắn và tên dạng `models/gemini-3.5-flash-lite`. Biến trống hoặc chỉ có khoảng trắng dùng mặc định.

## Cách chạy
- Chưa có khóa, hoặc Gemini lỗi: server trả 503, giao diện tự dùng bản quy tắc cũ, giảng viên vẫn bấm được. Nếu đã có khóa mà lỗi, trang hiện dòng "AI chưa trả lời được (Gemini báo lỗi …), tạm dùng bản quy tắc".
- Mỗi giảng viên tối đa 20 lần gọi mỗi phút (giữ hạn mức gói miễn phí); vượt thì báo "chờ một phút".
- Chỉ giảng viên gọi được (học viên 403). Kết quả chỉ vào bản nháp, bấm Lưu mới giữ.
- "Chia slide" chỉ gửi slide dài (hơn 4 ý hoặc hơn 6 câu lời giảng), giữ ảnh và bố cục ở slide đầu.

## File và nhiệm vụ
| File | Nhiệm vụ |
|---|---|
| server/app/ai_text.py (mới) | `/api/ai/status`, `/api/ai/rewrite` (bullets/transcript, 3 chế độ), `/api/ai/split`; gọi Gemini REST, ép trả JSON, giới hạn tốc độ |
| server/app/main.py dòng 30, 300 | import và gắn router |
| web/src/services/ai/server.ts (mới) | Bản `TextTools` gọi server, lỗi thì lùi về bản quy tắc, ghi lý do lỗi |
| web/src/services/ai/index.ts | Dùng `serverText` cho `ai.text` |
| web/src/pages/LessonEditor.tsx | Hiện trạng thái AI thật / bản quy tắc, báo lỗi AI |

## Đã kiểm tra
Kiểm thử server với Gemini giả: chưa có khóa 503, học viên 403, sai chế độ 400, kết quả viết lại và chia slide đúng dạng, lỗi mạng 503, quá 20 lần/phút 429. `tsc` sạch. Chưa gọi Gemini thật từ máy thử (không có khóa); kiểm chứng trên Render sau khi merge.

## Chưa làm
Phân tích giáo trình và soạn bài nháp toàn buổi vẫn có phần dùng bản quy tắc. Tạo quiz đã gọi Gemini qua `/api/ai/quiz` và `/api/study/tables/{tid}/quiz-ai`.

## Kiểm tra tạo quiz

- Trang Soạn bài phân biệt đang kiểm tra, máy chủ xác nhận thiếu key và lỗi kiểm tra (mạng, đăng nhập hoặc máy chủ). Lỗi kiểm tra không được coi là thiếu key.
- Bấm **Kiểm tra lại AI** sau khi cập nhật cấu hình; tệp và nội dung bản nháp đang chọn được giữ nguyên.
- `/api/ai/status` chỉ xác nhận có cấu hình key, không gọi Google để kiểm chứng key hoặc hạn mức. Cần tạo quiz thực tế để kiểm chứng.
- Phải có chuẩn đầu ra cho khóa học. Nếu dùng tệp, chấp nhận PDF có chữ, DOCX, PPTX hoặc TXT, tối đa 10 MB. Quiz trả về là bản nháp cần duyệt trước khi lưu.

## Gemini trả lỗi 404

`gemini-2.5-flash` đã bị giới hạn cho người dùng cũ. Google công bố chuyển model này sang `gemini-3.5-flash-lite` từ 01/12/2026; tài khoản mới có thể gặp 404 trước mốc này. Xem [lịch thay đổi chính thức](https://aistudio.google.com/docs/deprecations#gemini-2.5-flash-models).

Trên Render, đổi `GEMINI_MODEL` thành `gemini-3.5-flash-lite` rồi **Save and deploy**. Nếu không đặt biến này, code mới tự dùng mặc định trên. Biến đã đặt trên host luôn được ưu tiên, nên cập nhật code không tự thay giá trị cũ trên Render. Giữ nguyên `GEMINI_API_KEY` và `GEMINI_TTS_MODEL`; lỗi 404 chưa chứng minh key không hợp lệ.

Model thay thế có Free Tier theo [bảng giá Google](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite#pricing), tùy hạn mức và điều kiện của project. Request JSON không gửi `temperature` theo [hướng dẫn chuyển sang Gemini 3.5 Flash-Lite](https://aistudio.google.com/docs/whats-new-gemini-3.6#migrate-to-gemini-3-5-flash-lite). Chưa gọi Google bằng key thật trong kiểm thử.

## Tạo đề nhanh và công thức toán

- Đề tối đa 5 câu dùng một request. Đề 10–15 câu được tạo bằng 2–3 request đồng thời, mỗi nhóm tối đa 5 câu; từng request được tính vào giới hạn 20 lượt/phút/giảng viên. Chi phí và quota của Google tính theo các request thực tế, không phải một lần bấm nút.
- Quiz dùng mức thinking thấp phù hợp với model, nguồn bài giảng được gửi dưới dạng JSON gọn, không mã hóa chuỗi JSON lần thứ hai. Câu trùng nguyên văn được loại bỏ. Nếu một nhóm lỗi, giao diện báo lỗi để giữ nguyên bản nháp hiện tại.
- Gemini được yêu cầu viết toán trong `\( ... \)`. KaTeX hiển thị phân số, căn, chỉ số, số mũ và các ký hiệu trên đề, đáp án, kết quả và phần luyện tập. Câu cũ dùng `$...$` hoặc đáp án nguyên công thức LaTeX không có dấu bao vẫn được hiển thị.
- Trường soạn giữ nguyên mã để chỉnh sửa; khung Xem trước công thức hiển thị ngay phía dưới. Công thức sai cú pháp giữ nguyên văn bản, không làm hỏng đề. Mã HTML trong nội dung không được thực thi.
- Đã kiểm tra tạo đồng thời bằng Gemini giả lập và bố cục/công thức trong trình duyệt. Chưa đo mức giảm thời gian bằng key Gemini production.
