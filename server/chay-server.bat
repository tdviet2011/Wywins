@echo off
cd /d "%~dp0"
if not exist .venv (
  py -m venv .venv
)
.venv\Scripts\pip install -q -r requirements.txt
rem Neu co file db-url.txt (chuoi ket noi Supabase) thi dung database online, khong thi dung SQLite tren may
if exist db-url.txt (
  set /p DATABASE_URL=<db-url.txt
  echo Dang dung database online Supabase
) else (
  echo Dang dung database SQLite tren may: data\mooc.db
  rem Che do chay tren may Viet: tao san 2 tai khoan mau (0900000001 giang vien, 0900000002 hoc vien, mat khau 123456)
  set SEED_DEMO_USERS=1
)
.venv\Scripts\uvicorn app.main:app --port 8000
