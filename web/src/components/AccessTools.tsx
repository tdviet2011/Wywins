// Phân quyền xem bài giảng (server/app/access.py, 2026-11-29):
// - ClassImport: thêm học viên vào "Lớp của tôi" bằng tệp Excel/CSV (Email + Mã lớp) hoặc nhập tay; luôn xem trước rồi mới lưu.
// - AccessSettings: chọn ai được xem một khóa học (Công khai / Theo lớp), dùng ở bước Xuất bản và trang Quyền truy cập.
import { useEffect, useRef, useState } from 'react';
import { Check, FileSpreadsheet, Globe2, Loader2, Plus, Users } from 'lucide-react';
import { api } from '@/services/api';
import type { AccessMode, ClassCheck, ClassRow, ClassSummary, CourseAccessInfo } from '@/types/domain';

const MAX_MB = 10;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const errText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** Tách ô nhập tay: mỗi dòng "email" (dùng mã lớp chung) hoặc "email, mã lớp" (dấu phẩy, chấm phẩy hoặc Tab). */
function parseManual(text: string, common: string): ClassRow[] {
  const rows: ClassRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    const parts = line.split(/[,;\t]/).map((x) => x.trim()).filter(Boolean);
    if (!parts.length) continue;
    // dán nhiều email trên một dòng (cách nhau bởi dấu phẩy) thì mỗi email một dòng, dùng mã lớp chung
    if (parts.length > 1 && parts.every((p) => EMAIL_RE.test(p))) { parts.forEach((p) => rows.push({ email: p, classCode: common })); continue; }
    rows.push({ email: parts[0], classCode: parts[1] ?? common });
  }
  return rows;
}

