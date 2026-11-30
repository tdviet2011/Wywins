# Chỉnh giao diện: chữ to và đen hơn, một font, ô gọn, menu trái to (2026-11-28)

Nhánh `giao-dien-chu-to`. Làm theo góp ý của Viet (mục 5 danh sách ĐIỀU CHỈNH).

| Góp ý | Đã làm | File / dòng |
|---|---|---|
| Font to lên xíu | Mọi cỡ chữ ≤17px trong CSS tăng 1px (209 chỗ), cỡ chữ ghi trong TSX tăng 1px (8 chỗ); chữ thân trang 14 → 15px. Tiêu đề lớn giữ nguyên | web/src/styles/*.css, base.css dòng 3; Home.tsx, LessonEditor.tsx, Player.tsx, Recording.tsx, StudyTogether.tsx |
| Thống nhất 1 font | Bỏ JetBrains Mono, mọi chữ (kể cả số, mốc giờ, đường dẫn) dùng Be Vietnam Pro; số vẫn đều cột nhờ tabular-nums | tokens.css `--font-mono`, tech-pages.css `--tp-mono-font`, main.tsx (bỏ import jetbrains-mono) |
| Ô vừa với nội dung | Ô nhập ở biểu mẫu hai/ba cột tối đa 380/300px, không kéo hết màn hình; giảm khoảng đệm thẻ, hàng bảng, trang | ui-polish.css (mục "Khoảng trống gọn hơn", "Biểu mẫu", "Bảng") |
| Chữ đen, không xám mờ | `--text-2` #3a4d64 → #1c2a3a, `--text-3` #5b6e85 → #3a4a5c; chữ phụ, tiêu đề cột bảng dùng màu đậm hơn | tokens.css dòng 25-26, ui-polish.css |
| Menu trái to hơn | Rộng 248 → 284px, chữ menu 14 → 16px, biểu tượng 20px, ô bấm cao hơn | tokens.css `--sidebar-w`, ui-polish.css mục "Menu trái" |
| Thêm | Thanh tua video nằm riêng một hàng, rộng hết khung (menu rộng hơn làm thanh tua bị hẹp) | ui-polish.css cuối file |

Toàn bộ quy tắc mới gom ở `web/src/styles/ui-polish.css` (nạp cuối trong main.tsx), muốn hoàn tác chỉ cần bỏ dòng import đó và hai biến màu trong tokens.css.

## Đã kiểm tra
Chụp trước/sau 9 trang (Trang chủ, Khóa học, Hồ sơ, Câu hỏi, Soạn bài, Trình phát, Tin nhắn) ở 1366px và điện thoại 390px: không tràn ngang. `tsc --noEmit` sạch.
