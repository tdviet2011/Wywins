/**
 * Tầng gọi API: mọi yêu cầu từ web tới server FastAPI (/api/...) đi qua file này.
 * Token đăng nhập lưu trong localStorage và gửi kèm header Authorization.
 */
import type { StudyTable } from '@/types/study';
import type { Course, Lesson, Notification, Segment, SourceDocument, TimedQuestion, User } from '@/types/domain';

/** Gọi backend FastAPI (qua proxy /api của Vite). */
const TOKEN_KEY = 'mooc-token';
export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
/** Gắn ?token=... cho các liên kết mở thẳng bằng trình duyệt (thẻ audio, tải tệp) vì chúng không gửi được header. */
export const withToken = (url: string, extra = '') => { const t = getToken(); const q = [t ? `token=${encodeURIComponent(t)}` : '', extra].filter(Boolean).join('&'); return q ? `${url}${url.includes('?') ? '&' : '?'}${q}` : url; };
export const setToken = (t: string | null) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* bỏ qua */ } };

// Hàm gọi API chung: gắn token, đổi lỗi của server thành Error có câu tiếng Việt để hiển thị.
export async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const r = await fetch('/api' + path, { ...init, headers });
  // Phiên hết hạn (401): xóa token và đưa về trang đăng nhập.
  if (r.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/register') && token) {
    setToken(null);
    window.location.assign('/dang-nhap');
  }
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error(typeof e.detail === 'string' ? e.detail : `Lỗi ${r.status}`);
  }
  return r.json();
}
export const body = (method: string, data?: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data) });
export const form = (data: Record<string, string | Blob>, name?: string) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(data)) name && v instanceof Blob ? f.append(k, v, name) : f.append(k, v);
  return { method: 'POST', body: f } as RequestInit;
};

export interface Session { token: string; user: User }
export type ProfilePatch = Partial<Pick<User, 'name' | 'title' | 'birthDate' | 'gender' | 'email' | 'address' | 'unit' | 'school' | 'major' | 'specialty' | 'years' | 'bio'>>;

/** Gợi ý slide từ tài liệu gốc; `source` là vị trí trong tài liệu (ví dụ "giao-trinh.pdf tr.3"). */
export interface SlideSuggestion {
  slides: (Segment & { source?: string })[];
  sourceRefs: string[];
  note: string;
}

export interface ChatMessage { id: number; userId: string; name: string; title: string; role: string; text: string; at: string; me: boolean; att: { name: string; kind: 'image' | 'video' | 'file'; size: number } | null }
export interface StudySchedule { id: string; title: string; startAt: string; ownerName: string; mine: boolean; invitees: string[]; tableId: string | null }
export interface StudyInvite { id: string; name: string; locked: boolean; memberCount: number; capacity: number; joined: boolean }
export interface StudySummary { total: number; studentCount?: number; students?: { name: string; table: string; tableId: string; online: boolean }[]; requests?: Record<string, 'cho' | 'duyet' | 'tu-choi'>; myTableId?: string | null }

