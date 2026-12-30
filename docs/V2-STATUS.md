# V2.7 — Trạng thái triển khai

Cập nhật v2.7: triển khai đầy đủ **Đa ngôn ngữ en/vi (i18n)** theo [`PRD-v2.7.md`](PRD-v2.7.md) — tiếng Anh mặc định tại URL gốc (`/`), tiếng Việt tại `/vi/...`, lazy-load catalog `vi`, giữ nguyên toàn bộ document/IndexedDB v2.3–v2.6.
Bản deploy prod hiện tại (v2.7): `71528fde-a443-4bdf-bd2c-e07c63935a9f` (2026-12-30).

## Đã xong

### Hành vi editor

- [x] Apply chỉ ảnh đang chọn (`Áp dụng cho ảnh này`).
- [x] “Áp dụng cho tất cả” chạy thử 1 ảnh đại diện, hiện preview + xác nhận số lượt.
- [x] Không auto-download ở mọi tool; kết quả luôn preview trước.
- [x] Nút **Tải xuống** dùng chung, chọn giữ định dạng / JPEG / PNG / WebP + quality.
- [x] Ảnh sau khi áp dụng trở thành bản hiện tại để đi tiếp tool khác.
- [x] Undo/Redo trong filmstrip; giữ tối đa 10 bước.
- [x] Rail dọc không còn lặp 8 tool nhanh ở toolbar ngang.
- [x] F5 giữ ảnh hiện tại; document không mở sau 7 ngày tự xoá.

### Tool client mới

- [x] **Nén theo KB** — binary search, preview dung lượng, tự thu nhỏ nếu cần.
- [x] **Chỉnh màu & filter** — slider sáng/tương phản/bão hoà/nhiệt độ/tint/highlights/shadows/sharpen, 6 preset, auto-enhance.
- [x] **Che thông tin** — hộp đen, mosaic, blur; vẽ trực tiếp, xem trước, áp dụng.
- [x] **Nền & khung** — màu nền, lề, 1:1 / 4:5 / 9:16 / 16:9, PNG/JPEG.
- [x] **Crop trực tiếp** — kéo khung, 4 handle, khoá tỉ lệ, grid 3×3, pixel size.
- [x] **Chữ, logo & hình** — nhiều lớp, kéo đặt vị trí, resize, sửa nội dung, màu/cỡ/đậm/nghiêng/shadow/nền chữ, layer list (ẩn/khoá/đổi thứ tự/xoá).
- [x] **Hình khối** — chữ nhật, ellipse, đường, mũi tên; fill/stroke/bo góc/opacity.
- [x] **Sticker** — 10 icon Lucide, đổi icon/màu/opacity, nhiều lớp.
- [x] **Template nhanh** — Sale, Quote, Story, Sản phẩm, Minimal.
- [x] **Vẽ tay** — brush tự do, đổi màu/độ dày/opacity, layer riêng.
- [x] **Frame & shadow** — viền, bo góc, bóng đổ, preset Polaroid/Nổi.
- [x] **Download ở header** — tải ảnh hiện tại/preview + tải toàn bộ ZIP.
- [x] **Không nháy khi đổi tool** — cache ảnh đã decode, vẽ trong layout effect.
- [x] **Edit là tool mặc định** — chế độ Chọn/Vẽ tay/Di chuyển luôn ở bên phải toolbar ngang.
- [x] **Layer list kiểu Photoshop** — eye, thumbnail, tên, lock, nhóm lớp, ghim cuối inspector.
- [x] **Auto-save ~400ms** — lớp + nhóm tự lưu vào IndexedDB; `Ctrl+S` lưu ngay; bỏ nút Lưu.
- [x] **Layer toàn cục** — background là layer, LayerDock dùng chung mọi tool, nhóm lớp.
- [x] **Target Background / Tổng hợp** — chọn layer trong LayerDock; composite làm phẳng và ẩn layer nguồn.
- [x] **V/H toàn cục, B chỉ Edit** — brush ẩn ở các tool khác.
- [x] **Nút action theo tác vụ** — Xoá nền, Ảnh thẻ, Nén ảnh… thay cho “Áp dụng”.
- [x] **Layout cố định** — canvas, inspector, filmstrip không đổi kích thước khi đổi tool.
- [x] **Hệ thống phím tắt** — help `?`, undo/redo, save/download, đổi tool, mode, zoom.
- [x] **Global undo/history** — snapshot document; Ctrl+Z xuyên tool; history panel.
- [x] **History qua F5** — snapshot + con trỏ lưu IndexedDB, giới hạn 10 bước / 100MB.
- [x] **Xoá nền dạng mask** — giữ ảnh gốc, lưu mask alpha; chip Mask trong LayerDock để bỏ.
- [x] **Crop/resize transform layer** — crop dịch toạ độ, thêm khung/resize đổi vị trí + cỡ.
- [x] **Tải header tôn trọng mask** — ảnh đang chọn và ZIP đều dùng bản đã áp mask.
- [x] **Bỏ loading thừa trên canvas** — chỉ còn thanh tiến trình trong editor.

