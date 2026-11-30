/**
 * TRÌNH PHÁT BUỔI HỌC (kiểu YouTube): slide + hình tượng giảng viên chạy theo bản thu, tua, tốc độ, phụ đề.
 * Học viên bấm "Hỏi tại đây" để gửi câu hỏi gắn đúng giây đang xem; ?t=giây trên URL để mở đúng mốc.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Play, Pause, RotateCcw, Captions, MessageCirclePlus, Send, X, Volume2, VolumeX, UserRound, UserRoundX, Lock } from 'lucide-react';
import { SlideBody } from '@/components/SlideBody';
import { SpeechVoicePicker } from '@/components/SpeechVoicePicker';
import { useSpeech, speechSupported, speechTextAt, loadPrefs, savePrefs, type AvatarSize } from '@/lib/speech';
import { PageFrame } from '@/layout/PageFrame';
import { Card, Chibi, Empty } from '@/components/ui';
import { useApp, fmtTime } from '@/services/store/AppStore';
import { api } from '@/services/api';
import { LessonTabs } from '@/components/lesson-tabs';
import type { Course, Lesson } from '@/types/domain';
import { LiveUpdatesPanel, UpdatedTag, useLiveChanges } from '@/components/LiveUpdates'; // thông báo cập nhật học liệu

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

/** Trình phát kiểu YouTube: slide + hình tượng chạy theo bản thu của giảng viên (nếu có), có tua, tốc độ, phụ đề, "Hỏi tại đây". */
function PlayerInner({ course, lesson, playable }: { course: Course; lesson: Lesson; playable: Lesson[] }) {
  const [params] = useSearchParams();
  const { user, questions, refresh } = useApp();
  const learner = user?.role === 'hoc-vien';
  const audio = useRef<HTMLAudioElement>(null);
  const [audioError, setAudioError] = useState('');
  const perSlide = lesson.segments.some((s) => s.audio);
  const fullTrack = !perSlide && lesson.hasAudio;
  const segEnd = lesson.segments.at(-1)?.end ?? 60;
  const [audioDur, setAudioDur] = useState(0);
  const duration = Math.max(perSlide ? segEnd : audioDur || segEnd, 0.05);
  // Khi có bản thu, kéo dãn mốc slide cho khớp độ dài thật của bản thu.
  const segs = useMemo(() => {
    if (!fullTrack || !audioDur || !segEnd) return lesson.segments;
    const factor = audioDur / segEnd;
    return lesson.segments.map((s) => ({ ...s, start: s.start * factor, end: s.end * factor }));
  }, [lesson.segments, fullTrack, audioDur, segEnd]);

  const [t, setT] = useState(() => Math.max(0, Math.min(Number(params.get('t')) || 0, duration)));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [seekCount, setSeekCount] = useState(0);
  const [subs, setSubs] = useState(true);
  const [asking, setAsking] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const raf = useRef<number>();
  const [prefs, setPrefs] = useState(loadPrefs); // bật/tắt avatar, cỡ avatar, giọng đọc AI (lưu trên máy người xem)
  const setPref = (p: Partial<typeof prefs>) => setPrefs((x) => { const n = { ...x, ...p }; savePrefs(n); return n; });
  const speech = useSpeech();
  const { speak, stop, speaking, hasVoice, error: speechError } = speech;
  const seg = segs.find((s) => t >= s.start && t < s.end) ?? segs.at(-1)!;
  const segIdx = segs.indexOf(seg);
  const avatarVisible = prefs.avatar && (seg.avatar?.enabled ?? (lesson.avatarId ?? 'chibi') === 'chibi');
  const avatarSize = seg.avatar?.size ?? prefs.size;
  const corner = seg.avatar?.corner ?? 'bottom-right';
  const slideTrack = perSlide && seg.id && seg.audio && !seg.audio.stale ? api.slideAudioUrl(lesson.id, seg.id, seg.audio.id) : '';
  const cues = seg.audio?.cues;
  const source = fullTrack ? api.audioUrl(lesson.id, lesson.revision) : slideTrack;
  const caption = cues?.length ? cues.find((cue) => t >= seg.start + cue.start && t < seg.start + cue.end)?.text : undefined;
  const trackStart = slideTrack ? seg.start : 0;
  const trackEnd = slideTrack ? seg.end : duration;
  const tts = prefs.voice && !source && speechSupported();
  const speakingRef = useRef(false); speakingRef.current = speaking;
  const holdSince = useRef<number | null>(null);
  const updates = useLiveChanges(lesson.id); // lần đăng lại gần nhất: slide nào đã sửa

  // Tua tới giây x (giới hạn trong độ dài buổi), đồng bộ cả thẻ audio bản thu.
  const playhead = useRef(t);
  playhead.current = t;
  const seek = (x: number) => {
    const v = Number.isFinite(x) ? Math.max(0, Math.min(duration, x)) : 0;
    playhead.current = v; setT(v);
    if (!source) setSeekCount((n) => n + 1);
    const player = audio.current;
    if (player && v >= trackStart && (v < trackEnd || fullTrack)) player.currentTime = v - trackStart;
    else if (player) player.pause();
  };
  useEffect(() => { const q = params.get('t'); if (q) seek(Number(q)); }, [params]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setAudioError(''); }, [source]);
  useEffect(() => { if (speechError) setPlaying(false); }, [speechError]);
  useEffect(() => { const player = audio.current; return () => player?.pause(); }, [source]);

  useEffect(() => {
    const player = audio.current;
    if (player) player.playbackRate = speed;
    if (!playing) { player?.pause(); return; }
    let disposed = false;
    if (player?.readyState) void player.play().catch(() => { if (!disposed) setPlaying(false); });
    let last = performance.now();
    const tick = (now: number) => {
      const elapsed = (now - last) / 1000;
      setT((x) => {
        if (player && (audio.current !== player || player.readyState < 2 || player.seeking || player.paused)) return x;
        const n = player ? Math.min(trackEnd - 0.001, trackStart + player.currentTime) : x + elapsed * speed;
        if (tts) { // đang đọc dở slide: giữ ở cuối slide cho tới khi đọc xong rồi mới sang slide sau
          const cur = segs.find((z) => x >= z.start && x < z.end);
          if (cur && n >= cur.end - 0.05 && speakingRef.current) {
            holdSince.current ??= now;
            if (now - holdSince.current < 30000) return Math.max(x, cur.end - 0.06); // tối đa chờ 30 giây, phòng giọng đọc bị treo
          } else holdSince.current = null;
        }
        if (!player && n >= duration) { setPlaying(false); return duration; }
        return n;
      });
      last = now; raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => { disposed = true; cancelAnimationFrame(raf.current!); };
  }, [playing, speed, duration, source, trackStart, trackEnd, tts, segs]);

  // Giọng trình duyệt dùng mốc ước tính. Tua, tiếp tục hoặc đổi tốc độ đều đọc gần vị trí đang xem.
  useEffect(() => {
    holdSince.current = null;
    if (tts && playing && playhead.current < duration) {
      const fraction = (playhead.current - seg.start) / Math.max(0.001, seg.end - seg.start);
      speak(speechTextAt(seg.transcript, fraction), speed);
    } else stop();
  }, [tts, playing, seg, speed, seekCount, duration, speak, stop]);
  useEffect(() => () => stop(), [stop]);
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
      <div className="grid player-layout">
        <div className="stack">
          <div>
            <h1 style={{ fontSize: 22, marginBottom: 12 }}>Buổi {lesson.week}. {lesson.title}</h1>
            <LiveUpdatesPanel lessonId={lesson.id} data={updates} segs={segs} seek={seek} />
            <div className="player">
              <div className={`stage sz-${avatarSize}${avatarVisible ? ` avatar-${corner}` : ' no-avatar'}`}>
                <div className="slide">
                  <div className="tag">Slide {segIdx + 1}/{segs.length}<UpdatedTag data={updates} index={segIdx} /></div>
                  <SlideBody seg={seg} />
                  {subs && caption && <div className="caption">{caption}</div>}
                </div>
                {avatarVisible && (
                  <div className={`presenter sz-${avatarSize}`}><Chibi theme={seg.avatar?.theme} size={avatarSize === 'nho' ? 90 : avatarSize === 'lon' ? 200 : 140} talking={playing && (slideTrack && seg.audio?.levels ? Number(seg.audio.levels[Math.floor((t - seg.start) * 10)] ?? 0) >= 2 : !!source || speaking)} /></div>
                )}
              </div>
              <div className="controls">
                <button className="ctrl" onClick={() => { if (!playing && t >= duration) seek(0); setPlaying(!playing); }} title={playing ? 'Tạm dừng' : 'Phát'} aria-label={playing ? 'Tạm dừng' : 'Phát'}>{playing ? <Pause size={15} /> : <Play size={15} style={{ marginLeft: 2 }} />}</button>
                <button className="ctrl" onClick={() => seek(t - 15)} title="Lùi 15 giây" aria-label="Lùi 15 giây"><RotateCcw size={14} /></button>
                <div className="time mono">{fmtTime(t)} / {fmtTime(duration)}</div>
                <div className="timeline" onClick={onBar} role="slider" tabIndex={0} aria-label="Thanh tua" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(t)} aria-valuetext={fmtTime(t)} onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); seek(t + 5); } else if (e.key === 'ArrowLeft') { e.preventDefault(); seek(t - 5); } }}>
                  <div className="track" /><div className="fill" style={{ width: `${(t / duration) * 100}%` }} />
                  {segs.slice(1).map((s) => <div key={s.start} className="chapter" style={{ left: `${(s.start / duration) * 100}%` }} />)}
                  {qs.filter((q) => mine(q.learnerName)).map((q) => <div key={q.id} title={`${fmtTime(q.timestampSec)} · ${q.text}`} className={`mark ${q.status === 'da-tra-loi' ? 'answered' : ''}`} style={{ left: `${(q.timestampSec / duration) * 100}%` }} onClick={(e) => { e.stopPropagation(); seek(q.timestampSec); }} />)}
                  <div className="knob" style={{ left: `${(t / duration) * 100}%` }} />
                </div>
                {source && <span title={seg.audio?.kind === 'tts' ? 'Âm thanh AI đã lưu' : 'Bản thu giảng viên'}><Volume2 size={16} color="var(--accent-strong)" /></span>}
                <select className="btn sm ghost mono playback-speed" aria-label="Tốc độ phát" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                  {SPEEDS.map((value) => <option key={value} value={value}>{value}×</option>)}
                </select>
                <span className="player-tools">
                  {!source && speechSupported() && <button className="icon-btn" onClick={() => setPref({ voice: !prefs.voice })} title={prefs.voice ? 'Tắt giọng đọc miễn phí' : 'Bật giọng đọc miễn phí'} aria-label="Giọng đọc miễn phí" aria-pressed={prefs.voice} style={{ opacity: prefs.voice ? 1 : .45 }}>{prefs.voice ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>}
                  <button className="icon-btn" onClick={() => setPref({ avatar: !prefs.avatar })} title={prefs.avatar ? 'Ẩn hình tượng giảng viên' : 'Hiện hình tượng giảng viên'} aria-label="Hình tượng giảng viên" style={{ opacity: prefs.avatar ? 1 : .45 }}>{prefs.avatar ? <UserRound size={18} /> : <UserRoundX size={18} />}</button>
                  {avatarVisible && !seg.avatar && <button className="btn sm ghost size" onClick={() => setPref({ size: ({ nho: 'vua', vua: 'lon', lon: 'nho' } as Record<AvatarSize, AvatarSize>)[prefs.size] })} title="Đổi cỡ hình tượng">{prefs.size === 'nho' ? 'S' : prefs.size === 'vua' ? 'M' : 'L'}</button>}
                </span>
                <button className="icon-btn" onClick={() => setSubs((s) => !s)} title="Phụ đề" style={{ opacity: subs ? 1 : .45 }}><Captions size={18} /></button>
                {learner && <button className="btn soft" onClick={openAsk}><MessageCirclePlus size={16} />Hỏi tại đây</button>}
              </div>
              {source && <audio key={source} ref={audio} src={source} preload="auto"
                onLoadedMetadata={(e) => {
                  const player = e.currentTarget;
                  if (fullTrack && Number.isFinite(player.duration)) setAudioDur(player.duration);
                  player.currentTime = Math.max(0, Math.min(playhead.current - trackStart, player.duration || trackEnd - trackStart));
                  player.playbackRate = speed;
                  if (playing) void player.play().catch(() => { if (audio.current === player) setPlaying(false); });
                }}
                onEnded={(e) => {
                  const end = fullTrack && Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : trackEnd;
                  setT(end);
                  if (fullTrack || end >= duration) setPlaying(false);
                }}
                onError={() => { setPlaying(false); setAudioError('Không tải được âm thanh. Hãy thử tải lại buổi học.'); }} />}
            </div>
            {!source && speechSupported() && <details className="speech-settings mt-12"><summary className="btn sm">Đổi giọng đọc</summary><div className="mt-12"><SpeechVoicePicker speech={speech} /></div></details>}
            {audioError && <p className="note err mt-8" role="alert">{audioError}</p>}
            {lesson.publishedVideo && <a className="btn sm mt-12" href={api.publishedVideoUrl(lesson.id, lesson.revision)} target="_blank" rel="noreferrer">Mở bản MP4 đã xuất bản</a>}
            {!source && <p className="small muted mt-8">{tts ? 'Đang bật giọng đọc miễn phí của trình duyệt. Bấm Phát để nghe lời giảng.' : 'Giọng đọc đang tắt.'} Thời lượng và mốc tua của đoạn này được ước tính.</p>}
            {!source && !speechSupported() && <p className="note mt-8">Trình duyệt này chưa hỗ trợ giọng đọc. Hãy thử Chrome hoặc Edge.</p>}
            {tts && !hasVoice && <p className="note mt-8">Chưa tìm thấy giọng tiếng Việt trên thiết bị. Nếu không đọc đúng, hãy cài thêm giọng tiếng Việt hoặc đổi trình duyệt.</p>}
            {tts && speechError && <p className="note err mt-8" role="alert">{speechError}</p>}
            {subs && !cues?.length && <p className="small muted mt-8">Slide này chưa có phụ đề căn thời gian. Xem kịch bản trong tab Phụ đề.</p>}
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
                  <b style={{ fontSize: 16 }}>{q.learnerName}</b>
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
                <div><div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.3 }}>{l.title}</div><div className="small muted mono">{fmtTime(l.durationSec)}{l.hasAudio ? ' · có giọng' : ''}</div></div>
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
  // Khóa không có trong danh sách của học viên: hỏi lại server để biết lý do (chưa xuất bản, hay chưa được cấp quyền xem).
  const [denied, setDenied] = useState('');
  useEffect(() => {
    setDenied('');
    if (!learner || loading || course || !courseId) return;
    api.course(courseId).then(() => setDenied('')).catch((e) => setDenied(e instanceof Error ? e.message : ''));
  }, [learner, loading, course, courseId]);
  const playable = course?.lessons.filter((l) => l.segments.length > 0 && (!learner || l.state === 'da-dang')) ?? [];
  const lesson = playable.find((l) => l.id === lessonId) ?? playable[0];
  if (course && lesson) return <PlayerInner key={`${lesson.id}-${lesson.revision ?? 'draft'}`} course={course} lesson={lesson} playable={playable} />;
  const noAccess = /cấp quyền/.test(denied);
  return (
    <PageFrame crumbs={[{ label: 'Trình phát' }]}>
      <Card><Empty icon={noAccess ? <Lock size={32} strokeWidth={1.3} /> : undefined} title={loading ? 'Đang tải…' : noAccess ? 'Bạn chưa được cấp quyền xem bài giảng này' : 'Chưa có buổi học để xem'}>
        {noAccess ? denied : learner ? 'Khóa này chưa được xuất bản.' : 'Buổi này chưa có bài giảng.'} <Link to="/" style={{ textDecoration: 'underline' }}>Về trang chủ</Link>
      </Empty></Card>
    </PageFrame>
  );
}
