// Thanh điều hướng bên trái: menu khác nhau cho giảng viên và học viên, số câu hỏi chờ / thông báo chưa đọc, khối học nhóm.
import { NavLink } from 'react-router-dom';
import { Home, BookOpen, FileText, Video, MessagesSquare, Bell } from 'lucide-react';
import { StudyTables } from '@/components/StudyTables';
import { useApp } from '@/services/store/AppStore';
import { Logo } from './Logo';

export function Sidebar() {
  const { user, questions, notifications } = useApp();
  const pending = questions.filter((q) => q.status === 'chua-tra-loi').length;
  const unread = notifications.filter((n) => !n.read).length;
  const teacher = user?.role === 'giang-vien';

  return (
    <aside className="sidebar">
      <div className="brand">
        <Logo />
        <div><div className="brand-name">MOOCraft <em>AI</em></div><div className="brand-sub">Trợ lý giảng dạy thông minh</div></div>
      </div>
      <div className="nav-label">Điều hướng</div>
      {teacher ? (
        <nav className="nav">
          <NavLink to="/" end><Home size={17} />Trang chủ</NavLink>
          <NavLink to="/khoa-hoc"><BookOpen size={17} />Khóa học</NavLink>
          <NavLink to="/tai-lieu"><FileText size={17} />Tài liệu</NavLink>
          <NavLink to="/video"><Video size={17} />Video và bản thu</NavLink>
          <NavLink to="/hop-cau-hoi"><MessagesSquare size={17} />Câu hỏi{pending > 0 && <span className="count">{pending}</span>}</NavLink>
        </nav>
      ) : (
        <nav className="nav">
          <NavLink to="/" end><Home size={17} />Trang chủ</NavLink>
          <NavLink to="/thong-bao"><Bell size={17} />Thông báo{unread > 0 && <span className="count">{unread}</span>}</NavLink>
        </nav>
      )}
      <StudyTables />
      <div className="sidebar-foot">
        <div className="status"><span className="pulse-dot" />Hệ thống hoạt động</div>
        <div className="ver">MOOCraft AI · v4</div>
      </div>
      <p className="copyright side-copy">© {new Date().getFullYear()} Thân Đức Việt</p>
    </aside>
  );
}
