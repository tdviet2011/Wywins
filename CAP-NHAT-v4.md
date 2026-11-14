# Cập nhật v4

- Đăng ký / đăng nhập thật bằng số điện thoại + mật khẩu (họ tên, ngày sinh). Tài khoản mẫu: 0900000001 (giảng viên), 0900000002 (học viên), mật khẩu 123456.
- Trang Hồ sơ giảng viên (ngành dạy, học vị, trường, chuyên môn...) và đổi mật khẩu.
- Trang chủ thay cho Tổng quan.
- Soạn bài: "Gợi ý slide từ tài liệu" (PDF/Word/PowerPoint), giảng viên chọn slide nào thì tạo slide đó; tải PowerPoint (.pptx).
- Khung bên trái: học viên mở bàn học nhóm, ngồi chung. Giảng viên chỉ thấy tổng số bàn.
- Cài thêm thư viện: chạy lại server\chay-server.bat (tự cài). Web không cần cài thêm.
- Database online (Supabase): xem database-supabase\mooc-schema-v4.sql, dùng khi cần lên mạng công khai.

## Thêm: bản chạy công khai
- Mọi thao tác trên server giờ bắt buộc đăng nhập; phân quyền giảng viên / học viên; giảng viên chỉ sửa khóa của mình.
- Tài khoản mẫu 0900000001 / 0900000002 chỉ có khi chạy trên máy (chay-server.bat tự bật), tắt trên server công khai.
- Tệp tải lên có thể lưu ở Supabase Storage (khi đặt SUPABASE_URL và SUPABASE_SERVICE_KEY).
- Dockerfile + render.yaml + HUONG-DAN-DANG-LEN-MANG.md để đưa web lên Render.
- Bản chạy trên máy: nếu đã chạy v4 trước đó, chạy lại chay-server.bat (tự cài thêm httpx).

## Thêm: giao diện khoa học và công nghệ
- Thanh bên navy với lưới mạch, logo nguyên tử, điểm nhấn xanh ngọc; đăng nhập và đăng ký hai cột; Trang chủ có khối chào, số liệu, tiến trình các bước; thẻ slide 16:9 trong Soạn bài.
- Font mới JetBrains Mono cho số liệu: chạy lại chay-web.bat (tự npm install nếu thiếu).
