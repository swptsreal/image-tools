# PRD v2.5 — Canva-lite: Template Gallery, Multi-page, Brand Kit, Magic Resize, CSV, SVG & Preset xuất

**Trạng thái:** Đã triển khai (17/12/2026)  
**Ngày:** 17/12/2026  
**Liên quan:** [`V2-STATUS.md`](V2-STATUS.md) · [`PRD-v2.4.md`](PRD-v2.4.md) · [`PRD-v2.3.md`](PRD-v2.3.md) · [`GEMINI-DIRECT.md`](GEMINI-DIRECT.md)

---

## 1. Bối cảnh & mục tiêu

### 1.1 Hiện trạng (sau v2.4)

- Editor một route `/editor`, tool client dùng chung `EditorShell` + `EditorCanvas` + `Filmstrip` + `LayerDock`;
  mọi panel thao tác trên `PendingFile` (một ảnh = một document trong khay) với `background` raster + layer object.
- Edit v2.4 (Photoshop-lite) đã có: vùng chọn (marquee/ellipse/lasso/wand + add/subtract/intersect/feather),
  fill/gradient, copy/cut/paste; layer mask + clipping + mask brush; adjustment layer Curves/Levels/HSL/LUT;
  layer style (stroke/shadow/glow/gradient overlay); merge down, lock alpha, fill opacity, color tag;
  typography nâng cao (font self-host/Google/upload, spacing, line-height, box, auto-fit);
  ruler/guide/grid + snap; shape gradient/dash/cap/join.
- Inspector Edit chia **4 tab Vẽ / Thêm / Lớp / Hiệu ứng**; công cụ **Chỉnh màu & filter** chia **2 tab
  Bộ lọc / Lớp điều chỉnh**.
- Hạ tầng: Blob Store dedupe SHA-256 (`image-tools-blobs` v1), `image-tools` v1 store `pending` với history
  snapshot 10 bước / 100MB, auto-save, F5 khôi phục; Command Palette (`Ctrl/Cmd+Shift+P`), Context Menu
  hỗ trợ submenu, ShortcutHelp; Gemini Agent BYOK 33 tool; mobile/tablet bottom sheet, pinch zoom, double-tap.
- Nguyên tắc xuyên suốt: **client-first, 0 lượt Cloudflare, không cần đăng nhập**.
- Hiện có 5 template nhanh (Sale, Quote, Story, Sản phẩm, Minimal) chèn layer vào ảnh đang mở qua select
  “Chèn template” trong tab **Thêm**; chưa có thư viện mẫu, nhiều trang, brand kit, data merge hay SVG.

### 1.2 Khoảng trống so với Canva

| Nhóm | Canva có | Hiện tại v2.4 | v2.5 bổ sung |
| --- | --- | --- | --- |
| Template | Thư viện mẫu theo danh mục, tìm kiếm, preview, mẫu tự tạo | 5 template nhanh chèn layer | Template Gallery (built-in + “Của tôi”), lưu thiết kế thành mẫu, `.itdesign` import/export |
| Multi-page | Nhiều trang trong một thiết kế, nhân bản/xoá/đổi thứ tự | 1 ảnh = 1 document; filmstrip là nhiều ảnh rời | Trang trong document, PageBar nổi, undo/F5, xuất nhiều trang |
| Brand Kit | Bộ màu, font, logo dùng chung | Bảng màu chủ đạo + màu gần đây + font library | Brand Kit local: màu, font, logo; áp nhanh vào layer |
| Magic Resize | Đổi tỉ lệ tự động sắp xếp lại layer | Crop/Canvas đổi khung thủ công, transform affine đơn thuần | Magic Resize neo theo tỉ lệ, preview, all pages |
| Data Merge | Tạo hàng loạt từ mẫu + bảng dữ liệu | Chưa có | CSV client-side → nhiều trang / ZIP / PDF |
| SVG & tài nguyên | Import/export SVG, icon/frame/illustration library | QR xuất SVG; 10 sticker Lucide | Import SVG an toàn, export SVG vector/fallback, thư viện tài nguyên |
| Chữ cong | Text on path, uốn chữ | Text box, wrap, auto-fit | Chữ trên cung tròn / vòng tròn / đường cong |
| Preset xuất | Kích thước theo kênh, PDF in, bleed | Tải ảnh JPEG/PNG/WebP/AVIF + ZIP ảnh | Preset mạng xã hội/sàn TMĐT/in ấn, PDF nhiều trang, SVG |

### 1.3 Mục tiêu v2.5

1. **Multi-page / Artboard:** nhiều trang trong một thiết kế; thêm, nhân bản, đổi tên, đổi thứ tự, xoá,
   chuyển trang; undo/redo và F5 giữ đủ trang; export nhiều trang.
2. **Template Gallery:** thư viện mẫu built-in theo danh mục + tìm kiếm + preview; tạo thiết kế mới từ mẫu;
   lưu thiết kế hiện tại thành mẫu người dùng; nhập/xuất `.itdesign` (zip JSON + assets).
3. **Brand Kit:** bộ màu, font, logo lưu local; áp nhanh vào text/shape/draw/QR/logo; F5 giữ nguyên.
4. **Magic Resize:** đổi kích thước thiết kế theo preset tỉ lệ với thuật toán neo thông minh, preview trước khi áp;
   áp cho trang hiện tại hoặc toàn bộ trang; một bước undo.
5. **Data Merge / CSV:** trộn dữ liệu từ CSV vào placeholder `{{Tên cột}}` của trang mẫu thành nhiều trang mới,
   xuất ZIP ảnh hoặc PDF; hoàn toàn client-side.
6. **SVG import/export + bộ tài nguyên:** nhập SVG an toàn (raster hóa + giữ nguồn vector), xuất SVG
   (vector cho layer hỗ trợ, fallback raster cho phần phức tạp), thư viện icon/hình trang trí/khung/nền.
7. **Text on path / chữ cong:** chữ theo cung tròn, vòng tròn, đường cong mềm; preview/export/F5/undo nhất quán.
8. **Preset xuất theo kênh:** Instagram, Facebook, TikTok, YouTube, Shopee/Lazada, avatar, in A4 300 DPI
   (kèm bleed), PDF nhiều trang; không gọi server.

Tất cả tính năng v2.5 chạy **client-side, 0 lượt Cloudflare, không cần đăng nhập**, tương thích ngược document
v2.3/v2.4, giữ toàn bộ kiểm thử v2.4 xanh và không làm dài thêm thanh công cụ inspector Edit.

### 1.4 Không nằm trong mục tiêu v2.5

- Collaboration realtime, comment, share link công khai, đồng bộ tài khoản/cloud (cần auth + server).
- Trình vẽ vector tự do kiểu Figma (pen tool/bezier nodes đầy đủ, boolean path); SVG explode chỉ ở mức P1.
- CMYK/ICC chuyên in ấn, crop marks tự động (bleed đơn giản có ở P0; crop marks để P1).
- Kho ảnh stock/illustration tải từ internet; AI tạo ảnh/generative fill/retouch (thuộc v2.6).
- Thay đổi cấu trúc 4 tab inspector Edit v2.4 hoặc 2 tab Chỉnh màu v2.4.
- Lưu thư viện mẫu/template/brand kit lên server.

---

## 2. Nguyên tắc thiết kế & ràng buộc

- **0 lượt server:** mọi tính năng v2.5 không gọi Cloudflare API, không gọi `/api/jobs`, không cần đăng nhập.
  Ngoại lệ duy nhất giữ nguyên từ trước: người dùng chủ động chọn tải AVIF (vẫn dùng 1 lượt, có cảnh báo rõ).
- **Tương thích ngược:** giữ nguyên `image-tools` (v1, store `pending`) và `image-tools-blobs` (v1); chỉ thêm
  field optional; document v2.3/v2.4 không có `pages` tự động mở như thiết kế 1 trang; field cấp document cũ
  (`file`, `url`, `layers`, `groups`, `activeLayerId`, `layersJson`, `groupsJson`, `history`) tiếp tục được
  ghi mirror cho trang đang hoạt động để mọi tool/panel/check cũ hoạt động.
- **Không hồi quy v2.4:** giữ 4 tab inspector Edit (`Vẽ|Thêm|Lớp|Hiệu ứng`), 2 tab Chỉnh màu
  (`Bộ lọc|Lớp điều chỉnh`), select “Chèn template” cũ trong tab Thêm, các nhãn nút `.download-pop` /
  “Tải ảnh này” của DownloadButton; `check-layout` phải pass nên UI thiết kế mới không làm đổi kích thước
  `.canvas-shell`, `.filmstrip`, `.inspector`.
- **Nhất quán UX:** mọi thao tác v2.5 có mặt trong Command Palette (tìm tiếng Việt không dấu), Context Menu nơi
  hợp lý, ShortcutHelp cho phím mới tối thiểu; mobile/tablet dùng bottom sheet/full-screen sheet, touch target
  ≥ 36–44px, không tràn ngang; Escape đóng dialog ở capture phase như ContextMenu/QrModal hiện tại.
- **Hiệu năng:** không thêm dependency nặng (dùng lại `fflate`, `pdf-lib`, `uqr`, `lucide-react`; CSV/SVG parser
  tự viết); thumbnail lazy + cache; export/merge chạy chunk có progress/cancel; giới hạn kích thước rõ ràng.
- **An toàn & pháp lý:** SVG được sanitize và không bao giờ chèn trực tiếp vào DOM; file zip/json validate kỹ
  (chống zip-slip, size bomb); CSV chỉ là text thuần, không eval; built-in template tự thiết kế, font tuân thủ
  cảnh báo bản quyền đã có từ v2.4.

### 2.1 Quyết định thiết kế chính đã chốt cho v2.5

1. **Một thiết kế = một phần tử trong khay `pending`** (một `PendingFile`), bên trong có nhiều `DocPage`.
   Filmstrip hiển thị thiết kế như hiện tại; trang được điều hướng bằng **PageBar nổi** trong vùng canvas Edit.
2. **Trang đang hoạt động luôn được mirror** ra `PendingFile.file/url/layers/groups/activeLayerId`. Nhờ đó
   Crop/Adjust/Canvas/Redact/server tools, LayerDock, history, header DownloadButton không cần biết multi-page.
3. **UI thiết kế mới nằm trong `DesignDrawer`** (modal/side sheet desktop, full-screen bottom sheet mobile) với
   5 tab: **Mẫu · Trang & kích thước · Brand · Dữ liệu · Nhập/Xuất**. Inspector Edit vẫn 4 tab, chỉ thêm các nút
   mở nhanh trong tab **Thêm**.
4. **Thư viện local riêng `image-tools-library` (v1)** gồm store `templates`, `brandKits`, `resources`; binary
   asset (thumbnail, logo, SVG nguồn, resource) vẫn lưu trong Blob Store SHA-256 để dedupe và tái sử dụng.
