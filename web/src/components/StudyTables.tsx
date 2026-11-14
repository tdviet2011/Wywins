/**
 * Khối học nhóm ở thanh bên và các phần dùng chung: ghế ngồi, nút vào bàn, số liệu tổng.
 * Giảng viên thấy số và tên học viên đang ngồi; học viên thấy danh sách bàn để vào.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, LogOut, DoorOpen, Mic, Users, Lock } from 'lucide-react';
import { api, type StudySummary } from '@/services/api';
import { useApp } from '@/services/store/AppStore';
import type { StudyTable } from '@/types/study';
import { useStudy } from '@/lib/useStudy';
import { GrowTree } from '@/components/GrowTree';

export const initial = (name: string) => name.trim().split(/\s+/).slice(-1)[0]?.[0]?.toUpperCase() ?? '?';

export function Seats({ t, max = 6 }: { t: StudyTable; max?: number }) {
  return (
    <div className="seats">
      {t.members.slice(0, max).map((m) => (
        <span key={m.userId} className={`seat ${m.online ? 'on' : ''} ${m.me ? 'me' : ''} ${m.role === 'giang-vien' ? 'gv' : ''}`} title={`${m.role === 'giang-vien' ? 'Giảng viên ' : ''}${m.title ? m.title + ' ' : ''}${m.name}${m.online ? ' · đang online' : ' · vắng'}`}>{initial(m.name)}</span>
      ))}
      {Array.from({ length: Math.max(0, Math.min(t.memberCount, max) - t.members.length) }).map((_, i) => <span key={`h${i}`} className="seat" title="Bàn có mật khẩu, tên được ẩn">?</span>)}
      {Array.from({ length: Math.max(0, Math.min(t.capacity, max) - Math.max(t.members.length, t.memberCount)) }).map((_, i) => <span key={i} className="seat vacant" />)}
    </div>
  );
}

/** Học nhóm đang mở: giảng viên thấy số bàn, số học viên và tên học viên (không thấy nội dung trao đổi). */
export function useStudySummary() {
  const [s, setS] = useState<StudySummary | null>(null);
  const reload = useCallback(() => api.study.summary().then(setS).catch(() => undefined), []);
  // đang chờ người mở bàn duyệt thì kiểm tra dày hơn (4 giây) để vào bàn là thấy ngay
  const waiting = Object.values(s?.requests ?? {}).includes('cho');
  useEffect(() => { void reload(); const t = setInterval(reload, waiting ? 4000 : 20000); return () => clearInterval(t); }, [reload, waiting]);
  return { s, reload };
}
export const useStudyTotal = () => useStudySummary().s?.total ?? null;

/** Nút tham gia: bàn có mật khẩu thì hỏi mật khẩu trước. */
export function JoinButton({ t, join, full }: { t: StudyTable; join: (id: string, pw?: string) => Promise<unknown>; full: boolean }) {
  const [ask, setAsk] = useState(false);
  const [pw, setPw] = useState('');
  if (!t.locked || !ask) return <button className="btn sm" disabled={full} onClick={() => (t.locked ? setAsk(true) : void join(t.id))}>{t.locked ? <Lock size={13} /> : <DoorOpen size={13} />}{full ? 'Đầy' : 'Tham gia'}</button>;
  return (
    <form className="flex gap-8" onSubmit={(e) => { e.preventDefault(); void join(t.id, pw).then(() => setPw('')); }}>
      <input className="input" autoFocus type="password" placeholder="Mật khẩu bàn" value={pw} onChange={(e) => setPw(e.target.value)} style={{ height: 30, width: 120 }} />
      <button className="btn sm primary" disabled={!pw}>Vào</button>
    </form>
  );
}

