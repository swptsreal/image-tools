# Image Tools

Công cụ xử lý ảnh **công khai, miễn phí, không cần đăng nhập**, chạy trên
**Cloudflare Workers + Images + D1 + R2**.

Giới hạn mềm **100 lượt/ngày cho toàn server** (đặt lại 00:00 UTC) — đủ để test.
Đổi bằng biến `DAILY_LIMIT`, đặt `0` để bỏ giới hạn.

---

## Tính năng

| Công cụ                    | Cơ chế                                                                                                   |
| -------------------------- | -------------------------------------------------------------------------------------------------------- |
| Nén ảnh                    | Cloudflare Images (`quality`, `format`)                                                                  |
| **Nén theo KB**            | Binary search trên trình duyệt, preview dung lượng — 0đ                                                  |
| Đổi định dạng              | JPG / PNG / WebP / AVIF, hỗ trợ HEIC đầu vào                                                             |
| **Transform (3 tab)**      | Gộp 3 tab trên thanh nhanh: **Resize** (`width`, `height`, `fit`), **Ảnh thẻ** (`Cắt AI` + `Cắt nhanh` kèm khổ in PDF), và **Ảnh sản phẩm** (nền trắng 1:1 chuẩn Shopee/Lazada/Tiki/TikTok) |
| Crop                       | `fit=crop` + `gravity` (auto/face/center)                                                                |
| Xoay & lật                 | `rotate` + `flip`                                                                                        |
| Cắt viền trắng             | `trim=mode:color`                                                                                        |
| **Chỉnh màu & filter**     | Slider + preset + auto-enhance + **Histogram RGB/Luma** + **Bảng màu chủ đạo** chạy trên trình duyệt — 0đ |
| **Cắt, Nắn thẳng & Phối cảnh** | 3 tab trong `Cắt ảnh`: Cắt khung tự do/tỉ lệ, **Nắn thẳng** (`-45°…+45°`, kéo đường chân trời, auto-crop), **Phối cảnh 4 góc** (Homography) — 0đ |
| Xoá & thay nền             | 2 tab trong `Xoá nền`: **Xoá nền** (`segment=foreground` BiRefNet, mask không phá huỷ) và **Thay nền (v2.6)** (Màu, Gradient, Bokeh từ nền gốc, 6 mẫu Studio, Ảnh nền, Nền AI BYOK + Feather/Defringe/Drop shadow) |
| **Tăng độ nét AI**         | `fit.upscale=generate` (ESRGAN của Cloudflare)                                                           |
| **Chân dung (3 tab)**      | Gộp 3 tab trên rail: **Retouch** (mịn da bảo toàn cạnh, sáng mặt/mắt, trắng răng, xoá mắt đỏ, bokeh), **Vá mụn** (Spot Healing `J` lưu layer `Retouch`), **Mờ mặt** (MediaPipe Face Blur + OCR blur) — 0đ |
| **Tiện ích (6 tab)**       | Gộp 6 tab trên rail: **Ảnh → PDF** (`pdf-lib`), **Trích chữ OCR** (Tesseract tiếng Việt), **ICO / BMP**, **Tách lưới** (ZIP), **Ghép ảnh**, và **Nền & khung** (lề/tỉ lệ/viền/bóng đổ) — 0đ |
| **Edit** (mặc định)        | Chữ, logo, sticker, **Mã QR** (sửa lại được + tải PNG/SVG), **Hút màu (`I`) & Bảng màu**, 4 loại bút (cọ/mực/dạ/chì), Tẩy, **Generative Fill theo vùng chọn**, 9 hình dựng sẵn, template — kéo trực tiếp trên canvas, 0đ |
| **Trợ lý AI (BYOK)**       | Gọi trực tiếp Google Gemini API từ trình duyệt (key mã hoá passphrase): planner `gemini-3.5-flash-lite` + sửa ảnh `2.5`/`3.1` + **51 tool** thao tác editor (v2.4: vùng chọn, mask, adjustment, style, typography, guide…; v2.5: trang, mẫu, brand, magic resize, CSV, SVG, chữ cong; v2.6: generative fill, thay nền, spot heal, retouch chân dung, batch recipe) |
| **Layer ảnh**              | Kéo ảnh từ filmstrip vào canvas; di chuyển, resize, độ mờ riêng từng layer — 0đ                          |
| **Chuột phải**             | Context menu layer/group/filmstrip/canvas/history: multi-select, opacity, export layer, truncate history |
| **Layer style**            | Blend mode 8 chế độ, text outline, bóng đổ/viền ảnh, bóng shape, xoay tự do                              |
| **Smart guides**           | Snap cạnh + tâm canvas/layer, tắt bằng Ctrl/Cmd+;                                                        |
| **Vùng chọn & fill (v2.4)** | Marquee / ellipse / lasso / magic wand, add / subtract / intersect, feather, fill màu đặc hoặc gradient, copy / cut / paste vùng chọn, xoá tạo layer mask - 0đ |
| **Layer mask & clipping (v2.4)** | Layer mask không phá huỷ từ vùng chọn, mask brush trắng / tẩy, bật / tắt / xoá mask, clipping mask theo alpha layer dưới - 0đ |
| **Adjustment layer & LUT (v2.4)** | Nằm trong công cụ **Chỉnh màu & filter → tab Lớp điều chỉnh**: Curves, Levels, HSL, preset màu (built-in + tự lưu), import LUT `.cube` ≤2MB, áp lên layer bên dưới / trong group - 0đ |
| **Chỉnh màu 2 tab (v2.4)** | Tab **Bộ lọc** (slider, preset, histogram, palette) và tab **Lớp điều chỉnh** gọn (Curves/Levels/HSL/LUT, preset trong select, danh sách lớp + trình sửa, tối ưu kéo slider mượt) - 0đ |
| **Edit inspector 4 tab (v2.4)** | **Vẽ** (bút, màu nét, độ dày/mờ, hình dạng, sticker, bảng màu), **Thêm** (chữ, logo, QR, template, thước/lưới/guide), **Lớp** (mask, layer nâng cao, thuộc tính layer theo loại), **Hiệu ứng** (layer style) — gọn, không thanh dài - 0đ |
| **Layer style & nâng cao (v2.4)** | Stroke, drop shadow, glow, gradient overlay; copy / paste layer style; merge down, lock alpha, fill opacity, color tag - 0đ |
| **Typography nâng cao (v2.4)** | Font self-host / Google lazy / tải lên (Blob Store), weight, giãn cách chữ, line-height, khung wrap, auto-fit, căn lề - 0đ |
| **Thước, guide & lưới (v2.4)** | Ruler px ngang / dọc, kéo guide từ thước, grid + cỡ ô, snap layer vào guide / grid, lưu theo document qua F5 - 0đ |
| **Hình dạng nâng cao (v2.4)** | Gradient nền, nét đứt (dash), line cap / join cho shape - 0đ |
| **Multi-page / Artboard (v2.5)** | Nhiều trang trong một thiết kế (chỉ tài liệu tạo từ Thiết kế mới/mẫu mới hiện PageBar), PageBar nổi trong canvas (không đổi layout), thêm/nhân bản/đổi tên/đổi thứ tự/xoá trang, undo + F5, shortcut `Alt+PageUp/Down` - 0đ |
| **Template Gallery (v2.5)** | 24 mẫu built-in theo 6 danh mục + tìm kiếm không dấu + preview; lưu thiết kế thành mẫu “Của tôi”; xuất/nhập `.itdesign` (ZIP JSON + assets) cho thiết kế và mẫu - 0đ |
| **Brand Kit (v2.5)** | Bộ màu, font, logo local (IndexedDB `image-tools-library`); áp nhanh vào text/shape/QR qua swatch trong inspector, chèn logo layer - 0đ |
| **Magic Resize (v2.5)** | Đổi kích thước trang/tất cả trang với bố cục thông minh (neo 3×3), scale đều hoặc kéo giãn; nền cover/contain/stretch + màu tô; preview + undo; transform mask/guide/style - 0đ |
| **Data Merge / CSV (v2.5)** | Trộn CSV (BOM, `;`/`,`/Tab, quote, newline) vào placeholder `{{Tên cột}}` tạo thiết kế nhiều trang mới, giữ template gốc; xuất ZIP ảnh / PDF nhiều trang - 0đ |
| **SVG & tài nguyên (v2.5)** | Nhập SVG sanitize (chặn script/event/URL ngoài) thành layer ảnh + giữ nguồn vector; xuất SVG vector cho text/shape hoặc fallback raster cho layer phức tạp; thư viện 50 tài nguyên icon/trang trí/khung/nền + upload “Của tôi” - 0đ |
| **Chữ trên đường cong (v2.5)** | Text path cung tròn / vòng tròn / đường cong (bán kính, góc, độ cong, offset, lật hướng) trong tab Lớp; preview/export/F5/undo thống nhất - 0đ |
| **Preset xuất theo kênh (v2.5)** | Instagram, TikTok, YouTube, Facebook, Shopee/Lazada, avatar, in A4 300 DPI kèm bleed 0/3mm; PDF nhiều trang (pdf-lib), ZIP ảnh, tuỳ chỉnh kích thước/quality, tuỳ chọn áp kích thước vào thiết kế - 0đ (trừ AVIF chủ động) |
| **Tích hợp v2.5** | Option **Thiết kế** trên thanh rail mở `DesignDrawer` (mẫu, trang, brand, dữ liệu, nhập/xuất); Command Palette ~20 lệnh thiết kế/xuất, context menu trang/canvas, ShortcutHelp, Gemini Agent +12 tool, DesignDrawer modal/mobile full-screen - 0đ |
| **Clone Stamp (v2.6)** | Rail tool độc lập (`C`, giữ `Alt+Click` hoặc bấm nút chọn điểm mẫu, chỉnh cỡ cọ/độ cứng/độ mờ/Aligned); ghi vào layer `Retouch` riêng (non-destructive), So sánh gốc, hỗ trợ Undo & F5 - 0đ |
| **Generative Fill theo vùng chọn (v2.6)** | Nút **Điền AI** trên thanh vùng chọn trong `Edit`; gửi vùng chọn + mask cho Gemini BYOK (tối đa 3 biến thể, giữ 100% pixel ngoài vùng chọn theo Feather) hoặc fallback 0đ MI-GAN ONNX để xoá vật thể |
| **Retouch chân dung (v2.6)** | Công cụ `Chân dung` trên rail (MediaPipe Face Landmarker lazy ~3.7 MB + fallback BlazeFace 225 KB): mịn da bảo toàn cạnh, sáng mặt, sáng mắt, trắng răng, xoá mắt đỏ tự động/click tay, làm mờ nền chân dung - 0đ |
| **Batch Recipe (v2.6)** | Công cụ `Batch Recipe` trên rail (`image-tools-recipes` IndexedDB): 5 công thức sẵn + tạo/sửa/xoá + JSON import/export; 9 bước client 0đ + 2 bước server (`remove-bg`, `upscale` có xác nhận lượt trước khi chạy); xem trước ảnh mẫu, xuất ZIP hoặc áp dụng vào khay ảnh |
| **Group isolation**        | Opacity/blend nhóm áp lên composite offscreen, không nhân từng layer                                     |
| **Nhóm layer**             | Chọn nhiều layer → nhóm; chuyển layer vào/ra nhóm bằng menu hoặc kéo-thả                                 |
| **Align & export**         | Căn/phân bố nhiều layer, gộp layer hiện, xuất tất cả layer ZIP                                           |
| **Template nhanh**         | Sale, Quote, Story, Sản phẩm, Minimal — thêm lớp chữ/hình có sẵn — 0đ                                    |
| **Che thông tin**          | Hộp đen / mosaic / blur vẽ trực tiếp trên canvas — 0đ                                                    |
| **Nền & khung**            | Nền màu, lề, tỉ lệ, viền, bo góc, bóng đổ — 0đ                                                           |
| **Ảnh → PDF**              | Tạo **ở trình duyệt** bằng `pdf-lib` — không tốn lượt                                                    |
| **Làm mờ khuôn mặt & chữ** | MediaPipe Face Detector + Tesseract OCR (trình duyệt) — 0đ                                               |
| **Trích chữ (OCR)**        | Tesseract.js, hỗ trợ tiếng Việt — 0đ                                                                     |
| **Xuất ICO / BMP**         | Tự đóng gói ở trình duyệt — 0đ                                                                           |
| **Tách lưới**              | Canvas + ZIP ở trình duyệt — 0đ                                                                          |
| **Ghép ảnh**               | Canvas ở trình duyệt — 0đ, áp mask + layer                                                               |
| **Xoá vật thể**            | MI-GAN ONNX qua onnxruntime-web — 0đ (thử nghiệm)                                                        |
| ZIP nhiều ảnh              | Tạo **ở trình duyệt** bằng `fflate`                                                                      |

