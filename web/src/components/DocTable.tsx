import { TableViewport } from '@/components/ui';
// Bảng tài liệu gốc: tên, loại, dung lượng, ngày tải; nút mở xem và xóa.
import { Download, Eye, FileText, FileType2, Presentation, Trash2 } from 'lucide-react';
import type { SourceDocument } from '@/types/domain';
import { api } from '@/services/api';
import { fmtDate } from '@/services/store/AppStore';

const ICON = { pdf: FileText, docx: FileType2, pptx: Presentation } as const;
export const fmtSize = (kb: number) => (kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`);

/** Bảng tài liệu dùng chung ở "Tài liệu" và "Tài liệu gốc" của từng khóa. */
export function DocTable({ docs, showCourse, onDelete, extra }: { docs: SourceDocument[]; showCourse?: boolean; onDelete?: (d: SourceDocument) => void; extra?: (d: SourceDocument) => React.ReactNode }) {
  return (
    <TableViewport><table className="table">
      <thead><tr><th>Tệp</th>{showCourse && <th>Khóa học</th>}<th>Dung lượng</th><th>Ngày tải</th><th>Quyền sử dụng</th><th></th></tr></thead>
      <tbody>
        {docs.map((d) => {
          const I = ICON[d.kind];
          return (
            <tr key={d.id}>
              <td><div className="flex center gap-12"><div className="file-ico"><I size={16} /></div><div style={{ fontWeight: 600, wordBreak: 'break-all' }}>{d.name}</div></div></td>
              {showCourse && <td><div>{d.courseCode}</div><div className="row-sub">{d.courseTitle}</div></td>}
              <td className="mono">{fmtSize(d.sizeKb)}</td>
              <td className="mono">{fmtDate(d.uploadedAt)}</td>
              <td>{d.rightsConfirmed ? <span className="badge ok">Đã xác nhận</span> : <span className="badge warn">Chưa xác nhận</span>}</td>
              <td className="right" style={{ whiteSpace: 'nowrap' }}>
                {extra?.(d)}
                {d.hasFile
                  ? <>
                      <a className="btn sm ghost" href={api.documentUrl(d.id)} target="_blank" rel="noreferrer" title={d.kind === 'pdf' ? 'Mở xem' : 'Tải về'}>{d.kind === 'pdf' ? <Eye size={15} /> : <Download size={15} />}{d.kind === 'pdf' ? 'Xem' : 'Tải về'}</a>
                    </>
                  : <span className="small muted" title="Dữ liệu mẫu không có tệp thật">Không có tệp</span>}
                {onDelete && <button className="btn sm ghost danger" title="Xóa" onClick={() => onDelete(d)}><Trash2 size={15} /></button>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table></TableViewport>
  );
}
