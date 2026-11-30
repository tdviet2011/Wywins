// Trang Điều khoản sử dụng.
import { Link } from 'react-router-dom';
import { AuthLayout } from '@/layout/AuthLayout';

export default function Terms() {
  return (
    <AuthLayout>
      <div>
        <h1>Điều khoản sử dụng</h1>
        <p className="sub">Bản tóm tắt cho giai đoạn thử nghiệm của MOOCraft AI.</p>
        <div className="stack small" style={{ lineHeight: 1.65 }}>
          <p><b>1. Tài khoản.</b> Bạn cung cấp thông tin đúng và tự giữ bí mật mật khẩu. Mọi thao tác từ tài khoản của bạn do bạn chịu trách nhiệm.</p>
          <p><b>2. Nội dung.</b> Tài liệu, bài giảng và câu hỏi bạn đưa lên phải là nội dung bạn có quyền sử dụng, không vi phạm bản quyền, pháp luật hay thuần phong mỹ tục.</p>
          <p><b>3. Dữ liệu cá nhân.</b> Hệ thống lưu họ tên, số điện thoại, email, ngày sinh và thông tin hồ sơ để vận hành tài khoản. Chúng tôi không bán dữ liệu của bạn. Giảng viên không xem được thông tin các lớp học nhóm của học viên, chỉ thấy tổng số lớp.</p>
          <p><b>4. Giai đoạn thử nghiệm.</b> Dịch vụ có thể thay đổi, gián đoạn hoặc xóa dữ liệu thử mà không báo trước. Hãy giữ bản sao tài liệu quan trọng của bạn.</p>
          <p><b>5. Bản quyền.</b> Hệ thống MOOCraft AI (mã nguồn, giao diện, thiết kế) thuộc bản quyền của Thân Đức Việt. Nội dung do giảng viên tạo ra vẫn thuộc về giảng viên.</p>
          <p><b>6. Chấm dứt.</b> Tài khoản vi phạm điều khoản có thể bị khóa.</p>
        </div>
        <p className="small mt-16"><Link to="/dang-nhap" className="auth-link">← Quay lại đăng nhập</Link></p>
      </div>
    </AuthLayout>
  );
}
