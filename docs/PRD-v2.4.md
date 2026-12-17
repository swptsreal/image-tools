# PRD v2.4 — Edit chuyên nghiệp (Photoshop-lite) & lộ trình Canva-lite / AI

**Trạng thái:** Đề xuất — kế hoạch phase tiếp theo  
**Ngày:** 16/12/2026  
**Liên quan:** [`V2-STATUS.md`](V2-STATUS.md) · [`PRD-v2.3.md`](PRD-v2.3.md) · [`V2.2-PROPOSALS.md`](V2.2-PROPOSALS.md)

---

## 1. Bối cảnh & mục tiêu

### 1.1 Hiện trạng (sau v2.3)

Bộ công cụ đã đủ dùng cơ bản:

- Editor một route `/editor`, mọi tool dùng chung `EditorShell` + `EditorCanvas` + filmstrip.
- Layer kiểu Photoshop: ảnh/logo/text/shape/sticker/QR/draw/brush, nhóm layer, opacity/blend, ẩn/khoá,
  multi-select, align/distribute, nhân bản, xuất layer, flatten/ZIP.
- Edit: 9 hình dựng sẵn, 4 loại bút + Tẩy khoét theo nét, sticker, template nhanh, vùng chọn đối tượng,
  tay nắm resize/xoay, smart guides, undo/redo.
- Màu: chỉnh màu/filter client-side, Histogram RGB/Luma, Color Palette, Eyedropper (`I`).
- Ảnh: Crop + Nắn thẳng + Phối cảnh 4 góc; xoá nền dạng mask; xoá vật thể MI-GAN; ảnh thẻ; nền & khung.
- Hạ tầng: Blob Store dedupe SHA-256, lịch sử snapshot IndexedDB, auto-save, F5 khôi phục; Command Palette;
  Gemini Agent BYOK (22+ tool); giao diện mobile/tablet (bottom sheet, pinch zoom, double-tap).
- Nguyên tắc xuyên suốt: **client-first, 0 lượt Cloudflare, không cần đăng nhập**.

### 1.2 Khoảng trống so với Photoshop / Canva

| Nhóm | Photoshop có | Canva có | Hiện tại |
| --- | --- | --- | --- |
| Vùng chọn & mặt nạ | Marquee, lasso, wand, layer mask, clipping mask, mask brush | Mask đơn giản trên ảnh | Có mask nền + lỗ tẩy object; chưa có vùng chọn/mask layer |
| Chỉnh màu không phá huỷ | Adjustment layer (Curves, Levels, HSL, Color Balance), LUT | Filter + điều chỉnh cơ bản | Chỉnh màu phá huỷ ở `AdjustPanel` + preset |
| Layer style | Stroke, shadow, glow, gradient overlay, bevel | Shadow/outline cơ bản | Shadow/outline rời rạc cho text/shape/ảnh |
| Chữ | Font library, spacing, box text, text on path | Font library, spacing, text box, chữ cong | 1 font (Be Vietnam Pro), chưa spacing/box |
| Hướng dẫn | Ruler, guide kéo tay, grid, snap | Grid/snap cơ bản | Smart guides động, chưa có ruler/guide cố định |
| Template / Brand | — | Template gallery, brand kit, multi-page, magic resize | 5 template nhanh chèn layer, chưa có gallery/multi-page |
| AI / Retouch | Generative fill, healing, retouch chân dung | Magic Studio | Agent BYOK dạng chat; chưa có thao tác trực tiếp theo vùng chọn |

### 1.3 Mục tiêu phase tiếp theo

1. **v2.4 — Photoshop-lite**: bổ sung nền tảng vùng chọn/mặt nạ, adjustment layer, layer style,
   chữ & font nâng cao, ruler/guide, preset màu/LUT. Tất cả chạy client-side, 0 lượt server.
2. **v2.5 — Canva-lite**: template gallery, multi-page/artboard, brand kit, magic resize, data merge CSV,
   SVG & tài nguyên.
3. **v2.6 — AI & Retouch**: thao tác AI trực tiếp theo vùng chọn (Gemini BYOK / ONNX local), thay nền,
   retouch chân dung, clone/heal, batch recipe.

**Không nằm trong mục tiêu ngay:** collaboration/realtime, comment, share link công khai (cần auth + server),
vector bezier/pen tool phức tạp kiểu Figma, CMYK/ICC in ấn chuyên nghiệp.

---

## 2. Nguyên tắc thiết kế & ràng buộc

- **0 lượt server** cho mọi tính năng v2.4; AI chỉ dùng BYOK hoặc model chạy trong trình duyệt.
- **Không cần đăng nhập**, dữ liệu lưu local (IndexedDB + Blob Store) và tự khôi phục sau F5.
- **Tương thích ngược**: document/layer cũ vẫn mở bình thường; trường mới có default an toàn;
  giữ tương thích kho `image-tools-blobs` (v1) và `pending` (v1).
