@echo off
cd /d "%~dp0"
rem Luon kiem tra thu vien (nhanh neu da du), de nhan font va goi moi
call npm install --no-audit --no-fund
call npm run dev
