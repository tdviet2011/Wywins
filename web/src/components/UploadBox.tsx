// Khung kéo thả hoặc chọn tệp để tải lên (PDF, Word, PowerPoint).
import { useRef, useState } from 'react';
import { UploadCloud } from 'lucide-react';

/** Vùng kéo thả / chọn tệp. Gọi onFiles với các tệp hợp lệ (PDF, Word, PowerPoint). */
export function UploadBox({ onFiles, disabled, compact }: { onFiles: (f: File[]) => void | Promise<void>; disabled?: boolean; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const ok = (fs: FileList | null) => { const a = Array.from(fs ?? []); if (a.length) void onFiles(a); };
  return (
    <div className={`dropzone ${over ? 'over' : ''}`} style={compact ? { padding: 18 } : undefined}
      onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (!disabled) ok(e.dataTransfer.files); }}>
      <div className="flex center gap-12" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
        <UploadCloud size={22} />
        <span>Kéo thả tệp vào đây, hoặc</span>
        <button type="button" className="btn sm" disabled={disabled} onClick={() => input.current?.click()}>Chọn tệp từ máy</button>
      </div>
      <div className="small muted mt-8">PDF, Word (.docx), PowerPoint (.pptx)</div>
      <input ref={input} type="file" multiple accept=".pdf,.docx,.pptx" hidden onChange={(e) => { ok(e.target.files); e.target.value = ''; }} />
    </div>
  );
}
