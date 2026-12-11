# PRD — Image Tools Editor v2

**Trạng thái:** Đã chốt phạm vi — sẵn sàng triển khai Phase 0
**Mục tiêu:** nâng cấp từ “20 tool rời rạc trong một khung editor” thành **một editor ảnh
chuẩn hướng Canva/Photoshop**: ảnh đang chọn là trung tâm, mọi thao tác cho kết quả
ngay trên preview, ảnh đi qua được nhiều tool, và người dùng chủ động tải kết quả.

---

## 1. Bối cảnh

Hiện tại toàn bộ 20 tool đã nằm trong một route `/editor`, dùng chung
`EditorShell` + `EditorCanvas` + `Filmstrip` + inspector. Tuy nhiên mô hình bên
trong vẫn là **“mỗi tool là một lần chạy một chiều”**, chưa phải editor thật:

| Vấn đề | Biểu hiện |
|---|---|
| Xử lý theo lô | Bấm “Xử lý” chạy **tất cả ảnh** trong filmstrip, không phải ảnh đang chọn |
| Tự tải xuống | ICO, tách lưới, PDF, làm mờ, watermark nhiều ảnh tự động `download` |
| Mất kết quả khi đổi tool | `setOutputs({})` khi đổi tool → không thể nối nhiều bước |
| Không có lịch sử | Không undo/redo, không quay lại bước trước |
| Rail trùng toolbar | 7 tool nhanh vừa nằm ở toolbar ngang vừa nằm ở rail dọc |
| Preview thụ động | Không kéo được vùng crop, không đặt được watermark/chữ trực tiếp |
| Nháy trạng thái rỗng | Mở tool mới trong khi đã có ảnh vẫn thoáng hiện “Chưa có ảnh” |

Lỗi nháy “Chưa có ảnh” đã được sửa ở bản `ad61cf1a` bằng cách render canvas
optimistic ngay từ khung hình đầu. PRD này tập trung vào phần mô hình editor còn lại.

### 1.1 Phạm vi mở rộng đã chốt

Ngoài lõi editor trong tài liệu này, v2 bổ sung các tính năng đã chốt tại
[`FEATURE-PROPOSALS-V2.md`](FEATURE-PROPOSALS-V2.md):

- Nén mục tiêu KB chạy client, có preview dung lượng.
- Live adjust + filter presets + auto-enhance (chưa curves/HSL).
- Che tay / mosaic / blur brush.
- Shapes, nền canvas, frame/border/shadow, text effects.
- Sticker/icon pack (Lucide) + 8–12 template social.
- Preset pipeline (Shopee, ảnh thẻ, Story, ảnh web…).
- Kỹ thuật: Canvas 2D + OffscreenCanvas/Worker; WebGL để v3.

Thứ tự ship: **v2.0** (nền tảng + quick wins) → **v2.1** (trực quan + thiết kế)
→ **v2.2** (straighten/perspective, batch, tiện ích nâng cao).

---

## 2. Mục tiêu

### 2.1 Mục tiêu người dùng

1. Chọn ảnh nào thì xử lý đúng ảnh đó; luôn thấy kết quả trên canvas.
2. Không bao giờ bị tải file ngoài ý muốn.
3. Làm nhiều bước trên cùng một ảnh: xoá nền → crop → thêm chữ → nén → tải.
4. Chỉnh crop, logo, chữ bằng thao tác trực tiếp trên ảnh.
5. F5 không mất ảnh, kết quả đang xem và lịch sử gần nhất.

### 2.2 Mục tiêu kỹ thuật

1. Tách **document** khỏi **tool**: tool chỉ là một phép biến đổi trên document.
2. Mọi phép biến đổi có preview trước, commit sau, history đầy đủ.
3. Tool chạy client (crop, chữ, logo) không tốn lượt; tool server chỉ gọi khi Apply.
4. Không tăng đáng kể chi phí Cloudflare: vẫn ưu tiên xử lý client, cache kết quả,
   giới hạn quota theo lượt.

### 2.3 Không nằm trong phạm vi

