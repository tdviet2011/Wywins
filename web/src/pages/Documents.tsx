// Kho tài liệu: mọi tài liệu gốc của các khóa; tải tệp mới vào một khóa, mở xem, xóa.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Empty } from '@/components/ui';
import { DocTable } from '@/components/DocTable';
import { UploadBox } from '@/components/UploadBox';
import { DocVersionTools, useDocVersions } from '@/components/DocVersionTools';
import { useApp } from '@/services/store/AppStore';
import { api } from '@/services/api';

/** Kho tài liệu: mọi tệp của mọi khóa; nhập tệp mới vào một khóa, xem, tải về, xóa. */
export default function Documents() {
  const { documents, courses, refresh } = useApp();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('');
  const [target, setTarget] = useState('');
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [versions] = useDocVersions(); // số phiên bản tài liệu (v1 → v2)
  const dest = target || courses[0]?.id || '';
  const list = documents.filter((d) => (!filter || d.courseId === filter) && d.name.toLowerCase().includes(q.toLowerCase()));

  const upload = async (files: File[]) => {
    setBusy(true); setErr('');
    try { for (const f of files) await api.uploadDocument(dest, f, rights); await refresh(); } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  };

  return (
    <PageFrame crumbs={[{ label: 'Tài liệu' }]}>
      <PageHead title="Tài liệu" lead="Tất cả tài liệu gốc của các khóa. Nhập tệp mới, mở xem hoặc xóa." />
      {courses.length === 0 ? (
        <Card><Empty title="Chưa có khóa học nào" actions={<Link to="/khoa-hoc/moi" className="btn primary">Tạo khóa đầu tiên</Link>}>Tài liệu luôn thuộc về một khóa. Hãy tạo khóa trước.</Empty></Card>
      ) : (
        <div className="stack">
          <Card title="Nhập tài liệu">
            <div className="flex gap-16 wrap mb-16" style={{ alignItems: 'flex-end' }}>
              <div className="field" style={{ margin: 0, minWidth: 260 }}><label>Thêm vào khóa</label>
                <select className="select" value={dest} onChange={(e) => setTarget(e.target.value)}>{courses.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}</select></div>
              <label className="check" style={{ paddingBottom: 8 }}><input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} />Tôi có quyền sử dụng các tài liệu này</label>
            </div>
            <UploadBox onFiles={upload} disabled={busy || !rights} />
            {!rights && <div className="small muted mt-8">Hãy xác nhận quyền sử dụng ở trên để bật việc tải tệp.</div>}
            {busy && <div className="small muted mt-8">Đang tải lên…</div>}
            {err && <div className="note err mt-12">{err}</div>}
          </Card>
          <Card flush>
            <div className="toolbar">
              <div className="grow" style={{ position: 'relative' }}><Search size={15} style={{ position: 'absolute', left: 11, top: 10.5, color: 'var(--text-3)' }} /><input className="input" style={{ paddingLeft: 32, width: '100%' }} placeholder="Tìm theo tên tệp" value={q} onChange={(e) => setQ(e.target.value)} /></div>
              <select className="select" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">Mọi khóa</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select>
              <span className="small muted">{list.length} tệp</span>
            </div>
            {list.length === 0 ? <Empty title="Chưa có tài liệu nào">Nhập tệp ở khung phía trên.</Empty>
              : <DocTable docs={list} showCourse extra={(d) => <DocVersionTools doc={d} versions={versions} />} onDelete={async (d) => { if (window.confirm(`Xóa "${d.name}"?`)) { await api.deleteDocument(d.id); await refresh(); } }} />}
          </Card>
        </div>
      )}
    </PageFrame>
  );
}
