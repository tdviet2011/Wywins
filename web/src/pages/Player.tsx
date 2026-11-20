/**
 * TRÌNH PHÁT BUỔI HỌC (kiểu YouTube): slide + hình tượng giảng viên chạy theo bản thu, tua, tốc độ, phụ đề.
 * Học viên bấm "Hỏi tại đây" để gửi câu hỏi gắn đúng giây đang xem; ?t=giây trên URL để mở đúng mốc.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Play, Pause, RotateCcw, Captions, MessageCirclePlus, Send, X, Volume2 } from 'lucide-react';
import { PageFrame } from '@/layout/PageFrame';
import { Card, Chibi, Empty } from '@/components/ui';
import { useApp, fmtTime } from '@/services/store/AppStore';
import { api } from '@/services/api';
import { LessonTabs } from '@/components/lesson-tabs';
import type { Course, Lesson } from '@/types/domain';
import { LiveUpdatesPanel, UpdatedTag, useLiveChanges } from '@/components/LiveUpdates'; // thông báo cập nhật học liệu

const SPEEDS = [1, 1.25, 1.5, 2];

/** Trình phát kiểu YouTube: slide + hình tượng chạy theo bản thu của giảng viên (nếu có), có tua, tốc độ, phụ đề, "Hỏi tại đây". */
function PlayerInner({ course, lesson, playable }: { course: Course; lesson: Lesson; playable: Lesson[] }) {
  const [params] = useSearchParams();
  const { user, questions, refresh } = useApp();
  const learner = user?.role === 'hoc-vien';
  const audio = useRef<HTMLAudioElement>(null);
  const segEnd = lesson.segments.at(-1)?.end ?? 60;
  const [audioDur, setAudioDur] = useState(0);
  const duration = audioDur || segEnd;
  // Khi có bản thu, kéo dãn mốc slide cho khớp độ dài thật của bản thu.
  const segs = useMemo(() => { const f = audioDur && segEnd ? audioDur / segEnd : 1; return lesson.segments.map((s) => ({ ...s, start: s.start * f, end: s.end * f })); }, [lesson.segments, audioDur, segEnd]);

  const [t, setT] = useState(() => Math.min(Number(params.get('t') ?? 0), duration));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [subs, setSubs] = useState(true);
  const [asking, setAsking] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const raf = useRef<number>();
  const updates = useLiveChanges(lesson.id); // lần đăng lại gần nhất: slide nào đã sửa

  // Tua tới giây x (giới hạn trong độ dài buổi), đồng bộ cả thẻ audio bản thu.
  const seek = (x: number) => { const v = Math.max(0, Math.min(duration, x)); setT(v); if (audio.current) audio.current.currentTime = v; };
  useEffect(() => { const q = params.get('t'); if (q) seek(Number(q)); }, [params]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (audio.current) audio.current.playbackRate = speed; }, [speed, audioDur]);

  useEffect(() => {
    if (!playing) { audio.current?.pause(); return; }
    audio.current?.play().catch(() => setPlaying(false));
    let last = performance.now();
    const tick = (now: number) => {
      setT((x) => {
        const n = audio.current && lesson.hasAudio ? audio.current.currentTime : x + ((now - last) / 1000) * speed;
        if (n >= duration - 0.05) { setPlaying(false); return duration; }
        return n;
      });
      last = now; raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current!);
  }, [playing, speed, duration, lesson.hasAudio]);

  const seg = segs.find((s) => t >= s.start && t < s.end) ?? segs.at(-1)!;
  const segIdx = segs.indexOf(seg);
  const qs = useMemo(() => questions.filter((q) => q.lessonId === lesson.id).sort((a, b) => a.timestampSec - b.timestampSec), [questions, lesson.id]);
  const mine = (n: string) => !learner || n === user?.name;

  const onBar = (e: React.MouseEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * duration); };
  const openAsk = () => { setPlaying(false); setAsking(Math.floor(t)); setSent(false); setText(''); };
  // Gửi câu hỏi: lưu khóa, buổi, ID clip, mốc thời gian (giây) và nội dung lên server.
  const submit = async () => {
    if (!text.trim() || asking === null) return;
    await api.ask({ courseId: course.id, lessonId: lesson.id, clipId: lesson.clipId ?? '', timestampSec: asking, text: text.trim(), learnerName: user?.name });
    await refresh(); setSent(true);
  };

  return (
    <PageFrame crumbs={learner ? [{ label: 'Khóa học của tôi', to: '/' }, { label: course.title }, { label: `Buổi ${lesson.week}` }] : [{ label: 'Khóa học', to: '/khoa-hoc' }, { label: course.code, to: `/khoa-hoc/${course.id}` }, { label: `Xem thử buổi ${lesson.week}` }]}>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) 320px', alignItems: 'start' }}>
        <div className="stack">
          <div>
            <h1 style={{ fontSize: 22, marginBottom: 12 }}>Buổi {lesson.week}. {lesson.title}</h1>
            <LiveUpdatesPanel lessonId={lesson.id} data={updates} segs={segs} seek={seek} />
            <div className="player">
              <div className="stage">
                <div className="slide">
                  <div className="tag">Slide {segIdx + 1}/{segs.length}<UpdatedTag data={updates} index={segIdx} /></div>
                  <h2>{seg.slideTitle}</h2>
                  <ul>{seg.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
                  {subs && seg.transcript && <div className="caption">{seg.transcript}</div>}
                </div>
                {(lesson.avatarId ?? 'chibi') === 'chibi' && (
                  <div className="presenter"><span className="badge ai ai-label">Do AI tạo</span><Chibi size={140} talking={playing} /></div>
                )}
              </div>
              <div className="controls">
                <button className="ctrl" onClick={() => setPlaying((p) => !p)} title={playing ? 'Tạm dừng' : 'Phát'} aria-label={playing ? 'Tạm dừng' : 'Phát'}>{playing ? <Pause size={15} /> : <Play size={15} style={{ marginLeft: 2 }} />}</button>
                <button className="ctrl" onClick={() => seek(t - 15)} title="Lùi 15 giây" aria-label="Lùi 15 giây"><RotateCcw size={14} /></button>
                <div className="time mono">{fmtTime(t)} / {fmtTime(duration)}</div>
                <div className="timeline" onClick={onBar} role="slider" tabIndex={0} aria-label="Thanh tua" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(t)} aria-valuetext={fmtTime(t)} onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); seek(t + 5); } else if (e.key === 'ArrowLeft') { e.preventDefault(); seek(t - 5); } }}>
                  <div className="track" /><div className="fill" style={{ width: `${(t / duration) * 100}%` }} />
                  {segs.slice(1).map((s) => <div key={s.start} className="chapter" style={{ left: `${(s.start / duration) * 100}%` }} />)}
                  {qs.filter((q) => mine(q.learnerName)).map((q) => <div key={q.id} title={`${fmtTime(q.timestampSec)} · ${q.text}`} className={`mark ${q.status === 'da-tra-loi' ? 'answered' : ''}`} style={{ left: `${(q.timestampSec / duration) * 100}%` }} onClick={(e) => { e.stopPropagation(); seek(q.timestampSec); }} />)}
                  <div className="knob" style={{ left: `${(t / duration) * 100}%` }} />
                </div>
                {lesson.hasAudio && <span title="Có giọng giảng viên"><Volume2 size={16} color="var(--accent-strong)" /></span>}
                <button className="btn sm ghost mono" onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}>{speed}×</button>
                <button className="icon-btn" onClick={() => setSubs((s) => !s)} title="Phụ đề" style={{ opacity: subs ? 1 : .45 }}><Captions size={18} /></button>
                {learner && <button className="btn soft" onClick={openAsk}><MessageCirclePlus size={16} />Hỏi tại đây</button>}
              </div>
              {lesson.hasAudio && <audio ref={audio} src={api.audioUrl(lesson.id)} preload="auto" onLoadedMetadata={(e) => { const d = e.currentTarget.duration; if (isFinite(d)) setAudioDur(d); }} />}
            </div>
            {!lesson.hasAudio && <p className="small muted mt-8">Buổi này chưa có bản thu giọng; slide chạy theo thời lượng ước tính.</p>}
          </div>

          {asking !== null && (
            <Card title={<>Hỏi tại phút <span className="mono">{fmtTime(asking)}</span></>} sub={`Slide “${seg.slideTitle}”`} aside={<button className="icon-btn" onClick={() => setAsking(null)}><X size={16} /></button>}>
              {sent ? <div className="note">Đã gửi cho giảng viên. Bạn sẽ nhận thông báo khi có câu trả lời.</div> : (
                <>
                  <textarea className="textarea" autoFocus placeholder="Gõ câu hỏi về đoạn này…" value={text} onChange={(e) => setText(e.target.value)} />
                  <div className="flex between center mt-12"><span className="small muted">Giảng viên thật trả lời khi online, như email.</span><button className="btn primary" disabled={!text.trim()} onClick={submit}><Send size={15} />Gửi câu hỏi</button></div>
                </>
              )}
            </Card>
          )}

          <LessonTabs course={course} lesson={lesson} user={user} learner={learner} t={t} seek={seek} segs={segs} first={{ id: 'hoi-dap', label: 'Hỏi đáp', render: () => (
          <>
            <div className="card-body small muted">{learner ? 'Câu hỏi của bạn' : 'Câu hỏi trong buổi này'}. Bấm mốc thời gian để tua tới.</div>
            {qs.filter((q) => mine(q.learnerName)).length === 0 && <div className="card-body muted">{learner ? 'Bạn chưa hỏi gì. Bấm “Hỏi tại đây” khi cần.' : 'Chưa có câu hỏi.'}</div>}
            {qs.filter((q) => mine(q.learnerName)).map((q) => (
              <div key={q.id} className="item-row">
                <div className="flex gap-12 center">
                  <button className={`ts ${q.status === 'da-tra-loi' ? 'ok' : ''}`} onClick={() => seek(q.timestampSec)}>{fmtTime(q.timestampSec)}</button>
                  <b style={{ fontSize: 13 }}>{q.learnerName}</b>
                  <span className={`badge ${q.status === 'da-tra-loi' ? 'ok' : 'warn'}`} style={{ marginLeft: 'auto' }}>{q.status === 'da-tra-loi' ? 'Đã trả lời' : 'Chờ giảng viên'}</span>
                </div>
                <p className="mt-8">{q.text}</p>
                {q.replies.map((r, i) => <div key={i} className="reply"><b>{r.author}</b> <span className="small muted">· {r.at}</span><div className="mt-8">{r.text}</div></div>)}
              </div>
            ))}
          </>
          ) }} />
        </div>

        <Card title={course.title} sub={`${playable.length} buổi`} flush>
          <div className="playlist">
            {playable.map((l) => (
              <Link key={l.id} to={`/hoc/${course.id}/${l.id}`} className={l.id === lesson.id ? 'on' : ''}>
                <div className="idx">{l.week}</div>
                <div><div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3 }}>{l.title}</div><div className="small muted mono">{fmtTime(l.durationSec)}{l.hasAudio ? ' · có giọng' : ''}</div></div>
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </PageFrame>
  );
}

export default function Player() {
  const { courseId = '', lessonId = '' } = useParams();
  const { getCourse, loading, user } = useApp();
  const course = getCourse(courseId);
  const learner = user?.role === 'hoc-vien';
  const playable = course?.lessons.filter((l) => l.segments.length > 0 && (!learner || l.state === 'da-dang')) ?? [];
  const lesson = playable.find((l) => l.id === lessonId) ?? playable[0];
  if (course && lesson) return <PlayerInner key={lesson.id} course={course} lesson={lesson} playable={playable} />;
  return (
    <PageFrame crumbs={[{ label: 'Trình phát' }]}>
      <Card><Empty title={loading ? 'Đang tải…' : 'Chưa có buổi học để xem'}>{learner ? 'Khóa này chưa được xuất bản.' : 'Buổi này chưa có bài giảng.'} <Link to="/" style={{ textDecoration: 'underline' }}>Về trang chủ</Link></Empty></Card>
    </PageFrame>
  );
}