- Tài khoản, đồng bộ đám mây, cộng tác thời gian thực.
- Layer stack đầy đủ như Photoshop (blend mode, mask tự do, adjustment layer).
- Template/marketplace, text theo đường path, animation/video.
- AI sinh ảnh, AI Gateway.

---

## 3. Personas & use case chính

| Persona | Nhu cầu |
|---|---|
| Người bán hàng online | Xoá nền → nền trắng → crop vuông → thêm logo → nén → tải |
| Nhân viên văn phòng | Chụp CCCD → crop → che thông tin → ghép PDF |
| Blogger / social | Crop dọc → thêm chữ tiêu đề → watermark → xuất WebP |
| Sinh viên | Nén ảnh, đổi định dạng, tách lưới ảnh ghép |
| Người dùng phổ thông | Làm mờ mặt, xoá vật thể, OCR, xuất ICO |

**Use case xương sống:**
“Tôi có 1 ảnh. Tôi xoá nền, crop lại, đặt logo, thêm dòng chữ, nén và tải về.
Trong suốt quá trình tôi luôn thấy ảnh đang thành hình, không bị tải file nào
nếu tôi không bấm Tải xuống.”

---

## 4. Khái niệm cốt lõi: Document

### 4.1 Mô hình

Mỗi ảnh người dùng thêm vào là một **Document**, không chỉ là một `File`.

```ts
interface Document {
  id: string;                 // uuid
  name: string;               // tên file gốc
  source: AssetRef;           // ảnh gốc, không sửa
  current: AssetRef;          // bản raster đang làm việc (đã commit)
  overlays: Overlay[];        // chữ/logo còn chỉnh sửa được, không bake
  selectedOverlayId: string | null;
  preview: PreviewState | null; // lớp xem trước chưa commit
  history: EditOperation[];   // các bước đã commit
  cursor: number;             // vị trí undo/redo
  view: { zoom: number; panX: number; panY: number };
  createdAt: number;
  updatedAt: number;
}

interface AssetRef {
  id: string;
  width: number;
  height: number;
  type: string;
  bytes: number;
  blob?: Blob;                // có trong IndexedDB
  remoteUrl?: string;         // kết quả server còn hạn
  expiresAt?: number;
}

type Overlay =
  | {
      id: string;
      type: "text";
      text: string;
      // Toạ độ chuẩn hoá 0..1 theo ảnh, để zoom/crop không làm lệch.
      x: number;
      y: number;
      width: number;
      rotation: number;
      font: string;
      fontSize: number;
      color: string;
      opacity: number;
      weight: number;
      italic: boolean;
      align: "left" | "center" | "right";
      lineHeight: number;
      letterSpacing: number;
      shadow: boolean;
      background: string | null;
      hidden: boolean;
      locked: boolean;
    }
  | {
      id: string;
      type: "logo";
      assetId: string;
      x: number;
      y: number;
      width: number;
      height: number;
      rotation: number;
      opacity: number;
      tile: boolean;
      hidden: boolean;
      locked: boolean;
    };

interface EditOperation {
  id: string;
  toolId: string;
  params: Record<string, unknown>;
  inputAssetId: string;
  outputAssetId: string;
  overlaySnapshot?: Overlay[];
  createdAt: number;
  quotaCost: number;
  status: "done" | "failed";
}
```

### 4.2 Quy tắc vàng

1. **Active image first:** mọi tool một ảnh mặc định chỉ tác động `activeDocument`.
2. **Preview first:** kết quả luôn hiện trên canvas; không auto-download.
3. **Commit rõ ràng:** Apply biến preview raster thành `current`, đẩy một `EditOperation`.
4. **Không phá ảnh gốc:** `source` bất biến; undo quay về `current` trước đó.
5. **Tool sau dùng `current` của tool trước:** pipeline là mặc định, không reset.
6. **Overlay không bị bake:** chữ/logo nằm trong `overlays`, luôn sửa được; chỉ
   composite khi tải xuống. Raster tool không xoá overlay.
7. **Nhiều ảnh là ngoại lệ có chủ đích:** PDF, ghép ảnh, tách lưới, batch rõ ràng.

### 4.3 Trạng thái

