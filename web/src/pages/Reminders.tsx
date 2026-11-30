/**
 * TRANG "LỊCH & GỬI MAIL" (/lich-gui-mail, chỉ giảng viên): đặt lịch học, hạn nộp, nhắc học.
 * Đến giờ gửi, server gửi thông báo trong web + email cho học viên (server/app/reminders.py, mailer.py).
 * Giờ nhập trên trang là giờ của máy người dùng (ở Việt Nam là giờ VN), gửi lên server dạng UTC.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, Mail, MailCheck, MailWarning, Send, Trash2, Pencil, X, Users } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Empty } from '@/components/ui';
import { useApp } from '@/services/store/AppStore';
import { REMINDER_KINDS, reminderApi, type Audience, type LearnerOption, type MailStatus, type Reminder, type ReminderInput, type ReminderKind } from '@/services/api-reminders';
import { notifyCalendarChanged } from '@/lib/calendarUpdates';
import '@/styles/reminders.css';

/** Gửi trước giờ diễn ra bao lâu. 'now' = gửi ngay, 'custom' = tự chọn giờ gửi. */
const LEADS: [string, string, number][] = [['now', 'Gửi ngay', 0], ['15m', 'Trước 15 phút', 15], ['1h', 'Trước 1 giờ', 60], ['1d', 'Trước 1 ngày', 1440], ['3d', 'Trước 3 ngày', 4320], ['custom', 'Tự chọn giờ gửi', 0]];
const STATUS: Record<Reminder['status'], [string, string]> = { 'cho': ['Chờ gửi', 'info'], 'dang-gui': ['Đang gửi', 'warn'], 'da-gui': ['Đã gửi', 'ok'], 'bo-qua': ['Bỏ qua', 'danger'] };

const pad = (n: number) => String(n).padStart(2, '0');
/** Date -> giá trị cho ô datetime-local (giờ máy). */
const toLocal = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const fmt = (iso: string) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
const err = (e: unknown) => (e instanceof Error ? e.message : 'Có lỗi xảy ra');

interface FormState { kind: ReminderKind; title: string; note: string; courseId: string; event: string; lead: string; send: string; audience: Audience; learnerIds: string[]; extra: string }
const blank = (): FormState => {
  const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(19, 0, 0, 0);
  return { kind: 'buoi-hoc', title: '', note: '', courseId: '', event: toLocal(d), lead: '1h', send: '', audience: 'tat-ca', learnerIds: [], extra: '' };
};

/** Tách email người dùng gõ: mỗi dòng hoặc cách nhau bằng dấu phẩy, chấm phẩy, khoảng trắng. */
const splitEmails = (s: string) => [...new Set(s.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))];
const validEmail = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
const whoLabel = (r: Reminder) => {
  const extra = r.extraEmails?.length ? ` + ${r.extraEmails.length} email` : '';
  return (r.audience === 'chon' ? `${r.learnerIds?.length ?? 0} học viên` : 'tất cả học viên') + extra;
};

