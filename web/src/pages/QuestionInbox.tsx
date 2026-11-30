/**
 * Hộp câu hỏi: giảng viên xem câu hỏi gắn buổi + phút, mở clip lùi 20 giây để xem ngữ cảnh, rồi trả lời.
 * Học viên mở trang này chỉ xem câu hỏi của mình.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PlayCircle, Send, BookmarkPlus } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Empty } from '@/components/ui';
import { useApp, fmtTime } from '@/services/store/AppStore';
import { api } from '@/services/api';
import { FaqEditor } from '@/components/FaqEditor';

const REWIND = 20; // giây lùi lại khi mở clip để xem ngữ cảnh

export default function QuestionInbox() {
  const { questions, getCourse, refresh, user } = useApp();
  const [filter, setFilter] = useState<'chua-tra-loi' | 'da-tra-loi' | 'all'>('chua-tra-loi');
  const list = questions.filter((q) => filter === 'all' || q.status === filter);
  const [selId, setSelId] = useState<string>();
  const sel = list.find((q) => q.id === selId) ?? list[0];
  const [draft, setDraft] = useState('');
  const [faqFor, setFaqFor] = useState(''); // mã câu hỏi đang được biên soạn thành FAQ
  const [faqDone, setFaqDone] = useState('');
  const course = sel && getCourse(sel.courseId);
  const lesson = course?.lessons.find((l) => l.id === sel?.lessonId);
  const seg = lesson?.segments.find((s) => sel!.timestampSec >= s.start && sel!.timestampSec < s.end);
  const pending = questions.filter((q) => q.status === 'chua-tra-loi').length;
  const learner = user?.role === 'hoc-vien'; // học viên chỉ xem câu hỏi của mình, không có ô trả lời

  return (
    <PageFrame crumbs={[{ label: 'Câu hỏi' }]}>
      <PageHead title={learner ? 'Câu hỏi của tôi' : 'Câu hỏi của học viên'} lead={learner ? 'Các câu bạn đã hỏi theo mốc thời gian. Giảng viên trả lời khi online, bạn sẽ nhận thông báo.' : 'Mỗi câu hỏi gắn với một buổi và một phút cụ thể. Mở clip tại mốc rồi trả lời.'} />
      <Card flush>
        <div className="tabs">
          <button className={filter === 'chua-tra-loi' ? 'on' : ''} onClick={() => setFilter('chua-tra-loi')}>Chưa trả lời ({pending})</button>
          <button className={filter === 'da-tra-loi' ? 'on' : ''} onClick={() => setFilter('da-tra-loi')}>Đã trả lời ({questions.length - pending})</button>
          <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>Tất cả</button>
        </div>
        <div className="inbox">
          <div className="inbox-list">
            {list.length === 0 && <Empty title="Không có câu hỏi" />}
            {list.map((q) => {
              const l = getCourse(q.courseId)?.lessons.find((x) => x.id === q.lessonId);
              return (
                <button key={q.id} className={`inbox-item ${sel?.id === q.id ? 'on' : ''}`} onClick={() => { setSelId(q.id); setDraft(''); setFaqFor(''); setFaqDone(''); }}>
                  <div className="flex between center small muted"><b style={{ color: 'var(--text)' }}>{q.learnerName}</b><span>{q.createdAt}</span></div>
                  <div style={{ marginTop: 4 }}>{q.text}</div>
                  <div className="flex gap-8 center mt-8 small muted"><span className={`ts ${q.status === 'da-tra-loi' ? 'ok' : ''}`}>{fmtTime(q.timestampSec)}</span>Buổi {l?.week}</div>
                </button>
              );
            })}
          </div>
          {sel && course && lesson ? (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div className="card-head">
                <div><h2>Buổi {lesson.week}. {lesson.title}</h2><p>{course.code} · phút <b className="mono">{fmtTime(sel.timestampSec)}</b>{sel.clipId ? ` · ${sel.clipId}` : ''}</p></div>
                <Link className="btn soft" to={`/hoc/${course.id}/${lesson.id}?t=${Math.max(0, sel.timestampSec - REWIND)}`}><PlayCircle size={16} />Mở clip tại mốc</Link>
              </div>
              {seg && <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', background: 'var(--surface-muted)' }}><div className="small muted">Đang nói ở đoạn này</div><b>{seg.slideTitle}</b><p className="small mt-8" style={{ color: 'var(--text-2)' }}>“{seg.transcript}”</p></div>}
              <div style={{ flex: 1, padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="bubble"><div className="who">{sel.learnerName} · {sel.createdAt}</div>{sel.text}</div>
                {sel.replies.map((r, i) => <div key={i} className="bubble me"><div className="who">{r.author} · {r.at}</div>{r.text}</div>)}
                {/* Câu đã trả lời có giá trị chung: giảng viên biên soạn lại ẩn danh thành FAQ công khai cho cả lớp */}
                {!learner && sel.status === 'da-tra-loi' && (faqFor === sel.id ? (
                  <FaqEditor lessonId={lesson.id} atSec={sel.timestampSec} question={sel.text} answer={sel.replies.at(-1)?.text ?? ''} sourceQuestionId={sel.id}
                    onSaved={() => { setFaqFor(''); setFaqDone(sel.id); }} onCancel={() => setFaqFor('')} />
                ) : faqDone === sel.id ? <div className="note">Đã đăng vào FAQ của buổi này. Xem hoặc ẩn ở tab FAQ dưới trình phát.</div>
                  : <div><button className="btn sm" onClick={() => setFaqFor(sel.id)}><BookmarkPlus size={14} />Đưa vào FAQ</button> <span className="small muted">Viết lại cho chung, không lộ tên học viên.</span></div>)}
              </div>
              {!learner && <div style={{ padding: '14px 20px', borderTop: '1px solid var(--border)' }}>
                <textarea className="textarea" placeholder="Viết câu trả lời…" value={draft} onChange={(e) => setDraft(e.target.value)} />
                <div className="flex between center mt-8"><span className="small muted">Học viên sẽ nhận thông báo.</span><button className="btn primary" disabled={!draft.trim()} onClick={async () => { await api.reply(sel.id, draft.trim(), [user?.title, user?.name].filter(Boolean).join(' ')); setDraft(''); await refresh(); }}><Send size={15} />Gửi trả lời</button></div>
              </div>}
            </div>
          ) : <Empty title="Chọn một câu hỏi để xem" />}
        </div>
      </Card>
    </PageFrame>
  );
}
