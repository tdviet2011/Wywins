import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mic, Upload, Volume2, Square } from 'lucide-react';
import { Card, Empty } from '@/components/ui';
import { SlideBody } from '@/components/SlideBody';
import { api } from '@/services/api';
import { speechSupported, useSpeech } from '@/lib/speech';
import type { Lesson } from '@/types/domain';
import { SlideCaptionsEditor } from './SlideCaptionsEditor';
import { SlideAvatarEditor } from './SlideAvatarEditor';
import { SpeechVoicePicker } from './SpeechVoicePicker';

function usePreview(blob: Blob | null) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!blob) { setUrl(''); return; }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

export function SlideNarration({ lesson, editLink, refresh, initialSlide = 0, onBusyChange, disabled: externallyDisabled = false }: { lesson: Lesson; editLink: string; refresh: () => Promise<void>; initialSlide?: number; onBusyChange?: (busy: boolean) => void; disabled?: boolean }) {
  const [active, setActive] = useState(Math.max(0, Math.min(initialSlide, lesson.segments.length - 1)));
  const [mode, setMode] = useState<'browser' | 'recorded'>('browser');
  const speech = useSpeech();
  const { speak, stop, speaking, hasVoice, error: speechError } = speech;
  const root = useRef<HTMLDivElement>(null);
  const [rate, setRate] = useState(1);
  const [candidate, setCandidate] = useState<{ blob: Blob; name: string } | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const mic = useRef<MediaRecorder>();
  const context = useRef<AudioContext>();
  const meter = useRef<number>();
  const mounted = useRef(true);
  const candidateUrl = usePreview(candidate?.blob ?? null);
  const slide = lesson.segments[active];
  const ready = lesson.segments.filter((s) => s.audio && !s.audio.stale).length;

  useEffect(() => { onBusyChange?.(!!busy || recording); }, [busy, recording, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);

  useEffect(() => {
    stop();
    root.current?.querySelectorAll('audio').forEach((audio) => audio.pause());
  }, [active, rate, slide?.transcript, stop]);

  useEffect(() => {
    mounted.current = true;
    void navigator.mediaDevices?.enumerateDevices().then((all) => setDevices(all.filter((d) => d.kind === 'audioinput'))).catch(() => {});
    return () => {
      mounted.current = false;
      window.clearInterval(meter.current);
      mic.current?.stream.getTracks().forEach((track) => track.stop());
      void context.current?.close().catch(() => {});
    };
  }, []);

  function choose(index: number) {
    setActive(index); setCandidate(null); setError(''); setMessage(''); setSeconds(0);
  }

  function changeMode(next: typeof mode) {
    root.current?.querySelectorAll('audio').forEach((audio) => audio.pause());
    stop(); setMode(next); setError(''); setMessage('');
  }

  async function run(label: string, task: () => Promise<void>) {
    stop(); root.current?.querySelectorAll('audio').forEach((audio) => audio.pause());
    setBusy(label); setError(''); setMessage('');
    try { await task(); }
    catch (cause) {
      if (mounted.current) {
        setError(cause instanceof Error ? cause.message : 'Không xử lý được âm thanh');
      }
    }
    finally { if (mounted.current) setBusy(''); }
  }

  async function start() {
    await run('Đang mở micro…', async () => {
      if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined') throw new Error('Micro cần HTTPS hoặc localhost. Bạn có thể tải file âm thanh.');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true }).catch((cause: unknown) => {
        const name = cause instanceof DOMException ? cause.name : '';
        throw new Error(name === 'NotAllowedError' ? 'Micro chưa được cho phép. Hãy cho phép trang web dùng micro trong cài đặt trình duyệt rồi thử lại.' : name === 'NotFoundError' ? 'Không tìm thấy micro. Hãy kết nối micro hoặc tải tệp âm thanh có sẵn.' : 'Không mở được micro. Hãy kiểm tra thiết bị rồi thử lại hoặc tải tệp âm thanh có sẵn.');
      });
      if (!mounted.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      try {
        const recorder = new MediaRecorder(stream);
        mic.current = recorder;
        const audioContext = new AudioContext(); context.current = audioContext;
        const analyser = audioContext.createAnalyser();
        audioContext.createMediaStreamSource(stream).connect(analyser);
        const samples = new Uint8Array(analyser.fftSize);
        const chunks: Blob[] = [];
        let failed = false;
        recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
        recorder.onerror = () => {
          failed = true;
          window.clearInterval(meter.current);
          stream.getTracks().forEach((track) => track.stop());
          void audioContext.close().catch(() => {});
          if (mounted.current) { setRecording(false); setLevel(0); setError('Micro gặp lỗi khi thu. Hãy kiểm tra thiết bị rồi thu lại, hoặc tải tệp âm thanh có sẵn.'); }
        };
        recorder.onstop = () => {
          window.clearInterval(meter.current);
          stream.getTracks().forEach((t) => t.stop());
          void audioContext.close().catch(() => {});
          if (!mounted.current) return;
          setRecording(false); setLevel(0);
          if (!failed && chunks.length) {
            const ext = recorder.mimeType.includes('mp4') ? 'm4a' : recorder.mimeType.includes('ogg') ? 'ogg' : 'webm';
            setCandidate({ blob: new Blob(chunks, { type: recorder.mimeType }), name: `ban-thu.${ext}` });
          } else if (!failed) setError('Chưa thu được âm thanh. Hãy kiểm tra micro rồi thu lại.');
        };
        recorder.start(); setCandidate(null); setSeconds(0); setRecording(true);
        const began = performance.now();
        meter.current = window.setInterval(() => {
          const elapsed = (performance.now() - began) / 1000;
          setSeconds(Math.floor(elapsed));
          analyser.getByteTimeDomainData(samples);
          setLevel(Math.min(1, Math.sqrt(samples.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / samples.length) * 3));
          if (elapsed >= 599 && recorder.state === 'recording') recorder.stop();
        }, 100);
        void navigator.mediaDevices.enumerateDevices().then((all) => setDevices(all.filter((d) => d.kind === 'audioinput'))).catch(() => {});
      } catch (cause) {
        stream.getTracks().forEach((t) => t.stop());
        void context.current?.close().catch(() => {});
        throw cause;
      }
    });
  }

  if (!slide?.id) return <Card><Empty title="Chưa có mã slide">Lưu lại bài giảng ở bước Soạn bài để dùng công cụ thu âm từng slide.</Empty></Card>;
  const disabled = !!busy || recording || externallyDisabled;

  return <div className="stack" ref={root}>
    <Card title="Âm thanh từng slide" sub={`${ready}/${lesson.segments.length} slide có âm thanh khớp lời giảng`}>
      <div className="narration-modes" role="group" aria-label="Cách tạo âm thanh">
        <button className={`btn ${mode === 'browser' ? 'soft' : ''}`} aria-pressed={mode === 'browser'} disabled={disabled} onClick={() => changeMode('browser')}><Volume2 size={17} />Nghe miễn phí trên web</button>
        <button className={`btn ${mode === 'recorded' ? 'soft' : ''}`} aria-pressed={mode === 'recorded'} disabled={disabled} onClick={() => changeMode('recorded')}><Mic size={17} />Giảng viên tự thu âm</button>
      </div>
    </Card>
    <div className="narration-grid">
      <Card title="Slide" flush>
        <div className="narration-list">
          {lesson.segments.map((item, index) => <button key={item.id ?? index} className={`inbox-item ${active === index ? 'on' : ''}`} disabled={disabled} aria-pressed={active === index} onClick={() => choose(index)}>
            <strong>{index + 1}. {item.slideTitle || 'Chưa có tiêu đề'}</strong>
            <span className={`badge ${item.audio?.stale ? 'warn' : item.audio ? 'ok' : ''}`}>{item.audio?.stale ? 'Cần cập nhật' : item.audio ? item.audio.kind === 'tts' ? 'Giọng AI' : 'Đã thu' : 'Chưa có'}</span>
          </button>)}
        </div>
      </Card>
      <Card title={`Slide ${active + 1} · ${slide.slideTitle || 'Chưa có tiêu đề'}`}>
        <div className="narration-preview"><SlideBody seg={slide} compact /></div>
        <div className="narration-script">
          <div className="flex between center wrap gap-8"><h3>Lời giảng</h3><Link className="btn sm ghost" to={editLink}>Sửa lời giảng</Link></div>
          <p>{slide.transcript || 'Slide này chưa có lời giảng.'}</p>
        </div>
        {slide.audio && <div className="mb-16"><p className="small">{slide.audio.stale ? 'Bản thu cần cập nhật' : 'Âm thanh đang dùng'} · {slide.audio.durationSec.toFixed(1)} giây</p><audio controls preload="metadata" onPlay={stop} src={api.slideAudioUrl(lesson.id, slide.id, slide.audio.id)} /></div>}
        {mode === 'browser' ? <div className="stack narration-form">
          <p className="note">Nghe lời giảng bằng giọng của trình duyệt, miễn phí và không cần khóa API. Khi slide chưa có bản thu, học viên cũng có thể nghe bằng nút Phát trong trình phát bài giảng.</p>
          {!speechSupported() ? <p className="note err" role="alert">Trình duyệt này chưa hỗ trợ giọng đọc. Hãy thử Chrome hoặc Edge.</p> : !hasVoice && <p className="note">Chưa tìm thấy giọng tiếng Việt trên thiết bị. Bạn có thể thử nghe; nếu không đọc đúng, hãy cài thêm giọng tiếng Việt hoặc đổi trình duyệt.</p>}
          {speechSupported() && <SpeechVoicePicker speech={speech} disabled={disabled} />}
          <label className="field">Tốc độ đọc {rate.toFixed(2)}×<input type="range" min="0.75" max="1.5" step="0.05" value={rate} disabled={disabled} onChange={(e) => setRate(Number(e.target.value))} /></label>
          <div className="actions">
            <button className="btn primary" disabled={disabled || !speechSupported() || !slide.transcript.trim()} onClick={() => {
              root.current?.querySelectorAll('audio').forEach((audio) => audio.pause());
              speak(slide.transcript, rate);
            }}><Volume2 size={16} />{speaking ? 'Nghe lại từ đầu' : 'Nghe lời giảng'}</button>
            <button className="btn" disabled={!speaking} onClick={stop}><Square size={16} />Dừng đọc</button>
          </div>
          {speaking && <p className="small" role="status">Đang đọc lời giảng…</p>}
          {speechError && <p className="note err" role="alert">{speechError}</p>}
          <p className="small muted">Giọng đọc tùy máy và trình duyệt. Chế độ này phát trực tiếp trên web, không tạo tệp âm thanh để xuất video.</p>
        </div> : <div className="stack narration-form">
          <label className="field">Microphone <select className="select" value={deviceId} disabled={disabled} onChange={(e) => setDeviceId(e.target.value)}><option value="">Micro mặc định</option>{devices.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) => <option value={d.deviceId} key={d.deviceId}>{d.label || `Micro ${i + 1}`}</option>)}</select></label>
          <div className="actions">
            {recording ? <button className="btn danger" onClick={() => { if (mic.current?.state === 'recording') mic.current.stop(); }}>Dừng thu</button> : <button className="btn primary" disabled={disabled} onClick={() => void start()}><Mic size={16} />{candidate ? 'Thu lại' : 'Bắt đầu thu'}</button>}
            <label className={`btn ${disabled ? 'ghost' : ''}`}><Upload size={16} />Tải âm thanh<input type="file" accept="audio/*,.webm,.m4a" aria-label="Tải âm thanh" disabled={disabled} onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) setCandidate({ blob: f, name: f.name }); e.currentTarget.value = ''; }} /></label>
          </div>
          {recording && <div className="flex center wrap gap-12"><span>{seconds} giây</span><meter min="0" max="1" value={level} aria-label="Mức tín hiệu micro" /></div>}
          {candidate && <div><audio key={candidateUrl} controls onPlay={stop} src={candidateUrl} /><div className="actions mt-8"><button className="btn primary" disabled={disabled} onClick={() => void run('Đang lưu bản thu…', async () => {
            await api.uploadSlideAudio(lesson.id, slide.id!, candidate.blob, candidate.name, slide.transcript);
            setCandidate(null); setMessage('Đã lưu bản thu.'); await refresh();
          })}>Sử dụng bản thu</button><button className="btn ghost" onClick={() => setCandidate(null)} disabled={disabled}>Bỏ bản thử</button></div></div>}
        </div>}
        {busy && <p className="note mt-12" role="status">{busy}</p>}
        {message && <p className="note mt-12" role="status">{message}</p>}
        {error && <p className="note err mt-12" role="alert">{error}</p>}
        {slide.audio && !slide.audio.stale && <SlideCaptionsEditor key={slide.audio.id} lessonId={lesson.id} slide={slide} refresh={refresh} />}
        <SlideAvatarEditor key={slide.id} lesson={lesson} slide={slide} refresh={refresh} />
      </Card>
    </div>
  </div>;
}
