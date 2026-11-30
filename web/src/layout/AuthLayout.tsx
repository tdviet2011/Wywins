// Bố cục cho các trang chưa đăng nhập (Đăng nhập, Đăng ký): ảnh nền + khung form.
import { useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/** Khung đăng nhập / đăng ký: nền xanh đậm có logo MOOCraft AI, thẻ kính mờ bên phải. */
export function AuthLayout({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="auth">
      <main className="auth-panel">
        <div className={`auth-card ${wide ? 'wide' : ''}`}>
          {children}
          <p className="copyright">© {new Date().getFullYear()} Thân Đức Việt. Bảo lưu mọi quyền.</p>
        </div>
      </main>
    </div>
  );
}

/** Ô nhập có biểu tượng bên trái; type="password" thì có nút hiện/ẩn mật khẩu. */
export function AuthField({ label, icon, className, ...p }: { label?: ReactNode; icon?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  const isPw = p.type === 'password';
  return (
    <div className={`afield ${className ?? ''}`}>
      {label && <label htmlFor={p.id}>{label}</label>}
      <div className="ainput">
        {icon && <span className="ai-ico">{icon}</span>}
        <input {...p} type={isPw && show ? 'text' : p.type} />
        {isPw && <button type="button" className="ai-eye" aria-pressed={show} aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setShow((x) => !x)}>{show ? <Eye size={18} /> : <EyeOff size={18} />}</button>}
      </div>
    </div>
  );
}
