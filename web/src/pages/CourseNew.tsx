// Tạo khóa học mới: mã học phần, tên khóa, số buổi, đối tượng học viên.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card } from '@/components/ui';
import { api } from '@/services/api';
import { useApp } from '@/services/store/AppStore';

export default function CourseNew() {
  const nav = useNavigate();
  const { refresh } = useApp();
  const [weeks, setWeeks] = useState(9);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [audience, setAudience] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  return (
    <PageFrame crumbs={[{ label: 'Khóa học', to: '/khoa-hoc' }, { label: 'Tạo khóa mới' }]}>
      <PageHead title="Tạo khóa mới" lead="Chỉ cần thông tin cơ bản. Bạn tải tài liệu ở bước tiếp theo." />
      <div style={{ maxWidth: 640 }}>
        <Card>
          <form onSubmit={async (e) => {
            e.preventDefault(); setBusy(true); setErr('');
            try { const c = await api.createCourse({ code: code.trim(), title: title.trim(), audience: audience.trim(), weeks }); await refresh(); nav(`/khoa-hoc/${c.id}/tai-lieu`); }
            catch (x) { setErr((x as Error).message); setBusy(false); }
          }}>
            <div className="grid half" style={{ gap: 16 }}>
              <div className="field"><label>Mã học phần</label><input className="input" required placeholder="KT101" value={code} onChange={(e) => setCode(e.target.value)} /></div>
              <div className="field"><label>Số buổi</label><div className="seg">{[6, 9, 12, 15].map((w) => <button type="button" key={w} className={w === weeks ? 'on' : ''} onClick={() => setWeeks(w)}>{w}</button>)}</div></div>
            </div>
            <div className="field"><label>Tên khóa học</label><input className="input" required placeholder="Kinh tế vi mô căn bản" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
            <div className="field"><label>Đối tượng học viên</label><textarea className="textarea" placeholder="Sinh viên năm nhất khối kinh tế" value={audience} onChange={(e) => setAudience(e.target.value)} /></div>
            {err && <div className="note err mb-16">{err}</div>}
            <div className="flex gap-8"><button className="btn primary" disabled={busy || !code.trim() || !title.trim()}>Tạo khóa và tải tài liệu</button><button type="button" className="btn ghost" onClick={() => nav('/khoa-hoc')}>Hủy</button></div>
          </form>
        </Card>
      </div>
    </PageFrame>
  );
}
