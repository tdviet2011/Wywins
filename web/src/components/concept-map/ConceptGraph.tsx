/**
 * VẼ SƠ ĐỒ KIẾN THỨC bằng SVG tự viết (không dùng thư viện).
 * Bố cục tự động theo lớp: khái niệm đi trước theo cạnh nằm cột bên trái, khái niệm đi sau nằm cột bên phải.
 * Mỗi khái niệm là một nút bấm được bằng chuột và bàn phím (Tab rồi Enter/Space).
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { ConceptMap } from '@/services/api-concepts';

const W = 148, H = 50, COL_GAP = 96, ROW_GAP = 24, PAD = 14;

/** Chia nhãn thành tối đa 2 dòng (~18 ký tự mỗi dòng), quá dài thì thêm dấu "…". */
function wrap(label: string, max = 18): string[] {
  const words = label.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= max) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > 2) lines.splice(1, lines.length - 1, lines.slice(1).join(' '));
  return lines.map((l) => (l.length > max + 2 ? l.slice(0, max) + '…' : l));
}

export interface Placed { id: string; x: number; y: number; layer: number; lines: string[] }

/** BỐ CỤC THEO LỚP: lớp của nút = đường đi dài nhất từ nút nguồn (bỏ qua cạnh tạo vòng); trong mỗi lớp xếp theo trung bình vị trí nút cha để bớt cạnh chéo. */
export function layoutMap(map: ConceptMap) {
  const ids = map.nodes.map((n) => n.id);
  const has = new Set(ids);
  const edges = map.edges.filter((e) => has.has(e.from) && has.has(e.to) && e.from !== e.to);
  const preds = new Map<string, string[]>(ids.map((i) => [i, []]));
  const succs = new Map<string, string[]>(ids.map((i) => [i, []]));
  for (const e of edges) { preds.get(e.to)!.push(e.from); succs.get(e.from)!.push(e.to); }

  // Sắp xếp topo (Kahn); còn vòng thì phá vòng ở nút có ít cạnh vào chưa xử lý nhất.
  const indeg = new Map(ids.map((i) => [i, preds.get(i)!.length]));
  const done = new Set<string>();
  const order: string[] = [];
  while (order.length < ids.length) {
    let next = ids.find((i) => !done.has(i) && indeg.get(i) === 0);
    if (!next) next = ids.filter((i) => !done.has(i)).sort((a, b) => indeg.get(a)! - indeg.get(b)!)[0];
    done.add(next); order.push(next);
    for (const s of succs.get(next)!) indeg.set(s, indeg.get(s)! - 1);
  }
  const pos = new Map(order.map((i, k) => [i, k]));
  const layer = new Map<string, number>();
  for (const i of order) layer.set(i, Math.max(0, ...preds.get(i)!.filter((p) => pos.get(p)! < pos.get(i)!).map((p) => layer.get(p)! + 1)));

  const cols: string[][] = [];
  for (const i of ids) (cols[layer.get(i)!] ??= []).push(i);
  for (let c = 1; c < cols.length; c++) {
    const prev = cols[c - 1] ?? [];
    const bary = (i: string) => { const ps = preds.get(i)!.map((p) => prev.indexOf(p)).filter((k) => k >= 0); return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 1e3; };
    cols[c] = (cols[c] ?? []).slice().sort((a, b) => bary(a) - bary(b));
  }
  const rows = Math.max(1, ...cols.map((c) => c?.length ?? 0));
  const height = PAD * 2 + rows * H + (rows - 1) * ROW_GAP + 34;
  const placed = new Map<string, Placed>();
  cols.forEach((col, c) => {
    const colH = col.length * H + (col.length - 1) * ROW_GAP;
    const top = PAD + ((rows * H + (rows - 1) * ROW_GAP) - colH) / 2;
    col.forEach((id, r) => placed.set(id, { id, layer: c, x: PAD + c * (W + COL_GAP), y: top + r * (H + ROW_GAP), lines: wrap(map.nodes.find((n) => n.id === id)!.label) }));
  });
  const width = PAD * 2 + Math.max(1, cols.length) * W + Math.max(0, cols.length - 1) * COL_GAP;
  return { placed, edges, width, height };
}