### Tool cũ đã đổi hành vi

- [x] ICO/BMP: tạo xong hiện link tải, không tự tải.
- [x] Tách lưới: tạo ZIP xong hiện link tải.
- [x] PDF: tạo xong hiện link tải.
- [x] Watermark logo: mặc định chỉ ảnh đang chọn; có nút riêng cho tất cả.
- [x] Làm mờ: áp dụng vào ảnh hiện tại, không tự tải.
- [x] Xoá vật thể: kết quả commit vào ảnh hiện tại, tải khi cần.

## Đã xong C3

- [x] **Tool nhiều ảnh** — PDF/collage dùng bản phẳng gồm mask + layer.
- [x] **Ảnh thẻ 2 tab** — `Cắt AI` (server) và `Cắt nhanh` (client) trong cùng inspector.
- [x] **Cắt nhanh từ ảnh gốc** — đổi kích thước qua lại không cộng dồn ảnh đã sửa.
- [x] **Layer ảnh từ filmstrip** — kéo vào canvas hoặc chuột phải chọn “Thêm vào layer”; mỗi layer di chuyển/resize/opacity riêng.
- [x] **Tool server theo layer** — chọn layer ảnh rồi nén/convert/xoá nền… ghi kết quả vào đúng layer.
- [x] **Right-click context menu P0** — layer/group/filmstrip/canvas; đổi tên inline.
- [x] **P1 layer menu** — opacity nhanh, xuất layer PNG, kéo-thả sắp xếp layer.
- [x] **P1 canvas menu** — dán clipboard, thêm từ khay, xuất layer.
- [x] **P2 multi-select layer** — Ctrl/Cmd/Shift click, nhân bản/ẩn/khoá/xoá hàng loạt.
- [x] **P2 nhóm layer** — nhóm nhiều layer, chuyển vào/ra nhóm, chọn nhóm và kéo cả nhóm.
- [x] **P2 history context menu** — quay lại bước, xoá các bước sau.
- [x] **P2 blend mode** — 8 chế độ hoà trộn, preview đúng trên nền.
- [x] **P2 text outline** — viền chữ màu + độ dày.
- [x] **P3 smart guides** — snap tâm canvas/layer, hiện đường guide.
- [x] **P3 group opacity/blend** — áp cho layer con.
- [x] **P3 duplicate document** — nhân bản tại bước history.
- [x] **P3 tool client theo layer** — Nén KB + Chỉnh màu chạy đúng layer, preview toàn document.
- [x] **P3 smart guides nâng cao** — snap cạnh + tâm canvas/layer.
- [x] **P3 layer style ảnh** — bóng đổ + viền màu.
- [x] **P3 group isolation** — offscreen canvas, opacity/blend đúng.
- [x] **Per-layer client tools** — Crop/Nền&khung/Blur/Redact/Inpaint hiển thị riêng layer.
- [x] **Free rotation + shape shadow** — slider góc, bóng đổ shape.
- [x] **Align & distribute** — căn cạnh/tâm và phân bố ngang/dọc.
- [x] **Flatten & export all** — gộp layer hiện, xuất tất cả layer ZIP.
- [x] **Context menu nâng cao** — Shift+F10, long-press.
- [x] **Snapping toggle** — Ctrl/Cmd+;.
- [x] **Quick tool xoay/lật bên phải** — 4 nút xoay trái/phải, lật ngang/dọc.
- [x] **Bỏ tool Xoay & lật bên trái** — tránh trùng lặp.

