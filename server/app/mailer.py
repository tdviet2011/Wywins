"""GỬI EMAIL. Tách riêng để đổi dịch vụ chỉ cần đổi biến môi trường, không sửa code nơi khác.

Ba cách gửi (chọn tự động theo biến môi trường có mặt, theo thứ tự dưới đây):
0. Gmail qua Google Apps Script (KHUYÊN DÙNG: miễn phí, không cần số điện thoại/tên miền, gửi từ chính Gmail của bạn,
   khoảng 100 người nhận/ngày với Gmail thường). Dán server/gmail-apps-script.gs vào script.google.com, triển khai Web app:
   GMAIL_SCRIPT_URL=https://script.google.com/macros/s/.../exec   GMAIL_SCRIPT_SECRET=<chuỗi bí mật giống trong script>
1. Brevo HTTP API (khuyên dùng khi chạy trên Render gói free, vì Render free CHẶN cổng SMTP 25/465/587):
   BREVO_API_KEY=xkeysib-...   MAIL_FROM=email-da-xac-minh-tren-brevo@gmail.com
2. SMTP chung (Brevo SMTP, Gmail, ... dùng được khi chạy trên máy hoặc host không chặn SMTP):
   SMTP_HOST=smtp-relay.brevo.com  SMTP_PORT=587  SMTP_USER=...  SMTP_PASS=...  MAIL_FROM=...
Không có biến nào: hệ thống vẫn chạy, chỉ gửi thông báo trong web, không gửi mail.

Biến chung: MAIL_FROM_NAME (tên người gửi), MAIL_DAILY_LIMIT (mặc định: 100 với Gmail, 300 với Brevo/SMTP).
Khóa API chỉ đặt trong biến môi trường, KHÔNG ghi vào code."""
import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr

import httpx

BREVO_URL = "https://api.brevo.com/v3/smtp/email"


def _env(k: str, d: str = "") -> str:
    return (os.getenv(k) or d).strip()


def mode() -> str:
    """'gmail-script' | 'brevo-api' | 'smtp' | '' (chưa cấu hình)."""
    if _env("GMAIL_SCRIPT_URL") and _env("GMAIL_SCRIPT_SECRET"): return "gmail-script"
    if not _env("MAIL_FROM"): return ""
    if _env("BREVO_API_KEY"): return "brevo-api"
    if _env("SMTP_HOST") and _env("SMTP_USER") and _env("SMTP_PASS"): return "smtp"
    return ""


def configured() -> bool:
    return mode() != ""


def sender() -> tuple[str, str]:
    return _env("MAIL_FROM_NAME", "MOOC Trợ lý Giảng viên"), _env("MAIL_FROM")


def daily_limit() -> int:
    d = "100" if mode() == "gmail-script" else "300"
    try: return max(1, int(_env("MAIL_DAILY_LIMIT", d)))
    except ValueError: return int(d)


def send(to_email: str, to_name: str, subject: str, html: str, text: str) -> tuple[bool, str]:
    """Gửi 1 email tới 1 người. Trả (thành công?, thông báo lỗi ngắn). Không ném lỗi ra ngoài."""
    md = mode()
    if not md: return False, "Chưa cấu hình gửi mail"
    name, addr = sender()
    try:
        if md == "gmail-script":
            # Apps Script trả 302 sang googleusercontent.com rồi mới có kết quả JSON, nên phải theo chuyển hướng
            r = httpx.post(_env("GMAIL_SCRIPT_URL"), timeout=30, follow_redirects=True, json={
                "secret": _env("GMAIL_SCRIPT_SECRET"), "to": to_email, "name": name, "subject": subject, "html": html, "text": text})
            try: data = r.json()
            except ValueError: return False, f"Apps Script {r.status_code}: trả về không phải JSON (kiểm tra quyền truy cập 'Anyone' khi triển khai)"[:300]
            return (True, "") if data.get("ok") else (False, f"Apps Script: {data.get('error', 'lỗi không rõ')}"[:300])
        if md == "brevo-api":
            r = httpx.post(BREVO_URL, timeout=20, headers={"api-key": _env("BREVO_API_KEY"), "accept": "application/json"}, json={
                "sender": {"name": name, "email": addr}, "to": [{"email": to_email, "name": to_name or to_email}],
                "subject": subject, "htmlContent": html, "textContent": text})
            if r.status_code >= 300:
                try: detail = r.json().get("message", "")
                except ValueError: detail = r.text[:200]
                return False, f"Brevo {r.status_code}: {detail}"[:300]
            return True, ""
        # SMTP chung: cổng 465 dùng SSL, cổng khác dùng STARTTLS
        msg = EmailMessage()
        msg["Subject"], msg["From"], msg["To"] = subject, formataddr((name, addr)), formataddr((to_name, to_email))
        msg.set_content(text)
        msg.add_alternative(html, subtype="html")
        port = int(_env("SMTP_PORT", "587"))
        ctx = ssl.create_default_context()
        if port == 465:
            with smtplib.SMTP_SSL(_env("SMTP_HOST"), port, timeout=20, context=ctx) as s:
                s.login(_env("SMTP_USER"), _env("SMTP_PASS")); s.send_message(msg)
        else:
            with smtplib.SMTP(_env("SMTP_HOST"), port, timeout=20) as s:
                s.starttls(context=ctx); s.login(_env("SMTP_USER"), _env("SMTP_PASS")); s.send_message(msg)
        return True, ""
    except Exception as e:  # mạng lỗi, sai mật khẩu, cổng bị chặn...
        return False, f"{type(e).__name__}: {e}"[:300]