- **Không hồi quy**: toàn bộ check Playwright hiện tại phải pass; đặc biệt `check-draw`,
  `check-mobile`, `check-blob-store`, `check-color-tools`, `check-history`, `check-mask`.
- **Hiệu năng**: thao tác kéo/xoay/vẽ vẫn preview trực tiếp trên canvas (rAF), chỉ commit 1 lần khi nhả;
  mask/adjustment nặng phải có cache/offscreen để không tụt FPS trên mobile/tablet.
- **Nhất quán UX**: mọi thao tác mới có mặt trong Command Palette, Context Menu (khi hợp lý),
  shortcut (nếu không đụng trình duyệt), inspector mobile bottom sheet và có check Playwright riêng.
- **Pháp lý**: chỉ self-host font OFL/Apache hoặc font người dùng tải lên; cảnh báo bản quyền khi upload.

---

## 3. Phạm vi v2.4 (chi tiết)

### 3.1 Bảng tổng hợp workstream

| # | Workstream | Ưu tiên | Công sức | Phụ thuộc |
| --- | --- | --- | --- | --- |
| W1 | Selection Engine + Fill/Gradient/Stroke | P0 | M/L | — |
| W2 | Layer Mask + Clipping Mask + Mask Brush | P0 | M/L | W1 |
| W3 | Adjustment Layer + Preset màu & LUT `.cube` | P0 | M | Công thức màu hiện có |
| W4 | Layer Styles (stroke, shadow, glow, gradient overlay) | P0 | M | W2 |
| W5 | Layer nâng cao (merge down, lock alpha, fill opacity, color tag) | P0 | S | — |
| W6 | Typography nâng cao (font library, spacing, box, auto-fit) | P0 | M | Blob Store |
| W7 | Rulers, Guides kéo tay, Grid & Snap | P0 | S/M | — |
| W8 | Shape nâng cao (gradient, dashed stroke, line cap/join) | P1 | S/M | W3 |
| W9 | Tích hợp Command Palette / Context Menu / Shortcut / Agent | P0 | S/M | W1–W8 |

**Ước lượng tổng:** 2–3 tuần cho 1 dev (M = 3–7 ngày, S = ≤2 ngày).

### 3.2 Chia mốc phát hành

- **v2.4.0 — Nền tảng vùng chọn & mặt nạ:** W1, W2, W5.
- **v2.4.1 — Màu & style không phá huỷ:** W3, W4, W8.
- **v2.4.2 — Chữ, thước & hoàn thiện:** W6, W7, W9 + test mobile.

---

### W1. Selection Engine + Fill / Gradient / Stroke

**Mục tiêu:** tạo vùng chọn pixel theo toạ độ document, dùng chung cho mask, fill, xoá, copy/cut.

**Công cụ chọn mới (thanh công cụ ngang):**

| Công cụ | Phím | Hành vi |
| --- | --- | --- |
| Chọn đối tượng (hiện có) | `V` | Chọn/kéo/resize/xoay layer như hiện tại |
| Marquee chữ nhật | `M` | Kéo tạo vùng chọn chữ nhật; giữ Shift để vuông |
| Marquee ellipse | `Shift+M` | Vùng chọn ellipse trong hộp kéo |
| Lasso tự do | `L` | Kéo nét tự do khép kín thành vùng chọn |
| Magic Wand | `W` | Click chọn vùng màu tương đồng theo tolerance trên layer/composite đang chọn |
| Bỏ chọn | `Escape` / `Ctrl/Cmd+D` | Xoá vùng chọn (đổi `mod+d` hiện đang nhân bản layer → chuyển nhân bản sang `Ctrl/Cmd+J`) |

- Hiển thị vùng chọn: viền “marching ants” hoặc nền xanh mờ trên overlay canvas, hoàn toàn ở chế độ
  Chọn/Vùng chọn, tự ẩn khi đổi mode khác hoặc click ngoài ảnh.
- **Feather** (làm mềm mép chọn) 0–64px; **Add / Subtract / Intersect** với vùng chọn hiện có
  (`Shift` = add, `Alt` = subtract).
- Lưu vùng chọn dạng **alpha mask** kích thước document (Uint8/Canvas); có bbox để tối ưu.

**Thao tác trên vùng chọn (context menu + Command Palette + phím):**

- `Delete` / `Backspace`: xoá pixel trong vùng chọn (destructive với raster layer;
  với text/shape/sticker tạo **layer mask** tương ứng để giữ non-destructive).
- `Ctrl/Cmd+C` → `Ctrl/Cmd+V`: copy phần pixel trong vùng chọn thành layer ảnh mới (`image` layer, đúng vị trí).
- `Ctrl/Cmd+X`: cut (copy + xoá như Delete).
- **Fill** (`Alt+Backspace` / menu): tô màu đặc, gradient linear/radial, hoặc pattern đơn sắc;
  chọn màu từ `drawColor` hoặc color picker.
