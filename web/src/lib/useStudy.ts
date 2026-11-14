// Hook cho bàn học nhóm: tải danh sách bàn, bàn của tôi, và các thao tác mở / vào / rời bàn.
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/services/api';
import type { StudyTable } from '@/types/study';

/** Danh sách bàn học nhóm: tự làm mới 20 giây/lần, và ping 30 giây/lần khi đang ngồi bàn. */
export function useStudy() {
  const [tables, setTables] = useState<StudyTable[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const mine = tables.find((t) => t.joined) ?? null;

  const refresh = useCallback(async () => {
    try { setTables(await api.study.tables()); setError(null); } catch (e) { setError(e instanceof Error ? e.message : 'Không tải được danh sách bàn'); } finally { setLoaded(true); }
  }, []);
  useEffect(() => {
    void refresh(); const t = setInterval(refresh, 20000);
    const on = () => void refresh(); window.addEventListener('study-refresh', on); // các khung khác (thanh bên, trang Học chung) làm mới cùng lúc
    return () => { clearInterval(t); window.removeEventListener('study-refresh', on); };
  }, [refresh]);

  const mineId = mine?.id;
  useEffect(() => {
    if (!mineId) return;
    const t = setInterval(() => { api.study.ping(mineId).catch(() => undefined); }, 30000);
    return () => clearInterval(t);
  }, [mineId]);

  const act = useCallback(async (fn: () => Promise<unknown>) => {
    try { await fn(); setError(null); } catch (e) { setError(e instanceof Error ? e.message : 'Có lỗi xảy ra'); }
    await refresh();
    window.dispatchEvent(new Event('study-refresh'));
  }, [refresh]);

  return {
    tables, mine, error, loaded, refresh,
    create: (name: string, courseId?: string, password?: string) => act(() => api.study.create(name, courseId, password)),
    join: (id: string, password?: string) => act(() => api.study.join(id, password)),
    setPassword: (id: string, password: string) => act(() => api.study.setPassword(id, password)),
    approve: (rid: number) => act(() => api.study.approve(rid)),
    decline: (rid: number) => act(() => api.study.decline(rid)),
    leave: (id: string) => act(() => api.study.leave(id)),
    remove: (id: string) => act(() => api.study.remove(id)),
  };
}