5. **Định dạng chia sẻ `.itdesign`** là file ZIP gồm `design.json` (có `format`, `version`) + thư mục `assets/`;
   dùng chung cho design và template; import không bao giờ ghi đè thiết kế đang mở.
6. **SVG:** export ưu tiên node vector cho layer hỗ trợ, phần không hỗ trợ (adjustment, mask/style/clip phức tạp,
   text path…) được rasterize thành `<image>` nhúng data URL → luôn giữ đúng hình. Import SVG luôn sanitize,
   raster hóa thành layer ảnh nhưng lưu nguồn SVG đã sanitize + metadata để tái xuất vector; P1 mới explode
   primitive thành layer vector sửa được.
7. **CSV merge:** placeholder viết trực tiếp trong text layer dạng `{{Tên cột}}`; kết quả là **thiết kế mới**
   nhiều trang, không sửa template gốc; P1 hỗ trợ thêm cột ảnh theo tên file ảnh người dùng tải lên.
8. **Magic Resize** có 3 chế độ layout (`smart` mặc định, `uniform`, `stretch`) và 3 chế độ nền
   (`cover`, `contain`, `stretch`); một bước undo; preview trước khi áp.

---

## 3. Phạm vi v2.5 (chi tiết)

### 3.1 Bảng tổng hợp workstream

| # | Workstream | Ưu tiên | Công sức | Phụ thuộc |
| --- | --- | --- | --- | --- |
| W1 | Multi-page / Artboard + PageBar + tạo thiết kế mới | P0 | L | — |
| W2 | Template Gallery + lưu mẫu + `.itdesign` import/export | P0 | M/L | W1 |
| W3 | Brand Kit (màu, font, logo) | P0 | M | Blob Store, fonts |
| W4 | Magic Resize (neo thông minh, all pages) | P0 | M | W1 |
| W5 | Data Merge / CSV | P0 | M/L | W1, W2 |
| W6 | SVG import/export + thư viện tài nguyên | P0 | L | W1, Blob Store |
| W7 | Text on path / chữ cong | P0 | M | Typography v2.4 |
| W8 | Export presets theo kênh + PDF nhiều trang + bleed | P0 | S/M | W1, W4, W6 |
| W9 | Tích hợp Command Palette / Context Menu / Shortcut / Agent / Mobile / Tests | P0 | M | W1–W8 |

**Ước lượng tổng:** 3–4 tuần cho 1 dev (M = 3–7 ngày, L = 8–12 ngày).

### 3.2 Chia mốc phát hành

- **v2.5.0 — Nền tảng thiết kế:** W1 (multi-page, PageBar, tạo thiết kế mới) + W2 (template gallery, `.itdesign`).
- **v2.5.1 — Thương hiệu & biến đổi:** W3 (Brand Kit) + W4 (Magic Resize) + W7 (Text on path).
- **v2.5.2 — Phân phối & hoàn thiện:** W5 (CSV merge) + W6 (SVG & resources) + W8 (export presets) + W9 (tích hợp, agent, mobile, test).

### 3.3 UI/UX tổng thể

- **Home:** thêm khối “Bắt đầu thiết kế” với 2 nút: **Tạo thiết kế mới** (mở Edit + dialog chọn kích thước) và
  **Thư viện mẫu** (mở Edit + DesignDrawer tab Mẫu). Vẫn giữ toàn bộ tool card hiện có.
- **Edit inspector:** giữ nguyên 4 tab. Trong tab **Thêm**, thêm hàng nút “Thư viện mẫu”, “Tài nguyên”,
  “Brand kit” (mở DesignDrawer đúng tab); giữ select “Chèn template” cũ.
- **Nút “Thiết kế”** trên toolbar Edit (cạnh các nút mode) mở DesignDrawer; có thể mở bằng Command Palette.
- **PageBar nổi** (chỉ trong Edit): overlay ở đáy vùng canvas, dạng thanh ngang chip thumbnail thu nhỏ:
  `‹ Trang 2/5 ›` + nút `+`. Không chiếm layout flow nên `.canvas-shell`/`.filmstrip`/`.inspector` giữ
  nguyên kích thước khi đổi tool. Bấm giữ/kéo chip để đổi thứ tự; chuột phải mở context menu trang; double-click
  đổi tên. Khi thiết kế chỉ có 1 trang, hiển thị gọn `Trang 1/1` + `+`; trên mobile (< 640px) thu thành một chip
  `2/5 ▾` mở bottom sheet danh sách trang.
- **DesignDrawer:** desktop là drawer/modal rộng ~720–880px; mobile/tablet là sheet toàn màn hình, cuộn dọc.
  5 tab ngang cuộn được nếu hẹp: **Mẫu**, **Trang & kích thước**, **Brand**, **Dữ liệu**, **Nhập/Xuất**. Mở/đóng
  bằng Escape, backdrop, nút X; focus được giữ trong drawer.
- **Export popover:** mở rộng `.download-pop` hiện có thêm khu vực preset/kênh + PDF/SVG + xuất tất cả trang;
  vẫn giữ nút “Tải ảnh này” và “Tải tất cả … (.zip)” cho luồng cũ.
- **Dialog phụ:** xác nhận thay đổi/xoá trang, preview Magic Resize, preview Data Merge, kiểm tra import file,
  cảnh báo giới hạn hiển thị bằng notice/thông báo tiếng Việt rõ ràng, không dùng `alert()`.

### 3.4 W1 — Multi-page / Artboard

**Mục tiêu:** nhiều trang trong một thiết kế, tương thích hoàn toàn pipeline 1 ảnh hiện tại.

**Hành vi:**

- **Tạo thiết kế mới:** chọn preset kích thước (1:1 1080×1080, 4:5 1080×1350, 9:16 1080×1920,
  16:9 1920×1080, 4:3 1600×1200, Facebook 1200×630, A4 300 DPI…) hoặc tự nhập; nền trắng / trong suốt / màu
  tuỳ chọn. Hệ thống sinh background PNG đúng kích thước (canvas → blob) làm raster Background của trang 1,
  tạo `PendingFile` mới trong khay, mở trong Edit với snapshot “Tạo thiết kế mới”.
- **PageBar & thao tác trang:** thêm trang trống (cùng kích thước thiết kế; nền cùng kiểu với trang hiện tại hoặc
  mặc định trắng/giữ nền hiện tại), nhân bản trang (clone sâu layers/groups, sinh id mới, blob dedupe, giữ
  guides), xoá trang (không cho xoá trang cuối cùng; có xác nhận), đổi tên inline, đổi thứ tự (kéo-thả hoặc
  context menu lên/xuống/đầu/cuối). Giới hạn mềm 50 trang (cảnh báo), tối đa 100 trang/thiết kế.
- **Chuyển trang:** lưu `activePageId`; huỷ vùng chọn/nét vẽ/mask brush đang dở; reset layer đang chọn về
  `page.activeLayerId`; LayerDock/Inspector hiển thị layer của trang đó; thanh thước/guide/grid đổi theo trang.
- **History:** thêm/nhân bản/xoá/đổi tên/đổi thứ tự/magic resize/import trang đều là snapshot trong lịch sử
  undo/redo; chuyển trang **không** tạo snapshot (giống chọn layer), nhưng `activePageId` được lưu. Snapshot lưu
  danh sách trang + `activePageId`; blob dedupe giữ giới hạn 10 bước / 100MB. Undo/redo khôi phục đúng trang và
  layer đang chọn.
- **Guides/grid theo trang:** guides + trạng thái grid lưu trong `DocPage`; vẫn ghi mirror
  `localStorage.it_docview_<key>` cho trang đang hoạt động để tương thích hành vi v2.4/Agent cũ.
- **Tương thích tool khác:** khi ở tool khác (Crop, Adjust, Canvas, Redact…), `PendingFile` top-level phản ánh
  trang đang hoạt động; tool tác động lên trang đó. Nếu thiết kế có >1 trang, inspector hiển thị dòng gợi ý
  “Đang sửa trang X/Y” và cảnh báo tool chỉ áp dụng trang hiện tại; `replacePending` thay background trang đang
  hoạt động, không đổi cấu trúc trang. Các tool server giữ nguyên hành vi (chỉ tốn lượt khi người dùng bấm chạy).
- **Export & header:** header DownloadButton tải trang đang hoạt động như hiện tại; các lựa chọn xuất tất cả
  trang/ZIP/PDF/SVG nằm ở W8. Filmstrip có thể hiện badge “N trang” cạnh tên thiết kế.
- **Lưu trữ:** khi lưu IDB, single-page legacy tiếp tục ghi `layersJson/groupsJson/blobHash` như cũ; khi
  `pages.length > 1` hoặc thiết kế mới ghi thêm `pagesJson`, `activePageId`, `docVersion: 2` (vẫn ghi mirror
  top-level cho trang active). Khôi phục: record không có `pagesJson` → wrap thành 1 trang; record có
  `pagesJson` → hydrate từng trang qua Blob Store.

**Acceptance criteria:**

- Tạo thiết kế mới 1080×1080 nền trắng; thêm trang 2, vẽ text/shape trên trang 2; chuyển trang 1 không thấy layer
  trang 2; F5 giữ đủ 2 trang, tên, thứ tự, nội dung và trang đang hoạt động.
- Nhân bản trang tạo layer id mới, sửa trang copy không ảnh hưởng trang gốc; xoá trang có confirm, không xoá được
  trang cuối; đổi thứ tự kéo-thả + context menu hoạt động.
- Undo/redo khôi phục thao tác thêm/xoá/đổi thứ tự trang và layer trên từng trang.
- Document v2.4 cũ (không có pages) mở bình thường thành 1 trang, sửa và lưu lại không làm mất dữ liệu cũ.
- Tool khác (Crop/Adjust) vẫn chạy trên trang active; `check-layout` pass (PageBar không đổi kích thước 3 khối
  canvas/inspector/filmstrip).
- `gcBlobs()` không xoá asset của trang không active còn tồn tại trong thiết kế.

### 3.5 W2 — Template Gallery, lưu mẫu & `.itdesign`

**Mục tiêu:** thư viện mẫu dùng được ngay, tạo thiết kế từ mẫu, lưu/trao đổi thiết kế & mẫu bằng file local.

**Built-in template gallery:**

- ≥ 25–30 mẫu built-in thuộc ≥ 6 danh mục: **Mạng xã hội** (post vuông, story, banner), **Bán hàng** (sản phẩm,
  khuyến mãi, bảng giá, menu), **Sự kiện** (thiệp mời, poster), **Giáo dục/Thông báo**, **Doanh nghiệp**
  (danh thiếp, tờ rơi, bìa), **Video/YouTube** (thumbnail). Mẫu dùng shape/text/gradient/SVG nội bộ + font
  library, placeholder `{{...}}`, không phụ thuộc ảnh ngoài; kích thước chuẩn theo preset.
