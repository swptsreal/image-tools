# Đề xuất Giải pháp Cloudflare
## Quick Image Tools — thay server riêng bằng Cloudflare Edge + AI

**Phiên bản:** 1.0
**Tham chiếu:** `PRD-v2.1.md`, `TECHNICAL_SOLUTION.md`
**Trạng thái:** Đề xuất — chờ chốt

---

## 1. Tóm tắt & khuyến nghị

**Kết luận: có thể bỏ hoàn toàn server riêng.** Ba phát hiện quyết định:

1. **Cloudflare Images đã có sẵn xoá nền bằng AI.** Tham số `segment=foreground` chạy model **BiRefNet** trên Workers AI, nhưng **được tính tiền như một lần transform thường** — không có phụ phí neuron, không cần GPU riêng. Đây chính là model mà bản thiết kế trước định tự host.
2. **Nén, đổi định dạng, resize, crop, xoá EXIF, watermark, đổi nền** đều là tham số URL/binding của Images — không cần viết pipeline Pillow, không cần container.
3. **Cloudflare Access (Zero Trust)** thay thế toàn bộ hệ thống đăng nhập: không password, không bảng `users`/`sessions`/`invites`, không SMTP, và mặc định **không public** — đúng yêu cầu.

**Hệ quả:** hệ thống rút từ **6 container + Postgres + Redis** xuống **1 Worker + 2 bảng D1 + 1 bucket R2**. Chi phí thực tế với nhóm ≤ 50 người: **$0–5/tháng**.

| | Thiết kế cũ (VPS) | Cloudflare |
| --- | --- | --- |
| Thành phần | 6 container | 1 Worker + D1 + R2 |
| Bảo trì | OS patch, Docker, Postgres, backup | `wrangler deploy` |
| Chi phí | $8–20/tháng + thời gian | $0–5/tháng |
| Cold start model | 3–8s | Không (model phía Cloudflare) |
| Chịu tải đột biến | Cần nâng cấp VPS | Tự động |
| Xoá nền | Tự host BiRefNet (~60MB RAM/lần) | 1 tham số |

**Khuyến nghị:** dựng **v1 hoàn toàn trên Cloudflare**, chỉ bổ sung **1 Container** sau này nếu thực sự cần upscale/inpainting (xem §7.3).

### 1.1. Quyết định đã chốt

| # | Điểm | Chốt |
| --- | --- | --- |
| 1 | Phạm vi AI v1 | **Bỏ** upscale, eraser, auto-blur. v1 = Images native + Workers AI (alt-text) |
| 2 | Xác thực | **Cloudflare Access** (Zero Trust, email OTP) |
| 3 | Domain | **Đã có domain trên Cloudflare** → dùng được `/cdn-cgi/image/`, custom hostname, Access |
| 4 | Gói Workers | **Free trước**, nâng Paid khi cần |
| 5 | Lưu kết quả | **24 giờ**, R2 Lifecycle tự xoá |
| 6 | Alt-text | **Có trong v1**, dùng Workers AI |
| 7 | Quy mô | **≤ 10 người** |
| 8 | Access allowlist | **Cả domain** (email kết thúc bằng `@<domain>`) |
| 9 | Watermark | **Có trong v1** — Images overlay, fallback canvas phía client |
| 10 | Quota alt-text | **20 ảnh/ngày cho toàn instance** |
| 11 | Admin | **1 email cấu hình qua biến môi trường** |

**Hệ quả của gói Free (10ms CPU/request) — điểm phải xử lý đúng:**

| Việc | Trên Free | Cách xử lý |
| --- | --- | --- |
| Transform ảnh | ✅ Gần 0 CPU (Images làm hộ, Worker chỉ chờ I/O) | Giữ nguyên |
| Batch 20 ảnh | ✅ I/O-bound, xử lý tuần tự | Giới hạn 20 ảnh/lần |
| **ZIP** | ❌ CRC32 của 60MB ≈ 60ms CPU > 10ms | **Nén ZIP ở trình duyệt** (`fflate`) |
| **PDF** | ❌ Tương tự | **Tạo PDF ở trình duyệt** (`pdf-lib`) |
| Alt-text | ✅ Nhưng tốn neuron | Quota thấp, xem §7.2 |
| D1 / KV / R2 | ✅ Trong hạn mức free | — |

> **Điểm mấu chốt:** chuyển ZIP và PDF sang **trình duyệt**. Ảnh đã nằm trong bộ nhớ trình duyệt để preview, nên nén/tạo PDF tại chỗ tốn 0 CPU server và **không giới hạn số ảnh** như khi làm ở Worker. Nhờ vậy gói Free vẫn dùng được đầy đủ tính năng.

---

## 2. Đối chiếu tính năng: Cloudflare làm được gì

Đây là phần quan trọng nhất — quyết định phạm vi.