## Đã xong v2.3 (và Gemini Agent BYOK)

- [x] **AI Agent BYOK (Gemini direct)** — gọi trực tiếp Google Gemini API từ trình duyệt, API key mã hoá bằng passphrase; planner `gemini-3.5-flash-lite`, sửa ảnh `gemini-2.5-flash-image` / `gemini-3.1-flash-image`, kèm 51 tool thao tác document/layer/thiết kế/retouch (tính đến v2.6).
- [x] **Blob store + dedupe history** — kho `image-tools-blobs` (SHA-256) tách riêng trên IndexedDB, dedupe ảnh giữa document hiện tại, layer ảnh/logo/mask và toàn bộ history snapshot; tự GC blob mồ côi khi xoá document/truncate history, tương thích ngược bản lưu v1.
- [x] **Histogram (RGB & Độ sáng)** — biểu đồ 256 mức cập nhật trực tiếp theo slider/preset trong panel Chỉnh màu (`AdjustPanel`).
- [x] **Bảng màu chủ đạo (Color Palette)** — median-cut trích 6 màu chủ đạo trong `Edit` & `Adjust`, bấm để copy HEX hoặc áp nhanh vào layer/bút đang chọn.
- [x] **Hút màu trên canvas (Eyedropper, `I`)** — đọc pixel trực tiếp từ bản composite canvas (chạy mọi trình duyệt), hiện kính lúp + mã HEX, lưu 8 màu vừa hút.
- [x] **Mã QR (layer & tải PNG/SVG)** — tạo bằng `uqr` (MIT, client-only), tuỳ chỉnh nội dung/ECC/màu/nền trong suốt/bo góc, chèn thành layer có metadata sửa lại được và lưu qua F5.
- [x] **Nắn thẳng & Phối cảnh 4 góc** — 3 tab trong `Crop` (`Cắt khung` · `Nắn thẳng` · `Phối cảnh`); nắn thẳng `-45°…+45°` có kéo đường chân trời & auto-crop kín 4 góc; chỉnh phối cảnh 4 góc bằng Homography 3×3 + bilinear interpolation.
- [x] **Submenu Context Menu** — hỗ trợ menu 2 cấp (`Độ mờ ▸`, `Hoà trộn (Blend) ▸`, `Chuyển vào nhóm ▸`, `Thêm ảnh từ khay ▸`) với hover, click, `→/←` và tự lật theo viewport.
- [x] **Command Palette (`Ctrl/Cmd+Shift+P`)** — tìm kiếm tiếng Việt không dấu mọi công cụ, sub-tool v2.3, thao tác xoay/lật/hoàn tác/tải file; giữ nguyên `Ctrl/Cmd+K` cho Trợ lý AI.
- [x] **Expose v2.3 cho Gemini Agent** — bổ sung 4 tool `add_qr_layer`, `extract_palette`, `straighten`, `perspective`.

## Đã xong v2.4 — Edit chuyên nghiệp (Photoshop-lite)

PRD chi tiết: [`PRD-v2.4.md`](PRD-v2.4.md) — toàn bộ tính năng v2.4 chạy client-first, 0 lượt Cloudflare, giữ tương thích Blob Store / IndexedDB / document v2.3.

