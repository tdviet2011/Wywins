// RÀ SOÁT HỌC LIỆU (/khoa-hoc/:id/ra-soat): sau khi giảng viên thay tài liệu nguồn (v1 → v2), AI đề xuất những slide,
// lời giảng, câu hỏi có thể cần sửa. Mỗi đề xuất có nội dung cũ (đỏ nhạt) và đề xuất mới (xanh nhạt, sửa được);
// giảng viên "Duyệt thay đổi" hoặc "Bỏ qua". Duyệt chỉ sửa bản nháp: học viên vẫn xem bản cũ tới khi giảng viên đăng lại.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, FileDiff, Send, X } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Empty, LessonBadge } from '@/components/ui';
import { withCourse } from '@/lib/withCourse';
import { useApp } from '@/services/store/AppStore';
import { api } from '@/services/api';
import { reviseApi, type Revision, type ReviseItem, type ReviseKind } from '@/services/api-revise';
import type { Course } from '@/types/domain';
import '@/styles/revise.css';

const TABS: [ReviseKind, string][] = [['slide', 'Slide'], ['transcript', 'Lời giảng'], ['quiz', 'Câu hỏi']];
const STATUS: Record<ReviseItem['status'], [string, string]> = { cho: ['Chờ duyệt', 'warn'], duyet: ['Đã duyệt', 'ok'], 'bo-qua': ['Đã bỏ qua', ''] };

