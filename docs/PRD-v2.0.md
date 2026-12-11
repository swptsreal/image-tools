# Tài liệu Yêu cầu Sản phẩm (PRD) — Phiên bản 2.0
## Quick Image Tools: Open-source, Client-side AI first

**Phiên bản:** 2.0 (mở rộng từ v1.0, điều chỉnh cho dự án **open-source & miễn phí**)
**Trạng thái:** ⚠️ **Đã được thay thế bởi [`PRD-v2.1.md`](./PRD-v2.1.md)** (phạm vi thu về instance riêng cho cá nhân & nhóm nhỏ, có FE + BE sẵn sàng dùng)
**Thay thế:** `PRD.md` v1.0 (giữ nguyên làm baseline)
**Tài liệu liên quan:** `TECHNICAL_SOLUTION.md`

---

## 0. Tóm tắt thay đổi so với v1.0

| Hạng mục | v1.0 | v2.0 |
| --- | --- | --- |
| Kiến trúc | 100% client-side, không backend | **Client-side AI first** + server chỉ làm fallback/tăng tốc |
| Phạm vi | 4 tool cơ bản + batch | + 9 tính năng AI + API công khai |
| Người dùng | Cá nhân, ẩn danh | + Developer, self-hoster, tổ chức phi lợi nhuận |
| Mô hình | Miễn phí, không tài khoản | Miễn phí, **hạn mức ngày cho tác vụ AI chạy server** |
| Doanh thu | Không | **Không** — tài trợ + hạ tầng tài trợ |
| Rủi ro chính | Hiệu năng trình duyệt | + Chi phí server, abuse, **license model** |
| Cam kết riêng tư | "Ảnh không rời máy" | Giữ nguyên cho **mọi tác vụ chạy local** (đa số, kể cả AI) |

> **Thay đổi tư duy quan trọng nhất:** ở v2.0, phần lớn tính năng AI **không cần server**. `WebGPU` + `ONNX Runtime Web` cho phép chạy model tách nền, upscale, inpainting, phát hiện khuôn mặt ngay trong trình duyệt. Server chỉ còn để (a) cứu thiết bị yếu, (b) xử lý ảnh lớn, (c) batch nặng.

---

## 1. Bối cảnh, định vị & nguyên tắc

### 1.1. Vì sao mở rộng sang AI (dù vẫn miễn phí)

Ba giới hạn của bản client-only v1.0:

1. **Trần chất lượng.** Nén/resize/xóa nền cơ bản ai cũng làm. Khác biệt đến từ upscale, xoá vật thể, chuẩn hoá ảnh sản phẩm, sinh alt-text.
2. **Trần thiết bị.** Model AI cũ tốn RAM/CPU. Nhưng model **nhỏ, lượng tử hoá (INT8)** ngày nay chạy được cả trên điện thoại tầm trung ⇒ không cần server như năm 2023.
3. **Trần quy mô.** Seller có 500–5.000 ảnh/tháng cần hàng đợi và API, không phải kéo-thả 20 ảnh mỗi lần.

### 1.2. Định vị

> **"Miễn phí, mã nguồn mở, xử lý ngay trên máy bạn."**
>
> Toàn bộ công cụ — kể cả AI — chạy trong trình duyệt. Không tài khoản, không upload, không giới hạn cho tác vụ local. Chỉ những tác vụ vượt khả năng thiết bị mới dùng server, và phần đó có hạn mức ngày để dự án tồn tại được.

### 1.3. Nguyên tắc thiết kế

| # | Nguyên tắc | Hệ quả bắt buộc |
| --- | --- | --- |
| P1 | **Local-first, kể cả AI** | Mọi tính năng phải có đường chạy local. Server là tuỳ chọn, không phải điều kiện |
| P2 | **Không upload là mặc định** | UI không có nút "upload"; chỉ có "gửi tới server để xử lý nhanh hơn" khi local không khả thi |
| P3 | **Chi phí server = 0 khi không dùng** | Không giữ GPU idle. Serverless/CPU on-demand. Hạn mức ngày bảo vệ ngân sách |
| P4 | **Dependency phải OSI-approved** | Không model non-commercial, không weight "research only" (xem §9) |
| P5 | **Self-host là công dân hạng nhất** | 1 lệnh Docker là chạy được toàn bộ. Hosted instance chỉ là bản tham chiếu |
| P6 | **Không lưu ảnh** | Kể cả server cũng không lưu. Xoá trong ≤ 60 phút, thường là ngay sau khi trả kết quả |

### 1.4. KPI

| Chỉ số | Mục tiêu | Ghi chú |
| --- | --- | --- |
| **% tác vụ AI chạy local** | **≥ 75%** | Chỉ số quan trọng nhất — quyết định chi phí |
| Task Completion Rate | > 85% | Giữ từ v1.0 |
| Processing Time (local) | < 2s/ảnh (cơ bản), < 15s (AI) | Đo trên thiết bị tầm trung |
| Error rate theo model | < 2% | Theo từng model/thiết bị |
| **Chi phí server/tháng** | Trong ngân sách tài trợ | Alert khi vượt 80% |
| **Chi phí/1.000 job server** | < $0.50 | Với CPU inference |
| Quota exhaustion rate | < 5% người dùng | Nếu cao ⇒ hạn mức quá chặt hoặc abuse |
| Lighthouse Performance | > 90 | Giữ từ v1.0 |
| Số instance self-host (telemetry opt-in) | Tăng đều | Chỉ số "dự án có người dùng thật" |
| Contributors / tháng | ≥ 3 | Sức khoẻ cộng đồng |

