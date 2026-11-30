// Trang đăng nhập (không còn trang Đăng ký): mật khẩu cho tài khoản cũ/tài khoản thử, HOẶC Google (người mới tự tạo tài khoản).
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '@/services/store/AppStore';
import { Lock, User } from 'lucide-react';
import { AuthField, AuthLayout } from '@/layout/AuthLayout';
import { GoogleButton } from '@/components/GoogleButton';

export default function Login() {
  const { login, loginGoogle, user, authLoading } = useApp();
  const nav = useNavigate();
  const loc = useLocation();
  const [acct, setAcct] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const from = (loc.state as { from?: string } | null)?.from || '/';

  if (!authLoading && user) return <Navigate to={from} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = acct.trim();
    if (!id) { setErr('Hãy nhập số điện thoại, email hoặc tên đăng nhập.'); return; }
    if (!pw) { setErr('Hãy nhập mật khẩu.'); return; }
    setBusy(true); setErr('');
    try { await login(id, pw); nav(from, { replace: true }); }
    catch (x) { setErr(x instanceof Error ? x.message : 'Không đăng nhập được.'); }
    finally { setBusy(false); }
  };

  // Google: tài khoản chưa đăng ký thì gợi ý sang trang Đăng ký
  const google = async (credential: string) => {
    setBusy(true); setErr('');
    try { await loginGoogle({ credential, mode: 'login' }); nav(from, { replace: true }); }
    catch (x) { setErr(x instanceof Error ? x.message : 'Không đăng nhập được bằng Google.'); }
    finally { setBusy(false); }
  };

  return (
    <AuthLayout>
      <form onSubmit={submit}>
        <h1>Đăng nhập</h1>
        <p className="sub" style={{ marginBottom: 20 }}>Dùng số điện thoại, email hoặc tên đăng nhập.</p>
        {err && <div className="note err mb-16">{err}</div>}
        <AuthField id="acct" label="Tài khoản" icon={<User size={18} />} autoComplete="username" placeholder="Số điện thoại, email hoặc tên đăng nhập" value={acct} onChange={(e) => setAcct(e.target.value)} />
        <AuthField id="pw" label="Mật khẩu" icon={<Lock size={18} />} type="password" autoComplete="current-password" placeholder="Nhập mật khẩu" value={pw} onChange={(e) => setPw(e.target.value)} />
        <button className="btn primary" style={{ marginTop: 18 }} disabled={busy}>{busy ? 'Đang vào…' : 'Đăng nhập'}</button>
        <div className="auth-sep">Hoặc</div>
        <GoogleButton mode="login" onCredential={google} onError={setErr} />
        <p className="auth-note">Lần đầu bấm Google là tự tạo tài khoản và vào luôn. Khi đăng nhập, bạn đồng ý với <Link to="/dieu-khoan" target="_blank" className="auth-link">Điều khoản sử dụng</Link> và ghi nhận bản quyền MOOCraft AI thuộc về Thân Đức Việt.</p>
        {import.meta.env.DEV && <div className="note mt-16 small"><b>Tài khoản thử (bản chạy trên máy), mật khẩu <span className="mono">123456</span>:</b> giảng viên <span className="mono">0900000001</span>, <span className="mono">0900000003</span>; học viên <span className="mono">0900000002</span>, <span className="mono">0900000004</span>, <span className="mono">0900000005</span>, <span className="mono">0900000006</span>.</div>}
      </form>
    </AuthLayout>
  );
}
