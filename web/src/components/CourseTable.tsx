// Bảng và thẻ danh sách khóa học, kèm tiến độ (số buổi đã duyệt / tổng số buổi).
import { Link } from 'react-router-dom';
import { ArrowRight, Clock } from 'lucide-react';
import type { Course } from '@/types/domain';
import { CourseBadge } from './ui';
import { STEPS, StepRail, stepIndex } from './CourseStepper';
import { Ring } from './Tech';
import { fmtDate } from '@/services/store/AppStore';

export const courseProgress = (c: Course) => c.lessons.filter((l) => ['da-duyet', 'co-video', 'da-dang'].includes(l.state)).length;
const stepLabel = (c: Course) => (c.status === 'da-xuat-ban' ? 'Đã xuất bản' : STEPS[stepIndex(c.step)].label);

export function CourseTable({ courses, compact }: { courses: Course[]; compact?: boolean }) {
  return (
    <div className="tp-tablewrap table-viewport" role="region" aria-label="Danh sách khóa học" tabIndex={0}>
    <table className={`table course-table ${compact ? 'compact' : ''}`}>
      <thead><tr><th>Khóa học / quy trình</th><th>Buổi đã duyệt</th><th>Trạng thái</th>{!compact && <th>Cập nhật</th>}<th><span className="sr-only">Thao tác</span></th></tr></thead>
      <tbody>
        {courses.map((c) => {
          const done = courseProgress(c);
          return (
            <tr key={c.id}>
              <td><Link to={`/khoa-hoc/${c.id}`} className="row-title">{c.title}</Link><div className="row-sub"><span className="tp-code">{c.code}</span> {c.weeks} buổi{c.audience ? ` · ${c.audience}` : ''}</div><div className="course-workflow"><StepRail course={c} /><span className="small muted">{stepLabel(c)}</span></div></td>
              <td><div className="tp-mono small">{done}/{c.lessons.length}</div><div className="tp-bar mt-8"><i style={{ width: `${c.lessons.length ? (done / c.lessons.length) * 100 : 0}%` }} /></div></td>
              <td><CourseBadge s={c.status} /></td>
              {!compact && <td className="tp-mono small muted">{fmtDate(c.updatedAt)}</td>}
              <td className="right"><Link to={`/khoa-hoc/${c.id}`} className="btn sm" aria-label={`Mở khóa học ${c.title}`}>Mở</Link></td>
            </tr>
          );
        })}
      </tbody>
    </table>
    </div>
  );
}

/** Lưới thẻ khóa học: dải màu theo trạng thái, vòng tiến độ, hàng chấm quy trình. */
export function CourseCards({ courses }: { courses: Course[] }) {
  return (
    <div className="tp-cards">
      {courses.map((c) => {
        const done = courseProgress(c);
        const pct = c.lessons.length ? (done / c.lessons.length) * 100 : 0;
        return (
          <Link key={c.id} to={`/khoa-hoc/${c.id}`} className={`tp-course st-${c.status}`}>
            <div className="tp-course-top">
              <span className="tp-code">{c.code}</span>
              <CourseBadge s={c.status} />
            </div>
            <div className="tp-course-main">
              <div className="tp-course-text">
                <h3>{c.title}</h3>
                <p>{c.audience || `${c.weeks} buổi học`}</p>
              </div>
              <Ring value={pct} size={58}>{done}/{c.lessons.length}</Ring>
            </div>
            <StepRail course={c} />
            <div className="tp-course-foot">
              <span className="small muted"><Clock size={12} /> {stepLabel(c)} · <span className="tp-mono">{fmtDate(c.updatedAt)}</span></span>
              <span className="tp-go">Mở<ArrowRight size={14} /></span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
