/**
 * Trang học nhóm: lịch học, các bàn đang mở, mở bàn mới; khi đã ngồi bàn thì hiện LiveTable (lớp học trực tiếp).
 * Giảng viên xin vào bàn của học viên và chờ duyệt.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Users, LogOut, Trash2, Plus, Lock, Link2, KeyRound, Hand } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Empty } from '@/components/ui';
import { initial, JoinButton, useStudySummary } from '@/components/StudyTables';
import { Hero } from '@/components/Tech';
import { GrowTree } from '@/components/GrowTree';
import { LiveTable } from '@/components/LiveTable';
import { StudySchedules, InviteByName } from '@/components/StudyExtras';
import { useApp } from '@/services/store/AppStore';
import { useStudy } from '@/lib/useStudy';
import { api, type StudyInvite } from '@/services/api';
import type { StudyTable } from '@/types/study';

function TeacherView() {
  const { user } = useApp();
  const { s, reload } = useStudySummary();
  const [mine, setMine] = useState<StudyTable | null>(null);
  const [err, setErr] = useState('');
  const { courses } = useApp();
  const [name, setName] = useState('');
  const [courseId, setCourseId] = useState('');
  const [pass, setPass] = useState('');
  const [newPw, setNewPw] = useState('');
  const [copied, setCopied] = useState(false);
  const copyLink = async (id: string) => {
    const link = `${window.location.origin}/hoc-chung?moi=${id}`;
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { window.prompt('Sao chép liên kết mời:', link); }
  };
  const myId = s?.myTableId ?? null;
  useEffect(() => { if (!myId) { setMine(null); return; } api.study.mine().then(setMine).catch(() => undefined); }, [myId, s]);
  useEffect(() => { if (!myId) return; const t = setInterval(() => api.study.ping(myId).catch(() => undefined), 30000); return () => clearInterval(t); }, [myId]);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); setErr(''); } catch (e) { setErr(e instanceof Error ? e.message : 'Có lỗi xảy ra'); } await reload(); };
  const byTable = new Map<string, { name: string; people: string[] }>();
  for (const x of s?.students ?? []) { const g = byTable.get(x.tableId) ?? { name: x.table, people: [] }; g.people.push(x.name); byTable.set(x.tableId, g); }
  return (
    <PageFrame crumbs={[{ label: 'Học nhóm' }]}>
      {!mine && <PageHead title="Học nhóm của học viên" lead="Mở bàn riêng để giảng bài, hoặc bấm Xin tham gia ở bàn của học viên để người mở bàn duyệt." />}
      {err && <div className="note err mb-16">{err}</div>}
      {!mine && <div className="mb-16"><StudySchedules onOpened={() => window.location.reload()} /></div>}
      <div className="grid two" style={mine ? { gridTemplateColumns: 'minmax(0, 1fr)' } : undefined}>
        {!mine && <Card title="Các bàn đang mở" flush>
          {s && byTable.size === 0 && <div className="card-body muted">Chưa có bàn nào đang mở.</div>}
          {[...byTable.entries()].map(([tid, g]) => {
            const st = s?.requests?.[tid];
            return (
              <div key={tid} className="list-item" style={{ cursor: 'default' }}>
                <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13.5 }}>{g.name}</b><div className="small muted">{g.people.join(', ')}</div></div>
                {tid === myId ? <span className="chip">Đang ngồi</span>
                  : st === 'cho' ? <span className="chip">Đã gửi yêu cầu</span>
                  : <button className="btn sm" onClick={() => act(() => api.study.request(tid))}><Hand size={14} />{st === 'tu-choi' ? 'Xin lại' : 'Xin tham gia'}</button>}
              </div>
            );
          })}
          {Object.values(s?.requests ?? {}).includes('tu-choi') && <div className="card-body small muted">Một số yêu cầu đã bị người mở bàn từ chối.</div>}
        </Card>}
        {!mine && (
          <Card title="Mở bàn mới">
            <form className="card-body" onSubmit={async (e) => { e.preventDefault(); if (!name.trim()) return; await act(() => api.study.create(name, courseId || undefined, pass || undefined)); setName(''); setPass(''); setCourseId(''); }}>
              <div className="field"><label htmlFor="tn">Tên bàn</label><input id="tn" className="input" placeholder="Ví dụ: Giải đáp Vi mô tối nay" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></div>
              <div className="field"><label htmlFor="tp">Mật khẩu bàn (tùy chọn)</label><input id="tp" className="input" type="password" autoComplete="new-password" placeholder="Để trống = bàn công khai" value={pass} maxLength={40} onChange={(e) => setPass(e.target.value)} /></div>
              <div className="field"><label htmlFor="tc">Khóa học (tùy chọn)</label><select id="tc" className="select" value={courseId} onChange={(e) => setCourseId(e.target.value)}><option value="">Không gắn khóa học</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}</select></div>
              <button className="btn primary" disabled={name.trim().length < 2}><Plus size={15} />Mở bàn</button>
            </form>
          </Card>
        )}
        {mine ? (
          <div className="round-wrap">
            {user && <LiveTable key={mine.id} t={mine} me={user.id} menu=<>
<button className="lt-mi" onClick={() => copyLink(mine.id)}><Link2 size={15} />{copied ? 'Đã chép liên kết mời' : 'Chép liên kết mời bạn'}</button>
<InviteByName tableId={mine.id} />
            {mine.ownerId === user?.id && (
              <form className="lt-mi-form" onSubmit={async (e) => { e.preventDefault(); await act(() => api.study.setPassword(mine.id, newPw)); setNewPw(''); }}>
                <input className="input" type="password" autoComplete="new-password" placeholder={mine.locked ? 'Đổi mật khẩu bàn (để trống = bỏ)' : 'Đặt mật khẩu cho bàn'} value={newPw} maxLength={40} onChange={(e) => setNewPw(e.target.value)} />
                <button className="btn" disabled={!newPw && !mine.locked}><KeyRound size={15} />{newPw ? 'Lưu' : 'Bỏ mật khẩu'}</button>
              </form>
            )}
<button className="lt-mi" onClick={() => act(() => api.study.leave(mine.id))}><LogOut size={15} />Rời bàn</button>
{mine.ownerId === user?.id && <button className="lt-mi danger" onClick={() => { if (window.confirm('Xóa bàn này? Mọi người sẽ rời bàn.')) void act(() => api.study.remove(mine.id)); }}><Trash2 size={15} />Xóa bàn</button>}
</> />}
            <GrowTree ageSec={mine.ageSec} />
            {mine.pendingRequests.length > 0 && (
              <div className="note mt-12" style={{ display: 'grid', gap: 8 }}>
                {mine.pendingRequests.map((r) => (
                  <div key={r.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ flex: 1, minWidth: 140 }}><b>{r.title ? r.title + ' ' : ''}{r.name}</b> (giảng viên) xin tham gia bàn.</span>
                    <button className="btn sm primary" onClick={() => act(() => api.study.approve(r.id))}>Đồng ý</button>
                    <button className="btn sm ghost" onClick={() => act(() => api.study.decline(r.id))}>Từ chối</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : myId ? <div className="muted">Đang vào bàn…</div>
          : <Card title="Bàn của tôi"><Empty icon={<Users size={30} strokeWidth={1.3} />} title="Bạn chưa ngồi bàn nào">Bấm "Xin tham gia" ở một bàn. Khi người mở bàn đồng ý, bàn sẽ hiện ở đây.</Empty></Card>}
      </div>
    </PageFrame>
  );
}

export default function StudyTogether() {
  const { user } = useApp();
  return user?.role === 'giang-vien' ? <TeacherView /> : <LearnerView />;
}

function LearnerView() {
  const { user, courses } = useApp();
  const { tables, mine, error, loaded, create, join, leave, remove, setPassword, approve, decline } = useStudy();
  const [name, setName] = useState('');
  const [courseId, setCourseId] = useState('');
  const [pass, setPass] = useState('');
  const [newPw, setNewPw] = useState('');
  const [copied, setCopied] = useState(false);
  const [params, setParams] = useSearchParams();
  const inviteId = params.get('moi');
  const [invite, setInvite] = useState<StudyInvite | null>(null);
  const [inviteErr, setInviteErr] = useState('');
  const [invPw, setInvPw] = useState('');
  useEffect(() => {
    if (!inviteId) { setInvite(null); return; }
    api.study.invite(inviteId).then((i) => { setInvite(i); setInviteErr(''); }).catch((e) => setInviteErr(e instanceof Error ? e.message : 'Lời mời không còn hiệu lực'));
  }, [inviteId]);
  const copyLink = async (id: string) => {
    const link = `${window.location.origin}/hoc-chung?moi=${id}`;
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { window.prompt('Sao chép liên kết mời:', link); }
  };
  const others = tables.filter((t) => !t.joined);
  const teachersHere = mine?.members.filter((x) => x.role === 'giang-vien') ?? [];
  const teacherKey = teachersHere.map((x) => x.userId).join(',');
  const [seenKey, setSeenKey] = useState<string | null>(null);
  const [flash, setFlash] = useState('');
  useEffect(() => {
    if (!mine) { setSeenKey(null); return; }
    if (seenKey !== null && teacherKey !== seenKey) {
      const fresh = teachersHere.filter((x) => !seenKey.split(',').includes(x.userId));
      if (fresh.length) { setFlash(`${fresh.map((x) => `${x.title ? x.title + ' ' : ''}${x.name}`).join(', ')} (giảng viên) vừa vào bàn.`); setTimeout(() => setFlash(''), 10000); }
    }
    setSeenKey(teacherKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacherKey, mine?.id]);
  const published = courses.filter((c) => c.status === 'da-xuat-ban');

  return (
    <PageFrame crumbs={[{ label: 'Bàn học nhóm' }]}>
      {!mine && <Hero light art={false} eyebrow="Bàn học nhóm" title="Bàn học nhóm" lead="Rủ bạn ngồi chung một bàn, cùng học và trao đổi." />}
      {error && <div className="note err mb-16">{error}</div>}
      {inviteErr && <div className="note err mb-16">{inviteErr}</div>}
      {flash && <div className="note mb-16 gv-flash">🎓 {flash}</div>}
      {teachersHere.length > 0 && <div className="note mb-16 gv-here"><b>Giảng viên đang trong bàn:</b> {teachersHere.map((x) => `${x.title ? x.title + ' ' : ''}${x.name}`).join(', ')}</div>}
      {invite && !invite.joined && (
        <div className="note mb-16" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ flex: 1, minWidth: 200 }}>Bạn được mời vào bàn <b>{invite.name}</b> ({invite.memberCount}/{invite.capacity} chỗ){invite.locked && ' · bàn có mật khẩu'}.</span>
          {invite.locked && <input className="input" type="password" placeholder="Mật khẩu bàn" value={invPw} onChange={(e) => setInvPw(e.target.value)} style={{ width: 150 }} />}
          <button className="btn primary" disabled={invite.memberCount >= invite.capacity || (invite.locked && !invPw)} onClick={async () => { await join(invite.id, invPw); setInvPw(''); setParams({}, { replace: true }); }}>Vào bàn</button>
          <button className="btn ghost" onClick={() => setParams({}, { replace: true })}>Để sau</button>
        </div>
      )}
      {!mine && <div className="mb-16"><StudySchedules onOpened={() => window.location.reload()} /></div>}
      <div className="grid two" style={mine ? { gridTemplateColumns: 'minmax(0, 1fr)' } : undefined}>
        {mine ? (
            <div className="round-wrap">
              {user && <LiveTable key={mine.id} t={mine} me={user.id} menu=<>
<button className="lt-mi" onClick={() => copyLink(mine.id)}><Link2 size={15} />{copied ? 'Đã chép liên kết mời' : 'Chép liên kết mời bạn'}</button>
<InviteByName tableId={mine.id} />
              {mine.ownerId === user?.id && (
                <form className="lt-mi-form" onSubmit={async (e) => { e.preventDefault(); await setPassword(mine.id, newPw); setNewPw(''); }}>
                  <input className="input" type="password" autoComplete="new-password" placeholder={mine.locked ? 'Đổi mật khẩu bàn (để trống = bỏ)' : 'Đặt mật khẩu cho bàn'} value={newPw} maxLength={40} onChange={(e) => setNewPw(e.target.value)} />
                  <button className="btn" disabled={!newPw && !mine.locked}><KeyRound size={15} />{newPw ? 'Lưu' : 'Bỏ mật khẩu'}</button>
                </form>
              )}
<button className="lt-mi" onClick={() => leave(mine.id)}><LogOut size={15} />Rời bàn</button>
{mine.ownerId === user?.id && <button className="lt-mi danger" onClick={() => { if (window.confirm('Xóa bàn này? Mọi người sẽ rời bàn.')) void remove(mine.id); }}><Trash2 size={15} />Xóa bàn</button>}
</> />}
              <GrowTree ageSec={mine.ageSec} />
              {mine.pendingRequests.length > 0 && (
                <div className="note mt-12" style={{ display: 'grid', gap: 8 }}>
                  {mine.pendingRequests.map((r) => (
                    <div key={r.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ flex: 1, minWidth: 140 }}><b>{r.title ? r.title + ' ' : ''}{r.name}</b> (giảng viên) xin tham gia bàn.</span>
                      <button className="btn sm primary" onClick={() => approve(r.id)}>Đồng ý</button>
                      <button className="btn sm ghost" onClick={() => decline(r.id)}>Từ chối</button>
                    </div>
                  ))}
                </div>
              )}
              <p className="small muted mt-8 hint-lock">{mine.locked ? 'Bàn có mật khẩu: bạn bè cần liên kết mời cùng mật khẩu để vào.' : 'Bàn công khai: ai cũng thấy và vào được. Đặt mật khẩu nếu muốn bàn riêng.'}</p>
            </div>
          ) : (
            <Card title="Bàn của tôi"><Empty icon={<Users size={30} strokeWidth={1.3} />} title="Bạn chưa ngồi bàn nào">Chọn một bàn bên cạnh, hoặc mở bàn mới ngay dưới đây.</Empty></Card>
          )}
        {!mine && <div className="stack">
          <Card title="Mở bàn mới">
            <form onSubmit={async (e) => { e.preventDefault(); if (name.trim().length < 2) return; await create(name.trim(), courseId || undefined, pass.trim() || undefined); setName(''); setCourseId(''); setPass(''); }}>
              <div className="field"><label>Tên bàn</label><input className="input" value={name} maxLength={60} placeholder="Ví dụ: Ôn Vi mô tối nay" onChange={(e) => setName(e.target.value)} /></div>
              <div className="field"><label>Mật khẩu bàn (tùy chọn)</label><input className="input" type="password" autoComplete="new-password" value={pass} maxLength={40} placeholder="Để trống = bàn công khai" onChange={(e) => setPass(e.target.value)} /></div>
              <div className="field"><label>Khóa học (tùy chọn)</label><select className="select" value={courseId} onChange={(e) => setCourseId(e.target.value)}><option value="">Không gắn khóa học</option>{published.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}</select></div>
              <button className="btn primary" disabled={name.trim().length < 2}><Plus size={15} />Mở bàn</button>
            </form>
          </Card>
          <Card title="Các bàn khác" flush>
            {loaded && others.length === 0 && <div className="card-body muted">Chưa có bàn nào khác.</div>}
            {others.map((t) => (
              <div key={t.id} className="list-item" style={{ cursor: 'default' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ fontSize: 13.5 }}>{t.locked && <Lock size={12} style={{ marginRight: 4 }} />}{t.name}</b>
                  <div className="small muted">{t.courseCode ? `${t.courseCode} · ` : ''}{t.memberCount}/{t.capacity} chỗ{t.onlineCount > 0 ? ` · ${t.onlineCount} online` : ''}</div>
                  <div className="mt-8" style={{ display: 'flex', gap: 4 }}>{t.members.map((m) => <span key={m.userId} className={`seat sm ${m.online ? 'on' : ''}`} title={m.name}>{initial(m.name)}</span>)}</div>
                </div>
                <JoinButton t={t} join={join} full={t.memberCount >= t.capacity} />
              </div>
            ))}
          </Card>
        </div>}
      </div>
    </PageFrame>
  );
}