| # | Tính năng (PRD) | Cơ chế Cloudflare | Trạng thái |
| --- | --- | --- | --- |
| F1 | Nén ảnh | Images: `quality`, `format`, `width` | ✅ Native |
| F2 | Đổi định dạng | Images: `format=jpeg\|png\|webp\|avif` | ✅ (AVIF ≤ 1.200px) |
| F3 | Resize | `width`, `height`, `fit=scale-down` | ✅ |
| F3 | Crop | `fit=crop`, `gravity=auto\|face`, `zoom` | ✅ |
| F3 | Xoay / lật | `rotate` | ✅ xoay; ⚠️ lật cần kiểm chứng |
| F3 | Preset kích thước | Map sang `width`/`height`/`fit` | ✅ |
| — | Xoá EXIF | `metadata=none` | ✅ |
| F4 | Upload đa năng | FE + R2 | ✅ |
| F5 | Batch + ZIP | Worker + R2 + `fflate` (STORE) | ⚠️ ≤ 50 ảnh/lần |
| F6 | Ảnh → PDF | `pdf-lib` trong Worker | ⚠️ bundle + CPU |
| F7 | **Xoá nền** | **Images `segment=foreground`** | ✅ **Native** |
| F7 | Nền màu thay thế | `segment=foreground` + `background=white` | ✅ |
| F10 | Thay nền bằng ảnh | `segment` + composite trong Worker | ⚠️ cần xử lý thêm |
| F11 | Chuẩn hoá ảnh sản phẩm | `segment` + `background` + `trim` + `fit=pad` | ✅ |
| F12 | Ảnh thẻ | `segment` + `background` + `fit=crop` + `gravity=face` | ⚠️ đúng pixel, **không set được DPI 300** |
| — | Watermark | Images binding `overlay` | ✅ |
| F8 | **Upscale (siêu phân giải)** | Không có model nào | ❌ Cần Container |
| F9 | **Xoá vật thể (inpainting)** | Không có model nào | ❌ Cần Container |
| F13 | Auto blur theo vùng | `blur` chỉ áp toàn ảnh, không trả bounding box | ❌ Cần Container |
| F14 | Alt-text / SEO | Workers AI VLM (image-to-text) | ✅ Tốn neuron |
| — | Nén theo KB mục tiêu | Không có binary search rẻ | ⚠️ Xấp xỉ bằng preset |
| F15–F18 | Đăng nhập, invite, quota, lịch sử | Access + D1 | ✅ |

**Đọc bảng này theo cách này:** 4 tool core + xoá nền + ảnh thẻ + ảnh sản phẩm + alt-text = **hoàn toàn miễn phí hạ tầng riêng**. Ba tính năng upscale/eraser/auto-blur là phần duy nhất thực sự cần compute tự quản.

---

## 3. Kiến trúc

```
                    ┌──────────────────────────────┐
   Người dùng ─────▶│  Cloudflare Access (Zero Trust)│
                    │  Email OTP · allowlist domain │
                    └──────────────┬───────────────┘
                                   │ (đã xác thực)
                    ┌──────────────▼───────────────┐
                    │  Worker  (Hono + Static Assets)│
                    │  /            → SPA build      │
                    │  /api/*       → JSON API       │
                    └───┬───────┬────────┬──────┬───┘
                        │       │        │      │
             ┌──────────▼─┐ ┌───▼───┐ ┌──▼───┐ ┌▼────────────┐
             │  Images    │ │  AI   │ │  D1  │ │  R2          │
             │  binding   │ │binding│ │ jobs │ │ uploads/      │
             │  segment   │ │ VLM   │ │quota │ │ outputs/      │
             │  resize    │ │       │ │      │ │ (lifecycle)   │
             │  format    │ └───────┘ └──────┘ └──────────────┘
             └────────────┘
                        ┌───────────┐   ┌──────────────┐
                        │  Queues   │   │  Cron Trigger │
                        │  batch    │   │  dọn DB       │
                        └───────────┘   └──────────────┘
```

**Không còn:** Postgres, Redis, FastAPI, Pillow, ONNX, Docker, Caddy, backup script.

---

## 4. Thành phần & binding

| Binding | Sản phẩm | Vai trò | Free tier |
| --- | --- | --- | --- |
| `IMAGES` | Cloudflare Images | Transform + `segment` | 5.000 transform/tháng |
| `AI` | Workers AI | Alt-text, phân loại | 10.000 neuron/ngày |
| `DB` | D1 | Job + quota | 5GB, 100k write/ngày |
| `BUCKET` | R2 | Ảnh tạm | 10GB, không phí egress |
| `QUEUE` | Queues | Batch/job dài | 10.000 thao tác/ngày |
| `KV` | KV | Cache, rate-limit | 1GB, 100k read/ngày |
| `ASSETS` | Workers Static Assets | SPA | gộp trong Worker |

`wrangler.jsonc`:

```jsonc
{
  "name": "image-tools",
  "main": "src/index.ts",
  "compatibility_date": "2026-12-01",
  "assets": {
    "directory": "./web/dist",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application"
  },
  "observability": { "enabled": true },
  "images": { "binding": "IMAGES" },
  "ai": { "binding": "AI" },
  "d1_databases": [{ "binding": "DB", "database_name": "image-tools", "database_id": "..." }],
  "r2_buckets": [{ "binding": "BUCKET", "bucket_name": "image-tools" }],
  "kv_namespaces": [{ "binding": "KV", "id": "..." }],
  "queues": {
    "producers": [{ "binding": "QUEUE", "queue": "img-jobs" }],
    "consumers": [{ "queue": "img-jobs", "max_batch_size": 5, "max_retries": 2 }]
  },
  "triggers": { "crons": ["*/30 * * * *"] }
}
```

---