---

## 2. Chân dung người dùng

| Nhóm | Nhu cầu chính | Công cụ then chốt |
| --- | --- | --- |
| **Content Creator / Marketer** | Ảnh web nhanh, đúng chuẩn mạng xã hội | Nén, WebP/AVIF, resize, **alt-text** |
| **Người bán hàng Online** | Ảnh sản phẩm sạch, đồng bộ | Xoá nền, **Product Enhancer**, ảnh thẻ, batch |
| **Nhân viên văn phòng / Sinh viên** | Gửi hồ sơ, slide, email | Nén, HEIC→JPG, ảnh→PDF |
| **Photographer / Studio** | Ảnh lớn, cần phục hồi | **Upscale**, eraser, batch chất lượng cao |
| **Developer / Self-hoster** | Nhúng vào hệ thống, tự vận hành | **Public API**, Docker, webhook |
| **Tổ chức phi lợi nhuận / trường học** | Xử lý ảnh miễn phí, không lo dữ liệu | Toàn bộ, ưu tiên local |

**Insight:** không có khách hàng trả tiền ⇒ **thời gian kỹ sư là chi phí thật**. Ưu tiên tính năng dùng lại được nhiều (engine chung, model registry) hơn là nhiều tool rời rạc.

---

## 3. Phân vùng dữ liệu (rút gọn còn 2 vùng)

Bản v2.0 **bỏ Vùng C (lưu trữ)**. Lý do: lưu ảnh người dùng tạo chi phí storage, nghĩa vụ pháp lý và rủi ro bảo mật — trong khi một dự án miễn phí không có nguồn lực để vận hành đúng. Lịch sử thay vào đó lưu **local (IndexedDB)**.

| Vùng | Định nghĩa | Tool | Upload | Lưu trữ |
| --- | --- | --- | --- | --- |
| **A — Local** | Chạy 100% trên thiết bị, kể cả AI | Nén, Convert, Resize, Crop, Watermark, ZIP, ảnh→PDF, **Xoá nền**, **Upscale (ảnh nhỏ)**, **Eraser**, **Auto Blur**, **Ảnh thẻ**, **Smart Crop** | ❌ Không | Không (kết quả ở RAM/blob) |
| **B — Ephemeral** | Gửi lên server để chạy, xoá ngay | Xoá nền (ảnh lớn/thiết bị yếu), Upscale (ảnh lớn), Alt-text, Batch lớn | ✅ Có, consent | **≤ 60 phút**, thực tế xoá ngay sau khi trả kết quả |

**Lịch sử & cài đặt:** lưu trong `IndexedDB` của trình duyệt. Không đồng bộ, không server. Người dùng xoá bằng "Xoá dữ liệu trình duyệt" hoặc nút trong app. Đây là trade-off có chủ đích: mất lịch sử khi đổi máy, đổi lại không có dữ liệu nào trên server.

**Quy tắc UI:**
- Mọi nút Vùng B có nhãn `☁ Cần server — còn N lượt hôm nay`.
- Không có modal consent cho Vùng B nếu người dùng đã bật "Cho phép dùng server" trong Settings (một lần).
- Khi local khả thi nhưng chậm, hiện: *"Máy bạn xử lý ~40s. Dùng server? (còn 3 lượt)"* — luôn cho chọn.

---

## 4. Nhóm tính năng AI (ưu tiên open-source model)

Mỗi tính năng ghi rõ: **model**, **chạy ở đâu**, **hạn mức**, **giai đoạn**.

### F7 — AI Upscale
**Model:** Real-ESRGAN x2/x4 (BSD-3-Clause) · **Chạy:** browser (WebGPU) nếu ảnh ≤ 2MP; server GPU nếu lớn hơn · **Hạn mức:** local không giới hạn · server **2 lượt/ngày** · **Phase 2**

- Phóng to 2x/4x, khôi phục chi tiết ảnh cũ/mờ/nén nhiều.
- Hai chế độ: **Ảnh thật** (`RealESRGAN_x4plus`) và **Anime** (`RealESRGAN_x4plus_anime_6B`).
- Slider "mức làm nét"; preview split-view ở crop 100% trung tâm.
- Chặn kết quả > 40MP (giới hạn canvas trên iOS).
- Cảnh báo trước nếu ước tính > 60s trên thiết bị → gợi ý server.

**Acceptance:** ảnh 1024² → x4 = 4096²; p95 < 20s trên laptop có WebGPU; không crash tab khi ảnh ≤ 4MP.

---

### F8 — AI Eraser (xoá vật thể / logo / chữ)
**Model:** **MI-GAN** (MIT, thiết kế cho on-device) — *không dùng LaMa vì weight CC BY-NC-SA* · **Chạy:** browser · **Hạn mức:** không giới hạn · **Phase 3**

- Brush 3 cỡ + undo/redo ≥ 20 bước + zoom/pan.
- Mask gửi dạng PNG alpha 1 kênh (nhẹ).
- "Auto-detect text": dùng OCR local phát hiện vùng chữ, gợi ý mask, người dùng duyệt lại.
- Vùng xoá ≤ 35% diện tích (vượt thì chất lượng giảm mạnh) — cảnh báo.
- Kết quả trả kèm mask đã dùng để chỉnh tiếp.

