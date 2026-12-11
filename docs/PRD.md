# Tài liệu Yêu cầu Sản phẩm (PRD): Hệ thống Công cụ Xử lý Ảnh Nhanh (Quick Image Tools)

**Phiên bản:** 1.0

**Trạng thái:** Bản nháp (Draft)

> **Cập nhật:** Đã có bản mở rộng (server + AI) tại [`PRD-v2.0.md`](./PRD-v2.0.md). Tài liệu này giữ nguyên làm baseline cho phạm vi client-side.

**Đối tượng áp dụng:** Product Manager, UI/UX Designer, Frontend/Backend Developer, QA

---

## 1. Tổng quan & Mục tiêu sản phẩm

### 1.1. Bối cảnh & Vấn đề (Problem Statement)

Người dùng phổ thông (nhân viên văn phòng, marketer, sinh viên, người bán hàng online) thường xuyên cần thực hiện các thao tác chỉnh sửa ảnh đơn giản (nén dung lượng, đổi định dạng, cắt, xóa nền) nhưng gặp rào cản khi dùng phần mềm chuyên nghiệp (Photoshop) do nặng máy, tốn phí hoặc thao tác phức tạp. Các trang web hiện có thường chứa nhiều quảng cáo gây nhiễu, giới hạn lượt dùng khắt khe hoặc yêu cầu đăng nhập mới cho tải ảnh.

### 1.2. Mục tiêu sản phẩm (Goals)

* **Tốc độ & Tiện lợi:** Xử lý xong tác vụ trong dưới 10 giây, không yêu cầu đăng nhập cho các tính năng cơ bản.
* **Bảo mật & Riêng tư:** Ưu tiên xử lý trực tiếp trên trình duyệt (Client-side / WebAssembly) để ảnh không bị tải lên máy chủ, giảm chi phí hạ tầng và tăng niềm tin người dùng.
* **Trải nghiệm mượt mà:** Giao diện tối giản, hỗ trợ kéo-thả (Drag & Drop) và xử lý hàng loạt (Batch processing).

### 1.3. Chỉ số đo lường thành công (KPIs)

* **Tỷ lệ hoàn thành tác vụ (Task Completion Rate):** > 85% người dùng tải ảnh lên thực hiện tải file kết quả về thành công.
* **Thời gian xử lý trung bình (Processing Time):** < 2 giây/ảnh đối với các tác vụ cơ bản trên Client-side.
* **Tỷ lệ quay lại (Retention Rate - 7 ngày):** > 20%.

---

## 2. Chân dung người dùng (Target Personas)

| Nhóm người dùng | Nhu cầu chính | Công cụ sử dụng nhiều nhất |
| --- | --- | --- |
| **Content Creator / Marketer** | Tối ưu tốc độ tải trang web, đăng ảnh mạng xã hội đúng kích thước chuẩn. | Nén ảnh, Đổi định dạng sang WebP, Resize theo tỷ lệ. |
| **Người bán hàng Online (E-commerce)** | Tạo ảnh sản phẩm nền trắng/trong suốt sạch sẽ, đồng bộ kích thước gian hàng. | Xóa nền (Remove BG), Cắt ảnh (Crop), Thêm watermark. |
| **Nhân viên văn phòng / Sinh viên** | Gửi hồ sơ, làm slide thuyết trình, giảm dung lượng file đính kèm email. | Nén ảnh, Chuyển đổi HEIC/PNG sang JPG, Ghép ảnh sang PDF. |

---

## 3. Phạm vi tính năng chính (Core Functional Requirements)

### 3.1. Nhóm công cụ Xử lý Ảnh Cốt lõi (MVP)

#### F1: Nén ảnh thông minh (Image Compressor)

* **Mô tả:** Giảm dung lượng file ảnh tối đa nhưng vẫn giữ độ sắc nét bằng mắt thường.
* **Yêu cầu chi tiết:**
* Hỗ trợ định dạng đầu vào: JPG, PNG, WebP.
* Cung cấp thanh trượt mức độ nén (10% - 100%) và 3 mức cài đặt sẵn: *Nhẹ (Chất lượng cao)*, *Cân bằng (Khuyên dùng)*, *Tối đa (Dung lượng nhỏ nhất)*.
* Hiển thị thanh so sánh trực quan (Before/After slider) và thông số dung lượng tiết kiệm được (ví dụ: `2.4 MB -> 450 KB (-81%)`).



#### F2: Chuyển đổi định dạng (Image Converter)

* **Mô tả:** Chuyển đổi qua lại giữa các định dạng phổ biến.
* **Yêu cầu chi tiết:**
* Hỗ trợ chuyển đổi: JPG, PNG, WebP, AVIF, BMP, ICO, và HEIC (ảnh chụp từ iPhone) sang JPG/PNG.
* Cho phép giữ nguyên hoặc loại bỏ dữ liệu EXIF (thông tin vị trí, thiết bị chụp) để bảo mật.



#### F3: Thay đổi kích thước & Cắt ảnh (Resize & Crop)