## 5. Xác thực: Cloudflare Access thay toàn bộ code auth

> ⛔ **Mục này KHÔNG còn áp dụng.** Dự án đã chuyển sang **public 100%, không đăng nhập**.
> Access application đã bị xoá; `auth.ts` và các secret `TEAM_DOMAIN`/`ACCESS_AUD` đã bỏ.
> Nội dung dưới đây giữ lại làm tham chiếu nếu sau này cần bật lại chế độ riêng tư.
> Trạng thái hiện tại: xem `README.md` và §17.

Đây là điểm tiết kiệm lớn nhất về công sức.

**Cách hoạt động:**
1. Bật Zero Trust → tạo Access Application trỏ tới Worker.
2. Policy: `Allow` nếu email thuộc `@yourcompany.com` hoặc nằm trong danh sách mời.
3. Người dùng mở link → nhập email → nhận mã OTP 6 số qua email → vào.
4. Worker nhận header `Cf-Access-Jwt-Assertion` (và `Cf-Access-Authenticated-User-Email`).

**Được gì:**
- Không bảng `users`, `sessions`, `invites`.
- Không password, không argon2, không CSRF, không rate-limit đăng nhập.
- Không cần SMTP — Cloudflare gửi OTP.
- **Mặc định không public**: người ngoài không có email trong policy thì không vào được, kể cả khi biết URL.
- Có sẵn audit log ai đăng nhập lúc nào.

**Phải làm:** verify JWT trong Worker (đừng tin header thô, vì có thể bypass nếu route không qua Access):

```ts
import { jwtVerify, createRemoteJWKSet } from "jose";

const JWKS = createRemoteJWKSet(
  new URL(`https://${env.TEAM_DOMAIN}/cdn-cgi/access/certs`)
);

async function getUser(req: Request, env: Env): Promise<string | null> {
  const jwt = req.headers.get("Cf-Access-Jwt-Assertion");
  if (!jwt) return null;
  try {
    const { payload } = await jwtVerify(jwt, JWKS, {
      issuer: `https://${env.TEAM_DOMAIN}`,
      audience: env.ACCESS_AUD,
    });
    return String(payload.email);
  } catch {
    return null;
  }
}
```

> ⚠️ Gói Zero Trust miễn phí hiện hỗ trợ **tới 50 người dùng** — đúng phạm vi dự án. Cần xác nhận lại điều kiện khi triển khai vì Cloudflare có thể đổi chính sách.

**Phương án B** (nếu không muốn phụ thuộc Access): password + D1 session. Khi đó quay lại đúng thiết kế `TECHNICAL_SOLUTION.md` §10 nhưng bỏ Postgres. Khuyến nghị dùng Access vì đơn giản hơn nhiều và đúng tinh thần "chưa public hoàn toàn".

---

## 6. Pipeline ảnh

### 6.1. Một endpoint, nhiều tham số

```ts
// POST /api/jobs  →  tạo job, trả kết quả ngay nếu nhanh
async function transform(env: Env, input: R2ObjectBody, p: Params) {
  const out = await env.IMAGES
    .input(input.body)
    .transform({
      width: p.width,
      height: p.height,
      fit: p.fit,                      // scale-down | contain | cover | crop | pad
      gravity: p.gravity,              // auto | face | left | right | ...
      zoom: p.zoom,
      rotate: p.rotate,
      format: p.format,                // jpeg | png | webp | avif
      quality: p.quality,              // 1–100
      background: p.background,        // #FFFFFF | transparent
      segment: p.removeBg ? "foreground" : undefined,
      metadata: p.keepExif ? "keep" : "none",
      sharpen: p.sharpen,
    })
    .output({ format: p.format });
  return out.response();
}
```

### 6.2. Bảng map tool → tham số

| Tool | Tham số Images |
| --- | --- |
| `compress` | `quality` (preset 85/72/55), `format=auto`, `metadata=none` |
| `convert` | `format=<đích>`, `metadata=none` (hoặc `keep`) |
| `resize` | `width`, `height`, `fit=scale-down` |
| `crop` | `fit=crop`, `width`, `height`, `gravity=auto\|face`, `zoom` |
| `remove-bg` | `segment=foreground`, `format=png` |
| `remove-bg` + nền màu | `segment=foreground`, `background=#FFFFFF`, `format=png\|jpeg` |
| `id-photo` | `segment=foreground`, `background=#2E5CFF`, `fit=crop`, `gravity=face`, `zoom=0.6`, `width=354`, `height=472` |
| `product-photo` | `segment=foreground`, `background=#FFFFFF`, `trim`, `fit=pad`, `width=1000`, `height=1000` |
| `watermark` | Images binding: transform → `draw` overlay → output |
| `social-preset` | `fit=crop`, `gravity=auto`, `width`/`height` theo preset |

### 6.3. Luồng xử lý

```
FE ──POST /api/jobs──▶ Worker
                        1. verify Access JWT
                        2. kiểm quota (D1)
                        3. validate magic bytes + size
                        4. PUT R2: uploads/<uuid>
                        5. env.IMAGES.input(...).transform(...).output()
                           ├─ < 30s, ảnh ≤ 20MB → trả trực tiếp (stream)
                           └─ lớn/batch → đẩy Queue
                        6. PUT R2: outputs/<uuid>
                        7. INSERT jobs (D1) với expires_at
                        8. trả { id, url: "/api/files/<id>" }
```

