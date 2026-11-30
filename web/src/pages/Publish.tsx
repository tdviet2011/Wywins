import { TableViewport } from '@/components/ui';
// BƯỚC 7 - Xuất bản: đăng các buổi đã duyệt cho học viên (mỗi buổi nhận một ID clip), đăng thêm buổi mới duyệt, hoặc hủy xuất bản.
import { Link } from 'react-router-dom';
import { useCallback, useState } from 'react';
import { Check, Minus, PlayCircle, ShieldCheck } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card } from '@/components/ui';
import { CourseStepper } from '@/components/CourseStepper';
import { withCourse } from '@/lib/withCourse';
import { checkQuality } from '@/lib/lesson';
import { fmtTime, useApp } from '@/services/store/AppStore';
import { api } from '@/services/api';
import { VideoExportPanel } from '@/components/VideoExportPanel';
import { AccessSettings } from '@/components/AccessTools';
import '@/styles/narration.css';
import type { Course } from '@/types/domain';

const APPROVED = ['da-duyet', 'co-video', 'da-dang'];
const Yes = () => <Check size={16} color="var(--accent-strong)" />;
const No = () => <Minus size={16} color="var(--text-3)" />;

function Inner({ course }: { course: Course }) {
  const { refresh } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [browserFallback, setBrowserFallback] = useState(true);
  const onVideoReady = useCallback(() => { void refresh(); }, [refresh]);
  const ready = course.lessons.filter((l) => APPROVED.includes(l.state) && l.segments.length > 0);
  const published = course.status === 'da-xuat-ban';
  const warn = checkQuality(course).warnings.filter((w) => w.level !== 'thap').length;
  const firstLive = course.lessons.find((l) => l.isLive);
  const waiting = ready.filter((l) => l.state !== 'da-dang' || l.mediaPending);
  const accessChosen = course.accessMode === 'cong-khai' || course.accessMode === 'theo-lop'; // bắt buộc chọn ai được xem trước khi đăng
  const publish = async () => {
    if (published && waiting.some((lesson) => lesson.isLive) && !window.confirm('Đăng bản mới và thông báo các phần đã cập nhật cho học viên?')) return;
    setBusy(true); setError('');
    try { await api.publish(course.id, (published ? waiting : ready).map((l) => l.id), browserFallback); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không xuất bản được bài giảng'); }
    finally { setBusy(false); }
  };
  return (
    <PageFrame crumbs={[{ label: 'Khóa học', to: '/khoa-hoc' }, { label: course.code, to: `/khoa-hoc/${course.id}` }, { label: 'Xuất bản' }]}>
      <PageHead title="Xuất bản" lead="Học viên chỉ thấy các buổi đã duyệt. Bạn có thể hủy xuất bản và sửa lại bất cứ lúc nào." />
      <CourseStepper course={course} active="xuat-ban" />
      <div className="grid two">
        <Card title="Các buổi sẽ được đăng" sub={`${ready.length}/${course.lessons.length} buổi sẵn sàng`} flush>
          <TableViewport><table className="table">
            <thead><tr><th>Buổi</th><th>Đã duyệt</th><th>Có bản thu</th><th>Thời lượng</th><th>ID clip</th></tr></thead>
            <tbody>{course.lessons.map((l) => (
              <tr key={l.id}>
                <td><Link className="row-title" to={`/khoa-hoc/${course.id}/soan-thao?b=${l.id}`}>Buổi {l.week}. {l.title}</Link></td>
                <td>{APPROVED.includes(l.state) ? <Yes /> : <No />}</td>
                <td>{l.segments.some((s) => s.audio) ? <span className="small">{l.segments.filter((s) => s.audio && !s.audio.stale).length}/{l.segments.length} slide</span> : l.hasAudio ? <Yes /> : <No />}</td>
                <td className="mono">{l.segments.length ? fmtTime(l.durationSec) : '—'}</td>
                <td className="mono small">{l.clipId ?? '—'}</td>
              </tr>))}</tbody>
          </table></TableViewport>
        </Card>
        <Card title={published ? 'Đã xuất bản' : 'Sẵn sàng xuất bản?'}>
          <label className="check mb-16"><input type="checkbox" checked={browserFallback} disabled={busy} onChange={(e) => setBrowserFallback(e.target.checked)} />Dùng giọng đọc miễn phí trên web cho slide chưa có bản thu phù hợp</label>
          <p className="small muted mb-16">Giọng đọc tùy máy và trình duyệt của học viên. Xuất MP4 vẫn cần tệp âm thanh cho từng slide.</p>
          {published ? (
            <>
              <p className="muted">Học viên đã thấy {course.lessons.filter((l) => l.isLive).length} buổi.</p>
              <div className="flex gap-8 mt-16 wrap">
                {firstLive && <Link to={`/hoc/${course.id}/${firstLive.id}`} className="btn primary"><PlayCircle size={16} />Xem như học viên</Link>}
                <button className="btn" onClick={async () => { await api.unpublish(course.id); await refresh(); }}>Hủy xuất bản</button>
              </div>
              {waiting.length > 0 && <button className="btn primary mt-16" style={{ width: '100%' }} disabled={busy || !accessChosen} onClick={() => void publish()}>Đăng {waiting.length} buổi mới hoặc cập nhật</button>}
            </>
          ) : (
            <>
              <dl className="kv"><dt>Buổi đã duyệt</dt><dd className="mono">{ready.length}</dd><dt>Cảnh báo chất lượng</dt><dd>{warn === 0 ? 'Không có' : `${warn} điểm (xem ở bước Kiểm tra)`}</dd></dl>
              <dl className="kv"><dt>Ai được xem</dt><dd>{course.accessMode === 'cong-khai' ? 'Công khai' : course.accessMode === 'theo-lop' ? `Theo lớp: ${(course.accessClasses ?? []).join(', ') || 'chưa chọn lớp'}` : <span style={{ color: 'var(--warn)' }}>Chưa chọn</span>}</dd></dl>
              <button className="btn primary mt-16" style={{ width: '100%' }} disabled={ready.length === 0 || busy || !accessChosen} onClick={() => void publish()}>Xuất bản {ready.length} buổi</button>
              {ready.length === 0 && <p className="small muted mt-8">Cần duyệt ít nhất một buổi ở bước Duyệt.</p>}
              {!accessChosen && <p className="small muted mt-8">Hãy chọn ai được xem khóa học ở khung "Quyền xem" trước khi xuất bản.</p>}
            </>
          )}
          {error && <p className="note err mt-12" role="alert">{error}</p>}
        </Card>
      </div>
      <Card title={<span className="flex gap-8 center"><ShieldCheck size={18} />Quyền xem bài giảng</span>} sub="Bắt buộc chọn trước khi xuất bản. Đổi được bất cứ lúc nào, không cần đăng lại."
        aside={<Link className="btn sm" to={`/khoa-hoc/${course.id}/quyen-truy-cap`}>Chỉnh quyền từng học viên</Link>}>
        <AccessSettings courseId={course.id} onSaved={() => { void refresh(); }} />
      </Card>
      <VideoExportPanel lessons={ready} courseId={course.id} onReady={onVideoReady} />
    </PageFrame>
  );
}
export default withCourse(Inner);
