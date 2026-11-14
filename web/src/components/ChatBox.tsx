// Khung chat của bàn học: gửi chữ, ảnh, video, tệp; tự tải tin mới vài giây một lần.
import { useEffect, useRef, useState } from 'react';
import { Send, Paperclip, FileText } from 'lucide-react';
import { api, type ChatMessage } from '@/services/api';

type Msg = ChatMessage;
const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

const hhmm = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }); };

/** Khung chat cơ bản của bàn: tin mới tự hiện sau tối đa 2,5 giây. */
export function ChatBox({ tableId }: { tableId: string }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const last = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const pick = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const rows = await api.study.messages(tableId, last.current);
      if (rows.length) { last.current = rows[rows.length - 1].id; setMsgs((x) => [...x, ...rows].slice(-300)); }
    } catch { /* bỏ qua, lần sau thử lại */ }
  };
  useEffect(() => {
    last.current = 0; setMsgs([]);
    void load(); const t = setInterval(load, 2500); return () => clearInterval(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableId]);
  useEffect(() => { const el = box.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [msgs]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim(); if (!t) return;
    setText(''); setErr(''); stick.current = true;
    try { await api.study.sendMessage(tableId, t); await load(); }
    catch (x) { setErr(x instanceof Error ? x.message : 'Không gửi được tin nhắn'); setText(t); }
  };

  const sendFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setErr(''); stick.current = true;
    try { await api.study.sendFile(tableId, file, text.trim()); setText(''); await load(); }
    catch (x) { setErr(x instanceof Error ? x.message : 'Không gửi được tệp'); }
    finally { setBusy(false); if (pick.current) pick.current.value = ''; }
  };

  return (
    <div className="chat">
      <div className="chat-list" ref={box} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
        {msgs.length === 0 && <p className="chat-empty">Chưa có tin nhắn. Gửi lời chào đến bàn của bạn nhé.</p>}
        {msgs.map((m) => (
          <div key={m.id} className={`chat-msg ${m.me ? 'me' : ''}`}>
            {!m.me && <span className="chat-who">{m.role === 'giang-vien' ? 'GV ' : ''}{m.title ? m.title + ' ' : ''}{m.name}</span>}
            {m.att?.kind === 'image' && <a href={api.study.fileUrl(m.id)} target="_blank" rel="noreferrer"><img className="chat-img" src={api.study.fileUrl(m.id)} alt={m.att.name} loading="lazy" /></a>}
            {m.att?.kind === 'video' && <video className="chat-video" src={api.study.fileUrl(m.id)} controls preload="metadata" playsInline />}
            {m.att?.kind === 'file' && <a className="chat-file" href={api.study.fileUrl(m.id)} download={m.att.name}><FileText size={16} /><span><b>{m.att.name}</b><small>{kb(m.att.size)}</small></span></a>}
            {m.text && <span className="chat-bubble">{m.text}</span>}
            <span className="chat-time">{hhmm(m.at)}</span>
          </div>
        ))}
      </div>
      {err && <div className="call-err">{err}</div>}
      <form className="chat-form" onSubmit={send}>
        <input ref={pick} type="file" hidden accept="image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,video/quicktime,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.zip" onChange={(e) => void sendFile(e.target.files?.[0])} />
        <button type="button" className="btn ghost" disabled={busy} title="Gửi ảnh, video hoặc tệp (tối đa 25 MB)" onClick={() => pick.current?.click()}><Paperclip size={15} /></button>
        <input className="input" placeholder={busy ? 'Đang gửi tệp…' : 'Nhắn cho cả bàn…'} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
        <button className="btn primary" disabled={!text.trim()} title="Gửi"><Send size={15} /></button>
      </form>
    </div>
  );
}