- **Stroke**: viền theo biên vùng chọn (độ dày, màu, vị trí trong/ngoài).
- **Deselect** / **Reselect** (nhớ vùng chọn gần nhất trong phiên).
- Copy/paste luôn tạo layer ảnh mới; không sửa layer gốc.

**Gợi ý kỹ thuật:**

- Module mới `web/src/lib/selection.ts`: `SelectionMask { data: Uint8ClampedArray; width; height; bbox }`
  hoặc canvas alpha; helper: intersect/union/subtract/feather, `maskToPath()` cho marching ants,
  `extractPixels(canvas, mask)`, `applyMaskToCanvas(ctx, mask, mode)`.
- Vẽ overlay vùng chọn trong `paintScene` (ComposePanel) ở lớp trên cùng, dưới handle.
- Mount point: ComposePanel (Edit) + các panel có overlay (Crop, Redact, Canvas… nếu dùng lại).
  v2.4 bắt buộc hoạt động đầy đủ trong Edit; các panel khác có thể dùng chung API sau.

**Acceptance criteria:**

- Tạo được vùng chọn bằng 4 công cụ, feather, add/subtract; hiển thị đúng khi zoom/pan.
- Delete/fill/copy-cut-paste cho kết quả pixel đúng (kiểm tra pixel trên canvas sau commit).
- Undo/Redo khôi phục đúng cả layer mask mới tạo.
- Mobile/tablet: kéo chọn bằng cảm ứng được, handle/tolerance đủ lớn.

---

### W2. Layer Mask + Clipping Mask + Mask Brush

**Mục tiêu:** mặt nạ không phá huỷ cho mọi loại layer, tái dùng nền tảng mask/lỗ tẩy hiện có.

**Layer Mask:**

- Mỗi layer (text/shape/sticker/logo/image/draw/brush/adjustment) có thể gắn `mask`:
  - `enabled: boolean`, `linked: boolean`, `ref: string` (PNG alpha lưu Blob Store, dạng `blob-ref://sha256`),
    `feather?: number`.
- Thumbnail mask hiển thị cạnh thumbnail layer trong LayerDock, có badge khi mask đang bật;
  click chọn mask hoặc layer; `Shift+click` tạm tắt mask; menu: xoá mask, đảo mask, áp dụng mask (rasterize).
- **Mask Brush**: khi mask được chọn, dùng cọ/màu đen để ẩn, trắng để hiện (hoặc chọn “Paint mask” trong
  inspector). Hỗ trợ cỡ cọ, độ mềm (hardness), opacity; preview trực tiếp trên canvas khi kéo,
  commit 1 lần (cùng cơ chế `paintLive`/`drawMaskedOverlay` hiện có).
- Tạo mask từ vùng chọn W1: “Tạo mask từ vùng chọn” (vùng chọn trắng, ngoài đen) và ngược lại.
- Áp dụng mask đúng với: rotate/mirror, resize, move, nhóm, flatten/export layer/ZIP.

**Clipping Mask:**

- Layer có `clippedTo?: string | null` (id của layer/group làm base). Layer bị clip chỉ hiển thị trong
  phần alpha của base; kéo layer con vào base trên LayerDock sẽ tự set `clippedTo` (hoặc menu
  “Tạo clipping mask” / `Alt+Ctrl+G`).
- Hỗ trợ chuỗi clip nhiều layer vào cùng 1 base; ẩn/xoá base → các layer clip ẩn theo.
- LayerDock hiển thị mũi tên clip (↳) và thụt lề.

**Rendering pipeline (cập nhật `drawOne` / `renderLayers`):**

```
content
  → (nếu là adjustment: áp dụng, xem W3)
  → layer mask: destination-in (alpha mask)
  → clipping: source-atop lên base (render base trước, hoặc composite theo vùng alpha)
  → layer style: outer/inner shadow, glow, stroke, gradient overlay
  → opacity / fillOpacity / blend mode
```

- Tối ưu: cache offscreen cho layer có mask/clip, invalidate khi layer/mask đổi; không dùng lại
  `eraseHoles` (giữ nguyên cho tẩy object để tương thích ngược).
- Đảm bảo export SVG/PNG/ZIP, flatten và preview toàn document áp dụng mask/clip.

**Acceptance criteria:**

- Gắn layer mask, vẽ mask brush (đen ẩn/trắng hiện), tắt/bật, xoá, áp dụng mask; F5 giữ mask qua Blob Store.
- Clipping mask: layer trên bị giới hạn trong alpha của base (test pixel ngoài base biến mất).
- Undo/Redo, nhân bản layer, move/resize/xoay đều giữ mask/clip đúng.
- Mobile: paint mask bằng cảm ứng mượt, nút toggle mask đủ lớn.

---

### W3. Adjustment Layer + Preset màu & LUT `.cube`

**Mục tiêu:** chỉnh màu không phá huỷ theo lớp/nhóm và dùng lại preset.

**Adjustment layer:**

