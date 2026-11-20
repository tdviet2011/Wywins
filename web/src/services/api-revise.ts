// API của tính năng "Cập nhật giáo trình, rà soát học liệu" và "Thông báo cập nhật học liệu" (server/app/revise.py).
import { body, form, req } from '@/services/api';
import type { SourceDocument } from '@/types/domain';

export type ReviseKind = 'slide' | 'transcript' | 'quiz';

/** Một đề xuất sửa học liệu do "AI" (luật đơn giản) tạo; giảng viên duyệt hoặc bỏ qua. */
export interface ReviseItem {
  id: string;
  lessonId: string;
  week: number;
  lessonTitle: string;
  kind: ReviseKind;
  label: string;        // ví dụ "Slide 03 · ý 2"
  old: string;          // nội dung cũ (đang có trong buổi)
  proposed: string;     // đề xuất mới
  reason: string;       // lý do + trích đoạn nguồn
  source: string;       // tài liệu + trang/mục của bản mới
  cited: boolean;       // buổi có dẫn nguồn tài liệu này
  status: 'cho' | 'duyet' | 'bo-qua';
  final: string | null; // nội dung giảng viên đã duyệt
}

export interface Revision {
  id: string;
  courseId: string;
  docId: string;
  oldName: string;
  newName: string;
  fromVersion: number;
  toVersion: number;
  mode: 'so-sanh' | 'doi-chieu';
  changed: number;
  createdAt: string;
  items: ReviseItem[];
}

export interface LiveChangeItem { type: 'slide' | 'quiz' | 'title' | 'map'; action: 'sua' | 'them' | 'bot'; index: number; title: string; start?: number | null; fields?: string[] }
export interface LiveChange { id: number; lessonId: string; at: string; summary: string; changes: LiveChangeItem[] }

export const reviseApi = {
  /** Thay tài liệu bằng bản mới: trả về số phiên bản mới và lần rà soát vừa tạo. */
  replace: (did: string, file: File) => req<{ document: SourceDocument; version: number; revision: Revision }>(`/documents/${did}/replace`, form({ file, rights: 'true' })),
  versions: () => req<Record<string, { version: number; prevName: string }>>('/doc-versions'),
  revisions: (cid: string) => req<Revision[]>(`/courses/${cid}/revisions`),
  apply: (rid: string, iid: string, text: string) => req<Revision>(`/revisions/${rid}/items/${iid}/apply`, body('POST', { text })),
  applyMany: (rid: string, items: { id: string; text: string }[]) => req<{ revision: Revision; errors: string[] }>(`/revisions/${rid}/apply-many`, body('POST', { items })),
  skip: (rid: string, iid: string) => req<Revision>(`/revisions/${rid}/items/${iid}/skip`, body('POST')),
  liveChanges: (lid: string) => req<LiveChange[]>(`/lessons/${lid}/live-changes`),
};