- Chia sẻ schema template với user template và CSV merge: layer fixture định nghĩa tương đối theo kích thước
  template (px gốc + tỉ lệ khi áp dụng), text có placeholder, ảnh slot (placeholder image) có thể thay sau.
- Thumbnail built-in render client-side từ chính template (lazy, cache memory/IDB) hoặc SVG đơn giản đi kèm;
  không tải ảnh từ CDN.

**Gallery UI:**

- Mở từ Home, nút “Thư viện mẫu” trong Edit tab Thêm, DesignDrawer tab **Mẫu**, Command Palette.
- Tìm kiếm không dấu theo tên/tag/danh mục (dùng chuẩn hoá giống Command Palette); chip danh mục; lọc kích thước;
  grid card thumbnail + tên + kích thước; lazy-load; tab **Của tôi** cho mẫu người dùng.
- Chọn card mở preview lớn + thông tin; nút **Dùng mẫu**: tạo `PendingFile` mới (title = tên mẫu), các layer
  sửa được như layer thường, snapshot đầu “Tạo từ mẫu”, tự chuyển vào Edit. Có thể chọn kích thước khác kích thước
  mẫu (khi đó chạy Magic Resize W4 cho các trang mẫu). Không ghi đè/không xoá thiết kế đang mở.
- Nút **Lưu thành mẫu** (trong DesignDrawer tab Mẫu hoặc menu thiết kế): nhập tên (≤ 80 ký tự), chọn danh mục,
  tag; lưu snapshot các trang (chuyển asset sang blob-ref), sinh thumbnail (cạnh dài ~320px, WebP/JPEG, lưu Blob
  Store) vào store `templates`. Mẫu người dùng: dùng, xem trước, đổi tên/danh mục, nhân bản, xuất `.itdesign`,
  xoá (có confirm). Xoá mẫu không xoá blob còn được thiết kế khác tham chiếu; GC dọn khi không còn ai dùng.
- Nếu mẫu chứa layer ảnh/logo: asset nhúng trong template dùng blob-ref/dedupe; khi dùng mẫu sinh layer mới
  trỏ cùng blob (không nhân đôi dữ liệu).

**`.itdesign` import/export:**

- File ZIP (`fflate`): `design.json` + `assets/<sha256>.<ext>`.
  `design.json` gồm `{ format: "image-tools-design", version: 1, kind: "design" | "template", name, exportedAt,
  appVersion, document | template, assets: { [hash]: { path, mime, size } } }`; các URL ảnh/mask/SVG nguồn trong
  layer được thay bằng `blob-ref://<hash>` tương ứng asset.
- **Xuất:** từ DesignDrawer tab Nhập/Xuất, menu thiết kế, hoặc Command Palette: xuất thiết kế hiện tại hoặc mẫu
  người dùng ra `.itdesign`. Kích thước zip tối đa 100MB; nếu vượt báo lỗi rõ.
- **Nhập:** chọn file `.itdesign` (hoặc kéo-thả vào DesignDrawer/Home); validate format/version/zip entries
  (chặn `..`, đường dẫn tuyệt đối, entry lạ, size bomb, số asset > 1000, số trang > 100); lưu asset vào Blob Store,
  hydrate và tạo:
  - `kind: "design"` → thêm `PendingFile` mới vào khay, mở trong Edit, snapshot “Nhập thiết kế”;
  - `kind: "template"` → thêm vào thư viện “Của tôi” (và hỏi có dùng ngay không).
  Thiếu asset được phép cảnh báo: layer ảnh đó hiển thị placeholder trong suốt + thông báo rõ; file hỏng/sai format
  bị từ chối với thông báo tiếng Việt, không tạo document rác.
- **Tương thích tương lai:** `version` cho phép migration khi v2.6+ đổi schema.

**Acceptance criteria:**

- Mở gallery từ Home và Edit; tìm “sale” hoặc “story” (có/không dấu) ra đúng mẫu; dùng mẫu tạo thiết kế mới đúng
  kích thước/layer, sửa text trên canvas, F5 vẫn giữ; không làm thay đổi thiết kế đang mở trước đó.
- Lưu thiết kế hiện tại thành mẫu → xuất hiện ở “Của tôi”, dùng lại được, F5 vẫn còn; xuất `.itdesign` rồi nhập
  vào browser context sạch khôi phục đúng layer/ảnh (kiểm tra pixel ảnh nhúng).
- Nhập file `.itdesign` hỏng/sai version/quá giới hạn bị từ chối an toàn, không có `pageerror`; chặn zip-slip.
- Select “Chèn template” cũ vẫn hoạt động (`check-compose` pass); không có request tới server/Cloudflare trong mọi
  luồng gallery/import/export; blob của template không bị GC khi chỉ còn template tham chiếu.

### 3.6 W3 — Brand Kit

**Mục tiêu:** bộ nhận diện thương hiệu local (màu, font, logo) áp nhanh vào thiết kế mà không cần nhập lại.

- **Dữ liệu:** một Brand Kit mặc định (schema hỗ trợ nhiều kit cho tương lai) gồm:
  - màu: tên + hex (chuẩn hoá `#RRGGBB`, validate), tối đa 30 màu;
  - font: tên + `fontId` từ font library v2.4 (self-host/Google/custom upload), tối đa 10 font;
  - logo: tên + ảnh (PNG/JPG/WebP hoặc SVG đã sanitize W6) lưu Blob Store (`blob-ref`), tối đa 10 logo,
    mỗi file ≤ 2MB, giữ tỉ lệ gốc.
  Lưu store `brandKits` trong `image-tools-library`; F5 giữ nguyên.
- **UI:** DesignDrawer tab **Brand**: khu vực Màu (swatch grid + nút thêm/sửa/xoá, chọn màu, dán hex, “Lấy bảng
  màu từ ảnh” tái dùng `extractPaletteFromSource` để thêm nhanh), Font (chọn từ font library, đánh dấu Tiêu đề/Thân),
  Logo (upload/sanitize, đặt tên, xoá, nút “Chèn vào trang”).
- **Áp dụng:**
  - Các ô chọn màu trong Edit (`Màu chữ`, `Màu nền chữ`, fill/stroke/gradient shape, màu bút, màu QR, màu nền
    trang) và AdjustPanel hiển thị hàng “Màu thương hiệu” phía trên palette; bấm là áp ngay thành 1 bước undo.
  - Font picker của text layer ghim nhóm “Brand” lên đầu; áp font brand cập nhật `fontId/fontFamily/fontWeight`
    và đảm bảo font load trước khi vẽ.
  - “Chèn logo thương hiệu” đặt logo thành layer `logo` ở giữa trang (scale vừa 25% chiều rộng trang, giữ tỉ lệ),
    hoặc kéo-thả logo từ Brand panel vào canvas; cập nhật undo/F5.
  - “Lưu vào Brand” từ PaletteStrip/ô màu/font đang chọn của layer để thêm nhanh token.
- **Xuất/nhập Brand Kit JSON (P1):** `.itbrand.json` chứa metadata + màu/font + logo data (giới hạn 10MB) để sao
  lưu/chuyển máy; không bắt buộc cho v2.5.0, không dùng server.

**Acceptance criteria:**

- Thêm/sửa/xoá màu, font, logo; validate hex, giới hạn số lượng/kích thước; F5 giữ nguyên; xoá logo biến mất khỏi
  panel và không còn chèn được.
- Bấm màu brand khi đang chọn text/shape đổi đúng màu trên canvas + một bước undo; font brand áp vào text layer
  hiển thị đúng font; chèn logo tạo layer logo đúng vị trí/tỉ lệ, kéo di chuyển được, F5 và export giữ logo.
- Logo blob không bị `gcBlobs()` xoá khi còn trong Brand Kit.
- Mobile: panel cuộn tốt, nút ≥ 36px, không tràn ngang.

### 3.7 W4 — Magic Resize

**Mục tiêu:** đổi kích thước thiết kế/trang theo tỉ lệ mới mà vẫn giữ bố cục hợp lý, có preview và undo.

**UI:** DesignDrawer tab **Trang & kích thước** (hoặc nút “Magic Resize” trong đó/Command Palette): grid preset
kích thước (1:1, 4:5, 9:16, 16:9, 4:3, Facebook 1200×630, Shopee 1000×1000, A4 300 DPI, tự nhập W/H);
chọn phạm vi **Trang hiện tại / Tất cả trang**; chế độ bố cục **Thông minh (mặc định) / Scale đều / Kéo giãn**;
chế độ nền **Phủ kín (cover) / Vừa khung (contain) / Kéo giãn (stretch)**; màu tô nền khi contain (mặc định màu
brand/trắng); preview thumbnail trước/sau; nút **Áp dụng** (1 snapshot undo). Cảnh báo khi tổng pixel vượt
40MP hoặc cạnh ngoài 16–8192px.

**Thuật toán `magicResizePage(page, targetW, targetH, options)`:**

- `sx = targetW / oldW`, `sy = targetH / oldH`, `s = min(sx, sy)`.
- **Background raster** (layer Background/isBackground hoặc layer phủ full-bleed ≥ 90% cả hai chiều, không có
  vùng trong suốt quan trọng): tạo ảnh nền mới kích thước target:
  - `cover`: scale `max(sx, sy)`, căn giữa, crop phần tràn (không bao giờ có dải trống);
  - `contain`: scale `min(sx, sy)` căn giữa, phần trống tô màu nền chọn (hoặc trong suốt);
  - `stretch`: scale riêng `sx, sy`.
  - Nền solid/transparent: đổi kích thước trực tiếp, giữ màu/alpha.
- **Layer nội dung** (text, shape, logo, sticker, image không full-bleed, draw, brush, QR, image chứa vùng chọn…):
  - `smart` (mặc định): phân loại neo theo lưới 3×3 dựa trên tâm layer so với trang (trái/giữa/phải × trên/giữa/dưới,
    ngưỡng lệch 12% kích thước trang quanh mỗi mốc):
    - layer ở giữa trục nào thì tâm giữ ở giữa (hoặc giữ tỉ lệ tâm nếu không sát mốc) trên trục đó;
    - layer sát cạnh/góc thì giữ khoảng cách mép cũ (clamp để không vượt khỏi trang);
    - kích thước layer scale theo `s = min(sx, sy)` cho shape/text/logo/QR/sticker; riêng layer trải ngang gần hết
      bề rộng (≥ 80% và neo trái+phải) được scale bề rộng theo `sx`, cao theo `s`;
    - `fontSize`, `letterSpacing`, `boxWidth/boxHeight`, `radius`, `strokeWidth`, `rotation` giữ nguyên góc,
      style (`stroke.width`, `shadow.blur/x/y`, `glow.blur`), `textPath.radius/bend` scale theo hệ số tương ứng;
    - draw/brush: scale toạ độ điểm theo phép biến đổi vị trí của hộp bao + scale bút width; mask PNG doc-size của
      layer được resample/crop cùng phép biến đổi nền/layer để mask khớp vị trí mới (không lệch).
  - `uniform`: mọi layer scale đều theo `s`, neo theo 3×3 (không cover nền; nền theo chế độ nền đã chọn).
  - `stretch`: scale vị trí/kích thước theo `sx, sy` (font size theo `min(sx, sy)`), phù hợp bố cục lưới đơn giản.
