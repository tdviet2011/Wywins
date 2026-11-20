# Ghi chú thay đổi – Tính năng 2: Thăm dò nhanh (tn2-tham-do)

Giảng viên tạo thăm dò mức độ hiểu bài theo từng buổi; có thể ẩn tên người phản hồi. Thăm dò lưu trong database, tách hẳn khỏi "quiz nhanh" của bàn học nhóm (study.py, QuizPanel.tsx không bị sửa).

## File mới

### server/app/polls.py (275 dòng): model + router /api/polls
- Dòng 1–7: mô tả module, quy tắc phân quyền và ẩn tên.
- Dòng 20–25: mẫu mặc định "Bạn đã hiểu bài ở mức nào?" (Đã hiểu / Cần thêm ví dụ / Chưa rõ) và giới hạn: 2–6 lựa chọn, câu hỏi ≤ 200 ký tự, lựa chọn ≤ 80 ký tự.
- Dòng 31–44: bảng `polls` (khóa, buổi, câu hỏi, lựa chọn JSON, ẩn tên, trạng thái nhap/mo/dong, người tạo, thời gian tạo/mở/đóng).
- Dòng 47–54: bảng `poll_votes`, ràng buộc duy nhất (poll_id, user_id) nên mỗi người có đúng 1 phiếu.
- Dòng 58–74: dữ liệu gửi lên (tạo, sửa, bỏ phiếu).
- Dòng 77–89: `option_kind()` bỏ dấu rồi so khớp từ khóa để xếp lựa chọn vào loại chua-ro / vi-du / hieu / khac.
- Dòng 92–104: `goi_y_hanh_dong()` đưa ra gợi ý theo luật, ví dụ "32% chưa rõ: cân nhắc giảng lại phần …". Hàm có giao diện cố định để sau này thay bằng mô hình thật.
- Dòng 107–120: kiểm tra câu hỏi và lựa chọn (số lượng, độ dài, không trùng).
- Dòng 123–128: `delete_for_courses()` xóa thăm dò và phiếu khi khóa học bị xóa (cũng chạy khi nạp lại dữ liệu mẫu).
- Dòng 131–162: đổi dữ liệu thành JSON. `s_teacher` gửi số đếm và gợi ý, chỉ thêm `voters` (tên + lựa chọn) khi KHÔNG ẩn tên. `s_learner` gửi lựa chọn của mình; số đếm chung chỉ có sau khi đã bỏ phiếu và không bao giờ kèm tên.
- Dòng 165–180: `build_router()` nhận hàm phân quyền từ main.py. `own_poll` trả 404 cho giảng viên khác. `visible_to_learner` chỉ cho học viên thấy thăm dò đã mở/đóng ở buổi có `live`, thuộc khóa đã xuất bản.
- Dòng 182–203: GET /template, GET danh sách (giảng viên: thăm dò trong khóa của mình; học viên: thăm dò của một buổi), GET một thăm dò.
- Dòng 206–225: POST tạo thăm dò (bản nháp, chỉ giảng viên chủ khóa). PATCH sửa, chỉ khi chưa mở lần nào, nên không đổi được chế độ ẩn tên sau khi đã có phiếu.
- Dòng 228–240: mở thăm dò. Chỉ mở được khi buổi đang hiện cho học viên. Lần mở đầu gửi thông báo cho từng tài khoản học viên, kèm link `/hoc/<khóa>/<buổi>`.
- Dòng 243–256: đóng, xóa (xóa kèm phiếu).
- Dòng 259–275: bỏ phiếu. Chỉ học viên, chỉ khi thăm dò đang mở. Bỏ lại thì đổi phiếu. Hai yêu cầu đến cùng lúc thì vẫn chỉ giữ 1 phiếu.

### web/src/services/api-polls.ts (56 dòng)
- Kiểu `Poll`, mẫu mặc định `POLL_TEMPLATE`, giới hạn `POLL_LIMITS`, các hàm gọi API `pollApi` (list/get/create/update/open/close/remove/vote).

### web/src/components/polls/PollViews.tsx (214 dòng)
- Dòng 14–24: nhãn trạng thái; `usePolling` tải lại định kỳ (giảng viên 10 giây khi có thăm dò đang mở, học viên 15 giây).
- Dòng 27–49: `PollResults` vẽ thanh ngang (% và số phiếu) và tô nổi lựa chọn "Chưa rõ"/"Cần thêm ví dụ" khi có phiếu.
- Dòng 52–60: `PollSuggestions` hiện gợi ý kèm nhãn "Bản nháp do AI tạo".
- Dòng 63–72: `Voters` liệt kê ai chọn gì, chỉ khi không ẩn tên.
- Dòng 75–107: `PollForm` soạn câu hỏi, 2–6 lựa chọn và ô ẩn tên (mặc định bật).
- Dòng 110–143: `TeacherPollCard` cho một thăm dò: mở / mở lại / đóng / xóa / sửa nháp, kết quả, gợi ý.
- Dòng 146–171: `TeacherLessonPolls` là khối "Thăm dò nhanh" của một buổi (tạo + danh sách).
- Dòng 174–214: `LearnerLessonPolls` cho học viên chọn đáp án, thấy mình chọn gì, thấy kết quả chung sau khi bỏ phiếu. Thăm dò đã đóng thì không còn nút chọn.

### web/src/components/lesson-tabs/PollTab.tsx (15 dòng)
- Tab "Thăm dò" dưới trình phát: giảng viên (xem thử) thấy khối quản lý, học viên thấy khối bỏ phiếu. Chỉ mở được khi khóa đã xuất bản và buổi có `isLive`.

### web/src/pages/Polls.tsx (66 dòng)
- Trang /tham-do: mọi thăm dò của giảng viên, lọc theo trạng thái (tab) và theo khóa (ô chọn); thao tác mở/đóng/xóa; link mở buổi học.

### web/src/styles/polls.css (50 dòng)
- Kiểu cho thẻ thăm dò, thanh kết quả (xanh = đã hiểu, vàng = cần ví dụ, đỏ = chưa rõ), nút chọn đáp án, khung gợi ý, phần dành cho màn ≤ 640px. Chỉ dùng token màu có sẵn.

## File dùng chung (chỉ thêm dòng)
- server/app/main.py dòng 26: import `polls` trước `create_all` để tạo 2 bảng mới.
- server/app/main.py dòng 249: `delete_course_rows` gọi `polls.delete_for_courses` để xóa thăm dò của khóa bị xóa.
- server/app/main.py dòng 260: gắn router /api/polls.
- web/src/App.tsx dòng 29, 59: import trang Polls và route `tham-do` trong TeacherOnly.
- web/src/components/lesson-tabs/index.tsx dòng 7, 32: import `pollTab` và thêm vào mảng TABS.
