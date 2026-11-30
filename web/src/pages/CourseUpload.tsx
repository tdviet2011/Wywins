// BƯỚC 1 - Tài liệu: tải tài liệu gốc hoặc chọn từ kho, rồi tạo lộ trình các buổi từ tài liệu.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Sparkles, Plus, FileDiff } from 'lucide-react';
import { DocVersionTools, useDocVersions } from '@/components/DocVersionTools';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Empty } from '@/components/ui';
import { CourseStepper } from '@/components/CourseStepper';
import { DocTable } from '@/components/DocTable';
import { UploadBox } from '@/components/UploadBox';
import { withCourse } from '@/lib/withCourse';
import { useApp } from '@/services/store/AppStore';
import { api } from '@/services/api';
import { ai } from '@/services/ai';
import type { Course } from '@/types/domain';

function Inner({ course }: { course: Course }) {
  const { refresh, documents } = useApp();
  const nav = useNavigate();
  const [rights, setRights] = useState(course.documents.length > 0 && course.documents.every((d) => d.rightsConfirmed));
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState(false);
  const [err, setErr] = useState('');
  const own = course.documents;
  const [versions] = useDocVersions(); // số phiên bản tài liệu (v1 → v2)
  const library = documents.filter((d) => d.courseId !== course.id && !own.some((o) => (d.hasFile && o.name === d.name && o.sizeKb === d.sizeKb)));

  const upload = async (files: File[]) => {
    setBusy(true); setErr('');
    try { for (const f of files) await api.uploadDocument(course.id, f, rights); await refresh(); } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  };
  // Tạo lộ trình: AI (hiện là bản giả) đề xuất kết quả học tập và tên từng buổi; chỉ điền vào các buổi còn trống.
  const analyze = async () => {
    setBusy(true); setErr('');
    try {
      const r = await ai.documents.analyze({ documents: own, weeks: course.weeks, audience: course.audience });
      if (course.outcomes.length === 0) await api.patchCourse(course.id, { outcomes: r.outcomes });
      for (const o of r.outline) {
        const l = course.lessons.find((x) => x.week === o.week);
        if (l && l.state === 'chua-tao' && l.title.includes('chưa đặt tên')) await api.patchLesson(l.id, { title: o.title, outcomeIds: o.outcomeIds, sourceRefs: o.sourceRefs });
      }
      await api.patchCourse(course.id, { step: 'duyet-1', status: 'dang-soan' });
      await refresh(); nav(`/khoa-hoc/${course.id}/duyet-1`);
    } catch (x) { setErr((x as Error).message); setBusy(false); }
  };

  return (
    <PageFrame crumbs={[{ label: 'Khóa học', to: '/khoa-hoc' }, { label: course.code, to: `/khoa-hoc/${course.id}` }, { label: 'Tài liệu' }]}>
      <PageHead title="Tài liệu gốc" lead="Tài liệu là nguồn để soạn bài: mọi buổi học sẽ dẫn ngược về đây." />
      <CourseStepper course={course} active="tai-lieu" />
      <div className="grid two upload-layout">
        <div className="stack">
          <Card title="Nhập tài liệu">
            <UploadBox onFiles={upload} disabled={busy || !rights} />
            {!rights && <div className="small muted mt-8">Hãy xác nhận quyền sử dụng bên dưới để bật việc tải tệp.</div>}
            {err && <div className="note err mt-12">{err}</div>}
            <div className="flex between center mt-16 wrap gap-12">
              <label className="check"><input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} />Tôi có quyền sử dụng tài liệu (tick trước khi tải)</label>
              <button className="btn" onClick={() => setPick((p) => !p)}><Plus size={15} />Chọn từ kho tài liệu{library.length ? ` (${library.length})` : ''}</button>
            </div>
          </Card>
          {pick && (
            <Card title="Chọn từ kho" sub="Tài liệu đã nhập ở các khóa khác" flush>
              {library.length === 0 ? <div className="card-body muted">Kho chưa có tài liệu nào khác.</div>
                : <DocTable docs={library} showCourse extra={(d) => <button className="btn sm" disabled={!d.hasFile} onClick={async () => { try { await api.attachDocument(course.id, d.id); await refresh(); } catch (x) { setErr((x as Error).message); } }}>Dùng cho khóa này</button>} />}
            </Card>
          )}

        </div>
        <Card title="Bước tiếp theo">
          <p className="muted">Khi đã đủ tài liệu, tạo lộ trình {course.weeks} buổi. Bạn sẽ xem và sửa lộ trình ở bước sau.</p>
          <button className="btn primary mt-16" style={{ width: '100%' }} disabled={own.length === 0 || busy} onClick={analyze}><Sparkles size={16} />{busy ? 'Đang xử lý…' : 'Tạo lộ trình từ tài liệu'}</button>
          <button className="btn ghost mt-8" style={{ width: '100%' }} disabled={own.length === 0} onClick={() => nav(`/khoa-hoc/${course.id}/duyet-1`)}>Bỏ qua, tự soạn lộ trình</button>
          <p className="small muted mt-16">Chưa gắn AI thật: lộ trình được tạo là khung nháp để bạn tự điền nội dung.</p>
        </Card>
        <div className="upload-documents">
          <Card title="Tài liệu của khóa" sub={`${own.length} tệp`} aside={<Link to={`/khoa-hoc/${course.id}/ra-soat`} className="btn sm ghost"><FileDiff size={14} />Rà soát học liệu</Link>} flush>
            {own.length === 0 ? <Empty title="Chưa có tài liệu">Nhập tệp ở trên hoặc chọn từ kho.</Empty>
              : <DocTable docs={own} extra={(d) => <DocVersionTools doc={d} versions={versions} />} onDelete={async (d) => { await api.deleteDocument(d.id); await refresh(); }} />}
          </Card>
        </div>
      </div>
    </PageFrame>
  );
}
export default withCourse(Inner);
