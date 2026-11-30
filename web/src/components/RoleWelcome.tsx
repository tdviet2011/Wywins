// Lần đầu vào bằng Google: tài khoản mặc định là học viên; hộp chào hỏi "Bạn là giảng viên?" để đổi một lần (POST /api/auth/choose-role).
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GraduationCap, Presentation, X } from 'lucide-react';
import { useApp } from '@/services/store/AppStore';
import { TITLES, TITLE_LABELS } from '@/lib/profile';

const KEY = 'chon-vai-tro';
const flag = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; } };
const clear = () => { try { sessionStorage.removeItem(KEY); } catch { /* bỏ qua */ } };

export function RoleWelcome() {
  const { user, chooseRole, refresh } = useApp();
  const nav = useNavigate();
  const [show, setShow] = useState(flag);
  const [teacher, setTeacher] = useState(false);
  const [title, setTitle] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (!show || !user) return null;
  const close = () => { clear(); setShow(false); };
  const save = async () => {
    setBusy(true); setErr('');
    try {
      if (teacher) { await chooseRole('giang-vien', title); await refresh(); close(); nav('/ho-so?lan-dau=1'); }
      else close();
    } catch (x) { setErr(x instanceof Error ? x.message : 'Không lưu được'); } finally { setBusy(false); }
  };
  return (
    <div className="modal-back">
      <div className="modal role-welcome" role="dialog" aria-label="Chọn vai trò">
        <div className="modal-head">
          <div><h2>Chào mừng {user.name} đến MOOCraft AI</h2><p className="small muted">Tài khoản của bạn đã được tạo bằng Google. Bạn dùng web với vai trò nào?</p></div>
          <button className="icon-btn" onClick={close} title="Đóng"><X size={16} /></button>
        </div>
        <div className="modal-body">
          <div className="grid half" style={{ gap: 10 }}>
            <button type="button" className={`option ${!teacher ? 'on' : ''}`} onClick={() => setTeacher(false)}><GraduationCap size={20} /><div><b>Học viên</b><p>Học tập, tham gia khóa học</p></div></button>
            <button type="button" className={`option ${teacher ? 'on' : ''}`} onClick={() => setTeacher(true)}><Presentation size={20} /><div><b>Giảng viên</b><p>Tạo khóa học, giảng dạy</p></div></button>
          </div>
          {teacher && <div className="field mt-16"><label htmlFor="rw-title">Học vị</label><select id="rw-title" className="select" value={title} onChange={(e) => setTitle(e.target.value)}>{TITLES.map((t) => <option key={t} value={t}>{TITLE_LABELS[t]}</option>)}</select></div>}
          {err && <div className="note err mt-8">{err}</div>}
        </div>
        <div className="modal-foot"><span className="small muted">Chỉ chọn được một lần, ngay bây giờ.</span><button className="btn primary" disabled={busy} onClick={save}>Tiếp tục</button></div>
      </div>
    </div>
  );
}
