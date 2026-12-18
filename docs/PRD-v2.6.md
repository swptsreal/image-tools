# PRD v2.6 — AI & Retouch: Clone/Heal, Generative Fill, Thay nền, Retouch chân dung & Batch Recipe

**Trạng thái:** Đã triển khai (18/12/2026)  
**Ngày:** 18/12/2026  
**Liên quan:** [`V2-STATUS.md`](V2-STATUS.md) · [`PRD-v2.5.md`](PRD-v2.5.md) · [`PRD-v2.4.md`](PRD-v2.4.md) · [`PRD-v2.3.md`](PRD-v2.3.md) · [`GEMINI-DIRECT.md`](GEMINI-DIRECT.md)

---

## 1. Mục tiêu & phạm vi

Image Tools v2.6 hoàn thiện 5 trụ cột **AI & Retouch** theo nguyên tắc **client-first (0đ / 0 lượt Cloudflare mặc định)**, giữ nguyên editor thống nhất 1 route `/editor`, tương thích ngược 100% với document/IndexedDB/Blob Store v2.3–v2.5:

1. **Clone Stamp (`C`) & Spot Healing Brush (`J`) — Inspector riêng `Clone & Vá mụn` (`retouch`, nhóm `Xử lý ảnh` trên rail):**
   - Tách riêng khỏi `Edit` (không gây rối thanh công cụ / inspector `Edit`); bấm rail **Vá & Clone**, Command Palette hoặc phím tắt `C` / `J` từ bất kỳ đâu để mở ngay inspector riêng `RetouchPanel.tsx` ở đúng tab **Vá mụn (J)** hoặc **Clone (C)**.
   - **Clone Stamp (`C`)**: giữ `Alt + Click` (hoặc bấm nút **Chọn điểm mẫu trên ảnh**) đặt điểm nguồn trên canvas (hiện dấu chữ thập mục tiêu + vòng tròn cỡ cọ), tuỳ chỉnh Bán kính, Độ cứng (hardness), Độ mờ (opacity), chế độ Aligned (trượt cùng con trỏ / cố định).
   - **Spot Healing (`J`)**: chấm hoặc kéo 1 nét lên mụn, vết bẩn, bụi — tự lấy mẫu vành biên, loại outlier, khớp mặt phẳng màu cục bộ + chi tiết high-frequency nhẹ để hoà nền tự nhiên.
   - **Non-destructive**: mọi nét Clone/Heal ghi vào layer ảnh riêng `Retouch` (`isRetouch: true`), tách biệt ảnh nền; hỗ trợ So sánh gốc, Xoá lớp Retouch, Undo/Redo, ẩn/hiện/độ mờ trong LayerDock và F5 restore.
2. **Generative Fill theo vùng chọn trong `Edit`:**
   - Tận dụng hệ thống vùng chọn v2.4 (`SelectionMask`: Marquee / Ellipse / Lasso / Magic Wand + Feather).
   - Nút **"Điền AI"** ngay trên thanh nổi `.selection-bar` mở `GenFillModal`.
   - **Chế độ Gemini BYOK**: gửi ảnh ngữ cảnh + mask trắng/đen (nhị phân) tới Gemini Image API; hỗ trợ tối đa 3 biến thể để so sánh trước khi chèn thành layer riêng (`Gen Fill: ...`). Pixel bên ngoài vùng chọn được giữ nguyên 100% nhờ ghép ngược (`compositeMaskedPatch`) theo alpha + feather.
   - **Chế độ 0đ (MI-GAN ONNX)**: fallback tại trình duyệt không cần API key để xoá vật thể trong vùng chọn.
