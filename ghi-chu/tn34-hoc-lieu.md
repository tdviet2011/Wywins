# Ghi chú thay đổi – tn34-hoc-lieu (Tính năng 4: cập nhật giáo trình, rà soát học liệu · Tính năng 3: thông báo cập nhật học liệu)

## File mới

### server/app/revise.py (model + router + "AI" rule-based)
- Dòng 1–11: mô tả module.
- Dòng 33–44 `DocVersion`: bảng `doc_versions`, lưu các phiên bản CŨ của tài liệu (v1, v2...). Bản hiện hành vẫn là dòng `documents` (giữ id để các buổi trỏ đúng).
- Dòng 47–60 `Revision`: bảng `revisions`, một lần rà soát sau khi thay tài liệu, `items` là danh sách đề xuất kèm trạng thái (cho / duyet / bo-qua).
- Dòng 63–71 `LiveChange`: bảng `live_changes`, mô tả thay đổi giữa bản live cũ và mới của buổi (ghi lúc đăng lại).
- Ba bảng đều MỚI nên `create_all` tự tạo, không cần thêm vào `migrate()`.
- Dòng 78–116: tách từ, ghép lại câu, đo độ trùng (`covered`), tách câu theo trang/mục, đọc chữ tài liệu (`doc_units` dùng lại `slides.extract_units` như suggest_slides).
- Dòng 118–135 `changed_pairs`: so hai bản theo câu, lấy cặp câu cũ → câu mới ở đoạn bị viết lại.
- Dòng 138–162 `word_edits`: chỗ sửa ở mức từ giữa câu cũ và câu mới (gộp chỗ sửa cách nhau 1 từ).
- Dòng 165–190 `apply_edits`: áp chỗ sửa đó vào câu của slide / lời giảng / câu hỏi.
- Dòng 193–204 `align_rewrite`: khi bản cũ không có tệp (dữ liệu mẫu), đối chiếu thẳng với câu gần nhất của bản mới, chỉ lấy chỗ THAY từ ở giữa câu.
- Dòng 212–236: liệt kê mọi chỗ chữ trong buổi (`_fields`), kiểm tra buổi có dẫn nguồn tài liệu (`_cites`).
- Dòng 239–280 `propose_revisions`: HÀM "AI" ĐỀ XUẤT (luật đơn giản). Trả về đề xuất: buổi, loại, nội dung cũ, đề xuất mới, lý do, nguồn trang/mục. Sau này thay bằng mô hình thật.
- Dòng 283–293 `run_review`: đọc bản cũ + bản mới, chọn chế độ (so-sanh / doi-chieu), lưu `Revision`.
- Dòng 296–315: đọc / ghi giá trị một chỗ trong buổi (`set_value` gán list mới để SQLAlchemy biết cột JSON đổi).
- Dòng 322–351 `diff_live`: so bản live cũ và mới: slide sửa/thêm/bớt, câu hỏi đổi, đổi tên buổi.
- Dòng 354–364 `summarize`: câu "Buổi 03: đã sửa slide 05; đổi câu hỏi 2".
- Dòng 367–379 `after_publish`: gọi trong publish(); có thay đổi thì lưu `LiveChange` và tạo thông báo RIÊNG cho từng tài khoản học viên (user_id), link `/hoc/<khóa>/<buổi>?t=<giây>&sua=1`.
- Dòng 382–392: số phiên bản, chuyển bản ghi sang JSON.
- Dòng 395–409 `cleanup`: xóa phiên bản cũ (kèm tệp nếu không ai dùng), lần rà soát, mô tả cập nhật khi xóa khóa / tài liệu.
- Dòng 420–527 `build_router`: các API
  - `POST /api/documents/{did}/replace`: thay bằng bản mới (bản cũ sang doc_versions) rồi chạy rà soát.
  - `GET /api/documents/{did}/versions`, `GET /api/doc-versions`: danh sách phiên bản / bảng số phiên bản.
  - `GET /api/courses/{cid}/revisions`: các lần rà soát của khóa.
  - `POST /api/revisions/{rid}/items/{iid}/apply`, `/apply-many`, `/items/{iid}/skip`: duyệt (có thể đã sửa tay), duyệt nhiều, bỏ qua. Duyệt chỉ sửa bản nháp; buổi đã đăng về "Bản nháp", học viên vẫn xem `live` cũ (giống patch_lesson). Nội dung đã đổi sau rà soát thì báo 409.
  - `GET /api/lessons/{lid}/live-changes`: mô tả cập nhật cho trình phát (học viên chỉ xem buổi đã đăng của khóa đã xuất bản).

