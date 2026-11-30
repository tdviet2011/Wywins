/**
 * Tầng gọi API: mọi yêu cầu từ web tới server FastAPI (/api/...) đi qua file này.
 * Token đăng nhập lưu trong localStorage và gửi kèm header Authorization.
 */
import type { StudyTable } from '@/types/study';
import type { AccessMode, ClassCheck, ClassMember, ClassRow, ClassSummary, Course, CourseAccessInfo, Lesson, Notification, Segment, SlideLayout, SourceDocument, SubtitleCue, TimedQuestion, User } from '@/types/domain';

/** Gọi backend FastAPI (qua proxy /api của Vite). */
const TOKEN_KEY = 'mooc-token';
export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
/** Gắn ?token=... cho các liên kết mở thẳng bằng trình duyệt (thẻ audio, tải tệp) vì chúng không gửi được header. */
export const withToken = (url: string, extra = '') => { const t = getToken(); const q = [t ? `token=${encodeURIComponent(t)}` : '', extra].filter(Boolean).join('&'); return q ? `${url}${url.includes('?') ? '&' : '?'}${q}` : url; };
export const setToken = (t: string | null) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* bỏ qua */ } };

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) { super(message); this.name = 'ApiError'; }
}

// Hàm gọi API chung: gắn token, đổi lỗi của server thành Error có câu tiếng Việt để hiển thị.
export async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const r = await fetch('/api' + path, { ...init, headers });
  // Phiên hết hạn (401): xóa token và đưa về trang đăng nhập.
  if (r.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/register') && !path.startsWith('/auth/google') && token) {
    setToken(null);
    window.location.assign('/dang-nhap');
  }
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new ApiError(typeof e.detail === 'string' ? e.detail : `Lỗi ${r.status}`, r.status);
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
export interface GoogleAuthIn { credential: string; mode: 'login' | 'register'; role?: string; title?: string; gender?: string; className?: string; acceptTerms?: boolean; acceptCopyright?: boolean }
export type ProfilePatch = Partial<Pick<User, 'name' | 'title' | 'birthDate' | 'gender' | 'email' | 'emailNotify' | 'address' | 'unit' | 'school' | 'major' | 'specialty' | 'years' | 'bio'>>;

/** Gợi ý slide từ tài liệu gốc; `source` là vị trí trong tài liệu (ví dụ "giao-trinh.pdf tr.3"). */
export interface SlideSuggestion {
  slides: (Segment & { uncertain?: boolean })[];
  sourceRefs: string[];
  note: string;
}

export interface VideoJob {
  id?: string;
  state: 'idle' | 'queued' | 'running' | 'ready' | 'failed';
  stale?: boolean;
  avatar?: boolean;
  available?: boolean;
  done?: number;
  total?: number;
  error?: string;
  warnings?: { index: number; message: string; optional?: boolean }[];
}

