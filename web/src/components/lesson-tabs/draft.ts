/**
 * NHÁP CHUYỂN GIỮA CÁC TAB: bấm "Ghi chú" hoặc "Flashcard" ở một dòng phụ đề thì chuyển sang tab tương ứng
 * kèm nội dung điền sẵn. Tab nhận nháp khi mở ra (takeDraft) rồi xóa đi.
 */
export interface LessonDraft { kind: 'note' | 'card'; atSec: number; text: string; back?: string; slideId?: string; offset?: number; cueIndex?: number; noteId?: string }
let pending: LessonDraft | null = null;
export const TAB_EVENT = 'lesson-tab';
/** Gửi nháp và yêu cầu LessonTabs mở tab `tab`. */
export function sendDraft(tab: 'ghi-chu' | 'flashcards', d: LessonDraft) { pending = d; window.dispatchEvent(new CustomEvent(TAB_EVENT, { detail: tab })); }
export function takeDraft(kind: 'note' | 'card'): LessonDraft | null { if (pending?.kind !== kind) return null; const d = pending; pending = null; return d; }
