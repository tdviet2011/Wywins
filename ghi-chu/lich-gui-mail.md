# Ghi chú thay đổi: Đặt lịch và gửi email cho học viên (lich-gui-mail)

Giảng viên đặt lịch (Lịch học / Hạn nộp / Nhắc học). Đến giờ gửi, hệ thống gửi thông báo trong web cho mọi học viên và email cho học viên có email, đang bật nhận mail. Dịch vụ gửi: **Gmail của Viet qua Google Apps Script** (0 đồng, ~100 người nhận/ngày). Ban đầu chọn Brevo nhưng Brevo bắt xác minh số điện thoại và không gửi được mã về số Việt Nam, nên Viet chọn đổi (2026-11-25). Code vẫn giữ Brevo API và SMTP làm phương án dự phòng. Hướng dẫn bật: `HUONG-DAN-GUI-MAIL.md`.

**Vì sao không gửi Gmail bằng SMTP:** từ 2025 Render gói free chặn cổng SMTP (25, 465, 587), nên server gửi qua HTTPS tới Apps Script, script gọi `MailApp.sendEmail` bằng tài khoản Gmail. SMTP vẫn hỗ trợ cho lúc chạy trên máy.

**Giờ gửi khi Render ngủ:** Render free ngủ sau ~15 phút không ai vào; lúc đó vòng lặp nền không chạy, mail đi khi có người mở web lại. Viet chọn KHÔNG dùng GitHub Actions (2026-11-25). Endpoint `/api/cron/send-due` vẫn giữ để sau này gắn dịch vụ hẹn giờ ngoài nếu cần.

## File mới

### server/app/mailer.py (90 dòng): lớp gửi mail tách riêng
- Dòng 1–15: mô tả 3 cách gửi và các biến môi trường.
- Dòng 30–36: `mode()` tự chọn cách gửi theo thứ tự: có `GMAIL_SCRIPT_URL` + `GMAIL_SCRIPT_SECRET` → Gmail qua Apps Script; có `BREVO_API_KEY` + `MAIL_FROM` → Brevo API; có `SMTP_HOST/USER/PASS` + `MAIL_FROM` → SMTP; không có → chưa cấu hình.
- Dòng 47–50: `daily_limit()` đọc `MAIL_DAILY_LIMIT` (mặc định 100 với Gmail, 300 với cách khác).
- Dòng 53–90: `send()` gửi 1 mail tới 1 người, không bao giờ ném lỗi, trả `(ok, lỗi)`. Dòng 59–65: Apps Script (POST JSON kèm khóa bí mật, theo chuyển hướng 302 để lấy kết quả). Brevo: dòng 66–74. SMTP cổng 465 dùng SSL, cổng khác dùng STARTTLS.

### server/gmail-apps-script.gs: script Viet dán vào script.google.com
- `SECRET`: khóa bí mật, phải giống `GMAIL_SCRIPT_SECRET` trên Render.
- `doPost()`: kiểm tra khóa, kiểm tra hạn mức còn lại của Gmail, gửi bằng `MailApp.sendEmail` (HTML + văn bản thường + tên người gửi), trả JSON `{ok}`.
- `doGet()`: mở URL trên trình duyệt để kiểm tra script đang chạy và còn bao nhiêu lượt gửi hôm nay.

