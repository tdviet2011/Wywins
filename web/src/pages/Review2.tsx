import { TableViewport } from '@/components/ui';
// BƯỚC 5 - Duyệt (duyệt lần 2): giảng viên tick duyệt từng buổi. Chỉ buổi đã duyệt mới được thu âm và xuất bản.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, LessonBadge } from '@/components/ui';
import { CourseStepper } from '@/components/CourseStepper';
import { withCourse } from '@/lib/withCourse';
import { fmtTime, useApp } from '@/services/store/AppStore';
import { api } from '@/services/api';
import { SlideLayoutPicker } from '@/components/SlideLayoutPicker';
import type { Course } from '@/types/domain';

const APPROVED = ['da-duyet', 'co-video', 'da-dang'];

function Inner({ course }: { course: Course }) {
  const { refresh } = useApp();
  const nav = useNavigate();
  const [sure, setSure] = useState(false);
  const [chooseLayouts, setChooseLayouts] = useState(false);
  const [selected, setSelected] = useState('');
  const ready = course.lessons.filter((l) => l.segments.length > 0);
  const approved = course.lessons.filter((l) => APPROVED.includes(l.state));
  const layoutLesson = approved.find((l) => l.id === selected && l.segments.length) ?? approved.find((l) => l.segments.length);
  const toggle = async (id: string, on: boolean) => { await api.patchLesson(id, { state: on ? 'da-duyet' : 'ban-nhap' }); await refresh(); };
  const all = async () => { for (const l of ready) if (!APPROVED.includes(l.state)) await api.patchLesson(l.id, { state: 'da-duyet' }); await refresh(); };

  return (
    <PageFrame crumbs={[{ label: 'Khóa học', to: '/khoa-hoc' }, { label: course.code, to: `/khoa-hoc/${course.id}` }, { label: 'Duyệt' }]}>
      <PageHead title="Duyệt nội dung" lead="Chỉ các buổi bạn duyệt mới được thu âm và xuất bản. AI không tự xuất bản." />
      <CourseStepper course={course} active="duyet-2" />
      <div className="grid two">
        <Card title="Các buổi" sub={`${approved.length}/${course.lessons.length} đã duyệt`} aside={<button className="btn sm" disabled={ready.length === 0} onClick={all}>Duyệt tất cả buổi đã soạn</button>} flush>
          <TableViewport><table className="table">
            <thead><tr><th>Duyệt</th><th>Buổi</th><th>Thời lượng</th><th>Quiz</th><th>Trạng thái</th></tr></thead>
            <tbody>
              {course.lessons.map((l) => (
                <tr key={l.id}>
                  <td><input type="checkbox" disabled={l.segments.length === 0 || l.state === 'da-dang'} checked={APPROVED.includes(l.state)} onChange={(e) => toggle(l.id, e.target.checked)} style={{ width: 16, height: 16, accentColor: 'var(--accent-strong)' }} /></td>
                  <td><Link className="row-title" to={`/khoa-hoc/${course.id}/soan-thao?b=${l.id}`}>Buổi {l.week}. {l.title}</Link>{l.segments.length === 0 && <div className="row-sub">Chưa có bài giảng</div>}{l.isLive && l.state !== 'da-dang' && <div className="row-sub">Đã sửa sau khi đăng: học viên đang xem bản cũ</div>}</td>
                  <td className="mono">{l.segments.length ? fmtTime(l.durationSec) : '—'}</td>
                  <td className="mono">{l.quiz.length}</td>
                  <td><LessonBadge s={l.state} /></td>
                </tr>
              ))}
            </tbody>
          </table></TableViewport>
        </Card>
        <Card title="Xác nhận">
          <label className="check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />Tôi đã đọc và chịu trách nhiệm chuyên môn với các buổi đã duyệt.</label>
          {sure && layoutLesson && <div className="stack mt-12">
            <label className="field">Buổi cần chọn bố cục<select className="select" value={layoutLesson.id} onChange={(e) => setSelected(e.target.value)}>{approved.filter((l) => l.segments.length).map((l) => <option key={l.id} value={l.id}>Buổi {l.week}. {l.title}</option>)}</select></label>
            <button className="btn" onClick={() => setChooseLayouts(true)}>Chọn bố cục slide</button>
          </div>}
          <button className="btn primary mt-16" style={{ width: '100%' }} disabled={!sure || approved.length === 0} onClick={async () => { await api.patchCourse(course.id, { step: 'thu-am', status: 'cho-duyet' }); await refresh(); nav(`/khoa-hoc/${course.id}/thu-am`); }}>Xác nhận và sang thu âm</button>
          {approved.length === 0 && <p className="small muted mt-8">Cần duyệt ít nhất một buổi.</p>}
        </Card>
      </div>
      {chooseLayouts && layoutLesson && <SlideLayoutPicker key={layoutLesson.id} slides={layoutLesson.segments} onClose={() => setChooseLayouts(false)} onApply={async (indices, layout) => {
        await api.patchLesson(layoutLesson.id, { segments: layoutLesson.segments.map((s, i) => indices.includes(i) ? { ...s, layout } : s) });
        await refresh();
      }} />}
    </PageFrame>
  );
}
export default withCourse(Inner);
