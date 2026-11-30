/**
 * Kho dữ liệu dùng chung (React Context): người đăng nhập, khóa học, tài liệu, câu hỏi, thông báo.
 * Trang nào cũng lấy dữ liệu bằng useApp(). Sau mỗi thay đổi qua api, gọi refresh() để tải lại.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, getToken, setToken, type GoogleAuthIn, type ProfilePatch, type Session } from '@/services/api';
import type { Course, Notification, Role, SourceDocument, TimedQuestion, User } from '@/types/domain';

/** Bản sao dữ liệu từ backend để hiển thị. Thay đổi đi qua `api`, rồi gọi refresh(). */
interface AppState {
  user: User | null;
  courses: Course[];
  documents: SourceDocument[];
  questions: TimedQuestion[];
  notifications: Notification[];
  loading: boolean;
  error: string | null;
  /** true khi đang kiểm tra phiên đăng nhập đã lưu */
  authLoading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  loginGoogle: (b: GoogleAuthIn) => Promise<User>;
  chooseRole: (role: Role, title?: string) => Promise<void>;
  register: (b: { name: string; phone: string; email?: string; username?: string; birthDate: string; password: string; role: Role; title?: string; gender?: string; className?: string; acceptTerms: boolean; acceptCopyright: boolean }) => Promise<User>;
  logout: () => Promise<void>;
  updateProfile: (b: ProfilePatch) => Promise<void>;
  changePassword: (oldPw: string, newPw: string) => Promise<void>;
  getCourse: (id: string) => Course | undefined;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AppState | null>(null);

export const fmtTime = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const fmtDate = (s: string) => s.slice(0, 10).split('-').reverse().join('/');

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(() => !!getToken());
  const role: Role | null = user?.role ?? null;
  const [courses, setCourses] = useState<Course[]>([]);
  const [documents, setDocuments] = useState<SourceDocument[]>([]);
  const [questions, setQuestions] = useState<TimedQuestion[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Khôi phục phiên đăng nhập đã lưu
  useEffect(() => {
    if (!getToken()) { setAuthLoading(false); return; }
    api.me().then(setUser).catch(() => setToken(null)).finally(() => setAuthLoading(false));
  }, []);
  const start = useCallback((s: Session) => { setToken(s.token); setUser(s.user); return s.user; }, []);

  // Tải lại toàn bộ dữ liệu của người đang đăng nhập từ server (gọi song song 4 API).
  const refresh = useCallback(async () => {
    if (!role) { setLoading(false); return; }  // chưa đăng nhập thì chưa tải gì (máy chủ yêu cầu đăng nhập)
    try {
      // kho tài liệu chỉ dành cho giảng viên
      const [c, d, q, n] = await Promise.all([api.courses(), role === 'giang-vien' ? api.documents() : Promise.resolve<SourceDocument[]>([]), api.questions(), api.notifications(role)]);
      setCourses(c); setDocuments(d); setQuestions(q); setNotifications(n); setError(null);
    } catch {
      setError('Không kết nối được máy chủ. Hãy chạy server (server\\chay-server.bat) rồi tải lại trang.');
    } finally { setLoading(false); }
  }, [role]);
  // Vừa đăng nhập hoặc tải lại trang: báo "đang tải" cho tới khi có dữ liệu, tránh hiện nhầm "Không tìm thấy khóa học" trong chớp mắt
  useEffect(() => { if (role) setLoading(true); void refresh(); }, [refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  const getCourse = useCallback((id: string) => courses.find((c) => c.id === id), [courses]);

  const value = useMemo<AppState>(() => ({
    user, courses, documents, questions, notifications, loading, error, getCourse, refresh, authLoading,
    login: async (identifier, password) => { start(await api.login({ identifier, password })); },
    register: async (b) => start(await api.register(b)),
    loginGoogle: async (b) => { const s = await api.google(b); if (s.isNew) { try { sessionStorage.setItem('chon-vai-tro', '1'); } catch { /* bỏ qua */ } } return start(s); },
    chooseRole: async (role, title) => { setUser(await api.chooseRole({ role, title })); },
    logout: async () => { try { await api.logout(); } catch { /* bỏ qua */ } setToken(null); setUser(null); setCourses([]); setDocuments([]); setQuestions([]); setNotifications([]); },
    updateProfile: async (b) => { setUser(await api.updateMe(b)); },
    changePassword: async (oldPw, newPw) => { await api.changePassword({ old: oldPw, new: newPw }); },
  }), [user, authLoading, start, courses, documents, questions, notifications, loading, error, getCourse, refresh]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp phải nằm trong AppStoreProvider');
  return v;
}
