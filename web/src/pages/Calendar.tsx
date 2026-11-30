// LỊCH TỔNG QUÁT (2026-11-27): nhìn nhanh ngày giờ nào có lịch. Mỗi lịch là một thanh dài theo khoảng thời gian.
// Xem theo Tuần (cột từng ngày, thanh dọc từ giờ bắt đầu tới giờ kết thúc) hoặc Tháng (thanh ngang kéo qua các ngày).
// Dữ liệu: GET /api/calendar (server/app/calendar_view.py) gom phòng học đã đặt lịch + lịch giảng viên tạo.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead } from '@/components/ui';
import { api, type CalEvent } from '@/services/api';
import { WeekCalendar } from '@/components/calendar/WeekCalendar';
import { listenCalendarChanges } from '@/lib/calendarUpdates';
import '@/styles/calendar.css';

const DAY = 86400000, WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const ROLE: Record<string, string> = { 'chu-phong': 'Bạn là chủ phòng', 'thu-ky': 'Bạn là thư ký', 'tham-gia': 'Bạn đã tham gia', 'duoc-moi': 'Bạn được mời, chưa nhận lời', tao: 'Bạn tạo lịch này', nhan: 'Giảng viên gửi cho bạn' };

const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const startOfWeek = (d: Date) => { const x = startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };  // tuần bắt đầu thứ Hai
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const hm = (d: Date) => d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
const dm = (d: Date) => `${d.getDate()}/${d.getMonth() + 1}`;
const cls = (e: CalEvent) => `ev ev-${e.kind} ${e.role === 'duoc-moi' ? 'ev-pending' : ''}`;

