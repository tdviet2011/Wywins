/**
 * Màn hình khi đang ngồi bàn: lớp học 3D (hoặc bản 2D nếu máy không hỗ trợ WebGL), nút mic/camera/chia sẻ màn hình,
 * chọn slide để trình chiếu, chat, ra đề kiểm tra.
 */
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, ClipboardList, Menu as MenuIcon, Box, Circle, Eraser, Expand, Eye, EyeOff, GraduationCap, Hand, Maximize2, Minimize2, Mic, MicOff, MonitorUp, PersonStanding, Ruler, Presentation, Smile, Video, VideoOff } from 'lucide-react';
import { useTableCall } from '@/lib/useTableCall';
import { useSpeaking } from '@/lib/useSpeaking';
import { initial } from '@/components/StudyTables';
import { ChatBox } from '@/components/ChatBox';
import { TableSideTabs } from '@/components/StudySummary';
import { SlideStage } from '@/components/SlideStage';
import { QuizComposer, QuizPlay } from '@/components/QuizPanel';
import { api } from '@/services/api';
import { useApp } from '@/services/store/AppStore';
import type { Deck } from '@/lib/useTableCall';
import type { StudyTable } from '@/types/study';

const Classroom3D = lazy(() => import('./Classroom3D'));
const hasGL = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } };
const pref = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const setPref = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* bỏ qua */ } };

function Stream({ stream, className }: { stream: MediaStream | null; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current) { ref.current.srcObject = stream; void ref.current.play().catch(() => undefined); } }, [stream]);
  return <video ref={ref} className={className} autoPlay playsInline muted />; // tắt tiếng ở thẻ hình; tiếng phát bằng thẻ audio riêng
}

