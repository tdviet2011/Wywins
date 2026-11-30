/**
 * SOẠN SƠ ĐỒ KIẾN THỨC (giảng viên, tab "Sơ đồ kiến thức" trong trang Soạn bài).
 * "AI soạn sơ đồ nháp" -> sửa tên, giải thích, ví dụ; thêm/xóa khái niệm và liên kết; chọn slide và câu luyện tập; xem trước; Lưu.
 * Sơ đồ chỉ tới học viên khi buổi được duyệt và đăng (lại) ở bước Xuất bản.
 */
import { useEffect, useState } from 'react';
import { Sparkles, Save, Plus, Trash2, Eye, Pencil, Loader2, ArrowRight } from 'lucide-react';
import { Empty } from '@/components/ui';
import { useApp } from '@/services/store/AppStore';
import { conceptsApi, type ConceptMap, type ConceptNode } from '@/services/api-concepts';
import type { Lesson } from '@/types/domain';
import { ConceptGraph } from './ConceptGraph';
import { MathText } from '../MathText';
import { ConceptMapView } from './ConceptMapView';
import './concept-map.css';

const EMPTY: ConceptMap = { nodes: [], edges: [] };
const newId = () => 'k' + Math.random().toString(36).slice(2, 8);

export function ConceptMapEditor({ lesson, lessonDirty }: { lesson: Lesson; lessonDirty: boolean }) {
  const { refresh } = useApp();
  const [map, setMap] = useState<ConceptMap>(EMPTY);
  const [live, setLive] = useState<ConceptMap | null>(null);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'' | 'ai' | 'save'>('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    let off = false;
    setLoading(true);
    conceptsApi.get(lesson.id).then((r) => { if (off) return; setMap(r.map ?? EMPTY); setLive(r.liveMap ?? null); setSel(r.map?.nodes[0]?.id ?? null); setDirty(false); })
      .catch((e) => !off && setErr(e instanceof Error ? e.message : 'Không tải được sơ đồ'))
      .finally(() => !off && setLoading(false));
    return () => { off = true; };
  }, [lesson.id]);
  // Báo trình duyệt khi rời trang mà sơ đồ chưa lưu.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const upd = (m: ConceptMap) => { setMap(m); setDirty(true); setMsg(''); };
  const node = map.nodes.find((n) => n.id === sel) ?? null;
  const setNode = (p: Partial<ConceptNode>) => upd({ ...map, nodes: map.nodes.map((n) => (n.id === sel ? { ...n, ...p } : n)) });
  const label = (id: string) => map.nodes.find((n) => n.id === id)?.label ?? '?';

  // Gọi "AI" (luật đơn giản phía server) soạn sơ đồ nháp từ slide và quiz ĐÃ LƯU; chưa lưu vào buổi.
  const aiDraft = async () => {
    if (map.nodes.length && !window.confirm('Thay sơ đồ hiện tại bằng bản nháp mới do AI tạo?')) return;
    setBusy('ai'); setErr('');
    try { const r = await conceptsApi.draft(lesson.id); upd(r.map); setSel(r.map.nodes[0]?.id ?? null); setPreview(false); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Không soạn được sơ đồ'); }
    setBusy('');
  };
  const save = async () => {
    setBusy('save'); setErr('');
    try {
      const r = await conceptsApi.save(lesson.id, map.nodes.length ? map : null);
      setMap(r.map ?? EMPTY); setLive(r.liveMap ?? null); setDirty(false);
      setMsg(lesson.isLive ? 'Đã lưu. Duyệt lại buổi (bước Duyệt) rồi bấm Đăng ở bước Xuất bản để học viên thấy sơ đồ mới.' : 'Đã lưu sơ đồ.');
      await refresh();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Không lưu được sơ đồ'); }
    setBusy('');
  };
  const addNode = () => {
    const n: ConceptNode = { id: newId(), label: 'Khái niệm mới', explain: '', examples: [], segIdx: null, quizIdx: [] };
    upd({ ...map, nodes: [...map.nodes, n] }); setSel(n.id); setPreview(false);
  };
  const delNode = () => {
    if (!node || !window.confirm(`Xóa khái niệm “${node.label}” và các liên kết của nó?`)) return;
    const nodes = map.nodes.filter((n) => n.id !== node.id);
    upd({ ...map, nodes, edges: map.edges.filter((e) => e.from !== node.id && e.to !== node.id) }); setSel(nodes[0]?.id ?? null);
  };
  const addEdge = () => {
    if (map.nodes.length < 2) return;
    const a = sel ?? map.nodes[0].id;
    const b = map.nodes.find((n) => n.id !== a && !map.edges.some((e) => e.from === a && e.to === n.id))?.id;
    if (b) upd({ ...map, edges: [...map.edges, { from: a, to: b, label: 'liên quan' }] });
  };
  const setEdge = (i: number, p: Partial<ConceptMap['edges'][number]>) => upd({ ...map, edges: map.edges.map((e, j) => (j === i ? { ...e, ...p } : e)) });

  if (loading) return <div className="cme"><span className="small muted"><Loader2 size={14} className="spin" /> Đang tải sơ đồ…</span></div>;
  return (
    <div className="cme">
      <div className="cme-bar">
        <button className="btn sm" disabled={!!busy || lesson.segments.length === 0} onClick={aiDraft}>{busy === 'ai' ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}AI soạn sơ đồ nháp</button>
        <button className="btn sm" onClick={addNode}><Plus size={14} />Thêm khái niệm</button>
        {map.nodes.length > 0 && <button className="btn sm" onClick={() => setPreview((p) => !p)}>{preview ? <><Pencil size={14} />Quay lại sửa</> : <><Eye size={14} />Xem trước</>}</button>}
        {map.aiGenerated && <span className="badge ai">Bản nháp do AI tạo</span>}
        <span className="spacer" />
        <button className="btn sm primary" disabled={!dirty || !!busy} onClick={save}>{busy === 'save' ? <Loader2 size={14} className="spin" /> : <Save size={14} />}{dirty ? 'Lưu sơ đồ' : 'Đã lưu'}</button>
      </div>
      {lessonDirty && <div className="note warn">Bài giảng có thay đổi chưa lưu. AI soạn sơ đồ và danh sách slide/quiz bên dưới dùng bản ĐÃ LƯU, hãy bấm Lưu bài giảng trước.</div>}
      {map.aiGenerated && <div className="note">Sơ đồ này do AI tạo bằng luật đơn giản từ tiêu đề và ý trên slide. Hãy kiểm tra, sửa lại rồi mới lưu và đăng cho học viên.</div>}
      {lesson.isLive && <div className="small muted">{live ? `Học viên đang xem sơ đồ đã đăng (${live.nodes.length} khái niệm).` : 'Học viên chưa thấy sơ đồ nào ở buổi này.'} Bản bạn lưu sẽ hiện cho học viên sau khi duyệt và đăng lại buổi.</div>}
      {err && <div className="note err">{err}</div>}
      {msg && <div className="note" role="status">{msg}</div>}

      {map.nodes.length === 0 ? (
        <Empty title="Buổi này chưa có sơ đồ kiến thức" actions={<><button className="btn primary" disabled={!!busy || lesson.segments.length === 0} onClick={aiDraft}><Sparkles size={15} />AI soạn sơ đồ nháp</button><button className="btn" onClick={addNode}><Plus size={15} />Tự thêm khái niệm</button></>}>
          {lesson.segments.length === 0 ? 'Hãy soạn và lưu slide trước, AI sẽ lấy khái niệm từ tiêu đề và ý trên slide.' : 'AI đọc tiêu đề và ý trên slide để gợi ý các khái niệm và mối liên hệ. Bạn sửa lại rồi lưu.'}
        </Empty>
      ) : preview ? (
        <div><div className="small muted mb-16">Xem trước như học viên (bấm khái niệm để mở chi tiết; nút tua video chỉ có trong trình phát).</div><ConceptMapView map={map} segments={lesson.segments} quiz={lesson.quiz} /></div>
      ) : (
        <>
          <ConceptGraph map={map} selected={sel} onSelect={setSel} label="Sơ đồ đang soạn" />
          <div className="cme-grid">
            <div className="cme-list" role="list" aria-label="Các khái niệm">
              {map.nodes.map((n) => <button key={n.id} role="listitem" className={`item ${n.id === sel ? 'on' : ''}`} onClick={() => setSel(n.id)}>{n.label || '(chưa đặt tên)'}</button>)}
            </div>
            {node ? (
              <div className="cme-form">
                <div className="field"><label htmlFor="cme-label">Tên khái niệm</label><input id="cme-label" className="input" value={node.label} maxLength={60} onChange={(e) => setNode({ label: e.target.value })} /></div>
                <div className="field"><label htmlFor="cme-explain">Giải thích</label><textarea id="cme-explain" className="textarea" value={node.explain} onChange={(e) => setNode({ explain: e.target.value })} /></div>
                <div className="field"><label htmlFor="cme-ex">Ví dụ <span className="muted small">(mỗi dòng một ví dụ, có thể ghi công thức như Qs = Qd)</span></label><textarea id="cme-ex" className="textarea" value={node.examples.join('\n')} onChange={(e) => setNode({ examples: e.target.value.split('\n') })} onBlur={() => setNode({ examples: node.examples.map((x) => x.trim()).filter(Boolean) })} /></div>
                <div className="field"><label htmlFor="cme-seg">Slide liên quan (để học viên tua video)</label>
                  <select id="cme-seg" className="select" value={node.segIdx ?? ''} onChange={(e) => setNode({ segIdx: e.target.value === '' ? null : Number(e.target.value) })}>
                    <option value="">Không gắn slide</option>
                    {lesson.segments.map((s, i) => <option key={i} value={i}>Slide {i + 1}: {s.slideTitle || '(chưa đặt tên)'}</option>)}
                  </select>
                </div>
                <div className="field"><label>Câu luyện tập (lấy từ quiz của buổi)</label>
                  {lesson.quiz.length === 0 ? <span className="small muted">Buổi này chưa có câu quiz.</span> : (
                    <div className="cme-quiz">{lesson.quiz.map((q, i) => (
                      <label key={q.id}><input type="checkbox" checked={node.quizIdx.includes(i)} onChange={() => setNode({ quizIdx: node.quizIdx.includes(i) ? node.quizIdx.filter((x) => x !== i) : [...node.quizIdx, i].sort((a, b) => a - b) })} /><span>Câu {i + 1}. <MathText text={q.question || '(chưa có nội dung)'} /></span></label>
                    ))}</div>
                  )}
                </div>
                <button className="btn sm danger" onClick={delNode}><Trash2 size={14} />Xóa khái niệm</button>
              </div>
            ) : <div className="small muted">Chọn một khái niệm để sửa.</div>}
          </div>

          <div>
            <h4>Liên kết giữa các khái niệm ({map.edges.length})</h4>
            <div className="cme-edges">
              {map.edges.map((e, i) => (
                <div key={i} className="cme-edge">
                  <select className="select" aria-label="Từ khái niệm" value={e.from} onChange={(x) => setEdge(i, { from: x.target.value })}>{map.nodes.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}</select>
                  <ArrowRight size={15} className="muted" />
                  <select className="select" aria-label="Tới khái niệm" value={e.to} onChange={(x) => setEdge(i, { to: x.target.value })}>{map.nodes.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}</select>
                  <input className="input" aria-label="Nhãn liên kết" placeholder="Nhãn, ví dụ: giao nhau" value={e.label} maxLength={40} onChange={(x) => setEdge(i, { label: x.target.value })} />
                  <button className="icon-btn" title={`Xóa liên kết ${label(e.from)} → ${label(e.to)}`} onClick={() => upd({ ...map, edges: map.edges.filter((_, j) => j !== i) })}><Trash2 size={15} /></button>
                </div>
              ))}
              {map.edges.some((e) => e.from === e.to) && <div className="small muted">Liên kết từ một khái niệm tới chính nó sẽ bị bỏ khi lưu.</div>}
            </div>
            <button className="btn sm mt-12" disabled={map.nodes.length < 2} onClick={addEdge}><Plus size={14} />Thêm liên kết</button>
          </div>
        </>
      )}
    </div>
  );
}
