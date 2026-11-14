# MOOC Trợ lý Giảng viên

Hệ thống giúp giảng viên biến **tài liệu có sẵn** (PDF, Word, slide, giáo trình) thành **buổi học online có hình tượng giảng viên**. Học viên xem như YouTube và **hỏi tại đúng phút đang xem**; **giảng viên thật** (không phải AI) trả lời. Giai đoạn sau, học viên rủ nhau học chung.

Tài liệu này giải thích hướng đi theo **Sơ đồ khối v4** và **Luồng chức năng v4** (thư mục `so-do-v4\`), và nói rõ cái gì đã xây, cái gì chưa.

---

## 1. Thư mục

```
MOOC-Tro-ly-GV\
  README.md      (file này)
  so-do-v4\      Sơ đồ khối v4, luồng chức năng v4 (PDF, PNG, SVG)
  web\           Giao diện: React + TypeScript (Vite)      chạy: web\chay-web.bat
  server\        Backend: Python FastAPI + SQLite          chạy: server\chay-server.bat
    data\        TỰ TẠO khi chạy: mooc.db (database) và uploads\ (tệp tải lên)
```

## 2. Chạy thử (Windows)

Mở 2 cửa sổ CMD:

1. `D:\PROJECT\MOOC-Tro-ly-GV\server\chay-server.bat` (lần đầu tự cài, cần Python 3.10+)
2. `D:\PROJECT\MOOC-Tro-ly-GV\web\chay-web.bat` (lần đầu tự cài, cần Node.js 18+)

Mở http://localhost:5173. Web mở ra **trống**. Bấm "Tạo khóa đầu tiên" để dùng thật, hoặc "Nạp dữ liệu mẫu" để xem thử 3 khóa giả. API tự mô tả tại http://localhost:8000/docs.

---

## 3. Nguyên tắc xuyên suốt (từ sơ đồ v4)

1. **AI chỉ gợi ý và soạn nháp.** Giảng viên duyệt trước khi dùng, ở **hai điểm bắt buộc** (duyệt lần 1 và lần 2). AI không tự xuất bản.
2. **Gắn nhãn "do AI tạo"** trên mọi nội dung và video do AI sinh.
3. **Chỉ dùng giọng và hình ảnh của giảng viên khi có đồng ý.** Không dựng hình người khác.
4. **Câu hỏi của học viên do giảng viên thật trả lời**, bất đồng bộ như email: giảng viên online lúc nào thì trả lời lúc đó. Học viên nhận thông báo.
5. **Mọi nội dung có nguồn.** Mỗi đoạn bài giảng dẫn ngược về trang trong tài liệu gốc; đoạn không có nguồn bị gắn cờ.
6. **Ưu tiên AI open source chạy trên máy riêng.** Nếu dùng dịch vụ ngoài thì phải rõ dữ liệu nào gửi đi và mục đích.
7. **Tập trung giảng viên và học viên**, không có phần kinh doanh.

---

## 4. Hướng đi theo từng khối của sơ đồ v4

Trạng thái: ✅ đã làm (có chạy thử) · 🟡 làm một phần / bản giả · ⬜ chưa làm.

### Phase 1 · Lõi

#### Khối 1. Tiếp nhận tài liệu (ô 4)
Tải tệp (PDF, Word, slide) → lưu tệp gốc kèm ghi nhận quyền sử dụng → trích văn bản và cấu trúc (tiêu đề, mục, bảng; OCR cho bản quét).
- ✅ Tải tệp thật, lưu vào `server\data\uploads`, ghi nhận đã tick quyền sử dụng, xóa tệp.
- ⬜ **Trích văn bản và cấu trúc.** Số trang hiện để 0. Hướng đi: PyMuPDF hoặc pdfplumber (PDF), python-docx (Word), python-pptx (slide), Tesseract hoặc PaddleOCR (bản quét tiếng Việt).
- ⬜ Mã kiểm tra tệp (hash) để biết tệp đã đổi hay chưa.

#### Khối 2. Phân tích nội dung và kết quả học tập (ô 5)
AI rút chủ đề, khái niệm chính (mỗi mục dẫn về đoạn tài liệu gốc) → đề xuất kết quả học tập (chuẩn đầu ra cho từng buổi/tuần) → chia nội dung thành chương trình (thứ tự, độ khó, khối lượng).
- 🟡 Giao diện duyệt kết quả và lộ trình đã có. Điểm gắn AI là `web\src\services\ai` (`DocumentProcessor`), **hiện chạy bản giả**.
- ⬜ Gắn LLM open source thật (hướng: Qwen, Llama hoặc Gemma qua Ollama/vLLM; cần thử chất lượng tiếng Việt).

#### ⛔ Giảng viên duyệt lần 1 (bắt buộc, ô 6)
Xác nhận hoặc sửa kết quả học tập và lộ trình các buổi, ghi lại thay đổi.
- 🟡 Trang "Duyệt lần 1" cho sửa chủ đề, kết quả; bấm "Chấp nhận" chuyển bước được.
- ⬜ **Nhật ký duyệt** (ai sửa gì, khi nào) chưa lưu.

#### Khối 3. Sinh học liệu bám kết quả học tập (ô 7–8)
Kết quả học tập buổi N → bài giảng (kịch bản, slide) → quiz (đáp án + giải thích) → ma trận đối chiếu kết quả – bài – quiz.
- ✅ Trang "Soạn thảo từng buổi": xem và sửa lời giảng theo từng slide, quiz, ma trận đối chiếu, nhãn "do AI tạo", trích dẫn nguồn.
- 🟡 Dữ liệu bài giảng và quiz là mẫu; điểm gắn AI là `LessonGenerator` (bản giả). Sửa nội dung chưa lưu xuống database.

#### Khối 4. Kiểm tra chất lượng khóa (ô 9)
Độ bao phủ kết quả học tập · mức nhận thức của quiz · cân bằng khối lượng các buổi · nội dung không có nguồn bị gắn cờ. **Chỉ là cảnh báo gợi ý**, không tự sửa nội dung và không kết luận chất lượng tuyệt đối.
- 🟡 Trang có đủ 4 loại cảnh báo, bản đồ độ phủ, nhưng **số liệu là mẫu** (`QualityChecker` bản giả). Cần viết logic tính thật từ dữ liệu buổi học và quiz.

#### ⛔ Giảng viên duyệt lần 2 (bắt buộc, ô 10)
Xem cảnh báo, sửa bài giảng và quiz. AI không tự xuất bản.
- ✅ Trang xác nhận từng buổi + cam kết chịu trách nhiệm chuyên môn; chỉ khi tick mới sang thu âm.
- ⬜ Ghi nhật ký duyệt và khóa phiên bản đã duyệt.

#### Khối 5. Thu âm và dựng buổi học online với hình tượng giảng viên (ô 11–13, **mới ở v4**)
Kịch bản đã duyệt → thu âm bài giảng (giọng thật trên web, hoặc giọng AI/TTS open source) → chọn hình tượng (chibi hoặc tái hiện từ ảnh, có đồng ý) → nhép miệng theo giọng (AI open source, khớp gần đúng là đạt) → dựng buổi học (hình tượng + slide, gắn nhãn "do AI tạo"). Giảng viên xem trước, chưa đạt thì sửa rồi tạo lại.
- 🟡 Trang đã có: chọn giọng, nút thu âm (đồng hồ), chọn hình tượng, thanh tiến trình "tạo video", hình chibi minh họa, nhãn "do AI tạo".
- ⬜ **Chưa thu âm thật** (chưa dùng micro trình duyệt), **chưa có TTS**, **chưa có video thật**. Hướng đi:
  - Giọng: Piper, F5-TTS, VieNeu-TTS (cần thử tiếng Việt).
  - Hình tượng nhép miệng: SadTalker, LivePortrait, MuseTalk (cần GPU, thử chất lượng).
  - Việc dựng nặng nên chạy hàng đợi nền (xem mục 7).
- Khả năng tiếng Việt của giọng AI, hình tượng và nhép miệng **chưa được xác nhận**; đây là rủi ro lớn nhất của Phase 1, nên thử sớm.

#### Khối 6. Xuất bản thành chương trình (ô 14–15)
Chương trình/khóa học (danh sách buổi, bài, quiz; mỗi buổi là một clip có ID) · báo cáo bám chuẩn đầu ra kèm cảnh báo chất lượng còn lại · video từng buổi (đưa lên trình phát của web, tải về hoặc nhúng nền tảng MOOC).
- 🟡 Khóa có trạng thái nháp, đang soạn, chờ duyệt, đã xuất bản; mỗi buổi có `clipId`.
- ⬜ Nút "Xuất bản" thật, báo cáo chuẩn đầu ra, kho video và xuất file.

#### Khối 7. Học viên xem và hỏi theo mốc thời gian (ô 16–20, **mới ở v4**)
Trình phát như YouTube (danh sách buổi, tua, tốc độ, phụ đề; trình phát open source) → bấm **"Hỏi tại đây"** (dừng ở phút X của buổi Y, gõ câu hỏi) → lưu câu hỏi gắn mốc (**ID clip + timestamp + câu hỏi + học viên**, hiện chấm trên thanh tua).
- ✅ Trình phát mô phỏng (slide + hình tượng chạy theo đồng hồ) có tua, tốc độ 1×/1,25×/1,5×/2×, phụ đề, danh sách buổi.
- ✅ "Hỏi tại đây" lưu câu hỏi **thật vào database**; chấm trên thanh tua (cam = chờ, xanh = đã trả lời), bấm chấm để tua tới.
- ⬜ Thay vùng mô phỏng bằng video thật (Video.js hoặc Plyr). Logic mốc thời gian giữ nguyên.

#### Khối 8. Vòng phản hồi: giảng viên thật trả lời (ô 21–25, **mới ở v4**)
Hộp câu hỏi của giảng viên (theo buổi + phút, lọc chưa trả lời) → **mở clip tại mốc** (tự tua tới phút X, lùi 15–30 giây để xem ngữ cảnh) → giảng viên trả lời qua chat (open source, bất đồng bộ) → học viên nhận thông báo (web/email; câu trả lời hiện ngay tại mốc clip).
- ✅ Hộp câu hỏi, bộ lọc chưa/đã trả lời, ngữ cảnh slide tại mốc, nút "Mở clip tại mốc (lùi 20 giây)", gửi trả lời, thông báo cho học viên và liên kết về đúng mốc.
- 🟡 Khung chat hiện là ô trả lời đơn giản (một chiều). Chat open source (Rocket.Chat, Matrix) cắm vào qua hàm `replyQuestion()`.
- ⬜ Thông báo qua **email**. "Câu hỏi lặp lại nhiều ở một mốc → gợi ý quay lại sửa bài" (tín hiệu phân tích).

### Phase 2 · Học chung và tính năng xã hội (chưa nằm trong luồng chính)

#### Khối 9. Rủ nhau vào học chung (ô 26–30)
Rủ bạn (link mời hoặc hẹn giờ) → ngồi chung "bàn" ảo (phòng nhỏ vài người, xem cùng clip đồng bộ) → mic và trò chuyện (thoại + chat nhóm, WebRTC) → vừa học vừa đàm đạo (như ngồi bàn online trong game); câu hỏi chung vẫn gửi về giảng viên (khối 8).
- 🟡 Chỉ có **chỗ trống**: mục menu "Học chung (Sắp có)", trang `/hoc-chung` mô tả 5 bước, nút "Rủ bạn học chung" trên trình phát.
- ⬜ Hướng đi: LiveKit hoặc Jitsi (WebRTC open source), đồng bộ phát video qua WebSocket.
- Mở rộng khác (ý tưởng): dịch và lồng tiếng đa ngôn ngữ, phân tích học tập, phân tích nhu cầu chủ đề.

### Cột "Dữ liệu và kiểm soát" của sơ đồ

| Thành phần | Trạng thái |
|---|---|
| Kho tài liệu gốc (tệp + mã kiểm tra + quyền sử dụng) | 🟡 có tệp và quyền; chưa có mã kiểm tra |
| CSDL khóa học (kết quả học tập, buổi, bài, quiz, các phiên bản) | 🟡 có khóa, buổi, bài, quiz; **chưa có phiên bản** |
| Nhật ký duyệt và chỉnh sửa | ⬜ |
| Kho bản ghi và video (giọng thu, hình tượng, video từng buổi, ID clip, phiên bản) | ⬜ |
| **Kho câu hỏi theo mốc** (ID clip, timestamp, câu hỏi, học viên, trạng thái, câu trả lời) | ✅ |
| **Thông báo** (báo giảng viên có câu hỏi mới; báo học viên có câu trả lời) | ✅ trên web; ⬜ email |
| Phòng học chung (Phase 2) | ⬜ |
| AI open source (LLM, TTS, hình tượng, nhép miệng) | 🟡 interface sẵn, bản giả |
| Chat và thoại open source | ⬜ |

---

## 5. Kiến trúc

```
Trình duyệt (web\, React)
      │  /api  (Vite proxy)
      ▼
Backend (server\, FastAPI)  ──►  SQLite (server\data\mooc.db)
      │                      ──►  Tệp tải lên (server\data\uploads\)
      └─ (sau này) dịch vụ AI: LLM, TTS, nhép miệng ... ◄── điểm gắn: web\src\services\ai
```

- **Giao diện** gọi backend qua `web\src\services\api.ts`. Mỗi trang là một bước trong luồng v4 (bảng bên dưới).
- **Điểm gắn AI** là các interface trong `web\src\services\ai\types.ts`: `DocumentProcessor` (ô 5), `LessonGenerator` (ô 7), `QualityChecker` (ô 9), `SpeechSynthesizer` (ô 11), `AvatarVideoRenderer` (ô 12–13). Hiện đều là bản giả (`mock.ts`). Khi có AI thật: viết lớp cài đặt interface (gọi API backend) và đổi một dòng ở `services\ai\index.ts`. Các trang không phải sửa.
- **Đổi sang PostgreSQL** khi đưa lên mạng: đặt biến môi trường `DATABASE_URL`, không sửa code.

### Trang web ↔ ô trong luồng chức năng v4

| Đường dẫn | Trang | Ô |
|---|---|---|
| `/dang-nhap` | Đăng nhập (giảng viên / học viên, tài khoản mẫu) | 1, 16 |
| `/` | Tổng quan giảng dạy, hoặc Khóa học của tôi (học viên) | 2, 17 |
| `/khoa-hoc/moi` | Tạo khóa 9 tuần | 3 |
| `/khoa-hoc/:id/tai-lieu` | Tải tài liệu, xác nhận quyền, nhờ AI xử lý | 4–5 |
| `/khoa-hoc/:id/duyet-1` | Duyệt lần 1 | 6 |
| `/khoa-hoc/:id/soan-thao` | Soạn thảo từng buổi | 7–8 |
| `/khoa-hoc/:id/kiem-tra` | Kiểm tra chất lượng | 9 |
| `/khoa-hoc/:id/duyet-2` | Duyệt lần 2 | 10 |
| `/khoa-hoc/:id/thu-am` | Thu âm, hình tượng, video | 11–13 |
| `/hoc/:khoa/:buoi?t=giây` | Trình phát + "Hỏi tại đây" | 18–20, 25 |
| `/hop-cau-hoi` | Hộp câu hỏi của giảng viên | 21–24 |
| `/hoc-chung` | Học chung (Phase 2, chỗ trống) | 26–30 |

### API chính (backend)

`GET/POST /api/courses` · `PATCH/DELETE /api/courses/{id}` · `POST /api/courses/{id}/documents` (tải tệp) · `DELETE /api/documents/{id}` · `PATCH /api/lessons/{id}` · `GET/POST /api/questions` · `POST /api/questions/{id}/replies` · `GET /api/notifications?role=` · `POST /api/notifications/read` · `POST /api/demo/load` và `/api/demo/clear`.

---

## 6. Lộ trình đề xuất (thứ tự làm tiếp)

Sắp theo **rủi ro cao làm trước, giá trị cho người dùng làm sớm**.

1. **Thử nghiệm AI tiếng Việt (rủi ro lớn nhất).** Trước khi xây thêm, chạy thử riêng lẻ: TTS tiếng Việt (Piper/F5-TTS), nhép miệng (MuseTalk/SadTalker), LLM tóm tắt và sinh quiz tiếng Việt. Quyết định mô hình và cấu hình máy (GPU) dựa trên kết quả.
2. **Trích văn bản và cấu trúc tài liệu** (khối 1) rồi **gắn LLM thật** cho khối 2 và 3 (rút chủ đề, kết quả học tập, bài giảng, quiz, kèm trích dẫn nguồn). Đây là phần lõi "tài liệu thành buổi học".
3. **Lưu và duyệt thật:** lưu chỉnh sửa buổi học xuống database, **nhật ký duyệt**, phiên bản nội dung, logic **kiểm tra chất lượng** tính từ dữ liệu thật (khối 4).
4. **Thu âm trên web + TTS + dựng video** (khối 5) chạy bằng hàng đợi nền, có tiến độ; lưu video vào kho (khối 6).
5. **Video thật trong trình phát** (Video.js/Plyr), giữ nguyên logic "Hỏi tại đây" theo mốc.
6. **Hoàn thiện vòng phản hồi:** email thông báo, chat open source, gợi ý "nhiều người hỏi một mốc thì sửa bài".
7. **Đăng nhập thật và phân quyền** (hiện chỉ có hai tài khoản mẫu, không kiểm tra mật khẩu).
8. **Phase 2:** học chung bằng LiveKit/Jitsi.

## 7. Việc kỹ thuật cần quyết định sau

- **Hàng đợi tác vụ nặng** (trích tài liệu, LLM, dựng video): Celery/RQ hoặc tiến trình nền riêng; cần cho bước 2 và 4.
- **Lưu video:** ổ đĩa cục bộ trước, sau đó MinIO/S3.
- **Máy chạy AI:** cần GPU cho nhép miệng; có thể chạy máy riêng và gọi từ backend.
- **Quyền riêng tư:** nếu dùng dịch vụ AI bên ngoài, ghi rõ dữ liệu gửi đi và mục đích (nguyên tắc 6).

## 8. Giới hạn hiện tại (nói thẳng)

- Đây là **khung có chạy được**, chưa phải sản phẩm: các bước AI là bản giả, nên khóa mới tạo chỉ chạy được đến bước tải tài liệu; các trang sau chỉ có nội dung đầy đủ với dữ liệu mẫu.
- Vòng "học viên hỏi → giảng viên trả lời → học viên nhận thông báo" **chạy thật qua database**.
- Chưa có đăng nhập thật, chưa có email, chưa có nhật ký duyệt và phiên bản.
- Chưa kiểm thử trên nhiều trình duyệt và màn hình nhỏ (mới xem trên máy tính).
