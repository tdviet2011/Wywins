"""Lưu tệp (tài liệu gốc, bản thu giọng giảng).

Hai chế độ, chọn tự động:
- Mặc định (local): lưu trong thư mục data/uploads trên máy chủ. Đường dẫn trong database là đường dẫn tệp thường.
- Cloud: khi có SUPABASE_URL và SUPABASE_SERVICE_KEY thì lưu lên Supabase Storage (bucket riêng tư,
  tên mặc định "mooc-files", đổi bằng SUPABASE_BUCKET). Đường dẫn trong database có dạng "sb:<khóa>".
  Dùng khi chạy trên host có ổ đĩa tạm (Render, Railway...) vì tệp ghi vào ổ đĩa sẽ mất khi host khởi động lại.

Giao diện: save, open_local, exists, delete, serve.
"""
import mimetypes
import os
import re
import shutil
import tempfile
import threading
from pathlib import Path
from urllib.parse import quote

from fastapi import HTTPException, Request
from fastapi.responses import FileResponse, Response

from .db import UPLOAD_DIR

PREFIX = "sb:"
_lock = threading.Lock()
_bucket_ready = False
_client = None
CACHE_DIR = Path(tempfile.gettempdir()) / "mooc-storage-cache"


# ---------- Cấu hình ----------
def _url() -> str:
    u = os.getenv("SUPABASE_URL", "").strip().strip("\"'").rstrip("/")
    if u and not u.lower().startswith(("http://", "https://")): u = "https://" + u  # lỡ dán thiếu https://
    return u
def _key() -> str: return os.getenv("SUPABASE_SERVICE_KEY", "").strip()
def _bucket() -> str: return os.getenv("SUPABASE_BUCKET", "").strip() or "mooc-files"
def is_cloud() -> bool: return bool(_url() and _key())
def _is_sb(path: str | None) -> bool: return bool(path) and str(path).startswith(PREFIX)


def _http():
    global _client
    if _client is None:
        import httpx
        _client = httpx.Client(timeout=60)
    return _client


def _headers(extra: dict | None = None) -> dict:
    k = _key()
    # Khóa kiểu mới (sb_secret_...) không phải JWT: chỉ gửi qua apikey. Khóa cũ (JWT, bắt đầu bằng eyJ) gửi cả Authorization.
    h = {"apikey": k} if k.startswith("sb_") else {"Authorization": f"Bearer {k}", "apikey": k}
    if extra: h.update(extra)
    return h


def _obj_url(key: str) -> str:
    return f"{_url()}/storage/v1/object/{quote(_bucket(), safe='')}/{quote(key, safe='/')}"


def _ensure_bucket():
    """Tạo bucket riêng tư nếu chưa có (chỉ chạy một lần mỗi lần khởi động server)."""
    global _bucket_ready
    if _bucket_ready: return
    with _lock:
        if _bucket_ready: return
        c = _http()
        r = c.get(f"{_url()}/storage/v1/bucket/{quote(_bucket(), safe='')}", headers=_headers())
        if r.status_code != 200:
            r = c.post(f"{_url()}/storage/v1/bucket", headers=_headers({"Content-Type": "application/json"}),
                       json={"id": _bucket(), "name": _bucket(), "public": False})
            ok = r.status_code in (200, 201, 409) or "already exists" in r.text.lower() or "duplicate" in r.text.lower()
            if not ok: raise RuntimeError(f"Không tạo được bucket Supabase ({r.status_code}): {r.text[:200]}")
        _bucket_ready = True


def _safe_key(key: str) -> str:
    key = os.path.basename(key)
    if not re.fullmatch(r"[A-Za-z0-9._-]+", key): raise ValueError("Khóa tệp không hợp lệ")
    return key


def _guess(key: str, default: str = "application/octet-stream") -> str:
    return mimetypes.guess_type(key)[0] or default


