# Ghi chú tính năng 5: Sơ đồ kiến thức tương tác (tn5-so-do)

Sơ đồ của mỗi buổi gồm khái niệm (nodes: id, label, explain, examples[], segIdx, quizIdx[]) và liên kết (edges: from, to, label).
Bản giảng viên đang soạn lưu ở cột mới `lessons.concept_map`. Bản học viên xem nằm trong bản chụp `lessons.live["conceptMap"]`, chụp lúc xuất bản, nên học viên không thấy sơ đồ nháp.

## Server
| File | Dòng | Nhiệm vụ |
|---|---|---|
| server/app/concepts.py (mới) | 1-31 | Mô tả module; danh sách từ dừng, tiêu đề chung chung, từ chỉ quan hệ nhân quả. |
| | 34-50 | Hàm phụ: làm sạch chuỗi, tìm cụm từ trọn vẹn, tách câu, viết hoa chữ đầu. |
| | 53-151 | `draft_map()`: "AI" soạn nháp theo luật. Lấy khái niệm từ cụm in đậm, cụm trước dấu ":", tiêu đề slide và cụm từ lặp. Nối cạnh khi hai khái niệm cùng xuất hiện trong một câu hoặc một slide. Gắn segIdx là slide đầu tiên nhắc tới (ưu tiên slide nội dung, không lấy slide "Mục tiêu" hay "Tóm tắt"). Gắn quizIdx là các câu quiz có chứa khái niệm. |
| | 154-176 | `normalize()`: làm sạch sơ đồ gửi lên. Cắt độ dài, bỏ segIdx/quizIdx sai, bỏ cạnh trỏ tới khái niệm không tồn tại, cạnh tự nối và cạnh trùng. |
| | 179-181 | `_same()`: so hai sơ đồ (bỏ qua updatedAt) để biết có thay đổi thật không. |
| | 188-226 | Router `/api/lessons/{lid}/concept-map`. GET: giảng viên nhận bản nháp và bản đã đăng; học viên chỉ nhận bản đã đăng (404 nếu buổi hoặc khóa chưa đăng). PUT: giảng viên lưu; buổi đã đăng mà sơ đồ đổi thì về "Bản nháp". POST /draft: trả bản nháp AI và không tự lưu. |
| server/app/models.py | 93 | Thêm cột `concept_map` (JSON) cho Lesson. |
| server/app/main.py | 26 | Import module concepts. |
| | 85 | `migrate()`: thêm cột `lessons.concept_map` cho database cũ. |
| | 93-94 | `snapshot()`: thêm `conceptMap` vào bản chụp lúc xuất bản. |
| | 261 | Gắn router sơ đồ kiến thức. |
| | 817 | `load_demo`: nạp `conceptMap` từ file seed. |
| server/app/seed_data.json | 325, 1474 | Sơ đồ mẫu viết tay (Cầu, Yếu tố dịch chuyển cầu, Cung, Cân bằng, Dư cung, Thiếu hụt; có công thức Qs = Qd) cho kt101-b2 và kt100-b1. |

## Web
| File | Dòng | Nhiệm vụ |
|---|---|---|
| web/src/services/api-concepts.ts (mới) | 1-27 | Kiểu dữ liệu sơ đồ và 3 hàm gọi API: get, save, draft. |
| web/src/components/concept-map/ConceptGraph.tsx (mới) | 1-25 | Chia nhãn khái niệm thành tối đa 2 dòng. |
| | 27-64 | `layoutMap()`: bố cục theo lớp từ trái sang phải. Sắp topo, phá vòng nếu có, và xếp nút theo vị trí trung bình của nút cha. |
| | 66-78 | `edgePath()`: vẽ đường cong cho cạnh tiến; cạnh cùng cột hoặc ngược chiều thì vòng xuống dưới. |
| | 80-131 | Vẽ SVG: nút có role=button, tabIndex và phím Enter/Space; tô sáng cạnh của nút đang chọn. Khung cuộn ngang bên trong, kèm dòng nhắc "Kéo ngang" khi sơ đồ rộng hơn khung. |
| web/src/components/concept-map/ConceptMapView.tsx (mới) | 18-40 | `Practice`: câu trắc nghiệm, chấm đúng/sai tại chỗ, có nút Làm lại, không lưu kết quả. |
| | 42-93 | `Detail`: khung chi tiết với tab Giải thích (kèm các liên hệ bấm được), Ví dụ, Video (nút "Xem đoạn này" tua tới start của slide rồi cuộn lên trình phát), Luyện tập. |
| | 95-107 | `ConceptMapView`: sơ đồ và khung chi tiết; đóng khung thì trả focus về nút. |
| web/src/components/concept-map/ConceptMapEditor.tsx (mới) | 1-159 | Tab soạn sơ đồ của giảng viên: nút AI soạn nháp (nhãn "Bản nháp do AI tạo"); sửa tên, giải thích, ví dụ, slide liên quan, câu luyện tập; thêm/xóa khái niệm và liên kết; xem trước; Lưu; cảnh báo khi rời trang chưa lưu. |
| web/src/components/concept-map/concept-map.css (mới) | 1-75 | Giao diện sơ đồ, khung chi tiết và trang soạn, có phần đáp ứng màn hình 900px và 520px. |
| web/src/components/lesson-tabs/ConceptTab.tsx (mới) | 1-31 | Tab "Sơ đồ kiến thức" dưới trình phát: tải sơ đồ (học viên nhận bản đã đăng) và báo khi chưa có sơ đồ. |
| web/src/components/lesson-tabs/index.tsx | 6-7 | Import kiểu Segment và ConceptTab. |
| | 19-20 | Thêm prop tùy chọn `segs` (mốc slide đã khớp bản thu thật). |
| | 34 | Một dòng thêm tab "Sơ đồ kiến thức" vào TABS. |
| web/src/pages/Player.tsx | 122 | Truyền `segs={segs}` xuống các tab để tua đúng mốc khi có bản thu. |
| web/src/pages/LessonEditor.tsx | 17 | Import ConceptMapEditor. |
| | 29 | Kiểu tab có thêm 'so-do'. |
| | 135 | Thêm nút tab "Sơ đồ kiến thức". |
| | 164-165 | Hiện ConceptMapEditor khi chọn tab này. |