- Layer type mới `adjust` (`type: 'adjust'`) với:
  - `adjustment: 'curves' | 'levels' | 'hsl' | 'colorBalance' | 'brightnessContrast'` (tối thiểu Curves, Levels, HSL).
  - `params`: object tham số chuẩn hoá; `clipTo?`: nếu set thì chỉ áp dụng cho layer đó, ngược lại
    áp dụng cho toàn bộ composite phía dưới (trong cùng group nếu nằm trong group).
- Inspector riêng cho adjustment layer: kéo điểm Curves, Levels (input black/white/gamma, output),
  HSL (hue/sat/light theo 6 dải màu + master), Color Balance (shadow/mid/highlight).
- Hỗ trợ `opacity`, `blendMode`, `mask` (W2) để giới hạn vùng chỉnh.
- Live preview nhanh: áp dụng công thức pixel trên canvas preview, cache composite dưới adjustment.
- Khi export/flatten: áp dụng vào bitmap cuối (không xuất adjustment layer rời).

**Preset & LUT:**

- Preset màu dựng sẵn + **lưu preset người dùng** (localStorage/IndexedDB): tên, tham số, nhóm;
  áp vào Adjustment layer hoặc áp nhanh vào ảnh (destructive qua pipeline).
- Import file **`.cube`** (1D hoặc 3D LUT, giới hạn kích thước/vùng giá trị; cảnh báo file lỗi);
  lưu trong Blob Store/localStorage. Áp dụng LUT bằng bảng nội suy tam tuyến (trilinear) trên pixel.
- Xuất preset JSON để chia sẻ; xuất `.cube` không bắt buộc v2.4 (P1).
- Chỉnh màu phá huỷ hiện có trong `AdjustPanel` giữ nguyên; bổ sung nút “Chuyển thành adjustment layer”
  (khi ở Edit).

**Acceptance criteria:**

- Thêm adjustment layer Curves/HSL từ menu/Command Palette; chỉnh tham số thấy canvas đổi ngay.
- Adjustment nằm trong group chỉ ảnh hưởng group đó; clipping chỉ ảnh hưởng layer base.
- Lưu/áp preset, import `.cube`, F5 vẫn khôi phục adjustment layer + preset.
- Xuất PNG/ZIP/flatten áp dụng đúng hiệu ứng; không tăng lượt server.

---

### W4. Layer Styles

**Mục tiêu:** hiệu ứng không phá huỷ cho text/shape/sticker/logo/image/adjustment (và draw nếu rẻ).

**Thuộc tính `style` bổ sung cho layer:**

| Style | Tham số |
| --- | --- |
| Stroke | màu, độ dày, vị trí (outside/center/inside), opacity |
| Drop shadow | màu, blur, offset X/Y, opacity, spread |
| Inner shadow | màu, blur, offset X/Y, opacity |
| Outer glow | màu, blur, opacity |
| Gradient overlay | 2+ màu, góc, opacity, blend mode |
| Bevel/emboss (P1) | depth, size, angle, highlight/shadow màu |

- Inspector bổ sung mục **Layer Style** dạng accordion; bật/tắt từng style; reset; copy/paste style
  giữa các layer (context menu “Copy layer style / Paste layer style”).
- Render trong offscreen đúng thứ tự: nội dung → mask/clip → outer styles (shadow/glow/stroke ngoài)
  → inner styles → gradient overlay; giữ tương thích `shadow`/`outline` hiện có cho layer cũ.
- Preset style nhanh (P1): “Viền trắng”, “Bóng mềm”, “Neon”, “3D nhẹ”.

**Acceptance criteria:**

- Bật stroke/shadow/glow/gradient overlay trên text và shape, thấy đúng trên canvas + export.
- Copy/paste style hoạt động; xoá style trả về như cũ; F5 giữ style.
- Không làm chậm kéo layer đáng kể (cache offscreen style).

---

### W5. Layer nâng cao

- **Merge down** (`Ctrl/Cmd+E`): gộp layer đang chọn xuống layer ngay dưới (hoặc base của clipping);
  layer kết quả là ảnh raster mới (hoặc shape/text nếu cùng loại? v2.4: raster `image`), giữ vị trí/tên,
  có undo; cảnh báo khi layer dưới bị khoá/ẩn hoặc nằm trong group khác.
- **Lock transparency** (`lockAlpha`): khoá pixel trong suốt để vẽ/fill chỉ tác động pixel đã có;
  hiển thị icon trong LayerDock, áp dụng trong paint/draw/fill.
- **Fill opacity** (`fillOpacity` 0–1) tách khỏi `opacity`: opacity áp cho cả style, fill opacity chỉ áp
  cho nội dung layer. Mặc định = 1, hỗ trợ cho shape/text/image.
- **Color tag layer** (`colorTag`): 8 màu như Photoshop, chấm màu trên LayerDock, lọc nhanh (P2).
- **Rename / Duplicate / Delete nhóm** giữ nguyên; thêm **Select all layers** (`Ctrl/Cmd+Alt+A`), 
  **Deselect all**.

