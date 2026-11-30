// THÔNG BÁO CẬP NHẬT HỌC LIỆU ở trình phát: khi URL có &sua=1 hoặc buổi có lần cập nhật học viên chưa xem,
// hiện khung liệt kê slide / câu hỏi đã sửa; bấm từng mục để tua tới slide đó. Slide đã sửa có nhãn "Đã cập nhật".
// Dữ liệu lấy từ /api/lessons/:id/live-changes (server ghi lúc giảng viên đăng lại bản mới).
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BellRing, X } from 'lucide-react';
import { reviseApi, type LiveChange, type LiveChangeItem } from '@/services/api-revise';
import '@/styles/revise.css';

const SEEN = (lid: string) => `mooc-cap-nhat-da-xem:${lid}`;
const readSeen = (lid: string) => { try { return Number(localStorage.getItem(SEEN(lid)) ?? 0); } catch { return 0; } };
const writeSeen = (lid: string, id: number) => { try { localStorage.setItem(SEEN(lid), String(id)); } catch { /* bỏ qua */ } };

export interface LiveUpdateData { latest: LiveChange | null; updated: Set<number> }

/** Lần cập nhật gần nhất của buổi + tập chỉ số slide (từ 0) đã sửa hoặc thêm ở lần đó. */
export function useLiveChanges(lessonId: string): LiveUpdateData {
  const [latest, setLatest] = useState<LiveChange | null>(null);
  useEffect(() => { reviseApi.liveChanges(lessonId).then((r) => setLatest(r[0] ?? null)).catch(() => setLatest(null)); }, [lessonId]);
  const updated = useMemo(() => new Set((latest?.changes ?? []).filter((c) => c.type === 'slide' && c.action !== 'bot').map((c) => c.index - 1)), [latest]);
  return { latest, updated };
}

/** Nhãn nhỏ trên slide đã được sửa ở lần đăng lại gần nhất. */
export function UpdatedTag({ data, index }: { data: LiveUpdateData; index: number }) {
  return data.updated.has(index) ? <span className="badge info lu-tag">Đã cập nhật</span> : null;
}

const ACTION: Record<LiveChangeItem['action'], string> = { sua: 'Đã sửa', them: 'Thêm', bot: 'Bỏ' };
const FIELD: Record<string, string> = { slideTitle: 'tiêu đề', bullets: 'nội dung slide', transcript: 'lời giảng', layout: 'bố cục', imageShare: 'vùng ảnh', image: 'hình minh họa', avatar: 'avatar', audio: 'âm thanh', captions: 'phụ đề' };

function describe(c: LiveChangeItem) {
  if (c.type === 'title') return `Đổi tên buổi: ${c.title}`;
  if (c.type === 'map') return `${c.action === 'sua' ? 'Cập nhật' : ACTION[c.action]} sơ đồ kiến thức`;
  if (c.type === 'quiz') return `${ACTION[c.action]} câu hỏi ${c.index}: ${c.title}`;
  const what = c.action === 'sua' && c.fields?.length ? ` (${c.fields.map((f) => FIELD[f] ?? f).join(', ')})` : '';
  return `${ACTION[c.action]} slide ${String(c.index).padStart(2, '0')}: ${c.title}${what}`;
}

/** Khung "Thông báo cập nhật học liệu". segs: các slide đang phát (mốc đã khớp bản thu), seek: tua trình phát. */
export function LiveUpdatesPanel({ lessonId, data, segs, seek }: { lessonId: string; data: LiveUpdateData; segs: { start: number }[]; seek: (t: number) => void }) {
  const [params, setParams] = useSearchParams();
  const fromLink = params.get('sua') === '1';
  const [closed, setClosed] = useState(false);
  const latest = data.latest;
  // "chưa xem" tính một lần lúc tải xong, để khung không biến mất ngay khi vừa ghi là đã xem
  const unseen = useMemo(() => !!latest && latest.id > readSeen(lessonId), [latest, lessonId]);
  const show = !!latest && !closed && (fromLink || unseen);
  const first = latest?.changes.find((c) => c.type === 'slide' && c.action !== 'bot');
  const firstStart = first ? segs[first.index - 1]?.start : undefined;

  // Mở từ thông báo (&sua=1): tua tới slide sửa đầu tiên theo chỉ số slide (đúng cả khi bản thu làm mốc giây giãn ra).
  useEffect(() => { if (fromLink && firstStart !== undefined) seek(firstStart); }, [fromLink, firstStart]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (show && latest) writeSeen(lessonId, latest.id); }, [show, latest, lessonId]);
  if (!show || !latest) return null;

  return (
    <div className="lu-box" role="region" aria-label="Thông báo cập nhật học liệu">
      <div className="lu-head"><BellRing size={16} color="var(--info)" />Thông báo cập nhật học liệu<span className="small muted" style={{ fontWeight: 400 }}>· {latest.at}</span>
        <button className="icon-btn" title="Đóng" onClick={() => setClosed(true)}><X size={15} /></button></div>
      <div className="small muted mt-8">{latest.summary}. Bấm từng mục để tua tới phần đã cập nhật.</div>
      <ul className="lu-list">
        {latest.changes.map((c, k) => {
          const s = c.type === 'slide' && c.action !== 'bot' ? segs[c.index - 1] : undefined;
          // mục sơ đồ: bấm thì mở tab "Sơ đồ kiến thức" (tab đọc ?tab=so-do)
          const toMap = c.type === 'map' && c.action !== 'bot' ? () => setParams((p) => { p.set('tab', 'so-do'); return p; }, { replace: true }) : undefined;
          return <li key={k}><button disabled={!s && !toMap} onClick={() => (s ? seek(s.start) : toMap?.())}><span className={`badge ${c.action === 'bot' ? '' : 'info'}`}>{c.type === 'quiz' ? 'Câu hỏi' : c.type === 'title' ? 'Buổi' : c.type === 'map' ? 'Sơ đồ' : 'Slide'}</span>{describe(c)}</button></li>;
        })}
      </ul>
    </div>
  );
}