- **Guides/grid:** guides scale theo trục tương ứng (`x` theo `sx`, `y` theo `sy`), làm tròn; grid size giữ nguyên.
- **All pages:** áp cùng tham số cho từng trang; nếu trang khác kích thước hiện tại thì tính theo kích thước riêng
  của trang đó để đến target; một snapshot duy nhất; ghi `title/docVersion`.
- **Preview:** render 1 bản thu nhỏ ≤ 240px cạnh dài bằng chính hàm resize trên bản copy (không đụng document,
  không ghi history) trước khi người dùng bấm Áp dụng.
- **Sau resize:** background layer mới là File mới (PNG), `layers[0]` cập nhật `file/url`; mọi tham chiếu
  toạ độ của layer/mask/guides đồng bộ với kích thước mới; undo trả lại nguyên trạng (kể cả blob background cũ).

**Acceptance criteria:**

- Thiết kế 1080×1080 (nền ảnh phủ kín, logo neo góc trên-trái cách mép 40px, text giữa trang) resize sang
  1080×1920 chế độ smart: nền phủ kín 1080×1920 không có dải trống (kiểm tra pixel mép), logo vẫn cách mép
  trên-trái 40px, text vẫn giữa theo cả 2 trục; text/logo không vỡ tỉ lệ.
- Resize xuống 540×540 scale đều `s = 0.5`: font size/logo/shape giảm 1/2, vị trí neo đúng.
- Chế độ contain với nền trắng tạo viền trắng đúng tỉ lệ; stretch kéo giãn đúng trục.
- Resize tất cả trang: mọi trang nhận kích thước mới; undo một lần trả lại toàn bộ; F5 giữ kết quả; export/flatten
  đúng pixel.
- Layer có mask/guide/style sau resize vẫn hiển thị đúng (mask không lệch), không có `pageerror`.

### 3.8 W5 — Data Merge / CSV

**Mục tiêu:** tạo hàng loạt thiết kế (nhiều trang) từ một trang mẫu + file CSV, hoàn toàn client-side.

**UI (DesignDrawer tab “Dữ liệu”):**

1. Chọn **trang mẫu** (mặc định trang đang hoạt động; liệt kê trang có placeholder, cảnh báo nếu chưa có
   `{{...}}` trong text layer).
2. Nhập dữ liệu: kéo-thả/chọn file `.csv` (tối đa 2MB) hoặc dán trực tiếp vào textarea; hiển thị tên file +
   số dòng.
3. Preview: bảng cuộn ngang/dọc (tối đa 20 dòng đầu) + danh sách placeholder tìm thấy/thiếu; cho phép sửa file/
   dán lại; thống kê số trang sẽ tạo; checkbox **Tạo PDF nhiều trang** / **Xuất ZIP ảnh** (tuỳ chọn sau khi tạo).
4. Nút **Trộn dữ liệu**: chạy chunk có progress + Huỷ; xong tự mở thiết kế mới trong Edit và thông báo số trang.

**Parser CSV (`lib/csv.ts`):**

- Hỗ trợ UTF-8, bỏ BOM; tự nhận delimiter `,` `;` `\t` (đếm ngoài dấu nháy ở dòng header); chuẩn hoá CRLF/LF;
  field trong nháy kép cho phép dấu phân cách, xuống dòng, `""` → `"`; bỏ dòng trống cuối; header trim;
  header trùng tự thêm hậu tố `_2`; giới hạn 100 cột, 500 dòng dữ liệu, mỗi ô 10.000 ký tự; lỗi nháy chưa đóng
  báo rõ dòng/cột. Không bao giờ eval công thức/HTML — cell là text thuần.

**Placeholder & merge (`lib/data-merge.ts`):**

- Cú pháp trong text layer: `{{Tên cột}}` (cho phép khoảng trắng quanh tên: `{{ Tên cột }}`), so khớp chính xác
  tên header sau trim; `\{{` là text literal (không thay). Không hỗ trợ filter/biểu thức v2.5.
- Mỗi dòng CSV → clone sâu trang mẫu (id layer/group mới, giữ style/mask/clip/adjustment/typography), thay
  placeholder trong `text`, đo lại text (auto-fit/wrap theo cùng logic v2.4); placeholder thiếu cột → thay rỗng +
  cảnh báo; placeholder không có trong CSV giữ nguyên và liệt kê.
- Ảnh (P1): nếu `name` của layer ảnh/logo chứa `{{Ảnh}}` và CSV có cột `Ảnh` trùng tên file ảnh người dùng tải lên
  (chọn nhiều ảnh, ≤ 100 ảnh, mỗi ảnh ≤ 10MB), thay URL ảnh cho từng trang; file thiếu giữ ảnh gốc + cảnh báo.
  Không tải URL http(s) từ CSV (0 network).
- Thiết kế kết quả: `PendingFile` mới tên `<tên mẫu> (CSV)`, gồm N trang (mỗi dòng 1 trang, tên trang ưu tiên giá
  trị cột đầu hoặc `Trang N`, cắt 40 ký tự), snapshot đầu “Trộn CSV (N trang)”; trang mẫu gốc không đổi.
- Giới hạn: ≤ 500 trang/lần (cảnh báo mạnh > 200); chunk 5–10 trang/nhịp có yield (`setTimeout(0)`/rAF) và
  cập nhật progress; Huỷ giữa chừng không tạo document dở dang.
- Xuất nhanh sau khi trộn: dùng W8 để xuất ZIP PNG/JPEG (mỗi trang 1 file) hoặc PDF nhiều trang.

**Acceptance criteria:**

- Fixture CSV (BOM, dấu `;`, ô có dấu phẩy/xuống dòng/nháy kép) parse đúng; 3 dòng → 3 trang, text trên canvas
  đúng giá trị từng dòng; trang mẫu gốc không bị sửa.
- Placeholder thiếu cột/escape `\{{`/khoảng trắng trong `{{ }}` xử lý đúng; CSV lỗi (nháy chưa đóng, rỗng) báo
  lỗi thân thiện, không tạo trang.
- > 500 dòng hoặc > 100 cột bị chặn kèm thông báo; Huỷ giữa chừng dừng sạch, không còn progress treo.
- Xuất ZIP 3 ảnh và PDF 3 trang từ thiết kế kết quả có đúng 3 files/trang; không request mạng/server nào.
- Mobile: bảng preview cuộn ngang trong card, không tràn body; nút chạy/hủy ≥ 36px.

### 3.9 W6 — SVG import/export & thư viện tài nguyên

**Mục tiêu:** đưa SVG vào thiết kế an toàn, xuất SVG dùng được, bổ sung thư viện tài nguyên phong phú client-side.

#### SVG export (`lib/svg-export.ts`)

- Xuất SVG cho **trang hiện tại** hoặc **tất cả trang** (ZIP `.svg`); lựa chọn trong DesignDrawer tab Nhập/Xuất,
  Export popover (W8) và Command Palette. File có `xmlns`, `width`, `height`, `viewBox="0 0 W H"`, thứ tự layer
  dưới → trên, nhóm layer theo `<g>` với `id`/`data-name`, opacity/mix-blend-mode/rotation/mirror.
- **Vector trực tiếp** cho: shape cơ bản (rect/square/ellipse/circle/line/arrow/curve/triangle/star, fill,
  fillGradient, stroke, dash, lineCap/Join, radius, shadow mô phỏng bằng filter hoặc fallback), text thường
  (font-family/weight/size/color/letterSpacing/align, background/outline, wrap nhiều dòng → `<tspan>` theo đúng
  logic đo của `typography.ts`; font không nhúng file mà dùng font-family + fallback stack), QR (nhúng ảnh PNG/SVG
  data URL như layer image), ảnh/logo/sticker (nhúng data URL — không bao giờ trỏ URL ngoài), brush/draw → `<path>`.
- **Raster fallback từng layer:** với layer/feature không biểu diễn trung thực bằng SVG (adjustment, mask phức tạp,
  clipping mask, layer style đặc biệt, text path, hiệu ứng opacity/lockAlpha/fillOpacity…) render riêng layer đó
  ra canvas → nhúng `<image href="data:image/png;base64,...">` đúng vị trí/kích thước. Nhờ đó file luôn hiển thị
  đúng trong trình duyệt/viewer thay vì mất hiệu ứng.
- Escape XML đầy đủ cho text/tên layer; không chứa `<script>`, event handler hay tham chiếu mạng; output hợp lệ để
  `DOMParser` parse không lỗi.
- Giới hạn kích thước: SVG text > 20MB (nhiều ảnh nhúng) cảnh báo và đề nghị xuất PDF/PNG/ZIP.

#### SVG import (`lib/svg-import.ts` + `lib/svg-sanitize.ts`)

- Nhập từ DesignDrawer tab Nhập/Xuất, thư viện tài nguyên “Của tôi”, Command Palette, hoặc kéo-thả `.svg` vào
  canvas Edit; giới hạn file ≤ 2MB, kích thước hiển thị tối đa 4096px cạnh dài và 40MP.
- **Sanitize trước khi dùng:** parse bằng `DOMParser("image/svg+xml")`, phát hiện lỗi; từ chối file có
  `<!DOCTYPE`/`<!ENTITY`; loại bỏ `<script>`, `<foreignObject>`, `<iframe>`, `<audio>/<video>`, event attribute
  `on*`, URL `javascript:`, href/src trỏ ra ngoài (`http(s):`, `//`, `file:`), `<use>`/`<image>`/`@import`/`url()`
  external; giữ lại element/attribute/style an toàn; serialize lại thành SVG sạch.
- Raster hóa: tạo Blob URL từ SVG đã sanitize + load qua `Image` (không chèn SVG vào DOM), vẽ lên canvas kích thước
  theo `width/height/viewBox` (fallback 512×512, giữ tỉ lệ), tạo layer `image` mới ở giữa trang với bề rộng tối đa
  60% trang (không vượt kích thước gốc), giữ tỉ lệ; snapshot undo; F5 giữ ảnh.
- Lưu thêm metadata: `svgSource` (blob-ref SVG đã sanitize) + `svgMeta { viewBox, width, height }` trên layer để
  export SVG có thể dùng lại nguồn vector; khi layer chưa bị biến đổi phức tạp, export nhúng nguyên SVG nguồn.