/** Phát tiếng của một người (ẩn). Trình duyệt chặn tự phát thì báo lên để hiện nút "Bấm để nghe". */
function Voice({ stream, trackCount, onBlocked }: { stream: MediaStream | null; trackCount: number; onBlocked: (b: boolean) => void }) {
  const ref = useRef<HTMLAudioElement>(null);
  const play = () => { const a = ref.current; if (!a) return; a.play().then(() => onBlocked(false)).catch(() => onBlocked(true)); };
  useEffect(() => { if (ref.current) { ref.current.srcObject = stream; ref.current.volume = 1; play(); } // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream, trackCount]);
  useEffect(() => { const h = () => play(); window.addEventListener('click', h); window.addEventListener('keydown', h); return () => { window.removeEventListener('click', h); window.removeEventListener('keydown', h); }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <audio ref={ref} autoPlay />;
}

/** Bàn tròn: ghế quanh bàn. Bật camera thì ghế phóng to và hiện hình ngay trong ghế, bật mic thì có biểu tượng mic trên ghế. */
class Safe3D extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  render() { return this.state.bad ? <div className="class3d-load">Không dựng được lớp 3D, hãy bấm "Bàn tròn" để dùng giao diện 2D.</div> : this.props.children; }
}
/** Các góc nhìn của lớp 3D, theo thứ tự phím tắt 1–5. */
type View3D = 'fp' | 'tp' | 'all' | 'board' | 'lecturer';
const VIEWS: { id: View3D; key: string; label: string; title: string; Icon: typeof Eye }[] = [
  { id: 'fp', key: '1', label: 'Của tôi', title: 'Nhìn bằng mắt nhân vật của bạn', Icon: Eye },
  { id: 'tp', key: '2', label: 'Sau lưng', title: 'Camera ở sau lưng nhân vật của bạn', Icon: PersonStanding },
  { id: 'all', key: '3', label: 'Toàn cảnh', title: 'Nhìn toàn bộ lớp học từ trên cao', Icon: Expand },
  { id: 'board', key: '4', label: 'Cận bảng', title: 'Đưa camera lại gần bảng để đọc rõ nội dung bài giảng', Icon: Presentation },
  { id: 'lecturer', key: '5', label: 'Góc giảng viên', title: 'Nhìn từ bục giảng xuống lớp học', Icon: GraduationCap },
];

export function LiveTable({ t, me, menu }: { t: StudyTable; me: string; menu?: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!menuOpen) return; const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, [menuOpen]);
  const call = useTableCall(t.id, me);
  const { courses } = useApp();
  const [picking, setPicking] = useState(false);
  const decks = courses.flatMap((c) => c.lessons.filter((l) => (l.segments?.length ?? 0) > 0).map((l) => ({ key: l.id, label: `${c.code} · Buổi ${l.week}: ${l.title}`, deck: { title: `${c.code} · ${l.title}`, slides: l.segments.map((s) => ({ title: s.slideTitle, bullets: s.bullets })) } as Deck })));
  const peerMap = Object.fromEntries(call.peers.map((p) => [p.id, p]));
  const speaking = useSpeaking([{ id: me, stream: call.localAudio }, ...call.peers.map((p) => ({ id: p.id, stream: p.stream }))]);
  const [blocked, setBlocked] = useState(false);
  const [view3d, setView3d] = useState(() => hasGL() && pref('lt-view', '3d') === '3d');
  const [sceneKey, setSceneKey] = useState(0);
  const [gesture, setGesture] = useState<'none' | 'raise' | 'wave' | 'hit'>('none');
  const waveT = useRef<number | undefined>(undefined);
  const wrap3d = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => { const f = () => setFull(document.fullscreenElement === wrap3d.current); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  const toggleFull = () => { try { if (document.fullscreenElement) void document.exitFullscreen(); else void wrap3d.current?.requestFullscreen(); } catch { /* trình duyệt không cho */ } };
  const sendG = (g: 'none' | 'raise' | 'wave' | 'hit') => { setGesture(g); call.sendGesture(g); };
  const doWave = () => { window.clearTimeout(waveT.current); sendG('wave'); waveT.current = window.setTimeout(() => sendG('none'), 4000); };
  const meTeacher = t.members.some((m) => m.me && m.role === 'giang-vien');
  const lastThrow = useRef(0);
  const doThrow = () => {
    const now = Date.now(); if (now - lastThrow.current < 1200) return; lastThrow.current = now;
    const others = t.members.filter((m) => !m.me && m.online);
    if (others.length) call.throwAt(others[Math.floor(Math.random() * others.length)].userId);
  };
  const doHit = () => { window.clearTimeout(waveT.current); sendG('hit'); waveT.current = window.setTimeout(() => sendG('none'), 1800); };
  const doRaise = () => { window.clearTimeout(waveT.current); sendG(gesture === 'raise' ? 'none' : 'raise'); };
  const [view, setView] = useState<View3D>(() => { const v = pref('lt-view3', ''); return VIEWS.some((x) => x.id === v) ? (v as View3D) : pref('lt-fp', '1') === '1' ? 'fp' : 'all'; });
  const fp = view === 'fp';
  const pickView = (v: View3D) => { setView(v); setPref('lt-view3', v); };
  // phím 1–5 đổi nhanh góc nhìn (không bắt phím khi đang gõ chữ)
  useEffect(() => {
    if (!view3d) return;
    const k = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const a = document.activeElement as HTMLElement | null;
      if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return;
      const v = VIEWS.find((x) => x.key === e.key); if (v) { pickView(v.id); }
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [view3d]);
  const [showNames, setShowNames] = useState(() => pref('lt-names', '1') === '1');
  const [showAv, setShowAv] = useState(() => pref('lt-avatars', '1') === '1');
  const [avSize, setAvSize] = useState(() => Number(pref('lt-avsize', '1')) || 1);
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(520);
  const [vh, setVh] = useState(typeof window === 'undefined' ? 800 : window.innerHeight);
  const [side, setSide] = useState(typeof window === 'undefined' ? true : window.innerWidth >= 1100);
  useEffect(() => { const f = () => { setVh(window.innerHeight); setSide(window.innerWidth >= 1100); }; window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth)); ro.observe(el); setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const R = Math.max(56, Math.min(170, Math.floor((width - 150) / 2), Math.floor((vh - (side ? 430 : 580)) / 2))); // bàn vừa cả bề ngang lẫn chiều cao màn hình, để còn thấy nút và khung chat
  const chairSize = R >= 140 ? 56 : 46, camSize = R >= 140 ? 104 : 84;
  const bad = call.peers.filter((p) => p.link === 'loi');
  const remoteShare = call.peers.find((p) => p.sharing && p.screen) ?? null; // người khác đang chia sẻ màn hình
  const [bigShare, setBigShare] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [quizHidden, setQuizHidden] = useState('');
  const quizKey = call.quiz ? `${call.quiz.state.id}:${call.quiz.state.status}` : '';
  const fileRef = useRef<HTMLInputElement>(null);
  const [deckMsg, setDeckMsg] = useState('');
  const pickDeckFile = async (f: File | undefined) => {
    if (!f) return; setDeckMsg(`Đang chuẩn bị «${f.name}»… (tệp lớn có thể mất vài chục giây)`);
    try { const deck = await api.study.deckFile(t.id, f); call.startPresent(deck); setDeckMsg(''); setPicking(false); }
    catch (e) { setDeckMsg((e as Error).message || 'Không mở được tệp này.'); }
  };
  const screenBusy = !!remoteShare && !call.sharing;

  return (
    <div className={`livetable ${view3d ? 'view-3d' : ''}`}>
      {composeOpen && <QuizComposer host={full ? wrap3d.current : null} tableId={t.id} onStart={(d) => { call.startQuiz(d); setComposeOpen(false); setQuizHidden(''); }} onCancel={() => setComposeOpen(false)} />}
      {call.quiz && quizHidden !== quizKey && <QuizPlay quiz={call.quiz.state} recvAt={call.quiz.recvAt} isTeacher={meTeacher} host={full ? wrap3d.current : null} onAnswer={call.answerQuiz} onSubmit={call.submitQuiz} onClose={call.closeQuiz} onClear={() => { call.clearQuiz(); setQuizHidden(''); }} onHide={() => setQuizHidden(quizKey)} />}
      {call.quiz && quizHidden === quizKey && <div className="screen-share mine"><ClipboardList size={16} /><span>{call.quiz.state.kind === 'quick' ? 'Câu hỏi nhanh' : call.quiz.state.title} {call.quiz.state.status === 'open' ? 'đang diễn ra' : 'đã kết thúc'}.</span><button type="button" onClick={() => setQuizHidden('')}>{call.quiz.state.status === 'open' && !meTeacher ? 'Làm bài' : 'Mở lại'}</button></div>}
      {call.sharing && <div className="screen-share mine"><MonitorUp size={16} /><span>Bạn đang chia sẻ màn hình cho cả bàn. Mọi người thấy trên màn chiếu của lớp.</span><button type="button" onClick={call.stopShare}>Dừng chia sẻ</button></div>}
      {remoteShare && (!view3d || bigShare) && <div className="screen-share"><div className="screen-share-head"><MonitorUp size={16} /><b>{remoteShare.name || 'Một bạn'}</b> đang chia sẻ màn hình{view3d && <button type="button" onClick={() => setBigShare(false)}>Thu nhỏ</button>}</div><Stream stream={remoteShare.screen} className="screen-share-video" /></div>}
      {remoteShare && view3d && !bigShare && <div className="screen-share mine"><MonitorUp size={16} /><span><b>{remoteShare.name || 'Một bạn'}</b> đang chia sẻ màn hình, xem trên màn chiếu của lớp.</span><button type="button" onClick={() => setBigShare(true)}>Xem lớn</button></div>}
      {call.present && <SlideStage present={call.present} me={me} onGoto={call.gotoSlide} onStop={call.stopPresent} />}
      <div className="lt-main">
      <div className="lt-left" ref={wrap}>
      {view3d ? (
        <div className={`class3d-wrap ${full ? 'full' : ''}`} ref={wrap3d}>
          <Safe3D><Suspense fallback={<div className="class3d-load">Đang dựng lớp học 3D…</div>}>
            <Classroom3D tableName={t.name} present={call.present} showAvatars={showAv} avatarScale={avSize} firstPerson={fp} thirdPerson={view === 'tp'} camView={view === 'board' || view === 'lecturer' ? view : undefined} key={sceneKey} onLost={() => setSceneKey((k) => k + 1)} myGesture={gesture} gestures={call.gestures} throwEvent={call.fx} posRef={call.pos} onMove={call.sendMove} seatMap={call.seatMap} onPickSeat={meTeacher ? undefined : call.pickSeat} screenStream={remoteShare?.screen ?? null} hideNames={!showNames} hideScreens capacity={t.capacity}
              seats={t.members.map((m) => { const peer = !m.me ? peerMap[m.userId] : undefined; return { userId: m.userId, name: m.name, role: m.role, me: m.me, online: m.online, mic: m.me ? call.micOn : !!peer?.mic, cam: m.me ? call.camOn : !!peer?.cam, speaking: !!speaking[m.userId], stream: m.me ? call.localVideo : peer?.stream ?? null }; })} />
          </Suspense></Safe3D>
          <div className="cam-corner">
            {t.members.map((m) => {
              const peer = !m.me ? peerMap[m.userId] : undefined;
              const stream = m.me ? call.localVideo : peer?.stream ?? null;
              const on = m.me ? call.camOn : !!peer?.cam;
              if (!on || !stream) return null;
              return (
                <div key={m.userId} className={`cam-tile ${speaking[m.userId] ? 'speaking' : ''}`}>
                  <Stream stream={stream} className={m.me ? 'mirror' : ''} />
                  <span>{m.me ? 'Bạn' : m.name}</span>
                </div>
              );
            })}
          </div>
          <div className="class3d-tools">
            {call.present && (call.present.presenterId === me
              ? <><button type="button" className="slide-nav" onClick={() => call.gotoSlide(Math.max(0, call.present!.index - 1))} disabled={call.present.index === 0} title="Về slide trước (hoặc phím mũi tên trái)"><ChevronLeft size={15} />Slide trước</button><span className="slide-count">{call.present.index + 1}/{call.present.deck.slides.length}</span><button type="button" className="slide-nav" onClick={() => call.gotoSlide(Math.min(call.present!.deck.slides.length - 1, call.present!.index + 1))} disabled={call.present.index >= call.present.deck.slides.length - 1} title="Sang slide sau (hoặc phím mũi tên phải)">Slide sau<ChevronRight size={15} /></button></>
              : <span className="slide-count">Slide {call.present.index + 1}/{call.present.deck.slides.length}</span>)}
            <button type="button" className={call.micOn ? 'on' : ''} onClick={call.toggleMic} disabled={!call.connected} title={call.micOn ? 'Tắt mic' : 'Bật mic'}>{call.micOn ? <Mic size={15} /> : <MicOff size={15} />}Mic</button>
            <button type="button" className={call.camOn ? 'on' : ''} onClick={call.toggleCam} disabled={!call.connected} title={call.camOn ? 'Tắt camera' : 'Bật camera'}>{call.camOn ? <Video size={15} /> : <VideoOff size={15} />}Camera</button>
            <button type="button" className={gesture === 'raise' ? 'on' : ''} onClick={doRaise} title="Giơ tay phát biểu"><Hand size={15} />Giơ tay</button>
            <button type="button" className={gesture === 'wave' ? 'on' : ''} onClick={doWave} title="Vẫy tay chào"><Smile size={15} />Vẫy tay</button>
            {meTeacher && <button type="button" className={gesture === 'hit' ? 'on' : ''} onClick={doHit} title="Cầm thước vụt xuống bàn (cả lớp cùng thấy)"><Ruler size={15} />Đánh thước</button>}
            <button type="button" className={showNames ? '' : 'on'} onClick={() => { setShowNames(!showNames); setPref('lt-names', showNames ? '0' : '1'); }} title={showNames ? 'Ẩn tên trên đầu nhân vật' : 'Hiện tên trên đầu nhân vật'}>{showNames ? <EyeOff size={15} /> : <Eye size={15} />}{showNames ? 'Ẩn tên' : 'Hiện tên'}</button>
            <button type="button" onClick={doThrow} disabled={t.members.filter((m) => !m.me && m.online).length === 0} title="Ném cục tẩy vào một bạn trong lớp (cả bàn cùng thấy)"><Eraser size={15} />Ném tẩy</button>
            <button type="button" onClick={toggleFull} title={full ? 'Thu nhỏ' : 'Phóng to toàn màn hình'}>{full ? <Minimize2 size={15} /> : <Maximize2 size={15} />}{full ? 'Thu nhỏ' : 'Phóng to'}</button>
          </div>
          <div className="class3d-bottom">
          <div className="class3d-views" role="toolbar" aria-label="Góc nhìn">
            {VIEWS.map((v) => <button key={v.id} type="button" className={view === v.id ? 'on' : ''} aria-pressed={view === v.id} onClick={() => pickView(v.id)} title={`${v.title} (phím ${v.key})`}><v.Icon size={15} />{v.label}</button>)}
          </div>
          <div className="class3d-hint">{view === 'board' ? 'Cận bảng: cuộn để phóng to, kéo để dời, bấm đúp để về vừa khít' : view === 'lecturer' ? 'Góc giảng viên: kéo chuột để nhìn quanh lớp, cuộn để thu phóng' : <>{meTeacher ? 'W A S D để đi lại, E để ngồi/đứng dậy ở ghế sau bàn giảng · ' : ''}{fp || view === 'tp' ? 'Bấm vào khung 3D rồi di chuột để quay góc nhìn, G hoặc Esc để hiện con trỏ' : 'Kéo chuột để xoay, cuộn để phóng to' + (meTeacher ? '' : ' · Bấm số ghế để chuyển chỗ')}</>}{' · Phím 1–5 đổi góc nhìn'}</div>
          </div>
        </div>
      ) : (
      <div className="round" style={{ width: 2 * R + 48, height: 2 * R + 64, ['--in' as string]: `${24 + chairSize / 2 + 10}px` }}>
        <div className="round-top"><b>{t.name}</b>{t.courseCode && <span>{t.courseCode}</span>}</div>
        {Array.from({ length: t.capacity }).map((_, i) => {
          const a = (i / t.capacity) * 2 * Math.PI - Math.PI / 2;
          const m = t.members[i];
          const peer = m && !m.me ? peerMap[m.userId] : undefined;
          const mic = m ? (m.me ? call.micOn : !!peer?.mic) : false;
          const cam = m ? (m.me ? call.camOn : !!peer?.cam) : false;
          const stream = m?.me ? call.localVideo : peer?.stream ?? null;
          const size = cam ? camSize : chairSize;
          return (
            <div key={i} className={`chair ${m ? (m.online ? 'on' : 'away') : 'vacant'} ${m?.me ? 'me' : ''} ${m?.role === 'giang-vien' ? 'gv' : ''} ${m && speaking[m.userId] ? 'speaking' : ''} ${cam ? 'cam' : ''}`}
              style={{ width: size, height: size, left: R + 24 + R * Math.cos(a) - size / 2, top: R + 24 + R * Math.sin(a) - size / 2 }}>
              {m && cam && stream ? <Stream stream={stream} className={`chair-video ${m.me ? 'mirror' : ''}`} /> : m ? initial(m.name) : ''}
              {m?.role === 'giang-vien' && <span className="gv-badge">GV</span>}
              {m && <span className={`chair-mic ${mic ? 'on' : ''}`} title={mic ? 'Đang bật mic' : 'Mic tắt'}>{mic ? <Mic size={11} /> : <MicOff size={11} />}</span>}
              {peer && peer.link === 'dang-noi' && <span className="chair-link" title="Đang kết nối…" />}
              {peer && peer.link === 'loi' && <span className="chair-link bad" title="Không nối được" />}
              {m && <span className="chair-name" style={{ top: size + 4 }}>{m.name.split(' ').slice(-2).join(' ')}</span>}
            </div>
          );
        })}
      </div>
      )}
      {call.peers.map((p) => <Voice key={p.id} stream={p.stream} trackCount={p.stream?.getAudioTracks().length ?? 0} onBlocked={setBlocked} />)}

      <div className="call">
        <div className="call-bar">
          {!view3d && <button className={`call-btn ${call.micOn ? 'on' : ''}`} onClick={call.toggleMic} disabled={!call.connected} title={call.micOn ? 'Tắt mic' : 'Bật mic'}>{call.micOn ? <Mic size={16} /> : <MicOff size={16} />}{call.micOn ? 'Đang bật mic' : 'Bật mic'}</button>}
          {!view3d && <button className={`call-btn ${call.camOn ? 'on' : ''}`} onClick={call.toggleCam} disabled={!call.connected} title={call.camOn ? 'Tắt camera' : 'Bật camera'}>{call.camOn ? <Video size={16} /> : <VideoOff size={16} />}{call.camOn ? 'Đang bật camera' : 'Bật camera'}</button>}
          <div className="lt-menu-wrap" ref={menuRef}>
            <button className={`call-btn ${menuOpen ? 'on' : ''}`} onClick={() => setMenuOpen((o) => !o)} title="Mở danh sách tùy chọn của bàn"><MenuIcon size={16} />Tùy chọn</button>
            {menuOpen && (
              <div className="lt-menu">
                <div className="lt-menu-sec">
          <button className={`lt-mi ${call.present?.presenterId === me ? 'on' : ''}`} disabled={!call.connected || (!!call.present && call.present.presenterId !== me)} onClick={() => { setMenuOpen(false); if (call.present?.presenterId === me) call.stopPresent(); else setPicking((x) => !x); }} title="Trình chiếu slide cho cả bàn"><Presentation size={16} />{call.present?.presenterId === me ? 'Dừng trình chiếu' : 'Trình chiếu'}</button>
          {meTeacher && <button className="lt-mi" disabled={!call.connected || call.quiz?.state.status === 'open'} onClick={() => { setMenuOpen(false); setComposeOpen(true); }} title={call.quiz?.state.status === 'open' ? 'Đang có một đề diễn ra, hãy dừng đề đó trước' : 'Ra câu hỏi nhanh (trả lời trong 30 giây) hoặc đề kiểm tra làm trong buổi'}><ClipboardList size={16} />Ra đề kiểm tra</button>}
          <button className="lt-mi" disabled={!call.connected || (!!call.present && call.present.presenterId !== me)} onClick={() => { setMenuOpen(false); fileRef.current?.click(); }} title="Chọn tệp PowerPoint (.pptx) hoặc PDF trên máy để chiếu lên màn chiếu của lớp"><Presentation size={16} />Trình chiếu từ file trên máy</button>
          <button className={`lt-mi ${call.sharing ? 'on' : ''}`} disabled={!call.connected || screenBusy} onClick={() => { setMenuOpen(false); if (call.sharing) call.stopShare(); else void call.startShare(); }} title={screenBusy ? 'Đang có người khác chia sẻ màn hình' : 'Chiếu màn hình hoặc cửa sổ (ví dụ bài PowerPoint đang mở) từ máy của bạn lên màn chiếu của lớp'}><MonitorUp size={16} />{call.sharing ? 'Dừng chia sẻ màn hình' : 'Chia sẻ màn hình từ máy'}</button>
          {hasGL() && <button className="lt-mi" onClick={() => { const v = !view3d; setView3d(v); setPref('lt-view', v ? '3d' : '2d'); }} title="Đổi giữa lớp học 3D và bàn tròn">{view3d ? <Circle size={16} /> : <Box size={16} />}{view3d ? 'Bàn tròn' : 'Lớp 3D'}</button>}
          {view3d && <button className={`lt-mi ${showAv ? 'on' : ''}`} onClick={() => { setShowAv(!showAv); setPref('lt-avatars', showAv ? '0' : '1'); }} title="Bật hoặc tắt nhân vật chibi"><Smile size={16} />Nhân vật: {showAv ? 'bật' : 'tắt'}</button>}
          {view3d && showAv && <label className="lt-mi-range">Cỡ nhân vật<input className="avsize" type="range" min="0.6" max="1.5" step="0.1" value={avSize} title="Kích thước nhân vật" onChange={(e) => { setAvSize(Number(e.target.value)); setPref('lt-avsize', e.target.value); }} /></label>}
                </div>
                {menu && <div className="lt-menu-sec">{menu}</div>}
              </div>
            )}
          </div>
          <span className="call-status">{call.connected ? (call.peers.length ? `${call.peers.length} người cùng bàn` : 'Chưa có ai khác trong bàn') : 'Đang kết nối…'}</span>
        </div>
        {picking && !call.present && (
          <div className="deck-pick">
            <button type="button" className="deck-file" onClick={() => fileRef.current?.click()}><Presentation size={16} />Chọn từ file trên máy (.pptx, .pdf)</button>
            {decks.length === 0 && <small>Hoặc chiếu slide từ buổi học đã soạn (hiện chưa có buổi nào có slide, slide được tạo ở bước Soạn bài).</small>}
            {decks.map((d) => <button key={d.key} onClick={() => { call.startPresent(d.deck); setPicking(false); }}>{d.label} <small>{d.deck.slides.length} slide</small></button>)}
          </div>
        )}
        <input ref={fileRef} type="file" accept=".pptx,.pdf" hidden onChange={(e) => { void pickDeckFile(e.target.files?.[0]); e.target.value = ''; }} />
        {deckMsg && <div className="call-err">{deckMsg}</div>}
        {call.error && <div className="call-err">{call.error}</div>}
        {bad.length > 0 && <div className="call-err">Chưa nối được với {bad.map((p) => p.name || 'một thành viên').join(', ')}. Có thể mạng của một trong hai bên chặn kết nối trực tiếp, thử đổi sang wifi khác hoặc tải lại trang.</div>}
        {blocked && <button className="call-btn on" onClick={() => window.dispatchEvent(new Event('click'))}>🔊 Bấm để nghe tiếng của bạn bè (trình duyệt đang chặn tự phát)</button>}
      </div>
      </div>
      <div className="lt-right"><TableSideTabs t={t} me={me}><ChatBox tableId={t.id} /></TableSideTabs></div>
      </div>
    </div>
  );
}