Mặc định loại bỏ EXIF (kể cả GPS), trừ khi chọn "Giữ metadata".

---

## Giao diện editor thống nhất

**Yêu cầu bắt buộc:** mọi công cụ — kể cả tool chạy hoàn toàn ở trình duyệt — dùng
chung một màn hình editor. Không tool nào có giao diện riêng hay route riêng.

- **Một route `/editor` duy nhất.** Chọn tool ở rail hoặc thanh công cụ ngang sẽ
  đổi tại chỗ, **không điều hướng**, URL không đổi.
- **Bố cục 2 cột cố định:** rail tool bên trái · toolbar ngang trên cùng · canvas ở
  giữa · filmstrip dưới canvas · inspector bên phải. Editor full-bleed, không
  padding, không scroll ngoài.
- **Canvas dùng chung:** pan bằng kéo, zoom bằng lăn chuột, nút vừa khung, kéo-thả
  ảnh và dán clipboard. Ảnh render lên `<canvas>` để không nháy khi đổi ảnh.
- **Tool client cũng nằm trong editor:** OCR, ảnh → PDF, ICO/BMP, tách lưới, ghép
  ảnh, watermark logo, làm mờ khuôn mặt/chữ, xoá vật thể đều dùng
  `EditorShell` + `EditorCanvas` + `Filmstrip`.
