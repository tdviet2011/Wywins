import type { ReactNode } from 'react';

/** Hình minh họa nội tuyến cho khối chào: mạng nút, chip và sóng âm. Không dùng ảnh ngoài. */
export function HeroArt() {
  const nodes: [number, number, number][] = [[40, 46, 4], [96, 22, 3], [150, 60, 5], [214, 28, 3], [292, 50, 4], [330, 108, 3], [60, 128, 3], [118, 176, 4], [246, 188, 3], [320, 170, 4]];
  const links: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [0, 6], [6, 7], [2, 7], [5, 9], [8, 9], [3, 2]];
  return (
    <svg className="tp-art" viewBox="0 0 360 230" role="img" aria-label="Minh họa mạng tri thức">
      <defs>
        <linearGradient id="tpg-line" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#22d3ee" stopOpacity=".7" /><stop offset="1" stopColor="#7c6cf6" stopOpacity=".5" /></linearGradient>
        <radialGradient id="tpg-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#22d3ee" stopOpacity=".45" /><stop offset="1" stopColor="#22d3ee" stopOpacity="0" /></radialGradient>
        <linearGradient id="tpg-chip" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#12304f" /><stop offset="1" stopColor="#0b1d36" /></linearGradient>
      </defs>
      <circle cx="190" cy="112" r="96" fill="url(#tpg-glow)" />
      {links.map(([a, b], i) => <line key={i} x1={nodes[a][0]} y1={nodes[a][1]} x2={nodes[b][0]} y2={nodes[b][1]} stroke="url(#tpg-line)" strokeWidth="1" />)}
      {/* chip trung tâm */}
      <g>
        {[0, 1, 2, 3, 4].map((i) => <g key={i} stroke="#22d3ee" strokeOpacity=".7" strokeWidth="2" strokeLinecap="round">
          <line x1={162 + i * 18} y1="74" x2={162 + i * 18} y2="64" /><line x1={162 + i * 18} y1="150" x2={162 + i * 18} y2="160" />
        </g>)}
        {[0, 1, 2, 3].map((i) => <g key={i} stroke="#22d3ee" strokeOpacity=".7" strokeWidth="2" strokeLinecap="round">
          <line x1="150" y1={86 + i * 18} x2="140" y2={86 + i * 18} /><line x1="238" y1={86 + i * 18} x2="248" y2={86 + i * 18} />
        </g>)}
        <rect x="150" y="74" width="88" height="76" rx="10" fill="url(#tpg-chip)" stroke="#22d3ee" strokeOpacity=".8" />
        <rect x="164" y="88" width="60" height="48" rx="6" fill="none" stroke="#22d3ee" strokeOpacity=".35" />
        <text x="194" y="118" textAnchor="middle" fontSize="17" fontWeight="700" fill="#67e8f9" fontFamily="ui-monospace, Consolas, monospace">AI</text>
      </g>
      {nodes.map(([x, y, r], i) => <g key={i}><circle cx={x} cy={y} r={r + 5} fill="#22d3ee" opacity=".12" /><circle cx={x} cy={y} r={r} fill="#22d3ee" /></g>)}
      {/* sóng âm */}
      <polyline fill="none" stroke="#22d3ee" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" opacity=".85"
        points={Array.from({ length: 31 }, (_, i) => `${20 + i * 11},${212 - Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.31)) * 22 * (i % 2 ? 1 : 0.55)}`).join(' ')} />
    </svg>
  );
}

