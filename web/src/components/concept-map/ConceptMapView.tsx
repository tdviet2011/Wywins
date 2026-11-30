/**
 * XEM SƠ ĐỒ KIẾN THỨC (học viên, và giảng viên xem trước): sơ đồ SVG + khung chi tiết của khái niệm đang chọn
 * với 4 tab Giải thích | Ví dụ | Video | Luyện tập. Luyện tập chấm đúng/sai ngay tại chỗ, không lưu kết quả.
 */
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, PlayCircle, RotateCcw, XCircle, X } from 'lucide-react';
import { fmtTime } from '@/services/store/AppStore';
import type { QuizItem, Segment } from '@/types/domain';
import type { ConceptMap, ConceptNode } from '@/services/api-concepts';
import { ConceptGraph } from './ConceptGraph';
import { MathText } from '../MathText';
import './concept-map.css';

type DTab = 'giai-thich' | 'vi-du' | 'video' | 'luyen-tap';
const DTABS: { id: DTab; label: string }[] = [{ id: 'giai-thich', label: 'Giải thích' }, { id: 'vi-du', label: 'Ví dụ' }, { id: 'video', label: 'Video' }, { id: 'luyen-tap', label: 'Luyện tập' }];
const LETTERS = 'ABCDEF';

/** Một câu luyện tập trắc nghiệm: bấm đáp án là chấm ngay, có nút làm lại. */
function Practice({ q, n }: { q: QuizItem; n: number }) {
  const [pick, setPick] = useState<number | null>(null);
  const done = pick !== null;
  return (
    <div className="cm-quiz">
      <p><b>Câu {n}.</b> <MathText text={q.question} /></p>
      <div className="cm-opts" role="group" aria-label={`Đáp án câu ${n}`}>
        {q.options.map((o, j) => {
          const cls = !done ? '' : j === q.answer ? 'right' : j === pick ? 'wrong' : 'dim';
          return <button key={j} className={`cm-opt ${cls}`} disabled={done} onClick={() => setPick(j)}><span className="mono">{LETTERS[j]}</span><MathText text={o} /></button>;
        })}
      </div>
      {done && (
        <div className={`cm-result ${pick === q.answer ? 'ok' : 'bad'}`} role="status">
          {pick === q.answer ? <><CheckCircle2 size={16} />Chính xác!</> : <><XCircle size={16} />Chưa đúng. Đáp án đúng là {LETTERS[q.answer]}.</>}
          <button className="btn sm ghost" onClick={() => setPick(null)}><RotateCcw size={13} />Làm lại</button>
        </div>
      )}
    </div>
  );
}

/** Khung chi tiết của một khái niệm. */
function Detail({ node, map, segments, quiz, seek, onSelect, onClose }: {
  node: ConceptNode; map: ConceptMap; segments: Segment[]; quiz: QuizItem[]; seek?: (x: number) => void; onSelect: (id: string) => void; onClose: () => void;
}) {
  const [tab, setTab] = useState<DTab>('giai-thich');
  useEffect(() => setTab('giai-thich'), [node.id]);
  const seg = node.segIdx !== null && node.segIdx < segments.length ? segments[node.segIdx] : null;
  const qs = node.quizIdx.filter((i) => i < quiz.length && quiz[i].question.trim());
  const label = (id: string) => map.nodes.find((n) => n.id === id)?.label ?? id;
  const links = map.edges.filter((e) => e.from === node.id || e.to === node.id);
  // Tua trình phát tới đầu slide liên quan rồi cuộn lên cho học viên thấy video.
  const watch = () => { if (!seg || !seek) return; seek(seg.start); document.querySelector('.player')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  return (
    <section className="cm-detail" aria-label={`Chi tiết khái niệm ${node.label}`}>
      <div className="cm-detail-head">
        <h3>{node.label}</h3>
        <button className="icon-btn" onClick={onClose} title="Đóng" aria-label="Đóng khung chi tiết"><X size={16} /></button>
      </div>
      <div className="tabs cm-dtabs" role="tablist">
        {DTABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            {t.label}{t.id === 'luyen-tap' && qs.length > 0 ? ` (${qs.length})` : t.id === 'vi-du' && node.examples.length > 0 ? ` (${node.examples.length})` : ''}
          </button>
        ))}
      </div>
      <div className="cm-detail-body" role="tabpanel">
        {tab === 'giai-thich' && (
          <>
            {node.explain ? <p className="cm-explain">{node.explain}</p> : <p className="muted">Chưa có phần giải thích.</p>}
            {links.length > 0 && (
              <div className="cm-links">
                <span className="small muted">Liên hệ:</span>
                {links.map((e, i) => {
                  const other = e.from === node.id ? e.to : e.from;
                  return <button key={i} className="chip" onClick={() => onSelect(other)}>{e.from === node.id ? `${e.label || 'liên quan'} → ${label(other)}` : `${label(other)} → ${e.label || 'liên quan'}`}</button>;
                })}
              </div>
            )}
          </>
        )}
        {tab === 'vi-du' && (node.examples.length ? <ul className="cm-examples">{node.examples.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="muted">Chưa có ví dụ.</p>)}
        {tab === 'video' && (seg ? (
          <div className="cm-video">
            <div><div className="small muted">Slide {node.segIdx! + 1} · <span className="mono">{fmtTime(seg.start)}–{fmtTime(seg.end)}</span></div><b>{seg.slideTitle}</b></div>
            {seek ? <button className="btn soft" onClick={watch}><PlayCircle size={16} />Xem đoạn này</button> : <span className="small muted">Học viên bấm “Xem đoạn này” để tua tới đây.</span>}
          </div>
        ) : <p className="muted">Khái niệm này chưa gắn với slide nào.</p>)}
        {tab === 'luyen-tap' && (qs.length ? qs.map((i, k) => <Practice key={`${node.id}-${i}`} q={quiz[i]} n={k + 1} />) : <p className="muted">Chưa có câu luyện tập cho khái niệm này.</p>)}
      </div>
    </section>
  );
}

/** Sơ đồ + khung chi tiết. segments/quiz phải là của CÙNG bản với sơ đồ (học viên: bản đã đăng). */
export function ConceptMapView({ map, segments, quiz, seek }: { map: ConceptMap; segments: Segment[]; quiz: QuizItem[]; seek?: (x: number) => void }) {
  const [sel, setSel] = useState<string | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const node = map.nodes.find((n) => n.id === sel) ?? null;
  const select = (id: string) => { setSel(id); requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })); };
  const close = () => { const id = sel; setSel(null); if (id) (document.querySelector(`[data-concept="${CSS.escape(id)}"]`) as SVGGElement | null)?.focus(); };
  return (
    <div className="cm-view">
      <ConceptGraph map={map} selected={sel} onSelect={select} />
      {!node && <p className="small muted cm-hint">Bấm vào một khái niệm để xem giải thích, ví dụ, đoạn video và câu luyện tập.</p>}
      <div ref={detailRef}>{node && <Detail node={node} map={map} segments={segments} quiz={quiz} seek={seek} onSelect={select} onClose={close} />}</div>
    </div>
  );
}
