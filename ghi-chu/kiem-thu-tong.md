# Ghi chú kiểm thử tổng (kiem-thu-tong)

Kiểm thử hồi quy bản đã gộp 5 nhánh trên một database chung (nhánh nang-cap-v5, f83e655).

## Lỗi đã sửa: đăng lại buổi có sơ đồ kiến thức mới không báo cho học viên
Trước khi sửa: bản live đã chứa `conceptMap` (main.py `snapshot()`), nhưng `diff_live()` của rà soát học liệu chỉ so sánh slide, câu hỏi và tên buổi.
Hậu quả: nếu chỉ đổi sơ đồ rồi đăng lại thì học viên không nhận thông báo nào; nếu đổi cả sơ đồ và slide thì thông báo không nhắc tới sơ đồ.

| File | Dòng | Nhiệm vụ |
|---|---|---|
| server/app/revise.py | 351-355 | `diff_live`: so sánh sơ đồ cũ và mới (bỏ qua `updatedAt`), rồi thêm mục `type="map"` với hành động thêm, sửa hoặc bỏ. |
| server/app/revise.py | 369-370 | `summarize`: thêm vào câu mô tả cụm "cập nhật/thêm/bỏ sơ đồ kiến thức". |
| server/app/revise.py | 382-383 | `after_publish`: nếu chỉ đổi sơ đồ thì link thông báo kèm `tab=so-do`, để mở thẳng tab Sơ đồ kiến thức. |
| web/src/services/api-revise.ts | 38 | Kiểu `LiveChangeItem.type` thêm giá trị `'map'`. |
| web/src/components/LiveUpdates.tsx | 34 | `describe`: hiện "Cập nhật/Thêm/Bỏ sơ đồ kiến thức". |
| web/src/components/LiveUpdates.tsx | 42, 65-67 | Khung cập nhật: mục sơ đồ có nhãn "Sơ đồ"; bấm vào thì đặt `?tab=so-do` để mở tab Sơ đồ kiến thức. |

## Script kiểm thử (không nằm trong repo)
Các script nằm ở /tmp/kiem-thu-tong/. Có 2 script cũ đã sửa vì kiểm tra sai, không phải do lỗi app:
- tn2_api.py: link thông báo thăm dò nay có thêm `?tab=tham-do`, đúng như thiết kế.
- tn2_ui.js: `getByText('Đang mở')` bắt nhầm chữ ẩn "bàn đang mở" của menu mới, nên giới hạn tìm trong `.lesson-tabs`.