/** Hình tòa nhà kính, cây xanh cho banner sáng (vẽ bằng SVG). */
export function BuildingArt() {
  return (
    <svg className="tp-bldg" viewBox="0 0 420 220" aria-hidden="true">
      <defs>
        <linearGradient id="bg-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#d9efff" /><stop offset="1" stopColor="#7fb8e6" /></linearGradient>
        <linearGradient id="bg-glass2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#bfe0f8" /><stop offset="1" stopColor="#5b9fd6" /></linearGradient>
        <linearGradient id="bg-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" stopOpacity="0" /><stop offset="1" stopColor="#ffffff" stopOpacity=".7" /></linearGradient>
      </defs>
      <g>
        <path d="M70 220V70l150-26v176z" fill="url(#bg-glass)" />
        <path d="M220 44l130 22v154H220z" fill="url(#bg-glass2)" />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <path key={i} d={`M70 ${84 + i * 20}l150-26M220 ${58 + i * 22}l130 22`} stroke="#fff" strokeOpacity=".55" strokeWidth="1.4" />)}
        {[0, 1, 2, 3, 4].map((i) => <path key={'v' + i} d={`M${100 + i * 30} ${74 - i * 5}v146M${240 + i * 26} ${48 + i * 4}v172`} stroke="#fff" strokeOpacity=".4" strokeWidth="1" />)}
        <rect x="248" y="96" width="92" height="26" rx="5" fill="#0d3a6b" />
        <text x="294" y="114" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff" fontFamily="system-ui, sans-serif">MOOCraft AI</text>
        <rect x="40" y="196" width="360" height="24" fill="url(#bg-sky)" />
      </g>
      <g>
        <circle cx="52" cy="176" r="22" fill="#4fbf86" /><circle cx="76" cy="188" r="16" fill="#38a874" /><rect x="50" y="190" width="4" height="30" fill="#7a5a3e" />
        <circle cx="380" cy="170" r="24" fill="#4fbf86" /><circle cx="360" cy="190" r="15" fill="#38a874" /><rect x="378" y="188" width="4" height="32" fill="#7a5a3e" />
      </g>
    </svg>
  );
}

export function Hero({ eyebrow, title, lead, actions, art = true, light = false }: { eyebrow?: ReactNode; title: ReactNode; lead?: ReactNode; actions?: ReactNode; art?: boolean; light?: boolean }) {
  return (
    <section className={`tp-hero ${light ? 'light' : ''}`}>
      <div className="tp-hero-copy">
        {eyebrow && <div className="tp-eyebrow"><i className="tp-pulse" />{eyebrow}</div>}
        <h1>{title}</h1>
        {lead && <p>{lead}</p>}
        {actions && <div className="tp-hero-actions">{actions}</div>}
      </div>
      {art && <div className="tp-hero-art" aria-hidden="true">{light ? <BuildingArt /> : <HeroArt />}</div>}
    </section>
  );
}

/** Cột nhỏ, mỗi cột là một số đếm thật (ví dụ mỗi khóa học một cột). */
export function MiniBars({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const v = values.slice(0, 10);
  if (v.length === 0) return null;
  return (
    <svg className="tp-bars" viewBox={`0 0 ${v.length * 8} 28`} preserveAspectRatio="none" aria-hidden="true">
      {v.map((x, i) => { const h = x ? Math.max(4, (x / max) * 26) : 2; return <rect key={i} x={i * 8 + 1} y={28 - h} width="5" height={h} rx="1.5" opacity={x ? 1 : 0.35} />; })}
    </svg>
  );
}

export function Kpi({ icon, label, value, unit, bars }: { icon: ReactNode; label: string; value: number | string; unit?: string; bars?: number[] }) {
  return (
    <div className="tp-kpi">
      <div className="tp-kpi-ico">{icon}</div>
      <div className="tp-kpi-body">
        <div className="tp-kpi-label">{label}</div>
        <div className="tp-kpi-value tp-mono">{value}{unit && <small>{unit}</small>}</div>
      </div>
      {bars && <MiniBars values={bars} />}
    </div>
  );
}

/** Vòng tiến độ SVG. value từ 0 đến 100. */
export function Ring({ value, size = 56, stroke = 6, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value));
  return (
    <div className="tp-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs><linearGradient id="tpg-ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#22d3ee" /><stop offset="1" stopColor="#0e7490" /></linearGradient></defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity=".12" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="url(#tpg-ring)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(c * v) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span className="tp-mono">{children ?? `${Math.round(v)}%`}</span>
    </div>
  );
}
