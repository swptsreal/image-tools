# PRD v2.3 — Nền tảng Blob Store, Tiện ích Màu/QR/Phối cảnh & Command Palette

**Trạng thái:** Đã triển khai  
**Liên quan:** [`V2-STATUS.md`](V2-STATUS.md) · [`V2.2-PROPOSALS.md`](V2.2-PROPOSALS.md) · [`GEMINI-DIRECT.md`](GEMINI-DIRECT.md)

---

## 1. Mục tiêu

Nâng cấp Editor theo hướng **cân bằng thực dụng + tối ưu nền tảng** (client-first, 0 lượt Cloudflare):

1. Chống phình IndexedDB và tăng tốc auto-save/F5 bằng **Blob Store dedupe (SHA-256)**.
2. Hoàn thiện nhóm phân tích & chọn màu: **Histogram RGB/Luma**, **Color Palette**, **Eyedropper (`I`)**.
3. Thêm công cụ thiết kế/chỉnh ảnh thực dụng: **Mã QR (layer sửa được + PNG/SVG)** và **Straighten & Perspective (4 góc)**.
4. Tăng tốc thao tác bàn phím/chuột: **Command Palette (`Ctrl/Cmd+Shift+P`)** và **Submenu Context Menu**.
5. Tự động expose các thao tác mới cho **Gemini Agent BYOK**.

---

## 2. Chi tiết kỹ thuật

| Hạng mục | Module chính | Ghi chú |
| --- | --- | --- |
| **Blob Store + Dedupe History** | `web/src/lib/idb.ts`, `web/src/lib/blob-store.ts`, `web/src/files.tsx` | Kho `image-tools-blobs` (v1) riêng để tương thích ngược `image-tools` (v1); thay data URL bằng `blob-ref://<sha256>`; GC tự dọn blob mồ côi. |
| **Histogram + Palette + Eyedropper** | `web/src/lib/color-analysis.ts`, `web/src/components/Histogram.tsx`, `web/src/components/PaletteStrip.tsx`, `AdjustPanel.tsx`, `ComposePanel.tsx` | Histogram 256 bin (RGB/Luma); median-cut 6 màu chủ đạo; Eyedropper đọc pixel trực tiếp từ composite canvas (mọi trình duyệt) + 8 màu vừa hút. |
| **QR Code Layer & Export** | `web/src/lib/qr.ts`, `web/src/components/QrModal.tsx`, `ComposePanel.tsx` | Dùng `uqr` (MIT, ~5 KB); lưu `qrConfig` trên `ImageLayer` để sửa lại nội dung sau F5; xuất PNG/SVG trực tiếp. |
| **Straighten & Perspective** | `web/src/lib/perspective.ts`, `web/src/panels/CropPanel.tsx` | 3 tab trong `Crop`: `Cắt khung` · `Nắn thẳng` (`-45°…+45°`, kéo đường chân trời, auto-crop kín 4 góc) · `Phối cảnh` (Homography 3×3 + bilinear). |
| **Submenu + Command Palette** | `web/src/components/ContextMenu.tsx`, `CommandPalette.tsx`, `LayerDock.tsx`, `Layout.tsx` | Submenu 2 cấp tự lật theo viewport; Command Palette `Ctrl/Cmd+Shift+P` tìm tiếng Việt không dấu; giữ `Ctrl/Cmd+K` cho Trợ lý AI. |
| **Gemini Agent v2.3** | `web/src/agent/tools.ts`, `web/src/agent/loop.ts` | Thêm `add_qr_layer`, `extract_palette`, `straighten`, `perspective`. |

---

## 3. Kiểm thử Playwright

- `web/scripts/check-blob-store.mjs` — dedupe blob, F5 khôi phục, GC orphan blobs.
- `web/scripts/check-color-tools.mjs` — Palette, Eyedropper (`I`), Histogram RGB/Luma live.
- `web/scripts/check-qr.mjs` — chèn QR, sửa nội dung QR, F5 giữ metadata.
- `web/scripts/check-perspective.mjs` — Straighten auto-crop + Perspective 4 góc.
- `web/scripts/check-command-submenu.mjs` — Command Palette (`Ctrl+Shift+P`), không đụng `Ctrl+K`, Submenu Blend.
