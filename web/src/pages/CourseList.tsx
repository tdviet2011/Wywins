// Danh sách khóa học của giảng viên, có tìm kiếm và lọc theo trạng thái.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FilePlus2, Search } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Empty } from '@/components/ui';
import { CourseCards } from '@/components/CourseTable';
import { useApp } from '@/services/store/AppStore';

export default function CourseList() {
  const { courses } = useApp();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const list = courses.filter((c) => (!status || c.status === status) && `${c.code} ${c.title}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <PageFrame crumbs={[{ label: 'Khóa học' }]}>
      <PageHead title="Khóa học" lead={`${courses.length} khóa học, ${courses.filter((c) => c.status === 'da-xuat-ban').length} đã xuất bản`} actions={<Link to="/khoa-hoc/moi" className="btn primary"><FilePlus2 size={16} />Tạo khóa mới</Link>} />
      <Card flush>
        <div className="toolbar">
          <div className="grow" style={{ position: 'relative' }}><Search size={15} style={{ position: 'absolute', left: 11, top: 10.5, color: 'var(--text-3)' }} /><input className="input" style={{ paddingLeft: 32, width: '100%' }} placeholder="Tìm theo mã hoặc tên khóa" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Mọi trạng thái</option><option value="nhap">Bản nháp</option><option value="dang-soan">Đang soạn</option><option value="cho-duyet">Chờ duyệt</option><option value="da-xuat-ban">Đã xuất bản</option>
          </select>
        </div>
        {list.length === 0 ? <Empty title={courses.length ? 'Không có khóa nào khớp' : 'Chưa có khóa học nào'} /> : <div className="tp-cardpad"><CourseCards courses={list} /></div>}
      </Card>
    </PageFrame>
  );
}