### web/src/services/api-revise.ts (50 dòng)
- Kiểu dữ liệu `ReviseItem`, `Revision`, `LiveChange` và các hàm gọi API ở trên.

### web/src/components/DocVersionTools.tsx (52 dòng)
- `useDocVersions`: lấy số phiên bản các tài liệu.
- `DocVersionTools`: nhãn "v1 → v2" + nút "Thay bằng bản mới" (hỏi xác nhận quyền sử dụng, tải tệp, chuyển tới màn rà soát).

### web/src/pages/ContentReview.tsx (165 dòng)
- Màn "Rà soát học liệu" `/khoa-hoc/:id/ra-soat`: thẻ "Giáo trình v1 → v2", nhãn "AI đề xuất · Giảng viên duyệt", tab Slide / Lời giảng / Câu hỏi, lọc buổi và trạng thái, cột "Nội dung cũ" (đỏ nhạt) và "Đề xuất mới" (xanh nhạt, sửa được), "Duyệt thay đổi", "Bỏ qua", "Chọn tất cả", "Duyệt tất cả đã chọn".
- Thẻ "Buổi đã sửa, chờ đăng lại": nút "Duyệt buổi & đăng lại" (đặt buổi Đã duyệt rồi gọi publish) — lúc này học viên mới thấy bản mới và nhận thông báo.

### web/src/components/LiveUpdates.tsx (69 dòng)
- `useLiveChanges`: lấy lần cập nhật gần nhất của buổi.
- `UpdatedTag`: nhãn "Đã cập nhật" trên slide đã sửa.
- `LiveUpdatesPanel`: khung "Thông báo cập nhật học liệu" (hiện khi URL có `sua=1` hoặc có lần cập nhật chưa xem — nhớ bằng localStorage), bấm mục để tua tới slide; mở từ thông báo thì tự tua theo CHỈ SỐ slide (đúng cả khi có bản thu làm giãn mốc giây).

### web/src/styles/revise.css (34 dòng)
- Kiểu riêng của màn rà soát, nhãn phiên bản, khung thông báo cập nhật (cột đôi thành một cột dưới 720px). Import ngay trong component, không sửa main.tsx.

## File sửa (thêm dòng, không sắp xếp lại)
- server/app/main.py
  - dòng 26: `from . import revise` (trước create_all để tạo bảng mới).
  - dòng 246: `delete_course_rows` gọi `revise.cleanup(course_ids=...)`.
  - dòng 259: `app.include_router(revise.build_router(...))`.
  - dòng 573: `delete_document` gọi `revise.cleanup(doc_ids=...)`.
  - dòng 677, 680: trong `publish`, giữ `old_live` rồi gọi `revise.after_publish` sau khi chụp bản live mới.
- web/src/services/api.ts dòng 16, 32, 33: export `req`, `body`, `form` để module mới dùng.
- web/src/App.tsx dòng 29, 59: import và route `khoa-hoc/:id/ra-soat` trong khối TeacherOnly.
- web/src/pages/CourseHub.tsx dòng 4, 64: nút "Rà soát học liệu" ở thẻ Tài liệu gốc.
- web/src/pages/CourseUpload.tsx dòng 3–5, 25, 69, 71: nút "Rà soát học liệu", cột phiên bản + "Thay bằng bản mới" trong bảng tài liệu của khóa.
- web/src/pages/Documents.tsx dòng 9, 22, 57: cột phiên bản + "Thay bằng bản mới" trong kho tài liệu.
- web/src/pages/Player.tsx dòng 13, 37, 80, 84: import, hook `useLiveChanges`, khung thông báo cập nhật, nhãn "Đã cập nhật" trên slide.