- **Áp dụng:** thao tác chạy trên trình duyệt (xoay, lật, chỉnh màu, che, nền) có
  hiệu lực tức thời; thao tác gọi Cloudflare Images/AI phải bấm
  **"Áp dụng cho ảnh này"**. Khi đổi thông số, kết quả cũ vẫn nằm trên canvas và
  hiện nhắc "Chưa áp dụng".
- **Đúng ảnh đang chọn:** mặc định chỉ xử lý ảnh đang mở. “Áp dụng cho tất cả”
  chạy thử 1 ảnh đại diện, xác nhận số lượt rồi mới chạy phần còn lại.
- **Không tự tải:** mọi kết quả hiện trên preview; nút **Tải xuống** nằm ở header,
  có thêm **Tải tất cả ảnh (.zip)**. Chỉ tải khi bấm.
- **Pipeline:** ảnh sau mỗi lần áp dụng trở thành bản hiện tại để đi tiếp tool
  khác; có Undo/Redo trong filmstrip.
- **Edit là tool mặc định:** mở editor là vào Edit; chế độ Chọn / Vẽ tay / Vẽ
  hình / Di chuyển nằm cố định bên phải toolbar ngang; layer list kiểu Photoshop
  (eye, thumbnail, tên, lock, nhóm lớp) ghim ở cuối inspector.
