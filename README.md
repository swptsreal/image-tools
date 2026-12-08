# Image Tools

Công cụ xử lý ảnh chạy trên **Cloudflare Workers + Images + D1 + R2**.
Dành cho một cá nhân hoặc nhóm nhỏ (≤ 10 người), bảo vệ bằng Cloudflare Access.

Không có server riêng, không database tự quản, không Docker.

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

Mọi thao tác đều loại bỏ EXIF (kể cả GPS) trừ khi chọn "Giữ metadata".

---

## Kiến trúc

```
Cloudflare Access (email OTP)
        │
        ▼
Worker (Hono)
  /api/*  ── Images binding ──▶ transform / segment
          ── D1   (jobs, quota)
          ── R2   (in/<id>, out/<id>, lifecycle 24h)
  /*      ── Static assets (React SPA)
```

- **Không có bảng users**: danh tính lấy từ Access JWT.
- **Chỉ 2 bảng**: `jobs`, `quota`.
- **Không Queue, không cron dọn file**: batch chạy tuần tự từ client, R2 lifecycle tự xoá.
- **Chưa bật Workers AI binding** (M2: alt-text). Bỏ binding để `wrangler dev` chạy offline được.

---

## Chạy local

```bash
npm install
npm --prefix web install

cp .dev.vars.example .dev.vars      # đã có sẵn bản local
node scripts/make-fixture.mjs

npx wrangler d1 execute image-tools --local --file=./migrations/0001_init.sql
npm run build                        # build SPA vào web/dist

# terminal 1
npx wrangler dev --port 8787

# terminal 2 (tuỳ chọn, hot reload UI)
npm --prefix web run dev             # http://localhost:5173
```

Mở http://127.0.0.1:8787

### Biến trong `.dev.vars`

| Biến | Ý nghĩa |
| --- | --- |
| `DEV_BYPASS_AUTH=1` | Bỏ qua Access JWT. **Chỉ dùng local.** |
| `DEV_USER_EMAIL` | Email giả lập |
| `DEV_PASSTHROUGH=1` | Không gọi Images (binding không chạy đầy đủ ở local), trả nguyên ảnh |

> Đặt `DEV_PASSTHROUGH=0` nếu chạy `wrangler dev --remote` để test Images thật.

---

## Triển khai

### 1. Tạo tài nguyên

```bash
npx wrangler d1 create image-tools
npx wrangler r2 bucket create image-tools
```

Sao chép `database_id` vào `wrangler.jsonc`.

### 2. Bật Images Transformations

Dashboard → **Images** → **Transformations** → bật cho zone của bạn.

### 3. Bật Cloudflare Access

Dashboard → **Zero Trust** → **Access** → **Applications** → *Add an application* → *Self-hosted*

| Trường | Giá trị |
| --- | --- |
| Domain | `images.<domain-cua-ban>` |
| Session duration | 24 giờ |
| Policy | `Allow` · **Emails ending in** `@<domain-cua-ban>` |
| Login method | One-time PIN |

### 4. Biến môi trường

Sửa `[vars]` trong `wrangler.jsonc`:

```toml
ALLOWED_DOMAIN = "yourdomain.com"
ADMIN_EMAIL    = "admin@yourdomain.com"
```

Đặt secret Access (Audience tag trong Access Application):

```bash
npx wrangler secret put ACCESS_AUD
npx wrangler secret put TEAM_DOMAIN     # ví dụ: yourteam.cloudflareaccess.com
```

### 5. Migration + deploy

```bash
npm run db:migrate
npm run deploy
```

### 6. Vòng đời file trên R2

Dashboard → R2 → bucket `image-tools` → **Settings** → **Object lifecycle**:

- Rule: `Delete objects` sau **1 ngày** (hoặc khớp `FILE_TTL_HOURS`).

Đây là lớp xoá thật sự — không phụ thuộc code.

---

## Cấu hình

| Biến | Mặc định | Ghi chú |
| --- | --- | --- |
| `FILE_TTL_HOURS` | 24 | Thời gian giữ kết quả |
| `MAX_UPLOAD_MB` | 25 | Giới hạn mỗi ảnh |
| `MAX_PIXELS` | 40000000 | Chống ảnh giải nén quá lớn |
| `AVIF_MAX_DIM` | 1200 | **Giới hạn cứng của Cloudflare Images** |
| `QUOTA_ALT_TEXT_PER_DAY` | 20 | Chưa dùng ở M1 |
| `WATERMARK_MODE` | server | Chưa dùng ở M1 |

---

## Giới hạn cần biết

- **AVIF** tối đa **1200px** mỗi chiều và **không nhận AVIF đầu vào** (trừ Enterprise).
  Khi chọn AVIF cho ảnh lớn, server tự thu nhỏ và trả cảnh báo.
- **Không xuất được BMP / ICO** — Cloudflare Images chỉ xuất JPEG/PNG/WebP/AVIF/GIF.
- **5.000 transformation/tháng** ở gói Free, sau đó $0.50/1.000.
- **Gói Free: 10ms CPU/request** → vì vậy ZIP và PDF làm ở trình duyệt.

---

## Cấu trúc

```
src/
  index.ts      Hono app, routes, auth guard
  auth.ts       Verify Cloudflare Access JWT
  tools.ts      Map tool → tham số Images + validate
  images.ts     Gọi Images binding
  format.ts     Magic bytes + đọc kích thước
  db.ts         Truy vấn D1
  quota.ts      Đếm quota nguyên tử
  config.ts     Đọc env
web/
  src/pages/    Home, ToolPage, History
  src/lib/zip.ts  ZIP ở trình duyệt
migrations/     0001_init.sql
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

- Watermark (Images overlay — cần kiểm chứng tham số)
- Alt-text bằng Workers AI + quota
- Ảnh thẻ có DPI 300 (xuất PDF phía client)
- Upscale / xoá vật thể / auto-blur (cần Cloudflare Containers)