**Acceptance:** xoá trên nền đơn sắc/gradient không lộ vệt (≥80% đánh giá mù "không thấy dấu vết"); p95 < 8s cho vùng < 10%.

---

### F9 — Smart Crop (cắt theo chủ thể)
**Model:** MediaPipe (face, Apache-2.0) + U²-Net/BiRefNet saliency · **Chạy:** browser · **Hạn mức:** không giới hạn · **Phase 3**

- Tự phát hiện khuôn mặt/chủ thể, đề xuất 3–5 khung cho mỗi tỷ lệ (1:1, 4:5, 16:9, 9:16, 3:4).
- Quy tắc thẩm mỹ: không cắt đỉnh đầu, giữ headroom/lead room, ưu tiên giữ trọn sản phẩm.
- Batch: mỗi ảnh có khung riêng.
- Xuất `crops.json` để dùng lại qua API.

**Acceptance:** 95% ảnh chân dung không cắt tai/đỉnh đầu; 100 ảnh < 60s trên máy 4 nhân.

---

### F10 — Background Replace (thay nền không sinh ảnh)
**Model:** BiRefNet/MODNet + compositing (canvas) + SkySeg (MIT) cho nền trời · **Chạy:** browser · **Hạn mức:** không giới hạn · **Phase 3**

> **Cố ý KHÔNG dùng generative model.** Sinh nền bằng prompt cần server GPU đắt và không thể miễn phí. Thay vào đó dùng: nền màu, gradient, **thư viện ảnh nền CC0** (~20 preset: studio, bếp, văn phòng, ngoài trời) và ảnh nền do người dùng tải lên.

- Tách chủ thể → ghép nền → tự khớp ánh sáng (nhuộm màu nhẹ theo nền) → đổ bóng mềm tuỳ chọn.
- Xử lý tóc/nan hoa: chế độ "matting mềm" (dùng alpha matting của BiRefNet) cho kết quả sạch hơn.
- Không ghi metadata AI (vì nền không do AI sinh, chỉ là ghép ảnh).

**Acceptance:** viền sạch, không halo trắng ở 85% ảnh test; p95 < 6s/ảnh.

---

### F11 — Product Photo Enhancer (chuẩn hoá ảnh sàn TMĐT)
**Model:** BiRefNet + xử lý ảnh thuần (client) · **Chạy:** browser · **Hạn mức:** không giới hạn · **Phase 3**

- Pipeline: tách nền → deskew → crop theo bbox → pad tỷ lệ đích → nền trắng `#FFFFFF` → cân trắng → bóng đổ nhẹ.
- Preset sàn: Shopee/Lazada/Tiki/TikTok Shop (1:1, 1000×1000).
- Batch 1 cấu hình, preview 3 ảnh đầu.
- Báo cáo "vi phạm tiềm ẩn": còn chữ? nền chưa trắng tuyệt đối? sản phẩm < 80%?
- Không kéo giãn — pad bằng nền trắng.

**Acceptance:** 95% ảnh có góc nền = (255,255,255); sản phẩm chiếm 80–90% khung ở 90% ảnh; 100 ảnh < 3 phút.

---

### F12 — Auto Blur (khuôn mặt / biển số / chữ nhạy cảm)
**Model:** MediaPipe Face (Apache-2.0) + OCR (PaddleOCR Apache-2.0 / Tesseract Apache-2.0) · **Chạy:** browser · **Hạn mức:** không giới hạn · **Phase 3**

- Phát hiện khuôn mặt, biển số (qua OCR), khối chữ.
- **Bắt buộc bước duyệt:** overlay vùng sẽ mờ, bật/tắt từng vùng. Không có "xuất ngay".
- Kiểu: blur / pixelate / solid.
- Defense-in-depth: chạy lại detector sau blur, cảnh báo nếu còn phát hiện.
- Cảnh báo cố định: *"AI có thể bỏ sót — hãy kiểm tra lại trước khi chia sẻ."*

**Acceptance:** recall khuôn mặt ≥ 98%; sau blur, detector không phát hiện lại ≥ 95%.

---

### F13 — Auto Alt-text & SEO Metadata
**Model:** **Florence-2-base** (MIT, 0.23B) hoặc **Moondream2** (Apache-2.0) · **Chạy:** server CPU (hoặc WebGPU với bản quantized) · **Hạn mức:** **20 ảnh/ngày** · **Phase 2**

- Trả về: `alt` (≤125 ký tự), `title` (≤60), `description`, `tags[]`, `suggested_filename`.
- Ngôn ngữ: tiếng Việt / tiếng Anh. Tone: trung tính / bán hàng / thân thiện.
- Ô "bối cảnh" tuỳ chọn để model không bịa.
- Xuất `metadata.csv` (UTF-8 BOM) / `.json`.
- Chống bịa: độ tin cậy thấp → alt mô tả an toàn + cờ `low_confidence`.
- Cấm suy đoán thuộc tính nhạy cảm về người (tuổi, nghề, sức khoẻ, tôn giáo).

**Acceptance:** p95 < 5s/ảnh trên CPU; 100% alt ≤ 125 ký tự; 0% output chứa thuộc tính bị cấm.