### server/app/reminders.py (321 dòng): lịch nhắc + gửi theo giờ + API
- Dòng 1–12: mô tả luồng, ai chạy việc gửi, chống gửi trùng, hạn mức.
- Dòng 41–59: bảng `email_reminders` (loại, tiêu đề, ghi chú, khóa học, giờ diễn ra, giờ gửi, trạng thái `cho / dang-gui / da-gui / bo-qua`, số đã gửi / lỗi / không có email).
- Dòng 62–71: bảng `email_logs`: mỗi (lịch, học viên) một dòng → gọi lại bao nhiêu lần cũng không gửi trùng; đếm mail đã gửi trong ngày (theo giờ VN).
- Dòng 75–82: `parse_time()` nhận giờ ISO (có hoặc không có múi giờ; không có thì hiểu là giờ VN), lưu UTC.
- Dòng 102–125: `build_email()` soạn tiêu đề `[Hạn nộp] ...`, nội dung HTML + văn bản thường, nút "Mở trên web" (cần `APP_URL`), dòng hướng dẫn tắt nhận mail.
- Dòng 128–132: `notify_in_app()` gửi thông báo chuông cho từng học viên.
- Dòng 136–182: `process_due()` gửi mọi lịch đến hạn: khóa `LOCK` tránh chạy chồng; quá giờ gửi > 24 giờ thì bỏ qua; thông báo trong web gửi 1 lần; email gửi từng người, ghi log từng người; chạm hạn mức thì để `dang-gui`, hôm sau gửi tiếp; chưa cấu hình mail thì chỉ thông báo trong web.
- Dòng 185–197: `run_safely()` và `start_background_loop()` (mỗi 60 giây khi server thức).
- Dòng 200–206: `delete_for_courses()` xóa lịch khi xóa khóa học.
- Dòng 239–252: `clean()` kiểm tra dữ liệu: loại hợp lệ, tiêu đề 2–150 ký tự, ghi chú ≤ 2000, khóa học phải của mình, giờ gửi không ở quá khứ, giờ gửi không sau giờ diễn ra (trừ "Nhắc học").
- Dòng 257–263: GET `/api/reminders/status`: đã cấu hình chưa, người gửi, đã gửi hôm nay / hạn mức, số học viên có email.
- Dòng 265–299: danh sách, tạo, sửa (chỉ khi còn chờ), gửi ngay, xóa. Chỉ giảng viên, chỉ lịch của mình.
- Dòng 301–311: POST `/api/reminders/test` gửi thử tới email của chính giảng viên.
- Dòng 314–319: POST `/api/cron/send-due` cho dịch vụ hẹn giờ ngoài (tùy chọn): không cần đăng nhập nhưng phải có header `X-Cron-Key` đúng `CRON_SECRET` (so sánh an toàn). Chưa đặt `CRON_SECRET` thì trả 404.

### web/src/services/api-reminders.ts (30 dòng)
- Kiểu `Reminder`, `MailStatus`, nhãn loại lịch, các hàm gọi API.

### web/src/pages/Reminders.tsx (177 dòng): trang "Lịch & gửi mail" (/lich-gui-mail)
- Dòng 15: lựa chọn "Khi nào gửi": Gửi ngay / Trước 15 phút / 1 giờ / 1 ngày / 3 ngày / Tự chọn giờ.
- Dòng 39–49: tải trạng thái + danh sách; có lịch đang gửi thì tự tải lại sau 4 giây.
- Dòng 52–59: tính giờ gửi từ giờ diễn ra.
- Dòng 61–79: lưu lịch (giờ máy → UTC). Nút trong mail trỏ tới buổi đã đăng đầu tiên của khóa, không thì Trang chủ.
- Dòng 96–106: khung trạng thái gửi mail + nút "Gửi thử cho tôi".
- Dòng 108–142: form đặt / sửa lịch.
- Dòng 145–175: danh sách lịch: trạng thái, số mail đã gửi, lỗi, nút Sửa / Gửi ngay / Xóa.

### web/src/styles/reminders.css (23 dòng): giao diện trang, gọn trên điện thoại.

## File sửa

| File | Dòng | Nhiệm vụ |
|---|---|---|
| server/app/models.py | 24 | Thêm cột `email_notify` (nhận email nhắc lịch, mặc định bật) |
| server/app/main.py | 30 | Import `reminders` trước `create_all` để tạo 2 bảng mới |
| server/app/main.py | 35 | Cho `/api/cron/send-due` qua cổng đăng nhập (tự kiểm tra khóa) |
| server/app/main.py | 90 | Migrate: thêm cột `users.email_notify` cho database cũ |
| server/app/main.py | 126–130 | Khởi động vòng lặp nền gửi mail (tắt bằng `REMINDER_LOOP=0`) |
| server/app/main.py | 134 | Trả `emailNotify` trong thông tin người dùng |
| server/app/main.py | 264 | Xóa khóa học thì xóa lịch gửi mail của khóa |
| server/app/main.py | 280 | Gắn router `/api/reminders` |
| server/app/main.py | 415, 418 | Hồ sơ: cho sửa `emailNotify` |
| web/src/types/domain.ts | 15 | Thêm `emailNotify` vào `User` |
| web/src/services/api.ts | 40 | `ProfilePatch` có `emailNotify` |
| web/src/pages/Profile.tsx | 12–13, 91–92 | Ô "Nhận email nhắc lịch học, hạn nộp bài và nhắc học" |
| web/src/layout/nav.ts | 8, 51 | Mục menu "Lịch & gửi mail" (nhóm Tương tác, chỉ giảng viên) |
| web/src/App.tsx | 32, 64 | Đường dẫn `/lich-gui-mail` (chỉ giảng viên) |
| render.yaml | 19–32 | Biến môi trường gửi mail: `GMAIL_SCRIPT_URL`, `GMAIL_SCRIPT_SECRET`, `MAIL_FROM_NAME`, `MAIL_DAILY_LIMIT=100`, `APP_URL`, `CRON_SECRET` (để trống được) |
| server/.env.example | 24–44 | Giải thích các biến gửi mail |

