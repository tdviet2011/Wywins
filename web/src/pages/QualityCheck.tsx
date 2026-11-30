import { TableViewport } from '@/components/ui';
// BƯỚC 4 - Kiểm tra chất lượng: đối chiếu bài giảng và quiz với kết quả học tập (chỉ gợi ý, giảng viên quyết định).
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, ChevronRight } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Empty } from '@/components/ui';
import { CourseStepper } from '@/components/CourseStepper';
import { withCourse } from '@/lib/withCourse';
import { checkQuality } from '@/lib/lesson';
import { useApp } from '@/services/store/AppStore';
import { api } from '@/services/api';
import type { Course } from '@/types/domain';

const LEVEL = { cao: ['Cao', 'danger'], vua: ['Vừa', 'warn'], thap: ['Thấp', ''] } as const;
const KIND = { 'do-phu': 'Độ phủ kết quả', 'muc-nhan-thuc': 'Mức nhận thức quiz', 'can-bang': 'Cân bằng buổi', 'nguon-dan': 'Nguồn dẫn' } as const;

function Inner({ course }: { course: Course }) {
  const { refresh } = useApp();
  const nav = useNavigate();
  const { warnings, stats } = useMemo(() => checkQuality(course), [course]);
  return (
    <PageFrame crumbs={[{ label: 'Khóa học', to: '/khoa-hoc' }, { label: course.code, to: `/khoa-hoc/${course.id}` }, { label: 'Kiểm tra' }]}>
      <PageHead title="Kiểm tra chất lượng" lead="Đối chiếu bài giảng và quiz với kết quả học tập. Đây chỉ là gợi ý, bạn quyết định sửa hay giữ."
        actions={<><Link to={`/khoa-hoc/${course.id}/soan-thao`} className="btn">Quay lại sửa</Link><button className="btn primary" onClick={async () => { await api.patchCourse(course.id, { step: 'duyet-2' }); await refresh(); nav(`/khoa-hoc/${course.id}/duyet-2`); }}>Sang duyệt</button></>} />
      <CourseStepper course={course} active="kiem-tra" />
      <div className="grid stats quality-stats">
        <Card><div className="stat"><div className="label">Kết quả có quiz đo</div><div className="value">{stats.coverage[0]}<small>/ {stats.coverage[1]}</small></div></div></Card>
        <Card><div className="stat"><div className="label">Quiz mức vận dụng+</div><div className="value">{stats.highPct}<small>%</small></div></div></Card>
        <Card><div className="stat"><div className="label">Buổi có nguồn dẫn</div><div className="value">{stats.sourced[0]}<small>/ {stats.sourced[1]}</small></div></div></Card>
        <Card><div className="stat"><div className="label">Buổi dài nhất / trung bình</div><div className="value">{stats.spread || '—'}<small>lần</small></div></div></Card>
      </div>
      <div className="grid two">
        <Card title="Cảnh báo" sub={warnings.length ? `${warnings.length} điểm cần xem` : undefined} flush>
          {warnings.length === 0 ? <Empty icon={<CheckCircle2 size={30} strokeWidth={1.4} color="var(--accent)" />} title="Không có cảnh báo">Bài giảng và quiz đã khớp với kết quả học tập.</Empty>
            : warnings.map((w) => (
              <Link key={w.id} to={`/khoa-hoc/${course.id}/soan-thao${w.lessonId ? `?b=${w.lessonId}` : ''}`} className="list-item">
                <div style={{ flex: 1 }}><div className="flex gap-8 center"><span className={`badge ${LEVEL[w.level][1]}`}>{LEVEL[w.level][0]}</span><h4>{KIND[w.kind]}</h4></div><p>{w.message}</p></div>
                <ChevronRight size={16} className="muted" />
              </Link>
            ))}
        </Card>
        <Card title="Độ phủ kết quả học tập" sub="Buổi nào đề cập kết quả nào">
          {course.outcomes.length === 0 ? <p className="muted">Chưa có kết quả học tập.</p> : (
            <TableViewport><table className="table">
              <thead><tr><th>KQ</th>{course.lessons.map((l) => <th key={l.id} style={{ textAlign: 'center', padding: '8px 4px' }}>{l.week}</th>)}</tr></thead>
              <tbody>{course.outcomes.map((o) => (
                <tr key={o.id}><td style={{ fontWeight: 600 }} title={o.text}>{o.id}</td>
                  {course.lessons.map((l) => <td key={l.id} style={{ textAlign: 'center', padding: '10px 4px' }}><span style={{ display: 'inline-block', width: 14, height: 14, borderRadius: 3, background: l.outcomeIds.includes(o.id) ? 'var(--accent-line)' : 'var(--surface-sunken)' }} /></td>)}</tr>
              ))}</tbody>
            </table></TableViewport>
          )}
        </Card>
      </div>
    </PageFrame>
  );
}
export default withCourse(Inner);