- P1 (không bắt buộc pass v2.5.0): explode các primitive top-level đơn giản (`rect`, `circle`, `ellipse`, `line`,
  `text` không transform phức tạp) thành shape/text layer sửa được; còn lại vẫn raster.

#### Thư viện tài nguyên (`lib/resources.ts`)

- Built-in mở rộng từ 10 sticker hiện có lên ≥ 50 tài nguyên: **Icon** (Lucide nội bộ, tint theo màu chọn),
  **Hình trang trí** (badge, ribbon, bong bóng thoại, mũi tên, sóng, ngôi sao…), **Khung/viền trang trí**
  (corner frame, polaroid frame), **Nền** (pattern nhẹ dạng SVG). Tất cả SVG do app sinh/bundle local, tô màu được
  với tài nguyên đơn sắc (`tintable`), chèn thành sticker/vector image layer ở giữa trang, undo/F5/export đầy đủ.
- Tab **Tài nguyên** trong DesignDrawer (hoặc mở từ nút trong tab Thêm): tìm kiếm không dấu, chip danh mục,
  lazy thumbnail; bấm chèn nhanh; kéo-thả vào canvas. “Của tôi”: upload SVG (sanitize như trên) → lưu Blob Store +
  store `resources`; đổi tên/xoá; F5 giữ; giới hạn 50 tài nguyên người dùng, mỗi file ≤ 1MB.
- Tái dùng `stickerUrl`/sticker registry v2.4 để nâng cấp mà không phá `check-draw`.

**Acceptance criteria:**

- Xuất SVG cho thiết kế chỉ có text + shape: file parse hợp lệ, có `<text>`/`<rect>` vector (không phải toàn bộ
  ảnh base64), mở/render trong Chromium đúng như canvas (so sánh kích thước/vùng màu chính); xuất SVG cho thiết kế
  có adjustment/mask/style vẫn render đúng nhờ fallback `<image>`; không có `<script>`/URL ngoài.
- Nhập SVG méo/độc hại (chứa `<script>`, `onclick`, `<foreignObject>`, ảnh `http://…`, `<!DOCTYPE>`): không yêu cầu
  mạng nào, không thực thi script, layer vẫn tạo từ phần an toàn hoặc bị từ chối với thông báo; F5 giữ layer + SVG
  nguồn; export lại nhúng nguồn sạch.
- Chèn icon/hình/khung/nền từ thư viện; icon đổi màu theo tint; upload SVG vào “Của tôi” hiện lại sau F5, xoá được;
  blob tài nguyên mẫu không bị GC xoá nhầm.
- Mobile: grid tài nguyên 2–3 cột, cuộn mượt, không tràn ngang.

### 3.10 W7 — Text on path / chữ cong

**Mục tiêu:** chữ chạy theo cung tròn, vòng tròn hoặc đường cong mềm như Canva, đồng nhất preview/export.

- **Model:** `TextOverlay.textPath?: { kind: "circle" | "arc" | "curve"; radius?: number; startAngle?: number;
  sweep?: number; bend?: number; offset?: number; flip?: boolean }` — toạ độ/góc theo px/độ của document.
  - `arc`: cung tròn bán kính `radius` (mặc định ≈ nửa bề rộng text), `startAngle` (độ, 0 = bên phải, mặc định
    -90° đỉnh cung), `sweep` (mặc định 120°).
  - `circle`: vòng tròn đầy đủ quanh tâm layer, `radius` mặc định để chu vi vừa chữ; start góc trên.
  - `curve`: đường cong mềm (quadratic/cubic đối xứng) với `bend` (-1…1) tạo độ võng lên/xuống theo bề rộng text.
  - `offset` (% chiều dài đường, -100…100) dịch điểm bắt đầu; `flip` đảo chiều/úp chữ theo cung dưới.
- **Layout (`lib/text-path.ts`):** tách grapheme clusters bằng `Intl.Segmenter` (fallback `Array.from`) để giữ dấu
  tiếng Việt/emoji; đo từng glyph bằng `measureText` cùng font/weight/letterSpacing; tính vị trí + góc tiếp tuyến
  cho từng glyph; vẽ từng glyph xoay theo tiếp tuyến qua `paintTextOverlay` dùng chung preview và
  `render-layers` (export/flatten/SVG fallback/PDF). Text path dùng 1 dòng (newline coi là khoảng trắng).
  Hỗ trợ màu, outline, shadow, background chữ cho từng glyph; mask/style/clip/opacity/blend/rotation hoạt động
  như text thường. Auto-fit trên circle: nếu `autoFit` bật và tổng glyph > chu vi thì giảm font (tối thiểu 40%
  cỡ gốc) cho đến khi vừa; nếu vẫn tràn thì cắt phần vượt + cảnh báo.
- **Inspector:** trong tab **Lớp**, khi chọn text layer, bổ sung nhóm **Đường chữ (cong)** gồm select kiểu
  (Không / Cung tròn / Vòng tròn / Đường cong), slider + số nhập cho Bán kính, Góc bắt đầu, Góc quét (arc),
  Độ cong (curve), Vị trí (offset), toggle Lật hướng; preview trực tiếp canvas, gộp undo ~600ms như slider hiện có.
- **Canvas tương tác:** hit-test/khung chọn dùng bbox bao các glyph; kéo di chuyển/xoay/resize hoạt động (resize
  scale fontSize + radius/bend đồng bộ để giữ dáng chữ); P1 thêm nắm kéo trực tiếp điểm cong trên canvas.
- **Persistence/export:** `textPath` lưu trong layer JSON, blob/hydrate không ảnh hưởng; F5/duplicate/mask/group/
  merge down đúng; SVG export dùng fallback raster cho layer text path (P1 mới hỗ trợ `<textPath>` vector).

**Acceptance criteria:**

- Áp cung tròn/vòng tròn/đường cong cho text tiếng Việt có dấu; canvas đổi ngay (so sánh pixel trước/sau khác
  biệt rõ), kéo slider bán kính/góc/offset cập nhật live, undo/redo trả đúng, F5 giữ `textPath`.
- Đổi sang `flip` đảo chiều chữ; auto-fit vòng tròn giảm font khi chữ dài; chữ tràn bị xử lý không vỡ giao diện.
- Export PNG/flatten sau merge down cho kết quả khớp preview (so sánh pixel mẫu); PDF/ZIP từ W8 chứa đúng hình.
- Text path + mask/style/clip/opacity vẫn render đúng; mobile slider đủ lớn, không tràn ngang.

### 3.11 W8 — Export presets theo kênh, PDF nhiều trang & bleed

**Mục tiêu:** xuất đúng kích thước cho từng kênh/sản phẩm và PDF in/nhiều trang, không cần công cụ ngoài.

**Preset built-in (`lib/export-presets.ts`):**

| Preset | Kích thước đích | Định dạng gợi ý | Ghi chú |
| --- | --- | --- | --- |
| Instagram Vuông | 1080×1080 | JPG/PNG/WebP | 1:1, sRGB |
| Instagram Story / Reel | 1080×1920 | JPG/PNG/WebP | 9:16 |
| TikTok | 1080×1920 | JPG/PNG/WebP | 9:16 |
| YouTube Thumbnail | 1280×720 | JPG/PNG | 16:9 |
| Facebook Post | 1200×630 | JPG/PNG | 1.91:1 |
| Shopee / Lazada | 1000×1000 | JPG (quality 90) | 1:1, nền trắng nếu trong suốt |
| Avatar | 512×512 | PNG/JPG | 1:1 |
| In A4 300 DPI | 2480×3508 px (PDF 595.28×841.89 pt) | PDF/PNG | Tuỳ chọn bleed 0/3mm → 2551×3579 px |
| Tuỳ chỉnh | Tự nhập W×H / DPI | PNG/JPG/WebP/PDF | Giới hạn 16–8192px, ≤ 40MP |

**UI & hành vi:**

- Mở rộng DownloadButton/`.download-pop` (và có lối vào trong DesignDrawer tab Nhập/Xuất):
  - Luồng cũ giữ nguyên: chọn giới hạn giữ định dạng/JPEG/PNG/WebP/AVIF + quality, nút “Tải ảnh này”, nút
    “Tải tất cả … (.zip)”; `.download-pop` giữ class/label để `check-download` không đổi.
  - Khu vực mới: chọn **Nguồn** (Trang hiện tại / Tất cả trang), chọn **Preset kênh** hoặc tuỳ chỉnh, chọn
    định dạng (PNG/JPG/WebP/PDF/SVG), quality, bleed (chỉ PDF/PNG in), nền khi JPEG/PDF (trang/trắng/tuỳ chọn).
    Nút **Xuất** (+ **Xuất ZIP tất cả trang** khi nhiều trang/định dạng ảnh; **Xuất PDF nhiều trang**).
  - Nếu kích thước preset khác kích thước trang: mặc định **chỉ resize bản xuất** (dùng logic Magic Resize smart
    trên bản copy, không đổi document) + checkbox “Áp dụng kích thước này vào thiết kế” (khi chọn sẽ thực hiện
    magic resize thật, 1 undo step, có confirm nếu >1 trang).
  - Ảnh trong suốt xuất JPEG/PDF: tô nền trắng (hoặc màu chọn); PNG/WebP giữ alpha.
  - Tên file an toàn: `<tên thiết kế>-<tên trang>-<preset>.<ext>` (bỏ ký tự cấm, cắt độ dài, tự thêm số nếu trùng);
    PDF đặt metadata `title`, `producer` local; PDF nhiều trang dùng `pdf-lib` (đã có) nhúng ảnh JPEG/PNG từng
    trang theo đúng thứ tự trang, kích thước trang = px/DPI (A4 300 DPI ra đúng A4); bleed 3mm mở rộng vùng nền
    bằng cách cover/clamp mép ảnh (nền raster phủ kín) hoặc phủ màu nền chọn.
  - Chạy chunk có progress + Huỷ; lỗi từng trang báo rõ; động import (`import()`) phần PDF/ZIP/SVG để bundle ban
    đầu không phình; không dùng server (AVIF vẫn là lựa chọn cũ có cảnh báo 1 lượt).

**Acceptance criteria:**

- Chọn preset Instagram Vuông/Story/Shopee: file tải xuống decode đúng kích thước pixel (1080×1080, 1080×1920,
  1000×1000); JPEG nền trắng khi trang trong suốt; quality thay đổi làm dung lượng khác; không đổi document nếu
  không tick “Áp dụng kích thước”.
- Xuất PDF nhiều trang từ thiết kế 3 trang: PDF có đúng 3 trang, kích thước trang đúng (A4/DPI), nội dung mỗi
  trang đúng thứ tự; xuất ZIP tất cả trang có đúng 3 file + tên trùng được xử lý.