3. **Thay nền nâng cao (Replace Background) — Tab thứ 2 trong `Xoá nền` (`remove-bg`):**
   - Chia inspector `Xoá nền` thành 2 tab: **Xoá nền | Thay nền** (không tăng thêm item trên rail).
   - 6 nguồn nền: **Màu đặc**, **Gradient 2 điểm** (tuỳ góc), **Làm mờ nền gốc (Bokeh)** giữ ảnh gốc làm mờ sau chủ thể, **6 mẫu Studio** (trắng mềm, xám ấm, kem, xanh nhạt, xanh đêm, ấm hoàng hôn), **Ảnh nền** (chọn từ khay filmstrip hoặc tải file), và **Nền AI (Gemini BYOK)**.
   - Tinh chỉnh viền ghép: **Làm mềm viền (Feather)**, **Thu gọn viền (Defringe/Choke)**, và **Bóng đổ chủ thể (Drop shadow)**.
   - Xem trước trực tiếp trên `EditorCanvas` (tắt overlay cũ khi preview), áp dụng thành bản chỉnh non-destructive có thể Undo/Redo.
4. **Retouch chân dung (`portrait`, nhóm `AI` trên rail):**
   - Phát hiện khuôn mặt client-side 0đ: tải lười **MediaPipe Face Landmarker** (478 điểm mốc — Apache-2.0, CDN) để khoanh chính xác vùng da, mắt, miệng; tự động fallback về **BlazeFace self-host (225 KB)** + lọc vùng da YCbCr khi offline hoặc CDN bị chặn.
   - Bộ công cụ trực tiếp: **Mịn da** (surface blur bảo toàn cạnh mắt/môi/tóc), **Sáng khuôn mặt**, **Sáng & rõ mắt**, **Trắng răng**, **Xoá mắt đỏ** (tự động + chế độ chấm tay trực tiếp lên canvas), và **Làm mờ hậu cảnh chân dung** (portrait bokeh nhẹ).
   - Tuỳ chọn xem nhanh **So sánh gốc** (Before/After) trước khi bấm Áp dụng (commit vào document, hỗ trợ Undo).
5. **Batch Recipe (`batch`, nhóm `Tiện ích` trên rail):**
   - Kho IndexedDB riêng **`image-tools-recipes` (v1)** — tuyệt đối không thay đổi version các DB cũ (`image-tools`, `image-tools-blobs`, `image-tools-library`).
   - **5 công thức built-in**: *Ảnh web siêu nhẹ (< 300 KB)*, *Ảnh sản phẩm Shopee / TMĐT*, *Story / Reels 9:16*, *Đóng dấu bản quyền hàng loạt*, *Scan tài liệu rõ nét*.
   - **11 loại bước**: 9 bước client 0đ (`resize`, `target-kb`, `adjust`, `frame`, `watermark-text`, `crop-ratio`, `rotate`, `portrait`, `convert-client`) và 2 bước server (`remove-bg`, `upscale`).
   - CRUD công thức tuỳ chỉnh + **Nhập / Xuất JSON**, **Xem trước trên ảnh mẫu**, **xác nhận rõ số lượt Cloudflare** trước khi chạy công thức có bước server, và 2 đầu ra: **Áp dụng vào khay filmstrip** hoặc **Xuất thẳng ZIP** (`fflate`).

---

## 2. Kiến trúc & phân rã module

