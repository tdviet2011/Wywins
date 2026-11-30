# Đổi ảnh nền trang đăng nhập (2026-11-28)

- **Việc:** thay ảnh nền trang /dang-nhap bằng ảnh MOOCraft AI mới (có logo WyWins góc phải trên).
- **File:** `web/src/assets/auth-bg.jpg` (ảnh gốc 1671x941, phóng 2x bằng Lanczos + làm nét nhẹ, ~350KB). CSS gọi ảnh ở `web/src/styles/components.css` (khối `.auth`, ~dòng 423), không sửa.
- **Lưu ý:** màn hình thấp (dưới khoảng 800px cao) thì khung đăng nhập che logo WyWins; màn 1080p thì logo hiện phía trên khung.
- **Ảnh gốc độ phân giải cao hơn** (từ 2560px) sẽ nét hơn nếu có.
