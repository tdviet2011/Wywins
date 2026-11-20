# Ghi chú kiểm thử và sửa lỗi logic (13/11/2026)

Đã chạy web + server trên máy local (SQLite, `SEED_DEMO_USERS=1`), dùng Playwright đăng nhập bằng hai tài khoản mẫu
(0900000001 giảng viên, 0900000002 học viên) và đi hết các trang, sau đó chạy trọn một luồng:
tạo khóa → tải giáo trình → tạo lộ trình → gợi ý slide → kiểm tra → duyệt → xuất bản → học viên hỏi tại mốc → giảng viên trả lời → học viên nhận thông báo.
Các bước AI là bản giả nên không tính là lỗi.

## Các lỗi đã sửa

### 1. Khóa đã xuất bản bị gỡ khỏi học viên mà không báo
- **Hiện tượng:** khóa đã xuất bản, giảng viên vào bước Duyệt bấm "Xác nhận và sang thu âm" (hoặc bước Tài liệu bấm "Tạo lộ trình") thì khóa đổi sang "Chờ duyệt"/"Đang soạn". Học viên mất khóa, trong khi các buổi vẫn ghi "Đã đăng".
- **Sửa:** `server/app/main.py`, hàm `patch_course`, dòng 463:
  `if c.status == "da-xuat-ban": data.pop("status")`
  Nhiệm vụ: khi khóa đã xuất bản thì bỏ qua yêu cầu đổi trạng thái từ các nút chuyển bước. Muốn gỡ khóa thì dùng nút "Hủy xuất bản" (hàm `unpublish`).

### 2. Bước soạn khóa học bị kéo lùi
- **Hiện tượng:** khóa đang ở bước Thu âm, bấm lại "Xác nhận lộ trình" thì bước lùi về Soạn bài, nút "Tiếp tục" trỏ sai và dấu tích ở thanh bước biến mất.
- **Sửa:** `server/app/main.py`
  - dòng 443, `STEP_ORDER`: danh sách thứ tự 7 bước (khớp `STEPS` trong `web/src/components/CourseStepper.tsx`).
  - dòng 464-467, trong `patch_course`: từ chối tên bước lạ, và nếu bước mới đứng trước bước hiện tại thì giữ nguyên bước hiện tại (bước chỉ tiến lên).

### 3. Học viên hỏi được ở buổi chưa đăng
- **Hiện tượng:** API nhận câu hỏi cho buổi chưa xuất bản (trạng thái "Bản nháp") của một khóa đã xuất bản.
- **Sửa:** `server/app/main.py`, hàm `ask`, dòng 676: thêm điều kiện `l.state != "da-dang"` → trả 404. Nhiệm vụ: học viên chỉ hỏi được ở buổi mà họ được xem.

### 4. Học viên vào được các trang của giảng viên
- **Hiện tượng:** học viên gõ thẳng `/khoa-hoc`, `/khoa-hoc/kt100`, `/tai-lieu`, `/video` vẫn thấy nút "Tạo khóa mới", "Hủy xuất bản", "Sửa thông tin", "Thu âm", khung tải tài liệu (bấm thì server báo lỗi 403).
- **Sửa:** `web/src/App.tsx`
  - dòng 26-30, hàm `TeacherOnly`: nếu người đăng nhập không phải giảng viên thì chuyển về Trang chủ.
  - dòng 41-54: bọc các đường `khoa-hoc/*`, `tai-lieu`, `video` trong `<Route element={<TeacherOnly />}>`.

### 5. Trang Câu hỏi của học viên có ô trả lời
- **Hiện tượng:** học viên mở `/hop-cau-hoi` thấy ô "Viết câu trả lời…" và nút "Gửi trả lời" (bấm thì lỗi 403).
- **Sửa:** `web/src/pages/QuestionInbox.tsx`
  - dòng 22, biến `learner`: biết người xem là học viên.
  - dòng 26: tiêu đề đổi thành "Câu hỏi của tôi" cho học viên.
  - dòng 58-61: chỉ hiện ô trả lời khi là giảng viên (`{!learner && ...}`).