> **Không cần job queue cho ảnh đơn.** Transform của Images chạy ở edge, thường < 1s. Queue chỉ dùng cho batch ≥ 10 ảnh hoặc ZIP.

### 6.4. Vì sao nhanh hơn tự host

| Bước | VPS tự host | Cloudflare |
| --- | --- | --- |
| Upload vào server | 200–800ms | PUT R2 song song |
| Decode + resize | 50–150ms | Trong Images, không tính vào Worker |
| Xoá nền | 2–6s (CPU) | ~1s (GPU dùng chung) |
| Encode | 30–100ms | Trong Images |
| Tổng | 3–7s | **0,5–1,5s** |

---

## 7. AI: ba tầng

### 7.1. Tầng 1 — Images (rẻ nhất, nên dùng tối đa)

- **`segment=foreground`** → BiRefNet, trả PNG nền trong suốt.
- **`background=`** → đổ nền màu, kể cả `transparent`.
- **`gravity=face`** → phát hiện khuôn mặt để crop/căn (không trả toạ độ, chỉ dùng để canh khung).
- **`trim`** → tự cắt viền trắng thừa (rất hợp ảnh sản phẩm).

**Chi phí:** tính là transform. Không có neuron, không có phụ phí. 5.000/tháng miễn phí.

### 7.2. Tầng 2 — Workers AI (chỉ cho ngôn ngữ/vision-language)

| Nhu cầu | Model gợi ý | Ghi chú |
| --- | --- | --- |
| Alt-text, mô tả ảnh | VLM image-to-text trong catalog (ví dụ LLaVA 7B hoặc bản nhỏ hơn) | Chọn bản nhỏ để tiết kiệm neuron |
| Phân loại / tag ảnh | model classification | Rẻ |
| Sinh alt từ caption + ngữ cảnh | LLM text | Ghép 2 bước nếu cần tiếng Việt tốt hơn |

- **Giá:** 10.000 neuron/ngày miễn phí, sau đó $0.011/1.000 neuron.
- **Lưu ý:** một số model yêu cầu Workers Paid. Ưu tiên **model vision nhỏ** (ví dụ loại 0.5B) thay vì VLM 7B — chênh lệch neuron có thể 10–20 lần.
- **Ngân sách với 10 người:** nếu mỗi ảnh tốn ~500 neuron, 10.000 neuron/ngày ≈ **20 ảnh/ngày**. Đặt `QUOTA_ALT_TEXT_PER_DAY=20` (toàn instance) và cho người dùng thấy số lượt còn lại.
- **Không lãng phí:** gọi AI **một lần/ảnh**, lưu kết quả vào D1; hiển thị cảnh báo khi gần hết neuron trong ngày.

> ⚠️ Model background-removal riêng của BRIA (`bria/remove-background`) đã bị **gỡ khỏi catalog**. Vì vậy **không** dựa vào nó — dùng `segment` của Images, ổn định và rẻ hơn.

### 7.3. Tầng 3 — Containers (chỉ khi thật cần)

Cloudflare Containers cho phép chạy Docker (Python + ONNX) ngay trong hệ sinh thái Workers. Nhưng:

- **Không có GPU** → upscale/inpainting chạy CPU, chậm.
- Tính tiền theo 10ms: gói Workers Paid có sẵn **25 GiB-giờ + 375 vCPU-phút/tháng**.
- Cold start vài giây khi container ngủ.

**Chỉ dùng cho:** `upscale`, `erase (inpainting)`, `auto-blur` (cần bounding box). Và chỉ khi ba tính năng này thực sự cần thiết.

Ưu điểm lớn: **container có thể chạy gần như nguyên vẹn code FastAPI + Pillow + ONNX đã thiết kế ở `TECHNICAL_SOLUTION.md`** — nên đây là đường nâng cấp, không phải làm lại.

---

## 8. Dữ liệu

### 8.1. D1 — chỉ 2 bảng

```sql
CREATE TABLE jobs (
  id           TEXT PRIMARY KEY,
  user_email   TEXT NOT NULL,
  tool         TEXT NOT NULL,
  params       TEXT NOT NULL,          -- JSON
  status       TEXT NOT NULL,          -- queued|running|done|failed
  input_key    TEXT,
  output_key   TEXT,
  in_bytes     INTEGER,
  out_bytes    INTEGER,
  out_format   TEXT,
  width        INTEGER,
  height       INTEGER,
  error        TEXT,
  created_at   INTEGER NOT NULL,
  finished_at  INTEGER,
  expires_at   INTEGER
);
CREATE INDEX idx_jobs_user ON jobs(user_email, created_at DESC);

CREATE TABLE quota (
  user_email TEXT NOT NULL,
  day        TEXT NOT NULL,            -- YYYY-MM-DD
  grp        TEXT NOT NULL,            -- core|ai
  used       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_email, day, grp)
);
```

Không có `users`, `sessions`, `invites` — Access lo.

Trừ quota nguyên tử trong D1:

```sql
INSERT INTO quota (user_email, day, grp, used) VALUES (?1, ?2, ?3, 1)
ON CONFLICT (user_email, day, grp)
DO UPDATE SET used = used + 1
WHERE used < ?4
RETURNING used;
```