**Acceptance criteria:** merge down tạo đúng pixel, undo lại như cũ; fill opacity thay đổi không ảnh hưởng
bóng đổ; lock alpha ngăn fill vùng trong suốt; color tag lưu F5.

---

### W6. Typography nâng cao

- **Font library**:
  - Self-host bộ font OFL/Apache phổ biến dạng woff2/ttf (Be Vietnam Pro, Inter, Roboto, Montserrat,
    Playfair Display, Lora, Oswald, Pacifico…; mỗi font 2–3 weight, lazy-load qua `FontFace`/`@font-face`,
    cache Blob Store/CDN local).
  - `fontId`/`fontFamily` lưu trên `TextOverlay`; fallback font hiện tại.
  - Upload font `.ttf/.otf/.woff2` (≤ 5MB): đăng ký `FontFace`, lưu blob vào Blob Store, quản lý danh sách
    “Font của tôi” (xoá, đổi tên, cảnh báo bản quyền; không upload lên server).
- **Thuộc tính text mới**: `letterSpacing` (px/em), `lineHeight` (hệ số), `textAlign` (left/center/right),
  `verticalAlign` (top/middle/bottom), `boxWidth` (text box tự wrap), `autoFit` (tự giảm font khi tràn box),
  `padding`, `backgroundRadius`.
- **Hiệu ứng chữ** (dùng W4 style): gradient fill (linear/radial nhiều màu), stroke/text outline nhiều lớp
  (P1), shadow preset; chữ cong/text on path để v2.5.
- Inspector chữ chia nhóm: Nội dung · Font & cỡ · Giãn cách & căn · Box & auto-fit · Màu & hiệu ứng.
- Chọn font/weight bằng select có preview (hoặc dropdown cuộn), tìm kiếm font; nhớ font gần dùng.

**Acceptance criteria:** đổi font/weight/spacing/line-height/align/box wrap trên canvas đúng ngay,
“đo lại” kích thước box khi sửa nội dung; upload font hoạt động và F5 vẫn dùng được; nhiều text layer
cùng font không nhấp nháy.

---

### W7. Rulers, Guides kéo tay, Grid & Snap

- **Ruler** ngang (trên canvas) và dọc (trái canvas), đơn vị px, số tick theo zoom/pan; ẩn/hiện.
- **Guides kéo tay**: kéo từ ruler vào canvas tạo guide ngang/dọc; kéo lại để di chuyển; kéo ra ngoài
  hoặc menu để xoá; đúp/chuột phải để khoá; lưu `guides` trong document + snapshot (F5 giữ).
- **Grid**: bật/tắt grid nền (kích thước ô cấu hình: 8/10/16/20/32px hoặc tự nhập); grid chỉ là overlay,
  không xuất file.
- **Snap** mở rộng: ưu tiên snap vào guide, grid, cạnh/tâm canvas và layer khác; hiển thị guide line
  màu accent khi bám; giữ `Ctrl/Cmd+;` bật/tắt toàn bộ snap như hiện tại.
- **Ruler origin**: (0,0) tại góc trên-trái ảnh; khi xoay/crop/resize document, guide cập nhật theo
  transform hiện có.
- Toolbar/menu View: “Hiện thước”, “Hiện grid”, “Xoá tất cả guide”, “Thiết lập grid”.
- Shortcut mới tránh đụng trình duyệt: dùng Command Palette + menu; `Ctrl/Cmd+'` hiện/ẩn guide (ghi chú
  kiểm tra browser), `Ctrl/Cmd+Alt+G` tạo clipping mask (W2), `Ctrl/Cmd+E` merge down, `Ctrl/Cmd+D` deselect.

**Acceptance criteria:** kéo guide từ ruler, layer snap đúng vào guide; ẩn/hiện grid không ảnh hưởng export;
F5 giữ guides/grid; mobile: grid/guide hiển thị đúng, không cản thao tác cảm ứng.

---

### W8. Shape nâng cao (P1)

- `ShapeOverlay` bổ sung: `fillGradient` (linear/radial, nhiều stop), `strokeDash` (mảng dash/gap),
  `lineCap` (butt/round/square), `lineJoin` (miter/round/bevel), `strokeGradient` (P2).
- Corning radius đã có cho rect; bổ sung bo góc từng góc (P2).
- Hỗ trợ xuất SVG cho shape đơn giản (khi làm export SVG ở v2.5) — chuẩn bị dữ liệu từ bây giờ.
- Inspector: color picker thường + tab gradient; select kiểu nét/chấm; preview ngay.
- Tái dùng `drawShape` cho cả `drawOverlayContent` (ComposePanel) và `renderLayers` (export).

**Acceptance criteria:** gradient + dashed stroke + line cap/join render đúng ở canvas, layer export PNG và
flatten; F5 giữ thuộc tính.

---

### W9. Tích hợp hệ sinh thái editor

