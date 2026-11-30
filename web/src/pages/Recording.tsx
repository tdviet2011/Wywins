// BƯỚC 6 - Thu âm: giảng viên đọc lời giảng, ghi âm bằng mic của trình duyệt (MediaRecorder) và tải bản thu lên server.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Mic, Square, Trash2, Upload, Save } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { PageHead, Card, Chibi, LessonBadge } from '@/components/ui';
import { CourseStepper } from '@/components/CourseStepper';
import { withCourse } from '@/lib/withCourse';
import { fmtTime, useApp } from '@/services/store/AppStore';
import { api } from '@/services/api';
import type { Course } from '@/types/domain';
import { SlideNarration } from '@/components/SlideNarration';
import '@/styles/narration.css';

const AVATARS = [
  { id: 'chibi', label: 'Chibi', note: 'Nhân vật hoạt hình đơn giản' },
  { id: 'khong', label: 'Chỉ giọng và slide', note: 'Không hiện hình tượng' },
];

function Inner({ course }: { course: Course }) {
  const { refresh } = useApp();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  // Chỉ buổi đã soạn VÀ đã duyệt mới thu âm (đúng như lời dặn ở bước Duyệt; server cũng kiểm tra)
  const approved = course.lessons.filter((l) => l.segments.length > 0 && ['da-duyet', 'co-video', 'da-dang'].includes(l.state));
  const lesson = approved.find((l) => l.id === params.get('b')) ?? approved[0];
  const [rec, setRec] = useState(false);
  const [sec, setSec] = useState(0);
  const [clip, setClip] = useState<Blob | null>(null);
  const [clipUrl, setClipUrl] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [narrationBusy, setNarrationBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const mr = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number>();
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => () => { window.clearInterval(timer.current); mr.current?.stream.getTracks().forEach((t) => t.stop()); }, []);
  useEffect(() => { setClip(null); setClipUrl(''); setSec(0); setErr(''); }, [lesson?.id]);
  useEffect(() => { if (!clip) return; const u = URL.createObjectURL(clip); setClipUrl(u); return () => URL.revokeObjectURL(u); }, [clip]);

  if (!lesson) return (
    <PageFrame crumbs={[{ label: 'Khóa học', to: '/khoa-hoc' }, { label: course.code, to: `/khoa-hoc/${course.id}` }, { label: 'Thu âm' }]}>
      <PageHead title="Thu âm" /><CourseStepper course={course} active="thu-am" />
      <Card><div className="empty"><h2>Chưa có buổi nào để thu âm</h2><p>Soạn bài giảng và duyệt ít nhất một buổi trước.</p><div className="actions"><Link to={`/khoa-hoc/${course.id}/duyet-2`} className="btn primary">Sang bước Duyệt</Link></div></div></Card>
    </PageFrame>
  );

  const start = async () => {
    setErr('');
    window.speechSynthesis?.cancel();
    document.querySelectorAll('audio').forEach((audio) => audio.pause());
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream); chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); setClip(new Blob(chunks.current, { type: r.mimeType || 'audio/webm' })); };
      r.start(); mr.current = r; setSec(0); setClip(null); setRec(true);
      timer.current = window.setInterval(() => setSec((s) => s + 1), 1000);
    } catch { setErr('Không mở được micro. Hãy cho phép trình duyệt dùng micro, hoặc tải một tệp âm thanh có sẵn.'); }
  };
  const stop = () => { window.clearInterval(timer.current); mr.current?.stop(); setRec(false); };
  const upload = async (b: Blob) => { setBusy(true); setErr(''); try { await api.uploadAudio(lesson.id, b); setClip(null); setTick((x) => x + 1); await refresh(); } catch (x) { setErr((x as Error).message); } setBusy(false); };

  return (
    <PageFrame crumbs={[{ label: 'Khóa học', to: '/khoa-hoc' }, { label: course.code, to: `/khoa-hoc/${course.id}` }, { label: 'Thu âm' }]}>
      <PageHead title="Giọng đọc bài giảng" lead="Nghe miễn phí trên web bằng giọng trình duyệt, hoặc lưu bản thu cho buổi học."
        actions={<button className="btn primary" disabled={narrationBusy || rec || busy} onClick={async () => { await api.patchCourse(course.id, { step: 'xuat-ban' }); await refresh(); nav(`/khoa-hoc/${course.id}/xuat-ban`); }}>Sang xuất bản</button>} />
      <CourseStepper course={course} active="thu-am" />
      <div className="grid editor-layout">
        <Card title="Các buổi" flush>
          {approved.map((l) => (
            <button key={l.id} className={`inbox-item ${l.id === lesson.id ? 'on' : ''}`} disabled={narrationBusy || rec || busy} onClick={() => setParams({ b: l.id })}>
              <div className="flex between center"><span className="small muted">Buổi {l.week}</span>{l.hasAudio ? <span className="badge ok">Đã thu</span> : <LessonBadge s={l.state} />}</div>
              <div style={{ fontWeight: 600, marginTop: 4, fontSize: 16 }}>{l.title}</div>
            </button>
          ))}
        </Card>
        <div className="stack">
          <SlideNarration key={`${lesson.id}-${params.get('slide') ?? ''}`} lesson={lesson} refresh={refresh} initialSlide={(Number(params.get('slide')) || 1) - 1} editLink={`/khoa-hoc/${course.id}/soan-thao?b=${lesson.id}`} onBusyChange={setNarrationBusy} disabled={rec || busy} />
          {lesson.hasAudio && <Card title="Bản thu toàn buổi" sub="Bản thu dùng cho bài giảng đã có trước khi thu âm theo từng slide.">
            {lesson.hasAudio && !clip && (
              <div className="mb-16"><div className="small muted" style={{ marginBottom: 6 }}>Bản thu hiện có</div>
                <div className="flex gap-12 center"><audio controls src={api.audioUrl(lesson.id, tick)} style={{ flex: 1 }} /><button className="btn sm danger" onClick={async () => { await api.deleteAudio(lesson.id); await refresh(); }}><Trash2 size={14} />Xóa bản thu</button></div></div>
            )}
            <div className="flex gap-12 center wrap">
              {!rec ? <button className="btn primary" disabled={narrationBusy || busy} onClick={start}><Mic size={16} />{lesson.hasAudio ? 'Thu lại' : 'Bắt đầu thu'}</button> : <button className="btn danger" style={{ borderColor: 'var(--danger)' }} onClick={stop}><Square size={14} />Dừng thu</button>}
              <span className="mono" style={{ fontFamily: 'var(--font-serif)', fontSize: 22, color: rec ? 'var(--danger)' : undefined }}>{fmtTime(sec)}</span>
              <span className="muted small">hoặc</span>
              <button className="btn" disabled={busy || narrationBusy || rec} onClick={() => file.current?.click()}><Upload size={15} />Tải tệp âm thanh</button>
              <input ref={file} type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }} />
            </div>
            {clip && !rec && (
              <div className="mt-16"><div className="small muted" style={{ marginBottom: 6 }}>Nghe lại bản vừa thu</div>
                <div className="flex gap-12 center"><audio controls src={clipUrl} style={{ flex: 1 }} /><button className="btn primary" disabled={busy} onClick={() => upload(clip)}><Save size={15} />{busy ? 'Đang lưu…' : 'Lưu bản thu'}</button><button className="btn ghost" onClick={() => setClip(null)}>Bỏ</button></div></div>
            )}
            {err && <div className="note err mt-16">{err}</div>}
          </Card>}
          <div className="grid half">
            <Card title="Lời giảng để đọc" flush>
              <div style={{ maxHeight: 360, overflow: 'auto' }}>
                {lesson.segments.map((s, i) => (<div key={i} className="item-row"><div className="small muted">Slide {i + 1} · {s.slideTitle}</div><p className="mt-8">{s.transcript}</p></div>))}
              </div>
            </Card>
            <Card title="Hình tượng giảng viên">
              <div className="stack" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {AVATARS.map((a) => (
                  <button key={a.id} className={`option ${(lesson.avatarId ?? 'chibi') === a.id ? 'on' : ''}`} onClick={async () => { await api.patchLesson(lesson.id, { avatarId: a.id }); await refresh(); }}>
                    <div style={{ width: 54, display: 'grid', placeItems: 'center' }}>{a.id === 'chibi' ? <Chibi size={46} /> : <Mic size={22} color="var(--text-3)" />}</div>
                    <div><b>{a.label}</b><p>{a.note}</p></div>
                  </button>
                ))}
              </div>
              <p className="small muted mt-12">Video nhép miệng tự động chưa gắn. Học viên xem slide cùng hình tượng và nghe bản thu của bạn.</p>
            </Card>
          </div>
        </div>
      </div>
    </PageFrame>
  );
}
export default withCourse(Inner);