- **Vẽ tay mượt:** nét đang kéo chỉ render trên canvas preview, nhả chuột mới ghi
  vào document (1 lần cập nhật + 1 bước undo), nên nét dài không giật.
- **Chọn/kéo/resize/xoay mượt:** thao tác trên layer cũng preview trực tiếp trên
  canvas, chỉ commit khi nhả chuột — không tạo snapshot history mỗi frame. Khung
  chọn + đường căn chỉnh chỉ hiện ở chế độ **Chọn (V)**; click vùng nền ngoài ảnh
  để bỏ chọn.
- **Tay nắm xoay:** chọn layer sẽ thấy tay nắm xoay ở góc trên phải và ô resize ở
  góc dưới phải; giữ Shift khi xoay để bám mốc 15°.
- **Tẩy:** chọn Tẩy rồi kéo/chạm lên vùng cần xoá — khoét đúng theo nét kéo trên
  nét vẽ, hình và sticker (không xoá toàn bộ object, không đụng ảnh/chữ/logo).
- **Một layer vẽ tay:** mọi nét brush/pen/marker/pencil gộp vào layer “Vẽ tay”;
  hình dựng sẵn vẫn là layer riêng để chỉnh độ dày, độ mờ, màu, xoay.
- **Bố cục inspector:** Template nằm trong nhóm “Thêm lớp” dạng select; sticker
  nằm chung nhóm “Hình dạng”; bỏ nút thêm hình dạng trùng lặp.
- **Target rõ ràng:** chọn layer `Background` trong LayerDock để chỉ sửa ảnh gốc,
  hoặc chọn layer text/logo/hình để tool tác động lên bản đã ghép. Kết quả tổng hợp
  sẽ ẩn các layer nguồn.
- **Layer toàn cục:** Background + text/logo/shape/sticker/brush hiển thị trên canvas
  ở mọi tool; LayerDock dùng chung và ghim cuối inspector.
