import { useState } from 'react';
import { X } from 'lucide-react';
import { api } from '@/services/api';
import { resizeImage } from '@/lib/image';
import type { Segment } from '@/types/domain';

type ImageDraft = Pick<Segment, 'image' | 'imageSource' | 'imageRights'>;
type LibraryImage = ImageDraft & { title: string };

async function diagram(labels: string[], sequence: boolean) {
  await document.fonts.ready;
  const canvas = document.createElement('canvas'); canvas.width = 960; canvas.height = 420;
  const g = canvas.getContext('2d'); if (!g) throw new Error('Không vẽ được sơ đồ');
  g.fillStyle = '#0b1a30'; g.fillRect(0, 0, 960, 420);
  for (const [i, label] of labels.entries()) {
    const width = Math.floor(880 / labels.length) - 18, left = 42 + i * (width + 18);
    g.fillStyle = '#153557'; g.strokeStyle = '#22d3ee'; g.lineWidth = 2;
    g.beginPath(); g.roundRect(left, 112, width, 190, 16); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.font = '600 24px "Be Vietnam Pro", sans-serif'; g.textAlign = 'center';
    let line = '', row = 0;
    for (const word of label.split(/\s+/)) {
      const next = `${line} ${word}`.trim();
      if (line && g.measureText(next).width > width - 24) { g.fillText(line, left + width / 2, 155 + row++ * 29, width - 24); line = word; }
      else line = next;
    }
    if (line) g.fillText(line, left + width / 2, 155 + row * 29, width - 24);
    if (sequence && i < labels.length - 1) { g.fillStyle = '#22d3ee'; g.fillText('→', left + width + 9, 210); }
  }
  return canvas.toDataURL('image/jpeg', .87);
}

