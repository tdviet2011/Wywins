// Trang thông báo: câu trả lời của giảng viên, lời mời học nhóm, nhắc lịch; đánh dấu đã xem.
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Empty } from '@/components/ui';
import { useApp } from '@/services/store/AppStore';
import { api } from '@/services/api';

export default function Notifications() {
  const { notifications, user, refresh } = useApp();
  const unread = notifications.filter((n) => !n.read).length;
  return (
    <PageFrame crumbs={[{ label: 'Thông báo' }]}>
      <PageHead title="Thông báo" lead={unread ? `${unread} thông báo chưa xem` : undefined} actions={unread > 0 ? <button className="btn" onClick={async () => { await api.markRead(user!.role); await refresh(); }}>Đánh dấu đã xem hết</button> : undefined} />
      <div style={{ maxWidth: 720 }}>
        <Card flush>
          {notifications.length === 0 ? <Empty icon={<Bell size={28} strokeWidth={1.3} />} title="Chưa có thông báo" /> : notifications.map((n) => (
            <Link key={n.id} to={n.link} className="list-item" onClick={() => api.markRead(user!.role).then(refresh)}>
              <div style={{ flex: 1 }}><h4>{n.text}</h4><p className="small muted">{n.at}</p></div>
              {!n.read && <span className="badge ok">Mới</span>}
            </Link>
          ))}
        </Card>
      </div>
    </PageFrame>
  );
}
