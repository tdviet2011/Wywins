# Ghi chú thay đổi: Đặt lịch phòng học (dat-lich-phong-hoc), 2026-11-27

Viet yêu cầu (2026-11-27):
1. Không đặt ngay lúc này: giờ bắt đầu cách hiện tại ít nhất 30 phút.
2. Giờ bắt đầu phải trước giờ kết thúc; mỗi buổi dài ít nhất 30 phút.
3. Có tùy chọn cho mọi thành viên cùng tham gia.
4. Một người đã tham gia phòng A thì không được tham gia phòng B trùng giờ.
5. Mỗi phòng có chủ phòng và thư ký.
6. Trước buổi: tải tài liệu lên để mọi người đọc trước. Sau buổi: chỉ thư ký tải bản tổng hợp.

Trước đây web đã có "Lịch bàn học" (chỉ có giờ bắt đầu và danh sách người được mời). Lần này mở rộng chính tính năng đó, không làm trang mới.

## Quy tắc (chỉnh số ở `server/app/study.py` dòng 58–65)
| Hằng số | Giá trị | Ý nghĩa |
|---|---|---|
| `MIN_LEAD_MIN` | 30 | Giờ bắt đầu cách hiện tại ít nhất 30 phút (cho lệch 1 phút vì đồng hồ máy) |
| `MIN_LEN_MIN` | 30 | Mỗi buổi dài ít nhất 30 phút |
| `MAX_LEN_H` | 8 | Mỗi buổi dài nhất 8 giờ |
| `DEFAULT_LEN_MIN` | 60 | Lịch cũ chưa có giờ kết thúc thì coi như dài 60 phút |
| `OPEN_EARLY_MIN` | 15 | Chủ phòng mở bàn được từ 15 phút trước giờ bắt đầu đến hết buổi |
| `KEEP_DAYS` | 7 | Buổi đã xong vẫn hiện 7 ngày để thư ký tải bản tổng hợp |

- **Trùng giờ**: một người "bận" trong một phòng khi là chủ phòng hoặc đã bấm «Tham gia» (thư ký được tính là đã tham gia). Được mời nhưng chưa nhận lời thì chưa tính. Hai buổi nối tiếp (A kết thúc 16:30, B bắt đầu 16:30) không tính là trùng.
- **Mở cho mọi người** (`openAll`): mọi người dùng đều thấy lịch và tự bấm «Tham gia». Không tích thì chỉ người được mời mới tham gia được.
- **Thư ký**: chọn khi đặt lịch (tên đăng nhập) hoặc chủ phòng đổi sau trong số người đã tham gia. Để trống thì chủ phòng kiêm thư ký. Thư ký rời phòng thì chủ phòng kiêm lại.
- **Tệp trước buổi**: chủ phòng hoặc thư ký, chỉ trước giờ bắt đầu.
- **Bản tổng hợp**: chỉ thư ký, chỉ sau giờ kết thúc. Tải xong, mọi thành viên nhận thông báo.
- Ai mở được tệp: chủ phòng, người đã tham gia, người được mời. Tối đa 20 tệp/phòng, 25 MB/tệp, cùng loại tệp như chat của bàn.

## File đã sửa

### server/app/models.py
- Dòng 164–168: thêm 4 cột vào `StudySchedule`: `end_at`, `open_all`, `secretary_id`, `participants`.
- Dòng 171–181: bảng mới `StudyScheduleFile` (tệp của buổi: `kind` = `truoc` hoặc `tong-hop`).

### server/app/main.py
- Dòng 102: `migrate()` thêm 4 cột mới vào database cũ (SQLite và Supabase đều tự thêm khi server khởi động). Bảng tệp mới do `create_all` tự tạo.

