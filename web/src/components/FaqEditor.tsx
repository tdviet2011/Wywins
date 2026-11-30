/**
 * Biểu mẫu biên soạn một FAQ (câu hỏi thường gặp) ẩn danh. Dùng ở hộp Câu hỏi (từ câu đã trả lời) và ở tab FAQ của buổi.
 * Phải tick xác nhận đã xin phép học viên hoặc đã biên soạn lại, không còn thông tin riêng; máy chủ còn kiểm tra tên người hỏi.
 */
import { useState } from 'react';
import { learnApi, type Faq } from '@/services/api-learning';
import { fmtTime } from '@/services/store/AppStore';

export function FaqEditor({ lessonId, atSec, question = '', answer = '', sourceQuestionId, onSaved, onCancel }: {
  lessonId: string; atSec: number; question?: string; answer?: string; sourceQuestionId?: string; onSaved: (f: Faq) => void; onCancel: () => void;
}) {
  const [q, setQ] = useState(question);
  const [a, setA] = useState(answer);
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setErr('');
    try { onSaved(await learnApi.addFaq({ lessonId, question: q, answer: a, atSec, sourceQuestionId, confirm: ok })); }
    catch (x) { setErr((x as Error).message); }
    setBusy(false);
  };
  return (
    <div className="faq-editor">
      <div className="small muted">FAQ gắn với mốc <b className="mono">{fmtTime(atSec)}</b>. Hãy viết lại cho chung, bỏ tên và thông tin riêng của học viên.</div>
      <label className="field"><span className="small muted">Câu hỏi (công khai)</span><textarea className="textarea" rows={2} maxLength={400} value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <label className="field"><span className="small muted">Câu trả lời (công khai)</span><textarea className="textarea" rows={4} maxLength={3000} value={a} onChange={(e) => setA(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />Tôi đã xin phép học viên hoặc đã biên soạn lại ẩn danh, không còn thông tin riêng</label>
      {err && <div className="note err">{err}</div>}
      <div className="flex gap-8"><button className="btn primary sm" disabled={busy || !q.trim() || !a.trim() || !ok} onClick={save}>{busy ? 'Đang lưu…' : 'Đăng FAQ'}</button><button className="btn sm ghost" onClick={onCancel}>Hủy</button></div>
    </div>
  );
}
