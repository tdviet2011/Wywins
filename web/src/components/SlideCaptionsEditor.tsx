import { useState } from 'react';
import type { Segment, SubtitleCue } from '@/types/domain';
import { api } from '@/services/api';

export function SlideCaptionsEditor({ lessonId, slide, refresh }: { lessonId: string; slide: Segment; refresh: () => Promise<void> }) {
  const audio = slide.audio!;
  const [cues, setCues] = useState<SubtitleCue[]>(audio.cues ?? []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const change = (index: number, patch: Partial<SubtitleCue>) => setCues(cues.map((cue, i) => i === index ? { ...cue, ...patch } : cue));
  async function save() {
    setBusy(true); setMessage('');
    try { await api.saveSlideSubtitles(lessonId, slide.id!, audio.id, cues); await refresh(); setMessage('Đã lưu phụ đề.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Không lưu được phụ đề'); }
    finally { setBusy(false); }
  }
  return <details className="narration-captions mt-16">
    <summary>Chỉnh phụ đề theo bản thu</summary>
    <p className="small mt-8">Nghe bản thu phía trên, nhập mốc theo giây tính từ đầu slide.</p>
    {cues.map((cue, index) => <div className="narration-cue" key={index}>
      <label className="field">Bắt đầu<input className="input" type="number" min="0" max={audio.durationSec} step="0.001" value={cue.start} onChange={(e) => change(index, { start: Number(e.target.value) })} /></label>
      <label className="field">Kết thúc<input className="input" type="number" min="0" max={audio.durationSec} step="0.001" value={cue.end} onChange={(e) => change(index, { end: Number(e.target.value) })} /></label>
      <label className="field narration-cue-text">Nội dung<textarea className="textarea" maxLength={350} value={cue.text} onChange={(e) => change(index, { text: e.target.value })} /></label>
      <button className="btn sm ghost danger" onClick={() => setCues(cues.filter((_, i) => index !== i))}>Xóa đoạn {index + 1}</button>
    </div>)}
    <div className="actions mt-8"><button className="btn sm" onClick={() => setCues([...cues, { start: cues.at(-1)?.end ?? 0, end: audio.durationSec, text: '' }])}>Thêm đoạn</button><button className="btn sm primary" disabled={busy} onClick={() => void save()}>{busy ? 'Đang lưu…' : 'Lưu phụ đề'}</button></div>
    {message && <p className="note mt-8" role="status">{message}</p>}
  </details>;
}