- **Command Palette**: thêm lệnh cho mọi thao tác W1–W8 (tiếng Việt không dấu):
  “chon tat ca”, “bo chon”, “ve vung chon”, “xoa vung chon”, “tao mask tu vung chon”,
  “them adjustment curves”, “luu preset mau”, “import lut”, “gop xuong”, “khoa trong suot”,
  “hien thuoc”, “hien grid”, “xoa guide”…
- **Context Menu**: LayerDock (tạo mask, xoá/đảo/áp dụng mask, clipping mask, merge down,
  lock alpha, copy/paste layer style, color tag, chuyển thành adjustment layer), canvas (fill/stroke/
  copy/cut/paste/deselect), ruler/guide.
- **Shortcut** mới + cập nhật `ShortcutHelp`; tránh xung đột trình duyệt (ưu tiên dùng khi focus trong editor).
- **Gemini Agent tools** mới (BYOK):
  `select_region` (rect/ellipse/lasso?), `fill_selection`, `delete_selection`, `create_layer_mask`,
  `toggle_clip`, `add_adjustment_layer`, `set_text_style`, `set_layer_style`, `merge_down`,
  `add_guide`/`clear_guides`, `import_font` (nếu an toàn) — cập nhật schema + mô tả.
- **Mobile/tablet**: selection tools trong thanh công cụ cuộn ngang; thanh tuỳ chọn vùng chọn
  (Deselect/Feather/Fill) gọn phía trên canvas; bottom sheet chứa inspector adjustment/style/font;
  mọi nút ≥ 36–44px; pinch/double-tap vẫn hoạt động khi có vùng chọn.
- **Hiệu năng**: cache ảnh nền đã có; thêm cache offscreen cho layer có mask/clip/style và cache kết quả
  adjustment; giới hạn kích thước ảnh preview (downscale khi kéo) nếu cần; commit 1 lần khi nhả chuột.

---

## 4. Thay đổi dữ liệu & lưu trữ

### 4.1 Model layer mở rộng (`web/src/lib/layers.ts`)

```ts
type LayerType =
  | "text" | "shape" | "sticker" | "logo" | "image" | "draw" | "brush"
  | "adjust";

interface LayerMask {
  enabled: boolean;
  linked: boolean;
  /** PNG alpha, thường là blob-ref://<sha256> trong Blob Store. */
  ref: string;
  feather?: number;
}

interface LayerStyle {
  stroke?: { color: string; width: number; position: "outside" | "center" | "inside"; opacity?: number };
  dropShadow?: { color: string; blur: number; x: number; y: number; opacity: number; spread?: number };
  innerShadow?: { color: string; blur: number; x: number; y: number; opacity: number };
  glow?: { color: string; blur: number; opacity: number };
  gradientOverlay?: { stops: { offset: number; color: string }[]; angle: number; opacity?: number; blendMode?: string };
}

interface AdjustmentOverlay extends BaseOverlay {
  type: "adjust";
  adjustment: "curves" | "levels" | "hsl" | "colorBalance";
  params: Record<string, unknown>;
}

// BaseOverlay bổ sung:
mask?: LayerMask;
clippedTo?: string | null;
lockAlpha?: boolean;
fillOpacity?: number;
colorTag?: "red" | "orange" | "yellow" | "green" | "blue" | "purple" | "pink" | "gray" | null;
style?: LayerStyle;
```

- `TextOverlay`: `fontId`, `fontFamily`, `fontWeight`, `letterSpacing`, `lineHeight`, `textAlign`,
  `verticalAlign`, `boxWidth`, `boxHeight?`, `autoFit`, `padding`, `gradient?`.
- `ShapeOverlay`: `fillGradient?`, `strokeDash?`, `lineCap?`, `lineJoin?`.
- Document/mở rộng `PendingFile` + snapshot IDB: `guides: Guide[]`, `grid: { visible; size; snap }`,
  `rulers: boolean`; default khi đọc bản cũ để không lỗi migration.
- Selection không lưu vào history/document; chỉ trong phiên (có thể lưu “vùng chọn gần nhất”).
- Mask/font/LUT dùng Blob Store `blob-ref://sha256` khi có thể; đảm bảo GC không xoá nhầm blob đang
  được tham chiếu bởi snapshot/document.

### 4.2 Rendering & module mới

| Module | Vai trò |
| --- | --- |
| `web/src/lib/selection.ts` | Tạo/ hợp nhất/ trừ/ feather vùng chọn; extract pixel; mask → path/ants |
| `web/src/lib/layer-mask.ts` | Tạo/đảo/áp dụng mask, cache offscreen, tương tác Blob Store |
| `web/src/lib/adjustments.ts` | Công thức Curves/Levels/HSL/ColorBalance + LUT `.cube` |
| `web/src/lib/layer-style.ts` | Render stroke/shadow/glow/gradient overlay trong offscreen |
| `web/src/lib/fonts.ts` | Registry font self-host + upload `FontFace`, lazy load, cache |
| `web/src/lib/guides.ts` | Guide/grid helpers + snap targets |
| `web/src/components/*` | SelectionToolbar/Overlay, MaskThumb, AdjustmentPanel, StylePanel, FontPicker, Ruler/Guides |
| Cập nhật | `ComposePanel.tsx`, `LayerDock.tsx`, `EditorCanvas.tsx`, `render-layers.ts`, `layers.ts`, `styles.css`, `CommandPalette.tsx`, `ContextMenu.tsx`, `Layout.tsx`, `agent/tools.ts` |

