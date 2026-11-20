/**
 * Trang "Tổng kết học nhóm" (/hoc-chung/tong-ket): xem lại các bản tổng kết đã chia sẻ cho mình
 * và bản nháp mình đang soạn (kể cả khi bàn đã đóng). ?id=... mở và tô sáng một bản (đi từ thông báo).
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardCheck } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Empty } from '@/components/ui';
import { SummaryEditor, SummaryView } from '@/components/StudySummary';
import { summariesApi, type StudySummaryDoc } from '@/services/api-summaries';
import { useApp } from '@/services/store/AppStore';

export default function StudySummaries() {
  const { user } = useApp();
  const [docs, setDocs] = useState<StudySummaryDoc[] | null>(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState<'all' | 'mine-tasks' | 'open-tasks'>('all');
  const [params] = useSearchParams();
  const focus = params.get('id');
  useEffect(() => { summariesApi.mine().then(setDocs).catch((e) => setErr(e instanceof Error ? e.message : 'Không tải được')); }, []);
  // Đi từ thông báo (?id=...): cuộn tới bản tổng kết đó.
  useEffect(() => { if (focus && docs) document.getElementById(`tk-${focus}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [focus, docs]);
  const replace = (d: StudySummaryDoc | null, id?: string) => setDocs((xs) => (xs ?? []).flatMap((x) => (x.id === (d?.id ?? id) ? (d ? [d] : []) : [x])));
  const me = user?.id ?? '';
  const drafts = (docs ?? []).filter((d) => d.status === 'nhap');
  const shared = (docs ?? []).filter((d) => d.status === 'da-chia-se').filter((d) =>
    filter === 'all' ? true : filter === 'mine-tasks' ? d.tasks.some((x) => x.assigneeId === me) : d.tasks.some((x) => x.assigneeId === me && !x.done));
  const openMine = (docs ?? []).reduce((n, d) => n + (d.status === 'da-chia-se' ? d.tasks.filter((x) => x.assigneeId === me && !x.done).length : 0), 0);
  return (
    <PageFrame crumbs={[{ label: 'Học nhóm', to: '/hoc-chung' }, { label: 'Tổng kết' }]}>
      <PageHead title="Tổng kết học nhóm" lead={openMine ? `Bạn còn ${openMine} nhiệm vụ chưa xong.` : 'Nội dung thảo luận, kết luận và nhiệm vụ của các buổi học nhóm bạn đã tham gia.'} />
      {err && <div className="note warn mb-16">{err}</div>}
      <div className="ssum ssum-page">
        {drafts.length > 0 && (
          <Card title="Bản nháp của tôi" sub="Chỉ bạn thấy. Kiểm tra, sửa rồi bấm Duyệt & chia sẻ.">
            <div className="card-body ssum-list">{drafts.map((d) => <SummaryEditor key={d.id + d.updatedAt} doc={d} onChange={replace} />)}</div>
          </Card>
        )}
        <div className="ssum-filter" role="group" aria-label="Lọc">
          <button type="button" className={`btn sm ${filter === 'all' ? 'soft' : ''}`} onClick={() => setFilter('all')}>Tất cả</button>
          <button type="button" className={`btn sm ${filter === 'mine-tasks' ? 'soft' : ''}`} onClick={() => setFilter('mine-tasks')}>Có việc của tôi</button>
          <button type="button" className={`btn sm ${filter === 'open-tasks' ? 'soft' : ''}`} onClick={() => setFilter('open-tasks')}>Việc của tôi chưa xong</button>
        </div>
        {docs && shared.length === 0 ? (
          <Card><Empty icon={<ClipboardCheck size={28} strokeWidth={1.3} />} title="Chưa có bản tổng kết nào">Khi chủ bàn duyệt và chia sẻ bản tổng kết buổi học nhóm, bản đó sẽ hiện ở đây.</Empty></Card>
        ) : (
          <div className="ssum-list">{shared.map((d) => <SummaryView key={d.id} doc={d} me={me} open highlight={d.id === focus} onChange={replace} />)}</div>
        )}
      </div>
    </PageFrame>
  );
}
