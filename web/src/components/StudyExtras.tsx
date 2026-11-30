// Đặt lịch phòng học nhóm (cập nhật 2026-11-27): giờ bắt đầu + kết thúc, chặn trùng giờ, chủ phòng + thư ký, tệp trước và sau buổi.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Trash2, UserPlus, DoorOpen, LogIn, LogOut, Paperclip, Upload, FileText, X } from 'lucide-react';
import { Card } from '@/components/ui';
import { notifyCalendarChanged } from '@/lib/calendarUpdates';
import { api, withToken, type StudySchedule, type ScheduleFile } from '@/services/api';

// Khớp với quy tắc phía máy chủ (server/app/study.py: MIN_LEAD_MIN, MIN_LEN_MIN, MAX_LEN_H)
const LEAD_MIN = 30, MIN_LEN = 30, MAX_LEN_H = 8;
const fmt = (iso: string) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
const hm = (iso: string) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
const errMsg = (e: unknown, d: string) => (e instanceof Error ? e.message : d);
/** Date -> chuỗi cho ô datetime-local (giờ máy người dùng). */
const local = (d: Date) => { const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
/** Giờ bắt đầu sớm nhất: hiện tại + 30 phút, làm tròn lên 5 phút. */
const earliest = () => { const d = new Date(Date.now() + LEAD_MIN * 60000); d.setSeconds(0, 0); d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5); return d; };
const PHASE = { 'sap-dien-ra': ['Sắp diễn ra', ''], 'dang-dien-ra': ['Đang diễn ra', 'ok'], 'da-ket-thuc': ['Đã kết thúc', 'muted'] } as const;

/** Kiểm tra giờ ngay trên giao diện; máy chủ vẫn kiểm tra lại. Trả về câu lỗi hoặc ''. */
export function checkTimes(start: string, end: string, now = Date.now()): string {
  if (!start || !end) return 'Hãy chọn giờ bắt đầu và giờ kết thúc.';
  const s = new Date(start).getTime(), e = new Date(end).getTime();
  if (s < now + (LEAD_MIN - 1) * 60000) return `Giờ bắt đầu phải cách hiện tại ít nhất ${LEAD_MIN} phút (sớm nhất ${hm(new Date(now + LEAD_MIN * 60000).toISOString())}).`;
  if (e <= s) return 'Giờ kết thúc phải sau giờ bắt đầu.';
  if (e - s < MIN_LEN * 60000) return `Buổi học phải kéo dài ít nhất ${MIN_LEN} phút.`;
  if (e - s > MAX_LEN_H * 3600000) return `Một buổi dài tối đa ${MAX_LEN_H} giờ.`;
  return '';
}

