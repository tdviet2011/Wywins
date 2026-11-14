// Trang đăng nhập: bằng số điện thoại, email hoặc tên đăng nhập + mật khẩu.
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '@/services/store/AppStore';
import { ArrowRight, Lock, User } from 'lucide-react';
import { AuthField, AuthLayout } from '@/layout/AuthLayout';

export default function Login() {
  const { login, user, authLoading } = useApp();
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

  return (
    <AuthLayout>
      <form onSubmit={submit}>
        <h1>Đăng nhập</h1>
        <p className="sub" style={{ marginBottom: 20 }}>Dùng số điện thoại, email hoặc tên đăng nhập.</p>
        {err && <div className="note err mb-16">{err}</div>}
        <AuthField id="acct" icon={<User size={18} />} autoComplete="username" placeholder="Số điện thoại, email hoặc tên đăng nhập" value={acct} onChange={(e) => setAcct(e.target.value)} />
        <AuthField id="pw" icon={<Lock size={18} />} type="password" autoComplete="current-password" placeholder="Mật khẩu" value={pw} onChange={(e) => setPw(e.target.value)} />
        <button className="btn primary" style={{ marginTop: 18 }} disabled={busy}>{busy ? 'Đang vào…' : <>Đăng nhập <ArrowRight size={18} /></>}</button>
        <div className="auth-or"><span>Chưa có tài khoản? <Link to="/dang-ky" className="auth-link">Đăng ký</Link></span></div>
        {import.meta.env.DEV && <div className="note mt-16 small"><b>Tài khoản thử (bản chạy trên máy):</b> giảng viên <span className="mono">0900000001</span>, học viên <span className="mono">0900000002</span>, mật khẩu <span className="mono">123456</span>.</div>}
      </form>
    </AuthLayout>
  );
}