- [x] **Vùng chọn & fill/gradient** — marquee / ellipse / lasso / magic wand, add / subtract / intersect, feather, fill màu đặc / gradient, copy / cut / paste vùng chọn, xoá tạo layer mask; shortcut `M`, `Shift+M`, `L`, `W`, `Ctrl/Cmd+A/C/X/V/D`, `Alt+Backspace`; Command Palette + context menu.
- [x] **Layer mask, clipping mask & mask brush** — mask PNG doc-size từ vùng chọn, cọ trắng / tẩy, bật / tắt / xoá mask, clipping mask theo alpha layer dưới, badge LayerDock; render / export / flatten parity; F5 + undo.
- [x] **Adjustment layer + preset + LUT `.cube`** — Curves / Levels / HSL không phá huỷ, mask adjustment, preset màu built-in + preset người dùng, import `.cube` (giới hạn 2MB), hoạt động trong group / clipping; F5 + undo + export. Toàn bộ UI chuyển sang công cụ **Chỉnh màu & filter** với 2 tab **Bộ lọc** / **Lớp điều chỉnh**; inspector Edit chỉ còn tool vẽ / hình dạng.
- [x] **Layer style & layer nâng cao** — stroke, drop shadow, glow, gradient overlay; copy / paste layer style; fill opacity, lock alpha, color tag, merge down (context menu / `Ctrl/Cmd+E`), F5 + undo.
- [x] **Typography nâng cao** — `lib/fonts.ts` + `lib/typography.ts` dùng chung preview / export; Be Vietnam Pro self-host, Google Fonts lazy, upload font (Blob Store), weight, letterSpacing, line-height, khung wrap, auto-fit, căn lề, background radius.
- [x] **Ruler, guide, grid & snap** — thước px ngang / dọc, kéo guide từ thước, grid + cỡ ô, snap layer vào guide / grid, lưu `localStorage` theo document, F5 giữ nguyên.
- [x] **Shape nâng cao** — gradient nền, nét đứt (dash), line cap / join.
- [x] **Tích hợp W9** — Command Palette (vùng chọn, fill/gradient, mask, adjustment, merge, font, ruler/grid/guide), Context Menu LayerDock (mask, clipping, copy/paste style, lock alpha, color tag, merge down), ShortcutHelp cập nhật, Gemini Agent schema + 11 tool mới (`select_region`, `fill_selection`, `delete_selection`, `create_layer_mask`, `toggle_clip`, `add_adjustment_layer`, `set_text_style`, `set_layer_style`, `merge_down`, `add_guide`, `clear_guides`).
- [x] **Inspector Edit 4 tab** — **Vẽ** (bút, màu nét, độ dày/mờ, hình dạng, sticker, bảng màu), **Thêm** (thêm chữ/logo/QR/template, thước/lưới/guide), **Lớp** (mask, layer nâng cao, thuộc tính layer theo loại), **Hiệu ứng** (layer style) — giảm chiều dài thanh công cụ, mobile/tablet không tràn ngang.
- [x] **Test Playwright v2.4** — `check-selection` 6/6, `check-mask-clip` 4/4, `check-adjustments-style` 9/9, `check-typography-guides` 6/6, `check-layer-advanced` 5/5, `check-v24-integration` 6/6, `check-v24-agent` 10/10, `check-mobile` mở rộng 10/10; `npm run typecheck` + `npm run build` pass.

## Đã xong v2.5 — Canva-lite

PRD chi tiết: [`PRD-v2.5.md`](PRD-v2.5.md) — toàn bộ tính năng chạy client-side, 0 lượt Cloudflare, giữ tương thích IDB/Blob Store/document v2.4.

