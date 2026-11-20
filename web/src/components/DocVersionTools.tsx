// Phiên bản tài liệu: nhãn "v1 → v2" và nút "Thay bằng bản mới" đặt trong cột thao tác của bảng tài liệu (DocTable `extra`).
// Thay xong thì server tự rà soát học liệu, trang chuyển tới màn "Rà soát học liệu" của khóa.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { reviseApi } from '@/services/api-revise';
import { useApp } from '@/services/store/AppStore';
import type { SourceDocument } from '@/types/domain';

export type VersionMap = Record<string, { version: number; prevName: string }>;

/** Lấy số phiên bản của các tài liệu đã từng được thay (tài liệu chưa thay = v1). */
export function useDocVersions(): [VersionMap, () => void] {
  const [map, setMap] = useState<VersionMap>({});
  const load = useCallback(() => { reviseApi.versions().then(setMap).catch(() => setMap({})); }, []);
  useEffect(load, [load]);
  return [map, load];
}

/** Nhãn phiên bản + nút thay tài liệu cho một dòng của bảng tài liệu. */
export function DocVersionTools({ doc, versions }: { doc: SourceDocument; versions: VersionMap }) {
  const input = useRef<HTMLInputElement>(null);
  const { refresh } = useApp();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const v = versions[doc.id];

  const pick = () => {
    if (!window.confirm(`Thay “${doc.name}” bằng bản mới?\nBản cũ được giữ làm phiên bản v${v?.version ?? 1}. Bạn xác nhận có quyền sử dụng tài liệu mới.`)) return;
    input.current?.click();
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const r = await reviseApi.replace(doc.id, f);
      await refresh();
      nav(`/khoa-hoc/${doc.courseId}/ra-soat?r=${r.revision.id}`);
    } catch (x) { window.alert((x as Error).message); setBusy(false); }
    if (input.current) input.current.value = '';
  };

  return (
    <>
      {v && <span className="badge info rv-ver" title={`Bản trước: ${v.prevName}`}>v{v.version - 1} → v{v.version}</span>}
      <button className="btn sm ghost" onClick={pick} disabled={busy} title="Tải bản mới của tài liệu này, AI rà soát học liệu liên quan">
        <RefreshCw size={14} />{busy ? 'Đang rà soát…' : 'Thay bằng bản mới'}
      </button>
      <input ref={input} type="file" accept=".pdf,.docx,.pptx" hidden onChange={(e) => onFile(e.target.files?.[0])} />
    </>
  );
}
