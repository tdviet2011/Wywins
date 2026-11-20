/**
 * THĂM DÒ NHANH – các khối giao diện dùng lại:
 * - PollResults: kết quả dạng thanh ngang (% và số phiếu), nổi bật lựa chọn "Chưa rõ" / "Cần thêm ví dụ".
 * - PollSuggestions: gợi ý hành động (luật đơn giản phía server, nhãn "Bản nháp do AI tạo").
 * - TeacherLessonPolls: khối của giảng viên theo một buổi: tạo, sửa nháp, mở, đóng, xóa, xem kết quả.
 * - LearnerLessonPolls: khối của học viên: chọn một đáp án, thấy mình đã chọn gì, thấy kết quả chung sau khi bỏ phiếu.
 */
import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Check, EyeOff, Lightbulb, Lock, Play, Plus, Square, Trash2, Users, X } from 'lucide-react';
import { pollApi, POLL_LIMITS, POLL_TEMPLATE, type Poll, type PollDraft } from '@/services/api-polls';
import '@/styles/polls.css';

const STATUS: Record<Poll['status'], [string, string]> = { nhap: ['Chưa mở', ''], mo: ['Đang mở', 'ok'], dong: ['Đã đóng', 'info'] };
export const PollStatusBadge = ({ s }: { s: Poll['status'] }) => <span className={`badge ${STATUS[s][1]}`}>{STATUS[s][0]}</span>;
const pct = (n: number, total: number) => (total ? Math.round((100 * n) / total) : 0);

/** Tải lại định kỳ (giây) khi tab còn hiện, để thấy phiếu mới / thăm dò mới mở. */
function usePolling(fn: () => void, sec: number, on = true) {
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') fn(); }, sec * 1000);
    return () => window.clearInterval(id);
  }, [fn, sec, on]);
}

/** Kết quả dạng thanh ngang. `mine` = lựa chọn của học viên đang xem (đánh dấu "Bạn chọn"). */
export function PollResults({ poll, mine }: { poll: Poll; mine?: number | null }) {
  const counts = poll.counts ?? poll.options.map(() => 0);
  const total = poll.total ?? 0;
  return (
    <div className="poll-results" aria-label="Kết quả thăm dò">
      {poll.options.map((o, i) => {
        const kind = poll.kinds?.[i];
        const p = pct(counts[i], total);
        const flag = kind === 'chua-ro' || kind === 'vi-du';
        return (
          <div key={i} className={`poll-row ${kind ?? ''} ${flag && counts[i] > 0 ? 'flag' : ''} ${mine === i ? 'mine' : ''}`}>
            <div className="poll-row-head">
              <span className="poll-opt">{o}{mine === i && <span className="badge ok poll-mine"><Check size={12} />Bạn chọn</span>}</span>
              <span className="mono small">{p}% · {counts[i]} phiếu</span>
            </div>
            <div className="poll-bar" role="progressbar" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} aria-label={o}><i style={{ width: `${p}%` }} /></div>
          </div>
        );
      })}
      <div className="small muted mt-8"><Users size={13} style={{ verticalAlign: -2 }} /> Tổng {total} phiếu</div>
    </div>
  );
}

/** Gợi ý hành động cho giảng viên (rule-based, chỉ là bản nháp để giảng viên tự quyết). */
export function PollSuggestions({ items }: { items?: string[] }) {
  if (!items?.length) return null;
  return (
    <div className="poll-suggest">
      <div className="flex center gap-8"><Lightbulb size={15} /><b>Gợi ý điều chỉnh cách giảng</b><span className="badge ai">Bản nháp do AI tạo</span></div>
      <ul>{items.map((s) => <li key={s}>{s}</li>)}</ul>
    </div>
  );
}

/** Danh sách người bỏ phiếu: chỉ có khi thăm dò không ẩn tên (server không gửi khi ẩn tên). */
function Voters({ poll }: { poll: Poll }) {
  if (poll.anonymous) return <div className="small muted mt-8"><EyeOff size={13} style={{ verticalAlign: -2 }} /> Ẩn tên: chỉ hiện số đếm, không hiện ai chọn gì.</div>;
  if (!poll.voters?.length) return null;
  return (
    <details className="poll-voters mt-8">
      <summary className="small">Xem ai đã chọn gì ({poll.voters.length})</summary>
      <ul className="small">{poll.voters.map((v, i) => <li key={i}><b>{v.name}</b>: {poll.options[v.choice]}</li>)}</ul>
    </details>
  );
}

