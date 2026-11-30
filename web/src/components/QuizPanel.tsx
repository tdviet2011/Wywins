// Ra đề và làm bài trong bàn học: câu hỏi nhanh (đếm ngược) hoặc đề kiểm tra nhiều câu; giảng viên xem bảng điểm.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Clock, FileUp, Loader2, Plus, Sparkles, Trash2, X, XCircle } from 'lucide-react';
import type { QuizDraft, QuizState } from '@/lib/useTableCall';
import { api } from '@/services/api';
import { QUIZ_FILE_ACCEPT, QUIZ_FILE_MAX_MB } from '@/services/ai';
import { MathText } from './MathText';
import { hasMath } from '@/lib/math';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function Modal({ host, children, wide }: { host: HTMLElement | null; children: ReactNode; wide?: boolean }) {
  return createPortal(<div className="quiz-back"><div className={`quiz-box ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true">{children}</div></div>, host ?? document.body);
}

function useCountdown(quiz: QuizState, recvAt: number) {
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => tick((n) => n + 1), 250); return () => window.clearInterval(id); }, []);
  const left = quiz.endsAt - quiz.now - (Date.now() - recvAt); // đồng hồ máy chủ, không phụ thuộc giờ máy học viên
  return Math.max(0, Math.ceil(left / 1000));
}
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Đề đang diễn ra hoặc vừa xong: học viên làm bài, giảng viên theo dõi. Hiện giữa màn hình, tự bật khi giảng viên đăng đề. */
export function QuizPlay({ quiz, recvAt, isTeacher, host, onAnswer, onSubmit, onClose, onClear, onHide }: {
  quiz: QuizState; recvAt: number; isTeacher: boolean; host: HTMLElement | null;
  onAnswer: (qi: number, choice: number) => void; onSubmit: () => void; onClose: () => void; onClear: () => void; onHide: () => void;
}) {
  const left = useCountdown(quiz, recvAt);
  const open = quiz.status === 'open' && left > 0;
  const closed = quiz.status === 'closed' || left === 0;
  const pct = Math.max(0, Math.min(100, (left / quiz.durationSec) * 100));
  const mine = (i: number) => quiz.mine[String(i)];
  const head = (
    <div className="quiz-head">
      <b>{quiz.kind === 'quick' ? 'Câu hỏi nhanh' : quiz.title}</b>
      {!closed && <span className={`quiz-time ${left <= 10 ? 'low' : ''}`}><Clock size={14} />{quiz.kind === 'quick' ? `${left}s` : mmss(left)}</span>}
      {closed && <span className="quiz-time done">Đã kết thúc</span>}
    </div>
  );

  // ----- giảng viên -----
  if (isTeacher) {
    return (
      <Modal host={host} wide>
        {head}
        {!closed && <div className="quiz-bar"><i style={{ width: `${pct}%` }} /></div>}
        <p className="quiz-sub">{open ? `Đã có ${quiz.answered} bạn trả lời${quiz.kind === 'test' ? `, ${quiz.submitted} bạn đã nộp bài` : ''}.` : `${quiz.answered} bạn đã tham gia.`}</p>
        <div className="quiz-scroll">
          {quiz.questions.map((q, i) => (
            <div key={i} className="quiz-q">
              <p><b>Câu {i + 1}.</b> <MathText text={q.q} /></p>
              {q.options.map((o, j) => {
                const ok = quiz.correct?.[i] === j; const n = quiz.stats?.[i]?.[j];
                return <div key={j} className={`quiz-opt static ${ok ? 'ok' : ''}`}><span className="quiz-letter">{LETTERS[j]}</span><MathText text={o} />{closed && n !== undefined && <em>{n} bạn chọn</em>}{ok && <CheckCircle2 size={15} />}</div>;
              })}
            </div>
          ))}
          {closed && quiz.board && quiz.board.length > 0 && (
            <div className="quiz-board"><b>Bảng điểm</b>{quiz.board.map((r, i) => <div key={i}><span>{i + 1}. {r.name}</span><span>{r.score}/{quiz.total}</span></div>)}</div>
          )}
        </div>
        <div className="quiz-actions">
          {!closed && <button type="button" className="danger" onClick={onClose}>Dừng và hiện đáp án</button>}
          {closed && <button type="button" onClick={onClear}>Xong, đóng kết quả</button>}
          <button type="button" className="ghost" onClick={onHide}>Thu nhỏ</button>
        </div>
      </Modal>
    );
  }

  // ----- học viên -----
  return (
    <Modal host={host} wide={quiz.kind === 'test'}>
      {head}
      {!closed && <div className="quiz-bar"><i style={{ width: `${pct}%` }} /></div>}
      {open && !quiz.done && (
        <>
          <div className="quiz-scroll">
            {quiz.questions.map((q, i) => (
              <div key={i} className="quiz-q">
                <p>{quiz.kind === 'test' && <b>Câu {i + 1}. </b>}<MathText text={q.q} /></p>
                {q.options.map((o, j) => (
                  <button key={j} type="button" className={`quiz-opt ${mine(i) === j ? 'sel' : ''}`} onClick={() => onAnswer(i, j)}><span className="quiz-letter">{LETTERS[j]}</span><MathText text={o} /></button>
                ))}
              </div>
            ))}
          </div>
          <div className="quiz-actions">
            {quiz.kind === 'test'
              ? <><small>{Object.keys(quiz.mine).length}/{quiz.total} câu đã chọn</small><button type="button" onClick={onSubmit}>Nộp bài</button></>
              : <small>{mine(0) === undefined ? 'Chọn một đáp án, có thể đổi ý đến khi hết giờ.' : `Bạn chọn ${LETTERS[mine(0)]}. Có thể đổi ý đến khi hết giờ.`}</small>}
          </div>
        </>
      )}
      {open && quiz.done && (
        <div className="quiz-wait"><CheckCircle2 size={36} /><p>Bạn đã nộp bài{quiz.myScore !== undefined ? `, đúng ${quiz.myScore}/${quiz.total} câu` : ''}.</p><small>Đáp án sẽ hiện khi hết giờ.</small></div>
      )}
      {closed && (
        <>
          <p className="quiz-sub">{quiz.myScore !== undefined ? <>Bạn đúng <b>{quiz.myScore}/{quiz.total}</b> câu.</> : 'Bạn chưa trả lời.'}</p>
          <div className="quiz-scroll">
            {quiz.questions.map((q, i) => (
              <div key={i} className="quiz-q">
                <p>{quiz.kind === 'test' && <b>Câu {i + 1}. </b>}<MathText text={q.q} /></p>
                {q.options.map((o, j) => {
                  const ok = quiz.correct?.[i] === j; const picked = mine(i) === j;
                  return <div key={j} className={`quiz-opt static ${ok ? 'ok' : ''} ${picked && !ok ? 'bad' : ''}`}><span className="quiz-letter">{LETTERS[j]}</span><MathText text={o} />{picked && <em>{ok ? 'Bạn chọn, đúng' : 'Bạn chọn'}</em>}{ok ? <CheckCircle2 size={15} /> : picked ? <XCircle size={15} /> : null}</div>;
                })}
              </div>
            ))}
          </div>
          <div className="quiz-actions"><button type="button" onClick={onHide}>Đóng</button></div>
        </>
      )}
    </Modal>
  );
}

interface DraftQ { q: string; options: string[]; correct: number }
const SAMPLES: DraftQ[] = [
  { q: 'Khi giá một hàng hóa tăng, các yếu tố khác không đổi, lượng cầu thường:', options: ['Giảm', 'Tăng', 'Không đổi', 'Tăng gấp đôi'], correct: 0 },
  { q: 'Đường cầu thông thường dốc xuống vì:', options: ['Luật cầu', 'Luật cung', 'Chi phí cố định', 'Thuế'], correct: 0 },
  { q: 'Cung của một hàng hóa tăng khi:', options: ['Giá bán tăng', 'Thu nhập người mua tăng', 'Sở thích đổi', 'Dân số giảm'], correct: 0 },
  { q: 'Điểm cân bằng thị trường là nơi:', options: ['Lượng cung bằng lượng cầu', 'Giá bằng 0', 'Cung lớn hơn cầu', 'Cầu lớn hơn cung'], correct: 0 },
  { q: 'Chi phí cơ hội của một lựa chọn là:', options: ['Giá trị của phương án tốt nhất bị bỏ qua', 'Tiền phải trả', 'Thuế phải nộp', 'Lợi nhuận kế toán'], correct: 0 },
  { q: 'Hàng hóa thứ cấp là hàng hóa mà khi thu nhập tăng thì lượng cầu:', options: ['Giảm', 'Tăng', 'Không đổi', 'Bằng 0'], correct: 0 },
  { q: 'Độ co giãn của cầu theo giá lớn hơn 1 nghĩa là cầu:', options: ['Co giãn nhiều', 'Ít co giãn', 'Hoàn toàn không co giãn', 'Cố định'], correct: 0 },
  { q: 'Giá trần (giá tối đa) đặt thấp hơn giá cân bằng thường gây ra:', options: ['Thiếu hụt hàng', 'Dư thừa hàng', 'Giá tăng', 'Không ảnh hưởng'], correct: 0 },
];
const blankQ = (): DraftQ => ({ q: '', options: ['', '', '', ''], correct: 0 });
const isBlank = (d: DraftQ) => !d.q.trim() && d.options.every((o) => !o.trim());

type Sources = Awaited<ReturnType<typeof api.study.quizSources>>;
/** AI gợi ý câu hỏi + đáp án cho bàn: dựa trên khóa học gắn với bàn (nếu có) và/hoặc tệp giảng viên tải lên. Kết quả chỉ vào ô soạn để giảng viên duyệt. */
function QuizAi({ tableId, mode, onAdd }: { tableId: string; mode: 'quick' | 'test'; onAdd: (qs: DraftQ[]) => void }) {
  const [src, setSrc] = useState<Sources | null>(null);
  const [useCourse, setUseCourse] = useState(true);
  const [lessonId, setLessonId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [count, setCount] = useState(5);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ err: boolean; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { api.study.quizSources(tableId).then(setSrc).catch(() => setSrc({ course: null, lessons: [] })); }, [tableId]);
  const course = src?.course ?? null;
  const fromCourse = !!course && useCourse && src!.lessons.length > 0;

  const pick = (f: File | null) => {
    if (input.current) input.current.value = '';
    if (f && f.size > QUIZ_FILE_MAX_MB * 1024 * 1024) { setFile(null); setMsg({ err: true, text: `Tệp "${f.name}" nặng ${(f.size / 1024 / 1024).toFixed(1)} MB, vượt giới hạn ${QUIZ_FILE_MAX_MB} MB.` }); return; }
    setFile(f); setMsg(null);
  };
  const run = async () => {
    if (!fromCourse && !file) { setMsg({ err: true, text: course ? 'Hãy chọn dựa trên khóa học hoặc tải lên một tệp.' : 'Bàn này chưa gắn khóa học, hãy tải lên một tệp tài liệu hoặc đề có sẵn.' }); return; }
    setBusy(true); setMsg(null);
    try {
      const n = mode === 'quick' ? 1 : count;
      const r = await api.study.quizAi(tableId, { count: n, lessonId: fromCourse ? lessonId : '', useCourse: fromCourse, file });
      onAdd(r.questions.map((x) => ({ q: x.q, options: [...x.options, '', '', '', ''].slice(0, 4), correct: x.correct })));
      setMsg({ err: false, text: mode === 'quick' ? 'AI đã điền câu hỏi bên dưới. Hãy đọc lại trước khi gửi.' : `AI đã thêm ${r.questions.length} câu vào đề bên dưới. Hãy đọc lại, sửa đáp án nếu cần rồi mới đăng.` });
    } catch (e) { setMsg({ err: true, text: e instanceof Error ? e.message : 'AI chưa gợi ý được câu hỏi' }); }
    finally { setBusy(false); }
  };

  return (
    <div className="quiz-ai">
      <b className="quiz-ai-head"><Sparkles size={15} />AI gợi ý câu hỏi và đáp án</b>
      {src === null && <small>Đang xem bàn có gắn khóa học không…</small>}
      {course && (
        <>
          <label className="quiz-check"><input type="checkbox" checked={useCourse} disabled={busy} onChange={(e) => setUseCourse(e.target.checked)} />Dựa trên khóa học <b>{course.code} · {course.title}</b></label>
          {useCourse && src!.lessons.length > 0 && (
            <label className="quiz-field">Phạm vi
              <select value={lessonId} disabled={busy} onChange={(e) => setLessonId(e.target.value)}>
                <option value="">Cả khóa học</option>
                {src!.lessons.map((l) => <option key={l.id} value={l.id}>Tuần {l.week}: {l.title}</option>)}
              </select>
            </label>
          )}
          {useCourse && src!.lessons.length === 0 && <small>Khóa học này chưa có buổi nào có nội dung để AI đọc. Bạn vẫn có thể tải lên một tệp.</small>}
        </>
      )}
      <div className="quiz-ai-row">
        <input ref={input} type="file" accept={QUIZ_FILE_ACCEPT} hidden onChange={(e) => pick(e.target.files?.[0] ?? null)} />
        <button type="button" className="quiz-add" disabled={busy} onClick={() => input.current?.click()}><FileUp size={14} />{file ? 'Đổi tệp' : 'Tải tệp lên'}</button>
        {file && <span className="quiz-file">{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB<button type="button" title="Bỏ tệp" disabled={busy} onClick={() => pick(null)}><X size={13} /></button></span>}
        {mode === 'test' && <label className="quiz-field inline">Số câu<select value={count} disabled={busy} onChange={(e) => setCount(Number(e.target.value))}>{[3, 5, 10, 15].map((v) => <option key={v} value={v}>{v}</option>)}</select></label>}
        <button type="button" className="quiz-ai-go" disabled={busy || src === null} onClick={() => void run()}>{busy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}{busy ? 'AI đang soạn…' : 'Gợi ý bằng AI'}</button>
      </div>
      <small>Tệp: PDF, Word (.docx), PowerPoint (.pptx) hoặc .txt, tối đa {QUIZ_FILE_MAX_MB} MB. Có thể là tài liệu bài học hoặc đề có sẵn đáp án. Tệp chỉ để AI đọc, không lưu lại.</small>
      {msg && <div className={msg.err ? 'call-err' : 'quiz-ai-ok'} role={msg.err ? 'alert' : 'status'}>{msg.text}</div>}
    </div>
  );
}

function QEditor({ d, onChange, onRemove }: { d: DraftQ; onChange: (d: DraftQ) => void; onRemove?: () => void }) {
  return (
    <div className="quiz-edit">
      <textarea rows={2} placeholder="Nhập câu hỏi…" value={d.q} onChange={(e) => onChange({ ...d, q: e.target.value })} />
      {d.options.map((o, j) => (
        <label key={j} className="quiz-edit-opt">
          <input type="radio" checked={d.correct === j} onChange={() => onChange({ ...d, correct: j })} title="Đáp án đúng" />
          <span>{LETTERS[j]}</span>
          <input type="text" placeholder={`Đáp án ${LETTERS[j]}${j >= 2 ? ' (có thể để trống)' : ''}`} value={o} onChange={(e) => onChange({ ...d, options: d.options.map((x, k) => (k === j ? e.target.value : x)) })} />
        </label>
      ))}
      <small>Chấm tròn bên trái chọn đáp án đúng.</small>
      {(hasMath(d.q) || d.options.some(hasMath)) && <div className="equation-preview"><small>Xem trước công thức</small><MathText text={d.q} />{d.options.map((o, j) => <div key={j} className="equation-preview-option"><b>{LETTERS[j]}</b><MathText text={o} /></div>)}</div>}
      {onRemove && <button type="button" className="quiz-rm" onClick={onRemove}><Trash2 size={14} />Xóa câu này</button>}
    </div>
  );
}

/** Giảng viên ra đề: câu hỏi nhanh (trả lời trong 30 giây) hoặc đề kiểm tra làm trong buổi. */
export function QuizComposer({ host, tableId, onStart, onCancel }: { host: HTMLElement | null; tableId: string; onStart: (d: QuizDraft) => void; onCancel: () => void }) {
  const [mode, setMode] = useState<'quick' | 'test'>('quick');
  const [sec, setSec] = useState(30);
  const [mins, setMins] = useState(15);
  const [title, setTitle] = useState('Kiểm tra trong buổi');
  const [qs, setQs] = useState<DraftQ[]>([blankQ()]);
  const [err, setErr] = useState('');
  const list = mode === 'quick' ? qs.slice(0, 1) : qs;

  const submit = () => {
    const out: QuizDraft['questions'] = [];
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      if (!d.q.trim()) { setErr(`Câu ${i + 1} chưa có nội dung.`); return; }
      const idx: number[] = []; d.options.forEach((o, j) => { if (o.trim()) idx.push(j); });
      if (idx.length < 2) { setErr(`Câu ${i + 1} cần ít nhất 2 đáp án.`); return; }
      if (!d.options[d.correct]?.trim()) { setErr(`Câu ${i + 1}: đáp án đúng đang để trống.`); return; }
      out.push({ q: d.q.trim(), options: idx.map((j) => d.options[j].trim()), correct: idx.indexOf(d.correct) });
    }
    onStart(mode === 'quick' ? { kind: 'quick', title: 'Câu hỏi nhanh', durationSec: sec, questions: out } : { kind: 'test', title: title.trim() || 'Đề kiểm tra', durationMin: mins, questions: out });
  };

  return (
    <Modal host={host} wide>
      <div className="quiz-head"><b>Ra đề</b></div>
      <div className="quiz-tabs">
        <button type="button" className={mode === 'quick' ? 'on' : ''} onClick={() => setMode('quick')}>Câu hỏi nhanh</button>
        <button type="button" className={mode === 'test' ? 'on' : ''} onClick={() => setMode('test')}>Đề kiểm tra trong buổi</button>
      </div>
      <div className="quiz-scroll">
        <QuizAi tableId={tableId} mode={mode} onAdd={(add) => {
          setErr('');
          if (mode === 'quick') { setQs([add[0], ...qs.slice(1)]); return; }
          const keep = qs.filter((d) => !isBlank(d));
          setQs([...keep, ...add].slice(0, 40));
        }} />
        <button type="button" className="quiz-add" onClick={() => { const pick = () => { const c = SAMPLES[Math.floor(Math.random() * SAMPLES.length)]; const order = c.options.map((_, i) => i).sort(() => Math.random() - 0.5); return { q: c.q, options: order.map((i) => c.options[i]), correct: order.indexOf(c.correct) }; }; setQs(mode === 'quick' ? [pick()] : [pick(), pick(), pick()]); setErr(''); }}>Dùng câu mẫu (kinh tế vi mô)</button>
        {mode === 'quick' ? (
          <>
            <p className="quiz-sub">Câu trắc nghiệm hiện ngay trên máy học viên, các bạn chọn đáp án trong thời gian giới hạn. Hết giờ hiện đáp án và số bạn chọn từng phương án.</p>
            <label className="quiz-field">Thời gian trả lời
              <select value={sec} onChange={(e) => setSec(Number(e.target.value))}>{[15, 30, 45, 60, 90, 120].map((v) => <option key={v} value={v}>{v} giây</option>)}</select>
            </label>
            <QEditor d={qs[0]} onChange={(d) => setQs([d, ...qs.slice(1)])} />
          </>
        ) : (
          <>
            <p className="quiz-sub">Đề nhiều câu, học viên làm trong buổi và bấm Nộp bài. Hết giờ hiện đáp án, giảng viên xem bảng điểm. Khi đăng đề, tin báo tự nhảy vào khung chat.</p>
            <div className="quiz-row">
              <label className="quiz-field">Tên đề<input type="text" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
              <label className="quiz-field">Thời gian làm bài
                <select value={mins} onChange={(e) => setMins(Number(e.target.value))}>{[5, 10, 15, 20, 30, 45, 60, 90].map((v) => <option key={v} value={v}>{v} phút</option>)}</select>
              </label>
            </div>
            {qs.map((d, i) => <div key={i}><b className="quiz-qn">Câu {i + 1}</b><QEditor d={d} onChange={(nd) => setQs(qs.map((x, k) => (k === i ? nd : x)))} onRemove={qs.length > 1 ? () => setQs(qs.filter((_, k) => k !== i)) : undefined} /></div>)}
            {qs.length < 40 && <button type="button" className="quiz-add" onClick={() => setQs([...qs, blankQ()])}><Plus size={14} />Thêm câu hỏi</button>}
          </>
        )}
        {err && <div className="call-err">{err}</div>}
      </div>
      <div className="quiz-actions"><button type="button" onClick={submit}>{mode === 'quick' ? 'Gửi câu hỏi' : 'Đăng đề'}</button><button type="button" className="ghost" onClick={onCancel}>Hủy</button></div>
    </Modal>
  );
}