---

## 5. Kiểm thử & tiêu chí nghiệm thu v2.4

### 5.1 Script Playwright mới (đã triển khai)

- `web/scripts/check-selection.mjs` — marquee/ellipse/lasso/magic wand, feather, add/subtract/intersect, fill, copy/cut/paste, deselect, undo.
- `web/scripts/check-mask-clip.mjs` — tạo mask từ vùng chọn, mask brush trắng/tẩy, toggle/xoá mask, clipping mask, F5.
- `web/scripts/check-adjustments-style.mjs` — Edit inspector chia 4 tab (Vẽ / Thêm / Lớp / Hiệu ứng) tách nội dung gọn, không còn mục Điều chỉnh màu; công cụ Chỉnh màu có 2 tab (Bộ lọc / Lớp điều chỉnh) + adjustment HSL, preset màu, lưu preset, Curves kéo điểm, LUT `.cube`, layer style stroke/shadow/glow/gradient overlay.
- `web/scripts/check-typography-guides.mjs` — font library + upload font, spacing/line-height/align/box/auto-fit, ruler kéo guide, grid, snap layer vào guide, F5.
- `web/scripts/check-layer-advanced.mjs` — merge down + undo, lock alpha, fill opacity, color tag, shape gradient/dash/cap/join.
- `web/scripts/check-v24-integration.mjs` — ShortcutHelp, Command Palette, Context Menu LayerDock (style copy/paste, color tag, lock alpha, mask, clipping, merge down + undo).
- `web/scripts/check-v24-agent.mjs` — Gemini Agent mock: schema 11 tool mới + luồng select/fill/adjust/mask/style/text/guide/clip/merge/delete/clear.
- `web/scripts/check-mobile.mjs` — bổ sung kiểm tra vùng chọn/tô/adjustment/style trên mobile bottom sheet, touch target, không tràn ngang; giữ pinch zoom + double-tap.
### 5.2 Hồi quy bắt buộc

Phải pass toàn bộ bộ check hiện có (tối thiểu):
`check-draw`, `check-mobile`, `check-blob-store`, `check-color-tools`, `check-qr`, `check-perspective`,
`check-command-submenu`, `check-compose`, `check-history`, `check-mask`, `check-transform`, `check-rotate`,
`check-group`, `check-groups`, `check-layer-tools`, `check-image-layer`, `check-download`, `check-context-menu`,
`check-shortcuts`, `check-layout`, `check-switch-flicker`, `check-pipeline`, `check-v2`, `smoke-client`,
`smoke-new`, `inpaint-quality`.

### 5.3 Định nghĩa hoàn thành (DoD) cho mỗi workstream

- Có UI + lưu/F5 + undo/redo + export/flatten đúng.
- Có Command Palette + context menu (nếu hợp lý) + shortcut (nếu không đụng browser).
- Có check Playwright riêng + không hồi quy check cũ; `npm run typecheck` + `npm run build` pass.
- Chạy tốt trên desktop 1440×900, mobile 390×844 và tablet 820×1180 (không tràn ngang).
- Không gọi server/Cloudflare (0 lượt); không thêm dependency nặng nếu chưa cần.
- Cập nhật README + `docs/V2-STATUS.md` + PRD liên quan.

---

## 6. Rủi ro & giảm thiểu

| Rủi ro | Mức | Giảm thiểu |
| --- | --- | --- |
| Mask/clip/adjustment làm chậm vẽ/kéo trên mobile | Cao | Offscreen cache theo layer; preview downscale khi kéo; commit 1 lần; benchmark FPS trên mobile giả lập |
| Phình Blob Store do mask/LUT/font | Trung bình | Dedupe SHA-256; giới hạn kích thước upload font/LUT; GC blob mồ côi khi xoá layer/snapshot |
| Vùng chọn nhiều pixel tốn RAM (ảnh 40MP) | Trung bình | Lưu mask 8-bit/binary, bbox crop, downscale khi preview; cảnh báo ảnh quá lớn (MAX_PIXELS hiện có 40M) |
| Xung đột phím tắt với trình duyệt | Thấp | Ưu tiên Command Palette/context menu; không ghi đè `Ctrl/Cmd+S/Z/C/V`; test trên Chrome/Safari/Firefox |
| Font upload vi phạm bản quyền | Trung bình | Thông báo rõ font do người dùng tự chịu trách nhiệm; chỉ self-host font OFL/Apache; không upload server |
| LUT `.cube` lỗi/độc hại | Thấp | Validate kích thước/giá trị, giới hạn 256KB, báo lỗi thân thiện, không eval |
| Phá vỡ document/layer cũ | Cao | Field mới optional có default; test mở document v1/v2.3; không đổi ý nghĩa field cũ |
| UI inspector quá dài trên mobile | Trung bình | Gom nhóm accordion (Style/Adjustment/Text), bottom sheet cuộn, mục thường dùng lên đầu |
| Thay đổi render ảnh hưởng export/flatten | Cao | Thống nhất 1 pipeline trong `ComposePanel.drawOverlayContent` + `render-layers.drawOverlay`; test pixel export |