async function crop(url: string, scale: number, x: number, y: number) {
  const image = new Image(); image.src = url; await image.decode();
  const w = image.width / scale, h = image.height / scale;
  const factor = Math.min(1, 960 / Math.max(w, h));
  const canvas = document.createElement('canvas'); canvas.width = Math.round(w * factor); canvas.height = Math.round(h * factor);
  const g = canvas.getContext('2d'); if (!g) throw new Error('Không cắt được ảnh');
  g.drawImage(image, (image.width - w) * x / 100, (image.height - h) * y / 100, w, h, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', .85);
}

async function chart(input: string) {
  const rows = input.split('\n').filter((row) => row.trim()).map((row) => {
    const [label, raw, extra] = row.split(';').map((value) => value.trim());
    if (!label || !raw || extra !== undefined || !/^\d+(?:[.,]\d+)?$/.test(raw)) throw new Error('Mỗi dòng cần một nhãn và một số không âm, cách nhau bằng dấu chấm phẩy.');
    return { label: label.slice(0, 40), value: Number(raw.replace(',', '.')) };
  });
  if (rows.length < 2 || rows.length > 8 || rows.some((r) => !Number.isFinite(r.value))) throw new Error('Nhập từ 2 đến 8 dòng dữ liệu hợp lệ.');
  await document.fonts.ready;
  const canvas = document.createElement('canvas'); canvas.width = 960; canvas.height = rows.length * 64 + 52;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Không vẽ được biểu đồ');
  context.fillStyle = '#0b1a30'; context.fillRect(0, 0, canvas.width, canvas.height);
  context.font = '500 23px "Be Vietnam Pro", sans-serif'; context.textBaseline = 'middle';
  const max = Math.max(...rows.map((row) => row.value)) || 1;
  for (const [index, { label, value }] of rows.entries()) {
    const y = 42 + 64 * index;
    const width = 510 * (value / max);
    context.fillStyle = '#ffffff'; context.fillText(label, 26, y + 14, 250);
    context.fillStyle = '#22d3ee'; context.fillRect(300, y, width, 27);
    context.fillStyle = '#ffffff'; context.fillText(value.toLocaleString('vi-VN', { maximumFractionDigits: 12 }), width + 314, y + 14, 110);
  }
  return canvas.toDataURL('image/jpeg', .87);
}

export function SlideImageEditor({ slide, library, onChange, onClose }: { slide: Segment; library: LibraryImage[]; onChange: (image: ImageDraft) => void; onClose: () => void }) {
  const [mode, setMode] = useState<'local' | 'library' | 'ai' | 'chart'>('local');
  const [chartInput, setChartInput] = useState('');
  const [current, setCurrent] = useState<ImageDraft>({ image: slide.image, imageSource: slide.imageSource, imageRights: slide.imageRights });
  const [zoom, setZoom] = useState(1), [x, setX] = useState(50), [y, setY] = useState(50);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const [description, setDescription] = useState('');
  const setImage = (value: ImageDraft) => { setCurrent(value); setZoom(1); setX(50); setY(50); };
  async function attempt(fn: () => Promise<void>) {
    setWaiting(true); setError('');
    try { await fn(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không đọc được ảnh'); }
    finally { setWaiting(false); }
  }
  const canCrop = !!current.image?.startsWith('data:image/');
  return <div className="modal-back"><section className="modal" role="dialog" aria-modal="true" aria-label="Hình minh họa">
    <div className="modal-head"><h2>Hình minh họa</h2><button className="icon-btn" aria-label="Đóng" disabled={waiting} onClick={onClose}><X size={18} /></button></div>
    <div className="modal-body">
      <div className="actions">{([['local', 'Tải từ máy'], ['library', 'Ảnh đã dùng'], ['ai', 'Gemini gợi ý sơ đồ'], ['chart', 'Biểu đồ thanh']] as const).map(([id,label]) => <button className={`btn sm ${mode === id ? 'soft' : ''}`} disabled={waiting} key={id} onClick={() => { setMode(id); setDescription(''); }}>{label}</button>)}</div>
      {mode === 'local' && <input type="file" accept="image/*" aria-label="Chọn hình minh họa" disabled={waiting} onChange={(e) => { const file = e.currentTarget.files?.[0]; if (file) void attempt(async () => setImage({ image: await resizeImage(file), imageSource: file.name })); }} />}
      {mode === 'library' && <div className="illustration-library">{library.length ? library.map((item, index) => <button className="option" key={index} onClick={() => setImage(item)}><img src={item.image} alt="" /><span>{item.title}</span></button>) : <p>Khóa học chưa có ảnh để dùng lại.</p>}</div>}
      {mode === 'ai' && <div><button className="btn" disabled={waiting} onClick={() => void attempt(async () => {
        const result = await api.illustration({ title: slide.slideTitle, bullets: slide.bullets, transcript: slide.transcript });
        setImage({ image: await diagram(result.labels, result.sequence), imageSource: 'Sơ đồ đề xuất bởi Gemini' }); setDescription(result.description);
      })}>{waiting ? 'Đang chuẩn bị…' : 'Tạo hình xem trước'}</button>{description && <p className="small mt-8">{description}</p>}</div>}
      {mode === 'chart' && <div>
        <label className="field">Dữ liệu biểu đồ<textarea className="textarea" rows={4} maxLength={600} placeholder={'Nhóm A; 12\nNhóm B; 18,5'} value={chartInput} onChange={(e) => setChartInput(e.target.value)} /></label>
        <button className="btn" disabled={waiting || !chartInput.trim()} onClick={() => void attempt(async () => setImage({ image: await chart(chartInput), imageSource: 'Số liệu do giảng viên nhập' }))}>Xem biểu đồ</button>
      </div>}
      {current.image && <div className="illustration-preview"><img src={current.image} alt="Hình minh họa đang chọn" style={{ transform: `scale(${zoom})`, transformOrigin: `${x}% ${y}%` }} onError={() => setError('Ảnh này không tải được. Hãy chọn ảnh khác.')} /></div>}
      {canCrop && <div className="grid half"><label className="field">Cắt ảnh · độ phóng {zoom}×<input type="range" min="1" max="3" step="0.05" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} /></label>{zoom > 1 && <><label className="field">Vị trí ngang<input type="range" min="0" max="100" value={x} onChange={(e) => setX(Number(e.target.value))} /></label><label className="field">Vị trí dọc<input type="range" min="0" max="100" value={y} onChange={(e) => setY(Number(e.target.value))} /></label></>}</div>}
      {current.image && <><label className="field">Nguồn ảnh<input className="input" value={current.imageSource ?? ''} maxLength={240} onChange={(e) => setCurrent({ ...current, imageSource: e.target.value })} /></label><label className="field">Quyền sử dụng<input className="input" value={current.imageRights ?? ''} maxLength={240} onChange={(e) => setCurrent({ ...current, imageRights: e.target.value })} /></label></>}
      {error && <p className="note err" role="alert">{error}</p>}
    </div>
    <div className="modal-foot"><button className="btn" disabled={waiting} onClick={onClose}>Hủy</button><button className="btn primary" disabled={waiting || !current.image} onClick={() => void attempt(async () => {
      const image = current.image && zoom > 1 ? await crop(current.image, zoom, x, y) : current.image;
      onChange({ ...current, image }); onClose();
    })}>Chèn vào slide</button></div>
  </section></div>;
}