### 6. Thoáng hiện "Không tìm thấy khóa học" khi tải lại trang
- **Hiện tượng:** mở thẳng hoặc F5 một trang khóa học (vd. `/khoa-hoc/kt101/duyet-2`) thì trong chớp mắt hiện "Không tìm thấy khóa học" rồi mới hiện nội dung.
- **Sửa:** `web/src/services/store/AppStore.tsx`, dòng 59: khi đã biết vai trò người dùng thì bật `loading` trước khi gọi `refresh()`. Trang hiện "Đang tải khóa học…" thay vì báo không tìm thấy.

### 7. Không đăng thêm được buổi mới duyệt sau khi đã xuất bản
- **Hiện tượng:** khóa đã xuất bản, giảng viên duyệt thêm một buổi, nhưng trang Xuất bản chỉ có "Xem như học viên" và "Hủy xuất bản", không có cách đưa buổi mới cho học viên.
- **Sửa:** `web/src/pages/Publish.tsx`
  - dòng 22, biến `waiting`: các buổi đã duyệt, có bài giảng, nhưng chưa đăng.
  - dòng 49: nút "Đăng thêm N buổi mới duyệt", gọi lại `api.publish` (server chỉ đăng các buổi đã duyệt, buổi cũ giữ nguyên ID clip).

## Đã kiểm tra lại sau khi sửa
- Học viên mở `/khoa-hoc`, `/khoa-hoc/kt100`, `/tai-lieu`, `/video`, `/khoa-hoc/kt100/soan-thao` đều được đưa về Trang chủ.
- Bấm lại "Xác nhận và sang thu âm" khi khóa đã xuất bản: khóa vẫn "Đã xuất bản", học viên vẫn thấy.
- Hỏi ở buổi chưa đăng: server trả "Không tìm thấy buổi học".
- Luồng đầy đủ tạo khóa → xuất bản → hỏi → trả lời → thông báo chạy được.
- Nút "Đăng thêm 1 buổi mới duyệt" đưa KT100 từ 8 lên 9 buổi.
- `npx tsc -b` không báo lỗi.

## Còn lại, chưa sửa (cần Việt quyết định)
1. ~~Sửa buổi đã đăng thì học viên thấy ngay~~: đã sửa ở mục 8 bên dưới (Viet chọn "Giữ bản cũ tới khi duyệt").
2. **Thông báo mẫu gửi cho mọi người.** Thông báo trong `seed_data.json` không gắn `user_id`, nên mọi học viên đều thấy "Giảng viên đã trả lời câu hỏi của bạn…". Ngoài ra `_clear_demo` xóa toàn bộ thông báo (cả thông báo bàn học nhóm) khi không còn khóa nào. Chỉ ảnh hưởng dữ liệu mẫu.
3. **Mốc thời gian câu hỏi không bị giới hạn.** Server nhận `timestampSec` lớn hơn độ dài buổi (vd. 999999). Trình phát tự chặn nên người dùng thường không gặp. Chưa chặn ở server vì bản thu thật có thể dài hơn thời lượng ước tính.
4. **Bàn học nhóm gắn được với khóa bất kỳ.** `study.py` hàm `create` chỉ kiểm tra khóa có tồn tại, chưa kiểm tra khóa đã xuất bản hoặc là khóa của mình.
5. Cảnh báo "React Router Future Flag" trong console là cảnh báo nâng cấp phiên bản, không phải lỗi.

