# Nghiên cứu tích hợp công cụ ngoài Cloudflare
## Quick Image Tools — Phase 3 (Research)

**Trạng thái:** Nghiên cứu — chưa triển khai
**Ngày:** 12/2026
**Bối cảnh:** hệ thống đang chạy public, miễn phí, 13 tool, hạn mức 20 lượt/ngày toàn server, Workers **Free plan**.

---

## 1. Ràng buộc hiện tại (quyết định mọi lựa chọn)

| Ràng buộc | Giá trị | Hệ quả |
| --- | --- | --- |
| Ngân sách | **$0** | Không thể dùng API trả tiền ở mức mặc định |
| Workers | **Free plan** | 10ms CPU/request, 100k request/ngày |
| Images | 5.000 transformation/tháng | Đã dùng ~600/tháng ở mức 20/ngày |
| Người dùng | Công khai, không đăng nhập | Không thể tin ai, phải chống abuse |
| Dữ liệu | Ảnh xoá sau 24h | Gửi ảnh sang bên thứ ba cần cân nhắc |
| Vận hành | 1 người | Mỗi phụ thuộc mới là một thứ có thể hỏng |

> **Nguyên tắc đề xuất:** mọi thứ chạy được trên máy người dùng thì **không** gọi API ngoài. Chỉ dùng dịch vụ ngoài khi không còn cách nào khác.

---

## 2. Bốn hướng tích hợp

### H1 — Thư viện chạy trong trình duyệt (WASM / WebGPU)

Tải thư viện và model về máy người dùng, xử lý tại chỗ.

| Ưu | Nhược |
| --- | --- |
| **0đ**, không giới hạn lượt | Tải model lần đầu (5–120MB) |
| Ảnh **không rời máy** — giữ nguyên cam kết | Máy yếu chạy chậm |
| Không phụ thuộc dịch vụ, không downtime | Cần WebGPU cho model lớn |
| Không cần API key | Bundle size tăng |

**Phù hợp nhất với dự án này.** Đây là hướng tôi khuyến nghị ưu tiên.

### H2 — API miễn phí có quota

Dùng hạn mức miễn phí của nhà cung cấp lớn (Google, OCR.space…).

| Ưu | Nhược |
| --- | --- |
| Chất lượng model lớn, không cần tải | Ảnh **rời máy** sang bên thứ ba |
| Không tốn tiền trong hạn mức | Hạn mức thay đổi bất ngờ, có thể siết về 0 |
| | Free tier thường **dùng dữ liệu để cải thiện sản phẩm** |
| | Phải giữ API key ở Worker, chống abuse |

### H3 — API trả theo lượt (GPU dùng chung)

fal.ai, Replicate, RunPod — trả tiền mỗi ảnh.

| Ưu | Nhược |
| --- | --- |
| Model tốt nhất, không cần hạ tầng | **Tốn tiền thật**: $0.035–0.08/ảnh |
| Không cần GPU riêng | Ảnh rời máy |
| | Với 20 lượt/ngày sẽ thành **$20–45/tháng** |

### H4 — Nền tảng transformation thay/bổ sung Images

Cloudinary, ImageKit, Uploadcare.

| Ưu | Nhược |
| --- | --- |
| Nhiều tính năng hơn Images | **Không cần** — Images đã đủ và đang miễn phí |
| Có AI add-on | Thêm một hệ thống song song phải bảo trì |

**Kết luận:** H4 không đáng. Đang có 5.000 transformation/tháng miễn phí; chuyển sang nền tảng khác chỉ để có thêm vài tính năng là đánh đổi tồi.

---

## 3. So sánh bốn hướng

| Tiêu chí | H1 Client-side | H2 Free API | H3 Trả phí | H4 Nền tảng khác |
| --- | --- | --- | --- | --- |
| Chi phí | $0 | $0 (trong hạn mức) | $0.035–0.08/ảnh | $0–25/tháng |
| Ảnh rời máy | ❌ Không | ✅ Có | ✅ Có | ✅ Có |
| Giới hạn lượt | Không | Có, thay đổi | Chỉ do tiền | Theo gói |
| Độ phức tạp | Trung bình | Thấp | Thấp | Cao (thay kiến trúc) |
| Rủi ro vendor | Không | Trung bình | Trung bình | Cao |
| Phù hợp dự án | **Cao** | Trung bình | Thấp | Rất thấp |

---

## 4. Ứng viên cụ thể theo tính năng còn thiếu

### 4.1. Auto-blur khuôn mặt — **giải được hoàn toàn, 0đ**

Đây là phát hiện quan trọng nhất của đợt nghiên cứu này.

Trước đây tôi kết luận auto-blur cần Cloudflare Containers vì cần bounding box. **Sai.** MediaPipe Face Detector chạy trong trình duyệt và **trả về bounding box + 6 keypoint + confidence** cho từng khuôn mặt.