/** Đường cong của một cạnh: cạnh đi sang phải nối mép phải -> mép trái; cạnh cùng cột hoặc ngược chiều vòng xuống dưới. Trả về path và điểm giữa để đặt nhãn. */
function edgePath(a: Placed, b: Placed) {
  if (b.layer > a.layer) {
    const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x - 6, y2 = b.y + H / 2, dx = (x2 - x1) / 2;
    return { d: `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 };
  }
  const x1 = a.x + W / 2, y1 = a.y + H, x2 = b.x + W / 2, y2 = b.y + H + 6, lo = Math.max(y1, y2) + 34;
  return { d: `M${x1},${y1} C${x1},${lo} ${x2},${lo} ${x2},${y2}`, mx: (x1 + x2) / 2, my: lo - 8 };
}

export function ConceptGraph({ map, selected, onSelect, label = 'Sơ đồ kiến thức' }: { map: ConceptMap; selected: string | null; onSelect: (id: string) => void; label?: string }) {
  const { placed, edges, width, height } = useMemo(() => layoutMap(map), [map]);
  const near = new Set(selected ? edges.flatMap((e) => (e.from === selected ? [e.to] : e.to === selected ? [e.from] : [])) : []);
  const key = (id: string) => (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(id); } };
  const name = (id: string) => map.nodes.find((n) => n.id === id)?.label ?? '';
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [wide, setWide] = useState(false);
  // Sơ đồ rộng hơn khung (màn hình hẹp): hiện dòng nhắc kéo ngang.
  useEffect(() => {
    const el = box.current; if (!el) return;
    const check = () => setWide(el.scrollWidth > el.clientWidth + 4);
    check(); const ro = new ResizeObserver(check); ro.observe(el); return () => ro.disconnect();
  }, [width, scale]);
  return (
    <>
    <div className="cm-zoom flex gap-8 center wrap" role="group" aria-label="Thu phóng sơ đồ">
      <button className="btn sm" disabled={scale <= .6} aria-label="Thu nhỏ sơ đồ" onClick={() => setScale(Math.max(.6, scale - .2))}>−</button>
      <button className="btn sm" title="Về kích thước ban đầu" onClick={() => { setScale(1); box.current?.scrollTo(0, 0); }}>{Math.round(scale * 100)}%</button>
      <button className="btn sm" disabled={scale >= 2} aria-label="Phóng to sơ đồ" onClick={() => setScale(Math.min(2, scale + .2))}>+</button>
    </div>
    <div className="cm-scroll" ref={box} tabIndex={0} aria-label="Vùng cuộn sơ đồ">
      <svg className="cm-svg" width={Math.round(width * scale)} height={Math.round(height * scale)} viewBox={`0 0 ${width} ${height}`} role="group" aria-label={label}>
        <defs>
          <marker id="cm-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" className="cm-arrowhead" /></marker>
        </defs>
        {edges.map((e, i) => {
          const a = placed.get(e.from)!, b = placed.get(e.to)!;
          const p = edgePath(a, b);
          const hot = selected !== null && (e.from === selected || e.to === selected);
          return (
            <g key={i} className={`cm-edge ${hot ? 'hot' : ''}`}>
              <title>{`${name(e.from)} → ${name(e.to)}${e.label ? `: ${e.label}` : ''}`}</title>
              <path d={p.d} markerEnd="url(#cm-arrow)" />
              {e.label && <text x={p.mx} y={p.my - 5} textAnchor="middle">{e.label.length > 15 ? e.label.slice(0, 14) + '…' : e.label}</text>}
            </g>
          );
        })}
        {map.nodes.map((n) => {
          const p = placed.get(n.id)!;
          const on = n.id === selected;
          return (
            <g key={n.id} className={`cm-node ${on ? 'on' : ''} ${near.has(n.id) ? 'near' : ''}`} transform={`translate(${p.x},${p.y})`}
              role="button" tabIndex={0} aria-pressed={on} aria-label={`Khái niệm: ${n.label}`} data-concept={n.id}
              onClick={() => onSelect(n.id)} onKeyDown={key(n.id)}>
              <rect width={W} height={H} rx={12} />
              <text x={W / 2} y={H / 2 + (p.lines.length > 1 ? -3 : 5)} textAnchor="middle">
                {p.lines.map((l, k) => <tspan key={k} x={W / 2} dy={k === 0 ? 0 : 16}>{l}</tspan>)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
    {wide && <div className="small muted cm-wide">Cuộn trong khung để xem phần còn lại.</div>}
    </>
  );
}