---

### F14 — Perceptual Compression
**Model:** không cần AI (mozjpeg + binary search + SSIM) · **Chạy:** browser · **Hạn mức:** không giới hạn · **Phase 2**

- Chọn mục tiêu trực giác: *"Không thấy khác biệt"* / *"Khác biệt nhẹ"* / *"Ưu tiên dung lượng"*, hoặc **"< 500KB"**.
- Binary search quality (5–7 lần encode), dừng sớm.
- Hiển thị minh bạch: *"Đã thử 6 mức, chọn quality 68 → 482KB (mục tiêu 500KB)"*.

**Acceptance:** đạt mục tiêu ±5% ở 90% ảnh; tổng thời gian ≤ 3× nén một lần.

---

### F15 — Ảnh thẻ tự động (ID Photo)
**Model:** BiRefNet/MODNet (tách nền) + MediaPipe FaceMesh (căn mặt) · **Chạy:** **browser** (toàn bộ!) · **Hạn mức:** không giới hạn · **Phase 2**

- Hướng dẫn chụp bằng overlay: cảnh báo ngược sáng/nghiêng đầu/nền rối **trước** khi xử lý.
- Chuẩn (px @300dpi): 3×4 = 354×472; 4×6 = 472×709; 2×3 = 236×354; hộ chiếu = 413×531.
- Căn mặt: mắt ở 55–60% chiều cao, mặt chiếm 60–70% chiều rộng.
- Nền: trắng, xanh `#2E5CFF`, xanh nhạt, đỏ.
- Ghép khổ in 10×15cm, 8 ảnh 3×4 + đường cắt + lề 3mm.
- Disclaimer: *"Kết quả tham khảo, không đảm bảo được cơ quan tiếp nhận chấp nhận."*

**Acceptance:** xuất đúng 354×472 @300dpi (kiểm metadata DPI); đường cắt ±1px; 85% ảnh test qua kiểm tra vùng mặt chuẩn; tóc đen trên nền trắng không viền xanh.

---

## 5. Nhóm tính năng nền tảng

> **Nguyên tắc:** không tài khoản bắt buộc, không billing, không lưu ảnh. Server chỉ tồn tại để chạy model và chống abuse.

### F16 — Hạn mức & chống lạm dụng (thay cho credit/billing)
**Phase 2** · Không có "credit", không có tiền.

| Tác vụ | Local | Server/ngày (ẩn danh theo IP) |
| --- | --- | --- |
| Nén / Convert / Resize / Crop / ZIP / PDF | Không giới hạn | — |
| Xoá nền, Upscale, Eraser, Blur, Smart Crop, Ảnh thẻ, Product Enhancer | **Không giới hạn** (dùng tài nguyên máy bạn) | 5 lượt (fallback) |
| Alt-text | Không giới hạn nếu chạy WebGPU | **20 lượt** |
| Batch lớn (>200 ảnh) | Không giới hạn | 1 job/ngày |

- Đăng nhập bằng **GitHub OAuth** (tuỳ chọn) → hạn mức ×4 và có lịch sử local được gắn nhãn tài khoản. Không có email/mật khẩu — giảm bề mặt tấn công và chi phí.
- Đăng nhập bằng **GitHub OAuth** — phù hợp với đối tượng open-source.
- **Cloudflare Turnstile** cho mọi request Vùng B từ người chưa đăng nhập.
- Rate limit: 10 req/phút/IP, burst 20. Trả `429` + `Retry-After`.
- Hạn mức đọc từ biến môi trường (`AI_DAILY_QUOTA`) ⇒ self-hoster đặt `=∞` nếu muốn.

**Acceptance:** quota reset đúng 00:00 UTC; không có request server nào khi hạn mức = 0; self-host với `AI_DAILY_QUOTA=unlimited` chạy không giới hạn.

---

### F17 — Hàng đợi bất đồng bộ
**Phase 3** · Chỉ cho job > 15s (upscale lớn, batch lớn).

- SSE theo dõi tiến trình, fallback polling 30s.
- **Không gửi email** (cần lưu email = thêm dữ liệu cá nhân). Thay vào đó: job id + link quay lại; kết quả giữ 60 phút.
- Job treo > 10 phút → fail + ghi log, không trừ quota.

---

### F18 — Public API (miễn phí, có hạn mức)
**Phase 3**

```
POST /v1/jobs
Authorization: Bearer <key>
Idempotency-Key: <uuid>
{
  "tool": "remove-background",
  "input": { "url": "https://..." },
  "params": { "background": "transparent" }
}
→ 202 { "id": "job_...", "status": "queued" }
```

- API key tạo bằng GitHub OAuth, không cần thẻ.
- Hạn mức: 100 req/ngày/key (mặc định), cấu hình được khi self-host.
- Webhook ký HMAC-SHA256, retry 3 lần.
- OpenAPI 3.1 + Postman collection + SDK TypeScript (mỏng).
- Sandbox key: không tính quota, kết quả có watermark "SANDBOX".
- **Self-host:** có thể bật `AUTH_DISABLED=true` cho mạng nội bộ.

**Acceptance:** quickstart chạy được < 15 phút; p95 overhead < 200ms.

---

### F19 — Batch (client-side)
**Phase 1 (20 ảnh) → Phase 3 (không giới hạn)**