### 8.2. R2 — sống ngắn

```
uploads/<uuid>        → xoá ngay khi job xong
outputs/<uuid>        → lifecycle rule xoá sau 1 ngày
```

Dùng **R2 Lifecycle Rule** thay vì cron: cấu hình một lần, Cloudflare tự xoá. Không cần code dọn dẹp.

### 8.3. Kv

`ratelimit:<email>:<minute>` và cache metadata tool list.

---

## 9. Batch, ZIP, async

Ràng buộc thật của Worker: **128MB RAM**, **30s CPU** (paid; free 10ms).

| Việc | Cách làm |
| --- | --- |
| Batch ≤ 10 ảnh | Chạy song song trong 1 request, trả JSON danh sách |
| Batch 11–20 | Đẩy từng ảnh vào Queue, FE poll D1 |
| Batch > 20 | Từ chối, hướng dẫn chia nhỏ |
| **ZIP** | **Làm ở trình duyệt** bằng `fflate` — không tốn CPU Worker |
| **PDF** | **Làm ở trình duyệt** bằng `pdf-lib` (+ đặt được DPI) |

```ts
// Trình duyệt: gom các file đã tải về thành ZIP, không qua Worker
import { zip } from "fflate";

const files: Record<string, Uint8Array> = {};
for (const job of doneJobs) {
  const buf = await fetch(`/api/files/${job.id}`).then(r => r.arrayBuffer());
  files[job.filename] = new Uint8Array(buf);
}
const zipped = await new Promise<Uint8Array>(res => zip(files, { level: 0 }, (e, d) => res(d)));
download(new Blob([zipped], { type: "application/zip" }), "images.zip");
```

> **Vì sao chuyển sang trình duyệt:** gói Workers Free giới hạn **10ms CPU/request**. CRC32 cho 60MB ảnh tốn ~60ms CPU → vượt giới hạn ngay. Làm ở trình duyệt vừa miễn phí, vừa **không giới hạn số ảnh**, vừa giảm tải cho Worker. Khi nâng Workers Paid, có thể chuyển lại server nếu cần.

**Không làm:** nén ZIP mức 6 hoặc tạo PDF hàng trăm trang trong Worker — sẽ vượt cả CPU và RAM (128MB).

---

## 10. Giới hạn phải biết trước khi chốt

Đây là các điểm sẽ gây bất ngờ nếu không kiểm tra. Đã đối chiếu tài liệu Cloudflare.

| Giới hạn | Ảnh hưởng | Xử lý |
| --- | --- | --- |
| **AVIF output tối đa 1.200px mỗi chiều** | Ảnh 4000px không xuất được AVIF full-size | Tự resize về ≤ 1.200px trước, hoặc chỉ cho AVIF với ảnh nhỏ |
| **AVIF input chỉ có ở Enterprise** | Người dùng upload `.avif` có thể lỗi | Chặn ở FE + báo rõ, hoặc decode bằng WASM phía client |
| **Kích thước tối đa 12.000px** (không phải AVIF) | Ảnh panorama rất lớn bị từ chối | Guard + thông báo |
| **100MB / 100MP** | Đủ rộng cho nhu cầu | Giữ `MAX_UPLOAD_MB=25` |
| **Không set được DPI metadata** | Ảnh thẻ "354×472 @300dpi" chỉ đúng pixel, không đúng DPI | Ghi rõ trong UI; hoặc bước cuối xử lý bằng `pdf-lib` để đặt DPI khi in |
| **`blur` áp toàn ảnh**, không theo vùng | Không làm auto-blur đúng nghĩa | Cần Container, hoặc client-side canvas |
| **Không có upscale / inpainting** | Hai tính năng PRD không làm được | Container, hoặc cắt khỏi v1 |
| **Workers Free = 10ms CPU/request** | Logic nặng (ZIP, PDF) sẽ lỗi | Dùng Workers Paid ($5) nếu cần |
| **5.000 transform/tháng** | Mỗi ảnh × mỗi bộ tham số = 1 transform | Theo dõi; vượt thì lỗi `9422` |
| **`9422` khi vượt quota free** | Transform mới thất bại | Bắt lỗi, fallback trả ảnh gốc + thông báo |

### 10.1. Đếm transform — con số cần nhớ

> Một transform = **một ảnh gốc + một bộ tham số**, tính **một lần/tháng**. Cùng ảnh, cùng tham số, gọi lại bao nhiêu lần cũng không tính thêm. `format` và `quality` **không** thay đổi cách đếm.

Nghĩa là: chỉnh quality qua lại không tốn thêm. Nhưng 1 ảnh xuất 3 kích thước = 3 transform.

---

## 11. Chi phí

### Kịch bản A — Nhóm 10 người (thực tế)

| Hoạt động | Số lượng/tháng |
| --- | --- |
| Ảnh xử lý | 10 người × 30 ảnh = 300 |
| Transform (≈2/ảnh) | ~600 |
| Alt-text | 100 ảnh |

| Dịch vụ | Dùng | Miễn phí | Tính tiền |
| --- | --- | --- | --- |
| Images | 600 transform | 5.000 | $0 |
| Workers AI | ~50.000 neuron | 300.000/tháng | $0 |
| D1 | < 1GB | 5GB | $0 |
| R2 | < 2GB | 10GB | $0 |
| Workers | < 1M request | 3M/tháng | $0 |
| **Tổng** | | | **$0/tháng** |