/** Ô soạn câu hỏi + 2–6 lựa chọn + ẩn tên. Dùng cho tạo mới và sửa thăm dò chưa mở. */
function PollForm({ init, onSave, onCancel, saveLabel }: { init: PollDraft; onSave: (d: PollDraft) => Promise<void>; onCancel?: () => void; saveLabel: string }) {
  const [d, setD] = useState<PollDraft>(init);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const opts = d.options;
  const valid = opts.filter((o) => o.trim()).length >= POLL_LIMITS.minOptions;
  const save = async () => {
    setBusy(true); setErr('');
    try { await onSave({ ...d, options: opts.map((o) => o.trim()).filter(Boolean) }); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="poll-form">
      <div className="field"><label htmlFor="poll-q">Câu hỏi</label>
        <input id="poll-q" className="input" maxLength={POLL_LIMITS.question} value={d.question} onChange={(e) => setD({ ...d, question: e.target.value })} placeholder={POLL_TEMPLATE.question} />
      </div>
      <div className="field"><label>Lựa chọn ({POLL_LIMITS.minOptions}–{POLL_LIMITS.maxOptions})</label>
        {opts.map((o, i) => (
          <div key={i} className="flex gap-8 center">
            <input className="input" aria-label={`Lựa chọn ${i + 1}`} maxLength={POLL_LIMITS.option} value={o} onChange={(e) => setD({ ...d, options: opts.map((x, j) => (j === i ? e.target.value : x)) })} />
            <button type="button" className="icon-btn" title="Bỏ lựa chọn" disabled={opts.length <= POLL_LIMITS.minOptions} onClick={() => setD({ ...d, options: opts.filter((_, j) => j !== i) })}><X size={16} /></button>
          </div>
        ))}
        {opts.length < POLL_LIMITS.maxOptions && <button type="button" className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setD({ ...d, options: [...opts, ''] })}><Plus size={14} />Thêm lựa chọn</button>}
      </div>
      <label className="check mb-16"><input type="checkbox" checked={d.anonymous} onChange={(e) => setD({ ...d, anonymous: e.target.checked })} /><span><b>Ẩn tên người phản hồi</b><br />Bạn chỉ thấy số đếm, không biết ai chọn gì. Không đổi được sau khi đã mở.</span></label>
      {err && <div className="note warn mb-16">{err}</div>}
      <div className="flex gap-8 wrap">
        <button className="btn primary" disabled={!valid || busy} onClick={save}><Check size={15} />{saveLabel}</button>
        {onCancel && <button className="btn ghost" onClick={onCancel}>Hủy</button>}
      </div>
    </div>
  );
}

/** Một thăm dò trong khối của giảng viên: trạng thái, nút mở/đóng/xóa, kết quả và gợi ý. */
export function TeacherPollCard({ poll, onChange, canOpen, showLesson }: { poll: Poll; onChange: () => void; canOpen: boolean; showLesson?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState('');
  const act = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); onChange(); } catch (e) { setErr((e as Error).message); } };
  return (
    <div className="poll-card" data-poll={poll.id}>
      <div className="poll-card-head">
        <div>
          {showLesson && <div className="small muted">{poll.courseCode} · Buổi {poll.lessonWeek}. {poll.lessonTitle}</div>}
          <b className="poll-q">{poll.question}</b>
          <div className="flex gap-8 center wrap mt-8"><PollStatusBadge s={poll.status} />{poll.anonymous && <span className="badge"><EyeOff size={12} />Ẩn tên</span>}<span className="small muted">Tạo {poll.createdAt}</span></div>
        </div>
        <div className="poll-actions">
          {poll.status === 'nhap' && !editing && <button className="btn sm ghost" onClick={() => setEditing(true)}>Sửa</button>}
          {poll.status !== 'mo' && <button className="btn sm primary" disabled={!canOpen} title={canOpen ? '' : 'Buổi chưa hiện cho học viên'} onClick={() => act(() => pollApi.open(poll.id))}><Play size={14} />{poll.status === 'dong' ? 'Mở lại' : 'Mở thăm dò'}</button>}
          {poll.status === 'mo' && <button className="btn sm" onClick={() => act(() => pollApi.close(poll.id))}><Square size={13} />Đóng</button>}
          <button className="btn sm ghost danger" title="Xóa thăm dò" aria-label="Xóa thăm dò" onClick={() => { if (window.confirm('Xóa thăm dò này cùng mọi phiếu?')) act(() => pollApi.remove(poll.id)); }}><Trash2 size={14} /></button>
        </div>
      </div>
      {err && <div className="note warn mt-8">{err}</div>}
      {editing ? (
        <PollForm init={{ question: poll.question, options: poll.options, anonymous: poll.anonymous }} saveLabel="Lưu" onCancel={() => setEditing(false)} onSave={async (d) => { await pollApi.update(poll.id, d); setEditing(false); onChange(); }} />
      ) : poll.status === 'nhap' ? (
        <div className="small muted mt-8">Lựa chọn: {poll.options.join(' · ')}. {canOpen ? 'Bấm “Mở thăm dò” để gửi cho học viên (có thông báo).' : 'Buổi này chưa hiện cho học viên nên chưa mở được.'}</div>
      ) : (
        <>
          <PollResults poll={poll} />
          <PollSuggestions items={poll.suggestions} />
          <Voters poll={poll} />
        </>
      )}
    </div>
  );
}