/** Chọn người nhận: tất cả học viên hoặc tích chọn từng người, cộng ô gõ thêm email. */
function Recipients({ f, set }: { f: FormState; set: <K extends keyof FormState>(k: K, v: FormState[K]) => void }) {
  const [list, setList] = useState<LearnerOption[] | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => { reminderApi.learners().then(setList).catch(() => setList([])); }, []);
  const shown = (list ?? []).filter((l) => !q.trim() || `${l.name} ${l.unit}`.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id: string) => set('learnerIds', f.learnerIds.includes(id) ? f.learnerIds.filter((x) => x !== id) : [...f.learnerIds, id]);
  const bad = splitEmails(f.extra).filter((e) => !validEmail(e));
  return (
    <div className="rem-to">
      <div className="rem-to-head"><Users size={15} /><b>Gửi tới</b></div>
      <div className="rem-kinds" role="radiogroup" aria-label="Người nhận">
        <button type="button" role="radio" aria-checked={f.audience === 'tat-ca'} className={`btn sm ${f.audience === 'tat-ca' ? 'soft' : ''}`} onClick={() => set('audience', 'tat-ca')}>Tất cả học viên{list ? ` (${list.length})` : ''}</button>
        <button type="button" role="radio" aria-checked={f.audience === 'chon'} className={`btn sm ${f.audience === 'chon' ? 'soft' : ''}`} onClick={() => set('audience', 'chon')}>Chọn học viên{f.learnerIds.length ? ` (${f.learnerIds.length})` : ''}</button>
      </div>
      {f.audience === 'chon' && (
        <div className="rem-pick">
          <div className="rem-pick-bar">
            <input className="input" placeholder="Tìm theo tên hoặc lớp…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm học viên" />
            <button type="button" className="btn sm ghost" onClick={() => set('learnerIds', [...new Set([...f.learnerIds, ...shown.map((l) => l.id)])])}>Chọn hết</button>
            <button type="button" className="btn sm ghost" onClick={() => set('learnerIds', [])}>Bỏ chọn</button>
          </div>
          {list === null ? <div className="small muted">Đang tải…</div> : shown.length === 0 ? <div className="small muted">{list.length ? 'Không có học viên khớp.' : 'Chưa có tài khoản học viên nào.'}</div> : (
            <ul className="rem-pick-list">
              {shown.map((l) => (
                <li key={l.id}><label className="check">
                  <input type="checkbox" checked={f.learnerIds.includes(l.id)} onChange={() => toggle(l.id)} />
                  <span>{l.name}{l.unit && <span className="muted"> · {l.unit}</span>}{!l.hasEmail ? <span className="rem-tag">chưa có email</span> : !l.emailOn && <span className="rem-tag">tắt nhận mail</span>}</span>
                </label></li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="field mt-12" style={{ marginBottom: 0 }}>
        <label htmlFor="rem-extra">Gửi thêm tới email (tùy chọn)</label>
        <textarea id="rem-extra" className="textarea" style={{ height: 70, padding: 11 }} value={f.extra} onChange={(e) => set('extra', e.target.value)} placeholder="Ví dụ: ban.a@gmail.com, ban.b@truong.edu.vn (mỗi dòng một email hoặc cách nhau bằng dấu phẩy)" />
        {bad.length > 0 && <span className="small rem-err">Email chưa đúng: {bad.join(', ')}</span>}
      </div>
      <p className="small muted mt-8" style={{ marginBottom: 0 }}>Học viên được gửi sẽ nhận thông báo trong web; ai có email và đang bật nhận mail thì nhận thêm email. Email gõ tay luôn được gửi.</p>
    </div>
  );
}

export default function Reminders() {
  const { courses } = useApp();
  const [status, setStatus] = useState<MailStatus | null>(null);
  const [list, setList] = useState<Reminder[] | null>(null);
  const [f, setF] = useState<FormState>(blank);
  const [editId, setEditId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    reminderApi.status().then(setStatus).catch(() => {});
    reminderApi.list().then(setList).catch((e) => setMsg({ ok: false, text: err(e) }));
  }, []);
  useEffect(load, [load]);
  // Có lịch "đang gửi" hoặc vừa bấm gửi ngay: tải lại sau vài giây để thấy kết quả.
  const pending = (list ?? []).some((r) => r.status === 'dang-gui' || (r.status === 'cho' && new Date(r.sendAt).getTime() <= Date.now() + 5000));
  useEffect(() => { if (!pending) return; const t = setTimeout(load, 4000); return () => clearTimeout(t); }, [pending, list, load]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => { setF((x) => ({ ...x, [k]: v })); setMsg(null); };
  const course = courses.find((c) => c.id === f.courseId);

  /** Tính giờ gửi từ giờ diễn ra + lựa chọn "gửi trước". */
  const sendAt = useMemo(() => {
    if (f.lead === 'now') return new Date();
    if (f.lead === 'custom') return f.send ? new Date(f.send) : null;
    const ev = f.event ? new Date(f.event) : null;
    const mins = LEADS.find((x) => x[0] === f.lead)?.[2] ?? 0;
    return ev ? new Date(ev.getTime() - mins * 60000) : null;
  }, [f.lead, f.send, f.event]);
  const leadInPast = f.lead !== 'now' && !!sendAt && sendAt.getTime() < Date.now();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.title.trim()) return setMsg({ ok: false, text: 'Hãy nhập tiêu đề.' });
    if (!f.event) return setMsg({ ok: false, text: 'Hãy chọn giờ diễn ra.' });
    if (!sendAt) return setMsg({ ok: false, text: 'Hãy chọn giờ gửi.' });
    const badEmails = splitEmails(f.extra).filter((e) => !validEmail(e));
    if (badEmails.length) return setMsg({ ok: false, text: `Email chưa đúng: ${badEmails.join(', ')}` });
    if (f.audience === 'chon' && !f.learnerIds.length && !splitEmails(f.extra).length) return setMsg({ ok: false, text: 'Hãy chọn ít nhất một học viên hoặc nhập một email.' });
    if (leadInPast) return setMsg({ ok: false, text: 'Giờ gửi đã qua. Chọn "Gửi ngay" hoặc lùi giờ.' });
    const input: ReminderInput = {
      kind: f.kind, title: f.title.trim(), note: f.note, courseId: f.courseId || null,
      // Học viên bấm nút trong mail sẽ mở buổi đầu tiên đã đăng của khóa (nếu có), không thì Trang chủ.
      link: (() => { const l = course?.lessons.find((x) => x.state === 'da-dang'); return course && l ? `/hoc/${course.id}/${l.id}` : '/'; })(),
      eventAt: new Date(f.event).toISOString(), sendAt: sendAt.toISOString(),
      audience: f.audience, learnerIds: f.audience === 'chon' ? f.learnerIds : [], extraEmails: splitEmails(f.extra),
    };
    setBusy(true); setMsg(null);
    try {
      if (editId) await reminderApi.update(editId, input); else await reminderApi.create(input);
      setMsg({ ok: true, text: f.lead === 'now' ? 'Đã đặt lịch và bắt đầu gửi.' : `Đã đặt lịch. Hệ thống sẽ gửi lúc ${fmt(sendAt.toISOString())}.` });
      setF(blank()); setEditId(null); notifyCalendarChanged(); load();
    } catch (x) { setMsg({ ok: false, text: err(x) }); } finally { setBusy(false); }
  };

  const startEdit = (r: Reminder) => {
    setEditId(r.id); setMsg(null);
    setF({ kind: r.kind, title: r.title, note: r.note, courseId: r.courseId ?? '', event: toLocal(new Date(r.eventAt)), lead: 'custom', send: toLocal(new Date(r.sendAt)),
      audience: r.audience ?? 'tat-ca', learnerIds: r.learnerIds ?? [], extra: (r.extraEmails ?? []).join('\n') });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); notifyCalendarChanged(); if (ok) setMsg({ ok: true, text: ok }); load(); } catch (x) { setMsg({ ok: false, text: err(x) }); }
  };
  const test = () => act(async () => { const r = await reminderApi.test(); setMsg({ ok: true, text: `Đã gửi thử tới ${r.to}. Kiểm tra hộp thư (cả mục Spam).` }); });

  return (
    <PageFrame crumbs={[{ label: 'Lịch & gửi mail' }]}>
      <PageHead title="Lịch & gửi mail" lead="Đặt lịch học, hạn nộp bài hoặc nhắc học. Đến giờ, hệ thống gửi thông báo trong web và email cho học viên." />

      {status && (
        <div className={`rem-status ${status.configured ? 'ok' : 'off'}`}>
          {status.configured ? <MailCheck size={18} /> : <MailWarning size={18} />}
          <div>
            {status.configured
              ? <><b>Gửi mail đang bật</b> · người gửi {status.fromName} &lt;{status.fromEmail}&gt; · hôm nay đã gửi {status.sentToday}/{status.dailyLimit} mail</>
              : <><b>Chưa cấu hình gửi mail.</b> Lịch vẫn chạy nhưng học viên chỉ nhận thông báo trong web. Xem HUONG-DAN-GUI-MAIL.md để bật (gửi bằng Gmail, miễn phí).</>}
            <div className="small muted">{status.learnersWithEmail}/{status.learners} học viên có email và đang bật nhận mail.</div>
          </div>
          {status.configured && <button type="button" className="btn sm" onClick={test}><Mail size={14} />Gửi thử cho tôi</button>}
        </div>
      )}

      <form onSubmit={submit} className="mt-16">
        <Card title={editId ? 'Sửa lịch' : 'Đặt lịch mới'} aside={editId ? <button type="button" className="btn sm ghost" onClick={() => { setEditId(null); setF(blank()); }}><X size={14} />Hủy sửa</button> : undefined}>
          <div className="rem-kinds" role="radiogroup" aria-label="Loại lịch">
            {(Object.keys(REMINDER_KINDS) as ReminderKind[]).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={f.kind === k} className={`btn sm ${f.kind === k ? 'soft' : ''}`} onClick={() => set('kind', k)}>{REMINDER_KINDS[k]}</button>
            ))}
          </div>
          <div className="grid half mt-16" style={{ gap: 16 }}>
            <div className="field" style={{ gridColumn: '1 / -1' }}><label htmlFor="rem-title">Tiêu đề</label>
              <input id="rem-title" className="input" maxLength={150} value={f.title} onChange={(e) => set('title', e.target.value)}
                placeholder={f.kind === 'han-nop' ? 'Ví dụ: Nộp bài tập chương 2' : f.kind === 'buoi-hoc' ? 'Ví dụ: Buổi 3 – Cung và cầu' : 'Ví dụ: Ôn tập trước kiểm tra giữa kỳ'} /></div>
            <div className="field"><label htmlFor="rem-course">Khóa học (tùy chọn)</label>
              <select id="rem-course" className="select" value={f.courseId} onChange={(e) => set('courseId', e.target.value)}>
                <option value="">Không gắn khóa học</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}
              </select></div>
            <div className="field"><label htmlFor="rem-event">{f.kind === 'han-nop' ? 'Hạn nộp' : f.kind === 'buoi-hoc' ? 'Giờ học' : 'Thời gian'}</label>
              <input id="rem-event" className="input" type="datetime-local" value={f.event} onChange={(e) => set('event', e.target.value)} /></div>
            <div className="field"><label htmlFor="rem-lead">Khi nào gửi</label>
              <select id="rem-lead" className="select" value={f.lead} onChange={(e) => set('lead', e.target.value)}>
                {LEADS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select></div>
            {f.lead === 'custom'
              ? <div className="field"><label htmlFor="rem-send">Giờ gửi</label><input id="rem-send" className="input" type="datetime-local" value={f.send} onChange={(e) => set('send', e.target.value)} /></div>
              : <div className="field"><label>Giờ gửi</label><div className={`rem-when ${leadInPast ? 'bad' : ''}`}>{f.lead === 'now' ? 'Ngay khi bấm Đặt lịch' : sendAt ? fmt(sendAt.toISOString()) + (leadInPast ? ' (đã qua)' : '') : '—'}</div></div>}
            <div className="field" style={{ gridColumn: '1 / -1' }}><label htmlFor="rem-note">Nội dung thêm (tùy chọn)</label>
              <textarea id="rem-note" className="textarea" style={{ height: 90, padding: 11 }} maxLength={2000} value={f.note} onChange={(e) => set('note', e.target.value)} placeholder="Ví dụ: Nộp file PDF, đặt tên theo mẫu Ho-ten_MSSV.pdf" /></div>
          </div>
          <Recipients f={f} set={set} />
          <div className="flex center gap-12 mt-8">
            <button className="btn primary" disabled={busy}><CalendarClock size={15} />{busy ? 'Đang lưu…' : editId ? 'Lưu thay đổi' : f.lead === 'now' ? 'Gửi ngay' : 'Đặt lịch'}</button>
            {msg && <span className="small" style={{ color: msg.ok ? 'var(--accent-strong)' : 'var(--danger)' }}>{msg.text}</span>}
          </div>
        </Card>
      </form>

      <div className="mt-16">
        <Card title="Các lịch đã đặt" flush>
          {list === null ? <div className="card-body small muted">Đang tải…</div> : list.length === 0 ? (
            <Empty icon={<CalendarClock size={30} strokeWidth={1.3} />} title="Chưa có lịch nào">Đặt lịch ở trên, ví dụ “Trước 1 ngày” hạn nộp bài.</Empty>
          ) : (
            <ul className="rem-list">
              {list.map((r) => (
                <li key={r.id} className="rem-item">
                  <div className="rem-main">
                    <div className="flex center gap-8 wrap">
                      <span className="badge">{REMINDER_KINDS[r.kind]}</span>
                      <b className="rem-title">{r.title}</b>
                      <span className={`badge ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
                    </div>
                    <div className="small muted mt-4">
                      {r.kind === 'han-nop' ? 'Hạn' : 'Lúc'} {fmt(r.eventAt)} · gửi {r.status === 'da-gui' && r.sentAt ? `lúc ${fmt(r.sentAt)}` : fmt(r.sendAt)}{r.courseLabel && ` · ${r.courseLabel}`} · {whoLabel(r)}
                    </div>
                    {r.status !== 'cho' && <div className="small mt-4">Đã gửi {r.sentCount} email{r.failCount > 0 && `, lỗi ${r.failCount}`}{r.noEmailCount > 0 && ` · ${r.noEmailCount} học viên chỉ nhận thông báo trong web (chưa có email hoặc tắt nhận mail)`}</div>}
                    {r.lastError && <div className={`small mt-4 ${r.failCount > 0 || r.status !== 'da-gui' ? 'rem-err' : 'muted'}`}>{r.lastError}</div>}
                  </div>
                  <div className="rem-actions">
                    {r.status === 'cho' && <button type="button" className="btn sm ghost" onClick={() => startEdit(r)}><Pencil size={14} />Sửa</button>}
                    {(r.status === 'cho' || r.status === 'dang-gui') && <button type="button" className="btn sm" onClick={() => act(() => reminderApi.sendNow(r.id), 'Đang gửi…')}><Send size={14} />Gửi ngay</button>}
                    <button type="button" className="btn sm ghost" aria-label="Xóa lịch" onClick={() => { if (window.confirm(r.status === 'cho' ? 'Hủy lịch này? Học viên sẽ không nhận mail.' : 'Xóa lịch này khỏi danh sách?')) act(() => reminderApi.remove(r.id)); }}><Trash2 size={14} /></button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </PageFrame>
  );
}