export interface ChatMessage { id: number; userId: string; name: string; title: string; role: string; text: string; at: string; me: boolean; att: { name: string; kind: 'image' | 'video' | 'file'; size: number } | null }
export interface ScheduleFile { id: string; kind: 'truoc' | 'tong-hop'; name: string; size: number; at: string; uploader: string }
/** Một phòng học đã đặt lịch. phase: sắp diễn ra / đang diễn ra / đã kết thúc. */
export interface StudySchedule {
  id: string; title: string; startAt: string; endAt: string; ownerName: string; mine: boolean; invitees: string[]; tableId: string | null;
  participants: { id: string; name: string; username: string }[]; openAll: boolean; secretaryId: string; secretaryName: string; isSecretary: boolean;
  joined: boolean; invited: boolean; phase: 'sap-dien-ra' | 'dang-dien-ra' | 'da-ket-thuc'; canOpen: boolean; openFrom: string; files: ScheduleFile[];
}
/** Một lịch trên trang Lịch của tôi (GET /api/calendar). start/end là giờ UTC. */
export interface CalEvent { id: string; source: 'phong-hoc' | 'lich-gv'; kind: 'phong-hoc' | 'buoi-hoc' | 'han-nop' | 'nhac-hoc'; kindLabel: string; title: string; start: string; end: string; role: string; link: string; people?: number; owner?: string; course?: string; note?: string; pointInTime?: boolean }
/** Nhắn tin trực tiếp (server/app/direct_messages.py) */
export interface DmPerson { id: string; name: string; title: string; role: 'giang-vien' | 'hoc-vien'; username: string; unit: string }
export interface DmMessage { id: number; text: string; at: string; mine: boolean; read: boolean }
export interface DmConversation { person: DmPerson; last: DmMessage; unread: number }
export interface ScheduleNew { title: string; startAt: string; endAt: string; usernames: string[]; openAll: boolean; secretary: string }
export interface StudyInvite { id: string; name: string; locked: boolean; memberCount: number; capacity: number; joined: boolean }
export interface StudySummary { total: number; studentCount?: number; students?: { name: string; table: string; tableId: string; online: boolean }[]; requests?: Record<string, 'cho' | 'duyet' | 'tu-choi'>; myTableId?: string | null }

