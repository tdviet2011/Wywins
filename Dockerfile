# Bản đóng gói chạy công khai: một dịch vụ phục vụ cả web (đã build) lẫn server.
# Bước 1: build web
FROM node:22-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npx vite build

# Bước 2: server Python + web đã build
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app/server
ENV PYTHONUNBUFFERED=1 WEB_DIST=/app/web-dist
COPY server/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY server/ ./
COPY --from=web /web/dist /app/web-dist
# Render, Railway... cấp cổng qua biến PORT
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