```
idle ──chọn tool──▶ editing (preview local)
editing ──sửa tham số──▶ dirty
dirty ──Apply──▶ processing ──▶ preview(result) ──▶ committed
committed ──tool khác──▶ editing (trên current)
committed ──Undo──▶ committed(previous)
processing ──Cancel/lỗi──▶ dirty (giữ preview cũ)
```

Overlay chữ/logo đi nhánh riêng, không qua `processing`:

```
editing ──kéo/sửa text──▶ overlay dirty ──auto-save──▶ committed overlay
```

---

## 5. Kiến trúc màn hình

```
┌──────────────────────────────────────────────────────────────┐
│ Topbar: tên document · trạng thái · Undo/Redo · Tải xuống    │
├──────┬───────────────────────────────────────┬───────────────┤
│ Rail │ Quick toolbar (7 tool nhanh)          │ Inspector     │
│ dọc   ├───────────────────────────────────────┤ - tham số     │
│      │                                       │ - lớp         │
│      │            Canvas preview             │ - lịch sử     │
│      │      (pan / zoom / direct edit)       │ - nút Apply   │
│      │      (pan / zoom / direct edit)       │ - quota       │
│      │                                       │               │
│      ├───────────────────────────────────────┤               │
│      │ Filmstrip: ảnh đang mở · + · trạng thái│               │
│      └───────────────────────────────────────┴───────────────┤
│ Bottom-left: zoom bar · fit · 100%                            │
└──────────────────────────────────────────────────────────────┘
```

### 5.1 Rail dọc — bỏ trùng với quick toolbar

Quick toolbar giữ 7 tool nhanh:
**Nén · Chuyển đổi · Resize · Crop · Xoay/Lật · Cắt viền · Chỉnh màu**

Rail dọc chỉ còn nhóm còn lại:

| Nhóm | Tool |
|---|---|
| AI | Xoá nền · Upscale · Xoá vật thể |
| Chuyên dụng | Ảnh thẻ · Ảnh sản phẩm · Watermark chữ · Watermark logo · Làm mờ |
| Tài liệu | Ảnh → PDF · OCR |
| Tiện ích | ICO/BMP · Tách lưới · Ghép ảnh |

- Rail không lặp lại 7 tool quick.
- Toolbar ngang scroll được trên màn hẹp, có nút overflow “⋯”.
- Trạng thái active đồng bộ giữa toolbar và rail (cùng `toolId`).

### 5.2 Topbar

- Tên document (click để đổi tên).
- Undo / Redo (disabled đúng trạng thái).
- Nút **Tải xuống** luôn hiện khi có `current`.
- Chip quota còn lại.

### 5.3 Inspector

Bốn tab:
1. **Chỉnh** — tham số của tool đang chọn.
2. **Lớp** — danh sách text/logo overlay: chọn, ẩn, khoá, đổi thứ tự, xoá.
3. **Lịch sử** — danh sách bước, thumbnail, quay lại bước bất kỳ.
4. **Thông tin** — kích thước, dung lượng, định dạng, nguồn xử lý (máy/Cloudflare).

Cuối inspector luôn có vùng action:

```
[ Áp dụng cho ảnh này ]        ← primary
[ Áp dụng cho tất cả (N) ]     ← secondary, chỉ tool một-ảnh
Còn 51 lượt hôm nay
```

---

## 6. Yêu cầu chức năng

### FR-1. Xử lý đúng ảnh đang chọn

- Mặc định Apply chỉ chạy trên `activeDocument`.
- Ảnh khác trong filmstrip **không đổi**, không bị trừ lượt.
- Nút phụ “Áp dụng cho tất cả (N)” chỉ hiện với tool một-ảnh. Khi bấm:
  1. chạy thử trên **1 ảnh đại diện** (ảnh đang chọn);
  2. hiện preview + xác nhận `N ảnh = N lượt`;
  3. chỉ chạy phần còn lại sau khi user xác nhận.
- Nếu ảnh đang xử lý mà user chọn ảnh khác: hiện cảnh báo, cho huỷ hoặc xếp hàng.

**Ngoại lệ nhiều ảnh (bắt buộc chọn nhiều):**
PDF, ghép ảnh, tách lưới, watermark logo hàng loạt, batch export.

### FR-2. Preview first, download explicit