- **Xoá nền non-destructive:** tool Xoá nền (trong suốt) lưu mask alpha thay vì
  ghi đè ảnh; bấm chip `Mask` trong LayerDock để bỏ mask, `Ctrl+Z` để hoàn tác.
- **Lịch sử xuyên tool:** snapshot document (ảnh, lớp, nhóm, layer chọn) lưu IndexedDB
  nên F5 vẫn giữ; tối đa 10 bước / 100MB.
- **Xoay/lật:** 4 quick tool xoay trái/phải, lật ngang/dọc ở bên phải thanh công cụ;
  đã bỏ tool Xoay & lật bên trái để không trùng lặp.
- **Layer ảnh từ filmstrip:** kéo ảnh từ filmstrip vào canvas, hoặc chuột phải
  thumbnail chọn **Thêm vào layer**. Mỗi ảnh là một layer riêng, có thể di chuyển,
  resize, đổi độ mờ, nhân bản (`Ctrl/Cmd+J`), ẩn/khoá/xoá.
- **Xử lý theo layer:** chọn layer ảnh trong LayerDock rồi chạy tool server
  (nén, convert, resize, xoá nền, upscale…) — kết quả ghi vào đúng layer đó.
- **Ảnh thẻ 2 tab:** `Cắt AI` dùng Cloudflare Images; `Cắt nhanh` chạy trên máy và
  luôn dựng lại từ ảnh gốc, nên đổi qua lại kích thước không bị cộng dồn.
- **Tool nhiều ảnh:** PDF và Ghép ảnh dùng bản phẳng của từng document (gồm mask và
  layer đang hiện) thay vì file gốc.
- **Tự lưu:** lớp, nhóm và ảnh gốc lưu vào IndexedDB; `Ctrl/Cmd+S` lưu ngay.
  Không còn nút Lưu; tool AI/transform dùng nút text riêng (Xoá nền…).
- **Canvas cố định:** canvas, inspector bên phải và filmstrip bên dưới có kích
  thước cố định theo viewport, không co giãn khi đổi tool.
- **Phím tắt:** `?` mở bảng phím tắt; `Ctrl/Cmd+Shift+P` mở **Command Palette** (tìm không dấu); `Ctrl/Cmd+K` mở/đóng **Trợ lý AI**; `Ctrl/Cmd+Z` hoàn tác, `Ctrl/Cmd+S` tải ảnh, `Ctrl/Cmd+Shift+S` tải tất cả ZIP, `Alt+1…5` mở tool nhanh, `V/B/C/J/S/I/H/M/L/W` đổi chế độ, `T` thêm chữ, `Delete` xoá lớp, `+/-/0` zoom.
- **F5 không mất việc (Blob Store dedupe):** ảnh gốc, layer ảnh/logo/mask và lịch sử undo lưu tách vào kho blob `image-tools-blobs` theo mã SHA-256 trên IndexedDB (dedupe, tự GC khi xoá); tool, thông số, ảnh đang chọn và kết quả lưu ở localStorage.
- **Di động & tablet (≤1024px):** rail dọc chuyển thành thanh công cụ ngang cuộn ở đáy; inspector thành bottom sheet mở bằng nút **Công cụ** (đóng bằng X, chạm nền hoặc Esc); canvas chiếm toàn bộ vùng trên; toolbar/filmstrip thu gọn, nút cảm ứng lớn hơn và input 16px để không bị iOS tự zoom.
- **Cử chỉ cảm ứng trên canvas:** vẽ/kéo một ngón, **pinch 2 ngón** để phóng to/thu nhỏ + pan, **double-tap** để vừa khung; tay nắm chọn/xoay và vùng chạm nét tự phóng to theo tỉ lệ hiển thị để bấm trúng trên màn hình nhỏ.
- **Link cũ** (`/compress-image`, `/ocr`, `/collage`…) chỉ còn là shim mở editor
  với đúng tool, sau đó chuyển về `/editor`.

- **Edit v2.4 (Photoshop-lite):** vùng chọn (marquee/ellipse/lasso/magic wand + add/subtract/intersect/feather), fill/gradient, copy/cut/paste; layer mask không phá huỷ + mask brush, clipping mask; adjustment layer (Curves/Levels/HSL) + preset màu + LUT `.cube` (nằm trong công cụ Chỉnh màu & filter, 2 tab Bộ lọc / Lớp điều chỉnh); layer style (stroke/shadow/glow/gradient overlay), copy/paste style, merge down, lock alpha, fill opacity, color tag; typography nâng cao (font self-host/Google/upload, spacing/line-height/wrap/auto-fit); ruler/guide/grid + snap; shape gradient/dashed stroke. **Inspector Edit chia 4 tab Vẽ / Thêm / Lớp / Hiệu ứng** để thanh công cụ gọn, dễ dùng. Tất cả client-side, 0 lượt server; có Command Palette, context menu, shortcut và 11 tool Gemini Agent mới.