- Bleed 3mm cho PDF/PNG A4 ra đúng 2551×3579 px; lựa chọn 0mm ra 2480×3508 px.
- Luồng tải cũ vẫn pass `check-download` (nút “Tải ảnh này”, ZIP toàn bộ ảnh khay); không request server/Cloudflare
  cho mọi preset trừ AVIF khi người dùng chủ động chọn.
- Mobile: popover không tràn viewport, cuộn được trong popover/bottom sheet; nút đủ lớn.

### 3.12 W9 — Tích hợp hệ sinh thái editor

**Command Palette** (tiếng Việt không dấu, tái dùng bộ lọc hiện có): thêm lệnh cho toàn bộ W1–W8, ví dụ:
“tao thiet ke moi”, “thu vien mau”, “luu thanh mau”, “xuat design itdesign”, “nhap design itdesign”,
“them trang”, “nhan ban trang”, “xoa trang”, “trang tiep theo”, “trang truoc”, “doi ten trang”,
“magic resize”, “doi kich thuoc thong minh”, “brand kit”, “them mau brand”, “chen logo brand”,
“tron csv”, “data merge”, “nhap svg”, “xuat svg”, “thu vien tai nguyen”, “chu tren duong cong”,
“xuat instagram”, “xuat shopee”, “xuat pdf nhieu trang”. Lệnh mở DesignDrawer đúng tab hoặc gửi
`it:compose-action` tới `ComposePanel`; lệnh chỉ hiệu lực khi đang ở Edit được đánh dấu/disable rõ khi ở tool khác,
không tạo lỗi.

**Context Menu:**

- Trang (PageBar/page list): Nhân bản trang, Xoá trang, Đổi tên, Di chuyển lên/xuống/đầu/cuối, Magic Resize
  trang này, Xuất trang PNG, Xuất tất cả PDF, Thêm trang trống.
- Template card: Dùng mẫu, Xem trước, Xuất `.itdesign`, Xoá (mẫu người dùng), Nhân bản.
- Brand logo/resource: Chèn vào trang, Đổi tên, Xoá.
- Canvas Edit bổ sung mục “Lưu thành mẫu”, “Nhập SVG…”, “Magic Resize…” khi phù hợp.

**Shortcut & ShortcutHelp:**

- `Alt+PageDown` / `Alt+PageUp`: trang sau/trước (chỉ khi không focus input/textarea/select/contentEditable, trong
  Edit; không đụng shortcut trình duyệt thông dụng).
- `Ctrl/Cmd+Alt+N`: thêm trang trống trong Edit (kiểm tra không xung đột Chrome/Firefox/Safari; nếu trùng thì
  đổi sang tổ hợp khác và ghi rõ trong ShortcutHelp — ưu tiên Command Palette).
- `Ctrl/Cmd+S/Z/C/V/D/E/J/A` giữ nguyên ý nghĩa v2.4; cập nhật `ShortcutHelp` nhóm “Trang & thiết kế”.

**Gemini Agent (BYOK) — tổng 45 tool (33 cũ + 12 mới):**

| Tool mới | Tham số chính | Hành vi |
| --- | --- | --- |
| `list_templates` | `query?`, `category?` | Trả về id/tên/kích thước/danh mục mẫu built-in + user |
| `create_from_template` | `templateId`, `width?`, `height?`, `mode?: "new" \| "current-page"` | Tạo design mới từ mẫu (hoặc chèn vào trang hiện tại); resize nếu khác kích thước |
| `create_blank_design` | `width`, `height`, `background?: "white" \| "transparent" \| "#hex"`, `name?` | Tạo thiết kế trống mới trong khay |
| `add_page` | `duplicateOfIndex?`, `name?`, `atIndex?` | Thêm trang trống hoặc nhân bản trang có sẵn |
| `delete_page` | `pageId?`, `index?` | Xoá trang (từ chối nếu là trang cuối) |
| `set_active_page` | `pageId?`, `index?` | Chuyển trang đang hoạt động |
| `update_page` | `pageId?`, `name?`, `index?` | Đổi tên và/hoặc đổi thứ tự trang |
| `magic_resize` | `width`, `height`, `scope?: "page" \| "all"`, `layout?: "smart" \| "uniform" \| "stretch"`, `backgroundMode?: "cover" \| "contain" \| "stretch"`, `fillColor?` | Magic Resize |
| `apply_brand` | `action`: `add_color`/`add_font`/`add_logo`/`apply_color`/`apply_font`/`insert_logo`; `name?`, `color?`, `fontId?`, `layerId?`, `dataUrl?` | Quản lý/áp token Brand Kit (logo dataUrl giới hạn kích thước) |
| `set_text_path` | `layerId?`, `kind: "none" \| "circle" \| "arc" \| "curve"`, `radius?`, `startAngle?`, `sweep?`, `bend?`, `offset?`, `flip?` | Gắn/gỡ text path cho text layer |
| `import_svg` | `svg` (≤ 200KB trong tool call), `name?`, `svgBase64?` (≤ 2MB) | Sanitize + nhập SVG thành layer ảnh |
| `merge_csv` | `csv` (≤ 200KB), `pageIndex?`, `name?` | Trộn CSV (tối đa 100 dòng qua Agent) → thiết kế nhiều trang mới |

- `get_document_state` mở rộng trả về `pages[]` (id, tên, kích thước, active), `activePageId`, `title`, danh sách
  placeholder trong text layer, tóm tắt Brand Kit (màu/font/logo); tool hiện có mặc định tác động trang active.
- Bridge `it:agent-command` / `it:agent-response` mở rộng action tương ứng trong `ComposePanel` (và gọi
  `await ctx.refresh()` sau lệnh như v2.4); tool đọc library trực tiếp hoặc qua bridge; kết quả trả gọn, có id
  trang/layer mới để agent gọi tiếp. Cập nhật mô tả schema tiếng Việt rõ ràng.

**Mobile / tablet:**

- DesignDrawer = bottom sheet toàn màn hình dưới 1024px, tab cuộn ngang, nội dung cuộn dọc trong sheet; PageBar
  compact chip `Trang X/Y ▾` mở sheet danh sách trang (thumbnail, thêm/nhân bản/xoá/đổi thứ tự bằng nút, không
  phụ thuộc drag).
- Gallery 2 cột ở 390px; preview mẫu cuộn được; bảng CSV cuộn ngang trong card; swatch Brand cuộn ngang; input
  file ẩn `.sr-only` vẫn nằm trong khu vực inspector/body để locator test ổn định.
- Touch target ≥ 36–44px, không tràn ngang toàn trang (`scrollWidth <= innerWidth`), pinch zoom/double-tap trên
  canvas không bị chặn bởi PageBar/overlay; Escape/backdrop đóng drawer/sheet.

**Hiệu năng:**

- Cache thumbnail trang/template/resource theo signature + debounce khi layer đổi; render tuần tự/giới hạn đồng
  thời; lazy `IntersectionObserver` cho grid mẫu/tài nguyên.
- Merge/export chunk có yield + progress + cancel; dynamic import cho module nặng (`design-file`, `data-merge`,
  `svg-export`, `export-presets`, `pdf-lib` chỉ load khi xuất).
- Không render lại toàn bộ trang khi gõ text ở trang khác; giữ cơ chế `paintLive`/rAF và cache ảnh hiện có.
- Blob Store dedupe SHA-256 áp cho background trang, template thumbnail, logo, SVG nguồn, asset import.

**Acceptance criteria (tích hợp):**

- Command Palette tìm không dấu ra các lệnh v2.5, thực thi đúng khi ở Edit, không lỗi khi ở tool khác; Context Menu
  trang/template/resource hoạt động; ShortcutHelp liệt kê phím mới; `Alt+PageUp/Down` đổi trang và không kích hoạt
  khi đang gõ trong input.
- Agent mock gọi đủ 12 tool mới (schema đủ 45 tool) và tạo đúng kết quả: design từ mẫu, thêm/đổi trang, magic
  resize, apply_brand, set_text_path, import_svg, merge_csv; `get_document_state` trả pages/placeholder; không gọi
  Gemini thật khi mock.
- Mobile 390×844 và tablet 820×1180 mở DesignDrawer, xem mẫu, tạo từ mẫu, đổi trang, trộn CSV preview, Brand —
  không tràn ngang, không che nút đóng, touch target đủ lớn; `check-mobile` giữ các kiểm tra cũ.

---

## 4. Thay đổi dữ liệu & lưu trữ

### 4.1 Model mở rộng (`web/src/lib/layers.ts`, `web/src/files.tsx`)

```ts
interface DocPage {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Nền trang; runtime luôn có background raster layer ở layers[0]. */
  background: {
    kind: "image" | "solid" | "transparent";
    color?: string;
    file?: File;
    url?: string;
    hash?: string;
  };
  layers: Layer[];
  groups: LayerGroup[];
  activeLayerId: string | null;
  guides: GuideLine[];
  grid: { visible: boolean; size: number };
}

interface PendingFile {
  // ...các field hiện có của v2.4 (file/url/layers/groups/activeLayerId/history/cursor...)
  /** Toàn bộ trang; document 1 trang cũ được wrap thành [page] khi hydrate. */
  pages?: DocPage[];
  activePageId?: string;
  /** Tên thiết kế (mặc định lấy từ file.name, dùng cho template/export). */
  title?: string;
}

interface DocSnapshot {
  // ...các field hiện có
  pages?: DocPage[];
  activePageId?: string;
}

interface StoredFile {
  // ...các field hiện có (blobHash, layersJson, groupsJson, history, historyCursor...)
  pagesJson?: string;
  activePageId?: string;
  docVersion?: 2;
}

interface StoredSnapshot {
  // ...các field hiện có
  pagesJson?: string;
  activePageId?: string;
}
```

- Runtime invariant: `PendingFile.file/url/layers/groups/activeLayerId` **luôn mirror** trang
  `activePageId`; khi chuyển trang cập nhật đồng bộ trong một state update. `DocPage.layers[0]` luôn là
  Background raster (`type: "raster"`, `isBackground: true`) để mọi hàm hiện có (`renderLayers`, `flattenDocument`,
  `EditorCanvas`, `useActiveImage`) chạy nguyên vẹn; nền trắng/trong suốt được sinh PNG cùng kích thước trang.
- `serializeLayers` vẫn dùng cho layer như cũ; thêm helper serialize/hydrate toàn document (top-level + pagesJson)
  vào `files.tsx`/`blob-store.ts`; `docSig` so sánh thêm pages để auto-save kích hoạt khi đổi trang/nội dung trang.
- Top-level fields được ghi như cũ cho trang active (kể cả single-page hoặc multi-page) để tương thích script/check
  đọc `layersJson`, `blobHash`; `pagesJson` chỉ cần ghi khi có nhiều trang hoặc thiết kế mới (khuyến nghị ghi khi
  `docVersion === 2`).