- Mọi kết quả render vào canvas ngay khi xong.
- **Không** gọi `download`, `link.click()`, `saveAs` tự động.
- Nút Tải xuống chỉ bật khi có `current`.
- Với nhiều output: preview output đầu tiên + danh sách; nút “Tải tất cả (.zip)”
  là hành động chủ động.
- Download menu:
  - Định dạng: giữ nguyên / JPG / PNG / WebP / AVIF (AVIF ≤ 1200px).
  - Chất lượng (JPG/WebP).
  - Kích thước: giữ nguyên / 1× / 0.5× / 2×.
  - Tên file: `<tên-gốc>-<tool cuối>.<ext>`.
- File tải xuống là **composite `current` + toàn bộ overlay**; overlay vẫn giữ
  nguyên để sửa tiếp sau khi tải.

### FR-3. Pipeline nhiều tool

- Đổi tool **không** xoá kết quả.
- Tool mới nhận `current` làm input.
- Mỗi Apply push history; Undo/Redo không gọi lại server.
- “Quay lại bước này” đặt `current` về output của bước đó và cắt phần sau
  (có xác nhận nếu đã có bước tiếp).
- So sánh trước/sau theo từng bước.

### FR-4. Crop trực tiếp trên canvas

- Chọn Crop → hiện khung crop trên ảnh, vùng ngoài tối.
- Kéo trong khung để di chuyển; kéo 8 handle để đổi kích thước; kéo ngoài để tạo mới.
- Aspect: Tự do · 1:1 · 4:3 · 3:4 · 16:9 · 9:16 · Story · Ảnh thẻ 3×4/4×6.
- Grid 3×3, snap cạnh/tâm ảnh, `Alt` tắt snap.
- Nhập số X / Y / W / H; nút “Vừa ảnh”, “Căn giữa”, “Đặt lại”.
- Xoay 90° trong crop (Phase 3) hoặc trước bằng tool Xoay/Lật.
- Apply commit đúng vùng đã chọn; Cancel giữ nguyên `current`.
- Crop commit **hoàn toàn ở client** để khớp tuyệt đối vùng kéo và không tốn lượt.
  Ảnh > 40 MP: cảnh báo, cho phép downscale trước khi crop; không dùng engine
  crop server.
- Khi crop, toạ độ overlay được quy đổi theo khung mới; overlay nằm ngoài khung
  bị cắt khi export và có cảnh báo.

### FR-5. Watermark chữ trực tiếp

- Chọn tool → chữ mẫu xuất hiện giữa ảnh với khung chọn.
- Double-click (hoặc Enter) mở editor text tại chỗ; gõ trực tiếp trên canvas.
- Kéo để di chuyển; kéo handle để đổi kích thước; handle tròn để xoay.
- Inspector: font (Be Vietnam Pro + system), cỡ, màu, opacity, đậm/nghiêng,
  căn lề, khoảng cách chữ, đổ bóng, nền chữ (tuỳ chọn).
- Nhiều dòng; Enter xuống dòng, Esc thoát edit.
- Nút vị trí nhanh: 4 góc · giữa · lặp kín.
- **Nhiều text layer trên cùng ảnh**, quản lý trong tab Layer: thêm, chọn, đổi tên,
  ẩn/hiện, khoá, nhân bản, xoá, đổi thứ tự.
- Chữ là **overlay vector**, không bake vào `current`; luôn sửa lại được sau khi
  đặt. Chỉ composite khi tải xuống.
- Render bằng canvas client với font Be Vietnam Pro self-host → preview và file
  xuất giống hệt, không tốn lượt.
- Bỏ engine `Cloudflare Images text()` khỏi luồng mới; link `/watermark` cũ mở
  overlay chữ trong editor.

### FR-6. Watermark logo trực tiếp

- Upload logo PNG/JPG/WebP/SVG (SVG cần sanitize hoặc chỉ render ảnh).
- Logo xuất hiện với khung chọn: kéo, resize giữ tỉ lệ, xoay, opacity.
- Vị trí nhanh + lặp kín; margin theo % cạnh ảnh.
- **Nhiều logo layer** trên cùng ảnh, dùng chung tab Layer với text.
- Logo là overlay vector, không bake; commit client-side, không tốn lượt.
- Nhiều ảnh là hành động “Áp dụng cho tất cả” rõ ràng, không tự tải.
- Logo được lưu trong document để dùng lại cho ảnh khác trong phiên.