Kế hoạch nâng cấp chi tiết: [`docs/PRD-v2.6.md`](docs/PRD-v2.6.md) ·
[`docs/PRD-v2.5.md`](docs/PRD-v2.5.md) ·
[`docs/PRD-v2.4.md`](docs/PRD-v2.4.md) ·
[`docs/PRD-editor-v2.md`](docs/PRD-editor-v2.md) ·
[`docs/FEATURE-PROPOSALS-V2.md`](docs/FEATURE-PROPOSALS-V2.md) ·
[`docs/V2.2-PROPOSALS.md`](docs/V2.2-PROPOSALS.md) ·
[`docs/V2-STATUS.md`](docs/V2-STATUS.md).

---

## Kiến trúc

```
Người dùng (không cần đăng nhập)
        │
        ▼
Worker (Hono)
  /api/*  ── Images binding ──▶ transform / segment
          ── D1   (jobs, daily_counter)
          ── R2   (in/<id>, out/<id>)
  /*      ── Static assets (React SPA)
```

- **Không có auth**, không bảng users.
- **Chỉ 2 bảng**: `jobs`, `counters` (giới hạn 3 tầng: toàn server/ngày, toàn server/tháng, theo IP/ngày).
- **Lịch sử tách theo trình duyệt** bằng `clientId` sinh trong `localStorage`
  (chỉ để phân tách, không phải bảo mật).
- **Không Queue**: batch chạy tuần tự từ client.
- **Dọn dữ liệu**: R2 lifecycle tự xoá file sau 1 ngày; cron `17 3 * * *` dọn bản ghi `jobs` quá hạn > 30 ngày trong D1.

---

## Chạy local

```bash
npm install
npm --prefix web install

cp .dev.vars.example .dev.vars
node scripts/make-fixture.mjs

npx wrangler d1 execute image-tools --local --file=./migrations/0001_init.sql
npx wrangler d1 execute image-tools --local --file=./migrations/0002_public.sql
npx wrangler d1 execute image-tools --local --file=./migrations/0003_limits.sql
npm run build

# terminal 1
npx wrangler dev --port 8787

# terminal 2 (hot reload UI)
npm --prefix web run dev
```

- Chỉ chạy `wrangler dev`: mở **http://127.0.0.1:8787** (UI lấy từ `dist`, cần `npm run build`).
- Chạy thêm Vite: mở **http://localhost:5173** để có hot reload UI; Vite tự proxy
  `/api` và `/health` sang `127.0.0.1:8787`.

Muốn đổi cổng Vite thì đặt sau dấu `--`, ví dụ:

```bash
npm --prefix web run dev -- --port 5174
```

Không viết `npm run dev -- --port 5174` từ thư mục `web`, vì npm có thể hiểu `5174`
là thư mục root của Vite.

`.dev.vars` có `DEV_PASSTHROUGH=1` để không gọi Images ở local (binding không
chạy đầy đủ). Đặt `0` khi dùng `wrangler dev --remote` để test transform thật.

---

## Triển khai

```bash
# 1. Tài nguyên (nếu chưa có)
npx wrangler d1 create image-tools
npx wrangler r2 bucket create image-tools

# 2. Điền database_id vào wrangler.jsonc

# 3. Migration
npm run db:migrate

# 4. Deploy
npm run deploy
```

`npm run db:migrate` chỉ chạy `0001_init.sql`. Với database đã tạo từ trước bản
public, chạy thêm:

```bash
npx wrangler d1 execute image-tools --remote --file=./migrations/0002_public.sql
```

### Domain

`wrangler.jsonc` đã khai báo:

```jsonc
"routes": [{ "pattern": "image-tools.sonpt.dev", "custom_domain": true }]
```

Đổi pattern nếu dùng domain khác. Cloudflare tự tạo DNS record + TLS.

> Nếu trước đó có bật Cloudflare Access cho hostname này, phải **xoá hoặc
> chuyển policy sang Bypass**, nếu không Access sẽ chặn trước khi request tới Worker.

### Vòng đời file trên R2

