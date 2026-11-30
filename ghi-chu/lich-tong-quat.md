# Ghi chú thay đổi: Lịch tổng quát "Lịch của tôi" (lich-tong-quat), 2026-11-27

Viet yêu cầu: Calendar là trang tổng quát để xem chỗ nào có lịch; có lịch thì lịch nằm dài theo khoảng thời gian.

Trang mới `/lich` ("Lịch của tôi") cho cả giảng viên và học viên, mở bằng biểu tượng lịch cạnh chuông thông báo ở thanh trên.
- **Tuần**: 7 cột ngày, mỗi lịch là thanh dọc từ giờ bắt đầu đến giờ kết thúc. Lịch trùng giờ chia đôi cột cho khỏi đè nhau. Buổi qua nửa đêm hiện ở cả hai ngày. Có vạch đỏ giờ hiện tại.
- **Tháng**: mỗi lịch là thanh ngang kéo qua các ngày nó chiếm; mỗi ngày hiện tối đa 3 thanh, còn lại ghi "+n lịch". Bấm số ngày để xem tuần đó.
- Bấm một lịch: hiện thẻ chi tiết (giờ, vai trò của mình, chủ phòng, số người) và nút mở phòng học / chi tiết.
- Màu: xanh ngọc = phòng học nhóm; xanh dương = lịch học; đỏ = hạn nộp; tím = nhắc học. Viền đứt = được mời nhưng chưa nhận lời.
- Trang nhớ lựa chọn Tuần/Tháng trên máy người dùng.

Nguồn lịch:
1. Phòng học đã đặt lịch (PR #9): mình là chủ phòng, đã tham gia hoặc được mời. Phòng "mở cho mọi người" mà mình chưa tham gia thì không hiện, cho đỡ rối.
2. Lịch giảng viên tạo ở "Lịch & gửi mail": giảng viên thấy lịch mình tạo; học viên thấy lịch gửi mọi học viên hoặc có tên mình. Lịch này chỉ có một mốc giờ nên vẽ dài mặc định: lịch học 60 phút, hạn nộp và nhắc học 30 phút (sửa ở `DEFAULT_LEN`). Ở chế độ tháng, lịch một mốc giờ không kéo sang ngày sau.

## File mới
### server/app/calendar_view.py
- Dòng 21–23: độ dài mặc định, giới hạn mỗi lần hỏi tối đa 62 ngày.
- Dòng 44: `GET /api/calendar?start=&end=` trả các lịch giao với khoảng thời gian, đã sắp theo giờ.
- Dòng 51: lấy phòng học (tính vai trò: chủ phòng, thư ký, tham gia, được mời).
- Dòng 64: lấy lịch giảng viên (lọc theo người nhận).

### web/src/pages/Calendar.tsx
- Dòng 23: trang chính, thanh điều hướng Trước / Hôm nay / Sau, chọn Tuần / Tháng, tự tải lại mỗi phút.
- Dòng 75: `layoutDay` chia cột cho lịch trùng giờ.
- Dòng 90: `WeekView` chế độ tuần.
- Dòng 127: `MonthView` chế độ tháng (xếp thanh theo làn).
- Dòng 170: `EventCard` thẻ chi tiết.

### web/src/styles/calendar.css
Kiểu cho trang lịch, màu theo loại, giao diện điện thoại (bảng tuần cuộn ngang khi hẹp).

## File sửa
- server/app/main.py dòng 294–295: gắn API lịch.
- web/src/services/api.ts dòng 57–58: kiểu `CalEvent`; dòng 64: hàm `api.calendar`.
- web/src/App.tsx: thêm đường dẫn `/lich`.
- web/src/layout/PageFrame.tsx: biểu tượng lịch (CalendarDays) cạnh chuông thông báo ở thanh trên, bấm vào mở `/lich` (Viet yêu cầu 27/11, thay cho mục trong menu trái).

## Đã kiểm thử (2026-11-27)
Tạo 4 phòng học + 2 lịch giảng viên, kiểm tra API trả đúng vai trò cho học viên và giảng viên, khoảng thời gian sai trả lỗi 400. Chụp màn hình Tuần, Tháng, thẻ chi tiết, điện thoại 390px (không tràn ngang). `tsc --noEmit` không lỗi.