function Inner({ course }: { course: Course }) {
  const { refresh } = useApp();
  const [params, setParams] = useSearchParams();
  const [revs, setRevs] = useState<Revision[] | null>(null);
  const [tab, setTab] = useState<ReviseKind>('slide');
  const [status, setStatus] = useState<'cho' | 'all'>('cho');
  const [week, setWeek] = useState(0);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => { try { setRevs(await reviseApi.revisions(course.id)); } catch (x) { setRevs([]); setMsg({ ok: false, text: (x as Error).message }); } }, [course.id]);
  useEffect(() => { void load(); }, [load]);

  const rev = revs?.find((r) => r.id === params.get('r')) ?? revs?.[0];
  const items = rev?.items ?? [];
  const count = (k: ReviseKind) => items.filter((i) => i.kind === k && i.status === 'cho').length;
  // Mở trang: nhảy sang tab đầu tiên còn đề xuất chờ duyệt.
  useEffect(() => { const first = TABS.find(([k]) => items.some((i) => i.kind === k && i.status === 'cho')); if (first) setTab(first[0]); }, [rev?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = items.filter((i) => i.kind === tab && (status === 'all' || i.status === 'cho') && (!week || i.week === week));
  const weeks = useMemo(() => [...new Set(items.map((i) => i.week))].sort((a, b) => a - b), [items]);
  const pendingShown = shown.filter((i) => i.status === 'cho');
  const chosen = items.filter((i) => sel.has(i.id) && i.status === 'cho');
  const text = (i: ReviseItem) => draft[i.id] ?? i.proposed;

  // Buổi đã đăng có bản nháp mới (sau khi duyệt đề xuất): học viên vẫn xem bản cũ cho tới khi đăng lại.
  const touched = new Set(items.filter((i) => i.status === 'duyet').map((i) => i.lessonId));
  const waiting = course.lessons.filter((l) => l.isLive && l.state !== 'da-dang' && touched.has(l.id));

  const done = async (r: Revision, text: string, ok = true) => { setRevs((rs) => rs?.map((x) => (x.id === r.id ? r : x)) ?? null); setMsg({ ok, text }); await refresh(); };
  const apply = async (i: ReviseItem) => {
    if (!rev) return;
    setBusy(true); setMsg(null);
    try { await done(await reviseApi.apply(rev.id, i.id, text(i)), `Đã sửa Buổi ${String(i.week).padStart(2, '0')} · ${i.label}. Học viên vẫn xem bản cũ tới khi bạn đăng lại.`); }
    catch (x) { setMsg({ ok: false, text: (x as Error).message }); }
    setBusy(false);
  };
  const skip = async (i: ReviseItem) => {
    if (!rev) return;
    setBusy(true);
    try { await done(await reviseApi.skip(rev.id, i.id), `Đã bỏ qua ${i.label}.`); } catch (x) { setMsg({ ok: false, text: (x as Error).message }); }
    setBusy(false);
  };
  const applyChosen = async () => {
    if (!rev || chosen.length === 0) return;
    setBusy(true); setMsg(null);
    try {
      const r = await reviseApi.applyMany(rev.id, chosen.map((i) => ({ id: i.id, text: text(i) })));
      setSel(new Set());
      await done(r.revision, r.errors.length ? `Đã duyệt ${chosen.length - r.errors.length}/${chosen.length}. ${r.errors.join(' · ')}` : `Đã duyệt ${chosen.length} thay đổi.`, r.errors.length === 0);
    } catch (x) { setMsg({ ok: false, text: (x as Error).message }); }
    setBusy(false);
  };
  // Duyệt buổi rồi đăng lại: lúc này học viên mới thấy bản mới và nhận thông báo cập nhật học liệu.
  const republish = async (lid: string) => {
    if (!window.confirm('Đăng bản mới và thông báo các phần đã cập nhật cho học viên?')) return;
    setBusy(true);
    try { await api.patchLesson(lid, { state: 'da-duyet' }); await api.publish(course.id, [lid]); await refresh(); setMsg({ ok: true, text: 'Đã đăng lại. Học viên nhận thông báo cập nhật học liệu.' }); }
    catch (x) { setMsg({ ok: false, text: (x as Error).message }); }
    setBusy(false);
  };
  const toggle = (id: string, on: boolean) => setSel((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  const allOn = pendingShown.length > 0 && pendingShown.every((i) => sel.has(i.id));

  return (
    <PageFrame crumbs={[{ label: 'Khóa học', to: '/khoa-hoc' }, { label: course.code, to: `/khoa-hoc/${course.id}` }, { label: 'Rà soát học liệu' }]}>
      <PageHead title="Rà soát học liệu" lead="Khi bạn thay tài liệu nguồn, AI đề xuất những slide, lời giảng và câu hỏi có thể cần sửa. Bạn duyệt từng chỗ; học viên vẫn xem bản cũ cho tới khi bạn đăng lại."
        actions={<Link to={`/khoa-hoc/${course.id}/tai-lieu`} className="btn"><FileDiff size={15} />Thay tài liệu khác</Link>} />
      {revs === null ? <Card><Empty title="Đang tải…" /></Card> : !rev ? (
        <Card><Empty title="Chưa có lần rà soát nào" actions={<Link to={`/khoa-hoc/${course.id}/tai-lieu`} className="btn primary">Tới trang Tài liệu</Link>}>Ở trang Tài liệu, bấm “Thay bằng bản mới” cạnh một tài liệu để AI rà soát học liệu liên quan.</Empty></Card>
      ) : (
        <div className="stack">
          <Card title={<span className="flex center gap-8 wrap">Giáo trình <span className="badge info">v{rev.fromVersion} → v{rev.toVersion}</span><span className="badge ai">AI đề xuất · Giảng viên duyệt</span></span>}
            sub={`Rà soát lúc ${rev.createdAt}`}
            aside={revs.length > 1 ? <select className="select" style={{ width: 'auto' }} value={rev.id} onChange={(e) => { setParams({ r: e.target.value }); setSel(new Set()); }}>{revs.map((r) => <option key={r.id} value={r.id}>{r.newName} · v{r.fromVersion}→v{r.toVersion} · {r.createdAt}</option>)}</select> : undefined}>
            <div className="rv-versions">
              <div><div className="small muted">Bản cũ · v{rev.fromVersion}</div><div className="rv-file">{rev.oldName}</div></div>
              <div className="rv-arrow">→</div>
              <div><div className="small muted">Bản mới · v{rev.toVersion}</div><div className="rv-file">{rev.newName}</div></div>
            </div>
            <p className="small muted mt-12">
              {rev.mode === 'so-sanh' ? `So chữ hai phiên bản: ${rev.changed} đoạn đã đổi. ` : 'Bản cũ không có tệp gốc (dữ liệu mẫu), nên AI đối chiếu trực tiếp nội dung các buổi với bản mới. '}
              Tìm thấy {items.length} chỗ có thể cần sửa · còn {items.filter((i) => i.status === 'cho').length} chỗ chờ duyệt.
              {' '}Bản nháp do AI tạo bằng luật so khớp từ khóa, hãy đọc kỹ trước khi duyệt.
            </p>
          </Card>

          {msg && <div className={`note ${msg.ok ? '' : 'err'}`} role="status">{msg.text}</div>}

          {waiting.length > 0 && (
            <Card title="Buổi đã sửa, chờ đăng lại" sub="Học viên vẫn đang xem bản cũ của các buổi này">
              <div className="stack" style={{ gap: 10 }}>
                {waiting.map((l) => (
                  <div key={l.id} className="rv-wait">
                    <div><b>Buổi {String(l.week).padStart(2, '0')}. {l.title}</b> <LessonBadge s={l.state} /></div>
                    <div className="flex gap-8 wrap">
                      <Link className="btn sm ghost" to={`/khoa-hoc/${course.id}/soan-thao?b=${l.id}`}>Xem ở Soạn thảo</Link>
                      <button className="btn sm primary" disabled={busy} onClick={() => republish(l.id)}><Send size={14} />Duyệt buổi & đăng lại</button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card flush>
            <div className="tabs">
              {TABS.map(([k, label]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label} ({count(k)})</button>)}
            </div>
            <div className="toolbar">
              <select className="select" value={week} onChange={(e) => setWeek(Number(e.target.value))}><option value={0}>Mọi buổi</option>{weeks.map((w) => <option key={w} value={w}>Buổi {String(w).padStart(2, '0')}</option>)}</select>
              <select className="select" value={status} onChange={(e) => setStatus(e.target.value as 'cho' | 'all')}><option value="cho">Chờ duyệt</option><option value="all">Tất cả (cả đã xử lý)</option></select>
              <label className="check"><input type="checkbox" checked={allOn} disabled={pendingShown.length === 0} onChange={(e) => setSel((s) => { const n = new Set(s); pendingShown.forEach((i) => (e.target.checked ? n.add(i.id) : n.delete(i.id))); return n; })} />Chọn tất cả</label>
              <button className="btn primary sm" style={{ marginLeft: 'auto' }} disabled={busy || chosen.length === 0} onClick={applyChosen}><Check size={14} />Duyệt tất cả đã chọn ({chosen.length})</button>
            </div>
            {shown.length === 0 ? <div className="card-body muted">Không có đề xuất nào ở mục này.</div> : shown.map((i) => (
              <div key={i.id} className={`rv-item ${i.status}`}>
                <div className="rv-head">
                  {i.status === 'cho' && <input type="checkbox" aria-label="Chọn đề xuất" checked={sel.has(i.id)} onChange={(e) => toggle(i.id, e.target.checked)} />}
                  <b>Buổi {String(i.week).padStart(2, '0')}</b><span className="muted">· {i.label}</span>
                  <span className="small muted rv-lesson">{i.lessonTitle}</span>
                  <span className={`badge ${STATUS[i.status][1]}`} style={{ marginLeft: 'auto' }}>{STATUS[i.status][0]}</span>
                </div>
                <div className="rv-cols">
                  <div className="rv-old"><div className="rv-cap">Nội dung cũ</div><div>{i.old}</div></div>
                  <div className="rv-new"><div className="rv-cap">Đề xuất mới <span className="badge ai">AI đề xuất</span></div>
                    {i.status === 'cho'
                      ? <textarea className="textarea" aria-label="Đề xuất mới" value={text(i)} rows={Math.min(6, Math.max(2, Math.ceil(text(i).length / 70)))} onChange={(e) => setDraft((d) => ({ ...d, [i.id]: e.target.value }))} />
                      : <div>{i.status === 'duyet' ? i.final : i.proposed}</div>}
                  </div>
                </div>
                <div className="rv-why small"><b>Lý do:</b> {i.reason}<div className="muted mt-8">Nguồn: {i.source}</div></div>
                {i.status === 'cho' && (
                  <div className="flex gap-8 mt-12 wrap">
                    <button className="btn sm primary" disabled={busy || !text(i).trim()} onClick={() => apply(i)}><Check size={14} />Duyệt thay đổi</button>
                    <button className="btn sm ghost" disabled={busy} onClick={() => skip(i)}><X size={14} />Bỏ qua</button>
                  </div>
                )}
              </div>
            ))}
          </Card>
        </div>
      )}
    </PageFrame>
  );
}
export default withCourse(Inner);