Dashboard → R2 → bucket → **Settings** → **Object lifecycle**:

- `Delete objects` sau **1 ngày**.

Đây là lớp xoá thật sự, không phụ thuộc code.

---

## Cấu hình (`wrangler.jsonc` → `vars`)

| Biến                 | Mặc định                                          | Ý nghĩa                                                                    |
| -------------------- | ------------------------------------------------- | -------------------------------------------------------------------------- |
| `DAILY_LIMIT`        | `100`                                             | Số lượt/ngày cho **toàn server**. `0` = không giới hạn                     |
| `MONTHLY_LIMIT`      | `4500`                                            | Chặn trước ngưỡng 5.000 transformation/tháng của Cloudflare Images         |
| `IP_DAILY_LIMIT`     | `60`                                              | Mỗi IP tối đa bao nhiêu lượt/ngày                                          |
| `FILE_TTL_HOURS`     | `24`                                              | Thời gian giữ kết quả                                                      |
| `MAX_UPLOAD_MB`      | `25`                                              | Giới hạn mỗi ảnh                                                           |
| `MAX_PIXELS`         | `40000000`                                        | Chống ảnh giải nén quá lớn                                                 |
| `AVIF_MAX_DIM`       | `1200`                                            | Giới hạn cứng của Cloudflare Images                                        |
| `WATERMARK_FONT_URL` | `https://<domain>/fonts/BeVietnamPro-Regular.ttf` | Font cho watermark chữ. **Bắt buộc** — `.text()` của Images yêu cầu `font` |

> Font được phục vụ từ chính domain (`web/public/fonts/`). Be Vietnam Pro hỗ trợ đầy đủ dấu tiếng Việt.
> Nếu đổi domain, phải cập nhật `WATERMARK_FONT_URL` theo.

### Bỏ qua giới hạn khi test

```bash
npx wrangler secret put QUOTA_BYPASS_KEY     # đặt một chuỗi bí mật
```

Rồi trong trình duyệt (DevTools → Console):

```js
localStorage.setItem('it_bypass_key', '<chuỗi đó>');
```

Các request có key này không bị trừ lượt. **Xoá secret khi mở công khai thật.**

---

## Giới hạn cần biết

- **AVIF** tối đa **1200px** mỗi chiều; **không nhận AVIF đầu vào** (trừ Enterprise).
  Chọn AVIF cho ảnh lớn sẽ tự thu nhỏ và trả cảnh báo.
- **Không xuất BMP / ICO** — Images chỉ xuất JPEG/PNG/WebP/AVIF.
- **5.000 transformation/tháng** ở gói Free, sau đó $0.50/1.000.
- **Gói Free: 10ms CPU/request** → ZIP và PDF làm ở trình duyệt.
- Giới hạn tính theo `clientId` gửi kèm; backend không tin đây là danh tính.

---

## Cấu trúc

```
src/
  index.ts      Hono app + routes
  client.ts     clientId ẩn danh (localStorage / IP+UA)
  limit.ts      Bộ đếm lượt toàn server
  tools.ts      Map tool → tham số Images
  images.ts     Gọi Images binding
  format.ts     Magic bytes + đọc kích thước
  db.ts         Truy vấn D1
  config.ts     Đọc env
web/
  src/pages/    Home, EditorPage, History, PrivacyPage, LicensesPage
  src/panels/   Tool client trong editor (OCR, PDF, ICO, lưới, ghép, mờ, xoá vật thể…)
  src/components/  Layout, EditorShell, EditorCanvas, Filmstrip, QuickToolbar
  src/lib/zip.ts  ZIP ở trình duyệt
migrations/     0001_init.sql, 0002_public.sql
```

---

## Kiểm tra

```bash
npm run typecheck
npm run build
npx wrangler deploy --dry-run
```

### Kiểm thử tool chạy ở trình duyệt

