import { TableViewport } from '@/components/ui';
// BƯỚC 2 - Lộ trình (duyệt lần 1): giảng viên sửa kết quả học tập, tên buổi, gắn kết quả và nguồn cho từng buổi.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Empty } from '@/components/ui';
import { CourseStepper } from '@/components/CourseStepper';
import { withCourse } from '@/lib/withCourse';
import { useApp } from '@/services/store/AppStore';
import { api } from '@/services/api';
import type { Course, Lesson, LearningOutcome } from '@/types/domain';

function LessonRow({ course, l }: { course: Course; l: Lesson }) {
  const { refresh } = useApp();
  const [title, setTitle] = useState(l.title);
  const [ref, setRef] = useState(l.sourceRefs.join('; '));
  const save = async (b: Parameters<typeof api.patchLesson>[1]) => { await api.patchLesson(l.id, b); await refresh(); };
  return (
    <tr>
      <td><div className="idx">{l.week}</div></td>
      <td style={{ width: '34%' }}><input className="input bare" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => title.trim() && title !== l.title && save({ title: title.trim() })} /></td>
      <td>
        <div className="flex gap-8 wrap">
          {course.outcomes.length === 0 && <span className="muted small">Chưa có kết quả</span>}
          {course.outcomes.map((o) => {
            const on = l.outcomeIds.includes(o.id);
            return <button key={o.id} className={`badge ${on ? 'info' : ''}`} style={{ cursor: 'pointer', opacity: on ? 1 : .55 }} title={o.text} onClick={() => save({ outcomeIds: on ? l.outcomeIds.filter((x) => x !== o.id) : [...l.outcomeIds, o.id].sort() })}>{o.id}</button>;
          })}
        </div>
      </td>
      <td><input className="input" placeholder="Giáo trình, chương…" value={ref} onChange={(e) => setRef(e.target.value)} onBlur={() => save({ sourceRefs: ref.split(';').map((s) => s.trim()).filter(Boolean) })} /></td>
    </tr>
  );
}

function OutcomeRow({ course, o }: { course: Course; o: LearningOutcome }) {
  const { refresh } = useApp();
  const [text, setText] = useState(o.text);
  return (
    <div className="item-row flex gap-12" style={{ alignItems: 'flex-start' }}>
      <span className="badge info" style={{ marginTop: 6 }}>{o.id}</span>
      <textarea className="textarea" style={{ minHeight: 54 }} value={text} onChange={(e) => setText(e.target.value)}
        onBlur={async () => { if (text.trim() && text !== o.text) { await api.patchCourse(course.id, { outcomes: course.outcomes.map((x) => (x.id === o.id ? { ...x, text: text.trim() } : x)) }); await refresh(); } }} />
      <button className="icon-btn" title="Xóa" onClick={async () => {
        await api.patchCourse(course.id, { outcomes: course.outcomes.filter((x) => x.id !== o.id) });
        for (const l of course.lessons) if (l.outcomeIds.includes(o.id)) await api.patchLesson(l.id, { outcomeIds: l.outcomeIds.filter((x) => x !== o.id) });
        await refresh();
      }}><Trash2 size={15} /></button>
    </div>
  );
}

function Inner({ course }: { course: Course }) {
  const { refresh } = useApp();
  const nav = useNavigate();
  const addOutcome = async () => {
    let n = course.outcomes.length + 1; while (course.outcomes.some((o) => o.id === `KQ${n}`)) n++;
    await api.patchCourse(course.id, { outcomes: [...course.outcomes, { id: `KQ${n}`, text: 'Người học có thể…' }] }); await refresh();
  };
  return (
    <PageFrame crumbs={[{ label: 'Khóa học', to: '/khoa-hoc' }, { label: course.code, to: `/khoa-hoc/${course.id}` }, { label: 'Lộ trình' }]}>
      <PageHead title="Lộ trình và kết quả học tập" lead="Đặt tên từng buổi, gắn kết quả học tập và nguồn trong tài liệu. Mọi thay đổi được lưu khi bạn rời ô nhập."
        actions={<button className="btn primary" disabled={course.outcomes.length === 0} onClick={async () => { await api.patchCourse(course.id, { step: 'soan-thao' }); await refresh(); nav(`/khoa-hoc/${course.id}/soan-thao`); }}>Xác nhận lộ trình</button>} />
      <CourseStepper course={course} active="duyet-1" />
      <div className="grid two">
        <Card title="Các buổi học" sub="Bấm vào mã KQ để gắn hoặc bỏ" flush>
          <TableViewport><table className="table">
            <thead><tr><th>Buổi</th><th>Chủ đề</th><th>Kết quả</th><th>Nguồn trong tài liệu</th></tr></thead>
            <tbody>{course.lessons.map((l) => <LessonRow key={l.id + l.title + l.outcomeIds.join()} course={course} l={l} />)}</tbody>
          </table></TableViewport>
        </Card>
        <Card title="Kết quả học tập" sub={`${course.outcomes.length} kết quả`} flush foot={<button className="btn sm" onClick={addOutcome}><Plus size={14} />Thêm kết quả</button>}>
          {course.outcomes.length === 0 ? <Empty title="Chưa có kết quả học tập">Thêm kết quả mà học viên cần đạt sau khóa.</Empty> : course.outcomes.map((o) => <OutcomeRow key={o.id + o.text} course={course} o={o} />)}
        </Card>
      </div>
    </PageFrame>
  );
}
export default withCourse(Inner);