### FR-7. Các tool một-ảnh khác

| Tool | Preview | Apply | Ghi chú |
|---|---|---|---|
| Nén / Convert | ước tính dung lượng, ảnh sau xử lý | server | chỉ active |
| Resize | kích thước mới, khung | server | giữ tỉ lệ |
| Xoay/Lật | tức thời client | client | đã có |
| Cắt viền | viền bị cắt | server | |
| Chỉnh màu | client CSS/canvas preview (Phase 2) | server | tránh gọi liên tục |
| Xoá nền | kết quả server | server | |
| Upscale | kết quả server | server | |
| Ảnh thẻ / sản phẩm | kết quả server + khung crop gợi ý | server | |
| Xoá vật thể | mask + kết quả | client | commit thành current |
| Làm mờ | box + kết quả | client | commit hoặc tải |
| OCR | text panel | client | không đổi ảnh |

### FR-8. Tải xuống & lịch sử

- Một nút Tải xuống duy nhất ở topbar, hoạt động với mọi tool.
- Sau khi tải, document **không** bị reset; có thể tải định dạng khác.
- Lịch sử lưu **10 bước gần nhất**, tổng blob lịch sử tối đa **100 MB**; quá
  hạn thì xoá bước cũ nhất. Mỗi bước gồm cả snapshot overlay.
- Nếu asset server hết hạn 24h: hiện “Kết quả cũ đã hết hạn”, cho chạy lại
  từ bước đó nếu còn ảnh local.

### FR-9. Persistence

- Autosave metadata debounce 400ms; blob lưu IndexedDB.
- F5 khôi phục: danh sách document, thứ tự, document đang chọn, `current`,
  overlay, preview chưa commit, tool đang chọn, zoom/pan.
- **Tự xoá document không mở sau 7 ngày** (theo `updatedAt`), quét lúc khởi động.
- Giới hạn dung lượng: cảnh báo khi `navigator.storage.estimate()` vượt 70%;
  cho xoá document/lịch sử; tổng trần mềm 300 MB.
- Không mã hoá; có nút “Xoá dữ liệu trình duyệt”.

### FR-10. Không nháy trạng thái

- Khi mở tool mà đã có ảnh: không hiện “Chưa có ảnh”.
- Giữ khung ảnh trước trong lúc tải ảnh mới; chỉ hiện skeleton sau 300ms.
- Khi processing: giữ ảnh + blur nhẹ + nhãn, không thay bằng spinner rỗng.
- Khi đổi tool: giữ zoom/pan nếu cùng document.

---

## 7. Luồng UX chi tiết

### 7.1 Xoá nền → Crop → Chữ → Tải

1. Chọn ảnh A → rail “Xoá nền” → chọn nền trắng → **Áp dụng cho ảnh này**.
2. Canvas hiện kết quả; filmstrip đánh dấu A đã sửa; chưa có file nào được tải.
3. Chọn Crop ở quick toolbar → kéo khung → chọn 1:1 → **Áp dụng**.
4. Chọn Watermark chữ → gõ “SHOP ABC” → kéo góc dưới phải → **Áp dụng**.
5. Topbar **Tải xuống** → chọn WebP 85% → tải `a-shop-abc.webp`.
6. Mở Lịch sử: thấy 3 bước, có thể quay lại bước 2.

### 7.2 Ảnh thẻ

1. Chọn ảnh → Ảnh thẻ → chọn 3×4, nền xanh.
2. Preview hiện ảnh đã tách nền + khung căn mặt.
3. Kéo ảnh trong khung để căn; zoom bằng slider.
4. Apply → current là ảnh thẻ đúng 354×472.
5. Nút phụ “Khổ in PDF” tạo file in 10×15 cm nhưng **không tự tải**;
   hiện preview PDF + nút tải.

### 7.3 PDF nhiều ảnh

