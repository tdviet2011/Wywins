/**
 * TAB "PHỤ ĐỀ" dưới trình phát: danh sách các đoạn lời giảng theo mốc thời gian. Bấm vào đoạn nào thì video tua tới đoạn đó.
 * Đoạn đang phát được tô sáng và tự cuộn tới. Học viên có thêm nút tạo ghi chú / flashcard từ đoạn đang xem.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { NotebookPen, Layers } from 'lucide-react';
import type { LessonTab, LessonTabProps } from './index';
import { fmtTime } from '@/services/store/AppStore';
import { sendDraft } from './draft';
import type { SubtitleCue } from '@/types/domain';

type SubtitleRow = SubtitleCue & { title: string; slideId?: string; offset: number; actual: boolean; index: number; cueIndex?: number };

function SubtitleList({ lesson, segs, t, seek, learner }: LessonTabProps) {
  const slides = segs ?? lesson.segments;
  const [query, setQuery] = useState('');
  const [follow, setFollow] = useState(true);
  const list = useMemo(() => slides.flatMap<SubtitleRow>((s, index) => {
    const cues = s.audio?.cues;
    if (cues?.length) return cues.map((cue, cueIndex) => ({ ...cue, start: s.start + cue.start, end: s.start + cue.end, title: s.slideTitle, slideId: s.id, offset: cue.start, actual: true, index, cueIndex }));
    return [{ start: s.start, end: s.end, title: s.slideTitle, text: s.transcript || s.bullets.join('. '), slideId: s.id, offset: 0, actual: false, index, cueIndex: undefined }];
  }), [slides]);
  const shown = list.filter((item) => `${item.title} ${item.text}`.toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')));
  const active = shown.findIndex((s) => t >= s.start && t < s.end);
  const box = useRef<HTMLDivElement>(null);
  // chỉ cuộn trong khung phụ đề (không cuộn cả trang) khi đoạn đang phát đổi
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('.sub-row.on'); const b = box.current;
    if (follow && !query.trim() && el && b && active >= 0) b.scrollTo({ top: el.offsetTop - 8, behavior: 'smooth' });
  }, [active, follow, query]);
  if (list.length === 0) return <div className="card-body muted">Buổi này chưa có nội dung.</div>;
  return (
    <>
      <div className="toolbar"><input className="input grow" type="search" placeholder="Tìm trong lời giảng" aria-label="Tìm trong lời giảng" value={query} onChange={(e) => setQuery(e.target.value)} /><label className="check"><input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />Tự cuộn theo bài</label></div>
      <div className="sub-list" ref={box}>
        {!shown.length && <p className="card-body">Không tìm thấy đoạn khớp từ khóa.</p>}
        {shown.map((s, i) => (
            <div key={`${s.index}-${s.start}`} className={`sub-row ${i === active ? 'on' : ''}`}>
              <button className="sub-main" onClick={() => seek(s.start)} aria-current={i === active ? 'true' : undefined} aria-label={`Tua tới ${fmtTime(s.start)}: ${s.title}`}>
                <span className="ts">{fmtTime(s.start)}</span>
                <span className="sub-text"><b>{s.title}</b>{!s.actual && <span className="small muted">Kịch bản theo slide</span>}<span>{s.text}</span></span>
              </button>
              {learner && (
                <span className="sub-act">
                  <button className="btn sm ghost" title="Ghi chú tại đoạn này" onClick={() => sendDraft('ghi-chu', { kind: 'note', atSec: Math.floor(s.start), text: s.text.slice(0, 1200), slideId: s.slideId, offset: s.offset })}><NotebookPen size={13} />Ghi chú</button>
                  <button className="btn sm ghost" title="Tạo flashcard từ đoạn này" onClick={() => sendDraft('flashcards', { kind: 'card', atSec: Math.floor(s.start), text: s.title, back: s.text.slice(0, 400), slideId: s.slideId, offset: s.offset, cueIndex: s.cueIndex })}><Layers size={13} />Flashcard</button>
                </span>
              )}
            </div>
        ))}
      </div>
    </>
  );
}

export const subtitleTab: LessonTab = { id: 'phu-de', label: 'Phụ đề', render: (p) => <SubtitleList {...p} /> };
