// Khung trình chiếu slide đồng bộ: người trình chiếu chuyển trang thì mọi người trong bàn cùng thấy.
import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Square } from 'lucide-react';
import type { PresentState } from '@/lib/useTableCall';
import { withToken } from '@/services/api';

/** Khung trình chiếu slide của bàn: người trình chiếu lật trang, những người khác thấy theo ngay. */
export function SlideStage({ present, me, onGoto, onStop }: { present: PresentState; me: string; onGoto: (i: number) => void; onStop: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const mine = present.presenterId === me;
  const n = present.deck.slides.length;
  const slide = present.deck.slides[present.index];

  useEffect(() => {
    if (!mine) return;
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); onGoto(Math.min(n - 1, present.index + 1)); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); onGoto(Math.max(0, present.index - 1)); }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [mine, n, present.index, onGoto]);

  return (
    <div className="sshow" ref={box}>
      <div className="sshow-bar">
        <span>📽 {mine ? 'Bạn đang trình chiếu' : `${present.presenterName} đang trình chiếu`} · {present.deck.title}</span>
        <span className="sshow-ctl">
          {mine && <button className="icon-btn" onClick={() => onGoto(Math.max(0, present.index - 1))} disabled={present.index === 0} title="Trang trước"><ChevronLeft size={16} /></button>}
          <b>{present.index + 1}/{n}</b>
          {mine && <button className="icon-btn" onClick={() => onGoto(Math.min(n - 1, present.index + 1))} disabled={present.index >= n - 1} title="Trang sau"><ChevronRight size={16} /></button>}
          <button className="icon-btn" onClick={() => { const el = box.current; if (!el) return; if (document.fullscreenElement) void document.exitFullscreen(); else void el.requestFullscreen?.(); }} title="Toàn màn hình"><Maximize2 size={15} /></button>
          {mine && <button className="icon-btn" onClick={onStop} title="Dừng trình chiếu"><Square size={14} /></button>}
        </span>
      </div>
      <div className="sshow-slide">
        {slide?.image ? <img className="sshow-img" src={withToken(slide.image)} alt={slide.title} /> : null}
        {(!slide?.image || slide.bullets.length > 0) && <h3>{slide?.title}</h3>}
        {slide && slide.bullets.length > 0 && <ul>{slide.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>}
      </div>
    </div>
  );
}