## 8. Sửa buổi đã đăng: giữ bản cũ cho học viên tới khi duyệt lại (bổ sung 13/11/2026, theo lựa chọn của Viet)
- **Trước đây:** lưu một buổi "Đã đăng" thì nội dung mới lên thẳng cho học viên, không qua duyệt.
- **Bây giờ:** khi xuất bản, server chụp lại nội dung buổi (bản cho học viên). Giảng viên sửa thì buổi về "Bản nháp", học viên vẫn xem bản chụp cũ. Giảng viên duyệt lại (bước Duyệt) rồi bấm "Đăng N buổi mới duyệt" (bước Xuất bản) thì bản mới thay bản cũ.
- **Các dòng code:**
  - `server/app/models.py` dòng 87: cột mới `live` (JSON) trong bảng `lessons`, là bản học viên đang xem. Nếu trống thì học viên chưa thấy buổi này.
  - `server/app/main.py` dòng 81: `migrate()` tự thêm cột `live` vào database cũ (SQLite và Supabase).
  - dòng 87-89, `snapshot()`: chụp tiêu đề, slide, quiz, thời lượng, kết quả học tập, nguồn.
  - dòng 92-94, `backfill_live()`: database cũ có buổi "Đã đăng" thì lấy nội dung hiện tại làm bản cho học viên. Hàm chạy khi server khởi động (dòng 101) và khi nạp dữ liệu mẫu (dòng 770).
  - dòng 118-122, `s_lesson()`: học viên nhận nội dung từ `live`, giảng viên nhận bản đang sửa. Có thêm cờ `isLive` cho giao diện.
  - dòng 125: học viên chỉ thấy các buổi có `live`.
  - dòng 583-584, trong `patch_lesson`: nội dung buổi "Đã đăng" thay đổi thì trạng thái chuyển về "Bản nháp". Bấm lưu mà không đổi gì thì giữ nguyên trạng thái.
  - dòng 654, `publish`: cập nhật `live` bằng bản đã duyệt. Dòng 666, `unpublish`: xóa `live`.
  - dòng 634 (nghe bản thu) và dòng 697 (gửi câu hỏi): học viên được dùng khi buổi có `live`, kể cả lúc giảng viên đang sửa.
  - `web/src/types/domain.ts` dòng 89: thêm trường `isLive`.
  - `web/src/pages/LessonEditor.tsx` dòng 108-110: dòng nhắc cho giảng viên biết buổi đang hiện cho học viên, hoặc học viên đang xem bản cũ.
  - `web/src/pages/Review2.tsx` dòng 34: ghi chú "Đã sửa sau khi đăng: học viên đang xem bản cũ".
  - `web/src/pages/Publish.tsx` dòng 21-22, 44, 49 và `CourseHub.tsx` dòng 27: đếm và mở các buổi theo `isLive`. Nút đổi tên thành "Đăng N buổi mới duyệt".
- **Lưu ý:** bản thu giọng chưa có bản cũ riêng. Thu âm lại một buổi đã đăng thì học viên nghe bản thu mới ngay.
- **Đã kiểm tra:** sửa buổi 1 của KT100 thì học viên vẫn thấy tiêu đề cũ và đủ 6 slide, và vẫn hỏi được ở buổi này. Duyệt rồi đăng lại thì học viên thấy tiêu đề mới và 5 slide. Database cũ được bổ sung cột và dữ liệu tự động khi khởi động.

---

# Kiểm thử lần 2 (18/11/2026)

Chạy lại kịch bản Playwright của lần 1: luồng soạn khóa → xuất bản → hỏi → trả lời vẫn đúng.
Lần này kiểm tra thêm đăng ký, hồ sơ, bàn học nhóm, lịch học, thu âm và thông báo.

## 9. Học viên tự gắn học vị "GS.TS." và lưu ngày sinh, giới tính sai qua API hồ sơ
- **Hiện tượng:** lúc đăng ký thì có kiểm tra, nhưng sửa hồ sơ (`PATCH /api/auth/me`) thì không. Học viên vẫn đặt được `title = "GS.TS."`, ngày sinh "abc", giới tính "xyz".
- **Sửa:** `server/app/main.py`
  - dòng 267: hằng `TITLES`, danh sách học vị hợp lệ. Lúc đăng ký và lúc sửa hồ sơ cùng dùng danh sách này.
  - dòng 413-421, trong `update_me`: học viên luôn có học vị rỗng; giảng viên chỉ chọn được học vị trong `TITLES`; giới tính và ngày sinh kiểm tra giống lúc đăng ký.

## 10. Bàn học nhóm làm lộ tên khóa chưa xuất bản
- **Hiện tượng:** học viên mở bàn với `courseId` là một khóa chưa xuất bản (vd. `kt101`), server vẫn nhận và trả về mã cùng tên khóa đó.
- **Sửa:** `server/app/study.py` dòng 388-390, hàm `create`: chỉ gắn được khóa đã xuất bản, hoặc khóa của chính người mở bàn.

