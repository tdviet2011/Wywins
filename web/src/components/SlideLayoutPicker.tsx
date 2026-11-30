import { useState } from 'react';
import { LayoutTemplate, X } from 'lucide-react';
import { LAYOUTS, SlideBody, layoutOf } from './SlideBody';
import { api } from '@/services/api';
import type { Segment, SlideLayout } from '@/types/domain';

function suggestions(slide: Segment) {
  const title = slide.slideTitle.toLowerCase();
  const lead = /quy trình|các bước/.test(title) ? 'quy-trinh' : /so sánh|đối chiếu/.test(title) ? 'so-sanh' : /ví dụ|tình huống/.test(title) ? 'vi-du' : /tổng kết|tóm tắt/.test(title) ? 'tong-ket' : 'ly-thuyet';
  const order = [...new Set([lead, ...(slide.image ? ['anh-phai', 'anh-trai', 'anh-tren'] : ['so-sanh', 'quy-trinh', 'tong-ket']), 'chu', 'ly-thuyet', 'vi-du'])].slice(0, 5);
  return [...LAYOUTS].sort((a, b) => (order.includes(a.id) ? order.indexOf(a.id) : 99) - (order.includes(b.id) ? order.indexOf(b.id) : 99));
}

export function SlideLayoutPicker({ slides, onApply, onClose }: { slides: Segment[]; onApply: (indices: number[], layout: SlideLayout) => void | Promise<void>; onClose: () => void }) {
  const [active, setActive] = useState(0);
  const [layout, setLayout] = useState<SlideLayout>(layoutOf(slides[0]));
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [ranking, setRanking] = useState<{ index: number; layouts: SlideLayout[] }>();
  const [rankingBusy, setRankingBusy] = useState(false);
  const slide = slides[active];
  const recommended = ranking?.index === active ? ranking.layouts : suggestions(slide).slice(0, 5).map((item) => item.id);
  const list = [...LAYOUTS].sort((a, b) => (recommended.includes(a.id) ? recommended.indexOf(a.id) : 99) - (recommended.includes(b.id) ? recommended.indexOf(b.id) : 99));
  const needsImage = layout.startsWith('anh-');
  async function askGemini() {
    setRankingBusy(true); setMessage('');
    try { setRanking({ index: active, layouts: (await api.layoutSuggestions({ title: slide.slideTitle, bullets: slide.bullets, hasImage: !!slide.image })).layouts }); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : 'Chưa nhận được gợi ý Gemini'); }
    finally { setRankingBusy(false); }
  }
  async function apply(indices: number[]) {
    const targets = indices.filter((i) => !needsImage || slides[i].image);
    setBusy(true); setMessage('');
    try { await onApply(targets, layout); setMessage(`Đã áp dụng cho ${targets.length} slide${indices.length > targets.length ? `. ${indices.length - targets.length} slide chưa có ảnh` : ''}.`); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : 'Không lưu được bố cục'); }
    finally { setBusy(false); }
  }
  return <div className="modal-back" onClick={() => { if (!busy) onClose(); }}>
    <section className="modal layout-modal" role="dialog" aria-modal="true" aria-labelledby="layout-title" onClick={(e) => e.stopPropagation()}>
      <div className="modal-head"><h2 id="layout-title"><LayoutTemplate size={18} /> Chọn bố cục slide</h2><button className="icon-btn" aria-label="Đóng" disabled={busy} onClick={onClose}><X size={18} /></button></div>
      <div className="modal-body layout-workspace">
        <div className="layout-thumbs">{slides.map((s, i) => <div className={`layout-thumb ${active === i ? 'on' : ''}`} key={s.id ?? i}>
          <button disabled={busy} onClick={() => { setActive(i); setLayout(layoutOf(s)); setMessage(''); }}><SlideBody seg={s} compact /><span>{i + 1}. {s.slideTitle || 'Chưa có tiêu đề'}</span></button>
          <input type="checkbox" checked={selected.includes(i)} aria-label={`Chọn slide ${i + 1}`} disabled={busy} onChange={(e) => setSelected(e.target.checked ? [...selected, i] : selected.filter((n) => n !== i))} />
        </div>)}</div>
        <div className="layout-main"><div className="layout-canvas"><SlideBody seg={{ ...slide, layout }} /></div>
          {(slide.bullets.length > 6 || slide.bullets.some((b) => b.length > 110)) && <p className="note warn mt-12">Chữ có thể tràn khi trình chiếu. Hãy xem thử, rút gọn hoặc tách slide.</p>}
          {needsImage && !slide.image && <p className="note mt-12">Bố cục này cần ảnh minh họa.</p>}
        </div>
        <div className="layout-options"><h3>Mẫu bố cục</h3><button className="btn sm" disabled={rankingBusy || busy} onClick={() => void askGemini()}>{rankingBusy ? 'Đang gợi ý…' : 'Hỏi Gemini'}</button>{list.map((item) => <button key={item.id} disabled={busy || (item.id.startsWith('anh-') && !slide.image)} className={`layout-choice ${layout === item.id ? 'on' : ''}`} aria-pressed={layout === item.id} onClick={() => setLayout(item.id)}><SlideBody seg={{ ...slide, layout: item.id }} compact /><span>{item.label}{recommended.includes(item.id) ? ' · Gợi ý' : ''}</span></button>)}</div>
      </div>
      <div className="modal-foot"><div className="actions"><button className="btn primary" disabled={busy || (needsImage && !slide.image)} onClick={() => void apply([active])}>Áp dụng cho slide này</button><button className="btn" disabled={!selected.length || busy} onClick={() => void apply(selected)}>Áp dụng cho {selected.length} slide đã chọn</button><button className="btn" disabled={busy} onClick={() => void apply(slides.map((_, i) => i))}>Áp dụng cho toàn buổi</button><button className="btn ghost" disabled={busy} onClick={onClose}>Xong</button></div>{message && <p role="status">{message}</p>}</div>
    </section>
  </div>;
}