* **Mô tả:** Điều chỉnh chiều rộng/chiều cao hoặc cắt bố cục ảnh.
* **Yêu cầu chi tiết:**
* **Resize:** Nhập kích thước theo Pixel (px) hoặc Phần trăm (%). Có nút khóa tỷ lệ khung hình (Lock Aspect Ratio).
* **Preset kích thước:** Cung cấp sẵn tỷ lệ chuẩn cho Facebook Post, Instagram Story, YouTube Thumbnail, Ảnh thẻ (3x4, 4x6).
* **Crop:** Cắt tự do hoặc theo tỷ lệ cố định (`1:1`, `16:9`, `4:3`, `9:16`), hỗ trợ xoay 90 độ và lật ảnh (Flip ngang/dọc).



#### F4: Xóa phông nền tự động (AI Background Remover)

* **Mô tả:** Tách chủ thể ra khỏi nền chỉ với 1 cú nhấp chuột.
* **Yêu cầu chi tiết:**
* Sử dụng mô hình AI chạy trên trình duyệt (như `@imgly/background-removal` / ONNX Runtime Web) hoặc API chuyên dụng.
* Cho phép xuất file PNG nền trong suốt hoặc thay thế nhanh bằng nền màu đơn sắc (trắng, xanh dương cho ảnh thẻ).



---

### 3.2. Nhóm tính năng Hỗ trợ Trải nghiệm (Platform Features)

#### F5: Khu vực tải ảnh đa năng (Universal Upload Zone)

* Hỗ trợ 3 cách nhập ảnh: Kéo thả (Drag & Drop), chọn từ thư mục, hoặc dán trực tiếp từ Clipboard (`Ctrl + V` / `Cmd + V`).
* Hỗ trợ kéo thả ảnh từ bất kỳ trang công cụ nào; hệ thống tự nhận diện và đưa vào đúng giao diện chỉnh sửa.

#### F6: Xử lý hàng loạt (Batch Processing)

* Cho phép tải lên tối đa **20 ảnh cùng lúc** (giới hạn 20MB/ảnh ở bản miễn phí).
* Áp dụng cùng một cấu hình (ví dụ: cùng nén 70% hoặc cùng resize về chiều rộng 1080px) cho toàn bộ danh sách.
* Cho phép tải từng ảnh lẻ hoặc gom tất cả thành 1 file `.zip` duy nhất.

---

## 4. Luồng người dùng chuẩn (User Flow)

1. **Truy cập:** Người dùng vào trang chủ hoặc vào trực tiếp URL của công cụ (ví dụ: `/compress-image`).
2. **Tải lên:** Kéo thả 1 hoặc nhiều ảnh vào vùng Upload -> Hệ thống kiểm tra định dạng và dung lượng hợp lệ.
3. **Cấu hình & Xem trước:** Hệ thống tự động chạy với thông số mặc định tối ưu -> Hiển thị kết quả xem trước (Preview) ngay lập tức. Người dùng tinh chỉnh thông số nếu cần.
4. **Xuất file:** Bấm nút **"Tải xuống"** (hoặc **"Tải tất cả (.ZIP)"**) -> Hiển thị thông báo hoàn tất kèm gợi ý các công cụ liên quan tiếp theo (ví dụ: vừa xóa nền xong -> gợi ý nén ảnh hoặc đổi kích thước).

---

## 5. Yêu cầu Phi chức năng (Non-Functional Requirements)

* **Kiến trúc xử lý (Client-side First):** 90% tác vụ (Nén, Cắt, Resize, Đổi định dạng) phải được thực thi qua HTML5 Canvas API và WebAssembly (Wasm) ngay trên thiết bị người dùng. Tuyệt đối không lưu trữ ảnh người dùng trên server.
* **Hiệu năng (Performance):** Điểm Lighthouse Performance > 90. Sử dụng Web Workers để chạy các tác vụ nặng (như nén hàng loạt hoặc xóa nền AI), đảm bảo giao diện không bị đơ (freeze) khi đang xử lý.
* **Tương thích thiết bị (Responsive):** Hoạt động mượt mà trên cả Desktop và Mobile Browser (Chrome, Safari, Edge, Firefox).
* **Tối ưu SEO:** Mỗi công cụ phải có một đường dẫn (URL), thẻ Meta Title, Description và nội dung hướng dẫn riêng biệt để thu hút lưu lượng tìm kiếm tự nhiên (Organic Search).

---

## 6. Lộ trình phát triển đề xuất (Release Roadmap)

| Giai đoạn | Tính năng triển khai | Mục tiêu |
| --- | --- | --- |
| **Phase 1 (MVP)** | Nén ảnh, Đổi định dạng (JPG/PNG/WebP), Resize & Crop, Xử lý hàng loạt + Tải file ZIP. | Ra mắt sản phẩm cốt lõi, kiểm chứng tốc độ và trải nghiệm người dùng. |
| **Phase 2 (AI & Mở rộng)** | Xóa nền AI, Chuyển đổi định dạng HEIC, Ghép nhiều ảnh thành PDF. | Tăng tính giữ chân người dùng và mở rộng từ khóa SEO. |
| **Phase 3 (Tiện ích nâng cao)** | Đóng dấu bản quyền (Watermark) hàng loạt, Làm mờ khuôn mặt/thông tin nhạy cảm, Tăng độ nét ảnh (AI Upscale). | Hoàn thiện hệ sinh thái công cụ văn phòng và bán hàng. |