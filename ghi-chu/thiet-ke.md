# Ghi chú thay đổi – agent thiet-ke (giao diện, menu, điện thoại)

## File mới
- `web/src/layout/nav.ts` (cả file): cấu hình menu dạng mảng. `TEACHER_NAV` / `LEARNER_NAV` gồm mục đơn và nhóm. Muốn thêm mục thì thêm một dòng vào `items` của nhóm. `badge` hiện số (câu hỏi chờ / thông báo chưa đọc). `to` có thể là hàm (ví dụ "Học tiếp" tính buổi học đầu tiên đã đăng). `widget: 'study'` gắn khối Bàn học nhóm.
- `web/src/layout/drawer.ts` (cả file): context giữ trạng thái mở/đóng ngăn kéo menu trên điện thoại.

## File sửa
- `web/src/layout/Sidebar.tsx` (cả file, viết lại): vẽ menu theo nav.ts. Nhóm bấm để xổ/thu, có `aria-expanded` và `aria-controls`, dùng được Enter/Space. Trạng thái mở/đóng lưu ở localStorage `mooc-nav-open` (có try/catch). Nhóm chứa trang đang mở tự mở. Nhóm đang thu gọn thì hiện tổng số chưa đọc. Đánh dấu mục hiện tại bằng `aria-current="page"`. Có nút X để đóng ngăn kéo. Nhóm không còn mục nào thì ẩn.
- `web/src/layout/AppShell.tsx` (dòng 1–40): giữ trạng thái ngăn kéo. Đóng ngăn kéo khi đổi trang, bấm Esc hoặc bấm lớp phủ. Khi ngăn kéo mở thì khóa cuộn nền. Thêm link "Bỏ qua menu, tới nội dung".
- `web/src/layout/PageFrame.tsx`:
  - dòng 6 và 22: dùng useDrawer.
  - dòng 23–25: đặt tiêu đề tab trình duyệt theo mục cuối của breadcrumb.
  - dòng 31: nút ☰ để mở menu (chỉ hiện dưới 900px).
  - dòng 32, 42, 61: thêm `aria-label` / `aria-expanded` cho breadcrumb, chuông và menu tài khoản.
  - dòng 74: vùng nội dung đổi thành `<main id="noi-dung">`.
- `web/src/styles/components.css`:
  - dòng ~11–12: nhãn và biểu tượng menu sáng hơn để đạt tương phản.
  - dòng ~27–50: CSS cho nhóm menu (nút nhóm, mũi tên xoay, danh sách con, khối học nhóm nằm trong nhóm), nút đóng ngăn kéo, nút ☰, skip-link.
  - dòng ~52 và ~375: chữ chân thanh bên sáng hơn (đạt AA).
  - dòng 82–83: nút chính màu đậm hơn để chữ trắng đạt 4.5:1.
  - dòng 101: `.grid > * { min-width: 0 }` để nội dung (ví dụ bảng) không đẩy lưới rộng quá màn hình.
  - dòng 155–156: placeholder đậm hơn; viền focus của ô nhập đậm hơn.
  - dòng ~339–368 (khối `@media (max-width: 900px)`): thanh bên thành ngăn kéo trượt. Lưới `.grid` (kể cả lưới đặt inline ở Player, LessonEditor, Recording, QualityCheck) xếp thành 1 cột bằng `!important`. Nút và ô nhập cao ít nhất 40px. Tab và toolbar không tràn ngang.
  - dòng 369: trên màn hình dưới 700px, thanh tua của trình phát nằm trên một hàng riêng.
  - dòng 370–372: lớp phủ của ngăn kéo; class khóa cuộn nền.
- `web/src/styles/base.css` (dòng 12–13): viền focus 3px màu teal-700 (tương phản ≥ 3:1). Trên nền tối thì dùng màu cyan.
- `web/src/styles/tokens.css` (dòng 34): `--ok` đậm hơn để nhãn "Đã xuất bản" đạt AA.
- `web/src/styles/study.css`:
  - dòng 29: nút chính trong thanh bên đậm hơn.
  - dòng 234: số đỏ trên chuông đổi sang #dc2626 để đạt AA.
