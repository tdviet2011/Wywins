import { TableViewport } from '@/components/ui';
// Trang tổng quan một khóa học: thanh 7 bước, danh sách buổi (trạng thái, thời lượng, bản thu), tài liệu gốc.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mic, Pencil, PlayCircle, Trash2, Check, FileDiff, ShieldCheck } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { Card, Empty, CourseBadge, LessonBadge } from '@/components/ui';
import { Hero } from '@/components/Tech';
import { CourseStepper, STEPS, stepIndex } from '@/components/CourseStepper';
import { DocTable } from '@/components/DocTable';
import { withCourse } from '@/lib/withCourse';
import { useApp, fmtTime } from '@/services/store/AppStore';
import { api } from '@/services/api';
import type { Course } from '@/types/domain';

function Inner({ course }: { course: Course }) {
  const { refresh } = useApp();
  const nav = useNavigate();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ code: course.code, title: course.title, audience: course.audience });
  const published = course.status === 'da-xuat-ban';
  const cur = STEPS[stepIndex(course.step)];

  return (
    <PageFrame crumbs={[{ label: 'Khóa học', to: '/khoa-hoc' }, { label: course.code }]}>
      <Hero art={false} eyebrow={`Khóa học · ${course.code}`} title={course.title} lead={<span className="flex center gap-8 wrap"><CourseBadge s={course.status} /><span>{course.code} · {course.weeks} buổi{course.audience ? ` · ${course.audience}` : ''}</span></span>}
        actions={<>
          {!published && <Link to={`/khoa-hoc/${course.id}/${cur.path}`} className="btn primary">Tiếp tục: {cur.label}</Link>}
          {published && <><Link to={`/hoc/${course.id}/${course.lessons.find((l) => l.isLive)?.id ?? ''}`} className="btn primary"><PlayCircle size={16} />Xem như học viên</Link><button className="btn" onClick={async () => { await api.unpublish(course.id); await refresh(); }}>Hủy xuất bản</button></>}
          <Link to={`/khoa-hoc/${course.id}/quyen-truy-cap`} className="btn" title="Ai được xem khóa học: công khai hoặc theo lớp, thêm riêng, chặn"><ShieldCheck size={15} />Quyền truy cập{course.accessMode === 'cong-khai' ? ' · Công khai' : course.accessMode === 'theo-lop' ? ' · Theo lớp' : ''}</Link>
          <button className="btn" onClick={() => setEdit((e) => !e)}><Pencil size={15} />Sửa thông tin</button>
          <button className="btn danger" aria-label="Xóa khóa học" title="Xóa khóa học" onClick={async () => { if (window.confirm(`Xóa khóa "${course.title}" cùng mọi buổi học và câu hỏi?`)) { await api.deleteCourse(course.id); await refresh(); nav('/khoa-hoc'); } }}><Trash2 size={15} /></button>
        </>} />
      {edit && (
        <div className="mb-16"><Card title="Thông tin khóa học">
          <div className="grid half" style={{ gap: 16 }}>
            <div className="field"><label>Mã học phần</label><input className="input" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></div>
            <div className="field"><label>Tên khóa học</label><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          </div>
          <div className="field"><label>Đối tượng học viên</label><textarea className="textarea" value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })} /></div>
          <button className="btn primary" disabled={!f.code.trim() || !f.title.trim()} onClick={async () => { await api.patchCourse(course.id, f); await refresh(); setEdit(false); }}><Check size={15} />Lưu</button>
        </Card></div>
      )}
      <CourseStepper course={course} active={null} />
      <div className="stack">
        <Card title="Các buổi học" sub={`${course.lessons.length} buổi`} flush>
          <TableViewport><table className="table">
            <thead><tr><th>Buổi</th><th>Trạng thái</th><th>Thời lượng</th><th>Bản thu</th><th></th></tr></thead>
            <tbody>
              {course.lessons.map((l) => (
                <tr key={l.id}>
                  <td><div className="flex gap-12 center"><div className="idx">{l.week}</div><div><Link to={`/khoa-hoc/${course.id}/soan-thao?b=${l.id}`} className="row-title">{l.title}</Link>{l.clipId && <div className="row-sub mono">{l.clipId}</div>}</div></div></td>
                  <td><LessonBadge s={l.state} /></td>
                  <td className="mono">{l.segments.length ? fmtTime(l.durationSec) : '—'}</td>
                  <td>{l.hasAudio ? <span className="badge ok">Có</span> : <span className="muted">—</span>}</td>
                  <td className="right" style={{ whiteSpace: 'nowrap' }}>
                    <Link className="btn sm ghost" to={`/khoa-hoc/${course.id}/soan-thao?b=${l.id}`}><Pencil size={14} />Soạn</Link>
                    <Link className="btn sm ghost" to={`/khoa-hoc/${course.id}/thu-am?b=${l.id}`}><Mic size={14} />Thu âm</Link>
                    {l.segments.length > 0 && <Link className="btn sm ghost" to={`/hoc/${course.id}/${l.id}`}><PlayCircle size={14} />Xem</Link>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></TableViewport>
        </Card>
        <Card title="Tài liệu gốc" sub={`${course.documents.length} tệp`} aside={<span className="flex gap-8 wrap"><Link to={`/khoa-hoc/${course.id}/ra-soat`} className="btn sm ghost"><FileDiff size={14} />Rà soát học liệu</Link><Link to={`/khoa-hoc/${course.id}/tai-lieu`} className="btn sm">Quản lý tài liệu</Link></span>} flush>
          {course.documents.length === 0 ? <Empty title="Chưa có tài liệu">Tải giáo trình, đề cương hoặc slide của khóa.</Empty> : <DocTable docs={course.documents} />}
        </Card>
      </div>
    </PageFrame>
  );
}
export default withCourse(Inner);
