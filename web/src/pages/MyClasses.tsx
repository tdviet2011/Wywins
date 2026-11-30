// Lớp của tôi (server/app/access.py, 2026-11-29): giảng viên gán học viên (theo Gmail) vào mã lớp một lần,
// rồi dùng lại khi cấp quyền xem cho nhiều khóa học. Lớp này không ghi đè trường "Lớp" học viên tự khai ở Hồ sơ.
import { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Loader2, Trash2, X } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Empty, TableViewport } from '@/components/ui';
import { ClassImport } from '@/components/AccessTools';
import { api } from '@/services/api';
import type { ClassMember, ClassSummary } from '@/types/domain';

export default function MyClasses() {
  const [data, setData] = useState<{ classes: ClassSummary[]; members: ClassMember[] } | null>(null);
  const [cls, setCls] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const load = () => api.classes.list().then(setData).catch((e) => setErr(e instanceof Error ? e.message : 'Không tải được danh sách lớp'));
  useEffect(() => { void load(); }, []);

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key); setErr('');
    try { await fn(); await load(); } catch (e) { setErr(e instanceof Error ? e.message : 'Không thực hiện được'); } finally { setBusy(''); }
  };
  const members = useMemo(() => (data?.members ?? []).filter((x) => (!cls || x.classCode === cls) &&
    (!q.trim() || `${x.email} ${x.name ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))), [data, cls, q]);
  const move = (x: ClassMember) => {
    const to = window.prompt(`Chuyển ${x.email} từ lớp ${x.classCode} sang mã lớp:`, x.classCode)?.trim();
    if (to && to.toUpperCase() !== x.classCode) void run(`m-${x.email}-${x.classCode}`, () => api.classes.move(x.email, x.classCode, to));
  };

  return (
    <PageFrame crumbs={[{ label: 'Lớp của tôi' }]}>
      <PageHead title="Lớp của tôi" lead="Gán học viên vào lớp theo Gmail một lần, rồi chọn lớp khi cấp quyền xem cho từng khóa học. Thêm hoặc gỡ học viên ở đây thì quyền xem của mọi khóa đã cấp cho lớp đó cập nhật ngay." />
      <div className="grid two">
        <Card title="Thêm học viên vào lớp"><ClassImport defaultCode={cls} onDone={(codes) => { void load(); if (codes.length === 1) setCls(codes[0]); }} /></Card>
        <Card title="Các lớp" sub={data ? `${data.classes.length} lớp · ${data.members.length} dòng` : undefined}>
          {!data ? <p className="small muted"><Loader2 size={14} className="spin" /> Đang tải…</p>
            : data.classes.length === 0 ? <Empty title="Chưa có lớp nào">Tải tệp Excel (Email + Mã lớp) hoặc nhập tay ở khung bên cạnh.</Empty>
            : (
              <div className="acc-class-list">{data.classes.map((c) => (
                <div key={c.code} className={`acc-class ${cls === c.code ? 'on' : ''}`}>
                  <button type="button" className="acc-class-name" onClick={() => setCls(cls === c.code ? '' : c.code)}><span className="mono">{c.code}</span><small>{c.count} học viên</small></button>
                  <button type="button" className="icon-btn" title={`Xóa lớp ${c.code}`} disabled={!!busy} onClick={() => { if (window.confirm(`Xóa lớp ${c.code} (${c.count} học viên)? Học viên trong lớp sẽ mất quyền xem các khóa chỉ cấp cho lớp này.`)) void run(`c-${c.code}`, () => api.classes.removeClass(c.code)); }}>{busy === `c-${c.code}` ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}</button>
                </div>))}</div>
            )}
        </Card>
      </div>
      {err && <div className="note err mt-12" role="alert">{err}</div>}
      {data && data.members.length > 0 && (
        <Card title={cls ? `Học viên lớp ${cls}` : 'Tất cả học viên'} sub={`${members.length} dòng`} flush
          aside={<div className="flex gap-8 wrap">
            <input className="input" style={{ width: 200 }} placeholder="Tìm email hoặc tên" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="select" style={{ width: 'auto' }} value={cls} onChange={(e) => setCls(e.target.value)}><option value="">Mọi lớp</option>{data.classes.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}</select>
          </div>}>
          <TableViewport><table className="table">
            <thead><tr><th>Học viên</th><th>Mã lớp</th><th>Tài khoản</th><th>Ngày thêm</th><th /></tr></thead>
            <tbody>{members.map((x) => {
              const key = `${x.email}-${x.classCode}`;
              return (
                <tr key={key}>
                  <td><div style={{ fontWeight: 600 }}>{x.name ?? '—'}</div><div className="small muted">{x.email}</div></td>
                  <td className="mono">{x.classCode}</td>
                  <td className="small">{x.registered ? 'Đã đăng nhập Google' : <span style={{ color: 'var(--warn)' }}>Chưa có tài khoản</span>}</td>
                  <td className="small mono">{x.addedAt}</td>
                  <td><div className="flex gap-8">
                    <button className="btn sm ghost" disabled={!!busy} onClick={() => move(x)}>{busy === `m-${key}` ? <Loader2 size={13} className="spin" /> : <ArrowRightLeft size={13} />}Chuyển lớp</button>
                    <button className="btn sm ghost" disabled={!!busy} onClick={() => void run(`r-${key}`, () => api.classes.remove([{ email: x.email, classCode: x.classCode }]))}>{busy === `r-${key}` ? <Loader2 size={13} className="spin" /> : <X size={13} />}Gỡ khỏi lớp</button>
                  </div></td>
                </tr>);
            })}
            {members.length === 0 && <tr><td colSpan={5} className="small muted">Không có học viên khớp bộ lọc.</td></tr>}
            </tbody>
          </table></TableViewport>
        </Card>
      )}
    </PageFrame>
  );
}
