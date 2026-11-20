/**
 * TAB "SƠ ĐỒ KIẾN THỨC" dưới trình phát (tính năng 5).
 * Học viên: sơ đồ của bản đã đăng (server chỉ trả bản này). Giảng viên xem thử: sơ đồ đang soạn.
 */
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { conceptsApi, type ConceptMap } from '@/services/api-concepts';
import { ConceptMapView } from '@/components/concept-map/ConceptMapView';
import type { LessonTabProps } from './index';

export function ConceptTab({ lesson, learner, seek, segs }: LessonTabProps) {
  const [map, setMap] = useState<ConceptMap | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'err'>('loading');
  useEffect(() => {
    let off = false;
    setState('loading');
    conceptsApi.get(lesson.id).then((r) => { if (!off) { setMap(r.map); setState('ok'); } }).catch(() => !off && setState('err'));
    return () => { off = true; };
  }, [lesson.id]);

  if (state === 'loading') return <div className="card-body small muted"><Loader2 size={14} className="spin" /> Đang tải sơ đồ…</div>;
  if (state === 'err') return <div className="card-body muted">Không tải được sơ đồ kiến thức.</div>;
  if (!map || map.nodes.length === 0) return <div className="card-body muted">{learner ? 'Giảng viên chưa đăng sơ đồ kiến thức cho buổi này.' : 'Buổi này chưa có sơ đồ kiến thức. Soạn ở tab “Sơ đồ kiến thức” trong trang Soạn bài.'}</div>;
  // segs: mốc slide đã khớp với bản thu thật (Player truyền xuống); không có thì dùng mốc gốc.
  return (
    <>
      {!learner && <div className="card-body small muted" style={{ paddingBottom: 0 }}>Bạn đang xem sơ đồ đang soạn. Học viên chỉ thấy sơ đồ của bản đã đăng.</div>}
      <ConceptMapView map={map} segments={segs ?? lesson.segments} quiz={lesson.quiz} seek={seek} />
    </>
  );
}