export const api = {
  register: (b: { name: string; phone: string; email?: string; username?: string; birthDate: string; password: string; role: string; title?: string; gender?: string; className?: string; acceptTerms: boolean; acceptCopyright: boolean }) => req<Session>('/auth/register', body('POST', b)),
  login: (b: { identifier: string; password: string }) => req<Session>('/auth/login', body('POST', b)),
  logout: () => req('/auth/logout', body('POST')),
  me: () => req<User>('/auth/me'),
  updateMe: (b: ProfilePatch) => req<User>('/auth/me', body('PATCH', b)),
  changePassword: (b: { old: string; new: string }) => req('/auth/password', body('POST', b)),

  courses: () => req<Course[]>('/courses'),
  createCourse: (b: { code: string; title: string; audience: string; weeks: number }) => req<Course>('/courses', body('POST', b)),
  patchCourse: (id: string, b: Partial<Pick<Course, 'code' | 'title' | 'audience' | 'status' | 'step' | 'outcomes'>>) => req<Course>(`/courses/${id}`, body('PATCH', b)),
  deleteCourse: (id: string) => req(`/courses/${id}`, body('DELETE')),
  publish: (id: string, only?: string[]) => req<Course>(`/courses/${id}/publish${only?.length ? `?only=${encodeURIComponent(only.join(','))}` : ''}`, body('POST')),
  unpublish: (id: string) => req<Course>(`/courses/${id}/unpublish`, body('POST')),

  documents: () => req<SourceDocument[]>('/documents'),
  uploadDocument: (cid: string, file: File, rights: boolean) => req<SourceDocument>(`/courses/${cid}/documents`, form({ file, rights: String(rights) })),
  attachDocument: (cid: string, did: string) => req<SourceDocument>(`/courses/${cid}/documents/from/${did}`, body('POST')),
  deleteDocument: (id: string) => req(`/documents/${id}`, body('DELETE')),
  documentUrl: (id: string) => withToken(`/api/documents/${id}/file`),
  suggestSlides: (lessonId: string, docIds: string[] = []) => req<SlideSuggestion>(`/lessons/${lessonId}/suggest-slides${docIds.length ? `?docs=${docIds.join(',')}` : ''}`, body('POST')),
  slidesPptxUrl: (lessonId: string) => withToken(`/api/lessons/${lessonId}/slides.pptx`),

  patchLesson: (id: string, b: Partial<Pick<Lesson, 'title' | 'state' | 'outcomeIds' | 'sourceRefs' | 'aiGenerated' | 'durationSec' | 'segments' | 'quiz' | 'avatarId'>>) => req<Lesson>(`/lessons/${id}`, body('PATCH', b)),
  uploadAudio: (id: string, blob: Blob) => req<Lesson>(`/lessons/${id}/audio`, form({ file: blob }, 'ban-thu.webm')),
  deleteAudio: (id: string) => req<Lesson>(`/lessons/${id}/audio`, body('DELETE')),
  audioUrl: (id: string, version?: number) => withToken(`/api/lessons/${id}/audio`, version === undefined ? '' : `v=${version}`),

  questions: () => req<TimedQuestion[]>('/questions'),
  ask: (b: object) => req('/questions', body('POST', b)),
  reply: (id: string, text: string, author?: string) => req(`/questions/${id}/replies`, body('POST', { text, author })),
  notifications: (role: string) => req<Notification[]>(`/notifications?role=${role}`),
  markRead: (role: string) => req(`/notifications/read?role=${role}`, body('POST')),
  markOneRead: (id: string) => req(`/notifications/${id}/read`, body('POST')), // chỉ đánh dấu một thông báo
  study: {
    summary: () => req<StudySummary>('/study/summary'),
    tables: () => req<StudyTable[]>('/study/tables'),
    create: (name: string, courseId?: string, password?: string) => req<StudyTable>('/study/tables', body('POST', { name, courseId: courseId || null, password: password || null })),
    join: (id: string, password?: string) => req<StudyTable>(`/study/tables/${id}/join`, body('POST', { password: password || null })),
    mine: () => req<StudyTable | null>('/study/mine'),
    ice: () => req<{ iceServers: RTCIceServer[]; custom: boolean }>('/study/ice'),
    messages: (id: string, after = 0) => req<ChatMessage[]>(`/study/tables/${id}/messages?after=${after}`),
    sendFile: (id: string, file: File, text = '') => req<{ id: number }>(`/study/tables/${id}/messages/upload`, form({ file, text })),
    deckFile: (id: string, file: File) => req<{ title: string; slides: { title: string; bullets: string[]; image?: string }[] }>(`/study/tables/${id}/deck-file`, form({ file })),
    fileUrl: (mid: number) => withToken(`/api/study/messages/${mid}/file`),
    sendMessage: (id: string, text: string) => req<{ id: number }>(`/study/tables/${id}/messages`, body('POST', { text })),
    request: (id: string) => req<{ status: string }>(`/study/tables/${id}/request`, body('POST')),
    approve: (rid: number) => req(`/study/requests/${rid}/approve`, body('POST')),
    decline: (rid: number) => req(`/study/requests/${rid}/decline`, body('POST')),
    schedules: () => req<StudySchedule[]>('/study/schedules'),
    createSchedule: (title: string, startAt: string, usernames: string[]) => req<StudySchedule>('/study/schedules', body('POST', { title, startAt, usernames })),
    deleteSchedule: (id: string) => req(`/study/schedules/${id}`, body('DELETE')),
    openSchedule: (id: string) => req(`/study/schedules/${id}/open`, body('POST')),
    inviteUser: (id: string, username: string) => req<{ ok: boolean; already?: boolean; name?: string }>(`/study/tables/${id}/invite-user`, body('POST', { username })),
    invite: (id: string) => req<StudyInvite>(`/study/tables/${id}/invite`),
    setPassword: (id: string, password: string) => req<StudyTable>(`/study/tables/${id}/password`, body('POST', { password })),
    leave: (id: string) => req(`/study/tables/${id}/leave`, body('POST')),
    ping: (id: string) => req(`/study/tables/${id}/ping`, body('POST')),
    remove: (id: string) => req(`/study/tables/${id}`, body('DELETE')),
  },
  loadDemo: () => req('/demo/load', body('POST')),
  clearDemo: () => req('/demo/clear', body('POST')),
};