export default function Calendar() {
  const [view, setView] = useState<'tuan' | 'thang'>(() => { try { return localStorage.getItem('lich-view') === 'thang' ? 'thang' : 'tuan'; } catch { return 'tuan'; } });
  const [anchor, setAnchor] = useState(() => new Date());
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [err, setErr] = useState('');
  const [picked, setPicked] = useState<CalEvent | null>(null);
  useEffect(() => { try { localStorage.setItem('lich-view', view); } catch { /* bỏ qua */ } }, [view]);

  // Khoảng ngày đang xem: tuần = 7 ngày; tháng = các tuần phủ trọn tháng (5 hoặc 6 hàng).
  const [from, days] = useMemo(() => {
    if (view === 'tuan') return [startOfWeek(anchor), 7] as const;
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1), last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    const s = startOfWeek(first), n = Math.round((startOfWeek(last).getTime() - s.getTime()) / DAY) + 7;
    return [s, n] as const;
  }, [view, anchor]);
  const to = addDays(from, days);

  useEffect(() => {
    let live = true, latest = 0;
    const load = async () => {
      const request = ++latest;
      try {
        const next = await api.calendar(from.toISOString(), to.toISOString());
        if (!live || request !== latest) return;
        setEvents(next); setErr('');
        setPicked((old) => old ? next.find((e) => e.id === old.id && e.source === old.source) ?? null : null);
      } catch (error) {
        if (live && request === latest) setErr(error instanceof Error ? error.message : 'Không tải được lịch.');
      }
    };
    const refresh = () => { if (!document.hidden) void load(); };
    void load();
    const timer = setInterval(refresh, 30000);
    const stopChanges = listenCalendarChanges(refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      live = false; clearInterval(timer); stopChanges();
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [from.getTime(), days]); // eslint-disable-line react-hooks/exhaustive-deps

  const move = (n: number) => setAnchor(view === 'tuan' ? addDays(anchor, 7 * n) : new Date(anchor.getFullYear(), anchor.getMonth() + n, 1));
  const label = view === 'tuan' ? `${dm(from)} – ${dm(addDays(from, 6))}/${addDays(from, 6).getFullYear()}` : `Tháng ${anchor.getMonth() + 1}/${anchor.getFullYear()}`;
  const upcoming = events.filter((e) => new Date(e.end).getTime() > Date.now()).length;

  return (
    <PageFrame crumbs={[{ label: 'Lịch của tôi' }]}>
      <PageHead title="Lịch của tôi" lead="Mọi lịch của bạn ở một chỗ: phòng học nhóm đã đặt và lịch học, hạn nộp do giảng viên tạo. Mỗi lịch hiện thành thanh dài từ giờ bắt đầu đến giờ kết thúc." actions={<Link to="/hoc-chung" className="btn"><CalendarPlus size={17} />Đặt lịch phòng học</Link>} />
      <div className="cal-bar">
        <div className="flex gap-8 center cal-nav">
          <button className="icon-btn" onClick={() => move(-1)} aria-label="Trước"><ChevronLeft size={18} /></button>
          <button className="btn sm" onClick={() => setAnchor(new Date())}>Hôm nay</button>
          <button className="icon-btn" onClick={() => move(1)} aria-label="Sau"><ChevronRight size={18} /></button>
          <b className="cal-label">{label}</b>
          <span className="small muted cal-count">{upcoming ? `${upcoming} lịch sắp tới trong khoảng này` : 'Không có lịch sắp tới trong khoảng này'}</span>
        </div>
        <div className="seg cal-view-switch" aria-label="Chế độ xem lịch">{(['tuan', 'thang'] as const).map((v) => <button key={v} className={view === v ? 'on' : ''} aria-pressed={view === v} onClick={() => setView(v)}>{v === 'tuan' ? 'Tuần' : 'Tháng'}</button>)}</div>
      </div>
      <div className="cal-legend small">
        <span><i className="ev-phong-hoc" />Phòng học nhóm</span><span><i className="ev-buoi-hoc" />Lịch học</span><span><i className="ev-han-nop" />Hạn nộp</span><span><i className="ev-nhac-hoc" />Nhắc học</span><span><i className="ev-pending-dot" />Được mời, chưa nhận lời</span>
      </div>
      {err && <div className="note err">{err}</div>}
      {view === 'tuan' ? <WeekCalendar key={from.getTime()} from={from} events={events} onPick={setPicked} /> : <MonthView from={from} days={days} month={anchor.getMonth()} events={events} onPick={setPicked} onDay={(d) => { setAnchor(d); setView('tuan'); }} />}
      {picked && <EventCard e={picked} onClose={() => setPicked(null)} />}
    </PageFrame>
  );
}

function MonthView({ from, days, month, events, onPick, onDay }: { from: Date; days: number; month: number; events: CalEvent[]; onPick: (e: CalEvent) => void; onDay: (d: Date) => void }) {
  const today = new Date();
  const weeks = Array.from({ length: days / 7 }, (_, w) => addDays(from, w * 7));
  const MAX_LANES = 3;
  return (
    <div className="cal-month">
      <div className="cal-month-head">{WEEKDAYS.map((w) => <div key={w}>{w}</div>)}</div>
      {weeks.map((ws) => {
        const w0 = ws.getTime(), w1 = addDays(ws, 7).getTime();
        // mỗi sự kiện thành một thanh ngang từ cột ngày bắt đầu tới cột ngày kết thúc trong tuần này; xếp làn để không chồng nhau
        const bars = events.filter((e) => new Date(e.start).getTime() < w1 && new Date(e.end).getTime() > w0).map((e) => {
          const s = Math.max(new Date(e.start).getTime(), w0), en = Math.min(new Date(e.end).getTime() - 1, w1 - 1);
          const c0 = Math.floor((startOfDay(new Date(s)).getTime() - w0) / DAY + 0.01), c1 = Math.floor((startOfDay(new Date(en)).getTime() - w0) / DAY + 0.01);
          return { e, c0, c1: e.pointInTime ? c0 : c1 };  // lịch chỉ có một mốc giờ (vd hạn nộp 23:59) không kéo sang ngày sau
        }).sort((a, b) => a.c0 - b.c0 || (b.c1 - b.c0) - (a.c1 - a.c0) || a.e.start.localeCompare(b.e.start));
        const lanes: number[][] = [], placed: { e: CalEvent; c0: number; c1: number; lane: number }[] = [];
        for (const b of bars) {
          let lane = lanes.findIndex((l) => l.every((c) => c < b.c0 || c > b.c1));
          if (lane < 0) { lane = lanes.length; lanes.push([]); }
          for (let c = b.c0; c <= b.c1; c++) lanes[lane].push(c);
          placed.push({ ...b, lane });
        }
        const hidden = (c: number) => placed.filter((p) => p.lane >= MAX_LANES && p.c0 <= c && p.c1 >= c).length;
        return (
          <div key={w0} className="cal-mweek" style={{ minHeight: 34 + Math.min(lanes.length, MAX_LANES) * 24 + 18 }}>
            {Array.from({ length: 7 }, (_, c) => { const d = addDays(ws, c); const more = hidden(c); return (
              <div key={c} className={`cal-mday ${d.getMonth() !== month ? 'other' : ''} ${sameDay(d, today) ? 'today' : ''}`} style={{ gridColumn: c + 1 }}>
                <button className="cal-mnum" onClick={() => onDay(d)} title="Xem tuần này">{d.getDate()}</button>
                {more > 0 && <button className="cal-more small" onClick={() => onDay(d)}>+{more} lịch</button>}
              </div>
            ); })}
            {placed.filter((p) => p.lane < MAX_LANES).map(({ e, c0, c1, lane }) => (
              <button key={e.id + w0} className={`${cls(e)} bar`} style={{ gridColumn: `${c0 + 1} / ${c1 + 2}`, top: 30 + lane * 24 }} onClick={() => onPick(e)} title={e.title}>
                <span className="mono">{new Date(e.start).getTime() >= w0 ? hm(new Date(e.start)) : '…'}</span> {e.title} <span className="mono">– {hm(new Date(e.end))}</span>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function EventCard({ e, onClose }: { e: CalEvent; onClose: () => void }) {
  const s = new Date(e.start), en = new Date(e.end);
  return (
    <div className="cal-pop-back" onClick={onClose}>
      <div className="cal-pop" role="dialog" aria-modal="true" onClick={(x) => x.stopPropagation()}>
        <div className="flex between center"><span className={`badge cal-kind ev-${e.kind}`}>{e.kindLabel}</span><button className="icon-btn" onClick={onClose} aria-label="Đóng"><X size={16} /></button></div>
        <h3>{e.title}</h3>
        <p className="mono">{s.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}<br />{hm(s)} – {hm(en)}{!sameDay(s, new Date(en.getTime() - 1)) ? ` (${dm(en)})` : ''}{e.pointInTime ? ' · mốc giờ do giảng viên đặt' : ''}</p>
        <p className="small muted">{ROLE[e.role] ?? ''}{e.owner ? ` · Chủ phòng ${e.owner}` : ''}{e.people ? ` · ${e.people} người tham gia` : ''}{e.course ? ` · Khóa ${e.course}` : ''}</p>
        {e.note && <p className="small">{e.note}</p>}
        <Link className="btn primary sm" to={e.link} onClick={onClose}>Mở {e.source === 'phong-hoc' ? 'phòng học' : 'chi tiết'}</Link>
      </div>
    </div>
  );
}