# ---------- Giao diện ----------
def save(src, key: str) -> str:
    """Lưu tệp. src là đối tượng tệp đã mở (ví dụ UploadFile.file) hoặc đường dẫn tệp. Trả về chuỗi đường dẫn để ghi vào database."""
    key = _safe_key(key)
    if hasattr(src, "read"):
        try: src.seek(0)
        except Exception: pass
        opened, fh = False, src
    else:
        fh, opened = open(src, "rb"), True
    try:
        if is_cloud():
            try:
                _ensure_bucket()
                data = fh.read()
                r = _http().post(_obj_url(key), content=data, headers=_headers({"Content-Type": _guess(key), "x-upsert": "true"}))
            except Exception as e:  # lỗi mạng, bucket, khóa sai... trả thông báo rõ thay vì lỗi 500 trống
                print(f"[storage] lỗi lưu tệp: {e!r}", flush=True)
                raise HTTPException(502, f"Không lưu được tệp lên kho lưu trữ: {str(e)[:200]}")
            if r.status_code not in (200, 201):
                print(f"[storage] Supabase trả {r.status_code}: {r.text[:300]}", flush=True)
                raise HTTPException(502, f"Không lưu được tệp lên kho lưu trữ ({r.status_code}): {r.text[:160]}")
            (CACHE_DIR / key).unlink(missing_ok=True)
            return PREFIX + key
        dest = UPLOAD_DIR / key
        with dest.open("wb") as out: shutil.copyfileobj(fh, out)
        return str(dest)
    finally:
        if opened: fh.close()


def _download(key: str) -> bytes | None:
    r = _http().get(_obj_url(key), headers=_headers())
    return r.content if r.status_code == 200 else None


def open_local(path: str | None) -> str | None:
    """Trả về đường dẫn tệp cục bộ để đọc (cloud thì tải về thư mục tạm). Không có tệp thì trả None."""
    if not path: return None
    if _is_sb(path):
        if not is_cloud(): return None
        key = _safe_key(path[len(PREFIX):])
        cached = CACHE_DIR / key
        if cached.exists(): return str(cached)
        data = _download(key)
        if data is None: return None
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        tmp = cached.with_suffix(cached.suffix + ".part")
        tmp.write_bytes(data); tmp.replace(cached)
        return str(cached)
    return path if Path(path).exists() else None


def exists(path: str | None) -> bool:
    """Có tệp không. Với cloud chỉ kiểm tra dạng đường dẫn (không gọi mạng cho mỗi dòng danh sách)."""
    if not path: return False
    if _is_sb(path): return is_cloud()
    return Path(path).exists()


def delete(path: str | None) -> None:
    if not path: return
    if _is_sb(path):
        if not is_cloud(): return
        key = _safe_key(path[len(PREFIX):])
        (CACHE_DIR / key).unlink(missing_ok=True)
        try: _http().delete(_obj_url(key), headers=_headers())
        except Exception: pass  # xóa thất bại thì bỏ qua, tệp mồ côi không ảnh hưởng người dùng
        return
    Path(path).unlink(missing_ok=True)


def _range(header: str | None, size: int) -> tuple[int, int] | None:
    m = re.fullmatch(r"bytes=(\d*)-(\d*)", (header or "").strip())
    if not m or (not m.group(1) and not m.group(2)): return None
    if m.group(1):
        a = int(m.group(1)); b = int(m.group(2)) if m.group(2) else size - 1
    else:
        n = int(m.group(2)); a, b = max(0, size - n), size - 1
    b = min(b, size - 1)
    return (a, b) if 0 <= a <= b else None


def serve(path: str | None, media_type: str | None = None, filename: str | None = None, inline: bool = False, request: Request | None = None) -> Response:
    """Trả tệp cho trình duyệt. Local dùng FileResponse (có hỗ trợ Range), cloud tải về rồi trả (có hỗ trợ Range đơn giản)."""
    disp = "inline" if inline else "attachment"
    if _is_sb(path):
        if not is_cloud(): raise HTTPException(404, "Không tìm thấy tệp")
        key = _safe_key(path[len(PREFIX):])
        data = _download(key)
        if data is None: raise HTTPException(404, "Không tìm thấy tệp")
        headers = {"Accept-Ranges": "bytes"}
        if filename:
            ascii_name = re.sub(r'[^A-Za-z0-9._ -]+', "_", filename)
            headers["Content-Disposition"] = f"{disp}; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(filename)}"
        mt = media_type or _guess(key)
        rg = _range(request.headers.get("range") if request else None, len(data))
        if rg:
            a, b = rg
            headers["Content-Range"] = f"bytes {a}-{b}/{len(data)}"
            return Response(data[a:b + 1], status_code=206, media_type=mt, headers=headers)
        return Response(data, media_type=mt, headers=headers)
    if not path or not Path(path).exists(): raise HTTPException(404, "Không tìm thấy tệp")
    if filename:
        return FileResponse(path, media_type=media_type, filename=filename, content_disposition_type=disp)
    return FileResponse(path, media_type=media_type)
