# Đề xuất tính năng mở rộng — Editor v2

**Trạng thái:** Đã chốt hướng — Đa năng thực dụng
**Mục đích:** thảo luận để chốt phạm vi v2 theo tiêu chí:
**đa năng · đầy đủ cho một editor · ưu tiên chạy trên trình duyệt · tốc độ nhanh.**

Tài liệu nền: [`PRD-editor-v2.md`](PRD-editor-v2.md).
Trạng thái triển khai v2.0: [`V2-STATUS.md`](V2-STATUS.md).

---

## 0. Quyết định đã chốt

| # | Quyết định |
|---|---|
| 1 | Hướng **Đa năng thực dụng** (A) |
| 2 | Photo Lab: **filter presets + auto-enhance + slider màu cơ bản**, chưa làm curves/HSL |
| 3 | Design: **shapes + nền + frame + text effects + sticker/icon pack + template social** |
| 4 | **Nén mục tiêu KB ở client**, có preview dung lượng |
| 5 | **Canvas 2D + OffscreenCanvas/Worker**; WebGL để v3 |

Hệ quả: v2 rộng hơn bản PRD nền, nhưng vẫn giữ nguyên tắc client-first và không
đụng tới curves/HSL/perspective — những phần cần WebGL hoặc thuật toán nặng.

---

## 1. Cách chấm điểm đề xuất

| Tiêu chí | Cách hiểu |
|---|---|
| **Client-first** | Chạy được trong trình duyệt, 0 lượt Cloudflare, ảnh không rời máy |
| **Tốc độ** | Preview phản hồi < 50ms; thao tác kéo/thả 60fps; commit nền bằng Worker |
| **Đa năng** | Phục vụ cả chỉnh ảnh, thiết kế xã hội, tài liệu, thương mại điện tử |
| **Đầy đủ editor** | Đủ 6 nhóm: biến đổi · chỉnh màu · bố cục · retouch · chú thích · xuất |
| **Không phình scope** | Ưu tiên tính năng dùng hằng ngày, không đua tính năng chuyên nghiệp hiếm dùng |

---

## 2. Khoảng trống hiện tại so với editor chuẩn

| Nhóm | Đã có | Còn thiếu |
|---|---|---|
| Biến đổi | Crop, resize, xoay/lật | Straighten, perspective, canvas mở rộng |
| Chỉnh màu | Brightness/contrast/saturation/gamma/sharpen (server) | Preview tức thời, filter presets, auto-enhance, temperature/tint, highlights/shadows |
| Bố cục | Text/logo overlay (đang làm) | Shapes, background, frames, border/shadow, stickers |
| Retouch | Xoá nền, inpaint, blur mặt/chữ | Che tay (redact), mosaic cọ, blur brush, red-eye |
| Chú thích | Text | Mũi tên, callout, đánh số bước, vẽ tay |
| Xuất | Format/quality, ZIP, PDF | Nén mục tiêu KB, preset xuất, batch có kiểm soát |
| Workflow | History (đang làm) | Preset pipeline, template, batch |

---

## 3. Danh sách đề xuất

**Công:** S = 1–3 ngày · M = 1 tuần · L = 2 tuần · XL = 3 tuần+

| # | Tính năng | Chạy | Giá trị | Công | Đề xuất |
|---|---|---|---|---|---|
| 1 | **Nén mục tiêu KB** (binary search `toBlob`) | Client | Cao | S | **v2.0** |
| 2 | **Live adjust** (sáng, tương phản, bão hoà, nhiệt độ, tint, highlights/shadows) | Client | Cao | M | **v2.0** |
| 3 | **Filter presets + auto-enhance** | Client | Cao | M | **v2.1** |
| 4 | **Che tay / mosaic / blur brush** | Client | Cao | M | **v2.0** |
| 5 | **Vẽ, mũi tên, callout, đánh số** | Client | Cao | M | **v2.1** |
| 6 | **Shapes** (chữ nhật, ellipse, line, arrow) | Client | Cao | M | **v2.1** |
| 7 | **Nền canvas** (màu, gradient, trong suốt) + mở rộng khung | Client | Cao | S | **v2.0** |
| 8 | **Frame / border / shadow / bo góc** | Client | Cao | S | **v2.1** |
| 9 | **Preset xã hội / ảnh thẻ / sàn TMĐT** | Client + Server | Cao | S | **v2.0** |
| 10 | **Straighten + perspective** | Client | TB | L | v2.2 |
| 11 | **Curves / HSL** | Client (WebGL) | TB | XL | v3 |
| 12 | **Histogram** | Client | TB | S | v2.2 |
| 13 | **QR code** | Client | TB | S | v2.2 |
| 14 | **Color picker / palette** | Client | TB | S | v2.2 |
| 15 | **Collage templates** | Client | TB | M | v2.2 |
| 16 | **Text effects** (outline, shadow, nền chữ, spacing) | Client | Cao | S | **v2.0** |
| 17 | **Red-eye** | Client | TB | S | v2.1 |
| 18 | **Batch preset + export có kiểm soát** | Client + Server | Cao | M | v2.2 |
| 19 | **Smart crop** (face/saliency có sẵn) | Client + Server | TB | M | v2.2 |
| 20 | **EXIF viewer** | Client | Thấp | S | v2.1 |