- Batch cơ bản chạy hoàn toàn client (worker pool + fflate streaming ZIP) — **không tốn server**.
- Khi > 200 ảnh: vẫn chạy client nhưng tuần tự + cảnh báo RAM; chỉ khi người dùng chọn "dùng server" mới tốn quota.
- Giữ cấu trúc thư mục; override theo pattern (`*_banner*` → 1920px).
- Báo cáo CSV: thành công/lỗi/bỏ qua, tổng dung lượng tiết kiệm.

---

### F20 — Ops dashboard (nội bộ, tối giản)
**Phase 2**

- Số job server/ngày, theo model; p95 latency; error rate.
- Chi phí ước tính (CPU-giây, GPU-giây) so với ngân sách.
- Top IP theo lượt dùng (phát hiện abuse); captcha fail rate.
- **Không log ảnh, không log URL signed.** Chỉ metadata.

---

### Ngoài phạm vi (có chủ đích)

| Tính năng | Lý do loại |
| --- | --- |
| Team workspace, phân quyền, SSO | Cần tài khoản + lưu trữ + vận hành; không có mô hình chi phí phù hợp cho dự án miễn phí |
| Brand Kit dùng chung | Có thể làm **local** (import/export JSON) thay vì server |
| Billing, credit, hoá đơn | Không có doanh thu |
| Automation rules ("email-in", watch folder) | Hấp dẫn nhưng cần lưu credentials người dùng — rủi ro bảo mật cao cho dự án tình nguyện. Để cộng đồng tự xây trên API |
| Sinh nền / sinh ảnh bằng AI | Server GPU đắt, không thể miễn phí |

> Nếu cộng đồng muốn, các mục trên có thể sống dưới dạng **plugin/self-host module**, không nằm trong core.

---

## 6. Luồng người dùng

### 6.1. Luồng local (mặc định, không server)

1. Mở `/remove-background`.
2. Kéo ảnh vào. App kiểm tra thiết bị: có WebGPU? RAM đủ?
3. Tải model lần đầu (MODNet ~26MB hoặc BiRefNet-lite ~60MB INT8), cache vĩnh viễn.
4. Hiện *"Đang tải model 42/60MB — chỉ lần đầu"*.
5. Xử lý, hiện kết quả. **Không có request nào chứa ảnh.**
6. Tải về. Không giới hạn, không tài khoản.

### 6.2. Luồng fallback server (có hạn mức)

1. Thiết bị không có WebGPU / ảnh > 8MP.
2. App báo: *"Máy bạn không xử lý được ảnh này. Dùng server? Còn 3/5 lượt hôm nay."*
3. [Dùng server] → upload presigned → job → kết quả.
4. Banner: *"Ảnh đã được xoá khỏi server lúc 14:32."*

### 6.3. Luồng developer

1. GitHub OAuth → tạo API key.
2. `POST /v1/jobs` → `202` → webhook.
3. Xem usage trong dashboard.

---

## 7. Kiến trúc hệ thống

```
┌───────────────────────────────────────────────────────────┐
│ Trình duyệt (mặc định — 0đ)                                │
│                                                           │
│  UI (Next.js static)                                      │
│    ├─ Core engine: decode → ops → encode (WASM)           │
│    ├─ AI runtime: ONNX Runtime Web / WebGPU               │
│    │   ├─ BiRefNet / MODNet  → tách nền                   │
│    │   ├─ Real-ESRGAN        → upscale                    │
│    │   ├─ MI-GAN             → eraser                     │
│    │   └─ MediaPipe Face     → ảnh thẻ / blur             │
│    └─ IndexedDB: lịch sử, cache model                     │
└───────────────────────┬───────────────────────────────────┘
                        │ chỉ khi local không khả thi
┌───────────────────────▼───────────────────────────────────┐
│ Serverless API (Cloudflare Workers / Fly.io)              │
│  - quota + Turnstile + rate limit                         │
│  - presigned upload → R2 (TTL 1h)                         │
└───────────────────────┬───────────────────────────────────┘
                        │
        ┌───────────────┴───────────────┐
        ▼                               ▼
┌───────────────┐               ┌───────────────┐
│ CPU inference │               │ GPU inference │
│ (Fly/Hetzner) │               │ (Modal/RunPod)│
│ BiRefNet INT8 │               │ Real-ESRGAN   │
│ Florence-2    │               │ (chỉ upscale) │
│ MI-GAN        │               │ on-demand     │
└───────────────┘               └───────────────┘
```

**Quyết định kiến trúc:**
- **CPU trước, GPU sau.** BiRefNet-lite INT8 trên 4 vCPU xử lý ~1.5–2 ảnh/s ⇒ một máy €8/tháng đủ cho vài nghìn job/ngày. GPU chỉ dùng cho upscale.
- **Không database.** Job state trong Redis (TTL) hoặc Durable Object. Không cần Postgres cho một dự án không có tài khoản.
- **Không lưu ảnh.** Object storage chỉ là bến trung chuyển, lifecycle rule xoá sau 1h.
- **Self-host = docker compose** gồm web + API + Redis. Không phụ thuộc dịch vụ độc quyền nào bắt buộc.

---

## 8. Yêu cầu phi chức năng

