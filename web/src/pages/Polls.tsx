/**
 * TRANG TỔNG HỢP THĂM DÒ (/tham-do, chỉ giảng viên): mọi thăm dò trong các khóa của mình, lọc theo trạng thái và khóa,
 * xem kết quả + gợi ý, mở/đóng/xóa ngay tại đây. Tạo thăm dò mới ở tab "Thăm dò" dưới trình phát xem thử của từng buổi.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, PlayCircle } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Empty } from '@/components/ui';
import { TeacherPollCard } from '@/components/polls/PollViews';
import { useApp } from '@/services/store/AppStore';
import { pollApi, type Poll } from '@/services/api-polls';

type Filter = 'all' | Poll['status'];
const FILTERS: [Filter, string][] = [['all', 'Tất cả'], ['mo', 'Đang mở'], ['nhap', 'Chưa mở'], ['dong', 'Đã đóng']];

export default function Polls() {
  const { courses } = useApp();
  const [polls, setPolls] = useState<Poll[] | null>(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [courseId, setCourseId] = useState('');
  const load = useCallback(() => { pollApi.list().then(setPolls).catch((e) => setErr((e as Error).message)); }, []);
  useEffect(load, [load]);
  const list = useMemo(() => (polls ?? []).filter((p) => (filter === 'all' || p.status === filter) && (!courseId || p.courseId === courseId)), [polls, filter, courseId]);
  // Mở được khi buổi đang hiện cho học viên của khóa đã xuất bản (giống điều kiện ở server).
  const canOpen = (p: Poll) => { const c = courses.find((x) => x.id === p.courseId); return c?.status === 'da-xuat-ban' && !!c.lessons.find((l) => l.id === p.lessonId)?.isLive; };
  const count = (s: Filter) => (polls ?? []).filter((p) => s === 'all' || p.status === s).length;
  const withPolls = courses.filter((c) => polls?.some((p) => p.courseId === c.id));

  return (
    <PageFrame crumbs={[{ label: 'Thăm dò nhanh' }]}>
      <PageHead title="Thăm dò nhanh" lead="Hỏi lớp “Bạn đã hiểu bài ở mức nào?” theo từng buổi để điều chỉnh cách giảng. Tạo thăm dò ở tab “Thăm dò” dưới trình phát của buổi học." />
      <Card flush>
        <div className="tabs" role="tablist">
          {FILTERS.map(([k, label]) => <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{label} ({count(k)})</button>)}
        </div>
        <div className="poll-block">
          {withPolls.length > 1 && (
            <div className="poll-filters">
              <select className="select" style={{ maxWidth: 360 }} aria-label="Lọc theo khóa học" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                <option value="">Mọi khóa học</option>
                {withPolls.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}
              </select>
            </div>
          )}
          {err && <div className="note warn">{err}</div>}
          {polls === null ? <div className="small muted">Đang tải…</div> : list.length === 0 ? (
            <Empty icon={<BarChart3 size={32} strokeWidth={1.3} />} title={polls.length ? 'Không có thăm dò nào khớp bộ lọc' : 'Chưa có thăm dò nào'}>
              Vào một khóa đã xuất bản, mở “Xem” một buổi, chọn tab “Thăm dò” rồi bấm “Tạo thăm dò”.
            </Empty>
          ) : (
            <div className="poll-list">
              {list.map((p) => (
                <div key={p.id}>
                  <TeacherPollCard poll={p} onChange={load} canOpen={canOpen(p)} showLesson />
                  <Link className="btn sm ghost mt-8" to={`/hoc/${p.courseId}/${p.lessonId}`}><PlayCircle size={14} />Mở buổi học</Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>
    </PageFrame>
  );
}
