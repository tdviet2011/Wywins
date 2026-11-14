/**
 * Lõi thời gian thực của bàn học nhóm: kết nối WebSocket tới server và WebRTC giữa các thành viên.
 * Quản lý mic/camera/chia sẻ màn hình, trình chiếu slide đồng bộ, ghế trong lớp 3D, đề kiểm tra nhanh.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { cleanMic, MIC_CONSTRAINTS, type CleanMic } from '@/lib/micFilter';
import { api, getToken } from '@/services/api';

export interface Deck { title: string; slides: { title: string; bullets: string[]; image?: string }[] }
export interface PresentState { presenterId: string; presenterName: string; deck: Deck; index: number }

export interface QuizState {
  id: string; kind: 'quick' | 'test'; title: string; status: 'open' | 'closed'; endsAt: number; now: number; durationSec: number;
  questions: { q: string; options: string[] }[]; answered: number; submitted: number; mine: Record<string, number>; done: boolean; total: number;
  correct?: number[]; stats?: number[][]; myScore?: number; board?: { name: string; score: number }[];
}
export interface QuizDraft { kind: 'quick' | 'test'; title: string; durationSec?: number; durationMin?: number; questions: { q: string; options: string[]; correct: number }[] }

export interface CallPeer { id: string; name: string; stream: MediaStream | null; mic: boolean; cam: boolean; sharing: boolean; screen: MediaStream | null; link: 'dang-noi' | 'da-noi' | 'loi' }

const DEFAULT_ICE: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] };

interface PeerConn { pc: RTCPeerConnection; stream: MediaStream; screenTr: RTCRtpTransceiver | null; makingOffer: boolean; ignoreOffer: boolean; polite: boolean; queue: Promise<void> }

/** Mic và camera giữa những người cùng bàn (WebRTC, kết nối trực tiếp giữa các trình duyệt). Mặc định tắt cả hai. */
export function useTableCall(tableId: string | null, me: string | null) {
  const [peers, setPeers] = useState<Record<string, CallPeer>>({});
  const [seatMap, setSeatMap] = useState<Record<string, number>>({});
  const mySeat = useRef<number | null>(null);
  const [quiz, setQuiz] = useState<{ state: QuizState; recvAt: number } | null>(null);
  const [gestures, setGestures] = useState<Record<string, 'none' | 'raise' | 'wave' | 'hit'>>({});
  const [fx, setFx] = useState<{ n: number; from: string; to: string } | null>(null);
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [localAudio, setLocalAudio] = useState<MediaStream | null>(null);
  const [localVideo, setLocalVideo] = useState<MediaStream | null>(null);
  const [present, setPresent] = useState<PresentState | null>(null);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const ws = useRef<WebSocket | null>(null);
  const conns = useRef(new Map<string, PeerConn>());
  const tracks = useRef<{ audio: MediaStreamTrack | null; video: MediaStreamTrack | null }>({ audio: null, video: null });
  const state = useRef({ mic: false, cam: false, sharing: false });
  const ice = useRef<RTCConfiguration>(DEFAULT_ICE);
  const shareTrack = useRef<MediaStreamTrack | null>(null);
  const shareStream = useRef<MediaStream | null>(null);
  const [localScreen, setLocalScreen] = useState<MediaStream | null>(null);

  const patch = useCallback((id: string, p: Partial<CallPeer>) => setPeers((x) => (x[id] ? { ...x, [id]: { ...x[id], ...p } } : x)), []);
  const send = (to: string, data: unknown) => { if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ type: 'signal', to, data })); };
  const trOf = (pc: RTCPeerConnection, kind: 'audio' | 'video') => pc.getTransceivers().find((t) => t.receiver.track.kind === kind);

  /** Gắn luồng màn hình đang chia sẻ (nếu có) vào kết nối này, dùng đường video riêng để không lẫn với camera. */
  const attachScreen = (c: PeerConn) => {
    const track = shareTrack.current; if (!track || !shareStream.current) return;
    if (c.screenTr) { void c.screenTr.sender.replaceTrack(track); c.screenTr.direction = 'sendonly'; }
    else c.screenTr = c.pc.addTransceiver(track, { direction: 'sendonly', streams: [shareStream.current] });
  };
  const attachLocal = (pc: RTCPeerConnection) => {
    for (const kind of ['audio', 'video'] as const) {
      const track = tracks.current[kind]; const tr = trOf(pc, kind);
      if (tr && track) { void tr.sender.replaceTrack(track); tr.direction = 'sendrecv'; }
    }
  };

  const makePeer = useCallback((id: string, name: string, initiator: boolean) => {
    const old = conns.current.get(id);
    if (old) return old;
    // Mỗi người khác trong bàn có một kết nối WebRTC riêng (mạng lưới ngang hàng), dùng STUN/TURN lấy từ /api/study/ice.
    const pc = new RTCPeerConnection(ice.current);
    const c: PeerConn = { pc, stream: new MediaStream(), screenTr: null, makingOffer: false, ignoreOffer: false, polite: (me ?? '') > id, queue: Promise.resolve() };
    conns.current.set(id, c);
    setPeers((x) => ({ ...x, [id]: x[id] ?? { id, name, stream: c.stream, mic: false, cam: false, sharing: false, screen: null, link: 'dang-noi' } }));
    if (initiator) { pc.addTransceiver('audio', { direction: 'recvonly' }); pc.addTransceiver('video', { direction: 'recvonly' }); }
    pc.onicecandidate = (e) => { if (e.candidate) send(id, { candidate: e.candidate }); };
    pc.ontrack = (e) => {
      if (e.streams.length > 0) { const ss = new MediaStream([e.track]); setPeers((x) => (x[id] ? { ...x, [id]: { ...x[id], screen: ss } } : x)); return; } // luồng có nhãn riêng là màn hình chia sẻ
      c.stream.addTrack(e.track); setPeers((x) => (x[id] ? { ...x, [id]: { ...x[id], stream: c.stream } } : x));
    };
    pc.onnegotiationneeded = async () => {
      try { c.makingOffer = true; await pc.setLocalDescription(); send(id, { description: pc.localDescription }); } catch { /* bỏ qua */ } finally { c.makingOffer = false; }
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'failed') { pc.restartIce(); setPeers((x) => (x[id] ? { ...x, [id]: { ...x[id], link: 'loi' } } : x)); }
      else if (st === 'disconnected') setTimeout(() => { if (pc.connectionState === 'disconnected') pc.restartIce(); }, 3000);
      else if (st === 'connected') setPeers((x) => (x[id] ? { ...x, [id]: { ...x[id], link: 'da-noi' } } : x));
    };
    attachLocal(pc); attachScreen(c);
    // quá 15 giây mà chưa nối được thì báo lỗi (thường do mạng chặn kết nối trực tiếp) và thử lại đường truyền
    setTimeout(() => { if (conns.current.get(id) === c && pc.connectionState !== 'connected') { setPeers((x) => (x[id] && x[id].link !== 'da-noi' ? { ...x, [id]: { ...x[id], link: 'loi' } } : x)); try { pc.restartIce(); } catch { /* bỏ qua */ } } }, 15000);
    return c;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);

  const dropPeer = useCallback((id: string) => {
    conns.current.get(id)?.pc.close(); conns.current.delete(id);
    setPeers((x) => { const { [id]: _gone, ...rest } = x; return rest; });
  }, []);

  const handleSignal = useCallback(async (from: string, data: { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit; state?: { mic: boolean; cam: boolean; sharing?: boolean } }) => {
    if (data.state) { patch(from, data.state.sharing === false ? { ...data.state, screen: null } : data.state); return; }
    const c = conns.current.get(from) ?? makePeer(from, '', false);
    const pc = c.pc;
    // xử lý lần lượt từng tin báo hiệu của mỗi người, tránh ứng viên mạng (ICE) đến trước khi mô tả kết nối được áp dụng
    const run = async () => { try {
      if (data.description) {
        const collision = data.description.type === 'offer' && (c.makingOffer || pc.signalingState !== 'stable');
        c.ignoreOffer = !c.polite && collision;
        if (c.ignoreOffer) return;
        await pc.setRemoteDescription(data.description);
        if (data.description.type === 'offer') { attachLocal(pc); attachScreen(c); await pc.setLocalDescription(); send(from, { description: pc.localDescription }); send(from, { state: state.current }); }
      } else if (data.candidate) {
        try { await pc.addIceCandidate(data.candidate); } catch (e) { if (!c.ignoreOffer) throw e; }
      }
    } catch { /* bỏ qua lỗi lẻ, kết nối sẽ tự thử lại */ } };
    c.queue = c.queue.then(run);
    await c.queue;
  }, [makePeer, patch]);

  // Kết nối kênh báo hiệu khi đang ngồi bàn. Tự nối lại nếu đứt, và gửi tin "ping" để máy chủ trung gian không cắt kênh rảnh.
  useEffect(() => {
    if (!tableId || !me) return;
    let closed = false, tries = 0;
    let retry: ReturnType<typeof setTimeout> | undefined, beat: ReturnType<typeof setInterval> | undefined;
    const names = new Map<string, string>();
    const pendingDrop = new Map<string, ReturnType<typeof setTimeout>>();
    const keep = (id: string) => { const t = pendingDrop.get(id); if (t) { clearTimeout(t); pendingDrop.delete(id); } };
    const dropLater = (id: string) => { keep(id); pendingDrop.set(id, setTimeout(() => { pendingDrop.delete(id); dropPeer(id); }, 8000)); }; // chờ 8 giây phòng người đó chỉ đứt kênh rồi nối lại

    const connect = () => {
      const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/study/ws/${tableId}?token=${encodeURIComponent(getToken() ?? '')}`;
      // Kênh WebSocket: nhận/gửi tín hiệu WebRTC (offer/answer/ice), trạng thái trình chiếu, ghế ngồi và đề kiểm tra.
      const sock = new WebSocket(url); ws.current = sock; let firstSeats = true;
      sock.onopen = () => {
        tries = 0; setConnected(true); setError('');
        clearInterval(beat); beat = setInterval(() => { if (sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ type: 'ping' })); }, 20000);
        broadcastState();
      };
      sock.onclose = (ev) => {
        clearInterval(beat); setConnected(false);
        if (closed || ws.current !== sock) return;
        if (ev.code === 4403 || ev.code === 4401) { setError('Bạn không còn ngồi ở bàn này.'); return; }
        tries += 1;
        if (tries > 4) setError('Đang thử nối lại cuộc gọi…');
        retry = setTimeout(connect, Math.min(1000 * 2 ** (tries - 1), 8000));
      };
      sock.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.type === 'peers') {
          const ids = new Set<string>();
          for (const p of m.peers) { ids.add(p.id); names.set(p.id, p.name); keep(p.id); makePeer(p.id, p.name, true); }
          for (const id of conns.current.keys()) if (!ids.has(id)) dropLater(id);
        } else if (m.type === 'peer-joined') {
          keep(m.peer.id); names.set(m.peer.id, m.peer.name);
          setPeers((x) => (x[m.peer.id] ? x : { ...x, [m.peer.id]: { id: m.peer.id, name: m.peer.name, stream: null, mic: false, cam: false, sharing: false, screen: null, link: 'dang-noi' } }));
          if (conns.current.has(m.peer.id)) send(m.peer.id, { state: state.current });
        } else if (m.type === 'signal') {
          keep(m.from);
          if (!conns.current.has(m.from) && names.has(m.from)) patch(m.from, { name: names.get(m.from) ?? '' });
          void handleSignal(m.from, m.data);
        } else if (m.type === 'present') setPresent(m.state ?? null);
        else if (m.type === 'quiz') setQuiz(m.state ? { state: m.state, recvAt: Date.now() } : null);
        else if (m.type === 'seats') {
          setSeatMap(m.seats ?? {});
          const mine = m.seats?.[me];
          if (firstSeats) { firstSeats = false; if (mySeat.current !== null && mine !== mySeat.current) sock.send(JSON.stringify({ type: 'fx', kind: 'seat', slot: mySeat.current })); } // nối lại: xin lại chỗ đã chọn một lần
          else mySeat.current = typeof mine === 'number' ? mine : null; // máy chủ từ chối: theo chỗ máy chủ ghi nhận
        }
        else if (m.type === 'fx' && m.kind === 'seat') { setSeatMap((x) => { if (m.slot < 0) { const { [m.from]: _g, ...rest } = x; return rest; } return { ...x, [m.from]: m.slot }; }); if (m.from === me) mySeat.current = m.slot < 0 ? null : m.slot; }
        else if (m.type === 'fx' && m.kind === 'gesture') setGestures((x) => ({ ...x, [m.from]: m.g }));
        else if (m.type === 'fx' && m.kind === 'move') pos.current[m.from] = { x: m.x, z: m.z, ry: m.ry, at: Date.now() };
        else if (m.type === 'fx') setFx({ n: m.n, from: m.from, to: m.to });
        else if (m.type === 'peer-left') dropLater(m.id);
      };
    };
    api.study.ice().then((cfg) => { ice.current = { iceServers: cfg.iceServers }; }).catch(() => undefined).finally(() => { if (!closed) connect(); });
    return () => {
      closed = true; clearTimeout(retry); clearInterval(beat);
      for (const t of pendingDrop.values()) clearTimeout(t);
      const sock = ws.current; ws.current = null; sock?.close();
      for (const id of [...conns.current.keys()]) { conns.current.get(id)?.pc.close(); conns.current.delete(id); }
      setPeers({}); setConnected(false); setPresent(null); setQuiz(null);
      for (const k of ['audio', 'video'] as const) { tracks.current[k]?.stop(); tracks.current[k] = null; }
      micClean.current?.stop(); micClean.current = null;
      shareTrack.current?.stop(); shareTrack.current = null; shareStream.current = null; setLocalScreen(null);
      state.current = { mic: false, cam: false, sharing: false }; setMicOn(false); setCamOn(false); setLocalVideo(null); setLocalAudio(null);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableId, me, makePeer, handleSignal, dropPeer, patch]);

  const pos = useRef<Record<string, { x: number; z: number; ry: number; at: number }>>({});
  const sendMove = useCallback((x: number, z: number, ry: number) => { if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ type: 'fx', kind: 'move', x, z, ry })); }, []);
  const pickSeat = useCallback((slot: number) => { if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ type: 'fx', kind: 'seat', slot })); }, []);
  const sendGesture = useCallback((g: 'none' | 'raise' | 'wave' | 'hit') => { if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ type: 'fx', kind: 'gesture', g })); }, []);
  const throwAt = useCallback((to: string) => { if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ type: 'fx', kind: 'throw', to })); }, []);
  const sendPresent = useCallback((msg: Record<string, unknown>) => { if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ type: 'present', ...msg })); }, []);

  function broadcastState() { for (const id of conns.current.keys()) send(id, { state: state.current }); }

  const micClean = useRef<CleanMic | null>(null);
  const setKind = useCallback(async (kind: 'audio' | 'video', on: boolean) => {
    setError('');
    try {
      if (on) {
        const s = await navigator.mediaDevices.getUserMedia(kind === 'audio' ? MIC_CONSTRAINTS : { video: { width: 640, height: 360 } });
        let track = s.getTracks()[0];
        if (kind === 'audio') { micClean.current?.stop(); const cm = cleanMic(s); micClean.current = cm; track = cm.track; }
        tracks.current[kind] = track;
        for (const { pc } of conns.current.values()) attachLocal(pc);
        if (kind === 'video') setLocalVideo(new MediaStream([track])); else setLocalAudio(new MediaStream([track]));
      } else {
        const track = tracks.current[kind]; track?.stop(); tracks.current[kind] = null;
        if (kind === 'audio') { micClean.current?.stop(); micClean.current = null; }
        for (const { pc } of conns.current.values()) { const tr = trOf(pc, kind); if (tr) { void tr.sender.replaceTrack(null); tr.direction = 'recvonly'; } }
        if (kind === 'video') setLocalVideo(null); else setLocalAudio(null);
      }
      state.current = kind === 'audio' ? { ...state.current, mic: on } : { ...state.current, cam: on };
      (kind === 'audio' ? setMicOn : setCamOn)(on);
      broadcastState();
    } catch (e) {
      const n = (e as DOMException).name;
      setError(n === 'NotAllowedError' ? 'Trình duyệt chưa cho phép dùng mic/camera. Hãy bấm biểu tượng ổ khóa trên thanh địa chỉ để cho phép.' : n === 'NotFoundError' ? 'Không tìm thấy mic/camera trên thiết bị này.' : 'Không bật được mic/camera.');
    }
  }, []);

  const quizSend = useCallback((msg: Record<string, unknown>) => { if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ type: 'quiz', ...msg })); }, []);
  const answerQuiz = useCallback((qi: number, choice: number) => {
    setQuiz((x) => (x ? { ...x, state: { ...x.state, mine: { ...x.state.mine, [String(qi)]: choice } } } : x)); // hiện lựa chọn ngay, máy chủ ghi nhận sau
    quizSend({ action: 'answer', qi, choice });
  }, [quizSend]);
  const stopShare = useCallback(() => {
    shareTrack.current?.stop(); shareTrack.current = null; shareStream.current = null; setLocalScreen(null);
    for (const c of conns.current.values()) if (c.screenTr) { void c.screenTr.sender.replaceTrack(null); c.screenTr.direction = 'inactive'; }
    state.current = { ...state.current, sharing: false }; broadcastState();
  }, []);
  const startShare = useCallback(async () => {
    setError('');
    if (!navigator.mediaDevices?.getDisplayMedia) { setError('Trình duyệt này chưa hỗ trợ chia sẻ màn hình (hãy dùng Chrome, Edge hoặc Firefox trên máy tính).'); return; }
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false });
      const track = s.getVideoTracks()[0]; track.onended = () => stopShare();
      shareTrack.current?.stop(); shareTrack.current = track; shareStream.current = s; setLocalScreen(s);
      for (const c of conns.current.values()) attachScreen(c);
      state.current = { ...state.current, sharing: true }; broadcastState();
    } catch (e) {
      if ((e as DOMException).name !== 'NotAllowedError') setError('Không bật được chia sẻ màn hình.'); // người dùng bấm Hủy thì không báo lỗi
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopShare]);

  return { quiz, startQuiz: (d: QuizDraft) => quizSend({ action: 'start', quiz: d }), answerQuiz, submitQuiz: () => quizSend({ action: 'submit' }), closeQuiz: () => quizSend({ action: 'close' }), clearQuiz: () => quizSend({ action: 'clear' }), sharing: !!localScreen, localScreen, startShare, stopShare, seatMap, pickSeat, gestures, sendGesture, fx, throwAt, pos, sendMove, present, startPresent: (deck: Deck) => sendPresent({ action: 'start', deck }), gotoSlide: (index: number) => sendPresent({ action: 'goto', index }), stopPresent: () => sendPresent({ action: 'stop' }), peers: Object.values(peers), micOn, camOn, localVideo, localAudio, error, connected, toggleMic: () => setKind('audio', !micOn), toggleCam: () => setKind('video', !camOn) };
}
