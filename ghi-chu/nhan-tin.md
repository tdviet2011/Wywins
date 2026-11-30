# Ghi chú thay đổi: Nhắn tin trực tiếp (nhan-tin), 2026-11-27

Viet yêu cầu: giảng viên hoặc học viên muốn nhắn gì cho nhau thì tìm đúng tên là gửi tin nhắn được; thêm biểu tượng tin nhắn cạnh chuông thông báo.

- Biểu tượng tin nhắn (MessageCircle) ở thanh trên, giữa biểu tượng lịch và chuông, có chấm đỏ số tin chưa đọc (cập nhật mỗi 20 giây).
- Trang `/tin-nhan`: bên trái ô tìm người + danh sách cuộc trò chuyện (mới nhất lên đầu, số tin chưa đọc); bên phải tin nhắn với người đang chọn, tự cập nhật mỗi 4 giây. Enter để gửi, Shift+Enter xuống dòng. Tin cuối của mình hiện "Đã gửi" hoặc "Đã xem".
- Tìm theo họ tên hoặc tên đăng nhập, **không phân biệt hoa thường và dấu** ("do gia" ra "Đỗ Gia Bảo"), tối thiểu 2 ký tự, tối đa 10 kết quả, không hiện chính mình.
- Ai cũng nhắn được cho ai (giảng viên ↔ học viên, học viên ↔ học viên). Chỉ người gửi và người nhận đọc được tin.
- Giới hạn: 2000 ký tự/tin; 10 tin trong 15 giây để chống gửi dồn.
- Đường dẫn `/tin-nhan?voi=<mã người dùng>` mở thẳng một cuộc trò chuyện (sau này có thể gắn nút "Nhắn tin" ở hồ sơ hoặc bàn học).
- Trên điện thoại: hiện danh sách hoặc cuộc trò chuyện, có nút quay lại.

## File mới
### server/app/direct_messages.py
- Dòng 18–20: giới hạn độ dài và tốc độ gửi.
- Dòng 24: bảng `direct_messages` (người gửi, người nhận, nội dung, giờ, đã đọc). Bảng tự tạo khi server khởi động, không cần sửa database tay.
- Dòng 42: `plain()` bỏ dấu, chữ thường để tìm tên.
- Dòng 69: `GET /api/dm/users?q=` tìm người.
- Dòng 82: `GET /api/dm/unread` số tin chưa đọc.
- Dòng 87: `GET /api/dm/conversations` danh sách cuộc trò chuyện.
- Dòng 102: `GET /api/dm/with/{id}` tin nhắn với một người (mở ra là đánh dấu đã đọc).
- Dòng 114: `POST /api/dm/with/{id}` gửi tin.

### web/src/pages/Messages.tsx
- Dòng 20: trang chính (tìm người, danh sách).
- Dòng 65: `PersonRow` một dòng người / cuộc trò chuyện.
- Dòng 75: `Thread` khung tin nhắn và ô gửi.

### web/src/styles/messages.css
Kiểu cho trang tin nhắn và giao diện điện thoại.

## File sửa
- server/app/main.py dòng 30 (import để tạo bảng) và dòng 297 (gắn API).
- web/src/layout/PageFrame.tsx: biểu tượng tin nhắn + số chưa đọc ở thanh trên.
- web/src/services/api.ts dòng 60–62: kiểu `DmPerson`, `DmMessage`, `DmConversation`; dòng 68: nhóm hàm `api.dm`.
- web/src/App.tsx: đường dẫn `/tin-nhan`.

## Đã kiểm thử (2026-11-27)
Tìm có dấu/không dấu/tên đăng nhập; gửi tin giảng viên → học viên, học viên → học viên; đếm tin chưa đọc; tin trống 400; người không tồn tại 404; tự nhắn mình 400; người thứ ba không đọc được tin của hai người khác. Chụp máy tính và điện thoại 390px (không tràn ngang). `tsc --noEmit` không lỗi.