| | Chi tiết |
| --- | --- |
| Thư viện | `@mediapipe/tasks-vision` (Apache-2.0) |
| Model | BlazeFace short-range (~1MB) |
| Chạy ở | Trình duyệt, CPU, không cần WebGPU |
| Chi phí | **0đ, không giới hạn** |
| Ảnh rời máy | Không |

**Cách làm:** phát hiện mặt → vẽ overlay cho người dùng duyệt → làm mờ bằng canvas → tải về. Toàn bộ ở client.

Đánh giá: **nên làm, độ ưu tiên cao.** Giải quyết một tính năng từng bị coi là bất khả thi mà không tốn gì.

### 4.2. Xoá vật thể (inpainting) — hai đường, cần thử

| Đường | Chi tiết | Chi phí |
| --- | --- | --- |
| **A. Client-side** | MI-GAN ONNX qua `onnxruntime-web`, ~35MB | **0đ** |
| **B. fal.ai** | `inpainting` ~**$0.035/ảnh** | 3 ảnh/ngày ≈ $3.15/tháng |

Đường A giữ được cam kết riêng tư và $0, nhưng cần kiểm chứng: model có chạy ổn trong trình duyệt không, chất lượng có chấp nhận được không, thời gian xử lý bao lâu.

**Đề xuất:** làm spike 1–2 ngày cho đường A. Chỉ khi thất bại mới cân nhắc B.

Nếu chọn B, **bắt buộc** phải có bộ đếm riêng: `DAILY_LIMIT_INPAINT=3`, vì 20 lượt/ngày × $0.035 = **$21/tháng** — vượt toàn bộ ngân sách hiện tại.

### 4.3. Alt-text / SEO metadata — ba lựa chọn, có đánh đổi

| Lựa chọn | Chất lượng | Chi phí | Quyền riêng tư |
| --- | --- | --- | --- |
| Workers AI (đã có binding) | Trung bình | 10.000 neuron/ngày ≈ 20 ảnh | Ảnh rời máy (Cloudflare) |
| **Gemini API free tier** | Cao | $0 trong hạn mức | Ảnh rời máy; **free tier có thể dùng dữ liệu để cải thiện sản phẩm** |
| Transformers.js + VLM nhỏ | Thấp–trung bình | 0đ | Ảnh không rời máy, nhưng model 0.2–2B tải rất nặng |

⚠️ **Hạn mức Gemini free tier không ổn định.** Nguồn công bố trong 2026 dao động từ **20 request/ngày** đến **1.000 request/ngày** tuỳ model và tuỳ thời điểm. Không thể thiết kế dựa vào con số này — phải kiểm tra lại tại thời điểm triển khai và luôn có fallback.

**Đề xuất:** dùng **Workers AI** trước (đã có sẵn binding, quota đã biết), chỉ chuyển sang Gemini nếu chất lượng tiếng Việt không đạt.

### 4.4. OCR — 0đ, giải được

`Tesseract.js` chạy WASM trong trình duyệt, có gói tiếng Việt (`vie`).

| | Chi tiết |
| --- | --- |
| Chi phí | **0đ** |
| Ảnh rời máy | Không |
| Kích thước | ~5MB (core + traineddata `vie`) |
| Tốc độ | 1–3s cho ảnh 1000px |

**Ứng dụng:** trích xuất chữ từ ảnh chụp hoá đơn, giấy tờ, ảnh chụp màn hình. Cũng là nền cho tính năng "làm mờ chữ nhạy cảm" (kết hợp với MediaPipe).

**Đánh giá:** nên làm, độ ưu tiên trung bình.

### 4.5. Upscale — phần lớn đã có, ngoài ra không cần

Cloudflare đã cho `upscale=generate` (ESRGAN) miễn phí trong 5.000 transformation. Chỉ khi cần **>4×** hoặc chất lượng cao hơn mới phải ra ngoài:

| Dịch vụ | Giá | Ghi chú |
| --- | --- | --- |
| fal.ai upscale | $0.06–0.08/ảnh | Chất lượng cao hơn, có model chuyên |
| Replicate | ~$0.002–0.04/ảnh | Rẻ hơn nhưng cold start |

**Đánh giá:** **không nên làm.** Lợi ích nhỏ so với chi phí và độ phức tạp.

### 4.6. Tách nền — đã có, không cần thay

`segment=foreground` (BiRefNet) miễn phí trong transformation. remove.bg chỉ cho **50 lần/tháng** ở bản preview, sau đó **$0.20/credit** — đắt hơn 40 lần so với hiện tại, và có tín hiệu nhà cung cấp đang thay đổi (chuyển về Canva).

**Đánh giá:** không thay.

### 4.7. Codec còn thiếu (BMP / ICO / TIFF) — 0đ