### Kịch bản B — Nhóm 50 người, dùng nhiều

| Dịch vụ | Dùng | Tính tiền |
| --- | --- | --- |
| Images | 30.000 transform (25.000 vượt) | **$12.50** |
| Workers AI | 500.000 neuron | **$2.20** |
| Workers Paid (bắt buộc nếu cần >10ms CPU) | | **$5.00** |
| D1 / R2 | trong hạn mức | $0 |
| **Tổng** | | **~$20/tháng** |

### So với VPS

| | VPS 8GB | Cloudflare |
| --- | --- | --- |
| Tiền | $8–20 | $0–20 |
| Thời gian bảo trì | 2–4h/tháng | ~0 |
| Rủi ro | OOM, đĩa đầy, model lỗi, backup | Thấp |
| Khi tăng tải | Nâng cấp máy, downtime | Tự động |

→ **Chi phí tiền gần như bằng nhau ở quy mô lớn, nhưng Cloudflare rẻ hơn hẳn ở quy mô nhỏ và tiết kiệm thời gian ở mọi quy mô.**

---

## 12. Triển khai

```bash
# 1. Tạo tài nguyên
wrangler d1 create image-tools
wrangler r2 bucket create image-tools
wrangler kv namespace create KV
wrangler queues create img-jobs

# 2. Migration
wrangler d1 execute image-tools --file=./migrations/0001_init.sql --remote

# 3. Bật Images Transformations (dashboard → Images → Transformations → zone)

# 4. Bật Access (dashboard → Zero Trust → Access → Applications)
#    Policy: Allow · Emails ending in @yourdomain.com  (hoặc danh sách cụ thể)

# 5. Deploy
wrangler deploy
```

**Dev local:** `wrangler dev --remote` (Images và AI cần `--remote` vì không giả lập được đầy đủ).

**Không cần:** Docker, Postgres, Redis, backup script, cron dọn file (R2 lifecycle lo).

---

## 13. Rủi ro

| # | Rủi ro | Mức | Giảm thiểu |
| --- | --- | --- | --- |
| C1 | Vượt 5.000 transform/tháng → lỗi `9422` | TB | Đếm transform trong D1; UI báo "còn N lượt"; bắt `9422` và trả ảnh gốc |
| C2 | AVIF 1.200px làm người dùng hiểu nhầm "lỗi" | TB | Chặn sớm + tooltip giải thích; không cho AVIF với ảnh lớn |
| C3 | Không có upscale/eraser → thiếu tính năng PRD | **Cao** | Chốt lại phạm vi v1; thêm Container sau nếu cần |
| C4 | Ảnh thẻ không đúng DPI | TB | Ghi rõ "đúng kích thước pixel"; xuất PDF để đặt DPI |
| C5 | Worker 128MB / 30s CPU với ZIP lớn | TB | ZIP STORE, batch ≤ 50, phần lớn qua Queue |
| C6 | Phụ thuộc Cloudflare Access (vendor lock) | TB | Code auth tách riêng; có phương án B password+D1 |
| C7 | `segment` thay đổi chất lượng/giá | TB | Theo dõi changelog; có module thay thế |
| C8 | Dữ liệu ảnh đi qua hạ tầng bên thứ ba | TB | Với nhóm riêng, chấp nhận được; ghi rõ trong chính sách; R2 lifecycle 1 ngày |
| C9 | Model AI trong catalog bị gỡ (như `bria/remove-background`) | TB | Không phụ thuộc model riêng lẻ; ưu tiên `segment` của Images |
| C10 | Zero Trust free 50 user thay đổi chính sách | Thấp | Theo dõi; phương án B sẵn có |

---

## 14. Phạm vi v1 (đã chốt)

**Làm trong v1 — 10 người, gói Free, $0/tháng:**

| # | Tính năng | Cơ chế |
| --- | --- | --- |
| 1 | Nén ảnh (3 preset + slider) | `quality`, `format` |
| 2 | Đổi định dạng (JPG/PNG/WebP/BMP/ICO; AVIF ≤ 1.200px) | `format` |
| 3 | Resize + Crop + preset social | `width`, `height`, `fit`, `gravity` |
| 4 | Xoá EXIF | `metadata=none` |
| 5 | **Xoá nền** | `segment=foreground` |
| 6 | Xoá nền + nền màu (ảnh thẻ, ảnh CCCD) | `segment` + `background` + `gravity=face` |
| 7 | Chuẩn hoá ảnh sản phẩm (nền trắng, trim, pad) | `segment` + `background` + `trim` + `fit=pad` |
| 8 | Watermark (logo/text) | Images binding overlay |
| 9 | Batch 20 ảnh | Loop tuần tự, stream từng ảnh |
| 10 | **ZIP nhiều ảnh** | **Trình duyệt** (`fflate`) |
| 11 | **Ảnh → PDF** | **Trình duyệt** (`pdf-lib`) |
| 12 | Alt-text / SEO metadata (20 ảnh/ngày) | Workers AI |
| 13 | Đăng nhập, phân quyền | Cloudflare Access |
| 14 | Lịch sử 24h + quota | D1 + R2 lifecycle |