- [x] **Multi-page / Artboard** — `DocPage[]` + mirror trang active ra `PendingFile`, PageBar nổi trong canvas (không đổi kích thước canvas/filmstrip/inspector) **chỉ hiển thị và có tác dụng với tài liệu tạo từ thiết kế** (`isDesign`, ẩn với ảnh upload thường), tạo thiết kế mới (preset/tự nhập/nền màu-trong suốt), thêm/nhân bản/đổi tên/đổi thứ tự/xoá trang, undo/redo + F5, guides/lưới theo trang, shortcut `Alt+PageUp/Down`, `Ctrl/Cmd+Alt+N`.
- [x] **Template Gallery & `.itdesign`** — 24 mẫu built-in (6 danh mục, tìm kiếm không dấu, preview, placeholder), nút Home + tab Mẫu trong `DesignDrawer`, lưu thiết kế thành mẫu “Của tôi” (thumbnail), xuất/nhập `.itdesign` ZIP (design + template, validate zip-slip/hash/giới hạn), giữ select “Chèn template” cũ.
- [x] **Brand Kit** — màu (`#RRGGBB`, tối đa 30), font (tối đa 10), logo (PNG/JPG/WebP/SVG sanitize, tối đa 10, ≤2MB) lưu `image-tools-library` + Blob Store; swatch brand trong inspector, áp màu/font vào layer, chèn logo layer, F5.
- [x] **Magic Resize** — `lib/magic-resize.ts` (smart neo 3×3 / uniform / stretch; nền cover/contain/stretch + màu tô), preview, scope trang/tất cả trang, transform mask/guide/style, một bước undo, F5.
- [x] **Data Merge / CSV** — parser CSV thuần client (BOM, `,` `;` Tab, quote/newline, lỗi dòng/cột), preview bảng, placeholder `{{Tên cột}}`, merge chunk có progress/huỷ, giới hạn 500 dòng, tạo thiết kế nhiều trang mới không sửa template.
- [x] **SVG import/export & tài nguyên** — sanitize SVG (loại script/foreignObject/event/URL ngoài/DOCTYPE), raster hoá + lưu `svgSource`; export SVG vector cho text/shape/ảnh nhúng, fallback raster cho adjustment/mask/style/textPath; 50 tài nguyên built-in + upload SVG “Của tôi”.
- [x] **Text on path** — cung tròn / vòng tròn / đường cong; điều khiển bán kính, góc bắt đầu, góc quét, độ cong, offset, lật hướng; grapheme tiếng Việt; preview/export dùng chung `lib/text-path.ts`; mask/style/clip/F5/undo.
- [x] **Preset xuất theo kênh** — Instagram Vuông/Story, TikTok, YouTube, Facebook, Shopee/Lazada, Avatar, In A4 300 DPI bleed 0/3mm; PDF nhiều trang, ZIP ảnh, PNG/JPG/WebP, quality, tuỳ chọn áp kích thước vào thiết kế; luồng tải cũ giữ nguyên.
- [x] **Tích hợp v2.5** — Option **Thiết kế** trên thanh rail (nhấn mới mở DesignDrawer; bỏ nút thiết kế khỏi inspector/PageBar), Command Palette lệnh thiết kế + xuất preset, context menu trang/canvas, ShortcutHelp, Mobile/Tablet `DesignDrawer` full-screen + PageBar compact, Gemini Agent +12 tool (tổng 45: `list_templates`, `create_from_template`, `create_blank_design`, `add_page`, `delete_page`, `set_active_page`, `update_page`, `magic_resize`, `apply_brand`, `set_text_path`, `import_svg`, `merge_csv`) + `get_document_state` có pages/placeholder.
- [x] **Test Playwright v2.5** — `check-v25-pages` 7/7, `check-v25-templates` 9/9, `check-v25-brandkit` 4/4, `check-v25-magic-resize` 6/6, `check-v25-merge` 6/6, `check-v25-svg` 6/6, `check-v25-textpath` 5/5, `check-v25-export` 7/7, `check-v25-integration` 8/8, `check-v25-agent` 8/8, `check-v25-mobile` 9/9; `npm run typecheck` + `npm run build` pass.

## Đã xong v2.6 — AI & Retouch

PRD chi tiết: [`PRD-v2.6.md`](PRD-v2.6.md) — client-first (0đ / 0 lượt Cloudflare mặc định), tương thích hoàn toàn IDB/Blob Store/document v2.3–v2.5.

