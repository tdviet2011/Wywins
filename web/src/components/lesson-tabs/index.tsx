/**
 * KHUNG TAB DƯỚI TRÌNH PHÁT: mỗi tính năng của buổi học (Hỏi đáp, Sơ đồ kiến thức, Thăm dò...) là một tab.
 * Thêm tab mới: tạo file trong thư mục này rồi thêm MỘT dòng vào mảng TABS bên dưới.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { pollTab } from './PollTab';
import type { Course, Lesson, Segment, User } from '@/types/domain';
import { ConceptTab } from './ConceptTab';
import { subtitleTab } from './SubtitleTab';
import { notesTab } from './NotesTab';
import { cardsTab } from './CardsTab';
import { faqTab } from './FaqTab';
import { TAB_EVENT } from './draft';

/** Dữ liệu trình phát truyền xuống mỗi tab. */
export interface LessonTabProps {
  course: Course;
  lesson: Lesson;
  user: User | null;
  learner: boolean;
  /** Giây đang xem. */
  t: number;
  /** Tua tới giây x. */
  seek: (x: number) => void;
  /** Các slide với mốc thời gian đã khớp bản thu thật (dùng khi tua tới một slide). */
  segs?: Segment[];
}

export interface LessonTab {
  id: string;
  label: string;
  /** Ẩn tab khi trả về false (ví dụ chỉ cho học viên). */
  show?: (p: LessonTabProps) => boolean;
  render: (p: LessonTabProps) => ReactNode;
}

/** Danh sách tab. Tab "Hỏi đáp" do Player tự truyền vào qua prop `first`. */
const TABS: LessonTab[] = [
  // CÁC TAB TÍNH NĂNG: mỗi tính năng thêm một dòng ở đây.
  { id: 'so-do', label: 'Sơ đồ kiến thức', render: (p) => <ConceptTab {...p} /> },
  pollTab, // Thăm dò nhanh (tn2-tham-do)
  subtitleTab, // Phụ đề bấm để tua (2026-11-28)
  notesTab, // Ghi chú cá nhân của học viên
  cardsTab, // Flashcards cá nhân của học viên
  faqTab, // FAQ ẩn danh do giảng viên biên soạn
];

export function LessonTabs({ first, ...p }: LessonTabProps & { first: LessonTab }) {
  const tabs = [first, ...TABS].filter((x) => !x.show || x.show(p));
  // ?tab=<id> trên URL (ví dụ từ thông báo) mở thẳng tab đó.
  const [params] = useSearchParams();
  const want = params.get('tab');
  const [on, setOn] = useState(want && tabs.some((x) => x.id === want) ? want : tabs[0].id);
  useEffect(() => { if (want && tabs.some((x) => x.id === want)) setOn(want); }, [want]); // eslint-disable-line react-hooks/exhaustive-deps
  // Các tab khác (ví dụ nút "Ghi chú" ở một dòng phụ đề) yêu cầu mở tab bằng sự kiện này.
  useEffect(() => { const h = (e: Event) => setOn((e as CustomEvent<string>).detail); window.addEventListener(TAB_EVENT, h); return () => window.removeEventListener(TAB_EVENT, h); }, []);
  const cur = tabs.find((x) => x.id === on) ?? tabs[0];
  return (
    <div className="card lesson-tabs">
      <div className="tabs" role="tablist">
        {tabs.map((x) => <button key={x.id} role="tab" aria-selected={x.id === cur.id} className={x.id === cur.id ? 'on' : ''} onClick={() => setOn(x.id)}>{x.label}</button>)}
      </div>
      <div role="tabpanel">{cur.render(p)}</div>
    </div>
  );
}