### 8.1. Hiệu năng
| Chỉ số | Mục tiêu |
| --- | --- |
| Tool cơ bản (local) | < 2s/ảnh, Lighthouse > 90 |
| AI local (BiRefNet-lite, laptop có WebGPU) | p95 < 4s/ảnh |
| AI local (MODNet, điện thoại tầm trung) | p95 < 8s/ảnh |
| AI server (CPU, 1 ảnh ≤ 4MP) | p95 < 6s |
| Upscale server | p95 < 25s/ảnh 4MP |
| Tải model lần đầu | < 30s trên 4G, có progress + huỷ |
| First load (không dùng AI) | JS ≤ 90KB gzip, LCP < 2.5s |

### 8.2. Tương thích
- Chrome/Edge 113+, Firefox, Safari (WebGPU bản mới; fallback WASM cho bản cũ).
- iOS: giới hạn canvas ~16.7MP; guard bắt buộc.
- **Fallback ladder:** WebGPU → WASM SIMD → WASM scalar → server (nếu còn quota) → báo không hỗ trợ.

### 8.3. Bảo mật
- Không có endpoint nhận ảnh không giới hạn; Turnstile + quota.
- Presigned URL TTL ≤ 15 phút; bucket không public.
- CSP: `script-src 'self' 'wasm-unsafe-eval'`; `connect-src` chỉ domain cần thiết.
- API key hash (chỉ hiện một lần).
- Không log nội dung ảnh/URL signed.

### 8.4. Quyền riêng tư & pháp lý
- **Không lưu ảnh** ⇒ giảm mạnh nghĩa vụ theo NĐ13/2023/NĐ-CP và GDPR. Vẫn cần chính sách nêu rõ: ảnh Vùng B tồn tại ≤ 60 phút, ai xử lý (nhà cung cấp hạ tầng), không huấn luyện.
- Telemetry **opt-in**, ẩn danh, không ảnh, không URL.
- Không có tài khoản ⇒ không có dữ liệu cá nhân để rò rỉ.

### 8.5. Khả năng tiếp cận
Bàn phím thay thế kéo-thả; contrast ≥ 4.5:1; `aria-live` cho tiến trình; không dark pattern.

---

## 9. Model stack & license (quyết định cốt lõi)

### 9.1. License dự án

**Đề xuất: MIT.**

| Phương án | Ưu | Nhược |
| --- | --- | --- |
| **MIT** (khuyến nghị) | Tối đa adoption; doanh nghiệp dùng được; đóng gói vào sản phẩm khác | Phải loại bỏ model non-commercial/AGPL khỏi dependency |
| AGPL-3.0 | Dùng được `@imgly/background-removal`; ép đóng góp ngược | Nhiều công ty cấm AGPL ⇒ giảm adoption mạnh |
| Apache-2.0 | Có patent grant, thân thiện doanh nghiệp | Tương tự MIT, thêm vài ràng buộc |

**Hệ quả:** chọn MIT ⇒ **cấm** model `non-commercial` và **cấm** thư viện AGPL trong production bundle. BiRefNet (MIT) vừa sạch pháp lý vừa cho chất lượng tốt hơn ISNet, nên không có lý do gì phải dùng `@imgly` (AGPL).

### 9.2. Danh sách model — toàn bộ OSI-approved

| Tác vụ | Model | License | Kích thước | Chạy ở |
| --- | --- | --- | --- | --- |
| Tách nền (chất lượng cao) | **BiRefNet-lite** | **MIT** | ~114MB FP16 / ~60MB INT8 | Browser WebGPU + server CPU |
| Tách nền (nhẹ, chân dung) | **MODNet** | **Apache-2.0** | ~26MB FP32 / ~7MB quantized | Browser (cả mobile) |
| Tách nền (siêu nhẹ) | **U²-Net-p** | **Apache-2.0** | ~4.7MB | Browser (thiết bị yếu) |
| Upscale | **Real-ESRGAN** x2/x4 (+ anime_6B) | **BSD-3-Clause** | ~64MB | Browser (WebGPU, ảnh nhỏ) + server GPU |
| Upscale (nhẹ) | **SwinIR-light / RealESR-general-x4v3** | **Apache-2.0 / BSD-3** | ~10–20MB | Browser |
| Inpainting | **MI-GAN** | **MIT** | nhẹ, thiết kế on-device | Browser |
| Phát hiện khuôn mặt | **MediaPipe Face / FaceMesh** | **Apache-2.0** | ~1MB | Browser |
| Saliency / chủ thể | **U²-Net**, **SAM 2.1 tiny** | **Apache-2.0** | ~4.7MB / ~40MB | Browser |
| Tách nền trời | **SkySeg** | **MIT** | nhỏ | Browser |
| OCR | **PaddleOCR** / **Tesseract** | **Apache-2.0** | 10–20MB | Browser (WASM) / server |
| Alt-text (VLM) | **Florence-2-base** (0.23B) | **MIT** | ~460MB FP16 / ~230MB INT8 | Server CPU |
| Alt-text (nhẹ hơn) | **Moondream2** (1.9B) | **Apache-2.0** | ~3.7GB FP16 | Server (GPU tuỳ chọn) |
| Nén / codec | **mozjpeg, libwebp, libavif, oxipng** (`@jsquash`) | **IJG/BSD/Apache/MIT** | 100–600KB | Browser |

### 9.3. Model bị loại (và lý do)

