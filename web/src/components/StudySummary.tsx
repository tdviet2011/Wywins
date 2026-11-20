/**
 * Tổng kết buổi học nhóm: tab "Thảo luận | Tổng kết" bên phải bàn học, khung soạn bản nháp cho chủ bàn
 * và khung xem bản đã chia sẻ (người được giao đánh dấu nhiệm vụ xong). Dùng lại ở trang /hoc-chung/tong-ket.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bot, CheckCircle2, Circle, ClipboardCheck, MessagesSquare, Plus, Send, Trash2, X } from 'lucide-react';
import { summariesApi, type StudySummaryDoc, type SummaryTask } from '@/services/api-summaries';
import type { StudyTable } from '@/types/study';
import '@/styles/summary.css';

const fmt = (iso: string | null) => { if (!iso) return ''; const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }); };
const fmtDay = (d: string | null) => (d ? d.split('-').reverse().join('/') : '');
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Có lỗi xảy ra');

/** Hai tab bên phải bàn học. Giữ cả hai tab trong trang (chỉ ẩn) để chat không phải tải lại khi đổi tab. */
export function TableSideTabs({ t, me, children }: { t: StudyTable; me: string; children: ReactNode }) {
  const [tab, setTab] = useState<'chat' | 'sum'>('chat');
  return (
    <div className="ssum-tabs">
      <div className="ssum-tabbar" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'chat'} className={tab === 'chat' ? 'on' : ''} onClick={() => setTab('chat')}><MessagesSquare size={15} />Thảo luận</button>
        <button type="button" role="tab" aria-selected={tab === 'sum'} className={tab === 'sum' ? 'on' : ''} onClick={() => setTab('sum')}><ClipboardCheck size={15} />Tổng kết</button>
      </div>
      <div hidden={tab !== 'chat'}>{children}</div>
      {tab === 'sum' && <StudySummaryPanel t={t} me={me} />}
    </div>
  );
}

