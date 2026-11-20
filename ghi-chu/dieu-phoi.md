# Ghi chú điều phối và sửa lỗi sau khi gộp (20/11/2026)

Phần này ghi những thay đổi mình làm khi gộp 5 nhánh và sửa lỗi từ code review. Số dòng tính theo bản trên nhánh `nang-cap-v5`.

## Khung chung (trước khi chia việc)

| File, dòng | Nhiệm vụ |
| --- | --- |
| `web/src/components/lesson-tabs/index.tsx` (cả file) | Khung tab dưới trình phát. Mỗi tính năng thêm một dòng vào mảng `TABS`. |
| `web/src/components/lesson-tabs/index.tsx` dòng 42-46 | Đọc `?tab=<id>` trên URL để mở thẳng một tab, ví dụ `?tab=tham-do` từ thông báo thăm dò. |
| `web/src/pages/Player.tsx` (khối `LessonTabs`) | Phần "Hỏi đáp" cũ thành tab đầu tiên. |
| `web/src/services/api.ts` dòng 16, 32, 33 | Export `req`, `body`, `form` để file API của từng tính năng dùng chung. |
| `web/vite.config.ts` dòng 5-6 | Cổng server lấy từ biến `API_PORT` (mặc định 8000), để chạy nhiều bản thử cùng lúc. |

## Menu và trợ năng

| File, dòng | Nhiệm vụ |
| --- | --- |
| `web/src/layout/nav.ts` dòng 50 | Thêm mục "Thăm dò nhanh" vào nhóm "Tương tác" của giảng viên. |
| `web/src/layout/nav.ts` dòng 53, 72 | Thêm mục "Tổng kết học nhóm" vào nhóm "Học nhóm" của cả hai vai trò. |
| `web/src/pages/Player.tsx` dòng 95-96 | Nút Phát/Lùi có `aria-label` cho trình đọc màn hình. |
| `web/src/pages/Player.tsx` dòng 98 | Thanh tua có `role="slider"`; phím mũi tên trái/phải tua 5 giây. |
| `web/src/pages/CourseHub.tsx` dòng 30 | Nút thùng rác có tên "Xóa khóa học". |
| `server/app/polls.py` dòng 238 | Link thông báo thăm dò mở thẳng tab Thăm dò. |
| `.gitignore` | Bỏ qua thư mục `.claude/`. |

## Lỗi từ code review bản gộp

| # | Lỗi | File, dòng | Cách sửa |
| --- | --- | --- | --- |
| 1 | Bấm "Duyệt buổi & đăng lại" một buổi ở màn Rà soát thì mọi buổi đã duyệt khác cũng bị đăng theo. | `server/app/main.py` dòng 701-706; `web/src/services/api.ts` dòng 66; `web/src/pages/ContentReview.tsx` dòng 76 | `publish` nhận thêm `?only=id1,id2` và chỉ đăng các buổi này. Màn Rà soát gửi đúng một buổi. |
| 2 | Danh sách "Tổng kết của tôi" lấy 500 bản mới nhất của cả hệ thống rồi mới lọc, nên bản cũ của mình có thể biến mất. | `server/app/summaries.py` dòng 237-242 | Lọc trong SQL trước (bản mình tạo, hoặc bản đã chia sẻ có mình tham gia), rồi mới giới hạn 500. |
| 3 | Giảng viên xóa hoặc sắp lại slide/câu quiz thì sơ đồ kiến thức tua sai slide, mở sai câu luyện tập. | `server/app/concepts.py` dòng 229-252 (`remap`); `server/app/main.py` dòng 632-634 (`patch_lesson`) và dòng 97 (`snapshot`) | Khi slide/quiz đổi, dời chỉ số theo tên slide và id câu quiz; không tìm thấy thì bỏ liên kết. Lúc đăng, lọc lại chỉ số sai. |
| 4 | Áp đề xuất rà soát vào buổi đã duyệt hoặc đã thu âm vẫn giữ trạng thái đã duyệt, nên lần đăng sau đưa nội dung mới ra với bản thu cũ. | `server/app/revise.py` dòng 481 | Nội dung đổi thì buổi về "Bản nháp" để duyệt lại. |
| 5 | API thăm dò mặc định hiện tên người bỏ phiếu, trái với quy tắc riêng tư. | `server/app/polls.py` dòng 38, 63 | Mặc định ẩn tên. |
| 6 | Xóa tài liệu có thể xóa luôn tệp mà phiên bản cũ của tài liệu khác còn dùng. | `server/app/main.py` dòng 595-596 và 259-260 | Kiểm tra thêm bảng `doc_versions` trước khi xóa tệp. |
| 7 | Giới tính được kiểm tra sau khi cắt khoảng trắng nhưng lại lưu bản chưa cắt. | `server/app/main.py` dòng 430 | Cắt khoảng trắng trước rồi mới kiểm tra và lưu. |
| 8 | (Lỗi cũ) Thông báo mẫu gửi chung cho cả vai trò, nên một người đọc thì mọi người khác cũng thành "đã đọc". | `server/app/main.py` dòng 844-850 (`load_demo`) | Mỗi người nhận một bản riêng có `user_id`. |

Đã kiểm lại bằng API trên database mới:
- Xóa slide đầu thì `segIdx` của sơ đồ từ [1,2,3,4,4,4] thành [0,1,2,3,3,3].
- `?only=kt101-b1` chỉ đăng b1; b2 đã duyệt vẫn ở "Đã duyệt".
- Học viên nhận thông báo mẫu có id riêng `n1-hv1`.
- Thăm dò tạo không truyền `anonymous` thì là ẩn tên.
- Giới tính `" Nam "` được lưu là `Nam`.