---

## 4. Chi tiết các đề xuất nên làm sớm

### 4.1 Nén mục tiêu KB — client

**Vì sao:** nhu cầu thực tế nhất (“ảnh dưới 200 KB để upload”). Trước đây đã bỏ vì
server tốn 5–7 transformation/ảnh; làm ở client thì **0 đồng**.

**Cách làm:**
- Binary search quality trong `canvas.toBlob` cho JPG/WebP.
- Preview dung lượng thật sau mỗi lần thử; hiện “−62% · 198 KB”.
- Cho target KB + sai số ±5%; nếu không đạt thì gợi ý giảm kích thước.
- Chạy trong Web Worker để không đơ UI.

**Rủi ro:** ảnh lớn encode nhiều lần có thể chậm; giới hạn 8–10 lần thử,
downscale preview, chỉ commit full-res một lần.

### 4.2 Live adjust + filter presets — client

**Vì sao:** chỉnh màu hiện phải gọi server mỗi lần, chậm và tốn lượt. Editor chuẩn
phải kéo slider là thấy ngay.

**Cách làm:**
- Preview bằng `ctx.filter` (GPU) hoặc CSS filter trên canvas; fallback pixel loop.
- Commit full-res trong Worker; lưu thành bước pipeline.
- Bộ preset: Trong trẻo, Ấm, Lạnh, Điện ảnh, Đen trắng, Cổ điển, Sắc nét.
- Auto-enhance: histogram stretch + cân bằng trắng nhẹ, có slider cường độ.

**Rủi ro:** `ctx.filter` khác nhau giữa trình duyệt; cần test Safari.
Curves/HSL để v3 vì cần WebGL để mượt.

### 4.3 Che tay / mosaic / redact — client

**Vì sao:** bảo mật thông tin là nhu cầu lớn (CCCD, hoá đơn, biển số). Đã có blur
mặt/chữ tự động; thêm **che tay** là hoàn thiện.

**Cách làm:**
- Dùng chung overlay model: rectangle, brush, mosaic, blur.
- Kéo vùng che; chọn màu đen/trắng/mosaic; độ dày cọ.
- Commit client, không rời máy.

### 4.4 Shapes + background + frame

**Vì sao:** để ảnh thành “thiết kế” cần khối hình, nền, viền. Đây là phần Canva
làm tốt và đều chạy client.

**Cách làm:**
- Shape cơ bản: chữ nhật, ellipse, đường, mũi tên; fill/stroke/radius/opacity.
- Background: màu, gradient 2 điểm, trong suốt; mở rộng canvas (pad).
- Frame: viền đều, viền kép, polaroid, bo góc, shadow.
- Tất cả là overlay vector, sửa lại được.

### 4.5 Preset pipeline

**Vì sao:** người dùng phổ thông không muốn tự ghép 5 bước. Preset biến editor
thành công cụ một cú bấm.

**Preset gợi ý:**
- “Ảnh Shopee”: xoá nền → nền trắng → vuông 1000 → nén < 500 KB.
- “Ảnh thẻ”: tách nền → nền màu → crop 3×4 → khổ in.
- “Story”: crop 9:16 → filter → chữ tiêu đề.
- “Ảnh web”: resize 1600 → WebP 80 → < 300 KB.
- “Tài liệu”: straighten → tăng tương phản → PDF.

Preset chỉ là **cấu hình pipeline**, không phải engine mới. Có thể lưu preset
cá nhân vào localStorage.

### 4.6 Straighten + perspective — v2.2

**Vì sao:** ảnh chụp nghiêng, ảnh kiến trúc, ảnh giấy tờ rất phổ biến.

**Cách làm:** kéo đường thẳng để xoay; 4 điểm perspective; commit client.
Công L, nên để sau khi nền tảng ổn định.

### 4.7 Sticker + template social — v2.1

**Vì sao:** người dùng phổ thông muốn ảnh “đẹp ngay” mà không biết thiết kế.
Sticker và template là phần giúp editor giống Canva nhất.

**Nguồn asset (quan trọng cho MIT/OFL):**
- **Sticker dạng icon**: dùng Lucide (ISC) đã có sẵn trong dự án, render SVG theo
  màu/kích thước; thêm badge chữ “SALE”, “NEW”, “HOT” vẽ bằng shape + text.