1. Chọn tool Ảnh → PDF.
2. Filmstrip chuyển sang chế độ chọn nhiều, có số thứ tự trang.
3. Kéo đổi thứ tự; xoá trang; chọn A4/Letter, lề, hướng.
4. Preview trang 1 + tổng số trang.
5. **Tạo PDF** → preview; **Tải PDF** mới tải.

---

## 8. Yêu cầu kỹ thuật

### 8.1 Client state

- `DocumentsProvider`: danh sách document, activeId, overlay stack, undo/redo.
- `EditorProvider`: toolId, selection overlay, view.
- `PreviewState`: toolId + params + raster preview + overlay đang chỉnh + dirty.
- Không dùng `outputs: Record<key, job>` nữa; thay bằng `current` trong document.

### 8.2 Lưu trữ

IndexedDB nâng lên version 2:

```
documents   { id, meta, sourceBlob, currentBlob, overlaysJson, updatedAt }
assets      { id, blob, width, height, type, bytes, createdAt }
history     { documentId, step, rasterAssetId, overlaysJson, params, toolId }
previews    { documentId, overlayJson }
```

- Giữ tối đa 20 document hoặc 300 MB; lịch sử tối đa 100 MB / 10 bước.
- Quét và xoá document có `updatedAt` quá 7 ngày khi khởi động.
- Blob URL được quản lý tập trung, revoke khi document/asset bị xoá.

### 8.3 Server API (đề xuất)

Giữ API hiện tại, bổ sung chế độ pipeline:

```
POST /api/assets            multipart → { assetId, width, height, bytes }
POST /api/tools/:toolId     { assetId, params } → { jobId, usage }
GET  /api/jobs/:jobId       → { status, outputAssetId, downloadUrl, usage }
POST /api/download/:assetId → stream file (đặt tên đúng)
```

- `outputAssetId` có thể dùng làm `assetId` cho bước sau → **không upload lại**.
- Vẫn giữ `POST /api/jobs` kiểu cũ để tương thích trong giai đoạn chuyển đổi.
- Chỉ gọi server khi Apply; preview tham số không gọi mạng.
- Crop, text, logo là client-only: **không** có endpoint server cho các thao tác này.
- Cache theo `hash(assetId + toolId + params)` trong 24h để tránh trừ lượt
  khi user bấm Apply lại cùng tham số.

### 8.4 Quota

- Một Apply server = một lượt (theo pipeline hiện tại).
- Batch: chạy thử **1 ảnh đại diện**, hiện preview, xác nhận `N ảnh = N lượt`
  rồi mới chạy phần còn lại.
- Tool client = 0 lượt; hiện nhãn “Chạy trên máy”.
- Nếu hết lượt giữa batch: dừng, giữ các kết quả đã xong, báo rõ.

### 8.5 Hiệu năng

| Chỉ số | Mục tiêu |
|---|---|
| Chuyển tool (có ảnh) | < 100ms, không nháy empty |
| Kéo crop/overlay | 60fps trên ảnh ≤ 12 MP |
| Preview tham số client | cập nhật < 50ms, không gọi server |
| Apply server p95 | < 8s với ảnh ≤ 5 MP |
| F5 restore | < 1.5s với 10 document |

- Ảnh preview tương tác có thể downscale; export dùng full-res.
- Huỷ request khi đổi document/tool (`AbortController`).
- `createImageBitmap`, `OffscreenCanvas` khi có.

---

## 9. Phased roadmap

### Phase 0 — Sửa đúng hành vi hiện tại (1–2 ngày)

- [x] Không nháy “Chưa có ảnh”.
- [ ] Apply chỉ ảnh đang chọn; batch chạy thử 1 ảnh đại diện + xác nhận N lượt.
- [ ] Bỏ auto-download ở ICO, lưới, PDF, blur, watermark nhiều ảnh.
- [ ] Tất cả kết quả hiện preview + nút Tải xuống.
- [ ] Bỏ 7 tool quick khỏi rail dọc.
- [ ] Download menu cơ bản (định dạng, chất lượng).

**Done khi:** 2 ảnh trong filmstrip, Apply chỉ đổi ảnh đang chọn; không có
`download` tự động trong bất kỳ tool nào.

### Phase 1 — Document + pipeline + history (1 tuần)

