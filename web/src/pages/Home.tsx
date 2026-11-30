// Trang chủ giảng viên: số liệu tổng, việc cần làm tiếp theo từng khóa, câu hỏi mới. Học viên thì hiện LearnerHome.
import { Link } from 'react-router-dom';
import { FilePlus2, Database, BookPlus, ChevronRight, UserRound, ArrowRight, BookOpen, FileText, BadgeCheck, MessageSquareMore, ListTodo } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { Card, Empty, CourseBadge } from '@/components/ui';
import { CourseTable, courseProgress } from '@/components/CourseTable';
import { STEPS, StepRail, stepIndex } from '@/components/CourseStepper';
import { Hero, Kpi, Ring } from '@/components/Tech';
import { useApp, fmtTime } from '@/services/store/AppStore';
import { api } from '@/services/api';
import { fullName, profilePercent } from '@/lib/profile';
import LearnerHome from './LearnerHome';

export default function Home() {
  const { user, courses, documents, questions, loading, error, refresh } = useApp();
  if (!user) return null;
  if (user.role === 'hoc-vien') return <LearnerHome />;
  const pending = questions.filter((q) => q.status === 'chua-tra-loi');
  const published = courses.filter((c) => c.status === 'da-xuat-ban').length;
  const drafting = courses.filter((c) => c.status !== 'da-xuat-ban');
  const approved = courses.reduce((n, c) => n + courseProgress(c), 0);
  const lessons = courses.reduce((n, c) => n + c.lessons.length, 0);
  const pct = profilePercent(user);

  const summary = courses.length === 0
    ? 'Bắt đầu bằng cách tạo khóa học đầu tiên và tải giáo trình lên.'
    : `${drafting.length} khóa đang soạn, ${published} khóa đã xuất bản, ${pending.length} câu hỏi đang chờ bạn trả lời.`;

  return (
    <PageFrame crumbs={[{ label: 'Trang chủ' }]}>
      <Hero light
        eyebrow="Trung tâm điều khiển giảng viên"
        title={<>Chào <span className="hl">{fullName(user)}</span></>}
        lead={summary}
        actions={<>
          <Link to="/khoa-hoc/moi" className="btn primary"><FilePlus2 size={16} />Tạo khóa mới</Link>
          {pending.length > 0 && <Link to="/hop-cau-hoi" className="btn"><MessageSquareMore size={16} />Trả lời {pending.length} câu hỏi</Link>}
        </>}
      />
      {error && <div className="note err mb-16">{error}</div>}
      {!error && !loading && courses.length === 0 ? (
        <Card><Empty icon={<BookPlus size={32} strokeWidth={1.3} />} title="Chưa có khóa học nào" actions={<>
          <Link to="/khoa-hoc/moi" className="btn primary"><FilePlus2 size={16} />Tạo khóa đầu tiên</Link>
          <button className="btn" onClick={async () => { await api.loadDemo(); await refresh(); }}><Database size={16} />Nạp dữ liệu mẫu</button>
        </>}>Tạo khóa, tải giáo trình lên rồi soạn từng buổi học.</Empty></Card>
      ) : !error && (
        <>
          <div className="tp-kpis">
            <Kpi icon={<BookOpen size={18} />} label="Khóa học" value={courses.length} unit={`${published} đã xuất bản`} bars={courses.map((c) => c.lessons.length)} />
            <Kpi icon={<FileText size={18} />} label="Tài liệu gốc" value={documents.length} unit="tệp" bars={courses.map((c) => c.documents.length)} />
            <Kpi icon={<BadgeCheck size={18} />} label="Buổi đã duyệt" value={approved} unit={`/ ${lessons} buổi`} bars={courses.map((c) => courseProgress(c))} />
            <Kpi icon={<MessageSquareMore size={18} />} label="Câu hỏi chờ trả lời" value={pending.length} bars={courses.map((c) => pending.filter((q) => q.courseId === c.id).length)} />
          </div>

          <div className="tp-cols home-overview">
            <div className="tp-col">
              {drafting.length > 0 && (
                <Card title={<span className="tp-title"><ListTodo size={17} />Việc cần làm tiếp</span>} sub="Bước kế tiếp của từng khóa đang soạn." flush>
                  {drafting.slice(0, 5).map((c) => {
                    const st = STEPS[stepIndex(c.step)];
                    const Icon = st.icon;
                    return (
                      <Link key={c.id} to={`/khoa-hoc/${c.id}/${st.path}`} className="list-item tp-todo">
                        <span className="tp-todo-ico"><Icon size={18} /></span>
                        <div className="tp-todo-copy">
                          <div className="flex gap-8 center wrap"><b style={{ fontSize: 16 }}>{c.title}</b><CourseBadge s={c.status} /></div>
                          <p className="small muted"><span className="tp-code">{c.code}</span> Tiếp theo: <b>{st.label}</b></p>
                          <StepRail course={c} />
                        </div>
                        <span className="btn sm">{st.label}<ArrowRight size={14} /></span>
                      </Link>
                    );
                  })}
                </Card>
              )}
            </div>

            <div className="tp-col">
              {pct < 100 && (
                <Card>
                  <div className="tp-profile">
                    <Ring value={pct} size={64} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b>Hồ sơ giảng viên</b>
                      <p className="small muted">Bổ sung ngành dạy và thông tin cá nhân để học viên biết bạn.</p>
                    </div>
                  </div>
                  <Link to="/ho-so" className="btn sm mt-12"><UserRound size={14} />Hoàn thiện hồ sơ</Link>
                </Card>
              )}
              <Card title={<span className="tp-title"><MessageSquareMore size={17} />Câu hỏi mới</span>} aside={<Link to="/hop-cau-hoi" className="btn sm ghost">Mở hộp</Link>} flush>
                {pending.length === 0 && <div className="card-body muted">Không có câu hỏi nào đang chờ.</div>}
                {pending.slice(0, 4).map((q) => (
                  <Link key={q.id} to="/hop-cau-hoi" className="list-item">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="flex gap-8 center"><span className="ts tp-mono">{fmtTime(q.timestampSec)}</span><b style={{ fontSize: 16 }}>{q.learnerName}</b></div>
                      <p style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{q.text}</p>
                    </div>
                    <ChevronRight size={16} className="muted" />
                  </Link>
                ))}
              </Card>
            </div>
          </div>
          <div className="mt-24"><Card title="Khóa học" aside={<Link to="/khoa-hoc" className="btn sm ghost">Xem tất cả</Link>} flush><CourseTable compact courses={courses.slice(0, 6)} /></Card></div>
        </>
      )}
    </PageFrame>
  );
}
