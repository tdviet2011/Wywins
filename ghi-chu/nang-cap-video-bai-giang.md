# Nâng cấp video bài giảng MOOCraft AI

Nhánh `codex/lesson-media` bắt đầu từ `ec86d39`, sau khi PR #20 về lịch đã vào `main`. Giao diện dùng màu navy, cyan và font Be Vietnam Pro của ứng dụng.

## Luồng giảng viên

1. **Soạn bài.** Chọn tài liệu và phạm vi trang hoặc phần. Bản đề xuất giữ nguồn theo slide và đánh dấu phần cần kiểm tra. Storyboard hỗ trợ sắp xếp, tách, gộp, chỉnh nội dung và xem trước đề xuất viết lại.
2. **Duyệt.** Mở bộ chọn bố cục để thử mẫu trên chính nội dung slide. Có gợi ý theo nội dung tại chỗ và tùy chọn hỏi Gemini.
3. **Giọng đọc.** Mặc định nghe miễn phí trên web bằng giọng trình duyệt, không cần khóa Gemini. Có thể thu bằng micro hoặc tải file cho từng slide. Đã gỡ chức năng tạo giọng Gemini và đề xuất phụ đề qua Gemini khỏi bước này. Kiểm tra âm thanh và chỉnh các đoạn phụ đề trước khi lưu. Tùy chỉnh avatar theo slide hoặc cả buổi.
4. **Xuất bản.** Xem trước trên web. Khi cần file, xác nhận dựng MP4 rồi xem lại kết quả. Bản nháp dùng mã slide ổn định. Chỉnh lời giảng làm bản thu và phụ đề cũ cần cập nhật, còn đổi mẫu bố cục giữ bản thu. Bản đăng cũ tiếp tục phục vụ học viên cho đến khi giảng viên đăng lại.

## Luồng học viên

- Phát lời giảng bằng âm thanh đã lưu từng slide; slide chưa có bản thu phù hợp dùng giọng trình duyệt khi người xem bật loa. Giọng tiếng Việt phụ thuộc thiết bị và trình duyệt, giao diện báo khi thiếu giọng hoặc không phát được. Lời giảng dài được chia thành các đoạn đọc nối tiếp. Tìm trong phụ đề và bấm mốc để tua. Sơ đồ kiến thức có thu phóng, cuộn và liên kết về slide.
- Tốc độ phát 0,75×–2× dùng chung cho cả buổi. Phụ đề trên khung phát lấy mốc đã lưu theo bản thu, còn lời giảng chưa căn mốc nằm trong tab Phụ đề. Giọng trình duyệt tiếp tục từ câu gần mốc đang xem.
- Ghi chú và flashcards đã lưu thuộc tài khoản học viên. Nháp ghi chú được giữ trong tab trình duyệt khi tải lại. Có thể tạo thẻ từ phụ đề hoặc ghi chú, ôn theo buổi hay cả khóa học. Mốc mới dùng mã slide cộng với thời gian từ đầu slide để theo đúng vị trí khi đổi thứ tự.
- Khi giảng viên đăng lại và xác nhận, thông báo tóm tắt phần thay đổi và dẫn tới bài giảng. Các bản ghi chú và flashcards cũ vẫn được giữ.

## Cấu hình và giới hạn

