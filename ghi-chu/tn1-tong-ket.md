# Ghi chú thay đổi – tn1-tong-ket (Tổng kết buổi học nhóm)

Mục tiêu: chủ bàn lưu nội dung thảo luận, kết luận, nhiệm vụ tiếp theo của buổi học nhóm; AI (hiện là luật từ khóa) soạn bản nháp, chủ bàn kiểm tra rồi mới chia sẻ.

## File mới

### server/app/summaries.py (309 dòng)
- Dòng 1-4: mô tả module.
- Dòng 24-45: bảng `study_summaries` (model `StudySummary`). Lưu cứng tên bàn, chủ bàn, thành viên tham gia; danh sách ý/kết luận/nhiệm vụ dạng JSON; trạng thái `nhap | da-chia-se`; cờ `ai_draft`, `reviewed`. Bảng riêng, không xóa theo bàn.
- Dòng 48-71: kiểu dữ liệu vào của API (DraftIn, TaskIn, SummaryIn, DoneIn).
- Dòng 75-120: hàm phụ cho "AI": bỏ dấu (`fold`), tách câu, tìm người được nhắc (`@tên` hoặc tên gọi viết hoa), đọc hạn dd/mm.
- Dòng 123-165: `ai_draft_from_messages` – giao diện "AI soạn nháp" (vào: tin nhắn + người tham gia; ra: discussion/conclusions/tasks). Luật: @tên → nhiệm vụ; "kết luận/vậy là/chốt/tóm lại/thống nhất" → kết luận; có "?" → ý thảo luận; có "=" → kết luận; "nhiệm vụ/về nhà/tìm thêm/làm" kèm tên → nhiệm vụ cho người đó; "mình sẽ…" → giao cho người nhắn. Sau này thay bằng mô hình thật, giữ nguyên vào/ra.
- Dòng 168-211: router `/api/study-summaries`: quyền xem (`can_see`: chủ bàn luôn thấy, thành viên chỉ thấy khi đã chia sẻ), chuyển sang JSON, lấy tin nhắn trong khoảng thời gian gần nhất + danh sách người tham gia (đang ngồi + đã nhắn).
- Dòng 214-232: POST `/draft` – chỉ chủ bàn đang ngồi bàn; AI soạn (hoặc bản trống); đã có bản nháp thì soạn lại vào bản đó.
- Dòng 235-248: GET `/mine`, `/table/{tid}`, `/{sid}` – danh sách/chi tiết theo quyền xem (bản nháp người khác trả 404).
- Dòng 251-266: PUT `/{sid}` – chủ bàn sửa bản nháp; người được giao phải là thành viên đã tham gia.
- Dòng 269-284: POST `/{sid}/share` – bắt buộc đã tích "đã kiểm tra"; chuyển sang đã chia sẻ, gửi thông báo (`study.notify`) cho từng người được giao.
- Dòng 287-298: POST `/{sid}/tasks/{task_id}/done` – người được giao (hoặc chủ bàn) đánh dấu xong, chỉ sau khi chia sẻ.
- Dòng 301-307: DELETE `/{sid}` – chỉ chủ bàn.

### web/src/services/api-summaries.ts (25 dòng)
- Kiểu `StudySummaryDoc`, `SummaryTask` và các hàm gọi API tổng kết (dùng `req`, `body` của api.ts).

### web/src/components/StudySummary.tsx (188 dòng)
- Dòng 17-28: `TableSideTabs` – hai tab "Thảo luận" (chat cũ, chỉ ẩn khi đổi tab) | "Tổng kết".
- Dòng 32-72: `StudySummaryPanel` – nội dung tab Tổng kết: chủ bàn chọn khoảng tin nhắn, bấm "AI soạn bản nháp"/"Tự viết"; người khác thấy lời nhắc; danh sách bản đã chia sẻ (tải lại 15 giây/lần).
- Dòng 75-88: `ListEdit` – sửa danh sách câu (thêm/bớt).
- Dòng 91-149: `SummaryEditor` – khung sửa bản nháp: nhãn "Bản nháp do AI tạo", ý thảo luận, kết luận, nhiệm vụ (người phụ trách, hạn), ô "Chủ bàn đã kiểm tra nội dung", nút Lưu nháp / Duyệt & chia sẻ (khóa đến khi tích) / Xóa.
- Dòng 152-186: `SummaryView` – xem bản đã chia sẻ; người được giao bấm vòng tròn để đánh dấu xong.

### web/src/pages/StudySummaries.tsx (53 dòng)
- Trang `/hoc-chung/tong-ket`: bản nháp của tôi (sửa được kể cả khi bàn đã đóng), các bản đã chia sẻ, lọc "Có việc của tôi" / "Việc của tôi chưa xong", `?id=` cuộn tới và tô sáng (đi từ thông báo).

### web/src/styles/summary.css (74 dòng)
- Kiểu cho tab, khung soạn, khung xem. Nền sáng ở trang; trong bàn (`.lt-right`, nền tối) đổi biến màu ở cuối file. Import trực tiếp trong StudySummary.tsx, không đụng tokens.css/base.css.

## File sửa (tối thiểu)
- server/app/main.py dòng 26: `from . import summaries` (import trước `create_all` để tạo bảng mới).
- server/app/main.py dòng 259: `app.include_router(summaries.build_router(current_user))`.
- web/src/App.tsx dòng 29: import trang StudySummaries; dòng 64: route `hoc-chung/tong-ket`.
- web/src/components/LiveTable.tsx dòng 11: import `TableSideTabs`; dòng 221: bọc `ChatBox` trong `TableSideTabs` (không đổi gì khác của 3D/WebRTC/quiz).
