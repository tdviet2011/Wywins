// Cây lớn dần theo thời gian ngồi học chung (cây lớn sau 4 giờ), để khích lệ học nhóm.
import { useEffect, useState } from 'react';

const GROW_HOURS = 4; // số giờ để cây lớn hẳn và kết 1 quả
const DAY = GROW_HOURS * 3600;
const GOAL = 20; // đủ 20 quả thì tặng 1 ngôi sao

const fmt = (sec: number) => {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h > 0 ? `${h} giờ ${m} phút` : `${m} phút`;
};

/** Cây của bàn: mỗi 4 giờ cây lớn hẳn, kết 1 quả rồi trồng lại từ hạt. Đủ 20 quả thì được 1 ngôi sao. */
export function GrowTree({ ageSec, compact = false }: { ageSec: number; compact?: boolean }) {
  // ageSec lấy từ máy chủ lúc tải, tự chạy tiếp giữa hai lần làm mới
  const [base] = useState(() => ({ age: ageSec, at: Date.now() }));
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 30000); return () => clearInterval(t); }, []);
  const age = Math.max(ageSec, base.age + (Date.now() - base.at) / 1000);
  const CYCLE = GOAL * DAY;                      // 20 quả = 80 giờ thì cây đổ, mầm mới mọc và tặng 1 sao
  const stars = Math.floor(age / CYCLE);
  const cAge = age % CYCLE;                      // tuổi của cây hiện tại
  const p = Math.min(1, cAge / DAY);             // cây chỉ lớn trong 4 giờ đầu, lớn rồi thì giữ nguyên
  const fruits = Math.floor(cAge / DAY);         // mỗi 4 giờ thêm 1 quả trên cây
  const total = stars * GOAL + fruits;
  const stage = p >= 1 ? 'Cây trưởng thành' : p < 0.04 ? 'Hạt giống' : p < 0.25 ? 'Mầm cây' : p < 0.6 ? 'Cây non' : 'Cây lớn dần';

  const trunkH = 14 + 70 * p;          // thân cao dần
  const crown = 12 + 46 * p;           // tán to dần
  const groundY = 150;
  const topY = groundY - trunkH;
  const leaves = p < 0.04 ? 0 : p < 0.25 ? 2 : p < 0.6 ? 5 : 8;
  const spots = [[-1, -0.2], [1, -0.2], [0, -1], [-0.7, -0.7], [0.7, -0.7], [-0.5, 0.35], [0.5, 0.35], [0, 0.1]];

  return (
    <div className={`grow-tree ${compact ? 'compact' : ''}`} title={`Bàn đã mở ${fmt(age)} · ${fruits}/${GOAL} quả · ${stars} sao`}>
      <svg viewBox="0 0 200 170" aria-label={`${stage}, ${Math.round(p * 100)}%`}>
        <ellipse cx="100" cy="156" rx="62" ry="8" fill="#0f2a44" opacity=".12" />
        <path d="M30 154 Q100 142 170 154 L170 158 L30 158 Z" fill="#6fae7c" opacity=".8" />
        <g className="tree-sway" style={{ transformOrigin: '100px 152px' }}>
          <path d={`M96 ${groundY} Q97 ${groundY - trunkH * 0.5} ${100 - 2} ${topY} L${102 + 1} ${topY} Q103 ${groundY - trunkH * 0.5} 104 ${groundY} Z`} fill="#8a6a4a" />
          {p >= 0.04 && <circle cx="100" cy={topY} r={crown} fill="#2fa36b" />}
          {Array.from({ length: leaves }).map((_, i) => {
            const [dx, dy] = spots[i];
            return <circle key={i} cx={100 + dx * crown * 0.55} cy={topY + dy * crown * 0.5} r={crown * 0.58} fill={i % 2 ? '#3dbb7d' : '#27905d'} opacity=".95" />;
          })}
          {p < 0.04 && <ellipse cx="100" cy={groundY - 4} rx="8" ry="6" fill="#c49a6c" />}
          {p >= 0.04 && p < 0.25 && <path d={`M100 ${topY} q-12 -4 -16 4 q9 6 16 -4 M100 ${topY} q12 -4 16 4 q-9 6 -16 -4`} fill="#4ccd8d" />}
          {Array.from({ length: Math.min(fruits, 8) }).map((_, i) => {
            const [dx, dy] = [[0.35, 0.25], [-0.45, 0.1], [0.05, -0.45], [0.6, -0.3], [-0.2, 0.5], [-0.65, -0.35], [0.25, -0.1], [-0.1, 0.05]][i];
            return <g key={i} className="tree-fruit"><circle cx={100 + dx * crown} cy={topY + dy * crown} r="6" fill="#ff5a4e" /><circle cx={100 + dx * crown - 2} cy={topY + dy * crown - 2} r="1.8" fill="#fff" opacity=".7" /></g>;
          })}
        </g>
      </svg>
      {compact && (total > 0 || fruits > 0) && <span className="tree-count">🍎 {fruits}/{GOAL}{stars > 0 && <> · ⭐ {stars}</>}</span>}
      {!compact && (
        <div className="tree-info">
          <b>{stage} · 🍎 {fruits}/{GOAL}{stars > 0 && <> · {'⭐'.repeat(Math.min(stars, 5))}{stars > 5 && ` ×${stars}`}</>}</b>
          <div className="tree-bar"><i style={{ width: `${Math.round((p < 1 ? p : cAge / CYCLE) * 100)}%` }} /></div>
          <span className="small muted">{p < 1 ? `Cây đang lớn: ${fmt(cAge)}, còn ${fmt(DAY - cAge)} nữa trưởng thành và bắt đầu kết quả.${stars > 0 ? ' Cây cũ đã đổ, mầm mới vừa mọc và bạn được 1 ngôi sao.' : ''}` : `Cây đã lớn hẳn, cứ ${GROW_HOURS} giờ thêm 1 quả. Đủ ${GOAL} quả cây sẽ đổ, mầm mới mọc lên và tặng 1 ngôi sao.`}</span>
        </div>
      )}
    </div>
  );
}