- Document model, commit, undo/redo, history panel.
- Overlay model (text/logo) + layer list skeleton.
- Đổi tool giữ `current` và overlay; xoá `outputs` reset.
- Autosave/F5 đầy đủ; tự xoá document sau 7 ngày; history 10 bước / 100 MB.
- Server asset chaining (`assetId`).

**Done khi:** xoá nền → crop → nén trên cùng ảnh, F5 vẫn còn cả 3 bước.

### Phase 2 — Crop trực tiếp + logo (1–2 tuần)

- Overlay selection, handle, kéo/resize, aspect, grid, snap.
- Crop commit client-side; quy đổi toạ độ overlay sau crop.
- Logo overlay: kéo/resize/xoay/opacity/tile; nhiều logo layer.
- Layer list: thêm/chọn/ẩn/khoá/xoá/đổi thứ tự.

**Done khi:** crop bằng chuột đúng vùng, không cần nhập số; logo đặt đúng vị trí.

### Phase 3 — Text trực tiếp + keyboard + polish (2 tuần)

- Text overlay, edit tại chỗ, font/màu/opacity/shadow.
- Snap guides, phím tắt, copy/paste overlay, nhân bản.
- Mobile touch: handle lớn hơn, pinch zoom.
- So sánh before/after theo bước.

**Done khi:** tạo được ảnh marketing có chữ đặt tay, xuất giống preview.

### Phase 4 — Batch & export nâng cao (sau)

- Preset pipeline (“Ảnh sàn TMĐT”, “Ảnh thẻ”, “Social 1:1”).
- Batch nâng cao: chọn nhiều ảnh, resume, retry ảnh lỗi (vẫn preview 1 ảnh đại diện).
- Export nhiều định dạng + ZIP theo cấu trúc.

---

## 10. Acceptance criteria

### Phase 0

- **Given** 2 ảnh A, B; **When** chọn A và Apply Nén; **Then** chỉ A đổi,
  B giữ nguyên, quota trừ 1.
- **When** bất kỳ tool hoàn tất; **Then** không có download event; canvas đổi;
  nút Tải xuống bật.
- **When** mở ICO/lưới/PDF/blur; **Then** thấy preview trước, không tự tải.
- **Then** rail dọc không chứa 7 tool quick.

### Phase 1

- **Given** đã xoá nền; **When** chuyển sang Nén; **Then** canvas vẫn là ảnh
  đã xoá nền, không reset.
- **When** Apply Nén; **Then** history có bước mới, Undo quay lại ảnh trước nén.
- **When** F5; **Then** document, current, overlay, history, tool, zoom được khôi phục.
- **When** tải xuống; **Then** document không reset, có thể tải tiếp định dạng khác.

### Phase 2

- **When** kéo góc crop; **Then** khung thay đổi, vùng ngoài tối, grid hiện.
- **When** chọn 1:1; **Then** khung vuông, kéo góc giữ tỉ lệ.
- **When** Apply; **Then** kích thước `current` đúng bằng khung đã chọn.
- **When** Cancel/Esc; **Then** `current` không đổi.
- **When** kéo logo; **Then** logo di chuyển theo con trỏ, thả ra đúng vị trí.
- **When** thêm 3 logo; **Then** layer list có 3 mục, ẩn/xoá/đổi thứ tự được.

### Phase 3

- **When** double-click chữ; **Then** caret xuất hiện, gõ được tiếng Việt có dấu.
- **When** kéo chữ; **Then** di chuyển mượt; snap vào tâm/cạnh khi gần.
- **When** tải xuống; **Then** file khớp preview (font, màu, opacity).
- **When** Ctrl/Cmd+Z; **Then** undo bước gần nhất, không gọi server.
- **When** đặt 2 chữ + 1 logo; **Then** cả 3 vẫn sửa được sau khi tải lần đầu.

---

## 11. Đo lường

| Chỉ số | Mục tiêu |
|---|---|
| % phiên dùng ≥ 2 tool trên cùng ảnh | > 35% |
| Tỷ lệ Apply → Tải xuống | > 60% |
| Số download tự động ngoài ý muốn | 0 |
| Lỗi Apply | < 2% |
| Thời gian từ mở tool đến Apply đầu tiên | < 20s |
| Quota dùng/người/ngày | theo dõi, không vượt 60 |

