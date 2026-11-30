// Hồ sơ cá nhân: sửa thông tin, xem % hoàn thiện, đổi mật khẩu.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Save, KeyRound, CheckCircle2, Circle, UserRound, GraduationCap, School, Phone, Cake } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { Card } from '@/components/ui';
import { Ring } from '@/components/Tech';
import { useApp } from '@/services/store/AppStore';
import { GENDERS, MAJORS, TITLES, TITLE_LABELS, fullName, profileChecklist, profilePercent } from '@/lib/profile';
import type { User } from '@/types/domain';

type Form = Pick<User, 'name' | 'title' | 'birthDate' | 'gender' | 'email' | 'emailNotify' | 'username' | 'address' | 'unit' | 'school' | 'major' | 'specialty' | 'years' | 'bio'>;
const toForm = (u: User): Form => ({ name: u.name, title: u.title, birthDate: u.birthDate, gender: u.gender, email: u.email, emailNotify: u.emailNotify !== false, username: u.username, address: u.address, unit: u.unit, school: u.school, major: u.major, specialty: u.specialty, years: u.years, bio: u.bio });

export default function Profile() {
  const { user, updateProfile, changePassword } = useApp();
  const [params] = useSearchParams();
  const teacher = user?.role === 'giang-vien';
  const [f, setF] = useState<Form | null>(user ? toForm(user) : null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState({ old: '', next: '', again: '' });
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => { if (user && !f) setF(toForm(user)); }, [user, f]);
  if (!user || !f) return null;

  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setF({ ...f, [k]: v }); setMsg(null); };
  const input = (k: keyof Form, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input id={k} className="input" value={String(f[k])} onChange={(e) => set(k, e.target.value as never)} {...props} />
  );
  const draft: User = { ...user, ...f };
  const pct = profilePercent(draft);
  const missing = profileChecklist(draft).filter((x) => !x.done);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try { await updateProfile({ ...f, name: f.name.trim(), years: Number(f.years) || 0 }); setMsg({ ok: true, text: 'Đã lưu hồ sơ.' }); }
    catch (x) { setMsg({ ok: false, text: x instanceof Error ? x.message : 'Không lưu được.' }); }
    finally { setBusy(false); }
  };
  const savePw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.next.length < 6) { setPwMsg({ ok: false, text: 'Mật khẩu mới cần ít nhất 6 ký tự.' }); return; }
    if (pw.next !== pw.again) { setPwMsg({ ok: false, text: 'Hai lần nhập mật khẩu mới chưa giống nhau.' }); return; }
    try { await changePassword(pw.old, pw.next); setPw({ old: '', next: '', again: '' }); setPwMsg({ ok: true, text: 'Đã đổi mật khẩu.' }); }
    catch (x) { setPwMsg({ ok: false, text: x instanceof Error ? x.message : 'Không đổi được mật khẩu.' }); }
  };

  return (
    <PageFrame crumbs={[{ label: 'Trang chủ', to: '/' }, { label: 'Hồ sơ của tôi' }]}>
      <section className="tp-hero tp-hero-profile">
        <div className="tp-avatar">{(draft.name.trim().split(/\s+/).slice(-1)[0]?.[0] ?? '?').toUpperCase()}</div>
        <div className="tp-hero-copy">
          <div className="tp-eyebrow"><i className="tp-pulse" />{teacher ? 'Hồ sơ giảng viên' : 'Hồ sơ học viên'}</div>
          <h1>{fullName(draft)}</h1>
          <div className="tp-chips">
            <span><Phone size={13} />{user.phone}</span>
            {draft.birthDate && <span><Cake size={13} />{draft.birthDate.split('-').reverse().join('/')}</span>}
            {teacher && draft.major && <span><GraduationCap size={13} />{draft.major}</span>}
            {teacher && draft.school && <span><School size={13} />{draft.school}</span>}
            {!teacher && draft.unit && <span><School size={13} />{draft.unit}</span>}
          </div>
        </div>
        <div className="tp-hero-ring"><Ring value={pct} size={96} stroke={8} /><small>hoàn thiện</small></div>
      </section>
      {params.get('lan-dau') && <div className="note mb-16">Chào mừng bạn! Hãy điền hồ sơ giảng dạy để học viên biết bạn dạy ngành nào, rồi bấm Lưu.</div>}

      <Card>
        <div className="flex between center mb-16" style={{ gap: 16 }}>
          <div><b>Hồ sơ đã hoàn thiện {pct}%</b>{missing.length > 0 && <p className="small muted mt-8">Còn thiếu: {missing.map((m) => m.label).join(', ')}.</p>}</div>
        </div>
        <div className="tp-bar thick"><i style={{ width: `${pct}%` }} /></div>
        <div className="flex wrap gap-12 mt-16">
          {profileChecklist(draft).map((c) => <span key={c.label} className="small flex center gap-8" style={{ color: c.done ? 'var(--accent-strong)' : 'var(--text-3)' }}>{c.done ? <CheckCircle2 size={14} /> : <Circle size={14} />}{c.label}</span>)}
        </div>
      </Card>

      <form onSubmit={save} className="stack mt-16">
        <Card title={<span className="tp-title"><UserRound size={17} />Thông tin cá nhân</span>}>
          <div className="grid half profile-grid" style={{ gap: 16 }}>
            {teacher && <div className="field"><label htmlFor="title">Học vị</label><select id="title" className="select" value={f.title} onChange={(e) => set('title', e.target.value)}>{TITLES.map((t) => <option key={t} value={t}>{TITLE_LABELS[t]}</option>)}</select></div>}
            <div className="field"><label htmlFor="name">Họ và tên</label>{input('name', { autoComplete: 'name' })}</div>
            <div className="field"><label htmlFor="phone">Số điện thoại</label><input id="phone" className="input" value={user.phone} readOnly disabled title="Số điện thoại dùng để đăng nhập, không đổi được" /></div>
            <div className="field"><label htmlFor="birthDate">Ngày sinh</label>{input('birthDate', { type: 'date', min: '1930-01-01' })}</div>
            <div className="field"><label htmlFor="gender">Giới tính</label><select id="gender" className="select" value={f.gender} onChange={(e) => set('gender', e.target.value)}>{GENDERS.map((g) => <option key={g} value={g}>{g || 'Chưa chọn'}</option>)}</select></div>
            <div className="field"><label htmlFor="username">Tên đăng nhập</label>{input('username', { autoComplete: 'username', placeholder: 'vd: minh.anh (để trống nếu không dùng)' })}</div>
            <div className="field"><label htmlFor="email">Email</label>{input('email', { type: 'email', autoComplete: 'email', placeholder: 'ten@truong.edu.vn' })}</div>
            <div className="field" style={{ gridColumn: '1 / -1' }}><label htmlFor="address">Địa chỉ</label>{input('address', { autoComplete: 'street-address' })}</div>
            {/* Nhận email khi giảng viên đặt lịch học, hạn nộp, nhắc học (server/app/reminders.py) */}
            <label className="check" style={{ gridColumn: '1 / -1' }}><input type="checkbox" checked={f.emailNotify} onChange={(e) => set('emailNotify', e.target.checked)} />Nhận email nhắc lịch học, hạn nộp bài và nhắc học{!f.email && ' (cần nhập email ở trên)'}</label>
          </div>
        </Card>

        {teacher ? (
          <Card title={<span className="tp-title"><GraduationCap size={17} />Hồ sơ giảng dạy</span>} sub="Thông tin này hiện trên các khóa học của bạn.">
            <div className="grid half profile-grid" style={{ gap: 16 }}>
              <div className="field"><label htmlFor="school">Trường / cơ sở đào tạo</label>{input('school', { placeholder: 'Ví dụ: Trường Đại học Kinh tế' })}</div>
              <div className="field"><label htmlFor="unit">Khoa / bộ môn</label>{input('unit', { placeholder: 'Ví dụ: Khoa Kinh tế' })}</div>
              <div className="field"><label htmlFor="major">Ngành dạy</label>{input('major', { list: 'majors', placeholder: 'Chọn từ gợi ý hoặc tự gõ' })}<datalist id="majors">{MAJORS.map((m) => <option key={m} value={m} />)}</datalist></div>
              <div className="field"><label htmlFor="years">Số năm giảng dạy</label><input id="years" className="input" type="number" min={0} max={60} value={f.years} onChange={(e) => set('years', Number(e.target.value))} /></div>
              <div className="field" style={{ gridColumn: '1 / -1' }}><label htmlFor="specialty">Chuyên môn, môn phụ trách</label>{input('specialty', { placeholder: 'Ví dụ: Kinh tế vi mô, Nguyên lý kinh tế học' })}</div>
              <div className="field" style={{ gridColumn: '1 / -1' }}><label htmlFor="bio">Giới thiệu ngắn</label><textarea id="bio" className="textarea" style={{ height: 96, padding: 11 }} placeholder="Vài dòng về kinh nghiệm, hướng nghiên cứu…" value={f.bio} onChange={(e) => set('bio', e.target.value)} /></div>
            </div>
          </Card>
        ) : (
          <Card title="Lớp học"><div className="field" style={{ marginBottom: 0 }}><label htmlFor="unit">Lớp</label>{input('unit', { placeholder: 'Ví dụ: KT-K47' })}</div></Card>
        )}

        <div className="flex center gap-12">
          <button className="btn primary" disabled={busy}><Save size={15} />{busy ? 'Đang lưu…' : 'Lưu hồ sơ'}</button>
          {msg && <span className={`small ${msg.ok ? '' : ''}`} style={{ color: msg.ok ? 'var(--accent-strong)' : 'var(--danger)' }}>{msg.text}</span>}
        </div>
      </form>

      <form onSubmit={savePw} className="mt-24">
        <Card title={<span className="tp-title"><KeyRound size={17} />Đổi mật khẩu</span>}>
          <div className="grid tp-grid3" style={{ gap: 16 }}>
            <div className="field"><label htmlFor="old">Mật khẩu hiện tại</label><input id="old" className="input" type="password" autoComplete="current-password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} /></div>
            <div className="field"><label htmlFor="next">Mật khẩu mới</label><input id="next" className="input" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></div>
            <div className="field"><label htmlFor="again">Nhập lại mật khẩu mới</label><input id="again" className="input" type="password" autoComplete="new-password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} /></div>
          </div>
          <div className="flex center gap-12"><button className="btn" disabled={!pw.old || !pw.next}><KeyRound size={15} />Đổi mật khẩu</button>{pwMsg && <span className="small" style={{ color: pwMsg.ok ? 'var(--accent-strong)' : 'var(--danger)' }}>{pwMsg.text}</span>}</div>
        </Card>
      </form>
    </PageFrame>
  );
}
