import { TableViewport } from '@/components/ui';
// Video và bản thu: xem lại các buổi đã soạn, lọc theo khóa và theo đã thu / chưa thu.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mic, PlayCircle } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Empty, LessonBadge } from '@/components/ui';
import { useApp, fmtTime } from '@/services/store/AppStore';
import { api } from '@/services/api';
import type { Lesson } from '@/types/domain';

const narrated = (lesson: Lesson) => lesson.hasAudio || lesson.segments.some((s) => s.audio && !s.audio.stale);

/** Mọi buổi học đã có bài giảng: nghe lại bản thu, xem lại buổi như học viên, hoặc thu lại. */
export default function Videos() {
  const { courses } = useApp();
  const [course, setCourse] = useState('');
  const [only, setOnly] = useState<'' | 'co' | 'chua'>('');
  const rows = courses
    .filter((c) => !course || c.id === course)
    .flatMap((c) => c.lessons.filter((l) => l.segments.length > 0).map((l) => ({ c, l })))
    .filter(({ l }) => (only === 'co' ? narrated(l) : only === 'chua' ? !narrated(l) : true));

  return (
    <PageFrame crumbs={[{ label: 'Video và bản thu' }]}>
      <PageHead title="Video và bản thu" lead="Xem lại các buổi đã soạn và nghe lại giọng giảng đã thu." />
      <Card flush>
        <div className="toolbar">
          <select className="select" value={course} onChange={(e) => setCourse(e.target.value)}><option value="">Mọi khóa</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}</select>
          <div className="seg"><button className={only === '' ? 'on' : ''} onClick={() => setOnly('')}>Tất cả</button><button className={only === 'co' ? 'on' : ''} onClick={() => setOnly('co')}>Đã thu</button><button className={only === 'chua' ? 'on' : ''} onClick={() => setOnly('chua')}>Chưa thu</button></div>
          <span className="small muted">{rows.length} buổi</span>
        </div>
        {rows.length === 0 ? <Empty title="Chưa có buổi nào">Soạn bài giảng cho ít nhất một buổi để xem lại ở đây.</Empty> : (
          <TableViewport><table className="table">
            <thead><tr><th>Buổi</th><th>Khóa</th><th>Thời lượng</th><th>Bản thu giọng</th><th>Trạng thái</th><th></th></tr></thead>
            <tbody>{rows.map(({ c, l }) => (
              <tr key={l.id}>
                <td><div className="row-title">Buổi {l.week}. {l.title}</div>{l.clipId && <div className="row-sub mono">{l.clipId}</div>}</td>
                <td>{c.code}</td>
                <td className="mono">{fmtTime(l.durationSec)}</td>
                <td style={{ minWidth: 180 }}>{l.segments.some((s) => s.audio) ? <span className="small">{l.segments.filter((s) => s.audio && !s.audio.stale).length}/{l.segments.length} slide có âm thanh</span> : l.hasAudio ? <audio controls preload="none" src={api.audioUrl(l.id)} style={{ height: 34, width: 250 }} /> : <span className="muted">Chưa thu</span>}</td>
                <td><LessonBadge s={l.state} /></td>
                <td className="right" style={{ whiteSpace: 'nowrap' }}>
                  <Link className="btn sm" to={`/hoc/${c.id}/${l.id}`}><PlayCircle size={14} />Xem lại</Link>{' '}
                  <Link className="btn sm ghost" to={`/khoa-hoc/${c.id}/thu-am?b=${l.id}`}><Mic size={14} />{narrated(l) ? 'Chỉnh âm thanh' : 'Thu âm'}</Link>
                </td>
              </tr>))}</tbody>
          </table></TableViewport>
        )}
      </Card>
    </PageFrame>
  );
}