**Không làm trong v1 (đã chốt):**

| Tính năng | Lý do | Khi nào làm |
| --- | --- | --- |
| Upscale | Không có model trên CF | Khi cần → Container hoặc VPS riêng |
| Xoá vật thể (inpainting) | Không có model | Như trên |
| Auto-blur theo vùng | `blur` chỉ áp toàn ảnh | Như trên |
| Ảnh thẻ đúng DPI 300 | Images không set được DPI | Có thể bù bằng PDF phía client, phase sau |
| Batch > 20, ZIP lớn phía server | Giới hạn 10ms CPU của Free | Khi nâng Workers Paid |

> **Ghi chú về ảnh thẻ:** v1 xuất đúng **kích thước pixel** (354×472). Nếu cần đúng **300 DPI** để in, phần tạo PDF phía trình duyệt có thể đặt DPI — nên đưa vào ngay khi làm PDF, vì chi phí gần như bằng 0.

---

## 15. Cấu hình triển khai (đã chốt)

### 15.1. Cloudflare Access

| Mục | Giá trị |
| --- | --- |
| Application type | Self-hosted |
| Domain | `images.<domain>` |
| Policy | `Allow` · **Emails ending in** `@<domain>` |
| Login method | One-time PIN (email OTP) — không cần IdP |
| Session duration | 24 giờ |
| MFA | Không bắt buộc (OTP đã là 2 lớp với email) |

> Policy theo domain nghĩa là **mọi email thuộc domain đều vào được**. Nếu domain là email công ty thì ổn. Nếu là domain cá nhân (Gmail/Outlook) thì **phải đổi sang danh sách email cụ thể**, vì "cả domain" sẽ mở cho toàn bộ người dùng Gmail.

### 15.2. Biến môi trường

```toml
# wrangler.jsonc → vars
[vars]
TEAM_DOMAIN        = "yourteam.cloudflareaccess.com"
ALLOWED_DOMAIN     = "yourdomain.com"
ADMIN_EMAIL        = "admin@yourdomain.com"

FILE_TTL_HOURS     = "24"
MAX_UPLOAD_MB      = "25"
MAX_BATCH          = "20"
MAX_OUTPUT_DIM     = "12000"     # giới hạn Images
AVIF_MAX_DIM       = "1200"      # giới hạn AVIF của Images

QUOTA_CORE_PER_DAY    = "0"      # 0 = không giới hạn
QUOTA_ALT_TEXT_PER_DAY = "20"    # toàn instance

CAPTION_MODEL      = "@cf/<model-vision-nho>"
WATERMARK_MODE     = "server"    # server | client
```

```bash
# Secrets (không đặt trong file)
wrangler secret put ACCESS_AUD     # Audience tag của Access Application
```

### 15.3. Watermark

**Đường chính (server):** Images binding, chuỗi `transform → overlay → output`.

```ts
const out = await env.IMAGES
  .input(body)
  .transform({ width, height, fit, format })
  .draw(watermarkStream, {
    // tham số overlay của Images binding — cần đối chiếu tài liệu khi code
    // (vị trí neo, độ mờ, tỷ lệ, lặp)
  })
  .output({ format });
```

**Đường lui (client):** nếu overlay không đáp ứng (ví dụ cần watermark theo % kích thước, hoặc binding không hỗ trợ tham số mong muốn), vẽ bằng `canvas` ở trình duyệt trước khi tải về. Chất lượng tương đương, không tốn CPU Worker.

**Cấu hình:** `WATERMARK_MODE=server|client` để chuyển đổi mà không sửa code.

### 15.4. Phân quyền admin

- Access quyết định **ai được vào hệ thống**.
- `ADMIN_EMAIL` quyết định **ai thấy lịch sử của tất cả** và xem thống kê.
- Không có bảng role. So sánh `payload.email === env.ADMIN_EMAIL`.
- Muốn thêm admin thứ hai: đổi biến thành danh sách phân tách bằng dấu phẩy (`ADMIN_EMAILS`).

### 15.5. Quota

| Nhóm | Giới hạn | Đếm theo |
| --- | --- | --- |
| `core` (nén, convert, resize, crop, xoá nền, watermark) | 0 = không giới hạn | — |
| `alt-text` | 20/ngày | **Toàn instance** (bảo vệ 10.000 neuron) |

Khi hết quota alt-text: ẩn nút và hiện "Đã hết lượt hôm nay, reset sau X giờ". Không trả lỗi khó hiểu.

---

## 16. Kết luận

Với yêu cầu hiện tại — *nhóm nhỏ, chưa public, cần FE+BE chạy được ngay, tránh chi phí server* — Cloudflare là lựa chọn tốt hơn rõ rệt so với VPS:

- **Bỏ được 4/5 khối lượng công việc hạ tầng**: không Docker, Postgres, Redis, Pillow, ONNX, backup.
- **Xoá nền là tính năng native**, không phải tự host model.
- **Xác thực gần như miễn phí công sức** nhờ Access.
- **$0/tháng** ở quy mô thực tế của một nhóm nhỏ.

Đánh đổi duy nhất đáng kể: **mất upscale, inpainting và auto-blur** trừ khi thêm Container. Đây là quyết định phạm vi, không phải giới hạn kỹ thuật.

---

## 17. Trạng thái triển khai