export const api = {
  dm: {
    search: (q: string) => req<DmPerson[]>(`/dm/users?q=${encodeURIComponent(q)}`),
    unread: () => req<{ count: number }>('/dm/unread'),
    conversations: () => req<DmConversation[]>('/dm/conversations'),
    thread: (uid: string, after = 0) => req<{ person: DmPerson; messages: DmMessage[] }>(`/dm/with/${uid}?after=${after}`),
    send: (uid: string, text: string) => req<DmMessage>(`/dm/with/${uid}`, body('POST', { text })),
  },
  calendar: (start: string, end: string) => req<CalEvent[]>(`/calendar?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`),
  register: (b: { name: string; phone: string; email?: string; username?: string; birthDate: string; password: string; role: string; title?: string; gender?: string; className?: string; acceptTerms: boolean; acceptCopyright: boolean }) => req<Session>('/auth/register', body('POST', b)),
  login: (b: { identifier: string; password: string }) => req<Session>('/auth/login', body('POST', b)),
  authConfig: () => req<{ googleClientId: string | null }>('/auth/config'),
  /** Đăng nhập / đăng ký bằng Google: gửi mã (ID token) Google trả về cho server kiểm tra. */
  google: (b: GoogleAuthIn) => req<Session & { isNew?: boolean }>('/auth/google', body('POST', b)),
  /** Chọn vai trò một lần ngay sau khi tạo tài khoản bằng Google. */
  chooseRole: (b: { role: string; title?: string }) => req<User>('/auth/choose-role', body('POST', b)),
  logout: () => req('/auth/logout', body('POST')),
  me: () => req<User>('/auth/me'),
  updateMe: (b: ProfilePatch) => req<User>('/auth/me', body('PATCH', b)),
  changePassword: (b: { old: string; new: string }) => req('/auth/password', body('POST', b)),

  courses: () => req<Course[]>('/courses'),
  /** Một khóa theo id: học viên không có quyền nhận lỗi 403 kèm lời nhắn (dùng ở trình phát khi mở đường dẫn trực tiếp). */
  course: (id: string) => req<Course>(`/courses/${id}`),
  // Phân quyền xem bài giảng: lớp của giảng viên + quyền từng khóa (server/app/access.py)
  classes: {
    list: () => req<{ classes: ClassSummary[]; members: ClassMember[] }>('/classes'),
    previewFile: (file: File) => req<ClassCheck>('/classes/preview-file', form({ file })),
    preview: (rows: ClassRow[]) => req<ClassCheck>('/classes/preview', body('POST', { rows })),
    add: (rows: ClassRow[]) => req<{ added: number; skipped: number; invalid: number; classes: ClassSummary[] }>('/classes/members', body('POST', { rows })),
    remove: (rows: ClassRow[]) => req<{ removed: number; classes: ClassSummary[] }>('/classes/members/remove', body('POST', { rows })),
    move: (email: string, fromCode: string, toCode: string) => req<{ ok: boolean }>('/classes/members/move', body('POST', { email, fromCode, toCode })),
    removeClass: (code: string) => req<{ removed: number }>(`/classes/${encodeURIComponent(code)}`, { method: 'DELETE' }),
  },
  access: {
    get: (cid: string) => req<CourseAccessInfo>(`/courses/${cid}/access`),
    set: (cid: string, mode: AccessMode, classes: string[]) => req<CourseAccessInfo>(`/courses/${cid}/access`, body('PUT', { mode, classes })),
    person: (cid: string, email: string, kind: 'them' | 'chan') => req<CourseAccessInfo>(`/courses/${cid}/access/people`, body('POST', { email, kind })),
    clear: (cid: string, email: string) => req<CourseAccessInfo>(`/courses/${cid}/access/people?email=${encodeURIComponent(email)}`, { method: 'DELETE' }),
  },
  createCourse: (b: { code: string; title: string; audience: string; weeks: number }) => req<Course>('/courses', body('POST', b)),
  patchCourse: (id: string, b: Partial<Pick<Course, 'code' | 'title' | 'audience' | 'status' | 'step' | 'outcomes'>>) => req<Course>(`/courses/${id}`, body('PATCH', b)),
  deleteCourse: (id: string) => req(`/courses/${id}`, body('DELETE')),
  publish: (id: string, only?: string[], browserFallback = false) => {
    const params = new URLSearchParams();
    if (only?.length) params.set('only', only.join(','));
    if (browserFallback) params.set('browser_fallback', 'true');
    return req<Course>(`/courses/${id}/publish${params.size ? `?${params}` : ''}`, body('POST'));
  },
  unpublish: (id: string) => req<Course>(`/courses/${id}/unpublish`, body('POST')),

  documents: () => req<SourceDocument[]>('/documents'),
  uploadDocument: (cid: string, file: File, rights: boolean) => req<SourceDocument>(`/courses/${cid}/documents`, form({ file, rights: String(rights) })),
  attachDocument: (cid: string, did: string) => req<SourceDocument>(`/courses/${cid}/documents/from/${did}`, body('POST')),
  deleteDocument: (id: string) => req(`/documents/${id}`, body('DELETE')),
  documentUrl: (id: string) => withToken(`/api/documents/${id}/file`),
  suggestSlides: (lessonId: string, docIds: string[] = [], scope = '') => req<SlideSuggestion>(`/lessons/${lessonId}/suggest-slides?${new URLSearchParams({ docs: docIds.join(','), scope })}`, body('POST')),
  slidesPptxUrl: (lessonId: string) => withToken(`/api/lessons/${lessonId}/slides.pptx`),

  patchLesson: (id: string, b: Partial<Pick<Lesson, 'title' | 'state' | 'outcomeIds' | 'sourceRefs' | 'aiGenerated' | 'durationSec' | 'segments' | 'quiz' | 'avatarId'>>) => req<Lesson>(`/lessons/${id}`, body('PATCH', b)),
  uploadAudio: (id: string, blob: Blob) => req<Lesson>(`/lessons/${id}/audio`, form({ file: blob }, 'ban-thu.webm')),
  deleteAudio: (id: string) => req<Lesson>(`/lessons/${id}/audio`, body('DELETE')),
  audioUrl: (id: string, version?: number | string | null) => withToken(`/api/lessons/${id}/audio`, version == null ? '' : `v=${encodeURIComponent(version)}`),
  rewriteSlide: (data: { title: string; bullets: string[]; transcript: string; target: string; requirement: string }) => req<Pick<Segment, 'bullets' | 'transcript'>>('/ai/rewrite-slide', body('POST', data)),
  illustration: (slide: { title: string; bullets: string[]; transcript: string }) => req<{ description: string; labels: string[]; sequence: boolean }>('/ai/illustration', body('POST', slide)),
  layoutSuggestions: (slide: { title: string; bullets: string[]; hasImage: boolean }) => req<{ layouts: SlideLayout[] }>('/ai/layout-suggestions', body('POST', slide)),
  videoJob: (lesson: string, check = false, avatar = false) => req<VideoJob>(`/lessons/${lesson}/video-job?check=${check}&avatar=${avatar}`),
  startVideoJob: (lesson: string, avatar: boolean) => req<VideoJob>(`/lessons/${lesson}/video-job`, body('POST', { avatar })),
  videoJobUrl: (lesson: string, id: string) => withToken(`/api/lessons/${lesson}/video-job/${id}/file`),
  publishedVideoUrl: (lesson: string, revision?: string | null) => withToken(`/api/lessons/${lesson}/published-video`, revision ? `v=${encodeURIComponent(revision)}` : ''),
  slideAudioUrl: (lesson: string, slide: string, asset: string) => withToken(`/api/lessons/${lesson}/slides/${slide}/audio/${asset}`),
  uploadSlideAudio: (lesson: string, slide: string, blob: Blob, name: string, transcript: string) =>
    req<Lesson>(`/lessons/${lesson}/slides/${slide}/audio`, form({ file: blob, expectedTranscript: transcript }, name)),
  saveSlideSubtitles: (lesson: string, slide: string, assetId: string, cues: SubtitleCue[]) =>
    req<Lesson>(`/lessons/${lesson}/slides/${slide}/audio/subtitles`, body('PATCH', { assetId, cues })),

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
    quizSources: (id: string) => req<{ course: { id: string; code: string; title: string } | null; lessons: { id: string; week: number; title: string }[] }>(`/study/tables/${id}/quiz-sources`),
    /** AI gợi ý đề nháp cho bàn: từ khóa học của bàn (cả khóa hoặc một buổi) và/hoặc tệp tải lên (tối đa 10 MB). */
    quizAi: (id: string, o: { count: number; lessonId?: string; useCourse: boolean; file?: File | null }) => {
      const f = new FormData();
      f.append('count', String(o.count)); f.append('lessonId', o.lessonId ?? ''); f.append('useCourse', String(o.useCourse));
      if (o.file) f.append('file', o.file);
      return req<{ questions: { q: string; options: string[]; correct: number }[] }>(`/study/tables/${id}/quiz-ai`, { method: 'POST', body: f });
    },
    fileUrl: (mid: number) => withToken(`/api/study/messages/${mid}/file`),
    sendMessage: (id: string, text: string) => req<{ id: number }>(`/study/tables/${id}/messages`, body('POST', { text })),
    request: (id: string) => req<{ status: string }>(`/study/tables/${id}/request`, body('POST')),
    approve: (rid: number) => req(`/study/requests/${rid}/approve`, body('POST')),
    decline: (rid: number) => req(`/study/requests/${rid}/decline`, body('POST')),
    schedules: () => req<StudySchedule[]>('/study/schedules'),
    createSchedule: (d: ScheduleNew) => req<StudySchedule>('/study/schedules', body('POST', d)),
    joinSchedule: (id: string) => req<StudySchedule>(`/study/schedules/${id}/join`, body('POST')),
    leaveSchedule: (id: string) => req<StudySchedule>(`/study/schedules/${id}/leave`, body('POST')),
    setSecretary: (id: string, userId: string) => req<StudySchedule>(`/study/schedules/${id}/secretary`, body('POST', { userId })),
    uploadScheduleFile: (id: string, kind: 'truoc' | 'tong-hop', file: File) => req<StudySchedule>(`/study/schedules/${id}/files`, form({ kind, file })),
    deleteScheduleFile: (fid: string) => req(`/study/schedule-files/${fid}`, body('DELETE')),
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
