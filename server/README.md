# Backend: FastAPI + SQLite

Lưu khóa học, tài liệu tải lên, buổi học, câu hỏi theo mốc, trả lời và thông báo.
Database là một file `data\mooc.db` (tự tạo lần chạy đầu, mặc định TRỐNG). Tệp tải lên nằm ở `data\uploads\`.

## Chạy

```
cd server
py -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\uvicorn app.main:app --port 8000
```

Xem danh sách API tại http://localhost:8000/docs

## Ghi chú
- Muốn dùng PostgreSQL: đặt biến môi trường `DATABASE_URL=postgresql+psycopg://user:pass@host/db`.
- `POST /api/demo/load` nạp dữ liệu mẫu từ `app/seed_data.json`; `POST /api/demo/clear` xóa sạch.
- Chưa có đăng nhập thật: hai tài khoản mẫu (giảng viên, học viên) được tạo sẵn.
- Các bước AI chưa nằm ở đây: sau này thêm vào backend này (thư mục `app/ai/`).