**Đã chạy production tại `https://image-tools.sonpt.dev` — public, không đăng nhập.**

| Hạng mục | Trạng thái |
| --- | --- |
| Worker (Hono) + static assets + custom domain | ✅ |
| Xác thực | ⛔ Đã bỏ — public 100% (Access app đã xoá) |
| D1: `jobs`, `daily_counter` (migration 0002) | ✅ |
| R2: `in/<id>`, `out/<id>` + API tải file | ✅ |
| 5 tool: nén, convert, resize, crop, xoá nền | ✅ đã test thật |
| Giới hạn mềm 20 lượt/ngày toàn server | ✅ (429 khi chạm trần, hoàn lượt khi lỗi) |
| Lịch sử tách theo `clientId` trong localStorage | ✅ |
| Magic bytes + đọc kích thước + chặn pixel quá lớn | ✅ |
| Giới hạn AVIF 1200px (tự hạ + cảnh báo) | ✅ |
| SPA React (5 trang tool, lịch sử, before/after) | ✅ |
| ZIP ở trình duyệt (fflate, level 0) | ✅ |
| `workers.dev` | ⛔ Đã tắt (chỉ dùng domain riêng) |

**Kết quả smoke test trên domain thật:**

```
compress   7872 B → 2909 B (-63%)
resize     64×64  → 32×32
remove-bg  → PNG alpha (colorType 6) khi nền trong suốt
remove-bg  → PNG RGB   khi nền trắng (đã flatten)
limit      20/20 → 429 DAILY_LIMIT_REACHED
```

**Bug đã phát hiện và sửa khi test thật:** Images binding `output()` cần **MIME type**
(`image/png`), không phải đuôi file (`png`) — trước đó trả `9432 invalid output format`.

### P2.1 + P2.2 — đã xong

| Tool | Cơ chế | Kết quả test thật |
| --- | --- | --- |
| Tăng độ nét AI | `fit.upscale=generate` (ESRGAN) | 64×64 → 128×128 |
| Xoay & lật | `rotate`, `flip` | OK |
| Cắt viền trắng | `trim={mode:color}` | OK |
| Chỉnh màu & độ nét | `brightness/contrast/saturation/gamma/sharpen` | OK |
| Đóng dấu chữ | `IMAGES.text()` + `.draw()` | OK, tiếng Việt có dấu |
| Ảnh thẻ | `segment` + `gravity=face` + `zoom` + khổ in PDF | 354×472 |
| Ảnh sản phẩm | `segment` + `background` + `fit=pad` | 1000×1000 |
| Ảnh → PDF | `pdf-lib` ở trình duyệt | 0 transformation |

**Ba điều học được khi làm thật:**

1. `.output()` cần **MIME** (`image/png`), không phải đuôi file.
2. `.text()` **bắt buộc có `font`** — thiếu thì lỗi `missing field font`. Đã host `BeVietnamPro-Regular.ttf` cùng domain.
3. **Upscale không cần Container** — `upscale=generate` là tham số của `fit`, tính như một transformation thường.

### P2.3 — chốt và triển khai

| # | Quyết định | Kết quả |
| --- | --- | --- |
| 1 | Hạn mức 3 tầng | **100/ngày** + chặn tháng **4.500** + **20/ngày mỗi IP** — đã test cả 3 ngưỡng trả 429 đúng `reason` |
| 2 | Xoá vật thể | Inpaint **theo vùng crop**, giữ nguyên độ phân giải gốc (test 320×240 → 320×240) |
| 3 | Minh bạch | Dòng "gửi tới Cloudflare Images" trên mọi tool server + trang `/privacy` |
| 4 | Alt-text | **Bỏ** |
| 5 | Watermark logo | Thêm tool client, ghép canvas, xuất ZIP khi nhiều ảnh |
| 6 | Làm mờ chữ | Mở rộng face-blur: OCR → blur từng từ (test: 2 vùng chữ) |
| 7 | Theo dõi lỗi | `POST /api/report` → `console.error` → Workers Logs |
| 8 | Giấy phép | `THIRD_PARTY_NOTICES.md` + `/licenses` + `fonts/OFL.txt` |

**Bug thật phát hiện trong vòng này:**

1. Watermark logo **ghi đè file trùng tên** trong ZIP → đã thêm `uniqueName`.
2. Tesseract v7 **không trả `data.words`** mặc định → phải truyền `{ blocks: true, tsv: true }` và có fallback parse TSV.
3. Nút "Phát hiện khuôn mặt" đổi tên làm test cũ fail → đã cập nhật.
4. **Inpaint lấp ra texture lạ**: mask bị cắt theo bbox của nét tô thay vì cùng khung với ảnh, nên mask phủ 98% thay vì ~35% — model xoá cả vùng. Đã sửa: mask dùng chung `boxX/boxY/boxW/boxH`. Ngoài ra mask của MI-GAN **đảo** (`0` = xoá, `255` = giữ) và model nhận **kích thước gốc**, không ép 512.

**Test cuối:** `smoke-client` 5/5 · `smoke-new` 4/4 · `smoke-inpaint` PASS.

**Còn lại:** không có tính năng nào bị chặn. Toàn bộ chạy trên Cloudflare + trình duyệt, chi phí $0.

*Hướng dẫn chạy và deploy: `README.md`.*