/** Lịch phòng học: đặt giờ, mời theo tên đăng nhập, nhận tham gia, chủ phòng + thư ký, tài liệu trước buổi và bản tổng hợp sau buổi. */
export function StudySchedules({ onOpened }: { onOpened?: () => void }) {
  const [list, setList] = useState<StudySchedule[]>([]);
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState('');
  const [openId, setOpenId] = useState('');
  const load = useCallback(() => api.study.schedules().then(setList).catch(() => undefined), []);
  useEffect(() => { void load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  const run = async (f: () => Promise<unknown>, fail: string) => { setErr(''); try { await f(); notifyCalendarChanged(); await load(); } catch (x) { setErr(errMsg(x, fail)); } };

  const upcoming = list.filter((s) => s.phase !== 'da-ket-thuc'), past = list.filter((s) => s.phase === 'da-ket-thuc');
  return (
    <Card title="Lịch phòng học" sub={`Đặt trước ít nhất ${LEAD_MIN} phút, mỗi buổi từ ${MIN_LEN} phút. Một người không ở hai phòng trùng giờ.`}
      aside={<button className="btn sm" onClick={() => setAdding((a) => !a)}><CalendarClock size={14} />{adding ? 'Đóng' : 'Đặt lịch'}</button>}>
      {adding && <ScheduleForm onDone={async () => { setAdding(false); notifyCalendarChanged(); await load(); }} />}
      {err && <div className="note err" style={{ marginBottom: 8 }}>{err}</div>}
      {list.length === 0 && !adding && <p className="small muted" style={{ margin: 0 }}>Chưa có lịch nào.</p>}
      <div className="sched-list">
        {[...upcoming, ...past].map((s) => (
          <ScheduleItem key={s.id} s={s} expanded={openId === s.id} toggle={() => setOpenId(openId === s.id ? '' : s.id)}
            onJoin={() => run(() => api.study.joinSchedule(s.id), 'Không tham gia được')}
            onLeave={() => { if (window.confirm('Rời phòng này?')) void run(() => api.study.leaveSchedule(s.id), 'Không rời được'); }}
            onOpen={() => run(async () => { await api.study.openSchedule(s.id); onOpened?.(); }, 'Không mở được bàn')}
            onDelete={() => { if (window.confirm('Xóa lịch này? Người được mời sẽ nhận thông báo hủy.')) void run(() => api.study.deleteSchedule(s.id), 'Không xóa được lịch'); }}
            onSecretary={(uid) => run(() => api.study.setSecretary(s.id, uid), 'Không đổi được thư ký')}
            onUpload={(kind, f) => run(() => api.study.uploadScheduleFile(s.id, kind, f), 'Không tải tệp lên được')}
            onDeleteFile={(fid) => { if (window.confirm('Xóa tệp này?')) void run(() => api.study.deleteScheduleFile(fid), 'Không xóa được tệp'); }} />
        ))}
      </div>
    </Card>
  );
}

function ScheduleForm({ onDone }: { onDone: () => void }) {
  const first = earliest();
  const [title, setTitle] = useState('');
  const [start, setStart] = useState(local(first));
  const [end, setEnd] = useState(local(new Date(first.getTime() + 60 * 60000)));
  const [names, setNames] = useState('');
  const [secretary, setSecretary] = useState('');
  const [openAll, setOpenAll] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // đổi giờ bắt đầu thì giữ nguyên độ dài buổi
  const changeStart = (v: string) => { const len = new Date(end).getTime() - new Date(start).getTime(); setStart(v); if (v && len > 0) setEnd(local(new Date(new Date(v).getTime() + len))); };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (title.trim().length < 2) { setErr('Hãy đặt tên cho buổi học.'); return; }
    const bad = checkTimes(start, end); if (bad) { setErr(bad); return; }
    setBusy(true);
    try {
      await api.study.createSchedule({ title, startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString(), usernames: names.split(/[\s,;]+/).filter(Boolean), openAll, secretary: secretary.trim() });
      onDone();
    } catch (x) { setErr(errMsg(x, 'Không đặt được lịch')); }
    setBusy(false);
  };
  const live = checkTimes(start, end);
  return (
    <form className="sched-form" onSubmit={submit}>
      <input className="input" placeholder="Tên buổi, ví dụ: Ôn Vi mô tối thứ Sáu" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
      <div className="sched-times">
        <label className="field"><span className="small muted">Bắt đầu</span><input className="input" type="datetime-local" min={local(earliest())} value={start} onChange={(e) => changeStart(e.target.value)} /></label>
        <label className="field"><span className="small muted">Kết thúc</span><input className="input" type="datetime-local" min={start} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
      </div>
      {live && start && end && <div className="small err-text">{live}</div>}
      <input className="input" placeholder="Mời theo tên đăng nhập, cách nhau bằng dấu phẩy" value={names} onChange={(e) => setNames(e.target.value)} />
      <input className="input" placeholder="Thư ký (tên đăng nhập, để trống = bạn kiêm thư ký)" value={secretary} maxLength={40} onChange={(e) => setSecretary(e.target.value)} />
      <label className="check"><input type="checkbox" checked={openAll} onChange={(e) => setOpenAll(e.target.checked)} />Mở cho mọi thành viên: ai cũng thấy lịch và tự bấm «Tham gia»</label>
      {err && <div className="note err">{err}</div>}
      <div className="flex gap-8"><button className="btn primary sm" disabled={busy}>{busy ? 'Đang đặt…' : 'Đặt lịch và gửi lời mời'}</button></div>
    </form>
  );
}

function ScheduleItem({ s, expanded, toggle, onJoin, onLeave, onOpen, onDelete, onSecretary, onUpload, onDeleteFile }: {
  s: StudySchedule; expanded: boolean; toggle: () => void; onJoin: () => void; onLeave: () => void; onOpen: () => void; onDelete: () => void;
  onSecretary: (uid: string) => void; onUpload: (kind: 'truoc' | 'tong-hop', f: File) => void; onDeleteFile: (fid: string) => void;
}) {
  const [label, tone] = PHASE[s.phase];
  const member = s.mine || s.joined;
  const before = s.files.filter((f) => f.kind === 'truoc'), after = s.files.filter((f) => f.kind === 'tong-hop');
  const canPre = (s.mine || s.isSecretary) && s.phase === 'sap-dien-ra';
  const canSum = s.isSecretary && s.phase === 'da-ket-thuc';
  return (
    <div className={`sched-item ${s.phase === 'da-ket-thuc' ? 'done' : ''}`}>
      <div className="sched-row">
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>{s.title}</b> <span className={`badge ${tone}`}>{label}</span>{s.openAll && <span className="badge">Mở cho mọi người</span>}
          <div className="small muted">{fmt(s.startAt)} – {hm(s.endAt)} · Chủ phòng {s.mine ? 'bạn' : s.ownerName} · Thư ký {s.isSecretary ? 'bạn' : s.secretaryName}</div>
          <div className="small muted">{s.participants.length} người tham gia{s.invitees.length ? ` · chờ nhận lời: ${s.invitees.join(', ')}` : ''}</div>
        </div>
        {s.tableId && member && s.phase !== 'da-ket-thuc' ? <Link className="btn sm primary" to={`/hoc-chung?moi=${s.tableId}`}><DoorOpen size={14} />Vào bàn</Link>
          : s.canOpen ? <button className="btn sm primary" onClick={onOpen}><DoorOpen size={14} />Mở bàn</button>
          : s.mine && s.phase === 'sap-dien-ra' ? <span className="chip" title="Chủ phòng mở bàn được từ 15 phút trước giờ bắt đầu">Mở bàn lúc {hm(s.openFrom)}</span>
          : !member && s.phase !== 'da-ket-thuc' ? <button className="btn sm primary" onClick={onJoin}><LogIn size={14} />Tham gia</button>
          : member && !s.mine && s.phase === 'sap-dien-ra' ? <span className="chip ok">Đã tham gia</span> : null}
        {member && <button className="btn sm ghost" onClick={toggle}><Paperclip size={14} />Tệp ({s.files.length})</button>}
        {!s.mine && s.joined && s.phase === 'sap-dien-ra' && <button className="icon-btn" title="Rời phòng" onClick={onLeave}><LogOut size={15} /></button>}
        {s.mine && <button className="icon-btn" title="Xóa lịch" onClick={onDelete}><Trash2 size={15} /></button>}
      </div>
      {expanded && member && (
        <div className="sched-more">
          {s.mine && s.phase === 'sap-dien-ra' && (
            <label className="field sched-sec"><span className="small muted">Thư ký (chọn trong người đã tham gia)</span>
              <select className="input" value={s.secretaryId} onChange={(e) => onSecretary(e.target.value)}>
                {s.participants.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === s.participants[0]?.id ? ' (chủ phòng)' : ''}</option>)}
              </select>
            </label>
          )}
          <FileGroup title="Tài liệu trước buổi" hint={canPre ? 'Chủ phòng hoặc thư ký tải lên trước giờ bắt đầu để mọi người đọc trước.' : 'Chủ phòng hoặc thư ký tải lên trước giờ bắt đầu.'}
            files={before} canAdd={canPre} onAdd={(f) => onUpload('truoc', f)} onDelete={s.mine ? onDeleteFile : undefined} />
          <FileGroup title="Bản tổng hợp sau buổi" hint={canSum ? 'Bạn là thư ký: tải bản tổng hợp nội dung buổi học.' : 'Chỉ thư ký tải lên, sau khi buổi học kết thúc.'}
            files={after} canAdd={canSum} onAdd={(f) => onUpload('tong-hop', f)} onDelete={s.isSecretary ? onDeleteFile : undefined} />
        </div>
      )}
    </div>
  );
}

