# Rà soát bảo mật khâu đăng nhập (24/11/2026)

## Thay đổi

| File, dòng | Nhiệm vụ |
| --- | --- |
| `server/app/main.py` dòng 60-67 (`DEFAULT_USERS`) | Thêm 4 tài khoản thử: giảng viên 0900000003; học viên 0900000004, 0900000005, 0900000006. Mật khẩu 123456. Chỉ có khi chạy trên máy với `SEED_DEMO_USERS=1`. |
| `server/app/main.py` dòng 125 | Nếu SĐT của tài khoản thử đã có người dùng thật, bỏ qua thay vì làm server lỗi khi khởi động. |
| `web/src/pages/Login.tsx` dòng 41 | Ghi chú dưới form đăng nhập liệt kê các tài khoản thử (chỉ hiện ở bản chạy trên máy). |
| `server/app/main.py` dòng 77-78, 381-385 | Tài khoản không tồn tại vẫn băm mật khẩu một lần, để thời gian phản hồi không lộ SĐT, email nào có thật. |
| `server/app/main.py` dòng 77, 324, 385 | Mật khẩu tối đa 128 ký tự ở đăng ký và đăng nhập, tránh bị gửi chuỗi khổng lồ. |
| `server/app/main.py` dòng 464-471 | Đổi mật khẩu cũng bị giới hạn 8 lần nhập sai mỗi 10 phút, tránh dò mật khẩu cũ bằng token bị lộ. Mật khẩu mới tối đa 128 ký tự. |

## Đã kiểm tra và đạt
- Mật khẩu băm PBKDF2-SHA256, 200.000 vòng, muối ngẫu nhiên riêng từng tài khoản; so sánh bằng `hmac.compare_digest`.
- Token phiên sinh bằng `secrets.token_urlsafe(32)`, hết hạn sau 30 ngày; đăng xuất xóa phiên; đổi mật khẩu đăng xuất các máy khác.
- Mọi API `/api/*` đều cần token, trừ đăng ký, đăng nhập và health. Không token hoặc token giả trả 401.
- Đăng nhập sai báo chung một câu cho cả "sai tài khoản" và "sai mật khẩu".
- Khóa 10 phút sau 8 lần sai (trả 429, kể cả khi nhập đúng trong lúc khóa).
- Truy vấn dùng SQLAlchemy có tham số, không ghép chuỗi SQL.
- `render.yaml` đặt `SEED_DEMO_USERS=0`: bản online không có tài khoản thử.

## Còn lại, cần quyết định
- Ai cũng tự đăng ký làm giảng viên được (cần admin duyệt).
- Chưa có quên mật khẩu; mật khẩu tối thiểu 6 ký tự, chưa chặn mật khẩu quá dễ đoán.
- Khóa theo tài khoản: người lạ có thể cố tình nhập sai 8 lần để khóa tài khoản người khác 10 phút. Chưa giới hạn theo địa chỉ IP.
- Bộ đếm sai nằm trong bộ nhớ: server khởi động lại thì đếm lại từ đầu.
- Token lưu dạng chữ thường trong database và trong localStorage của trình duyệt; một số liên kết (nghe bản thu, tải tệp) mang `?token=` trên địa chỉ.
- Đăng ký báo "SĐT/email đã có tài khoản", nên người ngoài dò được SĐT nào đã đăng ký.