- **Không dùng emoji hệ thống** làm sticker chính vì render khác nhau giữa
  Windows/macOS/Android.
- **Template** là file JSON nội bộ: kích thước, nền, các text/shape placeholder;
  không nhúng ảnh stock bên thứ ba.
- Nếu sau này thêm sticker pack ngoài, phải có giấy phép tương thích MIT và ghi
  vào `THIRD_PARTY_NOTICES.md`.

**Template gợi ý (8–12 mẫu):**
Story 9:16 · Post 1:1 · Ảnh bán hàng · Quote · Sale badge · Trước/Sau ·
Collage 2/3/4 ảnh · Ảnh thẻ · Thumbnail YouTube.

**Cách làm:** template = preset overlay + canvas size; mở ra là có sẵn layer
chữ/shape, người dùng chỉ sửa nội dung. Không cần engine mới.

---

## 5. Ba hướng chiến lược

### Hướng A — Đa năng thực dụng (khuyến nghị)

Hoàn thiện nền tảng PRD + nhóm tính năng dùng hằng ngày:
**nén KB · live adjust cơ bản · che tay · shapes/nền/frame · preset · text effects.**

- Mạnh: phục vụ đúng đa số người dùng, client-first, ít rủi ro.
- Yếu: chưa phải “Photo Pro”; curves/perspective để sau.
- Thời gian: ~6–8 tuần cho v2.0 + v2.1.

### Hướng B — Creator Studio

Tập trung thiết kế: shapes, sticker, icon pack, template social, QR, text art.

- Mạnh: khác biệt, hấp dẫn người làm nội dung.
- Yếu: đụng Canva; cần nhiều asset/UI; ít giá trị cho ảnh tài liệu/TMĐT.
- Thời gian: 8–10 tuần.

### Hướng C — Photo Pro

Tập trung chỉnh ảnh: curves, HSL, straighten, perspective, WebGL, histogram.

- Mạnh: thuyết phục người dùng nâng cao.
- Yếu: scope lớn, dễ chậm mobile, ít người dùng hằng ngày.
- Thời gian: 10–12 tuần.

**Đã chọn: Hướng A — Đa năng thực dụng.** Lý do: đúng tiêu chí
“đa năng, đầy đủ, client-first, nhanh”, vẫn giữ sản phẩm nhẹ và dễ ship.
Hướng B/C để mở sau khi nền tảng ổn định.

---

## 6. Gói v2 đề xuất

### v2.0 — Nền tảng + quick wins (2–3 tuần)

- PRD Phase 0–1: active image, preview-first, document, history, download.
- Nén mục tiêu KB (client).
- Live adjust cơ bản (client).
- Che tay / mosaic / blur brush.
- Nền canvas + mở rộng khung.
- Text effects cơ bản.
- 3–5 preset pipeline.

### v2.1 — Trực quan + thiết kế (4–5 tuần)

- PRD Phase 2–3: crop trực tiếp, overlay, layer list, text/logo.
- Filter presets + auto-enhance.
- Shapes + frame/border/shadow.
- Vẽ/mũi tên/callout/đánh số.
- **Sticker/icon pack (Lucide) + 8–12 template social.**
- Red-eye, EXIF viewer.

### v2.2 — Chuyên sâu có kiểm soát (3–4 tuần)

- Layer nâng cao: rename, multi-select, blend mode, layer style.
- **Right-click context menu** cho filmstrip, canvas, layer, group, history.
- Tool client xử lý đúng layer đang chọn (compose preview theo document).
- Straighten + perspective.
- Histogram, color picker/palette, QR.
- Collage templates, batch preset, smart crop.

Chi tiết: [`V2.2-PROPOSALS.md`](V2.2-PROPOSALS.md).

### v3 — Photo Pro

- Curves/HSL + WebGL renderer.
- Sticker pack mở rộng, template marketplace.
- Batch nâng cao, plugin.

**Tổng v2.0 + v2.1 + v2.2:** khoảng 9–12 tuần. Có thể ship v2.0 trước để dùng
ngay, rồi bổ sung v2.1/v2.2.

---

## 7. Chốt phạm vi

| Hạng mục | Quyết định |
|---|---|
| Hướng | Đa năng thực dụng |
| Photo | Presets + auto-enhance + slider màu cơ bản |
| Design | Shapes/nền/frame/text effects + sticker/icon + template social |
| Nén KB | Có, client, preview dung lượng |
| Kỹ thuật | Canvas 2D + Worker; WebGL v3 |
| Mobile | Responsive, touch đủ dùng; chưa tối ưu riêng cho mobile |

**Ưu tiên triển khai:** v2.0 trước (nền tảng + quick wins), sau đó v2.1
(trực quan + thiết kế), cuối cùng v2.2 (chuyên sâu).
