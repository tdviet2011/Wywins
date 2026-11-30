// Thanh 7 bước soạn khóa học (Tài liệu → Lộ trình → Soạn bài → Kiểm tra → Duyệt → Thu âm → Xuất bản).
import { Link } from 'react-router-dom';
import { useEffect, useRef } from 'react';
import { Check, FileUp, ListChecks, PenLine, ShieldCheck, BadgeCheck, Mic, Rocket, type LucideIcon } from 'lucide-react';
import type { Course, PipelineStep } from '@/types/domain';

/** Các bước của luồng A (v4): tải tài liệu → xuất bản. */
export const STEPS: { key: PipelineStep; label: string; path: string; icon: LucideIcon }[] = [
  { key: 'tai-lieu', label: 'Tài liệu', path: 'tai-lieu', icon: FileUp },
  { key: 'duyet-1', label: 'Lộ trình', path: 'duyet-1', icon: ListChecks },
  { key: 'soan-thao', label: 'Soạn bài', path: 'soan-thao', icon: PenLine },
  { key: 'kiem-tra', label: 'Kiểm tra', path: 'kiem-tra', icon: ShieldCheck },
  { key: 'duyet-2', label: 'Duyệt', path: 'duyet-2', icon: BadgeCheck },
  { key: 'thu-am', label: 'Thu âm', path: 'thu-am', icon: Mic },
  { key: 'xuat-ban', label: 'Xuất bản', path: 'xuat-ban', icon: Rocket },
];
// Bước cũ "ai-xu-ly" trong dữ liệu mẫu được coi như bước tài liệu.
export const stepIndex = (step: string) => Math.max(0, STEPS.findIndex((s) => s.key === (step === 'ai-xu-ly' ? 'tai-lieu' : step)));

export function CourseStepper({ course, active }: { course: Course; active: PipelineStep | null }) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = nav.current;
    if (!el) return;
    const showCurrent = () => {
      const current = el.querySelector<HTMLElement>('[aria-current="step"]');
      if (current && el.scrollWidth > el.clientWidth) el.scrollLeft += current.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - current.clientWidth) / 2;
    };
    const observer = new ResizeObserver(showCurrent);
    observer.observe(el);
    return () => observer.disconnect();
  }, [active, course.step]);
  const reached = course.status === 'da-xuat-ban' ? STEPS.length : stepIndex(course.step);
  return (
    <nav ref={nav} className="tp-steps" aria-label="Các bước soạn khóa học">
      {STEPS.map((s, i) => {
        const cur = s.key === active || (active === null && i === reached && course.status !== 'da-xuat-ban');
        const done = i < reached && !cur;
        const Icon = s.icon;
        return (
          <Link key={s.key} to={`/khoa-hoc/${course.id}/${s.path}`} aria-current={cur ? 'step' : undefined} aria-label={`${i + 1}. ${s.label}${cur ? ', bước hiện tại' : done ? ', đã hoàn thành' : ', chưa hoàn thành'}`} className={`tp-step ${cur ? 'current' : done ? 'done' : ''}`}>
            <span className="tp-step-dot">{done ? <Check size={15} strokeWidth={3} /> : <Icon size={15} />}</span>
            <span className="tp-step-label"><i className="tp-mono">{String(i + 1).padStart(2, '0')}</i>{s.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Hàng chấm nhỏ cho thấy khóa học đang ở bước nào (dùng trong danh sách). */
export function StepRail({ course }: { course: Course }) {
  const reached = course.status === 'da-xuat-ban' ? STEPS.length : stepIndex(course.step);
  return (
    <div className="tp-rail" title={course.status === 'da-xuat-ban' ? 'Đã xuất bản' : `Đang ở bước: ${STEPS[reached]?.label}`}>
      {STEPS.map((s, i) => <span key={s.key} className={`tp-rail-dot ${i < reached ? 'done' : i === reached ? 'current' : ''}`} />)}
    </div>
  );
}
