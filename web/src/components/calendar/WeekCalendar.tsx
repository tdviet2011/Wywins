import { useEffect, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { CalEvent } from '@/services/api';
import { buildCalendarWeek, clockMinute, localMinute, minuteToY } from '@/lib/calendarLayout';

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const time = (raw: string) => new Date(raw).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

export function WeekCalendar({ from, events, onPick }: { from: Date; events: CalEvent[]; onPick: (event: CalEvent) => void }) {
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [now, setNow] = useState(new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(timer); }, []);
  const week = useMemo(() => buildCalendarWeek(events, from, expanded), [events, from.getTime(), expanded]);
  const expand = (start: number, end: number) => setExpanded((current) => {
    const next = new Set(current); for (let h = start / 60; h < end / 60; h++) next.add(h); return next;
  });
  const empty = week.columns.every((day) => day.length === 0);

  return (
    <section className="cal-week" aria-label="Lịch tuần">
      <div className="cal-week-tools">
        <p className="small">{empty ? 'Tuần này chưa có lịch. ' : ''}Bấm dải giờ trống để mở rộng.</p>
        {expanded.size > 0 && <button className="btn sm ghost" onClick={() => setExpanded(new Set())}>Thu gọn giờ trống</button>}
      </div>
      <div className="cal-week-scroller" role="region" aria-label="Lịch tuần, cuộn để xem đủ các ngày và khung giờ" tabIndex={0}>
        <div className="cal-week-grid" style={{ minWidth: 72 + 7 * week.dayMinWidth }}>
          <div className="cal-week-head">
            <div className="cal-hour-heading">Giờ</div>
            {week.days.map((day) => <div key={day.getTime()} data-cal-header={day.getDay()} className={sameDay(day, now) ? 'today' : ''}>
              <span>{WEEKDAYS[(day.getDay() + 6) % 7]}</span><b>{day.getDate()}/{day.getMonth() + 1}</b>
            </div>)}
          </div>
          <div className="cal-week-body" style={{ height: week.height }}>
            <div className="cal-hours">
              {week.rows.map((row) => <div key={row.start} className={`cal-time-label ${row.collapsed ? 'folded' : ''}`} style={{ height: row.height }}>
                <span>{clockMinute(row.start)}</span>
              </div>)}
            </div>
            {week.days.map((day, index) => <div key={day.getTime()} data-cal-day={day.getDay()} className={`cal-day ${sameDay(day, now) ? 'today' : ''}`}>
              {week.rows.map((row) => <div key={row.start} className="cal-hour-cell" data-cal-hour={row.start} style={{ top: row.top, height: row.height }} />)}
              {week.columns[index].map(({ event, start, end, column, columns }) => {
                const top = minuteToY(week.segments, start), bottom = minuteToY(week.segments, end);
                return <button key={`${event.source}-${event.id}`} className={`ev cal-week-event ev-${event.kind} ${event.role === 'duoc-moi' ? 'ev-pending' : ''}`}
                  data-event-id={event.id} data-start-minute={start} data-end-minute={end}
                  style={{ top: top + 2, height: bottom - top - 4, left: `calc(${column / columns * 100}% + 2px)`, width: `calc(${100 / columns}% - 4px)` }}
                  onClick={() => onPick(event)} aria-label={`${event.title}, ${time(event.start)} đến ${time(event.end)}${event.pointInTime ? ', mốc giờ' : ''}`} title={`${event.title} · ${time(event.start)}–${time(event.end)}${event.pointInTime ? ' · Mốc giờ' : ''}`}>
                  <b>{event.title}</b>
                  <span className="cal-event-time"><span>{time(event.start)}–</span><span>{time(event.end)}</span></span>
                  {event.pointInTime && <span className="cal-event-point">Mốc giờ</span>}
                </button>;
              })}
              {sameDay(day, now) && <div className="cal-now" style={{ top: minuteToY(week.segments, localMinute(now)) }} title={`Bây giờ ${time(now.toISOString())}`} />}
            </div>)}
            {week.rows.filter((row) => row.collapsed).map((row) => <button key={row.start} className="cal-empty-band"
              style={{ top: row.top, height: row.height }} aria-expanded={false} onClick={() => expand(row.start, row.end)}>
              <span className="cal-empty-content"><span><b>{clockMinute(row.start)}–{clockMinute(row.end)}</b> · Không có lịch</span><ChevronDown size={16} /><span className="cal-expand-label">Mở rộng</span></span>
            </button>)}
          </div>
        </div>
      </div>
    </section>
  );
}
