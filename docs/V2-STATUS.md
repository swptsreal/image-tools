# V2.0 — Trạng thái triển khai

Cập nhật: bản deploy `8ceed530-164b-4a23-9e71-fb5d3e95f38b`.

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
- [x] **Auto-save 5 giây** — lớp + nhóm tự lưu vào IndexedDB; `Ctrl+S` lưu ngay; bỏ nút Lưu.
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

- [x] **Xoay/lật toàn cục** — Background + mọi layer, giữ layer (rotation/mirror chuẩn hoá).
- [x] **Target tool nhiều ảnh** — PDF/collage dùng bản phẳng gồm mask + layer.
- [x] **Preset pipeline một chạm** — ảnh thẻ, sản phẩm, social, story, web nhẹ.
- [x] **Nút xoay/lật trên thanh công cụ ngang** — dùng được ở mọi tool, kể cả Edit.
- [x] **Bỏ trùng lặp trên header** — không còn bộ xoay/lật và target chip.

## Chưa làm (v2.2)

- [ ] Straighten/perspective, histogram, QR, palette.
- [ ] Xoay tự do theo góc bất kỳ + snapping cho layer.
- [ ] Target layer đơn lẻ cho tool AI (ngoài Background / Tổng hợp).

## Kiểm thử

Đã pass trên bản deploy mới:

```
check-crop        2/2  crop 1:1 + kéo tự do đúng pixel
check-compose     4/4  layer toàn cục, nhóm, auto-save IndexedDB, F5 restore
check-target      3/3  Background giữ layer, Tổng hợp ẩn layer nguồn
check-history     3/3  Ctrl+Z/redo layer + history panel + F5
check-mask        3/3  mask xoá nền render, F5, bỏ mask, undo
check-transform   3/3  thêm khung dịch layer đúng offset
check-rotate      4/4  xoay/lật Background + layer, undo
check-multi       4/4  PDF/collage dùng layer + mask từng ảnh
check-pipeline-preset 3/3  preset một chạm + history + web nhẹ
check-download    3/3  header tải ảnh/preview/ZIP toàn bộ
check-switch-flicker PASS canvas không trống qua 10 tool
check-layout      PASS canvas/inspector/filmstrip/layer dock cố định
check-shortcuts   9/9  help, V/H toàn cục, B chỉ Edit, save, undo, zoom
check-v2          4/4  nén KB, chỉnh màu, che thông tin, nền & khung
check-pipeline    PASS nén KB → chỉnh màu → undo/redo
check-noflash     PASS 11 tool không nháy "Chưa có ảnh"
check-unified     23 tool mở tại chỗ, rail không trùng quick
smoke-client      5/5
smoke-new         4/4
inpaint-quality   PASS
```

`check-toolpage` và `check-persist` đã pass ở các vòng trước; lần chạy lại cuối bị
chặn bởi giới hạn **60 lượt/IP/ngày** (429), không phải lỗi code. Server toàn cục
vẫn còn lượt; giới hạn IP đặt lại 00:00 UTC.
