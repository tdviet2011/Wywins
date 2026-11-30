/**
 * GỬI EMAIL BẰNG GMAIL CỦA BẠN cho web MOOC Trợ lý Giảng viên (server/app/mailer.py, chế độ "gmail-script").
 * Cách dùng: xem HUONG-DAN-GUI-MAIL.md. Tóm tắt:
 *  1. Vào https://script.google.com > Dự án mới, xóa hết nội dung rồi dán toàn bộ file này.
 *  2. Đổi SECRET bên dưới thành một chuỗi bí mật dài của riêng bạn (giống biến GMAIL_SCRIPT_SECRET trên Render).
 *  3. Triển khai > Tùy chọn triển khai mới > Ứng dụng web; Thực thi với tư cách: Tôi; Người có quyền truy cập: Bất kỳ ai.
 *  4. Cấp quyền gửi email, sao chép URL kết thúc bằng /exec, đặt vào GMAIL_SCRIPT_URL trên Render.
 * Hạn mức Gmail thường: khoảng 100 người nhận/ngày. Mail gửi đi nằm trong mục "Đã gửi" của Gmail.
 */
const SECRET = 'DOI-CHUOI-NAY-THANH-CHUOI-BI-MAT-CUA-BAN';

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (!d.secret || d.secret !== SECRET) return out({ ok: false, error: 'Sai khóa bí mật' });
    if (!d.to || !d.subject) return out({ ok: false, error: 'Thiếu người nhận hoặc tiêu đề' });
    if (MailApp.getRemainingDailyQuota() < 1) return out({ ok: false, error: 'Đã hết hạn mức gửi mail hôm nay của Gmail' });
    MailApp.sendEmail({ to: d.to, subject: d.subject, htmlBody: d.html || '', body: d.text || '', name: d.name || 'MOOC Trợ lý Giảng viên' });
    return out({ ok: true, remaining: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

/** Mở URL /exec trên trình duyệt để kiểm tra script đã chạy chưa. */
function doGet() {
  return out({ ok: true, msg: 'Script gửi mail đang chạy', remaining: MailApp.getRemainingDailyQuota() });
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
