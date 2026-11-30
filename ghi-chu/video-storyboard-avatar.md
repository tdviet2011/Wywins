# Video: bố cục slide, ảnh minh họa, storyboard, AI viết lại, giọng đọc, avatar (2026-11-28)

Nhánh `video-storyboard-avatar`. Làm mục "Video" trong danh sách ĐIỀU CHỈNH (Google Docs AE 2026). Mọi phần đều miễn phí, không cần dịch vụ ngoài.

## Cách dùng
**Giảng viên, trang Soạn bài (tab Bài giảng):**
- **Storyboard**: dải khung slide thu nhỏ ở trên cùng. Kéo thả để đổi thứ tự (trên máy tính; điện thoại dùng nút mũi tên), bấm khung để nhảy tới slide, nút nhân đôi slide, mỗi khung ghi số giây ước tính.
- **AI chia lại slide quá dài**: slide có hơn 4 ý hoặc lời giảng dài hơn 6 câu được chia thành nhiều slide gọn.
- **Bố cục**: Chỉ chữ, Ảnh bên phải, Ảnh bên trái, Ảnh phía trên, Ảnh lớn. Bố cục có ảnh chỉ bật khi slide có ảnh.
- **Ảnh minh họa**: tải ảnh lên (tự thu nhỏ còn tối đa 960px, JPEG, nhúng thẳng vào slide) hoặc dán link https.
- **AI viết lại**: ý trên slide có "AI viết gọn"; lời giảng có "Gọn hơn", "Dễ hiểu hơn", "Chi tiết hơn". Kết quả chỉ vào bản nháp, bấm Lưu mới giữ.

**Học viên và giảng viên, trình phát:**
- **Giọng đọc AI**: buổi chưa có bản thu thì trình duyệt đọc lời giảng từng slide bằng giọng tiếng Việt (Web Speech API, miễn phí). Slide chờ đọc xong mới sang slide sau (tối đa chờ thêm 30 giây). Nút loa để tắt/bật. Buổi đã có bản thu thì vẫn dùng bản thu.
- **Avatar chibi**: nút hình người để ẩn/hiện, nút S/M/L để đổi cỡ. Miệng nhép khi giọng đang đọc (hoặc khi phát bản thu). Lựa chọn lưu trên máy người xem.

## File và nhiệm vụ
| File | Nhiệm vụ |
|---|---|
| web/src/types/domain.ts (Segment) | Thêm `layout?` và `image?` cho mỗi slide, kiểu `SlideLayout` |
| web/src/components/SlideBody.tsx (mới) | Vẽ slide theo bố cục, dùng chung cho trình phát, storyboard, xem trước |
| web/src/lib/speech.ts (mới) | Hook `useSpeech` (đọc tiếng Việt, trạng thái đang nói) và tùy chọn trình phát `loadPrefs/savePrefs` |
| web/src/lib/image.ts (mới) | Thu nhỏ ảnh trên trình duyệt trước khi nhúng |
| web/src/services/ai/types.ts, mock.ts | Giao diện `TextTools` (viết lại ý, viết lại lời giảng, chia slide) và bản thử theo quy tắc |
| web/src/pages/LessonEditor.tsx | Storyboard kéo thả, chọn bố cục, ảnh, các nút AI viết lại, AI chia slide |
| web/src/pages/Player.tsx | Slide theo bố cục, giọng đọc từng slide, giữ slide khi đọc chưa xong, nút avatar bật/tắt/đổi cỡ, nhép miệng theo giọng |
| web/src/styles/slides.css (cuối file) | Giao diện bố cục, storyboard, khung 16:9 cố định |

## Đã kiểm tra
`tsc --noEmit` sạch. Trình duyệt: thêm ảnh, chọn bố cục, AI viết lại, kéo thả đổi thứ tự, lưu, mở trình phát thấy ảnh đúng bố cục; ẩn/hiện và đổi cỡ avatar; điện thoại 390px không tràn ngang (trình soạn và trình phát).

## Chưa làm / lưu ý
- Các nút AI là **bản thử theo quy tắc** (`web/src/services/ai/mock.ts`). Muốn AI thật: viết bản `TextTools` gọi mô hình (ví dụ Gemini/Groq gói miễn phí qua server, khóa đặt trên Render) rồi thay ở `services/ai/index.ts`.
- Giọng đọc phụ thuộc máy người xem: Windows/Android/Chrome thường có giọng tiếng Việt; máy không có thì trình duyệt dùng giọng mặc định. Nâng cấp sau: Piper/VITS tiếng Việt chạy trên server để có tệp âm thanh riêng từng slide.
- Nhép miệng là "gần đúng" (mở/đóng khi đang nói), chưa khớp từng âm.
- Tải PowerPoint chưa đưa ảnh và bố cục vào tệp .pptx.
- Ảnh nhúng làm dữ liệu buổi học nặng hơn (tối đa khoảng 400KB mỗi ảnh).
