/**
 * BƯỚC 3 - Soạn bài: viết lời giảng theo từng slide và quiz cho từng buổi.
 * Có gợi ý slide từ tài liệu gốc (kèm nguồn), tải về PowerPoint, xem thử như học viên.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Trash2, ArrowUp, ArrowDown, Sparkles, Save, PlayCircle, FileSearch, Download, X, Loader2 } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, LessonBadge, Empty } from '@/components/ui';
import { CourseStepper } from '@/components/CourseStepper';
import { withCourse } from '@/lib/withCourse';
import { BLOOM, layout } from '@/lib/lesson';
import { fmtTime, useApp } from '@/services/store/AppStore';
import { api, type SlideSuggestion } from '@/services/api';
import { ai } from '@/services/ai';
import type { Course, Lesson, QuizItem, Segment } from '@/types/domain';
import { ConceptMapEditor } from '@/components/concept-map/ConceptMapEditor';

interface Draft { title: string; outcomeIds: string[]; refs: string; segments: Segment[]; quiz: QuizItem[] }
const toDraft = (l: Lesson): Draft => ({ title: l.title, outcomeIds: l.outcomeIds, refs: l.sourceRefs.join('; '), segments: l.segments, quiz: l.quiz });

function Inner({ course }: { course: Course }) {
  const { refresh } = useApp();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const lesson = course.lessons.find((l) => l.id === params.get('b')) ?? course.lessons.find((l) => l.segments.length === 0) ?? course.lessons[0];
  const [d, setD] = useState<Draft>(() => toDraft(lesson));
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

  useEffect(() => { setD(toDraft(lesson)); setDirty(false); setSugOpen(false); }, [lesson.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const upd = (p: Partial<Draft>) => { setD((x) => ({ ...x, ...p })); setDirty(true); };
  const total = useMemo(() => layout(d.segments).durationSec, [d.segments]);

  const select = (id: string) => {
    if (dirty && !window.confirm('Buổi này có thay đổi chưa lưu. Bỏ thay đổi và chuyển buổi?')) return;
    setParams({ b: id });
  };
  // Lưu buổi học: tính lại mốc thời gian slide; buổi đã duyệt mà sửa thì về Bản nháp (server cũng xử lý buổi đã đăng).
  const persist = async (next: Draft, fromAi = false) => {
    setBusy(true);
    const { segments, durationSec } = layout(next.segments);
    const has = segments.length > 0;
    await api.patchLesson(lesson.id, {
      title: next.title.trim() || lesson.title, outcomeIds: next.outcomeIds, sourceRefs: next.refs.split(';').map((x) => x.trim()).filter(Boolean),
      segments, quiz: next.quiz, durationSec, aiGenerated: fromAi ? true : undefined,
      state: !has ? 'chua-tao' : lesson.state === 'chua-tao' || lesson.state === 'da-duyet' ? 'ban-nhap' : lesson.state,
    });
    await refresh(); setD({ ...next, segments }); setDirty(false); setBusy(false);
  };
  const save = () => persist(d);

  // Gọi server gợi ý slide từ các tài liệu đã chọn; giảng viên tick slide muốn lấy rồi bấm Chấp nhận.
  const openSuggest = async (ids: string[] = files.map((x) => x.id)) => {
    setSugOpen(true); setSugBusy(true); setSugErr(''); setSug(null); setDocIds(ids);
    try {
      const r = await api.suggestSlides(lesson.id, ids.length === files.length ? [] : ids);
      setSug(r); setPicked(r.slides.map(() => true)); setTitles(r.slides.map((x) => x.slideTitle));
      setMode(d.segments.length ? 'them' : 'thay');
    } catch (e) { setSugErr(e instanceof Error ? e.message : 'Không tạo được gợi ý'); }
    setSugBusy(false);
  };
  const toggleDoc = (id: string) => { const next = docIds.includes(id) ? docIds.filter((x) => x !== id) : [...docIds, id]; if (next.length) void openSuggest(next); };
  const chosenCount = picked.filter(Boolean).length;
  const accept = async () => {
    if (!sug || chosenCount === 0) return;
    const chosen = sug.slides.map((x, i) => ({ start: 0, end: 0, slideTitle: titles[i].trim() || x.slideTitle, bullets: x.bullets, transcript: x.transcript })).filter((_, i) => picked[i]);
    const refs = d.refs.split(';').map((x) => x.trim()).filter(Boolean);
    const mergedRefs = mode === 'thay' ? sug.sourceRefs : [...new Set([...refs, ...sug.sourceRefs])];
    await persist({ ...d, segments: mode === 'thay' ? chosen : [...d.segments, ...chosen], refs: mergedRefs.join('; ') }, true);
    setSugOpen(false); setTab('bai');
  };
  const downloadPptx = async () => {
    if (dirty) await save();
    window.location.assign(api.slidesPptxUrl(lesson.id));
  };

  const draftWithAi = async () => {
    if (d.segments.length && !window.confirm('Thay bài giảng và quiz hiện tại bằng bản nháp mới?')) return;
    const r = await ai.lessons.generate({ lesson: { ...lesson, title: d.title, outcomeIds: d.outcomeIds }, outcomes: course.outcomes });
    upd({ segments: r.segments, quiz: r.quiz });
  };

  const setSeg = (i: number, p: Partial<Segment>) => upd({ segments: d.segments.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  const move = (i: number, dir: -1 | 1) => { const a = [...d.segments]; [a[i], a[i + dir]] = [a[i + dir], a[i]]; upd({ segments: a }); };
  const setQ = (i: number, p: Partial<QuizItem>) => upd({ quiz: d.quiz.map((q, j) => (j === i ? { ...q, ...p } : q)) });

  return (
    <PageFrame crumbs={[{ label: 'Khóa học', to: '/khoa-hoc' }, { label: course.code, to: `/khoa-hoc/${course.id}` }, { label: 'Soạn bài' }]}>
      <PageHead title="Soạn bài" lead="Viết lời giảng theo từng slide và câu quiz cho từng buổi."
        actions={<button className="btn primary" onClick={async () => { if (dirty && !window.confirm('Có thay đổi chưa lưu, vẫn chuyển bước?')) return; await api.patchCourse(course.id, { step: 'kiem-tra' }); await refresh(); nav(`/khoa-hoc/${course.id}/kiem-tra`); }}>Sang kiểm tra chất lượng</button>} />
      <CourseStepper course={course} active="soan-thao" />
      <div className="grid" style={{ gridTemplateColumns: '260px minmax(0,1fr)', alignItems: 'start' }}>
        <Card title="Các buổi" flush>
          {course.lessons.map((l) => (
            <button key={l.id} className={`inbox-item ${l.id === lesson.id ? 'on' : ''}`} onClick={() => select(l.id)}>
              <div className="flex between center"><span className="small muted">Buổi {l.week}</span><LessonBadge s={l.state} /></div>
              <div style={{ fontWeight: 600, marginTop: 4, fontSize: 13.5 }}>{l.title}</div>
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
              <button className="btn sm primary" disabled={!dirty || busy} onClick={save}><Save size={14} />{dirty ? 'Lưu' : 'Đã lưu'}</button>
            </div>
          </div>
          <div className="toolbar"><span className="small muted">Nguồn trong tài liệu gốc</span><input className="input grow" placeholder="Ví dụ: Giáo trình chương 2, tr.18-25; Slide tuần 2" value={d.refs} onChange={(e) => upd({ refs: e.target.value })} /></div>
          <div className="tabs"><button className={tab === 'bai' ? 'on' : ''} onClick={() => setTab('bai')}>Bài giảng ({d.segments.length})</button><button className={tab === 'quiz' ? 'on' : ''} onClick={() => setTab('quiz')}>Quiz ({d.quiz.length})</button><button className={tab === 'so-do' ? 'on' : ''} onClick={() => setTab('so-do')}>Sơ đồ kiến thức</button></div>

          {tab === 'bai' && (
            <>
              {d.segments.length === 0 && <Empty title="Buổi này chưa có bài giảng" actions={<><button className="btn primary" onClick={() => openSuggest()}><FileSearch size={15} />Gợi ý slide từ tài liệu</button><button className="btn" onClick={() => upd({ segments: [{ start: 0, end: 0, slideTitle: '', bullets: [], transcript: '' }] })}><Plus size={15} />Thêm slide</button><button className="btn" onClick={draftWithAi}><Sparkles size={15} />Tạo khung trống</button></>}>Để hệ thống đọc tài liệu đã tải lên và gợi ý các slide cho buổi này. Bạn xem, chọn slide nào ưng thì chấp nhận để tạo luôn.</Empty>}
              {d.segments.map((s, i) => (
                <div key={i} className="slide-edit">
                  <div><div className="idx">{i + 1}</div></div>
                  <div>
                    <div className="flex gap-8 center mb-16">
                      <input className="input" placeholder="Tiêu đề slide" value={s.slideTitle} onChange={(e) => setSeg(i, { slideTitle: e.target.value })} />
                      <button className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} title="Lên"><ArrowUp size={15} /></button>
                      <button className="icon-btn" disabled={i === d.segments.length - 1} onClick={() => move(i, 1)} title="Xuống"><ArrowDown size={15} /></button>
                      <button className="icon-btn" onClick={() => upd({ segments: d.segments.filter((_, j) => j !== i) })} title="Xóa slide"><Trash2 size={15} /></button>
                    </div>
                    <div className="slide-row">
                    <div className="slide-grid">
                      <div className="field" style={{ margin: 0 }}><label className="small">Ý trên slide (mỗi dòng một ý)</label><textarea className="textarea" value={s.bullets.join('\n')} onChange={(e) => setSeg(i, { bullets: e.target.value.split('\n') })} onBlur={() => setSeg(i, { bullets: s.bullets.map((b) => b.trim()).filter(Boolean) })} /></div>
                      <div className="field" style={{ margin: 0 }}><label className="small">Lời giảng <span className="muted">(~{Math.max(15, Math.round(s.transcript.trim().length / 14))} giây)</span></label><textarea className="textarea" value={s.transcript} onChange={(e) => setSeg(i, { transcript: e.target.value })} /></div>
                    </div>
                    <div className="slide-thumb" aria-label="Xem trước slide"><b>{s.slideTitle || 'Tiêu đề slide'}</b><ul>{s.bullets.filter(Boolean).slice(0, 5).map((b, k) => <li key={k}>{b}</li>)}</ul></div>
                    </div>
                  </div>
                </div>
              ))}
              {d.segments.length > 0 && <div className="item-row"><button className="btn sm" onClick={() => upd({ segments: [...d.segments, { start: 0, end: 0, slideTitle: '', bullets: [], transcript: '' }] })}><Plus size={14} />Thêm slide</button></div>}
            </>
          )}

          {tab === 'so-do' && <ConceptMapEditor key={lesson.id} lesson={lesson} lessonDirty={dirty} />}

          {tab === 'quiz' && (
            <>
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
                    {x.source && <span className="badge">{x.source}</span>}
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