- [x] **Clone Stamp (`C`) độc lập & Vá mụn (`J`) trong Chân dung** — `Clone Stamp` là một rail tool riêng biệt (`clone`, `ClonePanel`), tách hẳn khỏi `Vá mụn (Spot Healing)` (tab thứ 2 trong nhóm `Chân dung`, `retouch`, `RetouchPanel`); cả hai đều ghi non-destructive vào layer ảnh riêng `Retouch`, hỗ trợ vòng tròn cỡ cọ, chọn điểm mẫu không cần `Alt`, So sánh gốc, Undo/Redo & F5.
- [x] **Generative Fill theo vùng chọn** — nút **Điền AI** trên thanh `.selection-bar` mở `GenFillModal` (`lib/gen-fill.ts`): gửi ảnh ngữ cảnh + mask nhị phân tới Gemini BYOK (tối đa 3 biến thể, ghép ngược theo feather giữ 100% pixel ngoài vùng chọn) hoặc fallback 0đ MI-GAN ONNX để xoá vật thể.
- [x] **Thay nền nâng cao (Replace Background)** — tab thứ 2 (`Xoá nền | Thay nền`) trong `Xoá nền` (`lib/bg-replace.ts`, `ReplaceBgPanel.tsx`): 6 nguồn nền (Màu đặc, Gradient 2 điểm, Bokeh làm mờ nền gốc, 6 mẫu Studio, Ảnh từ khay/tải lên, Nền AI BYOK) + Feather, Defringe/Choke, Drop shadow, preview trực tiếp & Undo.
- [x] **Retouch chân dung** — công cụ `Chân dung` (`portrait`, nhóm `AI`, `lib/portrait.ts`, `PortraitPanel.tsx`): tải lười MediaPipe Face Landmarker (Apache-2.0, 478 landmarks) tự fallback BlazeFace 225 KB + YCbCr skin filter; mịn da bảo toàn cạnh, sáng khuôn mặt, sáng mắt, trắng răng, xoá mắt đỏ tự động/click tay, làm mờ nền chân dung, so sánh gốc & Undo.
- [x] **Batch Recipe** — công cụ `Batch Recipe` (`batch`, nhóm `Tiện ích`, `lib/recipes.ts`, `lib/batch-runner.ts`, `BatchPanel.tsx`): kho IDB riêng `image-tools-recipes` (v1), 5 công thức sẵn + CRUD + JSON import/export, 9 bước client 0đ + 2 bước server (`remove-bg`, `upscale` bắt buộc xác nhận số lượt trước khi chạy), xem trước ảnh mẫu, xuất ZIP hoặc áp dụng vào khay ảnh.
- [x] **Tích hợp v2.6** — Command Palette (Clone, Spot Heal, GenFill, Thay nền, Chân dung, Batch Recipe), phím tắt `C`/`J`, `THIRD_PARTY_NOTICES.md` & `/licenses` cập nhật MediaPipe Face Landmarker, Gemini Agent **+6 tool (tổng 51 tool**: `generative_fill`, `replace_background`, `spot_heal`, `retouch_portrait`, `list_recipes`, `run_recipe`).
- [x] **Gộp gọn thanh công cụ (3 hub mới qua `ToolGroupTabs`)**:
  - **Transform** (trên thanh nhanh, đổi từ `Resize`): 3 tab `Resize` | `Ảnh thẻ` | `Ảnh sản phẩm`.
  - **Chân dung** (trên rail): 3 tab `Retouch` | `Vá mụn` (`J`) | `Mờ mặt`.
  - **Clone Stamp** (trên rail, nhóm Xử lý ảnh): công cụ độc lập (`C`, `/clone`).
  - **Tiện ích** (trên rail): 6 tab lưới 3×2 `Ảnh → PDF` | `Trích chữ` | `ICO / BMP` | `Tách lưới` | `Ghép ảnh` | `Nền & khung`.
  - Giữ nguyên toàn bộ route cũ (`/id-photo`, `/product-photo`, `/retouch`, `/face-blur`, `/ocr`, `/image-to-pdf`, `/icon-export`, `/grid-split`, `/collage`, `/canvas`), phím tắt `C`/`J`, Command Palette và active highlight trên rail/toolbar.