| Hạng mục | File mới / cập nhật | Vai trò |
| --- | --- | --- |
| Clone & Spot Heal | `web/src/lib/retouch-brush.ts` | Thuật toán `stampCloneDab`, `stampCloneLine`, `applySpotHealDab`, `applySpotHealLine` trên `Uint8ClampedArray` |
| UI Clone/Heal | `web/src/panels/RetouchPanel.tsx`, `tools.ts`, `PanelSwitch.tsx`, `icons.tsx`, `Layout.tsx` | Inspector riêng `Clone & Vá mụn` (tab `Vá mụn (J)` / `Clone (C)`), nút chọn mẫu không cần Alt, vòng tròn cọ + chữ thập nguồn, So sánh gốc, quản lý layer `Retouch` |
| Generative Fill | `web/src/lib/gen-fill.ts`, `web/src/components/GenFillModal.tsx`, `web/src/agent/providers/gemini.ts` | Chuẩn bị context + mask, mở rộng `generateImage(extraImages)`, composite theo feather, fallback MI-GAN |
| Replace Background | `web/src/lib/bg-replace.ts`, `web/src/panels/ReplaceBgPanel.tsx`, `web/src/pages/EditorPage.tsx` | 6 nguồn nền + feather/defringe/shadow + tab `Xoá nền \| Thay nền` + event `it:bg-tab` |
| Retouch chân dung | `web/src/lib/portrait.ts`, `web/src/panels/PortraitPanel.tsx`, `THIRD_PARTY_NOTICES.md`, `web/src/data/licenses.ts` | MediaPipe Face Landmarker lazy + BlazeFace fallback + xử lý da/mắt/răng/mắt đỏ/bokeh |
| Batch Recipe | `web/src/lib/recipes.ts`, `web/src/lib/batch-runner.ts`, `web/src/panels/BatchPanel.tsx` | IndexedDB `image-tools-recipes` v1, 5 recipe sẵn, pipeline 11 bước, quota guard, ZIP/filmstrip |
| Tích hợp toàn cục | `web/src/tools.ts`, `PanelSwitch.tsx`, `icons.tsx`, `CommandPalette.tsx`, `agent/tools.ts`, `agent/loop.ts`, `styles.css` | Đăng ký `portrait` & `batch`, Command Palette, phím tắt `C`/`J`, **+6 tool Gemini Agent (tổng 51 tool)** |

### 2.1 Gemini Agent tools mới (+6 → tổng 51 tool)

1. `generative_fill` — Điền/xoá nội dung trong vùng chọn hiện tại bằng Gemini BYOK hoặc MI-GAN (timeout 60s).
2. `replace_background` — Thay nền ảnh đã tách nền (màu, gradient, bokeh, studio, AI).
3. `spot_heal` — Vá điểm/vùng khuyết trên ảnh tại toạ độ `(x, y, radius)` vào layer `Retouch`.
4. `retouch_portrait` — Tự động làm mịn da, sáng mặt, sáng mắt, trắng răng, xoá mắt đỏ, làm mờ nền chân dung.
5. `list_recipes` — Liệt kê các Batch Recipe (built-in và người dùng tạo).
6. `run_recipe` — Chạy một Batch Recipe lên ảnh hiện tại hoặc toàn bộ khay ảnh (chỉ chạy bước client tự động; cảnh báo nếu cần xác nhận lượt server).

---

## 3. Kiểm thử tự động (Playwright)

| Kịch bản | Mục tiêu kiểm chứng |
| --- | --- |
| `web/scripts/check-v26-retouch-brush.mjs` | Spot Healing (`J`) xoá chấm đen + tạo layer `Retouch`; Clone Stamp (`C`) `Alt+Click` nhân bản đúng pixel màu; F5 & `Ctrl+Z` hoàn tác |
| `web/scripts/check-v26-genfill.mjs` | Tạo vùng chọn, mock Gemini gửi 2 ảnh (context + mask), chèn layer `Gen Fill:` chỉ đổi pixel bên trong vùng chọn, giữ 100% pixel ngoài vùng chọn |
| `web/scripts/check-v26-replace-bg.mjs` | Tab `Thay nền` trong `/remove-background`, đổi màu nền giữ nguyên chủ thể đỏ từ mask, `Ctrl+Z` hoàn tác, kiểm tra chế độ Studio/Bokeh |
| `web/scripts/check-v26-portrait.mjs` | Mở `Retouch chân dung`, kéo slider làm mịn/sáng mặt & áp dụng an toàn (kể cả khi CDN offline/fallback), Undo khôi phục |
| `web/scripts/check-v26-batch.mjs` | Mở `Batch Recipe`, kiểm tra 5 công thức sẵn, tạo công thức tuỳ chỉnh + F5 giữ nguyên trong `image-tools-recipes`, chạy trên nhiều ảnh và kiểm tra bước server yêu cầu xác nhận |
| `web/scripts/check-v26-integration.mjs` | Command Palette tìm được toàn bộ lệnh v2.6, phím tắt `C`/`J`, xác nhận đủ 51 Gemini Agent tool, không lỗi console |
