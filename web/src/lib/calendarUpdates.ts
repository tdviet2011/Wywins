/** Invalidate the calendar view after successful scheduling UI mutations. */
const CHANNEL = 'mooc-calendar-updates';
export const CALENDAR_CHANGED = 'mooc-calendar-changed';

export function notifyCalendarChanged() {
  window.dispatchEvent(new Event(CALENDAR_CHANGED));
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(CHANNEL);
      channel.postMessage('changed'); channel.close();
    } catch { /* Local invalidation and focus refresh still work in restricted browsers. */ }
  }
}

export function listenCalendarChanges(refresh: () => void) {
  window.addEventListener(CALENDAR_CHANGED, refresh);
  let channel: BroadcastChannel | null = null;
  try { if (typeof BroadcastChannel !== 'undefined') channel = new BroadcastChannel(CHANNEL); } catch { /* See above. */ }
  if (channel) channel.onmessage = refresh;
  return () => { window.removeEventListener(CALENDAR_CHANGED, refresh); channel?.close(); };
}