---

## 7. Lộ trình tiếp theo (v2.5, v2.6)

### v2.5 — Canva-lite (3–4 tuần)

Chi tiết đặc tả: [`PRD-v2.5.md`](PRD-v2.5.md).

| Tính năng | Mô tả | Ghi chú kỹ thuật |
| --- | --- | --- |
| **Template Gallery** | Thư viện template có danh mục, thumbnail, preview, tìm kiếm; tạo mới từ template | Lưu JSON + thumbnail Blob Store; mở rộng `TEMPLATES` hiện có |
| **Multi-page / Artboard** | Nhiều trang trong một document, nhân bản/xoá/đổi thứ tự trang, đổi kích thước cả bộ | `document.pages[]`; filmstrip chuyển thành page strip hoặc tab |
| **Brand Kit** | Bộ màu, font, logo lưu local; áp nhanh vào text/shape | localStorage/IndexedDB; preset màu từ W3 |
| **Magic Resize** | 1:1 ↔ 4:5 ↔ 9:16… + gợi ý sắp xếp lại layer | Transform layer, heuristic neo theo tỉ lệ |
| **Data Merge / CSV** | Tạo hàng loạt từ template + CSV, xuất ZIP | Client-side, dùng Blob Store/lưu file kết quả tạm |
| **Lưu thiết kế thành template / import-export JSON** | Chia sẻ quy trình | JSON + ảnh blob refs |
| **SVG import/export + bộ tài nguyên** | Import SVG thành layer vector/ảnh, export SVG; thêm icon/illustration/frame | Parser SVG nhẹ hoặc raster hóa + metadata vector |
| **Text on path / chữ cong** | Chữ theo đường cong | Biến đổi từng glyph theo path |
| **Preset xuất theo kênh** | Instagram, Shopee, Facebook, PDF in DPI/bleed | Mở rộng `DownloadButton`/render-layers |

### v2.6 — AI & Retouch (3–4 tuần)

| Tính năng | Cách làm |
| --- | --- |
| **Generative Fill / Expand / xoá theo vùng chọn** | Dùng selection W1/W2 + Gemini BYOK (agent đã có) hoặc ONNX local; fallback MI-GAN |
| **Thay nền / thay bầu trời** | Segmentation MediaPipe/ONNX; Cloudflare Images `segment` khi cần |
| **Retouch chân dung** | MediaPipe FaceMesh: làm mịn da, mắt/răng, xoá mụn nhẹ; chạy local |
| **Clone stamp / healing brush / spot heal** | Brush + texture synthesis đơn giản trên canvas |
| **AI Upscale / khử noise / làm nét** | Tận dụng Cloudflare upscale hiện có + denoise client |
| **Text-to-image / text-to-background** | BYOK Gemini hoặc Cloudflare Workers AI nếu có ngân sách |
| **Batch recipe** | Lưu chuỗi thao tác (pipeline) rồi áp cho nhiều ảnh, xuất ZIP |

---

## 8. Thứ tự thực hiện đề xuất cho v2.4

1. Chốt data model + migration optional fields (`layers.ts`, `files.tsx`, snapshot IDB) — nền móng cho mọi W.
2. **W5** (layer nâng cao) nhanh, làm trước để có merge down/lock alpha/color tag.
3. **W1** Selection Engine → **W2** Layer/Clipping Mask + Mask Brush (dùng selection để tạo mask).
4. **W4** Layer Styles → **W3** Adjustment Layer + Preset/LUT (dùng chung offscreen pipeline).
5. **W6** Typography + **W7** Rulers/Guides/Grid.
6. **W8** Shape nâng cao (P1).
7. **W9** Command Palette/Context Menu/Shortcut/Agent + mobile + test toàn bộ.
8. Cập nhật README, `V2-STATUS.md`, chạy `npm run typecheck`, `npm run build`, toàn bộ Playwright checks;
   deploy khi xanh.

---

## 9. Liên kết

- Trạng thái triển khai: [`V2-STATUS.md`](V2-STATUS.md)
- PRD v2.3: [`PRD-v2.3.md`](PRD-v2.3.md)
- Đề xuất layer nâng cao trước đó: [`V2.2-PROPOSALS.md`](V2.2-PROPOSALS.md)
- Tài liệu Agent BYOK: [`GEMINI-DIRECT.md`](GEMINI-DIRECT.md)
- Kiến trúc Cloudflare: [`CLOUDFLARE_SOLUTION.md`](CLOUDFLARE_SOLUTION.md)