function TeacherStudy() {
  const { s, reload } = useStudySummary();
  const total = s?.total ?? null;
  const tablesList = [...new Map((s?.students ?? []).map((x) => [x.tableId, x.table])).entries()];
  const ask = async (tid: string) => { try { await api.study.request(tid); } catch { /* bỏ qua */ } await reload(); };
  const students = s?.students ?? [];
  return (
    <section className="study">
      <div className="study-head"><Link to="/hoc-chung" className="study-title">Học nhóm của học viên</Link></div>
      <Link to="/hoc-chung" className="study-card" style={{ display: "block" }}><div className="flex gap-8 center"><Users size={16} /><b style={{ fontSize: 22, fontFamily: 'var(--font-serif)' }}>{total ?? '–'}</b><span className="study-sub" style={{ margin: 0 }}>bàn đang mở</span></div>
        <div className="study-sub" style={{ margin: '6px 0 0' }}><b>{s?.studentCount ?? '–'}</b> học viên đang ngồi</div>
        {students.length > 0 && (
          <ul className="study-names">
            {students.slice(0, 12).map((x, i) => <li key={i}><span className={`dot ${x.online ? 'on' : ''}`} />{x.name}<span className="study-sub"> · {x.table}</span></li>)}
            {students.length > 12 && <li className="study-sub">và {students.length - 12} học viên khác…</li>}
          </ul>
        )}
      </Link>
      {!s?.myTableId && tablesList.map(([tid, name]) => {
        const st = s?.requests?.[tid];
        return <div key={tid} className="study-ask"><span title={name}>{name}</span>{st === 'cho' ? <i>Đã gửi yêu cầu</i> : <button className="btn sm" onClick={() => ask(tid)}>{st === 'tu-choi' ? 'Xin lại' : 'Xin tham gia'}</button>}</div>;
      })}
    </section>
  );
}

/** Khung "Bàn học nhóm" nằm ở thanh bên trái. */
export function StudyTables() {
  const { user } = useApp();
  return user?.role === 'giang-vien' ? <TeacherStudy /> : <LearnerStudy />;
}

function LearnerStudy() {
  const { courses } = useApp();
  const { tables, mine, error, loaded, create, join, leave } = useStudy();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [courseId, setCourseId] = useState('');
  const [pass, setPass] = useState('');
  const published = courses.filter((c) => c.status === 'da-xuat-ban');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return;
    await create(name.trim(), courseId || undefined, pass.trim() || undefined);
    setName(''); setCourseId(''); setPass(''); setAdding(false);
  };

  return (
    <section className="study">
      <div className="study-head">
        <Link to="/hoc-chung" className="study-title">Bàn học nhóm</Link>
        <button className="icon-btn study-add" title="Mở bàn mới" onClick={() => setAdding((a) => !a)}><Plus size={16} /></button>
      </div>
      {adding && (
        <form className="study-form" onSubmit={submit}>
          <input className="input" autoFocus placeholder="Tên bàn, ví dụ: Ôn Vi mô tối nay" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          <input className="input" type="password" autoComplete="new-password" placeholder="Mật khẩu bàn (tùy chọn)" value={pass} maxLength={40} onChange={(e) => setPass(e.target.value)} />
          <select className="select" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
            <option value="">Không gắn khóa học</option>
            {published.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
          </select>
          <div className="flex gap-8"><button className="btn sm primary" disabled={name.trim().length < 2}>Mở bàn</button><button type="button" className="btn sm ghost" onClick={() => setAdding(false)}>Hủy</button></div>
        </form>
      )}
      {error && <div className="study-err">{error}</div>}
      {loaded && tables.length === 0 && !adding && <p className="study-empty">Chưa có bàn nào, hãy mở bàn đầu tiên.</p>}
      <div className="study-list">
        {tables.map((t) => {
          const full = t.memberCount >= t.capacity;
          return (
            <div key={t.id} className={`study-card ${t.joined ? 'mine' : ''}`}>
              <div className="study-name">{t.locked && <Lock size={12} style={{ marginRight: 4 }} />}{t.name}</div>
              {t.courseCode && <div className="study-sub">{t.courseCode}</div>}
              <Seats t={t} />
              {t.joined && <GrowTree ageSec={t.ageSec} compact />}
              {t.pendingRequests.length > 0 && <Link to="/hoc-chung" className="study-err" style={{ display: 'block' }}>{t.pendingRequests.length} giảng viên xin tham gia, bấm để duyệt</Link>}
              <div className="study-foot">
                <span className="study-count">{t.memberCount}/{t.capacity} chỗ{t.onlineCount > 0 && <> · <i className="live" />{t.onlineCount} online</>}</span>
                {t.joined
                  ? <button className="btn sm ghost" onClick={() => leave(t.id)}><LogOut size={13} />Rời bàn</button>
                  : <JoinButton t={t} join={join} full={full} />}
              </div>
            </div>
          );
        })}
      </div>
      {mine && <p className="study-mic"><Mic size={12} />Mic và camera bật ở trang Bàn học nhóm</p>}
    </section>
  );
}
