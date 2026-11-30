import { SlideLayoutPicker } from '@/components/SlideLayoutPicker';
import { SlideImageEditor } from '@/components/SlideImageEditor';
/**
 * BƯỚC 3 - Soạn bài: viết lời giảng theo từng slide và quiz cho từng buổi.
 * Có gợi ý slide từ tài liệu gốc (kèm nguồn), tải về PowerPoint, xem thử như học viên.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Trash2, ArrowUp, ArrowDown, Sparkles, Save, PlayCircle, FileSearch, Download, X, Loader2, Wand2, Copy, ImagePlus } from 'lucide-react';
import { SlideBody, LAYOUTS, layoutOf } from '@/components/SlideBody';
import type { RewriteMode } from '@/services/ai';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, LessonBadge, Empty } from '@/components/ui';
import { CourseStepper } from '@/components/CourseStepper';
import { withCourse } from '@/lib/withCourse';
import { BLOOM, layout, estimateSec } from '@/lib/lesson';
import { fmtTime, useApp } from '@/services/store/AppStore';
import { api, type SlideSuggestion } from '@/services/api';
import { ai, aiStatus, lastAiError, resetAiError, aiQuiz, QUIZ_FILE_MAX_MB, QUIZ_FILE_ACCEPT } from '@/services/ai';
import type { Course, Lesson, QuizItem, Segment } from '@/types/domain';
import { ConceptMapEditor } from '@/components/concept-map/ConceptMapEditor';
import { MathText } from '@/components/MathText';
import { hasMath } from '@/lib/math';

interface Draft { title: string; outcomeIds: string[]; refs: string; segments: Segment[]; quiz: QuizItem[] }
const toDraft = (l: Lesson): Draft => ({ title: l.title, outcomeIds: l.outcomeIds, refs: l.sourceRefs.join('; '), segments: l.segments, quiz: l.quiz });

function Inner({ course }: { course: Course }) {
  const { refresh } = useApp();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const lesson = course.lessons.find((l) => l.id === params.get('b')) ?? course.lessons.find((l) => l.segments.length === 0) ?? course.lessons[0];
  const [d, setD] = useState<Draft>(() => toDraft(lesson));
  const draftVersion = useRef(0);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<'bai' | 'quiz' | 'so-do'>('bai');
  const [busy, setBusy] = useState(false);
  // Gợi ý slide từ tài liệu
  const files = course.documents.filter((x) => x.hasFile);
  const [sugOpen, setSugOpen] = useState(false);
  const [sugBusy, setSugBusy] = useState(false);
  const [sug, setSug] = useState<SlideSuggestion | null>(null);
  const [sugErr, setSugErr] = useState('');
  const [docIds, setDocIds] = useState<string[]>([]);
  const [picked, setPicked] = useState<boolean[]>([]);
  const [titles, setTitles] = useState<string[]>([]);
  const [mode, setMode] = useState<'them' | 'thay'>('them');
  const [activeSlide, setActiveSlide] = useState(0);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [imageOpen, setImageOpen] = useState(false);
  const [rewriteTarget, setRewriteTarget] = useState<'bullets' | 'transcript' | 'both'>('transcript');
  const [rewriteRequest, setRewriteRequest] = useState('');
  const [saveError, setSaveError] = useState('');
  const [proposal, setProposal] = useState<{ before: Segment[]; after: Segment[]; label: string } | null>(null);
  const [undo, setUndo] = useState<Segment[] | null>(null);
  const [scope, setScope] = useState('');
  const [aiBusy, setAiBusy] = useState(''); // "i-bullets" / "i-voice" / "split": đang nhờ AI
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const [imgErr, setImgErr] = useState('');
  const [aiReal, setAiReal] = useState<boolean | null>(null); // server đã có khóa Gemini chưa
  const [aiChecking, setAiChecking] = useState(true);
  const [aiStatusError, setAiStatusError] = useState('');
  const [aiCheckVersion, setAiCheckVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setAiChecking(true); setAiReal(null); setAiStatusError('');
    aiStatus().then((r) => { if (active) setAiReal(r.real); })
      .catch((cause) => { if (active) setAiStatusError(cause instanceof Error ? cause.message : 'Không kết nối được máy chủ'); })
      .finally(() => { if (active) setAiChecking(false); });
    return () => { active = false; };
  }, [aiCheckVersion]);
  // AI tạo quiz: từ bài giảng đang soạn và/hoặc một tệp tài liệu (tối đa 10 MB, chỉ để AI đọc, không lưu lại).
  const [quizFile, setQuizFile] = useState<File | null>(null);
  const [quizCount, setQuizCount] = useState(5);
  const [quizBusy, setQuizBusy] = useState(false);
  const [quizMsg, setQuizMsg] = useState<{ err: boolean; text: string } | null>(null);
  const quizFileInput = useRef<HTMLInputElement>(null);
  const quizFromAi = useRef(false); // có câu do AI tạo chưa lưu: lần Lưu tới sẽ gắn nhãn "do AI tạo" cho buổi học
  const pickQuizFile = (file: File | null) => {
    if (quizFileInput.current) quizFileInput.current.value = '';
    if (file && file.size > QUIZ_FILE_MAX_MB * 1024 * 1024) { setQuizFile(null); setQuizMsg({ err: true, text: `Tệp "${file.name}" nặng ${(file.size / 1024 / 1024).toFixed(1)} MB, vượt giới hạn ${QUIZ_FILE_MAX_MB} MB.` }); return; }
    setQuizFile(file); setQuizMsg(null);
  };
  const generateQuiz = async () => {
    if (!quizFile && !d.segments.some((s) => s.transcript.trim() || s.bullets.some(Boolean))) { setQuizMsg({ err: true, text: 'Chưa có nội dung: hãy soạn bài giảng hoặc chọn một tệp tài liệu trước.' }); return; }
    const requestVersion = draftVersion.current;
    setQuizBusy(true); setQuizMsg(null);
    try {
      const r = await aiQuiz({ title: d.title, segments: d.segments, outcomeIds: d.outcomeIds, outcomes: course.outcomes }, quizCount, quizFile);
      if (draftVersion.current !== requestVersion) { setQuizMsg({ err: true, text: 'Bản nháp đã thay đổi trong lúc AI làm việc, hãy bấm tạo lại.' }); return; }
      const stamp = Date.now();
      upd({ quiz: [...d.quiz, ...r.quiz.map((q, i) => ({ ...q, id: `q${stamp}-${i}` }))] });
      quizFromAi.current = true;
      setQuizMsg({ err: false, text: `AI đã thêm ${r.quiz.length} câu nháp vào cuối danh sách. Hãy đọc lại, sửa đáp án nếu cần rồi bấm Lưu.` });
    } catch (e) {
      setQuizMsg({ err: true, text: e instanceof Error ? e.message : 'AI chưa tạo được quiz' });
    } finally { setQuizBusy(false); }
  };

  useEffect(() => { draftVersion.current++; setD(toDraft(lesson)); setDirty(false); setSugOpen(false); setImageOpen(false); setActiveSlide(Math.max(0, Math.min((Number(params.get('slide')) || 1) - 1, lesson.segments.length - 1))); setProposal(null); setUndo(null); }, [lesson.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const upd = (p: Partial<Draft>) => { draftVersion.current++; setD((x) => ({ ...x, ...p })); setDirty(true); };
  const total = useMemo(() => layout(d.segments).durationSec, [d.segments]);
  const selectedIndex = Math.min(activeSlide, d.segments.length - 1);
  const selectedSlide = d.segments[selectedIndex];
  const imageLibrary = useMemo(() => {
    const images = new Map<string, { image: string; title: string; imageSource?: string; imageRights?: string }>();
    for (const s of [...course.lessons.flatMap((l) => l.segments), ...d.segments]) {
      if (s.image && !images.has(s.image)) images.set(s.image, { image: s.image, title: s.slideTitle, imageSource: s.imageSource, imageRights: s.imageRights });
    }
    return [...images.values()];
  }, [course.lessons, d.segments]);

  const select = (id: string) => {
    if (busy || dirty && !window.confirm('Buổi này có thay đổi chưa lưu. Bỏ thay đổi và chuyển buổi?')) return;
    setParams({ b: id });
  };
  // Lưu buổi học: tính lại mốc thời gian slide; buổi đã duyệt mà sửa thì về Bản nháp (server cũng xử lý buổi đã đăng).
  const persist = async (next: Draft, fromAi = false) => {
    const requestVersion = ++draftVersion.current;
    setBusy(true); setSaveError('');
    try {
    const { segments, durationSec } = layout(next.segments);
    const has = segments.length > 0;
    const saved = await api.patchLesson(lesson.id, {
      title: next.title.trim() || lesson.title, outcomeIds: next.outcomeIds, sourceRefs: next.refs.split(';').map((x) => x.trim()).filter(Boolean),
      segments, quiz: next.quiz, durationSec, aiGenerated: fromAi ? true : undefined,
      state: !has ? 'chua-tao' : lesson.state === 'chua-tao' ? 'ban-nhap' : lesson.state,
    });
    await refresh();
    if (draftVersion.current === requestVersion) { setD({ ...next, segments: saved.segments }); setDirty(false); }
    } catch (cause) { setSaveError(cause instanceof Error ? cause.message : 'Không lưu được bài giảng'); return false; }
    finally { setBusy(false); }
    return true;
  };
  const save = async () => { const ok = await persist(d, quizFromAi.current); if (ok) quizFromAi.current = false; return ok; };

  // Gọi server gợi ý slide từ các tài liệu đã chọn; giảng viên tick slide muốn lấy rồi bấm Chấp nhận.
  const openSuggest = (ids: string[] = files.map((x) => x.id)) => {
    setSugOpen(true); setSug(null); setSugErr(''); setDocIds(ids); setScope('');
  };
  const requestSuggestions = async () => {
    const ids = docIds;
    setSugOpen(true); setSugBusy(true); setSugErr(''); setSug(null); setDocIds(ids);
    try {
      const r = await api.suggestSlides(lesson.id, ids.length === files.length ? [] : ids, scope);
      setSug(r); setPicked(r.slides.map(() => true)); setTitles(r.slides.map((x) => x.slideTitle));
      setMode(d.segments.length ? 'them' : 'thay');
    } catch (e) { setSugErr(e instanceof Error ? e.message : 'Không tạo được gợi ý'); }
    setSugBusy(false);
  };
  const toggleDoc = (id: string) => { const next = docIds.includes(id) ? docIds.filter((x) => x !== id) : [...docIds, id]; if (next.length) { setDocIds(next); setSug(null); } };
  const chosenCount = picked.filter(Boolean).length;
  const accept = async () => {
    if (!sug || chosenCount === 0) return;
    const chosen = sug.slides.map((x, i) => ({ start: 0, end: 0, slideTitle: titles[i].trim() || x.slideTitle, bullets: x.bullets, transcript: x.transcript, source: x.source })).filter((_, i) => picked[i]);
    const refs = d.refs.split(';').map((x) => x.trim()).filter(Boolean);
    const mergedRefs = mode === 'thay' ? sug.sourceRefs : [...new Set([...refs, ...sug.sourceRefs])];
    if (!(await persist({ ...d, segments: mode === 'thay' ? chosen : [...d.segments, ...chosen], refs: mergedRefs.join('; ') }, true))) return;
    setActiveSlide(0);
    setSugOpen(false); setTab('bai');
  };
  const downloadPptx = async () => {
    if (dirty && !(await save())) return;
    window.location.assign(api.slidesPptxUrl(lesson.id));
  };

  const draftWithAi = async () => {
    if (d.segments.length && !window.confirm('Thay bài giảng và quiz hiện tại bằng bản nháp mới?')) return;
    const r = await ai.lessons.generate({ lesson: { ...lesson, title: d.title, outcomeIds: d.outcomeIds }, outcomes: course.outcomes });
    upd({ segments: r.segments, quiz: r.quiz });
  };

  const setSeg = (i: number, p: Partial<Segment>) => {
    const segments = d.segments.map((s, j) => j === i ? { ...s, ...p, audio: s.audio && p.transcript !== undefined && p.transcript !== s.transcript ? { ...s.audio, stale: true } : s.audio } : s);
    upd({ segments });
  };
  // AI viết lại ý trên slide hoặc lời giảng (Gemini qua server, chưa có khóa thì bản quy tắc); kết quả chỉ vào bản nháp, giảng viên xem rồi mới Lưu.
  const rewrite = async (i: number, mode?: RewriteMode, requirement?: string) => {
    const requestVersion = draftVersion.current;
    setAiBusy('rewrite'); setImgErr(''); resetAiError();
    try {
      const original = d.segments[i];
      let draft = { ...original };
      if (requirement) {
        const result = await api.rewriteSlide({ title: original.slideTitle, bullets: original.bullets, transcript: original.transcript, target: rewriteTarget, requirement });
        draft = { ...original, ...result };
      } else if (mode) {
        if (rewriteTarget !== 'transcript') draft.bullets = await ai.text.rewriteBullets(original.bullets, mode, original.slideTitle);
        if (rewriteTarget !== 'bullets') draft.transcript = await ai.text.rewriteTranscript(original.transcript, mode, original.slideTitle);
      }
      if (draft.audio && draft.transcript !== original.transcript) draft.audio = { ...draft.audio, stale: true };
      if (draftVersion.current !== requestVersion) { setImgErr('Bản nháp đã đổi. Hãy tạo đề xuất lại với nội dung mới.'); return; }
      setProposal({ label: 'AI viết lại', before: d.segments, after: d.segments.map((item, j) => j === i ? draft : item) });
      if (aiReal && lastAiError()) setImgErr(`AI chưa trả lời được (${lastAiError()}), tạm dùng bản quy tắc.`);
    } catch (e) { setImgErr(e instanceof Error ? e.message : 'AI lỗi'); } finally { setAiBusy(''); }
  };
  const splitLong = async () => {
    const requestVersion = draftVersion.current;
    setAiBusy('split'); setImgErr(''); resetAiError();
    try {
      const index = Math.min(activeSlide, d.segments.length - 1);
      const item = d.segments[index];
      const split = await ai.text.splitSegment(item);
      if (draftVersion.current !== requestVersion) { setImgErr('Bản nháp đã đổi. Hãy tạo đề xuất tách lại.'); return; }
      if (split.length < 2) { setImgErr('Slide này chưa có đề xuất tách phù hợp.'); return; }
      const pieces = split.map((part, index) => ({ ...part, id: index === 0 ? item.id : undefined, audio: index === 0 && item.audio ? { ...item.audio, stale: true } : undefined, source: item.source }));
      setProposal({ label: 'Tách slide', before: d.segments, after: [...d.segments.slice(0, index), ...pieces, ...d.segments.slice(index + 1)] });
    } catch (e) { setImgErr(e instanceof Error ? e.message : 'Không tách được slide'); }
    finally { setAiBusy(''); }
  };
  const merge = () => {
    const a = d.segments[activeSlide], b = d.segments[activeSlide + 1];
    if (!a || !b) return;
    const item = { ...a, bullets: [...a.bullets, ...b.bullets], transcript: [a.transcript, b.transcript].filter(Boolean).join('\n\n'), audio: a.audio ? { ...a.audio, stale: true } : undefined, source: [...new Set([a.source, b.source].filter(Boolean))].join('; ') };
    setProposal({ label: 'Gộp với slide sau', before: d.segments, after: [...d.segments.slice(0, activeSlide), item, ...d.segments.slice(activeSlide + 2)] });
  };
  const reorder = (from: number, to: number) => { if (from === to) return; const a = [...d.segments]; const selected = a[activeSlide]; const [x] = a.splice(from, 1); a.splice(to, 0, x); upd({ segments: a }); setActiveSlide(Math.max(0, a.indexOf(selected))); };
  const dup = (i: number) => { const a = [...d.segments]; a.splice(i + 1, 0, { ...a[i], id: undefined, audio: undefined, slideTitle: a[i].slideTitle + ' (bản sao)' }); upd({ segments: a }); };
  const move = (i: number, dir: -1 | 1) => reorder(i, i + dir);
  const setQ = (i: number, p: Partial<QuizItem>) => upd({ quiz: d.quiz.map((q, j) => (j === i ? { ...q, ...p } : q)) });

  return (
    <PageFrame crumbs={[{ label: 'Khóa học', to: '/khoa-hoc' }, { label: course.code, to: `/khoa-hoc/${course.id}` }, { label: 'Soạn bài' }]}>
      <PageHead title="Soạn bài" lead="Viết lời giảng theo từng slide và câu quiz cho từng buổi."
        actions={<button className="btn primary" onClick={async () => { if (dirty && !window.confirm('Có thay đổi chưa lưu, vẫn chuyển bước?')) return; await api.patchCourse(course.id, { step: 'kiem-tra' }); await refresh(); nav(`/khoa-hoc/${course.id}/kiem-tra`); }}>Sang kiểm tra chất lượng</button>} />
      <CourseStepper course={course} active="soan-thao" />
      <div className="grid editor-layout" ref={(element) => { if (element) element.inert = busy; }}>
        <Card title="Các buổi" flush>
          {course.lessons.map((l) => (
            <button key={l.id} className={`inbox-item ${l.id === lesson.id ? 'on' : ''}`} onClick={() => select(l.id)}>
              <div className="flex between center"><span className="small muted">Buổi {l.week}</span><LessonBadge s={l.state} /></div>
              <div style={{ fontWeight: 600, marginTop: 4, fontSize: 16 }}>{l.title}</div>
            </button>
          ))}
        </Card>

        <Card flush>
          {/* Buổi đã đăng: học viên giữ bản cũ, bản sửa phải duyệt và đăng lại mới thay */}
          {lesson.isLive && lesson.state !== 'da-dang' && <div className="note" style={{ margin: '12px 20px 0' }}>Học viên đang xem bản đã đăng trước đó. Bản sửa này sẽ thay khi bạn duyệt (bước Duyệt) và bấm Đăng ở bước Xuất bản.</div>}
          {lesson.state === 'da-dang' && <div className="note" style={{ margin: '12px 20px 0' }}>Buổi này đang hiện cho học viên. Nếu bạn lưu thay đổi, buổi chuyển về Bản nháp để duyệt lại; học viên vẫn xem bản cũ cho tới khi đăng lại.</div>}
          <div className="card-head tp-lesson-head" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: 1 }}>
              <input className="input bare" style={{ fontSize: 18 }} value={d.title} onChange={(e) => upd({ title: e.target.value })} />
              <div className="flex gap-8 center wrap mt-8">
                {course.outcomes.map((o) => { const on = d.outcomeIds.includes(o.id); return <button key={o.id} className={`badge ${on ? 'info' : ''}`} style={{ cursor: 'pointer', opacity: on ? 1 : .55 }} title={o.text} onClick={() => upd({ outcomeIds: on ? d.outcomeIds.filter((x) => x !== o.id) : [...d.outcomeIds, o.id].sort() })}>{o.id}</button>; })}
                <span className="small muted">· {d.segments.length} slide · {d.quiz.length} quiz · {fmtTime(total)}</span>
              </div>
            </div>
            <div className="actions">
              {lesson.segments.length > 0 && <Link to={`/hoc/${course.id}/${lesson.id}`} className="btn sm"><PlayCircle size={14} />Xem thử</Link>}
              {lesson.segments.length > 0 && <button className="btn sm" disabled={busy} onClick={downloadPptx}><Download size={14} />Tải PowerPoint</button>}
              <button className="btn sm" onClick={() => openSuggest()}><FileSearch size={14} />Gợi ý slide từ tài liệu</button>
              <button className="btn sm" onClick={draftWithAi}><Sparkles size={14} />Tạo khung trống</button>
              <button className="btn sm primary" disabled={!dirty || busy} onClick={save}><Save size={14} />{busy ? 'Đang lưu…' : dirty ? 'Lưu' : 'Đã lưu'}</button>
            </div>
          </div>
          <div className="toolbar"><span className="small muted">Nguồn trong tài liệu gốc</span><input className="input grow" placeholder="Ví dụ: Giáo trình chương 2, tr.18-25; Slide tuần 2" value={d.refs} onChange={(e) => upd({ refs: e.target.value })} /></div>
          <div className="tabs"><button className={tab === 'bai' ? 'on' : ''} onClick={() => setTab('bai')}>Bài giảng ({d.segments.length})</button><button className={tab === 'quiz' ? 'on' : ''} onClick={() => setTab('quiz')}>Quiz ({d.quiz.length})</button><button className={tab === 'so-do' ? 'on' : ''} onClick={() => setTab('so-do')}>Sơ đồ kiến thức</button></div>

          {saveError && <p className="note err" role="alert">{saveError}</p>}
          {tab === 'bai' && (
            <>
              {imgErr && <div className="note err" style={{ margin: '12px 20px 0' }}>{imgErr}</div>}
              {d.segments.length === 0 && <Empty title="Buổi này chưa có bài giảng" actions={<><button className="btn primary" onClick={() => openSuggest()}><FileSearch size={15} />Gợi ý slide từ tài liệu</button><button className="btn" onClick={() => upd({ segments: [{ start: 0, end: 0, slideTitle: '', bullets: [], transcript: '' }] })}><Plus size={15} />Thêm slide</button><button className="btn" onClick={draftWithAi}><Sparkles size={15} />Tạo khung trống</button></>}>Để hệ thống đọc tài liệu đã tải lên và gợi ý các slide cho buổi này. Bạn xem, chọn slide nào ưng thì chấp nhận để tạo luôn.</Empty>}
              {d.segments.length > 0 && (
                <>
                  <div className="toolbar"><button className="btn sm" onClick={() => setLayoutOpen(true)}>Chọn bố cục slide</button><button className="btn sm" disabled={!!aiBusy} onClick={() => void splitLong()}>AI đề xuất tách slide</button><button className="btn sm" disabled={activeSlide >= d.segments.length - 1} onClick={merge}>Gộp với slide sau</button>{undo && <button className="btn sm" onClick={() => { upd({ segments: undo }); setUndo(null); }}>Hoàn tác</button>}</div>
                  <div className="storyboard" aria-label="Storyboard">
                    {d.segments.map((x, i) => (
                      <div key={i} className={`sb-card ${activeSlide === i ? 'selected' : ''} ${drag?.over === i && drag.from !== i ? 'over' : ''}`} draggable onDragStart={() => setDrag({ from: i, over: i })} onDragOver={(e) => { e.preventDefault(); if (drag && drag.over !== i) setDrag({ ...drag, over: i }); }} onDrop={() => { if (drag) reorder(drag.from, i); setDrag(null); }} onDragEnd={() => setDrag(null)}>
                        <button className="sb-thumb sb-open" aria-pressed={activeSlide === i} aria-label={`Chỉnh slide ${i + 1}: ${x.slideTitle}`} onClick={() => setActiveSlide(i)}><SlideBody seg={x} compact /></button>
                        <div className="sb-meta"><b>{i + 1}</b><span>{x.audio && !x.audio.stale ? `${x.audio.durationSec.toFixed(1)} giây` : `~${x.estimatedDuration ?? estimateSec(x.transcript)} giây`}</span><span><button title="Nhân đôi slide" onClick={() => dup(i)}><Copy size={12} /></button></span></div>
                      </div>
                    ))}
                  </div>
                  <div className="sb-hint">Chọn slide để chỉnh. Kéo thả để đổi thứ tự.</div>
                </>
              )}
              {d.segments.map((s, i) => i === Math.min(activeSlide, d.segments.length - 1) && (
                <div key={i} id={`slide-${i}`} className="slide-edit">
                  <div><div className="idx">{i + 1}</div></div>
                  <div>
                    <div className="flex gap-8 center mb-16">
                      <input className="input" placeholder="Tiêu đề slide" value={s.slideTitle} onChange={(e) => setSeg(i, { slideTitle: e.target.value })} />
                      <button className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} title="Lên"><ArrowUp size={15} /></button>
                      <button className="icon-btn" disabled={i === d.segments.length - 1} onClick={() => move(i, 1)} title="Xuống"><ArrowDown size={15} /></button>
                      <button className="icon-btn" onClick={() => upd({ segments: d.segments.filter((_, j) => j !== i) })} title="Xóa slide"><Trash2 size={15} /></button>
                    </div>
                    <div className="layout-pick" role="group" aria-label="Bố cục slide"><span className="small muted">Bố cục:</span>{LAYOUTS.map((l) => <button key={l.id} type="button" className={`chip ${layoutOf(s) === l.id || (!s.image && l.id === 'chu') ? 'on' : ''}`} disabled={!s.image && l.id.startsWith('anh-')} title={!s.image && l.id !== 'chu' ? 'Thêm ảnh để dùng bố cục có ảnh' : ''} onClick={() => setSeg(i, { layout: l.id })}>{l.label}</button>)}</div>
                    <div className="img-tools">
                      <button className="btn sm" onClick={() => setImageOpen(true)}><ImagePlus size={14} />{s.image ? 'Chỉnh hình minh họa' : 'Thêm ảnh minh họa'}</button>
                      <input className="input" aria-label="Liên kết ảnh" placeholder="hoặc dán link ảnh https://…" value={s.image?.startsWith('data:') ? '' : s.image ?? ''} onChange={(e) => setSeg(i, { image: e.target.value.trim() || undefined, imageSource: undefined, imageRights: undefined, layout: s.layout ?? 'anh-phai' })} />
                      {s.image && <button className="btn sm ghost" onClick={() => setSeg(i, { image: undefined, imageSource: undefined, imageRights: undefined })}>Bỏ ảnh</button>}
                    </div>
                    {s.image && ['anh-phai', 'anh-trai', 'anh-tren'].includes(layoutOf(s)) && <label className="field">Vùng dành cho ảnh · {s.imageShare ?? 42}%<input type="range" min={25} max={65} value={s.imageShare ?? 42} onChange={(e) => setSeg(i, { imageShare: Number(e.target.value) })} /></label>}
                    <div className="field"><label>Thời lượng ước tính (giây)<input className="input" type="number" min={1} max={600} value={s.estimatedDuration ?? ''} placeholder={String(estimateSec(s.transcript))} onChange={(e) => { const n = Number(e.target.value); setSeg(i, { estimatedDuration: n > 0 ? Math.min(600, n) : undefined }); }} /></label>{s.audio && !s.audio.stale && <span className="hint">Bản thu thực tế {s.audio.durationSec.toFixed(1)} giây được dùng khi phát.</span>}</div>
                    <div className="slide-row">
                    <div className="slide-grid">
                      <div className="field" style={{ margin: 0 }}><label className="small">Ý trên slide (mỗi dòng một ý)</label><textarea className="textarea" value={s.bullets.join('\n')} onChange={(e) => setSeg(i, { bullets: e.target.value.split('\n') })} onBlur={() => setSeg(i, { bullets: s.bullets.map((b) => b.trim()).filter(Boolean) })} />
                      </div>
                      <div className="field" style={{ margin: 0 }}><label className="small">Lời giảng <span className="muted">(~{Math.max(15, Math.round(s.transcript.trim().length / 14))} giây)</span></label><textarea className="textarea" value={s.transcript} onChange={(e) => setSeg(i, { transcript: e.target.value })} />
                      </div>
                    </div>
                    <div className="slide-thumb" aria-label="Xem trước slide"><SlideBody seg={s} compact /></div>
                    </div>
                    <div className="ai-row">{aiBusy === 'rewrite' ? <Loader2 size={14} className="spin" /> : <Wand2 size={14} />}<span>AI viết lại</span>
                      <select className="select" aria-label="Phần cần viết lại" style={{ width: 'auto' }} disabled={!!aiBusy} value={rewriteTarget} onChange={(e) => setRewriteTarget(e.target.value as typeof rewriteTarget)}><option value="bullets">Nội dung slide</option><option value="transcript">Lời giảng</option><option value="both">Cả hai</option></select>
                      {([['gon', 'Gọn hơn'], ['de-hieu', 'Dễ hiểu hơn'], ['chi-tiet', 'Chi tiết hơn']] as [RewriteMode, string][]).map(([m, l]) => <button key={m} className="chip" disabled={!!aiBusy || !s.transcript.trim() && !s.bullets.length} onClick={() => void rewrite(i, m)}>{l}</button>)}
                      <button className="chip" disabled={!!aiBusy || !aiReal} onClick={() => void rewrite(i, undefined, 'Thêm một ví dụ minh họa ngắn, dựa trên nội dung đã cho, không đưa số liệu tự suy đoán.')}>Thêm ví dụ</button>
                    </div>
                    {aiReal && <div className="img-tools"><input className="input" aria-label="Yêu cầu riêng" placeholder="Nhập yêu cầu viết lại riêng…" maxLength={300} value={rewriteRequest} onChange={(e) => setRewriteRequest(e.target.value)} /><button className="btn sm" disabled={!!aiBusy || !rewriteRequest.trim()} onClick={() => void rewrite(i, undefined, rewriteRequest.trim())}>Tạo đề xuất</button></div>}
                    <div className="actions mt-12"><Link className="btn sm" to={`/khoa-hoc/${course.id}/thu-am?b=${lesson.id}&slide=${i + 1}`}>Âm thanh và avatar</Link><Link className="btn sm" to={`/hoc/${course.id}/${lesson.id}?t=${s.start}`}>Xem thử slide đã lưu</Link></div>
                  </div>
                </div>
              ))}
              {d.segments.length > 0 && <div className="item-row"><button className="btn sm" onClick={() => upd({ segments: [...d.segments, { start: 0, end: 0, slideTitle: '', bullets: [], transcript: '' }] })}><Plus size={14} />Thêm slide</button></div>}
            </>
          )}

          {tab === 'so-do' && <ConceptMapEditor key={lesson.id} lesson={lesson} lessonDirty={dirty} />}

          {tab === 'quiz' && (
            <>
              <div className="ai-quiz">
                <div className="ai-quiz-head"><Sparkles size={16} /><b>AI tạo quiz</b><span className="small muted">Từ bài giảng đang soạn và/hoặc tệp tài liệu. Câu do AI tạo chỉ là bản nháp, bạn duyệt trước khi lưu.</span></div>
                <div className="flex gap-8 center wrap">
                  <input ref={quizFileInput} type="file" accept={QUIZ_FILE_ACCEPT} hidden onChange={(e) => pickQuizFile(e.target.files?.[0] ?? null)} />
                  <button className="btn sm" disabled={quizBusy} onClick={() => quizFileInput.current?.click()}><FileSearch size={14} />{quizFile ? 'Đổi tệp' : 'Tải tệp lên'}</button>
                  {quizFile && <span className="chip">{quizFile.name} · {(quizFile.size / 1024 / 1024).toFixed(1)} MB<button className="icon-btn" title="Bỏ tệp" disabled={quizBusy} onClick={() => pickQuizFile(null)}><X size={13} /></button></span>}
                  <label className="flex gap-8 center small">Số câu
                    <select className="select" style={{ width: 'auto' }} value={quizCount} disabled={quizBusy} onChange={(e) => setQuizCount(Number(e.target.value))}>{[3, 5, 10, 15].map((n) => <option key={n} value={n}>{n}</option>)}</select>
                  </label>
                  <button className="btn sm primary" disabled={quizBusy || aiChecking || aiReal === false || course.outcomes.length === 0} onClick={() => void generateQuiz()}>{quizBusy ? <Loader2 size={14} className="spin" /> : <Wand2 size={14} />}{quizBusy ? 'AI đang soạn…' : 'Tạo quiz bằng AI'}</button>
                  <button className="btn sm" disabled={aiChecking || quizBusy} onClick={() => setAiCheckVersion((v) => v + 1)}>{aiChecking ? 'Đang kiểm tra AI…' : 'Kiểm tra lại AI'}</button>
                </div>
                <span className="small muted">Nhận PDF, Word (.docx), PowerPoint (.pptx), .txt, tối đa {QUIZ_FILE_MAX_MB} MB. Tệp chỉ để AI đọc, không lưu lại.</span>
                {aiReal === false && <div className="note warn" role="status">Máy chủ chưa có khóa Gemini nên chưa dùng được AI tạo quiz. Thêm khóa đang dùng cho giọng đọc vào cấu hình máy chủ, triển khai lại rồi bấm Kiểm tra lại AI.</div>}
                {aiStatusError && <div className="note warn" role="status">Chưa kiểm tra được AI: {aiStatusError}. Bạn có thể kiểm tra lại hoặc thử tạo quiz.</div>}
                {course.outcomes.length === 0 && <div className="note warn">Thêm chuẩn đầu ra cho khóa học trước khi tạo quiz.</div>}
                {quizMsg && <div className={`note${quizMsg.err ? ' err' : ''}`} role={quizMsg.err ? 'alert' : 'status'}>{quizMsg.text}</div>}
              </div>
              {d.quiz.length === 0 && <Empty title="Chưa có câu quiz">Thêm vài câu để học viên tự kiểm tra cuối buổi.</Empty>}
              {d.quiz.map((q, i) => (
                <div key={q.id} className="slide-edit">
                  <div><div className="idx">{i + 1}</div></div>
                  <div>
                    <div className="flex gap-8 center mb-16"><input className="input" placeholder="Câu hỏi" value={q.question} onChange={(e) => setQ(i, { question: e.target.value })} /><button className="icon-btn" onClick={() => upd({ quiz: d.quiz.filter((_, j) => j !== i) })} title="Xóa câu"><Trash2 size={15} /></button></div>
                    <div className="slide-grid mb-16">
                      {q.options.map((o, j) => (
                        <label key={j} className="flex gap-8 center"><input type="radio" name={`q${q.id}`} checked={q.answer === j} onChange={() => setQ(i, { answer: j })} style={{ accentColor: 'var(--accent-strong)' }} title="Đáp án đúng" /><input className="input" placeholder={`Đáp án ${String.fromCharCode(65 + j)}`} value={o} onChange={(e) => setQ(i, { options: q.options.map((x, k) => (k === j ? e.target.value : x)) })} /></label>
                      ))}
                    </div>
                    {(hasMath(q.question) || q.options.some(hasMath)) && <div className="equation-preview mb-16"><small>Xem trước công thức</small><MathText text={q.question} />{q.options.map((o, j) => <div key={j} className="equation-preview-option"><b>{String.fromCharCode(65 + j)}</b><MathText text={o} /></div>)}</div>}
                    <div className="flex gap-12 wrap">
                      <select className="select" style={{ width: 'auto' }} value={q.outcomeId} onChange={(e) => setQ(i, { outcomeId: e.target.value })}>{course.outcomes.map((o) => <option key={o.id} value={o.id}>{o.id}</option>)}</select>
                      <select className="select" style={{ width: 'auto' }} value={q.bloom} onChange={(e) => setQ(i, { bloom: e.target.value as QuizItem['bloom'] })}>{BLOOM.map((b) => <option key={b}>{b}</option>)}</select>
                      <span className="small muted" style={{ alignSelf: 'center' }}>Chọn nút tròn để đánh dấu đáp án đúng</span>
                    </div>
                  </div>
                </div>
              ))}
              <div className="item-row"><button className="btn sm" disabled={course.outcomes.length === 0} onClick={() => upd({ quiz: [...d.quiz, { id: 'q' + Date.now(), question: '', options: ['', '', '', ''], answer: 0, outcomeId: d.outcomeIds[0] ?? course.outcomes[0]?.id ?? 'KQ1', bloom: 'Hiểu' }] })}><Plus size={14} />Thêm câu quiz</button></div>
            </>
          )}
        </Card>
      </div>
      {imageOpen && selectedSlide && <SlideImageEditor slide={selectedSlide} library={imageLibrary} onClose={() => setImageOpen(false)} onChange={(value) => setSeg(selectedIndex, { ...value, layout: !selectedSlide.layout || selectedSlide.layout === 'chu' ? 'anh-phai' : selectedSlide.layout })} />}
      {layoutOpen && d.segments.length > 0 && <SlideLayoutPicker slides={d.segments} onClose={() => setLayoutOpen(false)} onApply={(indices, layout) => {
        setUndo(d.segments); upd({ segments: d.segments.map((slide, index) => indices.includes(index) ? { ...slide, layout } : slide) });
      }} />}
      {proposal && <div className="modal-back"><div className="modal" role="dialog" aria-label={proposal.label}>
        <div className="modal-head"><h2>{proposal.label}</h2><button className="icon-btn" aria-label="Đóng" onClick={() => setProposal(null)}><X size={16} /></button></div>
        <div className="modal-body"><div className="grid half">
          <div><h3>Nội dung hiện tại</h3>{proposal.before.filter((item) => !proposal.after.includes(item)).map((item, index) => <div className="note" key={index}><b>{item.slideTitle}</b><ul>{item.bullets.map((bullet, n) => <li key={n}>{bullet}</li>)}</ul><p>{item.transcript}</p></div>)}</div>
          <div><h3>Bản đề xuất</h3>{proposal.after.map((item, index) => !proposal.before.includes(item) && <div className="note" key={index}>
            <label className="field">Tiêu đề<input className="input" value={item.slideTitle} onChange={(e) => setProposal({ ...proposal, after: proposal.after.map((s, j) => j === index ? { ...s, slideTitle: e.target.value } : s) })} /></label>
            <label className="field">Ý trên slide<textarea className="textarea" rows={3} value={item.bullets.join('\n')} onChange={(e) => setProposal({ ...proposal, after: proposal.after.map((s, j) => j === index ? { ...s, bullets: e.target.value.split('\n') } : s) })} /></label>
            <label className="field">Lời giảng<textarea className="textarea" rows={4} value={item.transcript} onChange={(e) => setProposal({ ...proposal, after: proposal.after.map((s, j) => j === index ? { ...s, transcript: e.target.value, audio: s.audio && { ...s.audio, stale: true } } : s) })} /></label>
          </div>)}</div>
        </div>{proposal.before.some((item) => item.audio && !proposal.after.includes(item)) && <p className="note warn">Kiểm tra lại âm thanh của các slide đã đổi lời giảng hoặc bị tách, gộp.</p>}</div>
        <div className="modal-foot"><button className="btn" onClick={() => setProposal(null)}>Bỏ qua</button><button className="btn primary" onClick={() => { setUndo(proposal.before); upd({ segments: proposal.after }); setProposal(null); }}>Áp dụng vào bản nháp</button></div>
      </div></div>}
      {sugOpen && (
        <div className="modal-back" onClick={() => !sugBusy && setSugOpen(false)}>
          <div className="modal" role="dialog" aria-label="Gợi ý slide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div><h2>Gợi ý cho Buổi {lesson.week}</h2><p className="small muted">Hệ thống đọc tài liệu và đề xuất slide. Chỉ slide bạn chấp nhận mới được tạo.</p></div>
              <button className="icon-btn" onClick={() => setSugOpen(false)} title="Đóng"><X size={16} /></button>
            </div>
            {files.length > 1 && (
              <div className="modal-docs"><span className="small muted">Đọc từ:</span>{files.map((f) => (
                <label key={f.id} className="chip-check"><input type="checkbox" checked={docIds.includes(f.id)} disabled={sugBusy} onChange={() => toggleDoc(f.id)} />{f.name}</label>
              ))}</div>
            )}
            <div className="modal-body">
              <label className="field">Phạm vi tài liệu <input className="input" value={scope} placeholder="Ví dụ: 12–18 (PDF: trang, Word: phần, PowerPoint: slide)" onChange={(e) => { setScope(e.target.value); setSug(null); }} /></label>
              <div className="actions"><button className="btn primary" disabled={sugBusy || !docIds.length} onClick={() => void requestSuggestions()}>Tạo gợi ý</button></div>
              {sug?.sourceRefs.length ? <div><p className="small">Phạm vi đã đọc: {sug.sourceRefs.join('; ')}</p><p className="small">{sug.note}</p></div> : null}
              {sugBusy && <div className="sug-state"><Loader2 size={20} className="spin" />Đang đọc tài liệu…</div>}
              {!sugBusy && sugErr && <div className="note err">{sugErr}</div>}
              {!sugBusy && files.length === 0 && <div className="note warn">Khóa này chưa có tệp tài liệu thật. Hãy tải giáo trình lên ở bước Tài liệu rồi quay lại.</div>}
              {!sugBusy && sug && sug.slides.length === 0 && files.length > 0 && <div className="note warn">{sug.note || 'Không tìm thấy nội dung để gợi ý.'}</div>}
              {!sugBusy && sug && sug.slides.map((x, i) => (
                <div key={i} className={`sug-card ${picked[i] ? 'on' : ''}`}>
                  <input type="checkbox" checked={picked[i] ?? false} onChange={() => setPicked(picked.map((v, j) => (j === i ? !v : v)))} aria-label={`Chọn slide ${i + 1}`} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="flex gap-8 center"><span className="idx">{i + 1}</span><input className="input bare" value={titles[i] ?? ''} onChange={(e) => setTitles(titles.map((t, j) => (j === i ? e.target.value : t)))} /></div>
                    <ul className="sug-bullets">{x.bullets.map((b, k) => <li key={k}>{b}</li>)}</ul>
                    {x.source && <span className="small">Nguồn: {x.source}</span>}{x.uncertain && <span className="badge warn">Cần kiểm tra</span>}<p className="small mt-8">{x.transcript}</p>
                  </div>
                </div>
              ))}
            </div>
            {sug && sug.slides.length > 0 && (
              <div className="modal-foot">
                {d.segments.length > 0 ? (
                  <div className="flex gap-12 center small">
                    <label className="flex gap-8 center"><input type="radio" name="mode" checked={mode === 'them'} onChange={() => setMode('them')} />Nối thêm vào cuối</label>
                    <label className="flex gap-8 center"><input type="radio" name="mode" checked={mode === 'thay'} onChange={() => setMode('thay')} />Thay các slide hiện có</label>
                  </div>
                ) : <span className="small muted">{chosenCount}/{sug.slides.length} slide được chọn</span>}
                <div className="flex gap-8">
                  <button className="btn" onClick={() => setSugOpen(false)}>Hủy</button>
                  <button className="btn primary" disabled={chosenCount === 0 || busy} onClick={accept}>Chấp nhận và tạo {chosenCount} slide</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </PageFrame>
  );
}
export default withCourse(Inner);
