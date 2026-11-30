// Quyền truy cập của một khóa học (server/app/access.py, 2026-11-29): chọn Công khai / Theo lớp,
// xem ai đang xem được và vì sao (lớp nào, thêm riêng), thêm riêng hoặc chặn từng học viên chỉ trong khóa này.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, Loader2, RotateCcw, UserPlus, X } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Empty, TableViewport } from '@/components/ui';
import { withCourse } from '@/lib/withCourse';
import { AccessSettings } from '@/components/AccessTools';
import { useApp } from '@/services/store/AppStore';
import { api } from '@/services/api';
import type { AccessPerson, Course, CourseAccessInfo } from '@/types/domain';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function Inner({ course }: { course: Course }) {
  const { refresh } = useApp();
  const [info, setInfo] = useState<CourseAccessInfo | null>(null);
  const [q, setQ] = useState('');
  const [cls, setCls] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const load = () => api.access.get(course.id).then(setInfo).catch((e) => setErr(e instanceof Error ? e.message : 'Không tải được danh sách'));
  useEffect(() => { void load(); }, [course.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (key: string, run: () => Promise<CourseAccessInfo>) => {
    setBusy(key); setErr('');
    try { setInfo(await run()); } catch (e) { setErr(e instanceof Error ? e.message : 'Không thực hiện được'); } finally { setBusy(''); }
  };
  const addPerson = (kind: 'them' | 'chan') => {
    const e = email.trim().toLowerCase();
    if (!EMAIL_RE.test(e)) { setErr('Email không hợp lệ.'); return; }
    void act(`form-${kind}`, () => api.access.person(course.id, e, kind)).then(() => setEmail(''));
  };

  const people = useMemo(() => (info?.people ?? []).filter((p) =>
    (!cls || (cls === '__rieng' ? p.added : cls === '__chan' ? p.blocked : p.classes.includes(cls))) &&
    (!q.trim() || `${p.email} ${p.name ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))), [info, q, cls]);
  const viewing = info?.people.filter((p) => p.canView).length ?? 0;
  const blocked = info?.people.filter((p) => p.blocked).length ?? 0;

  const actions = (p: AccessPerson) => {
    const k = p.email;
    if (p.blocked) return <button className="btn sm" disabled={!!busy} onClick={() => void act(k, () => api.access.clear(course.id, p.email))}><RotateCcw size={13} />Bỏ chặn</button>;
    return (
      <div className="flex gap-8 wrap">
        {p.added && <button className="btn sm ghost" disabled={!!busy} title="Gỡ quyền được thêm riêng" onClick={() => void act(k, () => api.access.clear(course.id, p.email))}><X size={13} />Gỡ</button>}
        <button className="btn sm ghost" disabled={!!busy} title="Chặn học viên này chỉ trong khóa này" onClick={() => { if (window.confirm(`Chặn ${p.email} khỏi khóa ${course.code}? Học viên vẫn ở lớp và vẫn xem được các khóa khác.`)) void act(k, () => api.access.person(course.id, p.email, 'chan')); }}><Ban size={13} />Chặn</button>
      </div>
    );
  };

  return (
    <PageFrame crumbs={[{ label: 'Khóa học', to: '/khoa-hoc' }, { label: course.code, to: `/khoa-hoc/${course.id}` }, { label: 'Quyền truy cập' }]}>
      <PageHead title="Quyền truy cập" lead={<>Ai được xem bài giảng của <b>{course.code} · {course.title}</b>. Thay đổi có hiệu lực ngay, không cần đăng lại bài.</>}
        actions={<Link className="btn" to="/lop-hoc">Quản lý lớp của tôi</Link>} />
      <div className="grid two">
        <Card title="Ai được xem khóa học"><AccessSettings courseId={course.id} onSaved={(r) => { setInfo(r); void refresh(); }} /></Card>
        <Card title="Thêm riêng hoặc chặn một học viên" sub="Chỉ áp dụng cho khóa này">
          <div className="field"><label>Gmail học viên</label><input className="input" type="email" placeholder="ten@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addPerson('them'); }} /></div>
          <div className="flex gap-8 wrap">
            <button className="btn primary sm" disabled={!!busy || !email.trim()} onClick={() => addPerson('them')}>{busy === 'form-them' ? <Loader2 size={14} className="spin" /> : <UserPlus size={14} />}Thêm riêng</button>
            <button className="btn sm" disabled={!!busy || !email.trim()} onClick={() => addPerson('chan')}>{busy === 'form-chan' ? <Loader2 size={14} className="spin" /> : <Ban size={14} />}Chặn</button>
          </div>
          <p className="small muted mt-12"><b>Thêm riêng</b>: xem được dù không thuộc lớp nào được cấp (học ghép, học lại). <b>Chặn</b>: không xem được dù thuộc lớp được cấp; học viên vẫn ở lớp và vẫn xem các khóa khác.</p>
          <p className="small muted">Quyền khớp theo Gmail đã xác minh: học viên cần đăng nhập bằng Google với đúng Gmail này.</p>
        </Card>
      </div>
      {err && <div className="note err mt-12" role="alert">{err}</div>}
      <Card title="Học viên trong danh sách quyền" sub={info ? `${viewing} xem được${blocked ? ` · ${blocked} bị chặn` : ''}` : undefined} flush
        aside={info && info.people.length > 0 ? (
          <div className="flex gap-8 wrap">
            <input className="input" style={{ width: 200 }} placeholder="Tìm email hoặc tên" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="select" style={{ width: 'auto' }} value={cls} onChange={(e) => setCls(e.target.value)}>
              <option value="">Tất cả</option>
              {info.classes.map((c) => <option key={c} value={c}>Lớp {c}</option>)}
              <option value="__rieng">Thêm riêng</option><option value="__chan">Bị chặn</option>
            </select>
          </div>) : undefined}>
        {!info ? <p className="small muted acc-pad"><Loader2 size={14} className="spin" /> Đang tải…</p>
          : info.mode === 'cong-khai' && info.people.length === 0 ? <Empty title="Khóa đang công khai">Mọi học viên có tài khoản đều xem được. Danh sách này chỉ hiện người bạn thêm riêng hoặc chặn.</Empty>
          : info.people.length === 0 ? <Empty title="Chưa có học viên nào">Chọn lớp ở khung bên trên hoặc thêm riêng từng học viên.</Empty>
          : (
            <>
              {info.mode === 'cong-khai' && <div className="note" style={{ margin: '12px 20px 0' }}>Khóa đang công khai: mọi học viên có tài khoản đều xem được, trừ người bị chặn dưới đây.</div>}
              <TableViewport><table className="table">
                <thead><tr><th>Học viên</th><th>Tài khoản</th><th>Nguồn quyền</th><th>Trạng thái</th><th /></tr></thead>
                <tbody>{people.map((p) => (
                  <tr key={p.email}>
                    <td><div style={{ fontWeight: 600 }}>{p.name ?? '—'}</div><div className="small muted">{p.email}</div></td>
                    <td className="small">{p.registered ? 'Đã đăng nhập Google' : <span style={{ color: 'var(--warn)' }}>Chưa có tài khoản</span>}</td>
                    <td><div className="flex gap-8 wrap">{p.classes.map((c) => <span key={c} className="chip">Lớp {c}</span>)}{p.added && <span className="chip violet">Thêm riêng</span>}{info.mode === 'cong-khai' && !p.added && !p.classes.length && <span className="chip">Công khai</span>}</div></td>
                    <td>{p.blocked ? <span className="badge danger">Bị chặn</span> : p.canView ? <span className="badge ok">Xem được</span> : <span className="badge">Không xem được</span>}</td>
                    <td>{busy === p.email ? <Loader2 size={15} className="spin" /> : actions(p)}</td>
                  </tr>))}
                  {people.length === 0 && <tr><td colSpan={5} className="small muted">Không có học viên khớp bộ lọc.</td></tr>}
                </tbody>
              </table></TableViewport>
            </>
          )}
      </Card>
    </PageFrame>
  );
}
export default withCourse(Inner);