function FileGroup({ title, hint, files, canAdd, onAdd, onDelete }: { title: string; hint: string; files: ScheduleFile[]; canAdd: boolean; onAdd: (f: File) => void; onDelete?: (fid: string) => void }) {
  const pick = useRef<HTMLInputElement>(null);
  return (
    <div className="sched-files">
      <div className="flex between center"><b className="small">{title}</b>
        {canAdd && <><button className="btn sm" onClick={() => pick.current?.click()}><Upload size={14} />Tải tệp</button>
          <input ref={pick} type="file" hidden accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.zip,.png,.jpg,.jpeg,.webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) onAdd(f); e.target.value = ''; }} /></>}
      </div>
      <div className="small muted">{hint}</div>
      {files.length === 0 ? <div className="small muted">Chưa có tệp.</div> : files.map((f) => (
        <div key={f.id} className="sched-file">
          <FileText size={14} /><a href={withToken(`/api/study/schedule-files/${f.id}`)} target="_blank" rel="noreferrer">{f.name}</a>
          <span className="small muted">{(f.size / 1024).toFixed(0)} KB · {f.uploader}</span>
          {onDelete && <button className="icon-btn" title="Xóa tệp" onClick={() => onDelete(f.id)}><X size={14} /></button>}
        </div>
      ))}
    </div>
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
