# Hướng dẫn bật gửi email cho học viên (gửi bằng Gmail của bạn, miễn phí)

Chi phí: **0 đồng**. Không cần số điện thoại, không cần tên miền. Web gửi mail qua một đoạn Google Apps Script chạy bằng chính tài khoản Gmail của bạn. Gmail thường gửi được khoảng **100 người nhận/ngày**; vượt thì phần còn lại tự gửi vào hôm sau. Mail đã gửi nằm trong mục "Đã gửi" của Gmail.

Chưa làm các bước dưới đây thì tính năng vẫn chạy, nhưng học viên chỉ nhận thông báo trong web.

Nên dùng một Gmail riêng cho lớp/web (ví dụ moocraft.thongbao@gmail.com) thay vì Gmail cá nhân.

## Bước 1. Tạo script gửi mail (khoảng 5 phút)
1. Đăng nhập Gmail sẽ dùng để gửi, vào https://script.google.com → **Dự án mới** (New project).
2. Xóa hết nội dung có sẵn, dán toàn bộ nội dung file `server/gmail-apps-script.gs` trong repo.
3. Ở dòng `const SECRET = '...'`, đổi thành một chuỗi bí mật dài của riêng bạn (30–40 chữ và số gõ bừa). Ghi nhớ chuỗi này cho Bước 2.
4. Bấm biểu tượng lưu (Ctrl+S), đặt tên dự án, ví dụ "MOOC gui mail".
5. Bấm **Triển khai (Deploy) → Tùy chọn triển khai mới (New deployment)** → bánh răng → chọn **Ứng dụng web (Web app)**:
   - Thực thi với tư cách (Execute as): **Tôi (Me)**
   - Người có quyền truy cập (Who has access): **Bất kỳ ai (Anyone)**
6. Bấm **Triển khai**. Google hỏi cấp quyền: chọn tài khoản → nếu thấy "Google chưa xác minh ứng dụng này" thì bấm **Nâng cao (Advanced) → Đi tới ... (không an toàn)** → **Cho phép**. Đây là script của chính bạn nên an toàn.
7. Sao chép **URL ứng dụng web** (kết thúc bằng `/exec`). Mở thử URL đó trên trình duyệt: thấy `"ok":true` là script đã chạy.

Không gửi URL và chuỗi bí mật vào chat hay đưa lên GitHub.

## Bước 2. Đặt biến trên Render
Render → dịch vụ `mooc-tro-ly-gv` → **Environment** → **Add Environment Variable**:

| Tên | Giá trị |
|---|---|
| `GMAIL_SCRIPT_URL` | URL `/exec` ở Bước 1.7 |
| `GMAIL_SCRIPT_SECRET` | chuỗi bí mật ở Bước 1.3 (giống hệt) |
| `MAIL_FROM_NAME` | MOOC Trợ lý Giảng viên |
| `APP_URL` | địa chỉ web, ví dụ `https://mooc-tro-ly-gv.onrender.com` |

Bấm **Save Changes**. Render tự khởi động lại.

Kiểm tra: đăng nhập tài khoản giảng viên → menu **Tương tác → Lịch & gửi mail**. Khung trên cùng phải ghi "Gửi mail đang bật". Bấm **Gửi thử cho tôi** (hồ sơ giảng viên cần có email).

## Sửa script về sau
Sửa code trong script xong phải **Triển khai → Quản lý triển khai → sửa (bút chì) → Phiên bản: Phiên bản mới → Triển khai** thì mới có hiệu lực. Cách này giữ nguyên URL. Nếu tạo "Tùy chọn triển khai mới" thì URL đổi, phải cập nhật lại `GMAIL_SCRIPT_URL` trên Render.

## Lưu ý về giờ gửi
Render gói free ngủ khi khoảng 15 phút không ai vào web. Lúc ngủ, server không kiểm tra lịch, nên mail đến giờ sẽ được gửi khi có người mở web lần kế tiếp (lịch trễ quá 24 giờ thì bỏ qua). Sau này muốn gửi đúng giờ tuyệt đối: đặt thêm biến `CRON_SECRET` trên Render và dùng một dịch vụ hẹn giờ miễn phí (ví dụ cron-job.org) gọi `POST <APP_URL>/api/cron/send-due` với header `X-Cron-Key: <CRON_SECRET>` mỗi 10–30 phút.

## Cách dùng
- Giảng viên: **Lịch & gửi mail** → chọn loại (Lịch học / Hạn nộp / Nhắc học), tiêu đề, giờ, khi nào gửi (gửi ngay, trước 1 giờ, trước 1 ngày...) → **Đặt lịch**.
- Học viên: email lấy từ lúc đăng ký. Muốn tắt: **Hồ sơ của tôi** → bỏ chọn "Nhận email nhắc lịch".
- Server đang thức thì mail đi trong vòng 1 phút sau giờ gửi; server đang ngủ thì đi khi có người mở web.

## Muốn đổi dịch vụ khác
Chỉ đổi biến môi trường, không sửa code (xem `server/.env.example`). Code còn hỗ trợ Brevo API (`BREVO_API_KEY` + `MAIL_FROM`, 300 mail/ngày nhưng phải xác minh số điện thoại) và SMTP chung (chỉ khi chạy trên máy, vì Render free chặn SMTP). Khi có `GMAIL_SCRIPT_URL` thì web ưu tiên gửi bằng Gmail.