Telemetry ẩn danh: `tool_open`, `apply`, `download`, `undo`, `pipeline_depth`,
`apply_error`. Không gửi nội dung ảnh, không gửi tên file.

---

## 12. Rủi ro & giảm thiểu

| Rủi ro | Giảm thiểu |
|---|---|
| Ảnh lớn làm treo mobile khi crop/text client | Chặn mềm > 40 MP, cảnh báo + downscale trước khi crop |
| IndexedDB đầy | LRU 20 document / 300 MB, history 100 MB, nút dọn |
| R2 hết hạn 24h giữa pipeline | Lưu blob local; chạy lại bước nếu thiếu |
| Tăng số lượt do pipeline | Cache theo params; preview client; cảnh báo quota |
| Text client lệch font | Self-host Be Vietnam Pro, test render |
| Crop client khác server | Crop commit client, không trộn 2 engine |
| Rail quá ít tool gây khó tìm | Toolbar overflow + tìm kiếm tool (Phase 3) |

---

## 13. Quyết định đã chốt

| # | Quyết định | Hệ quả triển khai |
|---|---|---|
| 1 | **Crop commit hoàn toàn ở client** | Không có crop server; ảnh > 40 MP cảnh báo và downscale trước khi crop |
| 2 | **History 10 bước / 100 MB** | Xoá bước cũ nhất khi vượt; mỗi bước gồm snapshot overlay |
| 3 | **Nhiều overlay + layer list** | Chữ/logo là vector, không bake; layer thêm/ẩn/khoá/xoá/đổi thứ tự |
| 4 | **Batch: preview 1 ảnh đại diện + xác nhận N lượt** | Không chạy toàn bộ ngay; phần còn lại chỉ chạy sau xác nhận |
| 5 | **Text watermark chuyển hẳn sang client** | Bỏ engine Cloudflare `text()` khỏi luồng mới; `/watermark` mở overlay chữ |
| 6 | **Document tự xoá sau 7 ngày** | Quét `updatedAt` lúc khởi động; vẫn có cảnh báo dung lượng và nút dọn |

Các chi tiết còn lại (sanitize SVG, bộ gesture mobile, định dạng export mặc định)
là quyết định kỹ thuật khi triển khai, không chặn phạm vi.

---

## 14. Phụ lục — ma trận tool

| Tool | Chạy | Phạm vi mặc định | Preview | Ghi chú |
|---|---|---|---|---|
| Nén | Server | 1 ảnh | sau Apply | |
| Convert | Server | 1 ảnh | sau Apply | |
| Resize | Server | 1 ảnh | sau Apply | |
| Crop | Client | 1 ảnh | trực tiếp | client-only, Phase 2 |
| Xoay/Lật | Client | 1 ảnh | tức thời | đã có |
| Cắt viền | Server | 1 ảnh | sau Apply | |
| Chỉnh màu | Server | 1 ảnh | client preview Phase 2 | |
| Xoá nền | Server | 1 ảnh | sau Apply | |
| Upscale | Server | 1 ảnh | sau Apply | |
| Ảnh thẻ | Server | 1 ảnh | sau Apply | khung căn mặt |
| Ảnh sản phẩm | Server | 1 ảnh | sau Apply | |
| Watermark chữ | Client | 1 ảnh | overlay trực tiếp | nhiều text layer, Phase 3 |
| Watermark logo | Client | 1 hoặc nhiều | overlay trực tiếp | nhiều logo layer, Phase 2 |
| Làm mờ | Client | 1 ảnh | box + kết quả | |
| OCR | Client | 1 ảnh | text panel | |
| PDF | Client | nhiều ảnh | trang 1 | ngoại lệ |
| ICO/BMP | Client | 1 ảnh | sau Apply | |
| Tách lưới | Client | 1 ảnh → nhiều | lưới | ngoại lệ output |
| Ghép ảnh | Client | nhiều ảnh | kết quả | ngoại lệ |
| Xoá vật thể | Client | 1 ảnh | mask + kết quả | |
