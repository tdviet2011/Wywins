// BƯỚC 7 - Xuất bản: đăng các buổi đã duyệt cho học viên (mỗi buổi nhận một ID clip), đăng thêm buổi mới duyệt, hoặc hủy xuất bản.
import { Link } from 'react-router-dom';
import { Check, Minus, PlayCircle } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card } from '@/components/ui';
import { CourseStepper } from '@/components/CourseStepper';
import { withCourse } from '@/lib/withCourse';
import { checkQuality } from '@/lib/lesson';
import { fmtTime, useApp } from '@/services/store/AppStore';
import { api } from '@/services/api';
import type { Course } from '@/types/domain';

const APPROVED = ['da-duyet', 'co-video', 'da-dang'];
const Yes = () => <Check size={16} color="var(--accent-strong)" />;
const No = () => <Minus size={16} color="var(--text-3)" />;

function Inner({ course }: { course: Course }) {
  const { refresh } = useApp();
  const ready = course.lessons.filter((l) => APPROVED.includes(l.state) && l.segments.length > 0);
  const published = course.status === 'da-xuat-ban';
  const warn = checkQuality(course).warnings.filter((w) => w.level !== 'thap').length;
  const firstLive = course.lessons.find((l) => l.isLive);
  const waiting = ready.filter((l) => l.state !== 'da-dang'); // đã duyệt sau khi khóa xuất bản (buổi mới, hoặc buổi đã sửa và duyệt lại): học viên chưa thấy bản này
  return (
    <PageFrame crumbs={[{ label: 'Khóa học', to: '/khoa-hoc' }, { label: course.code, to: `/khoa-hoc/${course.id}` }, { label: 'Xuất bản' }]}>
      <PageHead title="Xuất bản" lead="Học viên chỉ thấy các buổi đã duyệt. Bạn có thể hủy xuất bản và sửa lại bất cứ lúc nào." />
      <CourseStepper course={course} active="xuat-ban" />
      <div className="grid two">
        <Card title="Các buổi sẽ được đăng" sub={`${ready.length}/${course.lessons.length} buổi sẵn sàng`} flush>
          <table className="table">
            <thead><tr><th>Buổi</th><th>Đã duyệt</th><th>Có bản thu</th><th>Thời lượng</th><th>ID clip</th></tr></thead>
            <tbody>{course.lessons.map((l) => (
              <tr key={l.id}>
                <td><Link className="row-title" to={`/khoa-hoc/${course.id}/soan-thao?b=${l.id}`}>Buổi {l.week}. {l.title}</Link></td>
                <td>{APPROVED.includes(l.state) ? <Yes /> : <No />}</td>
                <td>{l.hasAudio ? <Yes /> : <No />}</td>
                <td className="mono">{l.segments.length ? fmtTime(l.durationSec) : '—'}</td>
                <td className="mono small">{l.clipId ?? '—'}</td>
              </tr>))}</tbody>
          </table>
        </Card>
        <Card title={published ? 'Đã xuất bản' : 'Sẵn sàng xuất bản?'}>
          {published ? (
            <>
              <p className="muted">Học viên đã thấy {course.lessons.filter((l) => l.isLive).length} buổi.</p>
              <div className="flex gap-8 mt-16 wrap">
                {firstLive && <Link to={`/hoc/${course.id}/${firstLive.id}`} className="btn primary"><PlayCircle size={16} />Xem như học viên</Link>}
                <button className="btn" onClick={async () => { await api.unpublish(course.id); await refresh(); }}>Hủy xuất bản</button>
              </div>
              {waiting.length > 0 && <button className="btn primary mt-16" style={{ width: '100%' }} onClick={async () => { await api.publish(course.id); await refresh(); }}>Đăng {waiting.length} buổi mới duyệt</button>}
            </>
          ) : (
            <>
              <dl className="kv"><dt>Buổi đã duyệt</dt><dd className="mono">{ready.length}</dd><dt>Cảnh báo chất lượng</dt><dd>{warn === 0 ? 'Không có' : `${warn} điểm (xem ở bước Kiểm tra)`}</dd></dl>
              <button className="btn primary mt-16" style={{ width: '100%' }} disabled={ready.length === 0} onClick={async () => { await api.publish(course.id); await refresh(); }}>Xuất bản {ready.length} buổi</button>
              {ready.length === 0 && <p className="small muted mt-8">Cần duyệt ít nhất một buổi ở bước Duyệt.</p>}
            </>
          )}
        </Card>
      </div>
    </PageFrame>
  );
}
export default withCourse(Inner);
