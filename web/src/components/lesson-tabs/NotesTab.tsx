/**
 * TAB "GHI CHÚ" (học viên): ghi chú cá nhân gắn mốc thời gian của buổi. Chỉ chủ sở hữu xem được.
 * Bấm mốc thời gian để tua tới. Nút "Ghi chú tại đây" lấy đúng giây đang xem.
 */
import { useCallback, useEffect, useState } from 'react';
import { Pencil, Trash2, Check, X, NotebookPen } from 'lucide-react';
import type { LessonTab, LessonTabProps } from './index';
import { fmtTime } from '@/services/store/AppStore';
import { learnApi, type LessonNote } from '@/services/api-learning';
import { sendDraft, takeDraft, type LessonDraft } from './draft';

function Notes({ lesson, t, seek, segs, user }: LessonTabProps) {
  const draftKey = `mooc:note:${user?.id}:${lesson.id}`;
  const [list, setList] = useState<LessonNote[]>([]);
  const [text, setText] = useState('');
  const [at, setAt] = useState<number | null>(null);   // mốc của ghi chú đang soạn (null = lấy giây đang xem khi lưu)
  const [edit, setEdit] = useState<{ id: string; text: string } | null>(null);
  const [err, setErr] = useState('');
  const [anchor, setAnchor] = useState<Pick<LessonDraft, 'slideId' | 'offset'>>({});
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [restored, setRestored] = useState(false);
  const load = useCallback(() => learnApi.notes(lesson.id, 'note').then(setList).catch(() => undefined), [lesson.id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const draft = takeDraft('note');
    try {
      const value = sessionStorage.getItem(draftKey);
      const saved = value ? JSON.parse(value) as { text: string; at: number | null; anchor: typeof anchor } : null;
      if (saved && !draft) { setText(saved.text); setAt(saved.at); setAnchor(saved.anchor); }
    } catch { /* Có thể soạn và lưu trên máy chủ khi trình duyệt chặn bộ nhớ phiên. */ }
    if (draft) { setAt(draft.atSec); setText(draft.text); setAnchor({ slideId: draft.slideId, offset: draft.offset }); }
    setRestored(true);
  }, [draftKey]);
  useEffect(() => {
    if (!restored) return;
    try {
      if (text.trim()) sessionStorage.setItem(draftKey, JSON.stringify({ text, at, anchor }));
      else sessionStorage.removeItem(draftKey);
    } catch { /* Có thể lưu trên máy chủ. */ }
  }, [anchor, at, draftKey, restored, text]);

  const run = async (f: () => Promise<unknown>) => { setErr(''); try { await f(); await load(); } catch (x) { setErr((x as Error).message); } };
  const current = () => {
    const s = (segs ?? lesson.segments).find((item) => t >= item.start && t < item.end);
    return s?.id ? { slideId: s.id, offset: t - s.start } : {};
  };
  const add = async () => {
    if (saving) return;
    setSaving(true);
    try { await run(async () => { await learnApi.addNote({ lessonId: lesson.id, kind: 'note', atSec: at ?? Math.floor(t), text, ...(at === null ? current() : anchor) }); setText(''); setAt(null); setAnchor({}); }); }
    finally { setSaving(false); }
  };
  return (
    <div className="lt-pad">
      <div className="lt-form">
        <div><button className="btn sm" onClick={() => { setAt(Math.floor(t)); setAnchor(current()); document.getElementById('note-text')?.focus(); }}>Ghi chú tại thời điểm này</button></div>
        <label className="small muted" htmlFor="note-text">Ghi chú tại <b className="mono">{fmtTime(at ?? t)}</b>{at !== null && <button className="linklike" onClick={() => setAt(null)}> (dùng giây đang xem)</button>}</label>
        <textarea id="note-text" className="textarea" rows={2} maxLength={2000} placeholder="Viết ý bạn muốn nhớ ở đoạn này…" value={text} disabled={saving} onChange={(e) => setText(e.target.value)} />
        <div className="flex between center wrap"><span className="small muted">Nháp tự lưu trong tab này. Ghi chú đã lưu chỉ mình bạn xem được.</span><button className="btn primary sm" disabled={saving || !text.trim()} onClick={() => void add()}><NotebookPen size={14} />{saving ? 'Đang lưu…' : 'Lưu ghi chú'}</button></div>
      </div>
      {err && <div className="note err">{err}</div>}
      {list.length > 0 && <input className="input" aria-label="Tìm ghi chú" placeholder="Tìm ghi chú" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />}
      {list.length === 0 && <p className="small muted">Chưa có ghi chú nào ở buổi này.</p>}
      {list.filter((n) => n.text.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi'))).map((n) => (
        <div key={n.id} className="lt-item">
          <button className="ts" disabled={n.sourceMissing} onClick={() => seek(n.atSec)} title="Tua tới mốc này">{fmtTime(n.atSec)}</button>
          {edit?.id === n.id ? (
            <div className="lt-edit"><textarea className="textarea" rows={2} value={edit.text} onChange={(e) => setEdit({ id: n.id, text: e.target.value })} />
              <button className="icon-btn" aria-label="Lưu" onClick={() => run(async () => { await learnApi.editNote(n.id, { text: edit.text }); setEdit(null); })}><Check size={16} /></button>
              <button className="icon-btn" aria-label="Hủy" onClick={() => setEdit(null)}><X size={16} /></button></div>
          ) : (
            <><div className="lt-body"><p>{n.text}</p>{(n.slideTitle || n.sourceChanged) && <p className="small muted">{n.slideTitle}{n.sourceMissing ? 'Slide nguồn đã bị xóa' : n.sourceChanged ? ' · Đoạn nguồn đã cập nhật' : ''}</p>}</div>
              <button className="btn sm ghost" onClick={() => sendDraft('flashcards', { kind: 'card', noteId: n.id, slideId: n.slideId, offset: n.offset, atSec: n.atSec, text: '', back: n.text.slice(0, 1500) })}>Tạo thẻ</button>
              <button className="icon-btn" aria-label="Sửa ghi chú" onClick={() => setEdit({ id: n.id, text: n.text })}><Pencil size={14} /></button>
              <button className="icon-btn" aria-label="Xóa ghi chú" onClick={() => { if (window.confirm('Xóa ghi chú này?')) void run(() => learnApi.delNote(n.id)); }}><Trash2 size={14} /></button></>
          )}
        </div>
      ))}
    </div>
  );
}

export const notesTab: LessonTab = { id: 'ghi-chu', label: 'Ghi chú', show: (p) => p.learner, render: (p) => <Notes key={p.lesson.id} {...p} /> };
