// Nội dung một slide theo bố cục (chữ / ảnh phải / ảnh trái / ảnh trên / ảnh lớn). Dùng ở trình phát, trình soạn bài và storyboard.
import type { CSSProperties } from 'react';
import type { Segment, SlideLayout } from '@/types/domain';

export const LAYOUTS: { id: SlideLayout; label: string }[] = [
  { id: 'chu', label: 'Chỉ chữ' },
  { id: 'anh-phai', label: 'Ảnh bên phải' },
  { id: 'anh-trai', label: 'Ảnh bên trái' },
  { id: 'anh-tren', label: 'Ảnh phía trên' },
  { id: 'anh-lon', label: 'Ảnh lớn' },
  { id: 'ly-thuyet', label: 'Lý thuyết' },
  { id: 'so-sanh', label: 'So sánh' },
  { id: 'quy-trinh', label: 'Quy trình' },
  { id: 'vi-du', label: 'Ví dụ' },
  { id: 'tong-ket', label: 'Tổng kết' },
];

export const layoutOf = (s: Pick<Segment, 'layout' | 'image'>): SlideLayout => {
  if (!s.image && s.layout?.startsWith('anh-')) return 'chu';
  return s.layout ?? (s.image ? 'anh-phai' : 'chu');
};

export function SlideBody({ seg, compact = false }: { seg: Pick<Segment, 'slideTitle' | 'bullets' | 'layout' | 'image' | 'imageShare'>; compact?: boolean }) {
  const lay = layoutOf(seg);
  const shown = seg.bullets.filter(Boolean);
  const bullets = compact ? shown.slice(0, 4) : shown;
  return (
    <div className={`slide-body lay-${lay}${compact ? ' compact' : ''}`} style={seg.imageShare ? { '--slide-image-share': `${seg.imageShare}%` } as CSSProperties : undefined}>
      {seg.image && lay !== 'chu' && <div className="slide-media"><img src={seg.image} alt={seg.slideTitle} /></div>}
      <div className="slide-text">
        <h2>{seg.slideTitle || (compact ? 'Tiêu đề slide' : '')}</h2>
        {bullets.length > 0 && (lay === 'quy-trinh' ? <ol>{bullets.map((b, i) => <li key={i}>{b}</li>)}</ol> : <ul>{bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>)}
      </div>
    </div>
  );
}
