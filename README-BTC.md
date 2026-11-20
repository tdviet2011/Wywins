# MOOCraft AI: Trợ lý giảng viên (bài dự thi AI in Economics)

Tác giả: Thân Đức Việt. Sản phẩm biến tài liệu giảng dạy có sẵn (PDF, Word, PowerPoint) thành khóa học online. Ví dụ đi kèm là các môn kinh tế: Kinh tế vi mô và Nguyên lý kinh tế học.

## Chức năng chính
1. **Giảng viên soạn khóa học theo 7 bước:** tải tài liệu → lập lộ trình và kết quả học tập → soạn bài (gợi ý slide từ tài liệu, tải về file PowerPoint) → kiểm tra chất lượng → duyệt → thu âm giọng giảng → xuất bản. AI chỉ gợi ý; giảng viên duyệt rồi mới đăng.
2. **Học viên xem bài như YouTube** và bấm "Hỏi tại đây" đúng phút đang xem. Hệ thống lưu ID clip, mốc thời gian và câu hỏi.
3. **Giảng viên thật trả lời** trong hộp câu hỏi. Giảng viên mở clip, tua lùi 20 giây để xem lại ngữ cảnh rồi trả lời. Học viên nhận thông báo.
4. **Bàn học nhóm:** lớp học 3D có mic và camera (WebRTC), chat kèm ảnh và tệp, trình chiếu slide đồng bộ, đặt lịch học, mời bạn bằng tên đăng nhập, giảng viên ra đề kiểm tra nhanh.
5. **Tổng kết buổi học nhóm:** AI soạn nháp thảo luận, kết luận và nhiệm vụ từ chat; chủ bàn kiểm tra rồi mới "Duyệt & chia sẻ".
6. **Thăm dò nhanh:** giảng viên bình chọn mức hiểu bài theo buổi (có thể ẩn tên) để điều chỉnh cách giảng.
7. **Cập nhật giáo trình và rà soát học liệu:** khi thay tài liệu nguồn (v1 sang v2), AI đề xuất slide, lời giảng, câu hỏi cần sửa, hiện nội dung cũ và mới để giảng viên duyệt; học viên nhận thông báo cập nhật kèm liên kết tới đúng slide.
8. **Sơ đồ kiến thức tương tác:** học viên bấm từng khái niệm để xem giải thích, ví dụ, đoạn video và câu luyện tập.

## Công nghệ
- Giao diện: React 18 + TypeScript (Vite), Three.js cho lớp học 3D.
- Máy chủ: Python FastAPI + SQLAlchemy. Database dùng SQLite khi chạy trên máy, PostgreSQL (Supabase) khi chạy online.
- Đọc tài liệu: pypdf, pypdfium2, python-docx, python-pptx.
- Triển khai: Dockerfile + render.yaml (Render).

## Chạy thử trên máy (Windows)
Cần Python 3.10+ và Node.js 18+.
1. Chạy `server\chay-server.bat`. Lần đầu chạy, file này tự cài thư viện và tạo 2 tài khoản dùng thử.
2. Chạy `web\chay-web.bat`, rồi mở http://localhost:5173.

Tài khoản dùng thử (chỉ có khi chạy trên máy):

| Vai trò | Số điện thoại | Mật khẩu |
|---|---|---|
| Giảng viên | 0900000001 | 123456 |
| Học viên | 0900000002 | 123456 |

Sau khi đăng nhập bằng tài khoản giảng viên, bấm "Nạp dữ liệu mẫu" để xem các khóa học kinh tế có sẵn.

Trên macOS hoặc Linux:
```
cd server && pip install -r requirements.txt && SEED_DEMO_USERS=1 uvicorn app.main:app --port 8000
cd web && npm install && npm run dev
```

## Phần AI: đã có và đang phát triển
- **Đã chạy được:** gợi ý slide và lời giảng từ tài liệu gốc kèm trích nguồn (số trang hoặc mục), kiểm tra chất lượng bài so với kết quả học tập, xuất file PowerPoint. Các tính năng 5 đến 8 ở trên cũng chạy được, phần "AI" của chúng là bản luật đơn giản (rule-based) đặt sau các hàm rõ ràng để thay bằng mô hình thật.
- **Đang phát triển (hiện là bản giả, có giao diện chờ sẵn trong `web/src/services/ai/`):** AI soạn lộ trình và quiz tự động, hình tượng giảng viên nhép miệng theo giọng (dự kiến dùng mô hình mã nguồn mở), xuất video hoàn chỉnh.

## Tài liệu kèm theo
- `so-do-v4/`: sơ đồ khối và luồng chức năng.
- `README.md`: mô tả kỹ thuật chi tiết.
- `GHI-CHU-SUA-LOI.md`: nhật ký kiểm thử và sửa lỗi; `ghi-chu/`: ghi chú file, dòng và nhiệm vụ của từng thay đổi.
- `HUONG-DAN-DANG-LEN-MANG.md`: hướng dẫn đưa lên mạng.

© 2026 Thân Đức Việt