Cloudflare Images không xuất BMP/ICO/TIFF. Có thể bù hoàn toàn ở client:

| Định dạng | Cách làm | Chi phí |
| --- | --- | --- |
| ICO | Đóng gói PNG vào container ICO (16/32/48/256) | 0đ, ~40 dòng |
| BMP | Ghi BMP 24-bit từ canvas | 0đ, ~30 dòng |
| TIFF | `utif.js` (MIT) | 0đ |

**Đánh giá:** nên làm nếu có nhu cầu — rất rẻ.

### 4.8. Phục hồi khuôn mặt cũ — **không nên**

CodeFormer (S-Lab, non-commercial) và GFPGAN (Apache nhưng nhúng StyleGAN2 của NVIDIA, non-commercial) đều **không dùng thương mại được**, và dự án đang là MIT. Bỏ qua.

### 4.9. Nền tảng ảnh thương mại điện tử (Photoroom, Pixelcut)

Có API chuyên cho ảnh sản phẩm (nền trắng, bóng đổ, model AI). Nhưng đều trả phí theo ảnh và ảnh rời máy. Hiện `segment` + `fit=pad` đã đáp ứng 80% nhu cầu.

**Đánh giá:** chỉ cân nhắc nếu có nhu cầu "ảnh sản phẩm có người mẫu" — vượt phạm vi hiện tại.

---

## 5. Chi phí nếu dùng API ngoài

Giả định giữ hạn mức 20 lượt/ngày và thêm tool trả phí:

| Kịch bản | Chi phí/tháng |
| --- | --- |
| Chỉ H1 (client-side) | **$0** |
| Inpainting qua fal, 3 ảnh/ngày | $3.15 |
| Inpainting qua fal, 20 ảnh/ngày | **$21.00** |
| Upscale ngoài, 3 ảnh/ngày | $5.40–7.20 |
| Gemini/Workers AI alt-text | $0 (trong hạn mức) |

**Kết luận:** mọi tool trả phí phải có **bộ đếm riêng, mặc định rất thấp (1–3/ngày)**, và phải có công tắc tắt (`FEATURE_ENABLED=false`) để không cháy ngân sách khi bị lạm dụng.

---

## 6. Kiến trúc nếu có API ngoài

### 6.1. Không bao giờ gọi trực tiếp từ trình duyệt

API key đặt trong bundle là key công khai. Mọi lời gọi phải đi qua Worker:

```
Trình duyệt → Worker (/api/jobs) → [kiểm quota riêng] → API ngoài
                                  → lưu kết quả R2 → trả về
```

### 6.2. Cân nhắc Cloudflare AI Gateway

AI Gateway có thể đứng trước Replicate/fal/Gemini để có:
- **Cache** kết quả trùng
- **Rate limit** theo key
- **Retry + fallback** giữa provider
- **Log/analytics** mà không lộ key

Đây là cách gọn nhất để thêm provider ngoài mà vẫn giữ một điểm kiểm soát. Nhưng nó thêm một lớp cấu hình — chỉ đáng khi có **từ 2 provider trở lên**.

### 6.3. Hạn mức phải tách theo nhóm

Hiện tại một bộ đếm `daily_counter` cho toàn bộ. Khi có tool trả phí, phải tách:

| Nhóm | Giới hạn đề xuất | Lý do |
| --- | --- | --- |
| `core` (Images) | 20/ngày | Trong hạn mức 5.000/tháng |
| `paid` (fal/Replicate) | **3/ngày** | Giữ dưới $4/tháng |
| `ai-free` (Workers AI) | 20/ngày | Giữ dưới 10.000 neuron |

---

## 7. Rủi ro cần cân nhắc trước khi tích hợp

| # | Rủi ro | Mức | Giảm thiểu |
| --- | --- | --- | --- |
| R1 | **Chi phí vượt kiểm soát** do abuse | Cao | Quota riêng rất thấp + công tắc tắt + cảnh báo |
| R2 | **Ảnh rời máy** sang bên thứ ba | Cao | Chỉ dùng khi người dùng chủ động chọn; nêu rõ trong UI |
| R3 | Free tier bị siết hoặc biến mất | Cao | Luôn có fallback; không thiết kế phụ thuộc một provider |
| R4 | **API key rò rỉ** | Cao | Chỉ ở Worker secret; không bao giờ trong bundle |
| R5 | License model không thương mại | Trung bình | `registry.json` + CI check (đã có) |
| R6 | Vendor ngừng dịch vụ (remove.bg → Canva) | Trung bình | Ưu tiên giải pháp client-side |
| R7 | Độ trễ tăng do cold start | Trung bình | Chỉ dùng cho tool không cần tức thời |
| R8 | Người dùng mất tin vì "ảnh bị gửi đi" | Trung bình | Nhãn rõ ràng; mặc định vẫn là local |

