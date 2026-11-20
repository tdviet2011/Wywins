// Thanh điều hướng bên trái: menu theo vai trò (cấu hình ở nav.ts), các mục gom thành nhóm xổ/thu,
// số câu hỏi chờ / thông báo chưa đọc, khối học nhóm. Trên điện thoại là ngăn kéo (xem AppShell).
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, X } from 'lucide-react';
import { StudyTables } from '@/components/StudyTables';
import { useApp } from '@/services/store/AppStore';
import { Logo } from './Logo';
import { useDrawer } from './drawer';
import { TEACHER_NAV, LEARNER_NAV, isGroup, type NavCtx, type NavGroup, type NavItem, type BadgeKey } from './nav';

const STORE_KEY = 'mooc-nav-open';
/** Đọc/ghi trạng thái mở-đóng nhóm trong localStorage (bọc try/catch vì có thể bị chặn). */
const loadOpen = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') ?? {}; } catch { return {}; } };
const saveOpen = (v: Record<string, boolean>) => { try { localStorage.setItem(STORE_KEY, JSON.stringify(v)); } catch { /* bỏ qua */ } };

/** Mục có đang được mở (khớp đường dẫn hiện tại) không. */
function itemActive(path: string, to: string, it: Pick<NavItem, 'end' | 'match'>) {
  if (it.end) return path === to;
  return path === to || path.startsWith(to + '/') || (it.match ?? []).some((p) => path.startsWith(p));
}

export function Sidebar() {
  const { user, questions, notifications, courses } = useApp();
  const { open: drawerOpen, setOpen: setDrawer } = useDrawer();
  const { pathname } = useLocation();
  const teacher = user?.role === 'giang-vien';
  const counts: Record<BadgeKey, number> = {
    pending: questions.filter((q) => q.status === 'chua-tra-loi').length,
    unread: notifications.filter((n) => !n.read).length,
  };
  const ctx: NavCtx = { courses };
  const entries = teacher ? TEACHER_NAV : LEARNER_NAV;
  const resolve = (it: NavItem) => (typeof it.to === 'function' ? it.to(ctx) : it.to);
  const groupActive = (g: NavGroup) => (g.match ?? []).some((p) => pathname.startsWith(p)) || g.items.some((it) => { const to = resolve(it); return to != null && itemActive(pathname, to, it); });

  const [openMap, setOpenMap] = useState<Record<string, boolean>>(loadOpen);
  // nhóm chứa trang đang mở thì tự mở
  useEffect(() => {
    const g = entries.find((e): e is NavGroup => isGroup(e) && groupActive(e));
    if (g) setOpenMap((m) => (m[g.id] ? m : { ...m, [g.id]: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, teacher]);
  const toggle = (id: string) => setOpenMap((m) => { const n = { ...m, [id]: !m[id] }; saveOpen(n); return n; });

  // mở ngăn kéo trên điện thoại thì đưa tiêu điểm vào nút đóng để dùng bàn phím ngay
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (drawerOpen) closeRef.current?.focus(); }, [drawerOpen]);

  const renderItem = (it: NavItem, key: string) => {
    const to = resolve(it);
    if (to == null) return null;
    const on = itemActive(pathname, to, it);
    const Icon = it.icon;
    const n = it.badge ? counts[it.badge] : 0;
    return (
      <Link key={key} to={to} className={on ? 'active' : ''} aria-current={on ? 'page' : undefined}>
        <Icon size={17} aria-hidden="true" />{it.label}
        {n > 0 && <span className="count" aria-label={`${n} mục mới`}>{n}</span>}
      </Link>
    );
  };

  return (
    <aside id="menu-chinh" className={`sidebar ${drawerOpen ? 'open' : ''}`} aria-label="Menu chính">
      <div className="brand">
        <Logo />
        <div><div className="brand-name">MOOCraft <em>AI</em></div><div className="brand-sub">Trợ lý giảng dạy thông minh</div></div>
        <button ref={closeRef} className="icon-btn drawer-close" onClick={() => setDrawer(false)} aria-label="Đóng menu"><X size={20} /></button>
      </div>
      <nav className="nav" aria-label={teacher ? 'Menu giảng viên' : 'Menu học viên'}>
        {entries.map((e, i) => {
          if (!isGroup(e)) return renderItem(e, `i${i}`);
          const visible = e.items.filter((it) => resolve(it) != null);
          if (visible.length === 0 && !e.widget) return null; // nhóm rỗng thì ẩn
          const open = !!openMap[e.id];
          const active = groupActive(e);
          const Icon = e.icon;
          const sum = e.items.reduce((s, it) => s + (it.badge ? counts[it.badge] : 0), 0);
          return (
            <div key={e.id} className={`nav-group ${open ? 'open' : ''} ${active ? 'has-active' : ''}`}>
              <button type="button" className="nav-group-btn" aria-expanded={open} aria-controls={`nhom-${e.id}`} onClick={() => toggle(e.id)}>
                <Icon size={17} aria-hidden="true" /><span className="nav-group-label">{e.group}</span>
                {!open && sum > 0 && <span className="count" aria-label={`${sum} mục mới`}>{sum}</span>}
                <ChevronDown size={16} className="chev" aria-hidden="true" />
              </button>
              <div id={`nhom-${e.id}`} className="nav-sub" hidden={!open}>
                {e.items.map((it, j) => renderItem(it, `${e.id}-${j}`))}
                {e.widget === 'study' && <StudyTables />}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="sidebar-foot">
        <div className="status"><span className="pulse-dot" />Hệ thống hoạt động</div>
        <div className="ver">MOOCraft AI · v4</div>
      </div>
      <p className="copyright side-copy">© {new Date().getFullYear()} Thân Đức Việt</p>
    </aside>
  );
}
