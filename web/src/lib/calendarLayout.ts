/** Presentation-only weekly time axis. All seven days share these exact coordinates. */
export interface CalendarInterval { id: string; start: string; end: string; pointInTime?: boolean }
export interface DayPart<T> { event: T; start: number; end: number; column: number; columns: number }
export interface TimeSegment { start: number; end: number; top: number; height: number }
export interface TimeRow extends TimeSegment { collapsed: boolean; occupied: boolean }
export const EVENT_MIN_HEIGHT = 108;
const BUSY_HOUR_HEIGHT = 96, FREE_HOUR_HEIGHT = 48, COLLAPSED_HEIGHT = 38;

export function addCalendarDays(date: Date, count: number) {
  const next = new Date(date); next.setDate(next.getDate() + count); return next;
}
export const localMinute = (date: Date) => date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60 + date.getMilliseconds() / 60000;
export const clockMinute = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(Math.floor(minute % 60)).padStart(2, '0')}`;

/** Clip by local calendar day; retain the original event for its full displayed time. */
export function splitCalendarDay<T extends CalendarInterval>(events: readonly T[], date: Date): DayPart<T>[] {
  const day = new Date(date); day.setHours(0, 0, 0, 0);
  const next = addCalendarDays(day, 1);
  return events.flatMap((event) => {
    const start = new Date(event.start), end = new Date(event.end);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start || end <= day || start >= next) return [];
    const s = start <= day ? 0 : localMinute(start), en = end >= next ? 1440 : localMinute(end);
    return en > s ? [{ event, start: s, end: en, column: 0, columns: 1 }] : [];
  });
}

/** Connected overlap groups share lane widths; touching endpoints do not overlap. */
export function layoutCalendarDay<T>(parts: readonly DayPart<T>[]): DayPart<T>[] {
  const out: DayPart<T>[] = [];
  let group: DayPart<T>[] = [], groupEnd = -1;
  const flush = () => {
    const count = Math.max(1, ...group.map((part) => part.column + 1));
    out.push(...group.map((part) => ({ ...part, columns: count })));
    group = []; groupEnd = -1;
  };
  for (const part of [...parts].sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (group.length && part.start >= groupEnd) flush();
    const used = new Set(group.filter((p) => p.end > part.start).map((p) => p.column));
    let column = 0; while (used.has(column)) column++;
    group.push({ ...part, column }); groupEnd = Math.max(groupEnd, part.end);
  }
  if (group.length) flush();
  return out;
}

export function minuteToY(segments: readonly TimeSegment[], minute: number): number {
  if (minute <= 0 || !segments.length) return 0;
  const segment = segments.find((s) => minute < s.end) ?? segments[segments.length - 1];
  const ratio = Math.max(0, Math.min(1, (minute - segment.start) / (segment.end - segment.start)));
  return segment.top + ratio * segment.height;
}

export function buildCalendarAxis(parts: readonly { start: number; end: number; minHeight?: number }[], expanded: ReadonlySet<number> = new Set()) {
  const occupied = Array.from({ length: 24 }, (_, hour) => parts.some((p) => p.start < (hour + 1) * 60 && p.end > hour * 60));
  const rows: TimeRow[] = [], segments: TimeSegment[] = [];
  for (let hour = 0; hour < 24;) {
    const collapsed = !occupied[hour] && !expanded.has(hour);
    let until = hour + 1;
    // At most three hours per folded band, including a fully empty week.
    while (collapsed && until < 24 && until % 3 !== 0 && !occupied[until] && !expanded.has(until)) until++;
    const start = hour * 60, end = until * 60;
    rows.push({ start, end, top: 0, height: 0, collapsed, occupied: occupied[hour] });
    const cuts = collapsed ? [start, end] : [...new Set([start, end, ...parts.flatMap((p) => [p.start, p.end]).filter((m) => m > start && m < end)])].sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      segments.push({ start: cuts[i], end: cuts[i + 1], top: 0, height: collapsed ? COLLAPSED_HEIGHT : (cuts[i + 1] - cuts[i]) / 60 * (occupied[hour] ? BUSY_HOUR_HEIGHT : FREE_HOUR_HEIGHT) });
    }
    hour = until;
  }
  // Stretch the actual short interval, rather than letting a minimum-height card
  // spill past its end time. Only positive increments: prior constraints stay met.
  for (const part of parts) {
    const inside = segments.filter((s) => s.start >= part.start && s.end <= part.end);
    const current = inside.reduce((sum, s) => sum + s.height, 0);
    const missing = (part.minHeight ?? EVENT_MIN_HEIGHT) + 4 - current;
    if (missing > 0) for (const s of inside) s.height += missing * (s.end - s.start) / (part.end - part.start);
  }
  let height = 0;
  for (const segment of segments) { segment.top = height; height += segment.height; }
  for (const row of rows) {
    row.top = minuteToY(segments, row.start);
    row.height = minuteToY(segments, row.end) - row.top;
  }
  return { rows, segments, height };
}

export function buildCalendarWeek<T extends CalendarInterval>(events: readonly T[], from: Date, expanded: ReadonlySet<number> = new Set()) {
  const days = Array.from({ length: 7 }, (_, i) => addCalendarDays(from, i));
  const columns = days.map((day) => layoutCalendarDay(splitCalendarDay(events, day)));
  const axis = buildCalendarAxis(columns.flat().map((part) => ({ ...part, minHeight: EVENT_MIN_HEIGHT + (part.event.pointInTime ? 24 : 0) })), expanded);
  return { days, columns, ...axis, dayMinWidth: Math.max(112, ...columns.flat().map((part) => part.columns * (part.columns >= 3 ? 88 : 64))) };
}