export function ClassImport({ onDone, defaultCode = '' }: { onDone: (codes: string[]) => void; defaultCode?: string }) {
  const [tab, setTab] = useState<'file' | 'tay'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [common, setCommon] = useState(defaultCode);
  const [check, setCheck] = useState<ClassCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const reset = () => { setCheck(null); setErr(''); setDone(''); };

  const pick = async (f: File | null) => {
    if (input.current) input.current.value = '';
    reset(); setFile(f);
    if (!f) return;
    if (f.size > MAX_MB * 1024 * 1024) { setErr(`Tệp "${f.name}" nặng ${(f.size / 1024 / 1024).toFixed(1)} MB, vượt giới hạn ${MAX_MB} MB.`); setFile(null); return; }
    setBusy(true);
    try { setCheck(await api.classes.previewFile(f)); } catch (e) { setErr(errText(e, 'Không đọc được tệp')); } finally { setBusy(false); }
  };
  const previewManual = async () => {
    reset();
    const rows = parseManual(text, common);
    if (!rows.length) { setErr('Hãy nhập ít nhất một email.'); return; }
    setBusy(true);
    try { setCheck(await api.classes.preview(rows)); } catch (e) { setErr(errText(e, 'Không kiểm tra được danh sách')); } finally { setBusy(false); }
  };
  const save = async () => {
    if (!check) return;
    const rows = check.valid.filter((v) => !v.exists).map(({ email, classCode }) => ({ email, classCode }));
    if (!rows.length) { setErr('Không có dòng mới để lưu: các email hợp lệ đều đã có trong lớp.'); return; }
    setBusy(true); setErr('');
    try {
      const r = await api.classes.add(rows);
      setDone(`Đã thêm ${r.added} học viên vào lớp.`);
      setCheck(null); setFile(null); setText('');
      onDone([...new Set(rows.map((x) => x.classCode))]);
    } catch (e) { setErr(errText(e, 'Không lưu được danh sách')); } finally { setBusy(false); }
  };

  const fresh = check?.valid.filter((v) => !v.exists) ?? [];
  const noAccount = fresh.filter((v) => !v.registered).length;
  return (
    <div className="acc-import">
      <div className="tabs">
        <button type="button" className={tab === 'file' ? 'on' : ''} onClick={() => { setTab('file'); reset(); }}><FileSpreadsheet size={15} />Tải tệp Excel / CSV</button>
        <button type="button" className={tab === 'tay' ? 'on' : ''} onClick={() => { setTab('tay'); reset(); }}><Plus size={15} />Nhập tay</button>
      </div>
      {tab === 'file' ? (
        <div className="acc-pad">
          <p className="small muted">Tệp cần 2 cột: <b>Email</b> (Gmail của học viên) và <b>Mã lớp</b>. Nhận .xlsx hoặc .csv, tối đa {MAX_MB} MB. Hệ thống tự tìm cột; tệp chỉ được đọc để lấy danh sách, không lưu lại.</p>
          <input ref={input} type="file" hidden accept=".xlsx,.csv" onChange={(e) => void pick(e.target.files?.[0] ?? null)} />
          <div className="flex gap-8 center wrap">
            <button type="button" className="btn sm" disabled={busy} onClick={() => input.current?.click()}><FileSpreadsheet size={14} />{file ? 'Chọn tệp khác' : 'Chọn tệp'}</button>
            {file && <span className="chip">{file.name}</span>}
          </div>
        </div>
      ) : (
        <div className="acc-pad">
          <div className="field"><label>Mã lớp chung</label><input className="input" placeholder="Ví dụ: CNTT-K20" maxLength={40} value={common} onChange={(e) => setCommon(e.target.value)} /></div>
          <div className="field">
            <label>Email học viên</label>
            <textarea className="textarea" rows={5} placeholder={'Mỗi dòng một email (dùng mã lớp chung ở trên)\nhoặc "email, mã lớp" để gán lớp riêng:\nan@gmail.com\nbinh@gmail.com, CNTT-K21'} value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div><button type="button" className="btn sm" disabled={busy || !text.trim()} onClick={() => void previewManual()}>{busy ? <Loader2 size={14} className="spin" /> : <Check size={14} />}Kiểm tra danh sách</button></div>
        </div>
      )}
      {busy && tab === 'file' && <p className="small muted acc-pad"><Loader2 size={14} className="spin" /> Đang đọc tệp…</p>}
      {err && <div className="note err" role="alert">{err}</div>}
      {done && <div className="note" role="status">{done}</div>}
      {check && (
        <div className="acc-preview">
          <div className="acc-stats">
            <span className="badge ok">{fresh.length} dòng mới</span>
            {check.valid.length - fresh.length > 0 && <span className="badge">{check.valid.length - fresh.length} đã có trong lớp</span>}
            {check.invalid.length > 0 && <span className="badge danger">{check.invalid.length} dòng lỗi</span>}
            {check.duplicates > 0 && <span className="badge">{check.duplicates} dòng trùng (bỏ qua)</span>}
            {noAccount > 0 && <span className="badge warn">{noAccount} email chưa có tài khoản</span>}
          </div>
          {noAccount > 0 && <p className="small muted">Email chưa có tài khoản vẫn được lưu. Khi học viên đăng nhập bằng Google với đúng Gmail này lần đầu, họ sẽ tự có quyền.</p>}
          {check.invalid.length > 0 && (
            <ul className="acc-errors">{check.invalid.slice(0, 20).map((x, i) => <li key={i}>Dòng {x.line}: <b>{x.email || '(trống)'}</b> · {x.reason}</li>)}{check.invalid.length > 20 && <li>… và {check.invalid.length - 20} dòng lỗi khác</li>}</ul>
          )}
          {check.valid.length > 0 && (
            <div className="acc-scroll"><table className="table">
              <thead><tr><th>Email</th><th>Mã lớp</th><th>Tài khoản</th></tr></thead>
              <tbody>{check.valid.slice(0, 200).map((v) => (
                <tr key={v.email + v.classCode} className={v.exists ? 'muted' : ''}>
                  <td>{v.email}</td><td className="mono">{v.classCode}</td>
                  <td className="small">{v.exists ? 'Đã có trong lớp' : v.registered ? `Đã có: ${v.name ?? ''}` : 'Chưa có tài khoản'}</td>
                </tr>))}</tbody>
            </table>{check.valid.length > 200 && <p className="small muted">Hiện 200 dòng đầu trong {check.valid.length} dòng.</p>}</div>
          )}
          <div className="flex gap-8 wrap">
            <button type="button" className="btn primary sm" disabled={busy || fresh.length === 0} onClick={() => void save()}>{busy ? <Loader2 size={14} className="spin" /> : <Check size={14} />}Lưu {fresh.length} học viên vào lớp</button>
            <button type="button" className="btn ghost sm" disabled={busy} onClick={reset}>Hủy</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Chọn ai được xem khóa học. Lưu ngay vào server; onSaved nhận trạng thái mới (để trang Xuất bản mở khóa nút Đăng). */
export function AccessSettings({ courseId, onSaved, compact = false }: { courseId: string; onSaved?: (info: CourseAccessInfo) => void; compact?: boolean }) {
  const [info, setInfo] = useState<CourseAccessInfo | null>(null);
  const [mode, setMode] = useState<AccessMode | ''>('');
  const [picked, setPicked] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const load = async (tick: string[] = []) => {
    try {
      const r = await api.access.get(courseId);
      setInfo(r); setMode(r.mode); setPicked([...new Set([...r.classes, ...tick])]);
    } catch (e) { setErr(errText(e, 'Không tải được quyền xem')); }
  };
  useEffect(() => { void load(); }, [courseId]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = !!info && (mode !== info.mode || [...picked].sort().join() !== [...info.classes].sort().join());
  const save = async () => {
    if (!mode) { setErr('Hãy chọn Công khai hoặc Theo lớp.'); return; }
    setBusy(true); setErr(''); setSaved(false);
    try { const r = await api.access.set(courseId, mode, mode === 'theo-lop' ? picked : []); setInfo(r); setPicked(r.classes); setSaved(true); onSaved?.(r); }
    catch (e) { setErr(errText(e, 'Không lưu được quyền xem')); } finally { setBusy(false); }
  };
  const toggle = (code: string) => { setSaved(false); setPicked((p) => (p.includes(code) ? p.filter((x) => x !== code) : [...p, code])); };
  if (!info) return err ? <div className="note err">{err}</div> : <p className="small muted"><Loader2 size={14} className="spin" /> Đang tải quyền xem…</p>;

  const available: ClassSummary[] = info.available;
  const total = available.filter((c) => picked.includes(c.code)).reduce((n, c) => n + c.count, 0);
  return (
    <div className="acc-settings">
      <div className={`acc-modes ${compact ? 'compact' : ''}`} role="radiogroup" aria-label="Ai được xem khóa học">
        <label className={`acc-mode ${mode === 'cong-khai' ? 'on' : ''}`}>
          <input type="radio" name={`acc-${courseId}`} checked={mode === 'cong-khai'} onChange={() => { setMode('cong-khai'); setSaved(false); }} />
          <Globe2 size={18} /><span><b>Công khai</b><small>Mọi học viên có tài khoản đều xem được.</small></span>
        </label>
        <label className={`acc-mode ${mode === 'theo-lop' ? 'on' : ''}`}>
          <input type="radio" name={`acc-${courseId}`} checked={mode === 'theo-lop'} onChange={() => { setMode('theo-lop'); setSaved(false); }} />
          <Users size={18} /><span><b>Theo lớp</b><small>Chỉ học viên trong các lớp bạn chọn (theo Gmail).</small></span>
        </label>
      </div>
      {mode === 'theo-lop' && (
        <div className="acc-classes">
          {available.length === 0 && !adding && <p className="small muted">Bạn chưa có lớp nào. Hãy thêm lớp bằng tệp Excel hoặc nhập tay.</p>}
          {available.length > 0 && (
            <div className="acc-checks">{available.map((c) => (
              <label key={c.code} className={`chip-check acc-check ${picked.includes(c.code) ? 'on' : ''}`}><input type="checkbox" checked={picked.includes(c.code)} onChange={() => toggle(c.code)} /><span className="mono">{c.code}</span><small>{c.count} học viên</small></label>
            ))}</div>
          )}
          {picked.length > 0 && <p className="small muted">Đã chọn {picked.length} lớp · {total} học viên. Bạn vẫn có thể thêm riêng hoặc chặn từng người ở trang Quyền truy cập.</p>}
          {adding ? (
            <div className="acc-add"><ClassImport onDone={(codes) => { setAdding(false); setSaved(false); void load([...picked, ...codes]); }} /><button type="button" className="btn ghost sm" onClick={() => setAdding(false)}>Đóng</button></div>
          ) : <button type="button" className="btn sm" onClick={() => setAdding(true)}><Plus size={14} />Thêm lớp mới</button>}
        </div>
      )}
      {err && <div className="note err" role="alert">{err}</div>}
      <div className="flex gap-8 center wrap">
        <button type="button" className="btn primary sm" disabled={busy || !mode || (!dirty && !!info.mode)} onClick={() => void save()}>{busy ? <Loader2 size={14} className="spin" /> : <Check size={14} />}Lưu quyền xem</button>
        {saved && !dirty && <span className="small" style={{ color: 'var(--accent-strong)' }}>Đã lưu</span>}
        {!info.mode && <span className="small muted">Bắt buộc chọn trước khi xuất bản.</span>}
        {mode === 'theo-lop' && picked.length === 0 && <span className="small" style={{ color: 'var(--warn)' }}>Chưa chọn lớp nào: chỉ người được thêm riêng mới xem được.</span>}
      </div>
    </div>
  );
}