- [x] **Test Playwright v2.6** — `check-v26-retouch-brush` 4/4, `check-v26-genfill` 2/2, `check-v26-replace-bg` 2/2, `check-v26-portrait` 2/2, `check-v26-batch` 3/3, `check-v26-integration` 4/4; hồi quy `check-draw` 10/10, `check-selection` 6/6, `check-shortcuts` 9/9, `check-agent` 13/13, `check-unified` PASS (14 công cụ hiển thị + `/ocr`), `check-layout` PASS; `npm run typecheck` + `npm run build` pass.

## Đã xong v2.7 — Đa ngôn ngữ en/vi (i18n)

PRD chi tiết: [`PRD-v2.7.md`](PRD-v2.7.md) — English mặc định ở URL gốc (`/`), Tiếng Việt tại `/vi/...`, không auto-redirect, tương thích hoàn toàn IndexedDB/Blob Store/document v2.3–v2.6.

- [x] **Kiến trúc i18n modular & lazy-load `vi`** — `shared/i18n/messages/{en,vi}/{core,editor,panels,compose,builtin,agent}.ts` (**2.344 key** EN/VI parity bằng `satisfies`); bản `en` nạp tĩnh, bản `vi` code-split thành chunk lười riêng (`dist/assets/vi-*.js`, 99.54 kB / 33.80 kB gzip) chỉ tải khi vào `/vi` hoặc chuyển ngôn ngữ.
- [x] **URL, Routing & Language Switch** — `/` (EN) ↔ `/vi` (VI) chuyển mượt không reload, giữ nguyên tài liệu/layer/undo/filmstrip; 301 `/en` → `/`, `/en/*` → `/*`, `/utilities` → `/image-to-pdf`, `/vi/utilities` → `/vi/image-to-pdf`, trailing slash theo từng locale.
- [x] **SEO & API song ngữ** — `src/seo.ts` & `web/src/seo.ts` (title, description, canonical, `hreflang` en/vi/x-default, OG `en_US`/`vi_VN`, JSON-LD, `#seo-prerender`, sitemap 58 URL = 29 EN + 29 VI); Worker `src/index.ts`/`tools.ts`/`images.ts` trả lỗi và cảnh báo theo `x-it-locale` (mặc định EN).
- [x] **Dịch toàn bộ UI, Compose/Edit, Panels, Built-in Data & Gemini Agent** — 0 chuỗi tiếng Việt hardcode ngoài `shared/i18n`; toàn bộ 20 panel, `ComposePanel`, `LayerDock`, `DesignDrawer`, `CommandPalette`, `ShortcutHelp`, modal, `Privacy`/`Licenses`, 24 mẫu built-in / 50 tài nguyên SVG / 5 Batch Recipe / CSV mẫu và toàn bộ Gemini Agent (system prompt + 51 tool labels/errors) chạy song ngữ EN/VI.
- [x] **Kiểm thử v2.7** — `scripts/check-i18n-parity.mjs` PASS (2.344 key, 0 VI leak), `web/scripts/check-seo-i18n.mjs` 11/11 PASS, `web/scripts/check-i18n.mjs` 13/13 PASS (gồm thứ tự 11 nút rail, 0 text VI trên `/edit`, `DesignDrawer` EN, đổi `EN → VI` giữ nguyên tài liệu, mobile `390×844` 0px tràn ngang), hồi quy `check-grid-split` 5/5 & `check-number-inputs` PASS; `npm run typecheck` + `npm run build` pass.

