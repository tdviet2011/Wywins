import { useState } from 'react';
import { Chibi } from '@/components/ui';
import { SlideBody } from '@/components/SlideBody';
import { api } from '@/services/api';
import type { Lesson, Segment, SlideAvatar } from '@/types/domain';

const corners = { 'top-left': 'Trên trái', 'top-right': 'Trên phải', 'bottom-left': 'Dưới trái', 'bottom-right': 'Dưới phải' } as const;

export function SlideAvatarEditor({ lesson, slide, refresh }: { lesson: Lesson; slide: Segment; refresh: () => Promise<void> }) {
  const [settings, setSettings] = useState<SlideAvatar>(slide.avatar ?? { enabled: lesson.avatarId !== 'khong', theme: 'chibi', corner: 'bottom-right', size: 'vua' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function save(all: boolean) {
    setBusy(true); setMessage('');
    try {
      await api.patchLesson(lesson.id, { segments: lesson.segments.map((item) => all || item.id === slide.id ? { ...item, avatar: settings } : item) });
      await refresh(); setMessage('Đã lưu hình tượng giảng viên.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Không lưu được hình tượng'); }
    finally { setBusy(false); }
  }
  return <details className="narration-captions mt-16"><summary>Tùy chỉnh hình tượng giảng viên</summary>
    <div className={`narration-preview avatar-preview mt-12 ${settings.enabled ? 'with-avatar avatar-' + settings.corner : ''}`}>
      <SlideBody seg={slide} compact />
      {settings.enabled && <div className="avatar-preview-image"><Chibi theme={settings.theme} size={settings.size === 'nho' ? 55 : settings.size === 'lon' ? 90 : 72} /></div>}
    </div>
    <div className="stack mt-12">
      <label className="check"><input type="checkbox" checked={settings.enabled} onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })} />Hiện hình tượng</label>
      {settings.enabled && <div className="grid half"><label className="field">Mẫu<select className="select" value={settings.theme} onChange={(e) => setSettings({ ...settings, theme: e.target.value as SlideAvatar['theme'] })}><option value="chibi">Chibi</option><option value="giang-duong">Chibi giảng đường</option></select></label><label className="field">Vị trí<select className="select" value={settings.corner} onChange={(e) => setSettings({ ...settings, corner: e.target.value as SlideAvatar['corner'] })}>{Object.entries(corners).map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label><label className="field">Kích thước<select className="select" value={settings.size} onChange={(e) => setSettings({ ...settings, size: e.target.value as SlideAvatar['size'] })}><option value="nho">Nhỏ</option><option value="vua">Vừa</option><option value="lon">Lớn</option></select></label></div>}
      <div className="actions"><button className="btn sm" disabled={busy} onClick={() => void save(false)}>Lưu cho slide này</button><button className="btn sm" disabled={busy} onClick={() => void save(true)}>Lưu cho toàn buổi</button></div>
      {message && <p className="note" role="status">{message}</p>}
    </div>
  </details>;
}
