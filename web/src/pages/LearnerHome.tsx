// Trang chủ học viên: các khóa đã xuất bản, buổi học tiếp theo, câu hỏi đã gửi và đã được trả lời.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Info, PlayCircle, BookOpen, MessageSquareMore, CheckCheck, Clock } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { Card, Empty } from '@/components/ui';
import { Hero, Kpi, Ring } from '@/components/Tech';
import { useApp, fmtTime } from '@/services/store/AppStore';

export default function LearnerHome() {
  const { courses, questions, user } = useApp();
  const [guide, setGuide] = useState(false);
  const published = courses.filter((c) => c.status === 'da-xuat-ban');
  const mine = questions.filter((q) => q.learnerName === user?.name);
  const answered = mine.filter((q) => q.status === 'da-tra-loi').length;
  const first = published.flatMap((c) => c.lessons.filter((l) => l.state === 'da-dang').slice(0, 1).map((l) => ({ c, l })))[0];
  return (
    <PageFrame crumbs={[{ label: 'Trang chủ' }]}>
      <Hero light
        eyebrow="Trung tâm điều khiển học viên"
        title={<>Chào <span className="hl">{user?.name ?? 'bạn'}</span></>}
        lead="Chọn buổi học, xem như YouTube và bấm “Hỏi tại đây” khi cần. Giảng viên sẽ trả lời khi online."
        actions={first ? <Link to={`/hoc/${first.c.id}/${first.l.id}`} className="btn primary"><PlayCircle size={16} />Học tiếp: Buổi {first.l.week}</Link> : <a href="#khoa-hoc" className="btn primary"><BookOpen size={16} />Khám phá khóa học</a>}
      />
      <div className="tp-kpis three">
        <Kpi icon={<BookOpen size={18} />} label="Khóa học" value={published.length} bars={published.map((c) => c.lessons.filter((l) => l.state === 'da-dang').length)} />
        <Kpi icon={<MessageSquareMore size={18} />} label="Câu hỏi đã gửi" value={mine.length} />
        <Kpi icon={<CheckCheck size={18} />} label="Đã được trả lời" value={answered} unit={`/ ${mine.length}`} />
      </div>
      {published.length === 0 ? <Card><div id="khoa-hoc"><Empty icon={<BookOpen size={34} strokeWidth={1.3} />} title="Chưa có khóa học nào" actions={<button className="btn" onClick={() => setGuide((g) => !g)}><Info size={15} />Xem hướng dẫn tham gia khóa học</button>}>Khi giảng viên xuất bản, khóa học sẽ hiện ở đây.{guide && <span style={{ display: 'block', marginTop: 10 }}>Giảng viên soạn khóa, xuất bản xong thì khóa học hiện ở trang này. Bấm Xem để học, bấm “Hỏi tại đây” khi cần hỏi giảng viên.</span>}</Empty></div></Card> : (
        <div className="tp-cols">
          <div className="tp-col">
            {published.map((c) => {
              const ls = c.lessons.filter((l) => l.state === 'da-dang');
              const pct = c.lessons.length ? (ls.length / c.lessons.length) * 100 : 0;
              return (
                <Card key={c.id} title={c.title} sub={`${c.code}${c.audience ? ` · ${c.audience}` : ''}`} aside={<Ring value={pct} size={50}>{ls.length}/{c.lessons.length}</Ring>} flush>
                  <div className="tp-lessons">
                    {ls.map((l) => (
                      <Link key={l.id} className="tp-lesson" to={`/hoc/${c.id}/${l.id}`}>
                        <span className="idx tp-mono">{String(l.week).padStart(2, '0')}</span>
                        <span className="tp-lesson-title">{l.title}</span>
                        <span className="tp-mono muted small"><Clock size={12} /> {fmtTime(l.durationSec)}</span>
                        <span className="tp-play"><PlayCircle size={16} />Xem</span>
                      </Link>
                    ))}
                  </div>
                </Card>
              );
            })}
          </div>
          <div className="tp-col">
            <Card title="Câu hỏi của tôi" sub={`${mine.length} câu`} flush>
              {mine.length === 0 && <div className="card-body muted">Bạn chưa đặt câu hỏi nào.</div>}
              {mine.slice(0, 6).map((q) => (
                <Link key={q.id} to={`/hoc/${q.courseId}/${q.lessonId}?t=${q.timestampSec}`} className="list-item">
                  <div style={{ flex: 1 }}><div className="flex gap-8 center"><span className={`ts tp-mono ${q.status === 'da-tra-loi' ? 'ok' : ''}`}>{fmtTime(q.timestampSec)}</span><span className={`badge ${q.status === 'da-tra-loi' ? 'ok' : 'warn'}`}>{q.status === 'da-tra-loi' ? 'Đã trả lời' : 'Chờ giảng viên'}</span></div><p>{q.text}</p></div>
                </Link>
              ))}
            </Card>
          </div>
        </div>
      )}
    </PageFrame>
  );
}
