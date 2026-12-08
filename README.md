# Image Tools

Công cụ xử lý ảnh **công khai, miễn phí, không cần đăng nhập**, chạy trên
**Cloudflare Workers + Images + D1 + R2**.

Giới hạn mềm **20 lượt/ngày cho toàn server** (đặt lại 00:00 UTC) — đủ để test.
Đổi bằng biến `DAILY_LIMIT`, đặt `0` để bỏ giới hạn.

---

## Tính năng

| Công cụ | Cơ chế |
| --- | --- |
| Nén ảnh | Cloudflare Images (`quality`, `format`) |
| Đổi định dạng | JPG / PNG / WebP / AVIF, hỗ trợ HEIC đầu vào |
| Xoá nền | `segment=foreground` (BiRefNet) + nền màu |
| Resize | `width`, `height`, `fit` |
| Crop | `fit=crop` + `gravity` (auto/face/center) |
| ZIP nhiều ảnh | Tạo **ở trình duyệt** bằng `fflate` |

Mặc định loại bỏ EXIF (kể cả GPS), trừ khi chọn "Giữ metadata".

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
- **Chỉ 2 bảng**: `jobs`, `daily_counter`.
- **Lịch sử tách theo trình duyệt** bằng `clientId` sinh trong `localStorage`
  (chỉ để phân tách, không phải bảo mật).
- **Không Queue**: batch chạy tuần tự từ client.
- **Không cron dọn file**: R2 lifecycle tự xoá.

---

## Chạy local

```bash
npm install
npm --prefix web install

cp .dev.vars.example .dev.vars
node scripts/make-fixture.mjs

npx wrangler d1 execute image-tools --local --file=./migrations/0001_init.sql
npx wrangler d1 execute image-tools --local --file=./migrations/0002_public.sql
npm run build

# terminal 1
npx wrangler dev --port 8787

# terminal 2 (tuỳ chọn, hot reload UI)
npm --prefix web run dev
```

Mở http://127.0.0.1:8787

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

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `DAILY_LIMIT` | `20` | Số lượt/ngày cho **toàn server**. `0` = không giới hạn |
| `FILE_TTL_HOURS` | `24` | Thời gian giữ kết quả |
| `MAX_UPLOAD_MB` | `25` | Giới hạn mỗi ảnh |
| `MAX_PIXELS` | `40000000` | Chống ảnh giải nén quá lớn |
| `AVIF_MAX_DIM` | `1200` | Giới hạn cứng của Cloudflare Images |

### Bỏ qua giới hạn khi test

```bash
npx wrangler secret put QUOTA_BYPASS_KEY     # đặt một chuỗi bí mật
```

Rồi trong trình duyệt (DevTools → Console):

```js
localStorage.setItem("it_bypass_key", "<chuỗi đó>")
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
  src/pages/    Home, ToolPage, History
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

---

## Chưa làm (M2+)

- Watermark (Images overlay)
- Alt-text bằng Workers AI
- Ảnh thẻ DPI 300 (xuất PDF phía client)
- Upscale / xoá vật thể / auto-blur (cần Cloudflare Containers)
