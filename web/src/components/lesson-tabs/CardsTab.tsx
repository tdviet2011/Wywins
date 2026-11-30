/**
 * TAB "FLASHCARDS" (học viên): thẻ ôn tập cá nhân gắn mốc thời gian của buổi.
 * Có thể tạo thẻ tay hoặc từ một đoạn phụ đề. "Ôn tập": lật thẻ, chọn Đã nhớ / Chưa nhớ; thẻ chưa nhớ hiện trước.
 * Mức nhớ 0-3 lưu trên máy chủ (server/app/learning_tools.py).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trash2, Layers, Play } from 'lucide-react';
import type { LessonTab, LessonTabProps } from './index';
import { fmtTime } from '@/services/store/AppStore';
import { learnApi, type LessonNote } from '@/services/api-learning';
import { takeDraft, type LessonDraft } from './draft';

function Cards({ course, lesson, t, seek, segs }: LessonTabProps) {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'lesson' | 'course'>('lesson');
  const [list, setList] = useState<LessonNote[]>([]);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [at, setAt] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const [study, setStudy] = useState<LessonNote[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [flip, setFlip] = useState(false);
  const [source, setSource] = useState<LessonDraft | null>(null);
  const [generating, setGenerating] = useState(false);
  const load = useCallback(async () => {
    setList(await (filter === 'course' ? learnApi.courseCards(course.id) : learnApi.notes(lesson.id, 'card')));
  }, [course.id, filter, lesson.id]);
  useEffect(() => { void load().catch((error: Error) => setErr(error.message)); }, [load]);
  useEffect(() => { const d = takeDraft('card'); if (d) { setSource(d); setAt(d.atSec); setFront(d.text); setBack(d.back ?? ''); } }, []);

  const known = useMemo(() => list.filter((c) => c.level >= 3).length, [list]);
  const run = async (f: () => Promise<unknown>) => { setErr(''); try { await f(); await load(); } catch (x) { setErr((x as Error).message); } };
  const add = () => run(async () => {
    const slide = (segs ?? lesson.segments).find((s) => t >= s.start && t < s.end);
    const anchor = at === null && slide?.id ? { slideId: slide.id, offset: t - slide.start } : { slideId: source?.slideId, offset: source?.offset };
    await learnApi.addNote({ lessonId: lesson.id, kind: 'card', atSec: Math.floor(at ?? t), text: front, back, ...anchor });
    setFront(''); setBack(''); setAt(null); setSource(null);
  });
  const suggest = async () => {
    setErr(''); setGenerating(true);
    try {
      const proposal = await learnApi.suggestCard({ lessonId: lesson.id, slideId: source?.slideId, cueIndex: source?.cueIndex, noteId: source?.noteId });
      setFront(proposal.front); setBack(proposal.back);
    } catch (error) { setErr(error instanceof Error ? error.message : 'Không tạo được đề xuất'); }
    finally { setGenerating(false); }
  };
  const start = () => { setStudy([...list].sort((a, b) => a.level - b.level || a.atSec - b.atSec)); setIdx(0); setFlip(false); };
  const watch = (c: LessonNote) => {
    if (c.lessonId === lesson.id) seek(c.atSec);
    else navigate(`/hoc/${course.id}/${c.lessonId}?t=${c.atSec}&tab=flashcards`);
  };
  const next = () => {
    if (!study || idx + 1 >= study.length) { setStudy(null); void load().catch((error: Error) => setErr(error.message)); }
    else { setIdx(idx + 1); setFlip(false); }
  };
  const [busy, setBusy] = useState(false); // chặn bấm đúp: mỗi thẻ chỉ ghi một lần ôn
  const answer = async (ok: boolean) => {
    if (!study || busy) return; const c = study[idx];
    setBusy(true); setErr('');
    try { await learnApi.review(c.id, ok); } catch (x) { setErr((x as Error).message); setBusy(false); return; }
    setBusy(false);
    next();
  };

  if (study) {
    const c = study[idx];
    return (
      <div className="lt-pad">
        <div className="flex between center small muted"><span>Thẻ {idx + 1}/{study.length}</span><button className="btn sm ghost" onClick={() => { setStudy(null); void load().catch((error: Error) => setErr(error.message)); }}>Thoát ôn tập</button></div>
        <button className={`fc ${flip ? 'back' : ''}`} onClick={() => setFlip(!flip)} aria-label="Lật thẻ">
          <span className="small muted">{flip ? 'Mặt sau' : 'Mặt trước'} · bấm để lật</span>
          <b>{flip ? c.back : c.text}</b>
        </button>
        <div className="flex gap-8 center wrap" style={{ justifyContent: 'center' }}>
          <button className="btn" disabled={!flip || busy} onClick={() => answer(false)}>Chưa nhớ</button>
          <button className="btn primary" disabled={!flip || busy} onClick={() => answer(true)}>Đã nhớ</button>
          <button className="btn" disabled={busy} onClick={next}>{idx + 1 < study.length ? 'Thẻ tiếp theo' : 'Kết thúc'}</button>
          <button className="btn ghost" disabled={c.sourceMissing} onClick={() => watch(c)} title="Xem lại đoạn video">Xem lại {fmtTime(c.atSec)}</button>
        </div>
        {err && <div className="note err mt-8">{err}</div>}
      </div>
    );
  }
  return (
    <div className="lt-pad">
      <div className="lt-form">
        {(source?.slideId || source?.noteId) && <div><button className="btn sm" disabled={generating} onClick={() => void suggest()}>{generating ? 'Đang tạo đề xuất…' : 'Gemini đề xuất từ nguồn đã chọn'}</button></div>}
        <label className="small muted">Thẻ mới tại <b className="mono">{fmtTime(at ?? t)}</b>{at !== null && <button className="linklike" onClick={() => setAt(null)}> (dùng giây đang xem)</button>}</label>
        <input className="input" maxLength={300} placeholder="Mặt trước: câu hỏi hoặc thuật ngữ" value={front} onChange={(e) => setFront(e.target.value)} aria-label="Mặt trước" />
        <textarea className="textarea" rows={2} maxLength={1500} placeholder="Mặt sau: đáp án hoặc giải thích" value={back} onChange={(e) => setBack(e.target.value)} aria-label="Mặt sau" />
        <div className="flex between center"><span className="small muted">Chỉ mình bạn xem được.</span><button className="btn primary sm" disabled={generating || !front.trim() || !back.trim()} onClick={add}><Layers size={14} />Lưu thẻ</button></div>
      </div>
      {err && <div className="note err">{err}</div>}
      <label className="field">Phạm vi ôn tập<select className="select" value={filter} onChange={(e) => { setList([]); setFilter(e.target.value as typeof filter); }}><option value="lesson">Buổi này</option><option value="course">Cả khóa học</option></select></label>
      {list.length > 0 && <div className="flex between center"><span className="small muted">{list.length} thẻ · đã nhớ chắc {known}</span><button className="btn sm" onClick={start}><Play size={14} />Ôn tập</button></div>}
      {list.length === 0 && <p className="small muted">Chưa có thẻ nào. Tạo thẻ ở trên hoặc bấm "Flashcard" ở một đoạn trong tab Phụ đề.</p>}
      {list.map((c) => (
        <div key={c.id} className="lt-item">
          <button className="ts" disabled={c.sourceMissing} onClick={() => watch(c)} title="Xem lại đoạn bài giảng">{fmtTime(c.atSec)}</button>
          <div className="lt-body"><b>{c.text}</b><p className="small muted" style={{ margin: 0 }}>{c.back}</p>{filter === 'course' && <small>{course.lessons.find((l) => l.id === c.lessonId)?.title}</small>}{c.sourceChanged && <small>{c.sourceMissing ? 'Slide nguồn đã bị xóa' : ' · Đoạn nguồn đã cập nhật'}</small>}</div>
          <span className="chip" title="Mức nhớ">{['Mới', 'Nhớ 1', 'Nhớ 2', 'Nhớ chắc'][c.level]}</span>
          <button className="icon-btn" aria-label="Xóa thẻ" onClick={() => { if (window.confirm('Xóa thẻ này?')) void run(() => learnApi.delNote(c.id)); }}><Trash2 size={14} /></button>
        </div>
      ))}
    </div>
  );
}

export const cardsTab: LessonTab = { id: 'flashcards', label: 'Flashcards', show: (p) => p.learner, render: (p) => <Cards key={p.lesson.id} {...p} /> };
