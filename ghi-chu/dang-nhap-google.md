# Đăng nhập / đăng ký bằng Google (2026-11-28)

Nhánh `dang-nhap-google`. Mục 1 danh sách ĐIỀU CHỈNH. Theo mẫu Viet gửi: giữ ô tài khoản + mật khẩu, bên dưới "HOẶC" rồi nút "Đăng nhập bằng Google".

## Cách chạy
- **Đăng nhập**: bấm nút Google, chọn tài khoản Google. Đã có tài khoản thì vào luôn. Chưa có thì báo "chưa đăng ký, hãy bấm Đăng ký".
- **Không còn trang Đăng ký** (Viet yêu cầu 2026-11-28). Người mới bấm Google lần đầu thì tài khoản được tạo luôn (mặc định học viên, tên và email lấy từ Google) và vào thẳng web. Ngay lần đầu hiện hộp "Bạn dùng web với vai trò nào?" để chọn Học viên hoặc Giảng viên (giảng viên chọn học vị), chỉ chọn được một lần. Dưới nút Google có dòng ghi đăng nhập là đồng ý Điều khoản và bản quyền Thân Đức Việt. `/dang-ky` tự chuyển về `/dang-nhap`.
- Hộp chọn vai trò gọi `POST /api/auth/choose-role`: chỉ cho tài khoản tạo bằng Google, trong 24 giờ đầu, chưa có khóa học hoặc câu hỏi; tài khoản mật khẩu hoặc quá hạn bị 403.
- **Tài khoản cũ** (đăng ký bằng SĐT) có cùng email: lần đầu bấm Google sẽ tự nối, sau đó vào bằng Google hay mật khẩu đều được.
- Tài khoản thử (0900000001… mật khẩu 123456) vẫn dùng như cũ.
- Server chưa có `GOOGLE_CLIENT_ID`: nút vẫn hiện nhưng bấm thì báo "chưa bật", mọi thứ khác chạy bình thường.

## An toàn
Server không tin trình duyệt: gửi mã Google lên `oauth2.googleapis.com/tokeninfo` để kiểm tra; yêu cầu đúng Client ID của mình (aud), đúng nhà phát hành, email đã xác minh, chưa hết hạn. Lưu `google_sub` (mã tài khoản Google) để nhận ra người dùng, không lưu mật khẩu Google.

## Cấu hình (Viet làm một lần)
1. Google Cloud Console > APIs & Services > Credentials > Create credentials > OAuth client ID > loại **Web application** (lần đầu phải điền OAuth consent screen: tên app, email hỗ trợ, chọn External).
2. Authorized JavaScript origins: địa chỉ web trên Render (https://…onrender.com) và `http://localhost:5173` để chạy trên máy.
3. Chép **Client ID** (dạng …apps.googleusercontent.com), thêm vào Render > Environment: `GOOGLE_CLIENT_ID`. Client ID không phải bí mật; KHÔNG cần Client secret.

## File và nhiệm vụ
| File | Nhiệm vụ |
|---|---|
| server/app/google_auth.py (mới) | `GET /api/auth/config` (trả Client ID), `POST /api/auth/google` (kiểm tra mã, đăng nhập, đăng ký, nối tài khoản cũ theo email) |
| server/app/models.py (User) | Cột `google_sub` |
| server/app/main.py dòng 30, 39, 104, 315 | import, đường dẫn công khai, thêm cột cho database cũ, gắn router |
| web/src/components/GoogleButton.tsx (mới) | Tải Google Identity Services, vẽ nút Google; chưa cấu hình thì hiện nút giữ chỗ |
| web/src/pages/Login.tsx | "HOẶC" + nút Đăng nhập bằng Google |
| web/src/pages/Register.tsx | ĐÃ XÓA; web/src/App.tsx chuyển /dang-ky về /dang-nhap; Terms.tsx quay lại đăng nhập |
| web/src/components/RoleWelcome.tsx (mới), layout/AppShell.tsx | Hộp chọn vai trò lần đầu |
| web/src/assets/auth-bg.jpg | Ảnh nền đăng nhập nhân đôi độ phân giải (3342x1882) và làm nét nhẹ, đỡ mờ trên màn hình lớn |
| web/src/services/api.ts, store/AppStore.tsx | `api.authConfig`, `api.google`, `loginGoogle` |
| web/src/styles/components.css (cuối) | Dòng "HOẶC", nút Google |

## Đã kiểm tra
Kiểm thử server với Google giả (thêm: người mới tự vào, chọn vai trò giảng viên, tài khoản mật khẩu bị chặn đổi vai trò): mã sai/sai aud/email chưa xác minh/hết hạn đều 401; chưa đăng ký 404; thiếu điều khoản hoặc vai trò 400; đăng ký học viên và giảng viên (học vị) được; đăng nhập lại đúng tài khoản; nối tài khoản SĐT cùng email và mật khẩu cũ vẫn dùng được. Trình duyệt: trang đăng nhập, đăng ký ở 1366px và 390px không tràn ngang; đăng nhập mật khẩu vẫn chạy. Chưa thử Google thật (cần Client ID).

## Về ảnh nền bị mờ
Ảnh gốc chỉ 1671x941 và nén mạnh nên chữ và hình nhỏ bị mềm khi màn hình lớn. Đã phóng 2 lần bằng thuật toán Lanczos kèm làm nét nhẹ (hiện nét hơn một chút, vẫn không thể thêm chi tiết). Muốn thật sự nét: gửi lại file ảnh gốc từ nơi thiết kế (khuyến nghị rộng từ 2560px, PNG hoặc JPG chất lượng cao), mình thay vào `web/src/assets/auth-bg.jpg`.
