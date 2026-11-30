import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Film, PlayCircle } from 'lucide-react';
import { Card } from '@/components/ui';
import { api, type VideoJob } from '@/services/api';
import type { Lesson } from '@/types/domain';

function ExportLesson({ lesson, courseId, onReady }: { lesson: Lesson; courseId: string; onReady: () => void }) {
  const [job, setJob] = useState<VideoJob>();
  const [avatar, setAvatar] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = job?.state === 'queued' || job?.state === 'running';
  const load = useCallback(async (check = false) => {
    try { setJob(await api.videoJob(lesson.id, check, avatar)); setError(''); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không kiểm tra được video'); }
  }, [lesson.id, avatar]);
  useEffect(() => { void load(true); }, [load]);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => void load(), 1800);
    return () => window.clearInterval(id);
  }, [load, running]);
  useEffect(() => { if (job?.state === 'ready' && !job.stale) onReady(); }, [job?.state, job?.stale, job?.id, onReady]);
  const start = async () => {
    setBusy(true); setError('');
    try { await api.startVideoJob(lesson.id, avatar); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không tạo được video'); }
    finally { setBusy(false); }
  };
  return <div className="stack mt-16">
    <div className="actions"><Link className="btn" to={`/hoc/${courseId}/${lesson.id}`}><PlayCircle size={16} />Xem trước toàn buổi</Link></div>
    {job?.warnings?.length ? <ul className="video-warnings">{job.warnings.map((issue, i) => <li key={i}>
      <Link to={`/khoa-hoc/${courseId}/${/ảnh|chữ tràn/i.test(issue.message) ? 'soan-thao' : 'thu-am'}?b=${lesson.id}&slide=${issue.index + 1}`}>Slide {issue.index + 1} · {issue.message}</Link>
    </li>)}</ul> : null}
    {job?.available === false && <p className="note">Cần FFmpeg trên máy chủ để dựng MP4.</p>}
    {job?.stale && <p className="note warn">Bài giảng đã đổi sau khi yêu cầu dựng. Tạo lại video để dùng bản mới.</p>}
    <label className="check"><input type="checkbox" checked={avatar} disabled={busy || running} onChange={(e) => setAvatar(e.target.checked)} />Thêm hình tượng giảng viên vào file MP4</label>
    {running && <div role="status"><p>{job.state === 'queued' ? 'Đang chờ dựng' : 'Đang dựng video'} · {job.done ?? 0}/{job.total ?? 0} đoạn</p><progress value={job.done ?? 0} max={job.total || 1} aria-label="Số đoạn đã dựng" /></div>}
    {job?.state === 'failed' && <p className="note err" role="alert">{job.error}</p>}
    {error && <p className="note err" role="alert">{error}</p>}
    {job?.state === 'ready' && !job.stale && job.id && <div><p className="small mb-16">Đã dựng xong. Xem lại MP4 trước khi bấm xuất bản.</p><video className="lesson-video-preview" controls preload="metadata" src={api.videoJobUrl(lesson.id, job.id)} /></div>}
    {!(job?.state === 'ready' && !job.stale && job.avatar === avatar) && <div><button className="btn primary" disabled={!job?.available || busy || running || !!job?.warnings?.some((issue) => !issue.optional)} onClick={() => void start()}><Film size={16} />{job?.state === 'failed' && !job.stale ? 'Thử dựng lại' : 'Xác nhận tạo video'}</button></div>}
  </div>;
}

export function VideoExportPanel({ lessons, courseId, onReady }: { lessons: Lesson[]; courseId: string; onReady: () => void }) {
  const [selected, setSelected] = useState('');
  const lesson = lessons.find((item) => item.id === selected) ?? lessons[0];
  if (!lesson) return null;
  return <div className="mt-16"><Card title="Xem trước và dựng video" sub="Xem bài giảng trên web và tạo thêm bản MP4 khi cần.">
    <label className="field">Buổi học<select className="select" value={lesson.id} onChange={(e) => setSelected(e.target.value)}>{lessons.map((item) => <option key={item.id} value={item.id}>Buổi {item.week}. {item.title}</option>)}</select></label>
    <ExportLesson key={lesson.id} lesson={lesson} courseId={courseId} onReady={onReady} />
  </Card></div>;
}