| Model | License | Lý do loại |
| --- | --- | --- |
| `@imgly/background-removal` | **AGPL-3.0** | Kéo cả dự án sang AGPL; dùng BiRefNet (MIT) tốt hơn |
| `briaai/RMBG-1.4` / 2.0 / 3.0 | **CC BY-NC** | Non-commercial — không phải open source |
| **LaMa** (weight) | Code Apache-2.0 nhưng **weight CC BY-NC-SA 4.0** | Thay bằng MI-GAN (MIT) |
| **CodeFormer** | **S-Lab 1.0 (non-commercial)** | Loại |
| **GFPGAN** | Apache-2.0 nhưng nhúng **StyleGAN2 (NVIDIA NC)** + DFDNet (CC BY-NC-SA) | Không sạch; loại trừ khi người dùng tự tải |
| **MAT** | CC BY-NC 4.0 | Loại |
| **Ultralytics YOLO** | **AGPL-3.0** | Chỉ dùng nếu chấp nhận AGPL; ưu tiên MediaPipe/Paddle |

### 9.4. Cơ chế enforce (quan trọng)

`models/registry.json` — mỗi model khai báo:

```json
{
  "id": "birefnet-lite",
  "license": "MIT",
  "osi_approved": true,
  "commercial_ok": true,
  "weights_url": "...",
  "sha256": "...",
  "size_mb": 60
}
```

CI chạy `scripts/check-licenses.ts`:
- Fail build nếu có model `osi_approved: false` trong danh sách production.
- Fail nếu thiếu `license` / `source_url`.
- Sinh tự động file `THIRD_PARTY_NOTICES.md`.

> Biến rủi ro pháp lý thành một bước CI. Đây là thứ các dự án open-source thường bỏ qua và phải sửa muộn.

---

## 10. Chi phí & tính bền vững (thay cho mô hình doanh thu)

### 10.1. Vì sao chi phí gần như bằng 0

| Thành phần | Chi phí |
| --- | --- |
| Hosting web tĩnh | Cloudflare Pages / GitHub Pages — **$0** |
| AI chạy trên máy người dùng | **$0** (dùng CPU/GPU của họ) |
| Lưu trữ | **$0** (không lưu ảnh) |
| Server fallback (CPU) | ~$8–20/tháng cho vài nghìn job/ngày |
| Server upscale (GPU on-demand) | $0 khi không ai dùng; ~$0.0006/ảnh |

**Kịch bản:** 10.000 người dùng/tháng, 75% tác vụ AI chạy local.
- 2.500 job server/tháng × ~$0.0005 = **~$1.25**
- 1 VPS CPU: **$8**
- **Tổng: dưới $10/tháng.**

Ngay cả khi 100% rơi vào server: 10.000 job × $0.0005 = $5 + VPS $8 = **$13**. Vẫn trong tầm một cá nhân duy trì.

### 10.2. Cơ chế bền vững

| Nguồn | Ghi chú |
| --- | --- |
| GitHub Sponsors / Open Collective | Minh bạch chi phí hằng tháng trong `README` |
| Tài trợ hạ tầng | Cloudflare (Pages/R2), Fly.io, Modal, Hugging Face đều có chương trình OSS |
| Self-host | Người dùng nặng tự chạy Docker ⇒ chi phí về phía họ |
| Giới hạn ngày | Chốt chặn cuối cùng chống abuse |

**Ngưỡng cảnh báo:** chi phí tháng > 80% ngân sách tài trợ ⇒ tự động hạ quota (env var) và thông báo.

### 10.3. Chống abuse (vì miễn phí nên đây là rủi ro số 1)

- Turnstile bắt buộc cho Vùng B khi chưa đăng nhập.
- Quota theo IP **và** theo tài khoản GitHub (chống đổi IP).
- Phát hiện pattern: cùng IP dùng nhiều account, request dồn dập, ảnh rác.
- Từ chối sớm: kiểm tra định dạng/kích thước **trước** khi tốn compute.
- Kill switch: `AI_SERVER_ENABLED=false` tắt toàn bộ Vùng B trong 1 phút nếu bị tấn công.

---

## 11. Lộ trình

| Phase | Nội dung | Thời lượng | Kết quả |
| --- | --- | --- | --- |
| **1 — MVP** | 4 tool client + batch 20 + ZIP + registry/CI license | 4–6 tuần | Ra mắt bản tĩnh, 0đ vận hành |
| **2 — AI local** | F14 perceptual, F15 ảnh thẻ (browser), F4 tách nền **local** (MODNet→BiRefNet), hạ tầng quota + Turnstile, F13 alt-text (server CPU) | 8 tuần | AI miễn phí, chi phí < $20/tháng |
| **3 — AI nâng cao** | F11 product enhancer, F9 smart crop, F12 auto blur, F8 eraser (MI-GAN), F7 upscale (WebGPU + server), F18 API, F19 batch lớn | 8–10 tuần | Bộ công cụ AI đầy đủ, chạy local |
| **4 — Cộng đồng** | Self-host 1 lệnh, plugin model registry, Brand Kit local, tài liệu đóng góp | liên tục | Dự án tự duy trì |

**Gate trước Phase 2:**
- [ ] `check-licenses` xanh (100% model OSI-approved).
- [ ] Đo thực tế: BiRefNet-lite INT8 chạy được trên 1 điện thoại tầm trung.
- [ ] Docker compose self-host chạy được trên máy 4GB RAM.
- [ ] Ngân sách hạ tầng được xác nhận (tài trợ hoặc cá nhân).