- Bước Xuất bản có tùy chọn mặc định bật: dùng giọng đọc miễn phí cho slide thiếu bản thu phù hợp. Khi chọn, giao diện gửi `browser_fallback=true`; máy chủ vẫn yêu cầu bài đã duyệt và quyền xem đã được chọn. Không chọn thì giữ kiểm tra đủ bản thu khi buổi đã có âm thanh theo slide. Giọng trình duyệt chỉ nghe trên web, không tạo tệp và không dùng để xuất MP4; mốc thời gian của slide không có bản thu là ước tính.
- Trang giọng đọc chỉ còn hai chế độ: nghe miễn phí bằng trình duyệt và giảng viên tự thu âm/tải tệp. Không còn provider status, tạo/nghe thử Gemini TTS hay đề xuất phụ đề qua Gemini; các API tương ứng đã bị gỡ, kể cả khi máy chủ vẫn có khóa để tạo quiz. Thu âm có lỗi tiếng Việt, kiểm tra bản thu rỗng và khóa đổi buổi/xuất bản trong lúc thu hoặc lưu. Giữ khả năng phát các tệp TTS đã lưu từ trước.
- Mục **Giọng đọc** ở bước Thu âm và nút **Đổi giọng đọc** dưới trình phát cho chọn giọng thiết bị, ưu tiên nhóm tiếng Việt. Có chỉnh độ trầm cao qua pitch, nhớ lựa chọn trong `browser-speech-settings` trên máy người xem. Khi giọng đã lưu không còn trên thiết bị, tự chọn tiếng Việt nếu có. Giọng khác ngôn ngữ có thể phát âm Việt không chuẩn; nếu chỉ có một giọng Việt thì giao diện báo rõ. Việc chọn/phát giọng không dùng API hay token của máy chủ MOOC; giọng remote do trình duyệt cung cấp có thể cần mạng. Trong trình phát, đổi giọng/độ cao khi đang phát sẽ đọc tiếp gần mốc hiện tại; ở màn hình Thu âm chọn xong bấm nghe lại.
- `GEMINI_API_KEY`/`GOOGLE_API_KEY` vẫn dùng cho tạo quiz và hỗ trợ soạn bài. Giọng trình duyệt và thu âm không cần khóa API; `GEMINI_TTS_MODEL` không còn được sử dụng.
- Docker cài FFmpeg và DejaVu. Khi chạy trực tiếp, đặt FFmpeg trong PATH hoặc cấu hình `FFMPEG_BINARY`. Có thể đặt `VIDEO_FONT_REGULAR` và `VIDEO_FONT_BOLD` đến font hỗ trợ tiếng Việt. Giữ bản ghi, file xuất và thư mục dựng trên bộ lưu trữ bền vững để thử lại được sau khởi động lại.
- Avatar web cử động miệng theo âm lượng. MP4 có tùy chọn chibi đơn giản ở góc dưới phải. Sơ đồ minh họa do Gemini đề xuất dùng các nhãn chủ đề của slide. Biểu đồ thanh dùng số liệu do giảng viên nhập và kiểm tra trước khi chèn. MP4 dùng ảnh nhúng do máy chủ đọc được và phụ đề đã xác nhận.
- Mốc thời gian phụ đề theo bản thu do giảng viên nhập và kiểm tra. Khi chưa có đoạn đã xác nhận, giao diện học hiển thị lời giảng theo slide.

## Kiểm tra

- Đợt thêm chọn giọng: build frontend và 4 bài thử xử lý lời giảng đều đạt. Edge headless kiểm tra chọn đúng voice/pitch, lưu lựa chọn sau reload, đổi giọng khi đang phát và bố cục 390 px; tiếp tục xác minh không có nút hoặc yêu cầu mạng tới Gemini TTS.
- Đợt gỡ Gemini khỏi giọng đọc: frontend build thành công, 4 bài thử xử lý lời giảng và 18 bài thử backend đều đạt. Backend xác minh không còn API tạo giọng, provider status hay gợi ý phụ đề; API quiz và khả năng phát tệp TTS cũ vẫn được giữ. Edge headless xác minh đúng hai chế độ, không có nội dung/nút Gemini trên trang thu âm và không gửi yêu cầu tới API giọng đọc bên ngoài; nghe/dừng, đọc đoạn dài, MediaRecorder với nguồn micro thử nghiệm, tải bản thu, lỗi quyền micro, khóa điều hướng, bố cục 390 px, xuất bản và tua/đổi tốc độ/bật tắt giọng đều qua. Dữ liệu/API/giọng trong bài thử giao diện được mô phỏng; giọng thực tế tùy thiết bị người dùng.
- Build frontend và kiểm thử hồi quy bằng `python -m unittest discover -s tests` trong thư mục `server`.
- Kiểm tra tích hợp trên cơ sở dữ liệu mẫu, có ghi âm qua MediaRecorder với nguồn micro thử nghiệm, tải bản thu, phụ đề, xuất và phát MP4 thực tế, phân quyền và đổi thứ tự slide sau khi đã xuất bản.
- Kiểm tra trình phát ở 1440, 1366, 768 và 390 px. Ảnh chụp từ bản chạy thử nằm trong [thư mục screenshots](../design/lesson-media-2026-11-29/screenshots).
- Bước giọng đọc không gọi Google. Sau triển khai, kiểm tra trang chỉ còn nghe miễn phí và tự thu âm; model giọng tiếng Việt phụ thuộc thiết bị người xem.
