/**
 * TAB "FAQ": câu hỏi thường gặp của buổi học, do giảng viên biên soạn ẩn danh từ các câu đã trả lời.
 * Học viên: xem, tìm, bấm mốc để tua. Giảng viên: thêm tay, ẩn/hiện, xóa (thêm từ câu hỏi cụ thể ở trang Câu hỏi).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EyeOff, Eye, Trash2, Plus, Search } from 'lucide-react';
import type { LessonTab, LessonTabProps } from './index';
import { fmtTime } from '@/services/store/AppStore';
import { learnApi, type Faq } from '@/services/api-learning';
import { FaqEditor } from '@/components/FaqEditor';

function FaqList({ course, lesson, user, learner: isLearner, t, seek }: LessonTabProps) {
  const learner = isLearner || course.instructorId !== user?.id; // giảng viên khác chỉ xem FAQ đã công khai, không sửa
  const [list, setList] = useState<Faq[]>([]);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState('');
  const load = useCallback(() => learnApi.faqs(lesson.id).then(setList).catch(() => undefined), [lesson.id]);
  useEffect(() => { void load(); }, [load]);
  const shown = useMemo(() => { const k = q.trim().toLowerCase(); return k ? list.filter((f) => (f.question + ' ' + f.answer).toLowerCase().includes(k)) : list; }, [list, q]);
  const run = async (f: () => Promise<unknown>) => { setErr(''); try { await f(); await load(); } catch (x) { setErr((x as Error).message); } };

  return (
    <div className="lt-pad">
      {list.length > 3 && <label className="dm-search" style={{ margin: 0 }}><Search size={15} /><input placeholder="Tìm trong FAQ" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm trong FAQ" /></label>}
      {!learner && (
        <div className="flex between center">
          <span className="small muted">FAQ là câu trả lời có giá trị chung, đã bỏ thông tin riêng. Để tạo từ một câu học viên hỏi, vào <Link to="/hop-cau-hoi">Câu hỏi</Link> và bấm "Đưa vào FAQ".</span>
          {!adding && <button className="btn sm" onClick={() => setAdding(true)}><Plus size={14} />Thêm FAQ</button>}
        </div>
      )}
      {adding && <FaqEditor lessonId={lesson.id} atSec={Math.floor(t)} onSaved={() => { setAdding(false); void load(); }} onCancel={() => setAdding(false)} />}
      {err && <div className="note err">{err}</div>}
      {shown.length === 0 && <p className="small muted">{list.length === 0 ? (learner ? 'Buổi này chưa có câu hỏi thường gặp.' : 'Chưa có FAQ nào ở buổi này.') : 'Không có FAQ khớp.'}</p>}
      {shown.map((f) => (
        <div key={f.id} className={`faq-item ${f.published === false ? 'hidden' : ''}`}>
          <div className="flex gap-8 center">
            <button className="ts" onClick={() => seek(f.atSec)} title="Tua tới đoạn liên quan">{fmtTime(f.atSec)}</button>
            <b style={{ flex: 1 }}>{f.question}</b>
            {!learner && f.published === false && <span className="badge warn">Đang ẩn</span>}
            {!learner && <>
              <button className="icon-btn" title={f.published === false ? 'Hiện lại cho học viên' : 'Ẩn khỏi học viên'} aria-label={f.published === false ? 'Hiện FAQ' : 'Ẩn FAQ'} onClick={() => run(() => learnApi.editFaq(f.id, { published: f.published === false }))}>{f.published === false ? <Eye size={15} /> : <EyeOff size={15} />}</button>
              <button className="icon-btn" title="Xóa FAQ" aria-label="Xóa FAQ" onClick={() => { if (window.confirm('Xóa FAQ này?')) void run(() => learnApi.delFaq(f.id)); }}><Trash2 size={15} /></button>
            </>}
          </div>
          <p className="faq-a">{f.answer}</p>
        </div>
      ))}
    </div>
  );
}

export const faqTab: LessonTab = { id: 'faq', label: 'FAQ', render: (p) => <FaqList key={p.lesson.id} {...p} /> };