- Mask: v2.4 lưu `LayerMask.ref` dạng data URL trong layersJson; v2.5 mở rộng `externalizeLayersJson` /
  `hydrateLayersJson` xử lý thêm `mask.ref`, `maskUrl`, `svgSource`, URL trong layer của từng trang → chuyển hết
  sang `blob-ref://<sha256>` (vẫn đọc tương thích data URL cũ). Giảm phình IDB và cần thiết cho `.itdesign`.
- Renderer: `renderLayers` thêm tham số trang hoặc hàm `renderPage(ctx, page, opts)`; `flattenDocument` = trang
  active; thêm `flattenPages(doc)` / `renderPageToBlob(page, opts)` dùng cho export/PDF/ZIP/template thumbnail.

### 4.2 Model thư viện, Brand Kit, template, text path

```ts
interface BrandKit {
  id: string; name: string; isDefault?: boolean; updatedAt: number;
  colors: { id: string; name: string; hex: string }[];
  fonts: { id: string; name: string; fontId: string; role?: "heading" | "body" }[];
  logos: { id: string; name: string; ref: string; width: number; height: number }[];
}

interface TemplatePage {
  name?: string;
  width: number; height: number;
  background:
    | { kind: "solid"; color: string }
    | { kind: "gradient"; colors: string[]; angle?: number }
    | { kind: "transparent" }
    | { kind: "image"; ref: string };
  layersJson: string;              // layer fixtures (blob-ref://<hash> cho asset nhúng)
  groupsJson?: string;
  guides?: GuideLine[];
}

interface TemplateDef {
  format: "image-tools-template"; version: 1;
  id: string; name: string; category: string; tags: string[];
  size: { width: number; height: number };
  pages: TemplatePage[];           // 1 hoặc nhiều trang; built-in dùng solid/gradient/transparent
  placeholders: { key: string; kind: "text" | "image"; label: string; sample?: string }[];
  source: "builtin" | "user";
  thumbnail?: string;              // blob-ref hoặc SVG inline cho builtin
  createdAt?: number; updatedAt?: number;
}

interface ResourceDef {
  id: string; name: string; category: "icon" | "shape" | "frame" | "background";
  tags: string[]; svg: string; blobRef?: string; builtin: boolean; tintable?: boolean;
}

// TextOverlay bổ sung:
interface TextPath {
  kind: "circle" | "arc" | "curve";
  radius?: number; startAngle?: number; sweep?: number;
  bend?: number;      // -1..1
  offset?: number;    // % chiều dài đường, -100..100
  flip?: boolean;
}

// Image/Logo layer bổ sung (W6):
svgSource?: string;   // blob-ref SVG đã sanitize
svgMeta?: { viewBox: string; width: number; height: number };
```

### 4.3 IndexedDB, Blob Store & GC

- Giữ nguyên `image-tools` (version 1, store `pending`) và `image-tools-blobs` (version 1, store `blobs`).
- Thêm DB mới **`image-tools-library` (version 1)** với 3 object store (keyPath `id`):
  `templates`, `brandKits`, `resources`. Không đổi version DB cũ để script/check cũ mở `image-tools` v1 an toàn.
- Binary asset trong library (thumbnail template, logo brand, SVG nguồn/nhập, SVG resource user) lưu ở Blob Store
  qua `storeBlob`, tham chiếu bằng `blob-ref://<sha256>`; hydrate qua `resolveBlobUrl` khi render/chèn.
- **GC:** `gcBlobs()` quét thêm (a) `pagesJson` của `StoredFile` và `StoredSnapshot`, (b) key/asset refs trong cả 3
  store của `image-tools-library` (template pages/thumbnail, brand logos, resources). Chỉ xoá blob không còn bất kỳ
  document/snapshot/library record nào tham chiếu.
- **Migration:** record cũ không có `pagesJson` → tạo page 1 từ `blobHash/layersJson/groupsJson/activeLayerId` +
  guides từ `localStorage.it_docview_<key>` (nếu có); record mới đọc bình thường; ghi lại định dạng v2 không làm
  mất field cũ. Snapshot cũ không có pages → wrap tương tự khi restore lịch sử.

### 4.4 Định dạng file `.itdesign`

```
<name>.itdesign (ZIP, fflate, level 0 hoặc 6 tuỳ kích thước)
├─ design.json
└─ assets/
   ├─ <sha256>.png|jpg|webp|svg ...
```

```json
{
  "format": "image-tools-design",
  "version": 1,
  "kind": "design",
  "name": "Thiết kế của tôi",
  "exportedAt": "2026-12-17T00:00:00.000Z",
  "appVersion": "2.5.0",
  "document": {
    "activePageId": "page-1",
    "pages": [
      {
        "id": "page-1", "name": "Trang 1", "width": 1080, "height": 1080,
        "background": { "kind": "image", "hash": "<sha256>" },
        "layersJson": "[...blob-ref://<sha256> cho ảnh/mask/svgSource...]",
        "groupsJson": "[]", "activeLayerId": null,
        "guides": [], "grid": { "visible": false, "size": 24 }
      }
    ]
  },
  "assets": { "<sha256>": { "path": "assets/<sha256>.png", "mime": "image/png", "size": 12345 } }
}
```

- `kind: "template"` thay `document` bằng `template` (TemplateDef chưa cần id runtime/timestamp cũ).
- Validate khi nhập: `format`, `version` (chỉ hỗ trợ 1), kích thước zip ≤ 100MB, tổng asset giải nén ≤ 200MB,
  chặn đường dẫn `..`/tuyệt đối, tối đa 100 trang, 1000 asset, mỗi asset khai báo phải tồn tại trong zip;
  layer JSON parse an toàn; asset lạ bị bỏ qua.

### 4.5 Giới hạn & hằng số đề xuất

| Hạng mục | Giới hạn |
| --- | --- |
| Kích thước trang | 16–8192 px mỗi cạnh, tổng ≤ 40MP (theo `MAX_PIXELS` hiện có) |
| Số trang / thiết kế | Mềm 50 (cảnh báo), tối đa 100 |
| Template user | Tên ≤ 80 ký tự; thumbnail cạnh dài 320px; tối đa 100 template |
| Brand Kit | 30 màu, 10 font, 10 logo; logo ≤ 2MB/ảnh |
| Tài nguyên user | 50 resource, SVG ≤ 1MB/file, tối đa 4096px cạnh dài |
| CSV | File/dán ≤ 2MB, ≤ 100 cột, ≤ 500 dòng, ô ≤ 10.000 ký tự |
| SVG import | ≤ 2MB, sanitize, render ≤ 40MP; SVG export text ≤ 20MB |
| `.itdesign` | Zip ≤ 100MB, giải nén ≤ 200MB, ≤ 100 trang, ≤ 1000 asset |
| History | Giữ hiện tại: 10 bước / 100MB unique bytes (Blob dedupe) |

---

## 5. Module mới & cập nhật

| Module | Vai trò |
| --- | --- |
| `web/src/lib/pages.ts` | Tạo/wrap page, clone page, serialize/hydrate pages, page limits |
| `web/src/lib/templates.ts` | Schema TemplateDef, built-in templates, sinh layer từ template, placeholder |
| `web/src/lib/library.ts` | IndexedDB `image-tools-library` v1 (templates, brandKits, resources), CRUD + validate |
| `web/src/lib/design-file.ts` | Xuất/nhập `.itdesign` zip, validate, đóng gói asset |
| `web/src/lib/brand-kit.ts` | Chuẩn hoá màu/font/logo, áp token brand vào layer |
| `web/src/lib/magic-resize.ts` | Thuật toán resize smart/uniform/stretch, transform mask/guides, preview copy |
| `web/src/lib/csv.ts` | Parser CSV RFC4180-like: BOM, delimiter, quotes, newline, lỗi |
| `web/src/lib/data-merge.ts` | Thay placeholder, tạo nhiều trang, chunk progress/cancel, P1 ảnh theo tên |
| `web/src/lib/svg-sanitize.ts` | Allowlist/loại bỏ script/event/external, chống DOCTYPE, serialize sạch |
| `web/src/lib/svg-import.ts` | Sanitize → rasterize canvas → layer ảnh + `svgSource/svgMeta` |
| `web/src/lib/svg-export.ts` | Xuất SVG vector + raster fallback layer, escape XML |
| `web/src/lib/resources.ts` | Built-in resource SVG, tintable, user resource upload |
| `web/src/lib/text-path.ts` | Layout glyph theo circle/arc/curve, đo/auto-fit, vẽ glyph |
| `web/src/lib/export-presets.ts` | Preset kênh, PDF/ZIP/bleed, đặt tên file |
| `web/src/components/DesignDrawer.tsx` | Drawer/sheet 5 tab, quản lý focus/Escape/backdrop |
| `web/src/components/PageBar.tsx` | PageBar nổi + bottom sheet danh sách trang mobile |
| `web/src/components/TemplateGallery.tsx` | Grid mẫu, tìm kiếm/lọc, preview, dùng mẫu/lưu xoá |
| `web/src/components/BrandKitPanel.tsx` | CRUD màu/font/logo, chèn logo |
| `web/src/components/MagicResizeDialog.tsx` | Chọn preset/chế độ/scope + preview |
| `web/src/components/DataMergePanel.tsx` | Nhập CSV, preview bảng, trộn, tiến trình |
| `web/src/components/SvgResourcePanel.tsx` | Nhập/xuất SVG, thư viện tài nguyên/tải lên |
| `web/src/components/TextPathControl.tsx` | Nhóm điều khiển chữ cong trong inspector tab Lớp |
| `web/src/components/ExportPanel.tsx` | UI preset xuất/PDF/ZIP/SVG (gắn trong DownloadButton/DesignDrawer) |
| Cập nhật | `files.tsx` (pages state/history/mirror/actions), `idb.ts`, `blob-store.ts` (externalize/hydrate/GC roots), `layers.ts`, `render-layers.ts`, `typography.ts` (text path), `ComposePanel.tsx` (DesignDrawer/PageBar/actions/agent bridge, giữ 4 tab), `EditorCanvas.tsx` (PageBar overlay, nhập SVG drop), `Layout.tsx`/`DownloadButton.tsx` (export mới giữ luồng cũ), `Home.tsx` (CTA), `CommandPalette.tsx`, `ContextMenu.tsx`, `ShortcutHelp.tsx`, `LayerDock.tsx` (swatch brand nếu cần), `agent/tools.ts` (+12 tool, schema), `styles.css` |

---

## 6. Kiểm thử & tiêu chí nghiệm thu v2.5

### 6.1 Script Playwright mới

- `web/scripts/check-v25-pages.mjs` — tạo thiết kế mới; thêm/nhân bản/đổi tên/đổi thứ tự/xoá trang; layer riêng
  theo trang; undo/redo; F5 giữ pages/activePageId; document v2.4 cũ mở thành 1 trang; tool khác tác động trang
  active; PageBar không đổi layout (`check-layout` vẫn pass).