/** Khối "Thăm dò nhanh" của giảng viên cho một buổi. `canOpen` = buổi đang hiện cho học viên của khóa đã xuất bản. */
export function TeacherLessonPolls({ courseId, lessonId, canOpen }: { courseId: string; lessonId: string; canOpen: boolean }) {
  const [polls, setPolls] = useState<Poll[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState('');
  const load = useCallback(() => { pollApi.list({ lessonId }).then(setPolls).catch((e) => setErr((e as Error).message)); }, [lessonId]);
  useEffect(load, [load]);
  usePolling(load, 10, !!polls?.some((p) => p.status === 'mo'));
  return (
    <div className="poll-block">
      <div className="flex between center wrap gap-8">
        <div className="small muted">Hỏi nhanh mức độ hiểu bài để điều chỉnh cách giảng. {!canOpen && 'Buổi này chưa hiện cho học viên: tạo sẵn được, mở sau khi xuất bản.'}</div>
        {!creating && <button className="btn sm soft" onClick={() => setCreating(true)}><Plus size={14} />Tạo thăm dò</button>}
      </div>
      {err && <div className="note warn mt-8">{err}</div>}
      {creating && (
        <div className="poll-card">
          <b className="poll-q">Thăm dò mới</b>
          <PollForm init={POLL_TEMPLATE} saveLabel="Tạo (chưa mở)" onCancel={() => setCreating(false)} onSave={async (d) => { await pollApi.create({ courseId, lessonId, ...d }); setCreating(false); load(); }} />
        </div>
      )}
      {polls === null ? <div className="small muted mt-8">Đang tải…</div> : polls.length === 0 && !creating ? (
        <div className="poll-empty"><BarChart3 size={22} /><span>Chưa có thăm dò nào ở buổi này. Mẫu sẵn: “{POLL_TEMPLATE.question}”.</span></div>
      ) : polls.map((p) => <TeacherPollCard key={p.id} poll={p} canOpen={canOpen} onChange={load} />)}
    </div>
  );
}

/** Khối của học viên: các thăm dò đã mở/đóng ở buổi đang xem. */
export function LearnerLessonPolls({ lessonId }: { lessonId: string }) {
  const [polls, setPolls] = useState<Poll[] | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => { pollApi.list({ lessonId }).then(setPolls).catch((e) => setErr((e as Error).message)); }, [lessonId]);
  useEffect(load, [load]);
  usePolling(load, 15);
  const vote = async (p: Poll, i: number) => {
    setErr('');
    try { const np = await pollApi.vote(p.id, i); setPolls((ps) => ps?.map((x) => (x.id === np.id ? np : x)) ?? null); } catch (e) { setErr((e as Error).message); load(); }
  };
  if (polls === null) return <div className="card-body small muted">Đang tải…</div>;
  return (
    <div className="poll-block">
      {err && <div className="note warn">{err}</div>}
      {polls.length === 0 ? <div className="poll-empty"><BarChart3 size={22} /><span>Giảng viên chưa mở thăm dò nào ở buổi này.</span></div> : polls.map((p) => {
        const voted = p.myChoice !== null && p.myChoice !== undefined;
        const open = p.status === 'mo';
        return (
          <div key={p.id} className="poll-card" data-poll={p.id}>
            <div className="poll-card-head">
              <b className="poll-q">{p.question}</b>
              <div className="flex gap-8 center"><PollStatusBadge s={p.status} />{p.anonymous && <span className="badge" title="Giảng viên không biết bạn chọn gì"><EyeOff size={12} />Ẩn tên</span>}</div>
            </div>
            {open && (
              <div className="poll-choices" role="radiogroup" aria-label={p.question}>
                {p.options.map((o, i) => (
                  <button key={i} role="radio" aria-checked={p.myChoice === i} className={`poll-choice ${p.myChoice === i ? 'on' : ''}`} onClick={() => vote(p, i)}>
                    <span className="dot" />{o}
                  </button>
                ))}
              </div>
            )}
            {open && <div className="small muted mt-8">{voted ? 'Bạn có thể đổi lựa chọn khi thăm dò còn mở.' : 'Chọn một đáp án. Kết quả chung hiện sau khi bạn bỏ phiếu.'}{!p.anonymous && ' Giảng viên thấy tên bạn cùng lựa chọn.'}</div>}
            {!open && !voted && <div className="small muted mt-8"><Lock size={13} style={{ verticalAlign: -2 }} /> Thăm dò đã đóng, bạn chưa bỏ phiếu.</div>}
            {voted && <PollResults poll={p} mine={p.myChoice} />}
          </div>
        );
      })}
    </div>
  );
}