Đề xuất chi tiết v2.2, gồm layer nâng cao và right-click context menu:
[`docs/V2.2-PROPOSALS.md`](V2.2-PROPOSALS.md).
## Kiểm thử

Tổng hợp các bộ test Playwright (từ v2.2 đến v2.6, bản prod `e6e4a5ec-09e4-4866-b5c5-e8daa088cf06`):

```
check-v26-retouch-brush 4/4 Inspector riêng Clone & Vá mụn (C/J), Edit không rối, layer Retouch, F5 & Undo
check-v26-genfill      2/2  Gemini GenFill gửi 2 ảnh (context+mask), chỉ đổi trong vùng chọn, giữ 100% ngoài
check-v26-replace-bg   2/2  Tab Thay nền trong Xoá nền, đổi màu giữ chủ thể, Undo & Studio/Bokeh
check-v26-portrait     2/2  Retouch chân dung (xoá mắt đỏ click tay, áp dụng) & Undo khôi phục
check-v26-batch        3/3  Batch Recipe 0đ xuất ZIP, xác nhận lượt server, lưu công thức & F5
check-v26-integration  4/4  Rail Chân dung/Batch, Command Palette, Clone/Heal, 51 Agent tools + spot_heal
check-blob-store       3/3  IndexedDB blob store dedupe, F5, GC orphan blobs
check-color-tools      3/3  Palette chủ đạo, Eyedropper (I), Histogram RGB/Luma live
check-qr               3/3  tạo QR, chèn layer, sửa nội dung QR, F5 giữ metadata
check-perspective      2/2  Straighten +10° auto-crop kín 4 góc, Perspective 4 góc Homography
check-command-submenu  4/4  Command Palette (Ctrl+Shift+P) không dấu, giữ Ctrl+K, submenu Blend
check-draw            10/10 bút vẽ, hình dựng sẵn, tẩy, xoay, F5
check-crop             2/2  crop 1:1 + kéo tự do đúng pixel
check-compose     4/4  layer toàn cục, nhóm, auto-save IndexedDB, F5 restore
check-target      3/3  Background giữ layer, Tổng hợp ẩn layer nguồn
check-history     3/3  Ctrl+Z/redo layer + history panel + F5
check-mask        3/3  mask xoá nền render, F5, bỏ mask, undo
check-transform   3/3  thêm khung dịch layer đúng offset
check-rotate      6/6  quick tool phải, bỏ tool trái, xoay/lật + undo
check-multi       4/4  PDF/collage dùng layer + mask từng ảnh
check-idphoto      6/6  hai tab, cắt nhanh 3×4/4×6/web luôn từ ảnh gốc
check-image-layer  9/9  ảnh khay, snap cạnh/tâm, blend, style, F5
check-layer-tools  4/4  Nén KB + Crop xử lý layer, preview theo layer
check-group        1/1  group opacity isolation
check-context-menu 16/16 chuột phải, Shift+F10, multi-select, history
check-groups       4/4  nhóm nhiều layer, chọn nhóm, kéo cả nhóm
check-download    3/3  header tải ảnh/preview/ZIP toàn bộ
check-switch-flicker PASS canvas không trống qua 10 tool
check-layout      PASS canvas/inspector/filmstrip cố định, film-row không scroll dọc
check-shortcuts   9/9  help, V/H toàn cục, B chỉ Edit, save, undo, zoom
check-v2          4/4  nén KB, chỉnh màu, che thông tin, nền & khung
check-pipeline    PASS nén KB → chỉnh màu → undo/redo
check-noflash     PASS 11 tool không nháy "Chưa có ảnh"
check-unified     21 tool mở tại chỗ, rail không trùng quick
smoke-client      5/5
smoke-new         4/4
inpaint-quality   PASS
```

`check-toolpage` và `check-persist` đã pass ở các vòng trước; lần chạy lại cuối bị
chặn bởi giới hạn **60 lượt/IP/ngày** (429), không phải lỗi code. Server toàn cục
vẫn còn lượt; giới hạn IP đặt lại 00:00 UTC.
