// NHẮN TIN TRỰC TIẾP (2026-11-27): tìm đúng tên người dùng (họ tên hoặc tên đăng nhập) rồi gửi tin nhắn riêng.
// Trái: ô tìm người + danh sách cuộc trò chuyện. Phải: tin nhắn với người đang chọn (tự cập nhật mỗi 4 giây).
// Đường dẫn /tin-nhan?voi=<mã người dùng> mở thẳng cuộc trò chuyện. API: server/app/direct_messages.py
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, MessageCircle, Search, Send } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead } from '@/components/ui';
import { api, type DmConversation, type DmMessage, type DmPerson } from '@/services/api';
import '@/styles/messages.css';

const full = (p: DmPerson) => [p.title, p.name].filter(Boolean).join(' ');
const roleOf = (p: DmPerson) => (p.role === 'giang-vien' ? 'Giảng viên' : 'Học viên');
const initial = (p: DmPerson) => (p.name.trim().split(/\s+/).pop() ?? '?').charAt(0).toUpperCase();
const when = (iso: string) => {
  const d = new Date(iso), now = new Date();
  return d.toDateString() === now.toDateString() ? d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
};

export default function Messages() {
  const [params, setParams] = useSearchParams();
  const withId = params.get('voi') ?? '';
  const [convs, setConvs] = useState<DmConversation[]>([]);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<DmPerson[] | null>(null);

  const loadConvs = useCallback(() => api.dm.conversations().then(setConvs).catch(() => undefined), []);
  useEffect(() => { void loadConvs(); const t = setInterval(loadConvs, 10000); return () => clearInterval(t); }, [loadConvs]);
  useEffect(() => { // tìm người khi gõ (chờ 300 ms sau phím cuối)
    if (q.trim().length < 2) { setFound(null); return; }
    const t = setTimeout(() => api.dm.search(q).then(setFound).catch(() => setFound([])), 300);
    return () => clearTimeout(t);
  }, [q]);
  const open = (p: DmPerson) => { setParams({ voi: p.id }); setQ(''); setFound(null); };

  return (
    <PageFrame crumbs={[{ label: 'Tin nhắn' }]}>
      <PageHead title="Tin nhắn" lead="Tìm đúng tên giảng viên hoặc học viên để gửi tin nhắn riêng. Chỉ hai người trong cuộc trò chuyện xem được." />
      <div className={`dm ${withId ? 'has-thread' : ''}`}>
        <aside className="dm-side">
          <label className="dm-search"><Search size={15} /><input placeholder="Tìm theo họ tên hoặc tên đăng nhập" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm người để nhắn tin" /></label>
          {found !== null ? (
            <div className="dm-list">
              <div className="dm-cap small muted">Kết quả tìm</div>
              {found.length === 0 && <div className="small muted dm-empty">Không thấy ai tên như vậy.</div>}
              {found.map((p) => <PersonRow key={p.id} p={p} sub={`${roleOf(p)}${p.username ? ` · @${p.username}` : ''}${p.unit ? ` · ${p.unit}` : ''}`} onClick={() => open(p)} />)}
            </div>
          ) : (
            <div className="dm-list">
              {convs.length === 0 && <div className="small muted dm-empty">Chưa có cuộc trò chuyện nào. Gõ tên ở ô trên để bắt đầu.</div>}
              {convs.map((c) => <PersonRow key={c.person.id} p={c.person} active={c.person.id === withId} unread={c.unread} time={when(c.last.at)}
                sub={`${c.last.mine ? 'Bạn: ' : ''}${c.last.text}`} onClick={() => open(c.person)} />)}
            </div>
          )}
        </aside>
        <section className="dm-main">
          {withId ? <Thread key={withId} uid={withId} onBack={() => setParams({})} onChange={loadConvs} />
            : <div className="dm-placeholder"><MessageCircle size={34} strokeWidth={1.3} /><p>Chọn một cuộc trò chuyện hoặc tìm tên người để nhắn tin.</p></div>}
        </section>
      </div>
    </PageFrame>
  );
}

