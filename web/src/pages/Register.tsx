// Trang đăng ký: chọn vai trò giảng viên/học viên, nhập thông tin, đồng ý điều khoản và ghi nhận bản quyền.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Calendar, GraduationCap, IdCard, Lock, Mail, Phone, Presentation, School, User, UserRound } from 'lucide-react';
import { useApp } from '@/services/store/AppStore';
import { TITLES, TITLE_LABELS, normPhone, validEmail, validPhone } from '@/lib/profile';
import { AuthField, AuthLayout } from '@/layout/AuthLayout';
import type { Role } from '@/types/domain';

const req = <span className="req">*</span>;

export default function Register() {
  const { register } = useApp();
  const nav = useNavigate();
  const [role, setRole] = useState<Role>('giang-vien');
  const [f, setF] = useState({ name: '', phone: '', email: '', username: '', birthDate: '', password: '', again: '', gender: '', klass: '' });
  const [title, setTitle] = useState<string | null>(null); // null = chưa chọn
  const [agree, setAgree] = useState(false);
  const [own, setOwn] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const maxBirth = new Date(new Date().getFullYear() - 15, 11, 31).toISOString().slice(0, 10);
  const teacher = role === 'giang-vien';

  const check = () => {
    if (f.name.trim().length < 2) return 'Hãy nhập họ và tên.';
    if (!validPhone(f.phone)) return 'Số điện thoại không hợp lệ (10 số, bắt đầu bằng 0).';
    if (teacher && title === null) return 'Giảng viên hãy chọn học vị (chọn "Không có học vị" nếu chưa có).';
    const un = f.username.trim().toLowerCase();
    if (teacher && un && !/^(?=.*[a-z])[a-z0-9_.]{3,30}$/.test(un)) return 'Tên đăng nhập gồm 3-30 ký tự: chữ không dấu, số, _ hoặc dấu chấm.';
    if (!f.email.trim()) return 'Hãy nhập email.';
    if (!validEmail(f.email)) return 'Email không hợp lệ.';
    if (!teacher && !f.gender) return 'Hãy chọn giới tính.';
    if (!f.birthDate) return 'Hãy chọn ngày sinh.';
    const y = Number(f.birthDate.slice(0, 4));
    if (y < 1930 || f.birthDate > maxBirth) return 'Ngày sinh không hợp lệ.';
    if (f.password.length < 6) return 'Mật khẩu cần ít nhất 6 ký tự.';
    if (f.password !== f.again) return 'Hai lần nhập mật khẩu chưa giống nhau.';
    if (!agree) return 'Hãy xác nhận đã đọc và đồng ý với Điều khoản sử dụng.';
    if (!own) return 'Hãy xác nhận đã ghi nhận bản quyền hệ thống thuộc Thân Đức Việt.';
    return '';
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const m = check(); if (m) { setErr(m); return; }
    setBusy(true); setErr('');
    try {
      await register({ name: f.name.trim(), phone: normPhone(f.phone), email: f.email.trim().toLowerCase(), username: teacher ? f.username.trim().toLowerCase() : '', birthDate: f.birthDate, password: f.password, role, title: teacher ? title ?? '' : '', gender: teacher ? '' : f.gender, className: teacher ? '' : f.klass.trim(), acceptTerms: true, acceptCopyright: true });
      nav(teacher ? '/ho-so?lan-dau=1' : '/', { replace: true });
    } catch (x) { setErr(x instanceof Error ? x.message : 'Không đăng ký được.'); }
    finally { setBusy(false); }
  };

  return (
    <AuthLayout wide>
      <form onSubmit={submit}>
        <h1 style={{ textAlign: 'left' }}>Đăng ký</h1>
        <p className="sub" style={{ textAlign: 'left' }}>{teacher ? 'Tạo tài khoản giảng viên để bắt đầu giảng dạy.' : 'Tạo tài khoản để bắt đầu hành trình học tập trên MOOCraft AI.'}</p>
        <div className="grid half mb-16" style={{ gap: 10 }}>
          <button type="button" className={`option ${teacher ? 'on' : ''}`} onClick={() => setRole('giang-vien')}><Presentation size={20} /><div><b>Giảng viên</b><p>Tạo khóa học, giảng dạy</p></div></button>
          <button type="button" className={`option ${!teacher ? 'on' : ''}`} onClick={() => setRole('hoc-vien')}><GraduationCap size={20} /><div><b>Học viên</b><p>Học tập, tham gia khóa học</p></div></button>
        </div>
        {err && <div className="note err mb-16">{err}</div>}
        <div className="auth-grid">
          <AuthField id="name" label={<>Họ và tên {req}</>} icon={<User size={17} />} autoComplete="name" placeholder="Nhập họ và tên" value={f.name} onChange={set('name')} />
          {teacher
            ? <div className="afield"><label htmlFor="title">Học vị {req}</label><div className="ainput"><span className="ai-ico"><GraduationCap size={17} /></span>
                <select id="title" value={title ?? '__'} onChange={(e) => setTitle(e.target.value === '__' ? null : e.target.value)}><option value="__" disabled>Chọn học vị…</option>{TITLES.map((t) => <option key={t} value={t}>{TITLE_LABELS[t]}</option>)}</select></div></div>
            : <AuthField id="phone" label={<>Số điện thoại {req}</>} icon={<Phone size={17} />} inputMode="tel" autoComplete="tel" placeholder="Nhập số điện thoại" value={f.phone} onChange={set('phone')} />}
          {teacher && <AuthField id="phone" label={<>Số điện thoại {req}</>} icon={<Phone size={17} />} inputMode="tel" autoComplete="tel" placeholder="Nhập số điện thoại" value={f.phone} onChange={set('phone')} />}
          {teacher && <AuthField id="username" label="Tên đăng nhập" icon={<IdCard size={17} />} autoComplete="username" placeholder="Nhập tên đăng nhập" value={f.username} onChange={set('username')} />}
          <AuthField id="email" label={<>Email {req}</>} icon={<Mail size={17} />} type="email" autoComplete="email" placeholder="Nhập email" value={f.email} onChange={set('email')} />
          <AuthField id="bd" label={<>Ngày sinh {req}</>} icon={<Calendar size={17} />} type="date" min="1930-01-01" max={maxBirth} value={f.birthDate} onChange={set('birthDate')} />
          {!teacher && <div className="afield"><label htmlFor="gender">Giới tính {req}</label><div className="ainput"><span className="ai-ico"><UserRound size={17} /></span>
            <select id="gender" value={f.gender} onChange={set('gender')}><option value="" disabled>Chọn giới tính</option><option>Nam</option><option>Nữ</option><option>Khác</option></select></div></div>}
          {!teacher && <AuthField id="klass" label="Lớp (tùy chọn)" icon={<School size={17} />} placeholder="Ví dụ: KT-K47" value={f.klass} onChange={set('klass')} />}
          <AuthField id="pw" label={<>Mật khẩu {req}</>} icon={<Lock size={17} />} type="password" autoComplete="new-password" placeholder="Ít nhất 6 ký tự" value={f.password} onChange={set('password')} />
          <AuthField id="pw2" label={<>Nhập lại mật khẩu {req}</>} icon={<Lock size={17} />} type="password" autoComplete="new-password" placeholder="Nhập lại mật khẩu" value={f.again} onChange={set('again')} />
        </div>
        <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>Tôi đã đọc và đồng ý với <Link to="/dieu-khoan" target="_blank" className="auth-link">Điều khoản sử dụng</Link>.</span></label>
        <label className="check mb-16"><input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} /><span>Tôi ghi nhận bản quyền hệ thống MOOCraft AI thuộc về <b>Thân Đức Việt</b>.</span></label>
        <button className="btn primary" disabled={busy}>{busy ? 'Đang tạo…' : 'Tạo tài khoản'}</button>
        <div className="auth-or"><span>Đã có tài khoản? <Link to="/dang-nhap" className="auth-link">Đăng nhập</Link></span></div>
      </form>
    </AuthLayout>
  );
}