- `web/scripts/check-v25-templates.mjs` — mở gallery từ Home/Edit; tìm kiếm không dấu + danh mục; dùng mẫu tạo
  design; sửa + F5; lưu thành mẫu “Của tôi”; xuất/nhập `.itdesign` khôi phục asset; file hỏng/bị chặn; select
  “Chèn template” cũ vẫn hoạt động.
- `web/scripts/check-v25-brandkit.mjs` — CRUD màu/font/logo + validate/limits; áp màu brand vào text/shape (1 undo);
  áp font brand; chèn logo layer; F5; GC giữ logo; mobile panel không tràn.
- `web/scripts/check-v25-magic-resize.mjs` — smart từ 1:1 → 9:16 (nền cover kín, logo neo góc, text giữa); scale
  đều 0.5; contain/stretch; all pages; guide/mask/style transform; undo; F5; export pixel check.
- `web/scripts/check-v25-merge.mjs` — parse CSV BOM/`;`/quote/newline; preview; merge 3 dòng → 3 trang thay
  placeholder; template gốc không đổi; escape `\{{`; cột thiếu; CSV lỗi; chặn vượt giới hạn; Huỷ giữa chừng;
  ZIP ảnh + PDF nhiều trang.
- `web/scripts/check-v25-svg.mjs` — export SVG vector cho text/shape (parse XML, có `<text>`/`<rect>`), export
  fallback cho adjustment/mask/style (render đúng, có `<image>`), không script/URL ngoài; import SVG sanitize
  (script/foreignObject/http bị loại, 0 request mạng), layer + svgSource F5; thư viện tài nguyên chèn/tint/upload/
  xoá; resource blob không bị GC.
- `web/scripts/check-v25-textpath.mjs` — arc/circle/curve với tiếng Việt có dấu; đổi radius/startAngle/offset/flip
  live; autoFit; undo/redo/F5; export PNG/PDF khớp preview; mask/style/clip kết hợp; mobile slider.
- `web/scripts/check-v25-export.mjs` — preset Instagram/Story/Shopee decode đúng px; JPEG nền trắng; quality đổi
  dung lượng; PDF nhiều trang đúng số trang/kích thước A4; bleed 3mm; ZIP tất cả trang; tên file trùng; luồng tải
  cũ còn nguyên; 0 request server (trừ AVIF không chọn).
- `web/scripts/check-v25-integration.mjs` — Command Palette lệnh v2.5 (không dấu), Context Menu trang/template/
  resource, ShortcutHelp + `Alt+PageUp/Down`, DesignDrawer Escape/backdrop/focus; không lỗi khi ở tool khác.
- `web/scripts/check-v25-agent.mjs` — mock Gemini: schema có đủ 12 tool mới (tổng 45); gọi lần lượt
  `list_templates`, `create_from_template`, `create_blank_design`, `add_page`, `set_active_page`, `update_page`,
  `magic_resize`, `apply_brand`, `set_text_path`, `import_svg`, `merge_csv`, `delete_page`; kiểm tra
  `get_document_state` có pages/placeholders; không gọi Gemini thật.
- Mở rộng `web/scripts/check-mobile.mjs` (hoặc thêm `check-v25-mobile.mjs`): 390×844 & 820×1180 mở DesignDrawer,
  PageBar compact, template grid, CSV preview cuộn trong card, Brand panel, touch target, không tràn ngang.

### 6.2 Hồi quy bắt buộc

Toàn bộ check hiện có phải pass (đặc biệt các check liên quan trực tiếp):
`check-layout`, `check-mobile`, `check-blob-store`, `check-compose`, `check-download`, `check-draw`, `check-history`,
`check-mask`, `check-mask-clip`, `check-selection`, `check-adjustments-style`, `check-typography-guides`,
`check-layer-advanced`, `check-v24-integration`, `check-v24-agent`, `check-context-menu`, `check-command-submenu`,
`check-shortcuts`, `check-qr`, `check-color-tools`, `check-perspective`, `check-image-layer`, `check-groups`,
`check-rotate`, `check-crop`, `check-v2`, `check-pipeline`, `check-noflash`, `check-unified`, `check-agent`,
`smoke-client`, `npm --prefix web run typecheck`, `npm --prefix web run build`.

### 6.3 Định nghĩa hoàn thành (DoD) mỗi workstream

- Có UI đầy đủ (desktop + mobile), thao tác undo/redo, F5 khôi phục, export/import đúng (nếu có).
- Có Command Palette + Context Menu (khi hợp lý) + shortcut (nếu không đụng browser) + cập nhật ShortcutHelp.
- Có test Playwright riêng (hoặc bổ sung vào check tương ứng) + không hồi quy check cũ; typecheck/build pass.
- Chạy tốt 1440×900, 390×844, 820×1180, không tràn ngang; touch target ≥ 36px.
- 0 lượt Cloudflare (test lắng request xác nhận không gọi `/api/jobs` trừ luồng AVIF chủ động).
- Giới hạn kích thước/số lượng được validate với thông báo tiếng Việt; không có `pageerror`.
- Cập nhật `README.md`, `docs/V2-STATUS.md` (mục v2.5 + danh sách check), cross-link PRD này.

---

## 7. Rủi ro & giảm thiểu

| Rủi ro | Mức | Giảm thiểu |
| --- | --- | --- |
| Multi-page phá vỡ panel/tool/IDB cũ | Cao | Mirror trang active ra field top-level; field optional; hydrate legacy thành 1 trang; test `check-blob-store`/`check-compose`/`check-layout`; giữ `image-tools` v1 |
| Phình RAM/IndexedDB do nhiều trang, thumbnail, template, CSV | Cao | Blob Store dedupe; lazy thumbnail + cache; giới hạn trang/template/asset; chunk merge/export; GC quét đủ root |
| GC xoá nhầm asset của template/brand/ trang không active | Cao | Mở rộng `gcBlobs` quét `pagesJson`, snapshot, library stores; test riêng sau khi reload F5 |
| SVG import gây XSS hoặc gọi mạng ngoài | Cao | Sanitize allowlist, chặn DOCTYPE/entity, chặn URL ngoài, chặn `on*`/script/foreignObject; load qua Blob URL + `<img>`, không innerHTML; test 0 request |
| SVG export sai khác canvas | Trung bình | Vector cho layer hỗ trợ + raster fallback layer phức tạp; test XML + render đối chiếu; giới hạn kích thước file |
| CSV lỗi delimiter/BOM/newline/quote hoặc gây treo | Trung bình | Parser riêng có fixture đầy đủ; giới hạn file/dòng/cột; xử lý text thuần; preview trước khi merge |
| Merge/export nhiều trang tốn thời gian, treo UI | Trung bình | Chunk + yield + progress + cancel; dynamic import; giới hạn 100 trang thiết kế/500 trang CSV; cảnh báo > 200 |
| Magic Resize làm lệch mask/guide/style | Trung bình | Resample mask theo cùng phép biến đổi; scale guide/style; preview bản copy; test pixel/undo |
| UI quá tải trên inspector/mobile | Trung bình | Tách DesignDrawer modal/sheet, PageBar overlay; giữ 4 tab Edit; test overflow + touch target |
| File `.itdesign` độc hại (zip-slip, bomb, JSON lỗi) | Trung bình | Validate path/format/version/tổng size/số entry; parse an toàn; từ chối file lỗi kèm thông báo |
| Font/template bản quyền | Trung bình | Built-in template tự thiết kế; font self-host OFL/Apache hoặc người dùng tự chịu trách nhiệm; lưu local, không upload server |
| Blob-size `.cube`/font/ảnh lớn làm chậm auto-save | Thấp | Đã dedupe SHA-256; giới hạn asset import; history 100MB; externalize mask/ảnh trong pages |

---

## 8. Lộ trình tiếp theo

- **v2.5 — Canva-lite:** 8 nhóm tính năng trong PRD này (Template Gallery, Multi-page, Brand Kit, Magic Resize,
  Data Merge CSV, `.itdesign`, SVG + resources + Text on path, Export presets).
- **v2.6 — AI & Retouch (3–4 tuần, giữ nguyên đề xuất PRD-v2.4 §7):** Generative Fill/Expand/xoá theo vùng chọn
  (Gemini BYOK hoặc ONNX local, fallback MI-GAN); thay nền/bầu trời; retouch chân dung MediaPipe FaceMesh;
  clone stamp/healing brush/spot heal; AI upscale/khử noise; text-to-image; batch recipe. Kế thừa trực tiếp nền
  tảng vùng chọn/mask v2.4 và multi-page/template/export v2.5.

---

## 9. Thứ tự thực hiện đề xuất cho v2.5

1. **Nền tảng dữ liệu:** mở rộng `layers.ts`/`files.tsx` (`DocPage`, mirror, history pages, actions); thêm
   `pages.ts`, `library.ts`, mở rộng `idb.ts`/`blob-store.ts` (externalize mask/svg, GC library roots); viết
   migration + test legacy.
2. **W1 nền tảng:** tạo thiết kế mới, PageBar nổi, tạo/nhân bản/xoá/đổi thứ tự/chuyển trang, guides theo trang,
   tương thích tool khác + `check-v25-pages`.
3. **W2:** built-in template schema/gallery, dùng mẫu, lưu mẫu, `.itdesign` export/import + test.
4. **W3 Brand Kit** + **W7 Text on path** (độc lập, có thể song song sau nền tảng).
5. **W4 Magic Resize** (dùng cho cả W2 khi đổi size mẫu, W8 preset xuất).
6. **W6 SVG sanitize/import/export + resource library** (làm sanitize trước vì Brand logo SVG và W2 asset dùng lại).
7. **W5 Data Merge CSV** (tận dụng W1 multi-page + W8 export PDF/ZIP).
8. **W8 Export presets/PDF/ZIP/bleed** (giữ tương thích luồng DownloadButton cũ).
9. **W9** Command Palette/Context Menu/Shortcut/Agent 12 tool + bridge + mobile + hoàn thiện CSS.
10. Cập nhật README, `docs/V2-STATUS.md`; chạy toàn bộ `npm --prefix web run typecheck`, `build`, tất cả
    check cũ + mới; deploy khi xanh.

---

## 10. Liên kết

- Trạng thái triển khai: [`V2-STATUS.md`](V2-STATUS.md)
- PRD v2.4: [`PRD-v2.4.md`](PRD-v2.4.md)
- PRD v2.3: [`PRD-v2.3.md`](PRD-v2.3.md)
- Đề xuất trước đó: [`V2.2-PROPOSALS.md`](V2.2-PROPOSALS.md)
- Tài liệu Agent BYOK: [`GEMINI-DIRECT.md`](GEMINI-DIRECT.md)
- Kiến trúc Cloudflare: [`CLOUDFLARE_SOLUTION.md`](CLOUDFLARE_SOLUTION.md)
