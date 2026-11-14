# Đưa web lên mạng cố định (không cần bật máy)

Web chạy trên **Render** (miễn phí), dữ liệu và tệp tải lên nằm ở **Supabase** (miễn phí), mã nguồn để trên **GitHub**.
Người dùng vào bằng một đường link cố định dạng `https://mooc-tro-ly-gv.onrender.com`.

Giới hạn của gói miễn phí: Render "ngủ" sau 15 phút không ai vào, người vào đầu tiên chờ khoảng 1 phút.
Supabase tạm dừng dự án nếu 1 tuần không dùng (vào dashboard bấm Restore là chạy lại).

## Bước 1. Supabase (database và nơi lưu tệp)
1. Vào https://supabase.com, đăng nhập, bấm **New project**. Đặt tên, tạo **mật khẩu database** (ghi lại), chọn vùng gần Việt Nam (Singapore).
2. Bấm nút **Connect** ở đầu trang, chọn **Session pooler**, chép chuỗi `postgresql://...` và thay `[YOUR-PASSWORD]` bằng mật khẩu ở trên. Đây là `DATABASE_URL`.
3. Vào **Project Settings → API Keys** (hoặc API), chép:
   - **Project URL** (dạng `https://xxxx.supabase.co`) là `SUPABASE_URL`.
   - Khóa **service_role** (còn gọi secret key) là `SUPABASE_SERVICE_KEY`. Khóa này rất quan trọng, không đăng ở đâu công khai.
4. Không cần chạy file SQL: lần đầu server khởi động nó tự tạo bảng, và tự tạo kho tệp `mooc-files`. File `database-supabase/mooc-schema-v4.sql` chỉ dùng nếu muốn tạo bảng bằng tay.

## Bước 2. GitHub
Mã nguồn đã được đẩy lên repository private của Viet. Nếu tự làm: tạo repository trống, rồi đẩy thư mục `MOOC-Tro-ly-GV` lên (Dockerfile nằm ở thư mục gốc của repository).

## Bước 3. Render
1. Vào https://render.com, đăng nhập bằng GitHub, cho phép Render đọc repository `mooc-tro-ly-gv`.
2. Bấm **New → Web Service**, chọn repository đó. Render tự nhận Dockerfile. Chọn **Instance type: Free**.
3. Mục **Environment Variables**, thêm:
   - `DATABASE_URL` = chuỗi Session pooler ở bước 1.
   - `SUPABASE_URL` = Project URL.
   - `SUPABASE_SERVICE_KEY` = khóa service_role.
   - `SUPABASE_BUCKET` = `mooc-files`
   - `SEED_DEMO_USERS` = `0` (không tạo tài khoản mẫu)
4. Bấm **Create Web Service**. Lần build đầu mất khoảng 5 đến 10 phút. Khi báo **Live**, bấm link ở đầu trang để mở web.

## Bước 4. Dùng thử
1. Mở link, bấm **Đăng ký**, chọn **Giảng viên**, tạo tài khoản của Viet, rồi hoàn thiện hồ sơ.
2. Tạo khóa học, tải tài liệu, thử gợi ý slide.
3. Gửi link cho học viên. Họ tự đăng ký tài khoản học viên.

## Khi sửa code về sau
Đẩy code mới lên GitHub, Render tự build và cập nhật lại.

## Lưu ý an toàn
- Ai có link cũng đăng ký được tài khoản. Đăng ký giảng viên đang mở cho mọi người: nếu chỉ muốn một số người làm giảng viên thì báo mình để thêm bước duyệt.
- Không đưa khóa `service_role` và mật khẩu database vào code hay chat công khai. Chỉ nhập trên trang Render.
- Gói miễn phí không có sao lưu tự động. Dữ liệu quan trọng nên xuất sao lưu định kỳ ở Supabase.
