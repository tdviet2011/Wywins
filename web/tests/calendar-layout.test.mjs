import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCalendarWeek, buildCalendarAxis, splitCalendarDay, layoutCalendarDay, minuteToY, EVENT_MIN_HEIGHT } from '../src/lib/calendarLayout.ts';

const monday = new Date(2026, 10, 23);
const at = (day, hour, minute = 0) => new Date(2026, 10, 23 + day, hour, minute).toISOString();
const event = (id, day, hour, minute, endHour, endMinute = 0) => ({ id, start: at(day, hour, minute), end: at(day, endHour, endMinute) });

test('empty week covers all 24 hours in eight reopenable three-hour bands', () => {
  const week = buildCalendarWeek([], monday);
  assert.equal(week.rows.length, 8);
  assert.equal(week.height, 8 * 38);
  assert.equal(week.rows[0].start, 0);
  assert.equal(week.rows.at(-1).end, 1440);
  assert.ok(week.rows.every(r => r.collapsed && r.end - r.start === 180));
  assert.ok(week.columns.every(day => day.length === 0));
});

test('opening an empty band expands the same hour rows for every day, then can collapse again', () => {
  const small = buildCalendarWeek([], monday);
  const opened = buildCalendarWeek([], monday, new Set([6, 7, 8]));
  assert.equal(opened.rows.filter(r => r.start >= 360 && r.end <= 540).length, 3);
  assert.ok(opened.height > small.height);
  assert.equal(buildCalendarWeek([], monday, new Set()).height, small.height);
});

test('busy hours remain open; a short event ends exactly at its mapped end, with readable height', () => {
  const week = buildCalendarWeek([event('five-minutes', 2, 9, 5, 9, 10)], monday);
  const card = week.columns[2][0];
  const top = minuteToY(week.segments, card.start), bottom = minuteToY(week.segments, card.end);
  assert.ok(bottom - top - 4 >= EVENT_MIN_HEIGHT - 1e-8);
  assert.ok(week.rows.find(r => r.start === 540).occupied);
  assert.ok(week.rows.filter(r => r.collapsed).every(r => r.end <= 540 || r.start >= 600));
  assert.ok(bottom <= minuteToY(week.segments, 600));
  assert.ok(week.rows.find(r => r.start === 540).height < 250, 'do not stretch the whole hour by 60/5');
});

test('timeline is continuous and strictly increasing through hour and event boundaries', () => {
  const week = buildCalendarWeek([event('a', 0, 9, 5, 9, 10), event('b', 4, 15, 45, 17, 15)], monday);
  assert.equal(minuteToY(week.segments, 0), 0);
  assert.equal(minuteToY(week.segments, 1440), week.height);
  for (let m = 1; m <= 1440; m++) assert.ok(minuteToY(week.segments, m) > minuteToY(week.segments, m - 1));
  for (let i = 1; i < week.rows.length; i++) {
    assert.equal(week.rows[i].start, week.rows[i - 1].end);
    assert.ok(Math.abs(week.rows[i].top - week.rows[i - 1].top - week.rows[i - 1].height) < 1e-8);
  }
});

test('overlap groups reuse free lanes and touching events start a fresh group', () => {
  const data = [event('a', 0, 9, 0, 11), event('b', 0, 9, 15, 9, 45), event('c', 0, 10, 0, 12), event('d', 0, 12, 0, 13)];
  const cards = layoutCalendarDay(splitCalendarDay(data, monday));
  assert.equal(cards.find(x => x.event.id === 'c').column, 1);
  assert.equal(cards.find(x => x.event.id === 'd').columns, 1);
  assert.ok(cards.filter(x => x.event.id !== 'd').every(x => x.columns === 2));
  for (const a of cards) for (const b of cards) {
    if (a !== b && a.start < b.end && b.start < a.end) assert.notEqual(a.column, b.column);
  }
});

test('multiple simultaneous events retain distinct lanes and increase minimum day width', () => {
  const events = Array.from({ length: 6 }, (_, n) => event(String(n), 0, 10, 0, 11));
  const week = buildCalendarWeek(events, monday);
  assert.equal(new Set(week.columns[0].map(x => x.column)).size, 6);
  assert.ok(week.columns[0].every(x => x.columns === 6));
  assert.equal(week.dayMinWidth, 6 * 88);
});

test('overnight event is clipped per day without changing original start/end values', () => {
  const original = { id: 'night', start: at(0, 23, 45), end: at(1, 0, 30) };
  const week = buildCalendarWeek([original], monday);
  assert.deepEqual([week.columns[0][0].start, week.columns[0][0].end], [1425, 1440]);
  assert.deepEqual([week.columns[1][0].start, week.columns[1][0].end], [0, 30]);
  assert.strictEqual(week.columns[0][0].event, original);
  assert.strictEqual(week.columns[1][0].event, original);
});

test('moving an event with the same event count rebuilds occupied rows; deletion folds them again', () => {
  const morning = buildCalendarWeek([event('same-id', 0, 9, 0, 10)], monday);
  const evening = buildCalendarWeek([event('same-id', 0, 20, 0, 21)], monday);
  assert.ok(morning.rows.find(r => r.start === 540).occupied);
  assert.ok(evening.rows.some(r => r.collapsed && r.start <= 540 && r.end >= 600));
  assert.ok(evening.rows.find(r => r.start === 1200).occupied);
  assert.equal(buildCalendarWeek([], monday).height, 304);
});

test('invalid, zero-length, out-of-week, and boundary-touching events do not corrupt coordinates', () => {
  const invalid = [{ id: 'bad', start: 'bad date', end: at(0, 10) }, event('zero', 0, 9, 0, 9), event('outside', 9, 9, 0, 10), { id: 'before', start: at(-1, 23), end: at(0, 0) }];
  const week = buildCalendarWeek(invalid, monday);
  assert.ok(week.columns.every(day => day.length === 0));
  assert.equal(week.height, 304);
});

test('partial-hour adjacent events have matching boundary positions and do not overlap vertically', () => {
  const week = buildCalendarWeek([event('a', 0, 9, 10, 9, 20), event('b', 0, 9, 20, 9, 25)], monday);
  const [a, b] = week.columns[0];
  assert.equal(a.columns, 1); assert.equal(b.columns, 1);
  assert.equal(minuteToY(week.segments, a.end), minuteToY(week.segments, b.start));
  assert.ok(minuteToY(week.segments, b.end) - minuteToY(week.segments, b.start) >= EVENT_MIN_HEIGHT + 4 - 1e-8);
});

test('24:00 maps to the last grid line even after all hours are expanded', () => {
  const axis = buildCalendarAxis([], new Set(Array.from({ length: 24 }, (_, hour) => hour)));
  assert.equal(axis.rows.length, 24);
  assert.equal(axis.height, 24 * 48);
  assert.equal(minuteToY(axis.segments, 1440), axis.height);
});

test('point-in-time reminders reserve space for their explanatory label as well as their times', () => {
  const week = buildCalendarWeek([{ ...event('point', 0, 9, 0, 9, 30), pointInTime: true }], monday);
  const part = week.columns[0][0];
  assert.ok(minuteToY(week.segments, part.end) - minuteToY(week.segments, part.start) - 4 >= EVENT_MIN_HEIGHT + 24 - 1e-8);
});