```bash
cd web
node scripts/check-unified.mjs    # 21 tool mở tại chỗ trong /editor, rail không trùng quick
node scripts/check-noflash.mjs    # không nháy "Chưa có ảnh" khi đổi tool
node scripts/check-switch-flicker.mjs  # canvas không trống ở frame đầu khi đổi tool
node scripts/check-layout.mjs     # canvas/inspector/filmstrip cố định, film-row không scroll dọc
node scripts/check-shortcuts.mjs  # phím tắt: help, mode, save, undo, zoom
node scripts/check-target.mjs     # Background vs Tổng hợp layer
node scripts/check-history.mjs    # Ctrl+Z/redo layer + history panel + F5
node scripts/check-mask.mjs       # mask xoá nền: render, F5, bỏ mask, undo
node scripts/check-transform.mjs  # crop/thêm khung dịch toạ độ layer
node scripts/check-rotate.mjs     # quick tool xoay/lật bên phải + layer, undo
node scripts/check-multi.mjs      # PDF/collage dùng layer + mask từng ảnh
node scripts/check-idphoto.mjs    # 2 tab ảnh thẻ, cắt nhanh luôn từ ảnh gốc
node scripts/check-persist.mjs    # F5 giữ ảnh đang chỉnh + kết quả đã xử lý
node scripts/check-pipeline.mjs   # nén KB → chỉnh màu → undo/redo, route không đổi
node scripts/check-crop.mjs       # crop 1:1 + kéo tự do
node scripts/check-compose.mjs    # chữ, logo, hình khối; áp dụng vào ảnh
node scripts/check-draw.mjs       # bút/nét gộp layer, hình dựng sẵn, tẩy, kéo + xoay, F5
node scripts/check-mobile.mjs     # mobile/tablet: rail dưới, bottom sheet, vẽ chạm, pinch, double-tap
node scripts/check-image-layer.mjs # ảnh khay, snap, blend, style, opacity, F5
node scripts/check-context-menu.mjs # chuột phải, Shift+F10, multi-select, history
node scripts/check-groups.mjs    # nhóm nhiều layer, chọn nhóm, kéo cả nhóm
node scripts/check-layer-tools.mjs # Nén KB + Crop xử lý layer, preview theo layer
node scripts/check-group.mjs     # group opacity isolation
node scripts/check-download.mjs   # download header + tải tất cả ZIP + preview
node scripts/check-v2.mjs         # nén KB, chỉnh màu, che thông tin, nền & khung
node scripts/check-editor.mjs     # xoay client qua quick tool phải + zoom
node scripts/smoke-client.mjs     # ICO, tách lưới, ghép ảnh, làm mờ mặt, OCR
node scripts/smoke-new.mjs        # watermark logo, làm mờ chữ, inpaint giữ kích thước
node scripts/check-inpaint-quality.mjs  # chất lượng vùng xoá
```

Cần Playwright: `npm i -D playwright && npx playwright install chromium`.

### Tài nguyên tải về trình duyệt

| Tài nguyên                             | Kích thước | Nguồn                             |
| -------------------------------------- | ---------- | --------------------------------- |
| `models/blaze_face_short_range.tflite` | 225 KB     | MediaPipe (Apache-2.0), self-host |
| MediaPipe Face Landmarker              | ~3.7 MB    | MediaPipe (Apache-2.0), CDN lazy (fallback BlazeFace) |
| `fonts/BeVietnamPro-Regular.ttf`       | 133 KB     | Be Vietnam Pro (OFL), self-host   |
| MediaPipe wasm                         | ~5 MB      | jsDelivr, lazy                    |
| Tesseract lang `vie`                   | ~10 MB     | jsDelivr, lazy + cache            |
| MI-GAN ONNX                            | 27 MB      | Hugging Face (MIT), lazy          |
| onnxruntime-web                        | ~2 MB      | jsDelivr, lazy                    |

> Ba tài nguyên cuối tải từ CDN nên cần internet. Nếu cần chạy offline, phải tự host — riêng MI-GAN vượt giới hạn 25 MiB/asset của Workers nên không nhúng vào bundle được.

---

## Chưa làm

| Tính năng               | Vì sao                                                                  |
| ----------------------- | ----------------------------------------------------------------------- |
| Alt-text / SEO metadata | Đã chốt bỏ: neuron chỉ đủ ~20 ảnh/ngày, chất lượng tiếng Việt chưa chắc |

## Trang phụ

| Trang       | Nội dung                                                                                |
| ----------- | --------------------------------------------------------------------------------------- |
| `/privacy`  | Tool nào chạy tại máy, tool nào gửi lên Cloudflare, thời gian lưu, quyền của người dùng |
| `/licenses` | Giấy phép các thư viện, model và font (kèm `THIRD_PARTY_NOTICES.md`)                    |

## Theo dõi lỗi

Tool chạy ở trình duyệt gửi lỗi về `POST /api/report`. Worker chỉ ghi một dòng vào Workers Logs,
không lưu database, không gửi nội dung ảnh. Xem tại Dashboard → Workers → `image-tools` → Logs.