## Đã kiểm thử
- Gmail qua Apps Script (giả lập script trả 302 rồi JSON như Google): gửi được, sai khóa bí mật báo lỗi rõ ràng.
- Server (giả lập Brevo): đặt lịch tương lai → cron chưa gửi; "Gửi ngay" → gửi đúng 2 học viên có email, bỏ học viên tắt nhận mail; gọi cron lần 2 không gửi trùng; chạm hạn mức (đặt 2/ngày) → lịch ở trạng thái "Đang gửi" kèm lời nhắn; sai khóa cron → 403; học viên gọi API lịch → 403; giờ gửi ở quá khứ → 400; thông báo trong web đến đúng học viên.
- Web: `tsc` và `vite build` qua; chụp màn hình trang ở 1280px và 390px (không tràn ngang).
- Chưa thử gửi thật (cần Viet tạo script và đặt biến trên Render).

## Còn mở
- Chưa có ghi danh khóa học nên lịch gửi cho **tất cả học viên**. Khi có ghi danh, sửa danh sách người nhận trong `process_due()` (dòng ~143).
- Chưa có lịch lặp lại (ví dụ mỗi thứ Hai).

---

## Cập nhật 2026-11-25 tối: chọn người nhận + ô nhập email

Viet muốn: gửi cho **tất cả học viên** hoặc **tích chọn vài học viên**, và có **ô gõ thêm email** (người chưa có tài khoản).

| File | Dòng | Nhiệm vụ |
|---|---|---|
| server/app/reminders.py | 34–35 | `MAX_EXTRA = 200` email nhập tay mỗi lịch; mẫu kiểm tra email |
| server/app/reminders.py | 62–65 | Cột mới: `audience` (`tat-ca` / `chon`), `learner_ids` (học viên được chọn), `extra_emails` (email gõ tay) |
| server/app/reminders.py | 154–158 | `process_due()`: "Chọn học viên" thì thông báo trong web + mail chỉ tới người được chọn |
| server/app/reminders.py | 166–178 | Lập danh sách người nhận: học viên (bỏ người chưa có email/tắt nhận mail) + email gõ tay (luôn gửi). Trùng email chỉ gửi 1 lần. Email gõ tay ghi log với khóa `email:<địa chỉ>` để không gửi trùng |
| server/app/reminders.py | 243–254 | `clean_emails()`: tách theo dòng/dấu phẩy/chấm phẩy, chữ thường, kiểm tra hợp lệ, bỏ trùng |
| server/app/reminders.py | 288–296 | Kiểm tra khi lưu: chỉ nhận mã học viên có thật; "Chọn học viên" mà không chọn ai và không có email thì báo lỗi |
| server/app/reminders.py | 308–313 | GET `/api/reminders/learners` (chỉ giảng viên): tên, lớp, có email / đang nhận mail. **Không trả địa chỉ email** |
| server/app/main.py | 101 | Migrate: thêm 3 cột cho bảng `email_reminders` đã có trên Supabase |
| web/src/services/api-reminders.ts | 14–18, 28 | Kiểu `Audience`, `LearnerOption`, hàm `learners()` |
| web/src/pages/Reminders.tsx | 30–85 | Khối "Gửi tới": nút Tất cả / Chọn học viên, ô tìm, Chọn hết / Bỏ chọn, danh sách tích chọn (gắn nhãn "chưa có email", "tắt nhận mail"), ô "Gửi thêm tới email" báo ngay email sai |
| web/src/pages/Reminders.tsx | 118–120 | Không cho lưu khi có email sai hoặc chọn học viên mà để trống |
| web/src/pages/Reminders.tsx | 216 | Danh sách lịch ghi rõ gửi cho ai, ví dụ "2 học viên + 1 email" |
| web/src/styles/reminders.css | 19–27 | Giao diện khối "Gửi tới" |

Đã kiểm thử: chọn 1 học viên + 3 email (1 email trùng học viên) → gửi đúng 3 mail; "Tất cả" + 2 email (1 trùng) → 4 mail; mã học viên giả và mã giảng viên bị bỏ; email sai báo lỗi; học viên gọi `/api/reminders/learners` bị 403; database tạo bằng bản trước vẫn chạy (lịch cũ hiểu là "Tất cả"). `tsc`, `vite build` qua; màn 390px không tràn ngang.