### server/app/study.py
- Dòng 45–52: `ScheduleIn` thêm `endAt`, `openAll`, `secretary`. Dòng 54–55: `SecretaryIn`.
- Dòng 58–65: các hằng số quy tắc ở bảng trên.
- Dòng 271: `remind_due()` nhắc cả người đã tham gia.
- Dòng 785–838: hàm phụ: `sc_end` (giờ kết thúc), `sc_people` (chủ phòng + người tham gia), `sc_secretary`, `can_see`, `clash` (dòng 795, tìm phòng trùng giờ), `clash_msg`, `to_utc`, `phase` (sắp diễn ra / đang diễn ra / đã kết thúc), `ser_schedule` (dữ liệu trả cho giao diện).
- Dòng 842: `POST /api/study/schedules` kiểm tra 30 phút, kết thúc sau bắt đầu, 30 phút đến 8 giờ, chủ phòng và thư ký không bị trùng giờ.
- Dòng 876: `GET /api/study/schedules` trả lịch của mình, lịch được mời và lịch mở cho mọi người (kể cả buổi đã xong trong 7 ngày).
- Dòng 883: `POST /schedules/{id}/join` nhận tham gia (chặn trùng giờ, chặn người không được mời).
- Dòng 897: `POST /schedules/{id}/leave` rời phòng.
- Dòng 907: `POST /schedules/{id}/secretary` chủ phòng chọn thư ký.
- Dòng 919: `POST /schedules/{id}/files` tải tệp trước buổi hoặc bản tổng hợp (kiểm tra vai trò và thời điểm).
- Dòng 945, 954: mở và xóa tệp.
- Dòng 963: xóa lịch thì xóa luôn tệp; chỉ báo hủy khi buổi chưa diễn ra.
- Dòng 976: mở bàn chỉ từ 15 phút trước giờ bắt đầu và chưa hết buổi; báo cho cả người tham gia và người được mời.

### web/src/services/api.ts
- Dòng 50–57: kiểu `StudySchedule` mới, `ScheduleFile`, `ScheduleNew`.
- Dòng 111–116: hàm gọi API mới (`joinSchedule`, `leaveSchedule`, `setSecretary`, `uploadScheduleFile`, `deleteScheduleFile`).

### web/src/components/StudyExtras.tsx
- Dòng 20: `checkTimes()` kiểm tra giờ ngay khi người dùng chọn (máy chủ vẫn kiểm tra lại).
- Dòng 31: `StudySchedules` danh sách phòng (sắp tới trước, đã xong sau).
- Dòng 63: `ScheduleForm` ô Bắt đầu và Kết thúc (mặc định sớm nhất = bây giờ + 30 phút, dài 60 phút), mời, thư ký, ô tích "Mở cho mọi thành viên".
- Dòng 104: `ScheduleItem` hiện trạng thái, chủ phòng, thư ký, số người; nút Tham gia / Rời / Mở bàn / Vào bàn / Tệp / Xóa; chọn thư ký.
- Dòng 149: `FileGroup` nhóm "Tài liệu trước buổi" và "Bản tổng hợp sau buổi".

### web/src/styles/study.css
- Dòng 218–228: kiểu cho thẻ lịch, hai ô giờ, phần tệp (điện thoại: hai ô giờ xếp dọc).

## Đã kiểm thử (2026-11-27, máy chủ SQLite + trình duyệt)
24 tình huống phía máy chủ đều đạt: đặt ngay lúc này bị chặn; kết thúc trước bắt đầu bị chặn; dưới 30 phút bị chặn; thư ký bị chặn khi tạo phòng trùng giờ; người đang ở phòng B không nhận được phòng A trùng giờ; người không được mời không vào được phòng riêng; ai cũng vào được phòng mở; buổi nối tiếp không bị coi là trùng; người thường không tải tệp trước buổi được; thư ký không tải bản tổng hợp khi chưa họp xong; chủ phòng không phải thư ký không tải bản tổng hợp được; sau buổi không tải tài liệu trước buổi được; người ngoài phòng không mở được tệp; mở bàn quá sớm bị chặn; thư ký phải là người đã tham gia.