---

## 12. Rủi ro

| # | Rủi ro | Mức | Giảm thiểu |
| --- | --- | --- | --- |
| R1 | **Abuse server miễn phí** (bot farm, đổi IP) | **Cao** | Turnstile + quota IP/account + kill switch + từ chối sớm |
| R2 | Model nặng làm treo/kill tab trên mobile | **Cao** | Phân tầng model theo `deviceMemory`/WebGPU; MODNet cho mobile; guard 16.7MP; `bitmap.close()` |
| R3 | WebGPU không có / lỗi trên thiết bị cụ thể | Cao | Fallback ladder WebGPU → WASM SIMD → WASM → server → báo lỗi rõ |
| R4 | Vi phạm license do vô tình thêm model NC | Cao | `registry.json` + CI gate + `THIRD_PARTY_NOTICES.md` |
| R5 | Dung lượng model tải lần đầu (60MB) làm người dùng bỏ đi | Cao | Progress + huỷ; model nhỏ mặc định (MODNet 26MB); cache vĩnh viễn; hiển thị rõ "chỉ lần đầu" |
| R6 | Chất lượng model nhỏ không đủ tốt ⇒ người dùng thất vọng | TB | Cho chọn "chất lượng cao" (BiRefNet) vs "nhanh" (MODNet); so sánh trước/sau |
| R7 | Chi phí GPU upscale vượt kiểm soát | TB | Upscale ưu tiên WebGPU local; server chỉ 2 lượt/ngày; giới hạn ảnh ≤ 8MP |
| R8 | Bảo trì quá sức một người | **Cao** | Không DB, không auth phức tạp, không lưu ảnh; core nhỏ; tài liệu hoá; tìm co-maintainer sớm |
| R9 | Người dùng upload ảnh nhạy cảm lên server fallback | TB | Consent rõ, TTL 60 phút, không log, cảnh báo trong UI |
| R10 | Drift giữa bản hosted và self-host | TB | Cùng Docker image; hosted chỉ khác env var |

---

## 13. Câu hỏi cần chốt

1. **License dự án:** MIT (khuyến nghị) hay AGPL-3.0? → quyết định luôn danh sách model được phép.
2. **Hosted instance:** có vận hành bản công khai không, hay chỉ phát hành Docker? (Nếu chỉ Docker ⇒ không cần quota, không cần chống abuse, đơn giản hơn rất nhiều.)
3. **Hạn mức mặc định:** 5 lượt/ngày/IP cho server fallback có hợp lý? Cần đo sau 2 tuần.
4. **Model tách nền mặc định:** MODNet (26MB, nhanh, tốt cho người) hay BiRefNet (60MB, tốt cho sản phẩm)?
5. **Alt-text:** Florence-2-base (0.23B, MIT) chạy CPU ổn nhưng chất lượng tiếng Việt có thể yếu — có cần fine-tune nhỏ trên dữ liệu tiếng Việt không?
6. **Có cần tài khoản GitHub không**, hay quota thuần theo IP + Turnstile?
7. **Ảnh thẻ:** giữ trong core (miễn phí) hay tách thành plugin vì đòi hỏi cập nhật quy định thường xuyên?

---

## 14. Phụ lục — Ma trận tính năng

| ID | Tính năng | Chạy ở | Model | Phase | Hạn mức server |
| --- | --- | --- | --- | --- | --- |
| F1 | Nén ảnh | Local | mozjpeg | 1 | — |
| F2 | Đổi định dạng | Local | @jsquash | 1 | — |
| F3 | Resize & Crop | Local | @jsquash/resize | 1 | — |
| F4 | Xoá nền | **Local** (+server fallback) | BiRefNet / MODNet | 1→2 | 5/ngày |
| F5 | Universal Upload | Local | — | 1 | — |
| F6 | Batch + ZIP | Local | fflate | 1 | — |
| F7 | AI Upscale | Local (WebGPU) + server | Real-ESRGAN | 3 | 2/ngày |
| F8 | AI Eraser | Local | MI-GAN | 3 | — |
| F9 | Smart Crop | Local | MediaPipe + U²-Net | 3 | — |
| F10 | Background Replace | Local | BiRefNet + SkySeg | 3 | — |
| F11 | Product Enhancer | Local | BiRefNet + canvas | 3 | — |
| F12 | Auto Blur | Local | MediaPipe + PaddleOCR | 3 | — |
| F13 | Auto Alt-text | Server (CPU) / WebGPU | Florence-2-base | 2 | 20/ngày |
| F14 | Perceptual Compression | Local | mozjpeg + SSIM | 2 | — |
| F15 | Ảnh thẻ | **Local** | MODNet + FaceMesh | 2 | — |
| F16 | Hạn mức & chống abuse | Server | — | 2 | — |
| F17 | Async queue | Server | — | 3 | — |
| F18 | Public API | Server | — | 3 | 100 req/ngày |
| F19 | Batch lớn | Local | — | 3 | — |
| F20 | Ops dashboard | Server | — | 2 | — |

---

*Hết tài liệu. Bản kỹ thuật tương ứng sẽ được cập nhật trong `TECHNICAL_SOLUTION.md` v2 (WebGPU runtime, model registry, Docker self-host).*
