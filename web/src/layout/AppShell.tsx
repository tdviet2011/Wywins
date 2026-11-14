// Khung chung sau khi đăng nhập: thanh bên trái + nội dung trang. Chưa đăng nhập thì chuyển về /dang-nhap.
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { useApp } from '@/services/store/AppStore';

export function AppShell() {
  const { user, authLoading } = useApp();
  const loc = useLocation();
  if (authLoading) return <div className="login"><p className="muted mono">Đang tải…</p></div>;
  if (!user) return <Navigate to="/dang-nhap" replace state={{ from: loc.pathname + loc.search }} />;
  return <div className="shell"><Sidebar /><Outlet /></div>;
}