/** Nội dung tab "Tổng kết" trong bàn: chủ bàn soạn/duyệt, mọi người xem bản đã chia sẻ. */
export function StudySummaryPanel({ t, me }: { t: StudyTable; me: string }) {
  const [docs, setDocs] = useState<StudySummaryDoc[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [minutes, setMinutes] = useState(180);
  const owner = t.ownerId === me;
  const load = async () => { try { setDocs(await summariesApi.byTable(t.id)); } catch (e) { setErr(errText(e)); } };
  useEffect(() => { void load(); const h = setInterval(load, 15000); return () => clearInterval(h); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.id]);
  const draft = docs?.find((d) => d.status === 'nhap' && d.mine) ?? null;
  const shared = docs?.filter((d) => d.status === 'da-chia-se') ?? [];
  const make = async (ai: boolean) => {
    if (draft && !window.confirm('Soạn lại sẽ thay toàn bộ nội dung bản nháp hiện tại. Tiếp tục?')) return;
    setBusy(true); setErr('');
    try { await summariesApi.draft(t.id, minutes, ai); await load(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  const replace = (d: StudySummaryDoc | null, id?: string) => setDocs((xs) => (xs ?? []).flatMap((x) => (x.id === (d?.id ?? id) ? (d ? [d] : []) : [x])));

  return (
    <div className="ssum ssum-panel">
      {err && <div className="ssum-err">{err}</div>}
      {owner && (
        <div className="ssum-make">
          <p className="ssum-hint">{draft ? 'Soạn lại từ tin nhắn mới nhất:' : 'AI đọc tin nhắn ở tab Thảo luận và soạn bản nháp: câu hỏi, kết luận, nhiệm vụ. Bạn kiểm tra, sửa rồi mới chia sẻ cho cả bàn.'}</p>
          <div className="ssum-row">
            <select className="select" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} title="Đọc tin nhắn trong khoảng thời gian này">
              <option value={60}>Tin nhắn 1 giờ qua</option><option value={180}>Tin nhắn 3 giờ qua</option><option value={1440}>Cả ngày hôm nay</option>
            </select>
            <button type="button" className="btn primary sm" disabled={busy} onClick={() => void make(true)}><Bot size={14} />{draft ? 'AI soạn lại' : 'AI soạn bản nháp'}</button>
            {!draft && <button type="button" className="btn sm" disabled={busy} onClick={() => void make(false)}>Tự viết</button>}
          </div>
        </div>
      )}
      {draft && <SummaryEditor key={draft.id + draft.updatedAt} doc={draft} onChange={(d, id) => replace(d, id)} />}
      {!owner && <p className="ssum-hint">Chủ bàn soạn bản tổng kết. Bạn sẽ thấy ở đây khi chủ bàn duyệt và chia sẻ.</p>}
      {docs && shared.length === 0 && !draft && <p className="ssum-empty">Chưa có bản tổng kết nào được chia sẻ.</p>}
      {shared.map((d, i) => <SummaryView key={d.id} doc={d} me={me} open={i === 0} onChange={(x) => replace(x)} />)}
      <Link className="ssum-all" to="/hoc-chung/tong-ket">Xem mọi bản tổng kết của tôi →</Link>
    </div>
  );
}

/** Sửa một danh sách câu (ý thảo luận hoặc kết luận). */
function ListEdit({ label, items, set, placeholder }: { label: string; items: string[]; set: (x: string[]) => void; placeholder: string }) {
  return (
    <div className="ssum-sec">
      <h5>{label}</h5>
      {items.map((x, i) => (
        <div key={i} className="ssum-item">
          <textarea className="input" rows={2} value={x} maxLength={300} placeholder={placeholder} aria-label={`${label} ${i + 1}`} onChange={(e) => set(items.map((y, j) => (j === i ? e.target.value : y)))} />
          <button type="button" className="ssum-x" title="Bỏ ý này" onClick={() => set(items.filter((_, j) => j !== i))}><X size={14} /></button>
        </div>
      ))}
      <button type="button" className="ssum-add" onClick={() => set([...items, ''])}><Plus size={13} />Thêm</button>
    </div>
  );
}

/** Khung soạn bản nháp của chủ bàn: sửa ý, kết luận, nhiệm vụ; tích "đã kiểm tra" rồi "Duyệt & chia sẻ". */
export function SummaryEditor({ doc, onChange }: { doc: StudySummaryDoc; onChange: (d: StudySummaryDoc | null, id?: string) => void }) {
  const [discussion, setDiscussion] = useState(doc.discussion);
  const [conclusions, setConclusions] = useState(doc.conclusions);
  const [tasks, setTasks] = useState<SummaryTask[]>(doc.tasks);
  const [reviewed, setReviewed] = useState(doc.reviewed);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const setTask = (i: number, p: Partial<SummaryTask>) => setTasks((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const run = async (share: boolean) => {
    setBusy(true); setMsg('');
    try {
      let d = await summariesApi.save(doc.id, { discussion, conclusions, tasks, reviewed });
      if (share) d = await summariesApi.share(doc.id);
      onChange(d);
      if (!share) setMsg('Đã lưu bản nháp.');
    } catch (e) { setMsg(errText(e)); } finally { setBusy(false); }
  };
  const del = async () => {
    if (!window.confirm('Xóa bản nháp này?')) return;
    try { await summariesApi.remove(doc.id); onChange(null, doc.id); } catch (e) { setMsg(errText(e)); }
  };
  return (
    <div className="ssum-doc draft">
      <div className="ssum-head">
        <b>{doc.tableName}</b>
        {doc.aiDraft ? <span className="badge ai"><Bot size={12} />Bản nháp do AI tạo</span> : <span className="badge">Bản nháp</span>}
      </div>
      <p className="ssum-meta">{doc.aiDraft ? `AI đọc ${doc.sourceCount} tin nhắn từ ${fmt(doc.sourceFrom)}. ` : ''}Chỉ bạn (chủ bàn) thấy bản nháp này. Thành viên: {doc.participants.map((p) => p.name).join(', ') || '—'}.</p>
      <ListEdit label="Nội dung thảo luận" items={discussion} set={setDiscussion} placeholder="Câu hỏi hoặc ý đã bàn" />
      <ListEdit label="Kết luận" items={conclusions} set={setConclusions} placeholder="Điều cả bàn đã thống nhất" />
      <div className="ssum-sec">
        <h5>Nhiệm vụ tiếp theo</h5>
        {tasks.map((x, i) => (
          <div key={x.id || i} className="ssum-task-edit">
            <div className="ssum-item">
              <textarea className="input" rows={2} value={x.text} maxLength={300} placeholder="Việc cần làm" aria-label={`Nhiệm vụ ${i + 1}`} onChange={(e) => setTask(i, { text: e.target.value })} />
              <button type="button" className="ssum-x" title="Bỏ nhiệm vụ này" onClick={() => setTasks(tasks.filter((_, j) => j !== i))}><X size={14} /></button>
            </div>
            <div className="ssum-row">
              <select className="select" value={x.assigneeId ?? ''} aria-label="Người phụ trách" onChange={(e) => setTask(i, { assigneeId: e.target.value || null, assigneeName: doc.participants.find((p) => p.userId === e.target.value)?.name ?? null })}>
                <option value="">Chưa giao</option>
                {doc.participants.map((p) => <option key={p.userId} value={p.userId}>{p.name}</option>)}
              </select>
              <input className="input" type="date" value={x.due ?? ''} aria-label="Hạn (tùy chọn)" title="Hạn (tùy chọn)" onChange={(e) => setTask(i, { due: e.target.value || null })} />
            </div>
          </div>
        ))}
        <button type="button" className="ssum-add" onClick={() => setTasks([...tasks, { id: '', text: '', assigneeId: null, assigneeName: null, due: null, done: false }])}><Plus size={13} />Thêm nhiệm vụ</button>
      </div>
      <label className="ssum-check"><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />Chủ bàn đã kiểm tra nội dung</label>
      {msg && <div className="ssum-msg">{msg}</div>}
      <div className="ssum-row">
        <button type="button" className="btn sm" disabled={busy} onClick={() => void run(false)}>Lưu nháp</button>
        <button type="button" className="btn primary sm" disabled={busy || !reviewed} title={reviewed ? 'Chia sẻ cho mọi thành viên đã tham gia bàn' : 'Hãy tích "Chủ bàn đã kiểm tra" trước'} onClick={() => void run(true)}><Send size={14} />Duyệt &amp; chia sẻ</button>
        <button type="button" className="btn ghost sm danger" disabled={busy} onClick={() => void del()} title="Xóa bản nháp"><Trash2 size={14} /></button>
      </div>
    </div>
  );
}

/** Bản tổng kết đã chia sẻ: ai cũng chỉ xem; người được giao (và chủ bàn) bấm để đánh dấu nhiệm vụ xong. */
export function SummaryView({ doc, me, open = true, onChange, highlight }: { doc: StudySummaryDoc; me: string; open?: boolean; onChange: (d: StudySummaryDoc) => void; highlight?: boolean }) {
  const [err, setErr] = useState('');
  const toggle = async (x: SummaryTask) => {
    setErr('');
    try { onChange(await summariesApi.setDone(doc.id, x.id, !x.done)); } catch (e) { setErr(errText(e)); }
  };
  const doneCount = doc.tasks.filter((x) => x.done).length;
  return (
    <details className={`ssum-doc ${highlight ? 'hl' : ''}`} id={`tk-${doc.id}`} open={open}>
      <summary className="ssum-head">
        <b>{doc.tableName}</b>{doc.courseCode && <span className="badge">{doc.courseCode}</span>}
        <span className="ssum-meta">{fmt(doc.sharedAt)} · {doc.tasks.length ? `${doneCount}/${doc.tasks.length} nhiệm vụ xong` : 'không có nhiệm vụ'}</span>
      </summary>
      <p className="ssum-meta">Chủ bàn: {doc.ownerName}{doc.aiDraft ? ' · AI soạn nháp, chủ bàn đã kiểm tra và duyệt' : ' · chủ bàn soạn và duyệt'} · Thành viên: {doc.participants.map((p) => p.name).join(', ')}</p>
      {doc.discussion.length > 0 && <div className="ssum-sec"><h5>Nội dung thảo luận</h5><ul>{doc.discussion.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      {doc.conclusions.length > 0 && <div className="ssum-sec"><h5>Kết luận</h5><ul>{doc.conclusions.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      {doc.tasks.length > 0 && (
        <div className="ssum-sec">
          <h5>Nhiệm vụ tiếp theo</h5>
          <ul className="ssum-tasks">
            {doc.tasks.map((x) => {
              const can = x.assigneeId === me || doc.ownerId === me;
              return (
                <li key={x.id} className={`${x.done ? 'done' : ''} ${x.assigneeId === me ? 'mine' : ''}`}>
                  <button type="button" className="ssum-tick" disabled={!can} onClick={() => void toggle(x)} title={can ? (x.done ? 'Bỏ đánh dấu xong' : 'Đánh dấu đã xong') : 'Chỉ người được giao mới đánh dấu được'} aria-label={x.done ? 'Đã xong' : 'Chưa xong'}>{x.done ? <CheckCircle2 size={17} /> : <Circle size={17} />}</button>
                  <span><span className="ssum-ttext">{x.text}</span><small>{x.assigneeName ? (x.assigneeId === me ? 'Bạn phụ trách' : x.assigneeName) : 'Chưa giao'}{x.due ? ` · hạn ${fmtDay(x.due)}` : ''}</small></span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {err && <div className="ssum-err">{err}</div>}
    </details>
  );
}