---

## 8. Đề xuất thứ tự

### Nên làm ngay (0đ, giá trị cao)

| # | Việc | Hướng | Công sức |
| --- | --- | --- | --- |
| 1 | **Làm mờ khuôn mặt** bằng MediaPipe | H1 | 2–3 ngày |
| 2 | **OCR trích chữ** bằng Tesseract.js | H1 | 1–2 ngày |
| 3 | **Xuất ICO / BMP** ở client | H1 | 1 ngày |
| 4 | Ghép ảnh (collage) / tách lưới Instagram | H1 | 2 ngày |

### Cần spike trước khi quyết

| # | Việc | Câu hỏi cần trả lời |
| --- | --- | --- |
| 5 | **Xoá vật thể ở client** (MI-GAN ONNX) | Chạy được không? Chất lượng? Bao nhiêu giây? |
| 6 | **Alt-text** bằng Workers AI | Chất lượng tiếng Việt có chấp nhận được? |

### Không nên làm

| Việc | Lý do |
| --- | --- |
| Thay Cloudflare Images bằng Cloudinary/ImageKit | Đang miễn phí, đủ dùng |
| Upscale qua fal/Replicate | Images đã có, chênh lệch không đáng |
| remove.bg | Đắt hơn 40×, vendor đang thay đổi |
| Phục hồi khuôn mặt | License non-commercial |
| Photoroom/Pixelcut | Vượt phạm vi, tốn phí |

---

## 9. Câu hỏi cần chốt

1. **Có chấp nhận ảnh rời máy sang bên thứ ba** cho một số tool (đánh dấu rõ), hay giữ tuyệt đối "không rời máy"?
2. **Ngân sách tối đa/tháng** cho API ngoài là bao nhiêu? ($0 / $5 / $20)
3. **Ưu tiên tính năng nào**: làm mờ khuôn mặt, OCR, hay xoá vật thể?
4. Nếu làm xoá vật thể: **chấp nhận thử client-side trước** (0đ, chất lượng chưa chắc) hay đi thẳng API trả phí?
5. Có cần **AI Gateway** không, hay gọi trực tiếp từ Worker là đủ?

---

## 10. Tóm tắt một câu

Phần lớn tính năng còn thiếu **không cần nền tảng ngoài** — MediaPipe, Tesseract.js và ONNX Runtime Web đã đủ, miễn phí và giữ được cam kết riêng tư. Chỉ nên cân nhắc dịch vụ trả phí cho **xoá vật thể**, và chỉ khi phương án client-side thất bại.

---

## 11. Kết quả kiểm chứng (đã triển khai và test thật)

Cả 6 tool client-side đã dựng xong và kiểm chứng bằng Playwright trên production:

| Tool | Kết quả | Ghi chú |
| --- | --- | --- |
| Xuất ICO | ✅ PASS | 46.046 bytes, magic `00 00 01 00` đúng |
| Tách lưới | ✅ PASS | ZIP 2.579 bytes, 9 ô |
| Ghép ảnh | ✅ PASS | 32.759 bytes |
| Làm mờ khuôn mặt | ✅ PASS | MediaPipe load được; ảnh test là gradient nên 0 mặt |
| OCR | ✅ PASS | Trích đúng `"HELLO 123"` |
| **Xoá vật thể** | ✅ PASS | 9–11 giây, output `[1,3,512,512] uint8` |

### Điều chỉnh so với dự đoán ban đầu

| Dự đoán | Thực tế |
| --- | --- |
| MI-GAN "cần spike, chưa chắc chạy" | **Chạy được ngay**, chỉ cần biết model nhận **uint8**, không phải float32 |
| onnxruntime-web bundle được | **Không** — kéo theo wasm 29,5 MB, vượt giới hạn 25 MiB/asset của Workers → phải tải ORT từ CDN |
| OCR ~1–3 giây | Chậm hơn (tải ~10 MB dữ liệu ngôn ngữ lần đầu), sau đó cache |
| Auto-blur cần Container | **Sai** — MediaPipe giải quyết hoàn toàn ở client |

### Giới hạn của bản thử nghiệm

- **Inpainting luôn xuất 512×512**, không giữ kích thước gốc (model có input động nhưng chất lượng đảm bảo ở 512).
- Inpainting cần tải **27 MB** mỗi lần dùng máy mới — chưa cache vào IndexedDB.
- OCR chất lượng phụ thuộc ảnh; ảnh nghiêng/mờ cho kết quả kém.
- Làm mờ khuôn mặt chỉ phát hiện mặt **nhìn thẳng, rõ** (BlazeFace short-range).

### Kết luận cập nhật

**Không cần API trả phí nào.** Toàn bộ 6 tính năng chạy với **$0** và ảnh **không rời máy**. Ngân sách $5/tháng vẫn chưa dùng đến.