## 11. Thu âm được cả buổi chưa duyệt
- **Hiện tượng:** bước Duyệt ghi "Chỉ các buổi bạn duyệt mới được thu âm và xuất bản", nhưng trang Thu âm liệt kê mọi buổi đã soạn và server nhận bản thu của buổi "Bản nháp".
- **Sửa:**
  - `server/app/main.py` dòng 652, trong `upload_audio`: buổi phải ở trạng thái đã duyệt, có video hoặc đã đăng, và có bài giảng.
  - `web/src/pages/Recording.tsx` dòng 22-23: danh sách buổi chỉ gồm buổi đã duyệt. Dòng 44: trang trống nay chỉ người dùng sang bước Duyệt.

## 12. Bấm một thông báo thì mọi thông báo đều thành "đã xem"
- **Hiện tượng:** bấm một dòng ở chuông thông báo hoặc ở trang Thông báo thì cả danh sách bị đánh dấu đã xem.
- **Sửa:**
  - `server/app/main.py` dòng 774-779: API mới `POST /api/notifications/{id}/read`, chỉ đánh dấu một thông báo.
  - `web/src/services/api.ts` dòng 87: hàm `markOneRead`.
  - `web/src/layout/PageFrame.tsx` dòng 44 (chuông) và `web/src/pages/Notifications.tsx` dòng 18: dùng `markOneRead`. Nút "Đánh dấu đã xem hết" vẫn giữ nguyên.

## 13. Xóa khóa học nhưng thông báo cũ vẫn trỏ tới khóa đó
- **Hiện tượng:** xóa khóa xong, học viên vẫn còn thông báo "Giảng viên đã trả lời…". Bấm vào thì ra trang trống.
- **Sửa:** `server/app/main.py` dòng 252, trong `delete_course_rows`: xóa luôn các thông báo có liên kết `/hoc/<mã khóa>/...`.

## Đã kiểm tra lại
- Gọi API: học viên đặt "GS.TS." thì học vị vẫn rỗng. Giảng viên đặt học vị lạ, ngày sinh "abc" hay giới tính "xyz" đều bị từ chối. Hồ sơ hợp lệ vẫn lưu được.
- Bàn gắn KT101 (chưa xuất bản) bị từ chối; gắn KT100 (đã xuất bản) được; giảng viên gắn khóa của mình được.
- Thu âm buổi "Bản nháp" bị từ chối, buổi "Đã duyệt" thì được. Trang Thu âm của KT101 hiện 6 buổi đã duyệt, 3 buổi nháp không hiện.
- Bấm 1 thông báo thì chỉ thông báo đó thành đã xem.
- Xóa khóa test01 thì không còn thông báo nào trỏ tới nó.
- Playwright: lưu hồ sơ học viên và giảng viên trên giao diện không báo lỗi. `npx tsc -b` không báo lỗi.

# Nâng cấp v5: menu nhóm và 5 tính năng mới (20/11/2026)

Ghi chú chi tiết từng file, dòng và nhiệm vụ nằm trong thư mục `ghi-chu/`, mỗi phần một file:

| File ghi chú | Nội dung |
| --- | --- |
| `ghi-chu/thiet-ke.md` | Menu nhóm xổ/thu (`web/src/layout/nav.ts`), ngăn kéo menu trên điện thoại, độ tương phản, viền focus, bố cục 390px |
| `ghi-chu/tn34-hoc-lieu.md` | Tính năng 4 (thay giáo trình, rà soát học liệu) và tính năng 3 (thông báo cập nhật học liệu): `server/app/revise.py`, `ContentReview.tsx`, `LiveUpdates.tsx` |
| `ghi-chu/tn2-tham-do.md` | Tính năng 2 (thăm dò nhanh): `server/app/polls.py`, `Polls.tsx`, tab Thăm dò |
| `ghi-chu/tn1-tong-ket.md` | Tính năng 1 (tổng kết buổi học nhóm): `server/app/summaries.py`, `StudySummary.tsx`, `StudySummaries.tsx` |
| `ghi-chu/tn5-so-do.md` | Tính năng 5 (sơ đồ kiến thức): `server/app/concepts.py`, `components/concept-map/` |
| `ghi-chu/dieu-phoi.md` | Khung tab chung, mục menu mới, 8 lỗi tìm được khi code review bản gộp |
| `ghi-chu/kiem-thu-tong.md` | Kiểm thử hồi quy toàn bộ; sửa lỗi thông báo cập nhật không nhắc tới sơ đồ kiến thức |
