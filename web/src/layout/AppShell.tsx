// Khung chung sau khi đăng nhập: thanh bên trái + nội dung trang. Chưa đăng nhập thì chuyển về /dang-nhap.
// Trên điện thoại (< 900px) thanh bên thành ngăn kéo: mở bằng nút ☰, có lớp phủ, đóng khi đổi trang hoặc bấm Esc.
import { useEffect, useMemo, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { DrawerContext } from './drawer';
import { useApp } from '@/services/store/AppStore';
import { RoleWelcome } from '@/components/RoleWelcome';

export function AppShell() {
  const { user, authLoading } = useApp();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const drawer = useMemo(() => ({ open, setOpen }), [open]);

  // đổi trang thì đóng ngăn kéo
  useEffect(() => { setOpen(false); }, [loc.pathname]);
  // Esc đóng ngăn kéo; khi mở thì khóa cuộn nền
  useEffect(() => {
    if (!open) return;
    const trigger = document.querySelector<HTMLButtonElement>('.menu-btn');
    const main = document.querySelector<HTMLElement>('.shell > .main');
    if (main) main.inert = true;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
      if (e.key !== 'Tab') return;
      const items = Array.from(document.querySelectorAll<HTMLElement>('#menu-chinh a[href], #menu-chinh button:not(:disabled), #menu-chinh input:not(:disabled)')).filter((el) => el.getClientRects().length > 0);
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    const desktop = window.matchMedia('(min-width: 901px)');
    const onResize = () => { if (desktop.matches) setOpen(false); };
    desktop.addEventListener('change', onResize);
    window.addEventListener('keydown', onKey);
    document.body.classList.add('drawer-open');
    return () => {
      window.removeEventListener('keydown', onKey);
      desktop.removeEventListener('change', onResize);
      document.body.classList.remove('drawer-open');
      if (main) main.inert = false;
      if (document.activeElement?.closest('#menu-chinh')) trigger?.focus();
    };
  }, [open]);

  if (authLoading) return <div className="login"><p className="muted mono">Đang tải…</p></div>;
  if (!user) return <Navigate to="/dang-nhap" replace state={{ from: loc.pathname + loc.search }} />;
  return (
    <DrawerContext.Provider value={drawer}>
      <a className="skip-link" href="#noi-dung">Bỏ qua menu, tới nội dung</a>
      <div className={`shell ${open ? 'drawer-on' : ''}`}>
        <Sidebar />
        {open && <div className="drawer-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
        <Outlet />
      </div>
      <RoleWelcome /> {/* lần đầu vào bằng Google: chọn học viên / giảng viên */}
    </DrawerContext.Provider>
  );
}
