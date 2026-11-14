// Khung của mỗi trang: thanh trên cùng (đường dẫn breadcrumb, chuông thông báo, tài khoản, đăng xuất) và vùng nội dung.
import { Fragment, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { Bell, LogOut, UserRound } from 'lucide-react';
import { api } from '@/services/api';
import { useApp } from '@/services/store/AppStore';

export interface Crumb { label: string; to?: string }

export function PageFrame({ crumbs, children }: { crumbs: Crumb[]; children: ReactNode }) {
  const { user, logout, notifications, refresh } = useApp();
  const teacher = user?.role === 'giang-vien';
  const unread = notifications.filter((n) => !n.read).length;
  const [open, setOpen] = useState(false);
  const [bell, setBell] = useState(false);
  // chuông tự cập nhật mỗi 30 giây để thấy lời mời mới
  useEffect(() => { const t = setInterval(() => { void refresh(); }, 30000); return () => clearInterval(t); }, [refresh]);
  const readAll = async () => { await api.markRead(user!.role); await refresh(); };
  const nav = useNavigate();

  return (
    <div className="main">
      <header className="topbar">
        <nav className="crumbs">
          {crumbs.map((c, i) => (
            <Fragment key={i}>
              {i > 0 && <span className="sep">/</span>}
              {c.to && i < crumbs.length - 1 ? <Link to={c.to}>{c.label}</Link> : <span className={i === crumbs.length - 1 ? 'current' : ''}>{c.label}</span>}
            </Fragment>
          ))}
        </nav>
        <div className="topbar-right">
          <div className="bell-wrap">
            <button className="icon-btn" title="Thông báo" onClick={() => { setBell((b) => !b); setOpen(false); }}>
              <Bell size={18} />{unread > 0 && <span className="count">{unread > 9 ? '9+' : unread}</span>}
            </button>
            {bell && (
              <div className="bell-panel">
                <div className="bell-head"><span>Thông báo</span>{unread > 0 && <button onClick={readAll}>Đánh dấu đã xem</button>}</div>
                <div className="bell-list">
                  {notifications.length === 0 && <div className="bell-empty">Chưa có thông báo nào.</div>}
                  {notifications.slice(0, 12).map((n) => (
                    <button key={n.id} className={`bell-item ${n.read ? '' : 'new'}`} onClick={() => { setBell(false); void readAll(); nav(n.link); }}>
                      <div className="t">{n.text}</div><div className="at">{n.at}</div>
                    </button>
                  ))}
                </div>
                <Link className="bell-foot" to="/thong-bao" onClick={() => setBell(false)}>Xem tất cả</Link>
              </div>
            )}
          </div>
          <div style={{ position: 'relative' }}>
            <button className="user-menu" onClick={() => { setOpen((o) => !o); setBell(false); }}>
              <div className="avatar">{(user?.name.trim().split(' ').slice(-1)[0] || '?')[0]}</div>
              <div><div className="name">{[user?.title, user?.name].filter(Boolean).join(' ')}</div><div className="role">{teacher ? 'Giảng viên' : 'Học viên'}</div></div>
            </button>
            {open && (
              <div className="menu">
                <button className="btn ghost sm" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={() => { setOpen(false); nav('/ho-so'); }}><UserRound size={14} />Hồ sơ của tôi</button>
                <button className="btn ghost sm" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={async () => { setOpen(false); await logout(); nav('/dang-nhap'); }}><LogOut size={14} />Đăng xuất</button>
              </div>
            )}
          </div>
        </div>
      </header>
      <div className="page">{children}</div>
    </div>
  );
}
