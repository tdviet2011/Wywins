// Đặt lịch học nhóm và mời bạn vào bàn bằng tên đăng nhập.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Trash2, UserPlus, DoorOpen } from 'lucide-react';
import { Card } from '@/components/ui';
import { api, type StudySchedule } from '@/services/api';

const fmt = (iso: string) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
const errMsg = (e: unknown, d: string) => (e instanceof Error ? e.message : d);

/** Lịch bàn học: đặt giờ, mời theo tên đăng nhập; lời mời và lời nhắc gửi qua chuông thông báo. */
export function StudySchedules({ onOpened }: { onOpened?: () => void }) {
  const [list, setList] = useState<StudySchedule[]>([]);
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState('');
  const [names, setNames] = useState('');
  const [err, setErr] = useState('');
  const [adding, setAdding] = useState(false);
  const load = useCallback(() => api.study.schedules().then(setList).catch(() => undefined), []);
  useEffect(() => { void load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (title.trim().length < 2 || !when) { setErr('Hãy nhập tên buổi học và chọn thời gian.'); return; }
    try {
      await api.study.createSchedule(title, new Date(when).toISOString(), names.split(/[\s,;]+/).filter(Boolean));
      setTitle(''); setWhen(''); setNames(''); setAdding(false); await load();
    } catch (x) { setErr(errMsg(x, 'Không đặt được lịch')); }
  };
  const open = async (id: string) => { try { await api.study.openSchedule(id); onOpened?.(); await load(); } catch (x) { setErr(errMsg(x, 'Không mở được bàn')); } };
  const del = async (id: string) => { if (!window.confirm('Xóa lịch này? Người được mời sẽ nhận thông báo hủy.')) return; try { await api.study.deleteSchedule(id); await load(); } catch (x) { setErr(errMsg(x, 'Không xóa được lịch')); } };

  return (
    <Card title="Lịch bàn học" sub="Đặt giờ, mời bạn theo tên đăng nhập. Lời mời hiện ở chuông thông báo." aside={<button className="btn sm" onClick={() => setAdding((a) => !a)}><CalendarClock size={14} />{adding ? 'Đóng' : 'Đặt lịch'}</button>}>
      {adding && (
        <form className="sched-form" onSubmit={submit}>
          <input className="input" placeholder="Tên buổi, ví dụ: Ôn Vi mô tối thứ Sáu" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
          <input className="input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          <input className="input" placeholder="Tên đăng nhập người được mời, cách nhau bằng dấu phẩy" value={names} onChange={(e) => setNames(e.target.value)} />
          <div className="flex gap-8"><button className="btn primary sm">Đặt lịch và gửi lời mời</button></div>
        </form>
      )}
      {err && <div className="note err" style={{ marginBottom: 8 }}>{err}</div>}
      {list.length === 0 && !adding && <p className="small muted" style={{ margin: 0 }}>Chưa có lịch nào sắp tới.</p>}
      <div className="sched-list">
        {list.map((s) => (
          <div key={s.id} className="sched-item">
            <div style={{ flex: 1, minWidth: 0 }}>
              <b>{s.title}</b>
              <div className="small muted">{fmt(s.startAt)} · {s.mine ? (s.invitees.length ? `mời ${s.invitees.join(', ')}` : 'chưa mời ai') : `do ${s.ownerName} mời`}</div>
            </div>
            {s.tableId ? <Link className="btn sm primary" to={`/hoc-chung?moi=${s.tableId}`}><DoorOpen size={14} />Vào bàn</Link>
              : s.mine ? <button className="btn sm primary" onClick={() => open(s.id)}><DoorOpen size={14} />Mở bàn</button> : <span className="chip">Chờ mở bàn</span>}
            {s.mine && <button className="icon-btn" title="Xóa lịch" onClick={() => del(s.id)}><Trash2 size={15} /></button>}
          </div>
        ))}
      </div>
    </Card>
  );
}

/** Mời một người vào bàn đang ngồi bằng tên đăng nhập, lời mời gửi vào chuông thông báo của họ. */
export function InviteByName({ tableId }: { tableId: string }) {
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const [bad, setBad] = useState(false);
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); if (!name.trim()) return;
    try { const r = await api.study.inviteUser(tableId, name); setBad(false); setMsg(r.already ? 'Bạn ấy đã có lời mời chưa xem.' : `Đã gửi lời mời cho ${r.name ?? name}.`); setName(''); }
    catch (x) { setBad(true); setMsg(errMsg(x, 'Không gửi được lời mời')); }
    setTimeout(() => setMsg(''), 5000);
  };
  return (
    <form className="invite-name" onSubmit={send}>
      <input className="input" placeholder="Mời theo tên đăng nhập" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
      <button className="btn sm" disabled={!name.trim()}><UserPlus size={14} />Mời</button>
      {msg && <span className={`small ${bad ? 'err-text' : 'muted'}`}>{msg}</span>}
    </form>
  );
}
