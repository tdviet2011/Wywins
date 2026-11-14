// Bọc các trang của một khóa học (/khoa-hoc/:id/...): lấy khóa theo id trên URL, đang tải thì báo đang tải, không có thì báo không tìm thấy.
import type { ComponentType } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FolderX } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { Card } from '@/components/ui';
import { useApp } from '@/services/store/AppStore';
import type { Course } from '@/types/domain';

/** Bọc một trang cần khóa học: lấy khóa theo :id, chưa có thì hiện trạng thái trống. */
export function withCourse(Inner: ComponentType<{ course: Course }>) {
  return function CourseGate() {
    const { id = '' } = useParams();
    const { getCourse, loading } = useApp();
    const course = getCourse(id);
    if (course) return <Inner course={course} />;
    return (
      <PageFrame crumbs={[{ label: 'Khóa học', to: '/' }, { label: loading ? 'Đang tải…' : 'Không tìm thấy' }]}>
        <Card>
          <div className="empty">
            <FolderX size={32} strokeWidth={1.3} />
            <h2>{loading ? 'Đang tải khóa học…' : 'Không tìm thấy khóa học'}</h2>
            {!loading && <p>Khóa học này chưa tồn tại. <Link to="/" style={{ textDecoration: 'underline' }}>Về trang tổng quan</Link></p>}
          </div>
        </Card>
      </PageFrame>
    );
  };
}