function PersonRow({ p, sub, active, unread, time, onClick }: { p: DmPerson; sub: string; active?: boolean; unread?: number; time?: string; onClick: () => void }) {
  return (
    <button className={`dm-row ${active ? 'on' : ''} ${unread ? 'new' : ''}`} onClick={onClick}>
      <span className={`dm-av ${p.role}`}>{initial(p)}</span>
      <span className="dm-row-text"><b>{full(p)}</b><span className="small muted">{sub}</span></span>
      <span className="dm-row-meta">{time && <span className="small muted">{time}</span>}{!!unread && <span className="dm-badge">{unread}</span>}</span>
    </button>
  );
}

function Thread({ uid, onBack, onChange }: { uid: string; onBack: () => void; onChange: () => void }) {
  const [person, setPerson] = useState<DmPerson | null>(null);
  const [msgs, setMsgs] = useState<DmMessage[]>([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [sending, setSending] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const lastId = useRef(0);

  const pull = useCallback(async (first = false) => {
    try {
      const r = await api.dm.thread(uid, first ? 0 : lastId.current);
      setPerson(r.person);
      if (r.messages.length) {
        lastId.current = r.messages[r.messages.length - 1].id;
        setMsgs((old) => (first ? r.messages : [...old, ...r.messages.filter((x) => !old.some((o) => o.id === x.id))]));
        window.dispatchEvent(new Event('dm-read')); onChange();
      }
    } catch (x) { if (first) setErr((x as Error).message); }
  }, [uid, onChange]);
  useEffect(() => { lastId.current = 0; setMsgs([]); setErr(''); void pull(true); const t = setInterval(() => void pull(), 4000); return () => clearInterval(t); }, [pull]);
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [msgs.length]);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault(); const t = text.trim(); if (!t || sending) return;
    setSending(true); setErr('');
    try { const m = await api.dm.send(uid, t); setText(''); lastId.current = Math.max(lastId.current, m.id); setMsgs((old) => [...old, m]); onChange(); }
    catch (x) { setErr((x as Error).message); }
    setSending(false);
  };

  return (
    <>
      <header className="dm-head">
        <button className="icon-btn dm-back" onClick={onBack} aria-label="Quay lại danh sách"><ArrowLeft size={18} /></button>
        {person && <><span className={`dm-av ${person.role}`}>{initial(person)}</span><div><b>{full(person)}</b><div className="small muted">{roleOf(person)}{person.unit ? ` · ${person.unit}` : ''}</div></div></>}
      </header>
      <div className="dm-msgs" ref={box}>
        {msgs.length === 0 && !err && <div className="small muted dm-empty">Chưa có tin nhắn. Hãy gửi lời chào.</div>}
        {msgs.map((m, i) => {
          const day = new Date(m.at).toDateString(), prevDay = i > 0 ? new Date(msgs[i - 1].at).toDateString() : '';
          return (
            <div key={m.id}>
              {day !== prevDay && <div className="dm-day">{new Date(m.at).toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit' })}</div>}
              <div className={`dm-bubble ${m.mine ? 'mine' : ''}`}><p>{m.text}</p><span>{new Date(m.at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}{m.mine && i === msgs.length - 1 ? (m.read ? ' · Đã xem' : ' · Đã gửi') : ''}</span></div>
            </div>
          );
        })}
      </div>
      {err && <div className="note err" style={{ margin: '0 12px 8px' }}>{err}</div>}
      <form className="dm-input" onSubmit={send}>
        <textarea className="textarea" rows={1} maxLength={2000} placeholder="Nhập tin nhắn…" title="Enter để gửi, Shift+Enter để xuống dòng" value={text}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
        <button className="btn primary" disabled={!text.trim() || sending} aria-label="Gửi"><Send size={16} /></button>
      </form>
    </>
  );
}
