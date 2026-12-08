# Thiết kế Kỹ thuật (Technical Design) — Phiên bản 2.0
## Quick Image Tools: FE + BE sẵn sàng triển khai

**Phiên bản:** 2.0
**Tham chiếu:** `PRD-v2.1.md`
**Mục tiêu:** một hệ thống FE + BE chạy được ngay bằng `docker compose up`, phục vụ ≤ 50 người dùng trên một máy chủ, không phụ thuộc dịch vụ bên thứ ba.

> ⚠️ **Hướng triển khai đã thay đổi:** hệ thống sẽ dựng trên **Cloudflare**. Xem `CLOUDFLARE_SOLUTION.md` — bản này giữ lại làm **phương án B (VPS)** và làm tài liệu cho phần xử lý ảnh AI nếu phải dùng Cloudflare Containers.

---

## 1. Quyết định kiến trúc

| # | Quyết định | Lý do | Đánh đổi |
| --- | --- | --- | --- |
| D1 | **Xử lý ảnh phía server**, FE chỉ là UI | Một pipeline duy nhất, chạy trên mọi thiết bị, không cần WebGPU/WASM, ít bug | Ảnh rời thiết bị (chấp nhận: instance riêng, invite-only, xoá ngay) |
| D2 | **FE: Next.js 15** · **BE: FastAPI** | ML model là Python-native; Next.js cho SSR/auth và DX tốt | Hai ngôn ngữ trong repo |
| D3 | **Postgres + Redis + đĩa cục bộ** | Không S3/MinIO/cloud; backup đơn giản | Không scale ngang (không cần) |
| D4 | **RQ (Redis Queue)**, 2 hàng đợi riêng: `core` và `ai` | Job nặng không chặn job nhẹ; model cache tách biệt | Thêm 2 container worker |
| D5 | **Không Celery, không microservice** | Celery quá nặng; 6 container là đủ | — |
| D6 | **Session lưu DB** (không JWT stateless) | Thu hồi session ngay lập tức; đơn giản hơn refresh-token | 1 query/session (không đáng kể ở quy mô này) |
| D7 | **Không OAuth, không SMTP** | Không phụ thuộc bên thứ ba; invite copy link tay | Không có "quên mật khẩu" tự động → admin reset |
| D8 | **Pillow làm engine ảnh** | Hỗ trợ JPEG/PNG/WebP/AVIF/BMP/ICO/PDF/HEIC (qua plugin) trong một thư viện | Nén JPEG không tốt bằng mozjpeg (bù bằng tuỳ chọn `cjpeg`) |

---

## 2. Stack & phiên bản

| Lớp | Công nghệ | Phiên bản |
| --- | --- | --- |
| FE | Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui | 15.x / 5.x |
| FE data | SWR (polling job) | 2.x |
| BE | FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.0, Alembic | 0.115+ |
| DB | PostgreSQL | 16 |
| Queue | Redis + RQ | 7 / 1.16+ |
| Ảnh | Pillow, pillow-heif, pillow-avif-plugin | 11.x |
| AI | onnxruntime (CPU), rembg (MIT), transformers + torch (CPU) | mới nhất |
| OCR | Tesseract (`vie`, `eng`) via pytesseract | 5.x |
| Auth | argon2-cffi, session cookie | — |
| Proxy | Caddy 2 | 2.x |
| Runtime | Python 3.11 (**không** 3.13 — MediaPipe chưa hỗ trợ), Node 22 | — |

> **Ghim Python 3.11.** MediaPipe và một số wheel ONNX chưa có bản cho 3.13. Đây là lỗi rất hay gặp khi dựng image.

---

## 3. Cấu trúc repo

```
image-tools/
├─ docker-compose.yml
├─ docker-compose.gpu.yml          # tuỳ chọn, override cho máy có GPU
├─ Caddyfile
├─ Makefile
├─ .env.example
├─ PRD.md / PRD-v2.0.md / PRD-v2.1.md / TECHNICAL_SOLUTION.md
├─ docs/
│  ├─ DEPLOY.md
│  └─ RUNBOOK.md
├─ data/                            # volume, KHÔNG commit
│  ├─ uploads/<job_id>/input.<ext>
│  ├─ outputs/<job_id>/output.<ext>
│  ├─ models/                       # tải sẵn bởi `make models`
│  └─ backups/
├─ apps/
│  ├─ web/                          # Next.js
│  │  ├─ app/
│  │  │  ├─ (auth)/login/page.tsx
│  │  │  ├─ (auth)/invite/[token]/page.tsx
│  │  │  ├─ (app)/layout.tsx         # kiểm tra session
│  │  │  ├─ (app)/page.tsx           # trang chủ
│  │  │  ├─ (app)/compress-image/page.tsx
│  │  │  ├─ (app)/convert-image/page.tsx
│  │  │  ├─ (app)/resize-image/page.tsx
│  │  │  ├─ (app)/crop-image/page.tsx
│  │  │  ├─ (app)/remove-background/page.tsx
│  │  │  ├─ (app)/upscale/page.tsx
│  │  │  ├─ (app)/erase/page.tsx
│  │  │  ├─ (app)/blur/page.tsx
│  │  │  ├─ (app)/alt-text/page.tsx
│  │  │  ├─ (app)/id-photo/page.tsx
│  │  │  ├─ (app)/product-photo/page.tsx
│  │  │  ├─ (app)/image-to-pdf/page.tsx
│  │  │  ├─ (app)/history/page.tsx
│  │  │  └─ (app)/admin/page.tsx
│  │  ├─ components/upload-zone.tsx
│  │  ├─ components/before-after.tsx
│  │  ├─ components/job-progress.tsx
│  │  ├─ lib/api.ts                  # fetch wrapper
│  │  └─ next.config.ts              # rewrites /api → api:8000
│  └─ api/                           # FastAPI
│     ├─ app/
│     │  ├─ main.py
│     │  ├─ config.py                # pydantic-settings từ env
│     │  ├─ db.py                    # engine + session
│     │  ├─ models.py                # SQLAlchemy models
│     │  ├─ schemas.py               # Pydantic
│     │  ├─ security.py              # argon2, session, CSRF
│     │  ├─ deps.py                  # current_user, require_admin, quota
│     │  ├─ routers/
│     │  │  ├─ auth.py  invites.py  jobs.py  admin.py  health.py
│     │  ├─ tools/
│     │  │  ├─ registry.py           # ToolSpec cho mọi tool
│     │  │  ├─ imageio.py            # load/encode, EXIF, pixel guard
│     │  │  ├─ ops.py                # resize/crop/rotate/pad/watermark
│     │  │  └─ core_tools.py         # nén/convert/resize/crop/pdf
│     │  ├─ ai/
│     │  │  ├─ registry.py           # model registry + license metadata
│     │  │  ├─ session.py            # ONNX session cache
│     │  │  ├─ bg_remove.py  upscale.py  inpaint.py
│     │  │  ├─ face.py  ocr.py  caption.py  idphoto.py
│     │  ├─ worker.py                # RQ worker entry
│     │  └─ cleaner.py               # TTL cleanup + stuck-job reaper
│     ├─ migrations/                 # Alembic
│     ├─ tests/
│     ├─ models/registry.json
│     └─ requirements.txt
└─ scripts/
   ├─ download_models.py
   ├─ check_licenses.py
   ├─ seed_admin.py
   ├─ smoke_test.py
   └─ backup.sh / restore.sh
```

---

## 4. Mô hình dữ liệu

```sql
-- 001_init.sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  display_name  text NOT NULL DEFAULT '',
  role          text NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE sessions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,     -- sha256(cookie value)
  user_agent text,
  ip         inet,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx    ON sessions(user_id);
CREATE INDEX sessions_expires_idx ON sessions(expires_at);

CREATE TABLE invites (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  role       text NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
  created_by uuid NOT NULL REFERENCES users(id),
  expires_at timestamptz NOT NULL,
  used_by    uuid REFERENCES users(id),
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE jobs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  batch_id      uuid,
  tool          text NOT NULL,
  status        text NOT NULL DEFAULT 'queued'
                CHECK (status IN ('queued','running','done','failed','cancelled','expired')),
  params        jsonb NOT NULL DEFAULT '{}'::jsonb,
  input_path    text,
  input_bytes   bigint,
  input_mime    text,
  output_path   text,
  output_bytes  bigint,
  output_mime   text,
  out_width     int,
  out_height    int,
  progress      smallint NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  error_code    text,
  error_message text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  started_at    timestamptz,
  finished_at   timestamptz,
  heartbeat_at  timestamptz,
  expires_at    timestamptz
);
CREATE INDEX jobs_user_idx    ON jobs(user_id, created_at DESC);
CREATE INDEX jobs_reaper_idx  ON jobs(status, heartbeat_at);
CREATE INDEX jobs_batch_idx   ON jobs(batch_id);

CREATE TABLE usage_daily (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day         date NOT NULL,
  quota_group text NOT NULL CHECK (quota_group IN ('core','ai','upscale')),
  used        int NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day, quota_group)
);

CREATE TABLE settings (
  key   text PRIMARY KEY,
  value jsonb NOT NULL
);
```

**Ghi chú thiết kế:**
- `usage_daily` là bộ đếm quota. Trừ quota **trước** khi enqueue, hoàn lại nếu job `failed` do lỗi hệ thống.
- `heartbeat_at` là cơ chế phát hiện job treo (xem §6.3).
- Không có bảng lưu nội dung ảnh — chỉ đường dẫn tới file trên volume.
- `expires_at` dùng cho cleanup theo từng job (khác nhau giữa core 1h và AI 24h nếu muốn).

---

## 5. API

Tất cả dưới tiền tố `/api`. Cookie session `sid` (HttpOnly, SameSite=Lax, Secure nếu HTTPS).

| Method | Path | Auth | Mô tả |
| --- | --- | --- | --- |
| POST | `/api/auth/login` | — | `{email, password}` → set cookie |
| POST | `/api/auth/logout` | user | Xoá session |
| GET | `/api/auth/me` | user | Thông tin + quota còn lại |
| POST | `/api/auth/password` | user | Đổi mật khẩu (cần mật khẩu cũ) |
| POST | `/api/auth/accept-invite` | — | `{token, email, password, display_name}` |
| GET | `/api/tools` | user | Danh sách tool + param schema + quota group |
| POST | `/api/jobs` | user | multipart: `file`, `tool`, `params` (JSON string) |
| POST | `/api/jobs/batch` | user | multipart nhiều `files` + `tool` + `params` |
| GET | `/api/jobs` | user | Danh sách, phân trang cursor, lọc theo tool/status |
| GET | `/api/jobs/{id}` | owner/admin | Trạng thái + progress |
| GET | `/api/jobs/{id}/file` | owner/admin | Tải kết quả (`?inline=1` để preview) |
| GET | `/api/jobs/{id}/input` | owner/admin | Tải ảnh gốc (để before/after) |
| DELETE | `/api/jobs/{id}` | owner/admin | Xoá job + file |
| GET | `/api/batches/{id}/zip` | owner/admin | ZIP toàn bộ batch |
| GET | `/api/admin/users` | admin | Danh sách người dùng |
| POST | `/api/admin/users` | admin | Tạo trực tiếp (không qua invite) |
| PATCH | `/api/admin/users/{id}` | admin | Đổi vai trò / vô hiệu hoá / reset mật khẩu |
| POST | `/api/admin/invites` | admin | Tạo invite, trả link đầy đủ |
| GET | `/api/admin/invites` | admin | Danh sách invite |
| GET | `/api/admin/stats` | admin | Thống kê 7/30 ngày |
| GET | `/health` | — | `{db, redis, worker, models}` |

### 5.1. Ví dụ tạo job

```http
POST /api/jobs
Content-Type: multipart/form-data; boundary=...

file=<binary>
tool=compress
params={"preset":"balanced","target_kb":null,"format":"auto"}
```

```json
201 Created
{
  "id": "0b6f...",
  "status": "queued",
  "tool": "compress",
  "quota": { "group": "core", "used": 3, "limit": null }
}
```

### 5.2. Polling

FE poll `GET /api/jobs/{id}` mỗi 1s khi `status in (queued, running)`, dừng khi terminal. Với batch, poll `GET /api/jobs?batch_id=...`.

> Chọn polling thay vì SSE: ít code hơn, đủ nhanh cho 20 job/ngày/người, không cần xử lý reconnect. Nếu sau này cần, thêm `/api/jobs/{id}/events` (SSE) mà không đổi schema.

### 5.3. Mã lỗi

| `error_code` | Nghĩa | HTTP |
| --- | --- | --- |
| `UNSUPPORTED_FORMAT` | Không nhận dạng được magic bytes | 415 |
| `FILE_TOO_LARGE` | > `MAX_UPLOAD_MB` | 413 |
| `TOO_MANY_PIXELS` | > `MAX_PIXELS` (chống decompression bomb) | 422 |
| `INVALID_PARAMS` | Params sai schema | 400 |
| `QUOTA_EXCEEDED` | Hết lượt hôm nay | 429 |
| `MODEL_UNAVAILABLE` | Model chưa tải / lỗi | 503 |
| `TIMEOUT` | > 180s | 504 |
| `PROCESSING_FAILED` | Lỗi trong pipeline | 500 |

---

## 6. Luồng job

```
FE ──upload──▶ POST /api/jobs
                 │ 1. auth + CSRF
                 │ 2. quota check (atomic UPDATE ... RETURNING)
                 │ 3. magic bytes + size + pixel guard (chỉ đọc header)
                 │ 4. lưu data/uploads/<id>/input.ext
                 │ 5. INSERT jobs (status=queued)
                 │ 6. enqueue RQ  (queue = core | ai)
                 ▼
              Redis
                 │
        ┌────────┴─────────┐
        ▼                  ▼
   worker-core        worker-ai
   (concurrency 2)    (concurrency 1, model cache)
        │                  │
        └────────┬─────────┘
                 ▼
         pipeline(tool, params)
                 │ update progress 5→100
                 ▼
         data/outputs/<id>/output.ext
                 │ status=done, expires_at=now()+TTL
                 ▼
FE poll ──▶ hiện kết quả ──▶ GET /api/jobs/{id}/file
```

### 6.1. Bảo vệ trước khi tốn compute

Kiểm tra theo thứ tự, **dừng sớm**:

1. `Content-Length` ≤ `MAX_UPLOAD_MB` (mặc định 25MB).
2. Đọc 32 byte đầu → nhận dạng định dạng thật (không tin `Content-Type`/extension).
3. Đọc header ảnh (Pillow `Image.open` + `.size`, không decode) → kiểm `w*h ≤ MAX_PIXELS` (mặc định 40M).
4. Chỉ khi qua hết mới ghi file và enqueue.

### 6.2. Trừ quota (nguyên tử)

```sql
INSERT INTO usage_daily (user_id, day, quota_group, used)
VALUES (:uid, CURRENT_DATE, :grp, 1)
ON CONFLICT (user_id, day, quota_group)
DO UPDATE SET used = usage_daily.used + 1
WHERE usage_daily.used < :limit
RETURNING used;
```

Không có row trả về ⇒ hết quota ⇒ `429`. Không có race condition.

### 6.3. Job treo sau khi restart (DoD #7)

Worker cập nhật `heartbeat_at = now()` mỗi 10s. `cleaner.py` chạy mỗi 60s:

```python
stuck = db.execute("""
  UPDATE jobs SET status='queued', started_at=NULL, heartbeat_at=NULL
  WHERE status='running' AND heartbeat_at < now() - interval '5 minutes'
  RETURNING id, tool
""")
for job in stuck:
    queue_for(job.tool).enqueue(run_job, str(job.id), job_timeout=180)
```

Nhờ vậy dù worker bị `kill -9` hay container restart, job vẫn hoàn tất. Đây là điều RQ **không** làm sẵn — cần reaper tường minh.

---

## 7. Pipeline xử lý ảnh

### 7.1. Tool registry — một nguồn sự thật

```python
# app/tools/registry.py
@dataclass(frozen=True)
class ToolSpec:
    id: str
    group: Literal["core", "ai", "upscale"]
    handler: Callable
    params_model: type[BaseModel]
    timeout_s: int = 120
    input_formats: tuple[str, ...] = ("jpeg","png","webp","avif","bmp","heic")
    output_formats: tuple[str, ...] = ("jpeg","png","webp","avif")

TOOLS: dict[str, ToolSpec] = {
    "compress":      ToolSpec("compress",      "core",    compress,      CompressParams, 60),
    "convert":       ToolSpec("convert",       "core",    convert,       ConvertParams,  60),
    "resize":        ToolSpec("resize",        "core",    resize,        ResizeParams,   60),
    "crop":          ToolSpec("crop",          "core",    crop,          CropParams,     60),
    "image-to-pdf":  ToolSpec("image-to-pdf",  "core",    image_to_pdf,  PdfParams,      90),
    "remove-bg":     ToolSpec("remove-bg",     "ai",      remove_bg,     RemoveBgParams, 90),
    "upscale":       ToolSpec("upscale",       "upscale", upscale,       UpscaleParams, 180),
    "erase":         ToolSpec("erase",         "ai",      erase,         EraseParams,   120),
    "blur":          ToolSpec("blur",          "ai",      auto_blur,     BlurParams,    120),
    "alt-text":      ToolSpec("alt-text",      "ai",      alt_text,      AltTextParams, 120),
    "id-photo":      ToolSpec("id-photo",      "ai",      id_photo,      IdPhotoParams, 120),
    "product-photo": ToolSpec("product-photo", "ai",      product_photo, ProductParams, 120),
}
```

`GET /api/tools` sinh JSON từ registry ⇒ FE không hardcode danh sách tool hay param. Thêm tool mới = thêm 1 entry + 1 page.

### 7.2. Load ảnh an toàn

```python
# app/tools/imageio.py
from PIL import Image
import pillow_heif, pillow_avif_plugin  # noqa
pillow_heif.register_heif_opener()

Image.MAX_IMAGE_PIXELS = settings.max_pixels      # chống decompression bomb
MAGIC = {
    b"\xff\xd8\xff": "jpeg",
    b"\x89PNG\r\n\x1a\n": "png",
    b"RIFF": "webp",        # + check b"WEBP" ở offset 8
    b"\x00\x00\x00": "avif/heic",  # + check ftyp brand
    b"BM": "bmp",
    b"\x00\x00\x01\x00": "ico",
}

def detect_format(head: bytes) -> str | None: ...

def load_image(path: str) -> Image.Image:
    with Image.open(path) as im:
        w, h = im.size
        if w * h > settings.max_pixels:
            raise ToolError("TOO_MANY_PIXELS")
        im = ImageOps.exif_transpose(im)      # BẮT BUỘC: sửa xoay/lật
        return im.convert("RGBA" if im.mode in ("RGBA","LA","P") else "RGB")
```

> `ImageOps.exif_transpose` là dòng quan trọng nhất trong file này. Thiếu nó, mọi ảnh chụp điện thoại sẽ bị quay 90° sau khi encode lại. Đã có trong DoD #6.

### 7.3. Encode

```python
def encode(img: Image.Image, fmt: str, quality: int, lossless: bool = False) -> bytes:
    buf = io.BytesIO()
    if fmt == "jpeg":
        if img.mode == "RGBA":                      # flatten trắng, tránh nền đen
            bg = Image.new("RGB", img.size, (255,255,255))
            bg.paste(img, mask=img.split()[3]); img = bg
        img.save(buf, "JPEG", quality=quality, optimize=True, progressive=True,
                 subsampling=0 if quality >= 85 else 2)
    elif fmt == "png":
        img.save(buf, "PNG", optimize=True)
    elif fmt == "webp":
        img.save(buf, "WEBP", quality=quality, method=6)
    elif fmt == "avif":
        img.save(buf, "AVIF", quality=quality)
    elif fmt == "bmp":
        img.convert("RGB").save(buf, "BMP")
    elif fmt == "ico":
        img.save(buf, "ICO", sizes=[(16,16),(32,32),(48,48),(256,256)])
    return buf.getvalue()
```

Tuỳ chọn tăng chất lượng nén JPEG: nếu `cjpeg` (mozjpeg) có trong image, dùng nó thay `img.save` — cho file nhỏ hơn 10–25%. Cấu hình `USE_MOZJPEG=1`.

### 7.4. Nén theo mục tiêu dung lượng (F1)

```python
def compress_to_target(img, target_bytes, fmt="jpeg"):
    lo, hi, best = 30, 95, None
    for _ in range(7):                     # binary search, dừng sớm
        q = (lo + hi) // 2
        data = encode(img, fmt, q)
        if len(data) <= target_bytes:
            best, lo = (data, q), q + 1
        else:
            hi = q - 1
    if best is None:
        return {"ok": False, "reason": "TARGET_UNREACHABLE", "min_bytes": len(data)}
    return {"ok": True, "data": best[0], "quality_used": best[1]}
```

---

## 8. AI

### 8.1. Model registry

`apps/api/models/registry.json`:

```json
{
  "bg-remove-default": {
    "file": "isnet-general-use.onnx",
    "license": "Apache-2.0",
    "osi_approved": true,
    "source": "https://github.com/danielgatis/rembg",
    "sha256": "...",
    "size_mb": 176,
    "runtime": "onnx"
  },
  "bg-remove-hq": {
    "file": "birefnet-general.onnx",
    "license": "MIT",
    "osi_approved": true,
    "source": "https://github.com/ZhengPeng7/BiRefNet",
    "sha256": "...",
    "size_mb": 950,
    "runtime": "onnx"
  },
  "upscale-x2": { "file": "RealESRGAN_x2plus.onnx", "license": "BSD-3-Clause", "osi_approved": true, "size_mb": 64, "runtime": "onnx" },
  "upscale-x4": { "file": "RealESRGAN_x4plus.onnx", "license": "BSD-3-Clause", "osi_approved": true, "size_mb": 64, "runtime": "onnx" },
  "inpaint":    { "file": "migan.onnx",             "license": "MIT",          "osi_approved": true, "size_mb": 35, "runtime": "onnx" },
  "caption":    { "file": "florence-2-base",        "license": "MIT",          "osi_approved": true, "size_mb": 460, "runtime": "transformers" }
}
```

`scripts/check_licenses.py` chạy trong `make check` và CI: fail nếu bất kỳ model production nào có `osi_approved != true` hoặc thiếu `license`/`sha256`.

`scripts/download_models.py` tải theo registry, verify sha256, lưu `data/models/`. Chạy một lần khi deploy: `make models`.

### 8.2. Cache session ONNX

```python
# app/ai/session.py
class OnnxPool:
    def __init__(self):
        self._s: dict[str, ort.InferenceSession] = {}
        self._lock = threading.Lock()

    def get(self, key: str) -> ort.InferenceSession:
        with self._lock:
            if key not in self._s:
                so = ort.SessionOptions()
                so.intra_op_num_threads = settings.ort_threads   # ~= vCPU/2
                so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
                self._s[key] = ort.InferenceSession(
                    str(MODELS_DIR / REGISTRY[key]["file"]), so,
                    providers=["CPUExecutionProvider"])
            return self._s[key]
```

Worker `ai` chạy **concurrency = 1** để tránh 2 model nạp cùng lúc làm tràn RAM. Model nạp lười (lần dùng đầu) và nằm lại trong tiến trình.

### 8.3. Chiến lược bộ nhớ

| Model | RAM khi load (ước tính) |
| --- | --- |
| isnet-general-use (mặc định xoá nền) | ~400–600MB |
| BiRefNet-general (chất lượng cao, tuỳ chọn) | ~1.5–2GB |
| Real-ESRGAN x4 | ~600MB–1GB (tuỳ tile) |
| MI-GAN | ~300MB |
| Florence-2-base (torch CPU) | ~1.2–1.8GB |

⇒ Trên máy 8GB: **không bật** BiRefNet-HQ + Florence-2 cùng lúc. `MODEL_TIER=low|standard` trong env chọn bộ model phù hợp:
- `low` (8GB): isnet + MI-GAN + Florence-2, upscale tile 128px
- `standard` (16GB): thêm BiRefNet-HQ, tile 256px

Có endpoint admin `POST /api/admin/models/{key}/evict` để giải phóng RAM khi cần.

### 8.4. Upscale theo tile

Real-ESRGAN x4 trên ảnh 4MP cần rất nhiều RAM nếu chạy một lần. Chia tile có overlap rồi ghép:

```python
def upscale_tiled(img, sess, scale=4, tile=256, overlap=16):
    out = Image.new("RGB", (img.width*scale, img.height*scale))
    for box in tiles(img.size, tile, overlap):
        patch = img.crop(box)
        up = run_rrdb(sess, np.asarray(patch))       # (h*4, w*4, 3)
        paste_trimmed(out, up, box, scale, overlap)
    return out
```

Giới hạn cứng: output ≤ 8192px mỗi chiều (vượt → từ chối sớm, `TOO_MANY_PIXELS`).

### 8.5. Alt-text (Florence-2)

```python
pipe = pipeline("image-text-to-text", model="microsoft/Florence-2-base",
                torch_dtype=torch.float32, device="cpu")
out = pipe(image, text="<MORE_DETAILED_CAPTION>")
```

- Prompt system ép: chỉ mô tả điều thấy được, không suy đoán tuổi/nghề/sức khoẻ/tôn giáo.
- Hậu kiểm: cắt `alt` ≤ 125 ký tự; nếu cắt quá tay → sinh lại câu ngắn hơn.
- Đa ngôn ngữ: Florence-2 yếu tiếng Việt. Thực tế nên **sinh tiếng Anh rồi dịch** bằng một model nhỏ, hoặc chấp nhận alt tiếng Anh + bản dịch tay. Ghi rõ trong UI. (Đây là điểm cần thử nghiệm thực tế trước khi hứa hẹn — xem §17 R4.)

---

## 9. Frontend

### 9.1. Định tuyến

```
/login                     → form đăng nhập
/invite/[token]            → đặt mật khẩu lần đầu
/                          → dashboard: grid các tool + 5 job gần nhất
/compress-image            → tool
/...
/history                   → lịch sử 24h
/admin                     → quản trị (chỉ admin)
```

### 9.2. Cùng origin, không CORS

```ts
// next.config.ts
const nextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${process.env.API_URL}/:path*` }];
  },
};
```

Browser gọi `/api/...` → Next proxy sang `api:8000`. Cookie `sid` nằm trên cùng origin ⇒ không cần cấu hình CORS, không cần `SameSite=None`, không lộ token ra JS.

### 9.3. Bảo vệ route

`app/(app)/layout.tsx` là Server Component: gọi `GET /api/auth/me` với cookie hiện tại. Không có session → `redirect("/login")`. Không dựa vào middleware-only vì middleware không xác thực được token.

### 9.4. Component upload

```tsx
// components/upload-zone.tsx — hỗ trợ drop, chọn file, paste
function UploadZone({ tool, accept, multiple }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  async function send(files: File[]) {
    const fd = new FormData();
    files.forEach(f => fd.append(multiple ? "files" : "file", f));
    fd.append("tool", tool); fd.append("params", JSON.stringify(params));
    const res = await fetch(multiple ? "/api/jobs/batch" : "/api/jobs",
                            { method: "POST", body: fd, credentials: "include" });
    // xử lý 413/415/429 với thông báo cụ thể
  }
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) send(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);
}
```

- Validation phía FE chỉ để báo sớm (kích thước/định dạng) — **BE mới là nơi quyết định**, FE không được giả định đã an toàn.
- Preview before/after: hai `<img>` + `clip-path` CSS, không canvas.
- Progress: `JobProgress` poll 1s/lần, dừng khi terminal.

### 9.5. Trạng thái & lỗi

- Không dùng state library nặng. `SWR` + local state là đủ.
- Mọi lỗi API map sang câu tiếng Việt cụ thể, không hiện mã lỗi thô cho người dùng cuối.
- Mất mạng giữa chừng: banner "Mất kết nối — đang thử lại", tự retry với backoff.

---

## 10. Auth & bảo mật

### 10.1. Session

```
cookie sid = base64url(32 random bytes)      # HttpOnly, SameSite=Lax, Secure(nếu HTTPS), Path=/
DB: sessions.token_hash = sha256(sid)
expires_at = now() + 30 ngày (ghi nhớ) | 12 giờ (không ghi nhớ)
```

- Rotate session id khi đăng nhập và khi đổi mật khẩu.
- Logout = DELETE row.
- Vô hiệu hoá user = DELETE toàn bộ session của user.
- So sánh hash bằng `secrets.compare_digest`.

### 10.2. Mật khẩu

- `argon2-cffi`, `argon2id`, tham số mặc định của thư viện.
- Tối thiểu 8 ký tự; không chặn ký tự đặc biệt; không câu hỏi bí mật.
- Rate limit đăng nhập: 5 lần/phút/IP, 20 lần/giờ/email. Luỹ tiến khi fail liên tiếp.

### 10.3. CSRF

Double-submit: cookie `csrf` (không HttpOnly) + header `X-CSRF-Token` cho mọi `POST/PATCH/DELETE`. So sánh ở BE. Vì đã SameSite=Lax, đây là lớp bổ sung.

### 10.4. Upload an toàn

- Giới hạn dung lượng ở **Caddy** (chặn trước khi vào Python) và ở FastAPI.
- Không dùng tên file người dùng để đặt đường dẫn: lưu theo `job_id` + extension suy ra từ magic bytes.
- Không bao giờ render ảnh upload bằng `<img src>` trỏ trực tiếp vào `/data`.
- Header tải file: `Content-Disposition: attachment` (trừ `?inline=1`), `X-Content-Type-Options: nosniff`.

### 10.5. Header bảo mật (Caddy)

```
Content-Security-Policy: default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'
X-Frame-Options: DENY
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

---

## 11. Lưu trữ & dọn dẹp

```
data/
├─ uploads/<job_id>/input.<ext>     # xoá ngay khi job xong (hoặc sau 1h nếu fail)
├─ outputs/<job_id>/output.<ext>    # giữ TTL (mặc định 24h)
├─ models/                          # vĩnh viễn
└─ backups/                         # 7 bản gần nhất
```

`cleaner.py` chạy mỗi 15 phút trong worker:

1. `SELECT id FROM jobs WHERE expires_at < now() AND status IN ('done','failed','cancelled')` → xoá file, set `status='expired'`, null các `*_path`.
2. Xoá thư mục `uploads/` của job đã terminal > 1 giờ.
3. Xoá session hết hạn.
4. Xoá invite hết hạn.
5. Cảnh báo khi `du /data` > 80% (log + biến `disk_alert` trong `/health`).

**Không xoá job row** ngay — giữ metadata để thống kê. Chỉ xoá file.

---

## 12. Docker & triển khai

### 12.1. `docker-compose.yml`

```yaml
name: image-tools

x-api-env: &api-env
  DATABASE_URL: postgresql+psycopg://app:${POSTGRES_PASSWORD}@postgres:5432/app
  REDIS_URL: redis://redis:6379/0
  DATA_DIR: /data
  MODELS_DIR: /data/models
  SECRET_KEY: ${SECRET_KEY}
  ADMIN_EMAIL: ${ADMIN_EMAIL}
  ADMIN_PASSWORD: ${ADMIN_PASSWORD}
  MAX_UPLOAD_MB: ${MAX_UPLOAD_MB:-25}
  MAX_PIXELS: ${MAX_PIXELS:-40000000}
  AI_ENABLED: ${AI_ENABLED:-true}
  MODEL_TIER: ${MODEL_TIER:-standard}
  QUOTA_AI_PER_DAY: ${QUOTA_AI_PER_DAY:-100}
  QUOTA_UPSCALE_PER_DAY: ${QUOTA_UPSCALE_PER_DAY:-10}
  FILE_TTL_HOURS: ${FILE_TTL_HOURS:-24}
  SECURE_COOKIES: ${SECURE_COOKIES:-false}

services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: app
    volumes: [pgdata:/var/lib/postgresql/data]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U app"]
      interval: 5s
      retries: 10

  redis:
    image: redis:7-alpine
    command: redis-server --save "" --appendonly no
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s

  api:
    build: { context: ./apps/api }
    environment: *api-env
    volumes: ["./data:/data"]
    depends_on:
      postgres: { condition: service_healthy }
      redis:    { condition: service_healthy }
    command: >
      sh -c "alembic upgrade head &&
             python -m app.seed &&
             uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2"
    healthcheck:
      test: ["CMD", "python", "-c", "import urllib.request;urllib.request.urlopen('http://localhost:8000/health')"]
      interval: 10s
      retries: 10

  worker-core:
    build: { context: ./apps/api }
    environment: *api-env
    volumes: ["./data:/data"]
    depends_on: { api: { condition: service_started } }
    command: rq worker core --url $REDIS_URL
    mem_limit: 1g

  worker-ai:
    build: { context: ./apps/api }
    environment: *api-env
    volumes: ["./data:/data"]
    depends_on: { api: { condition: service_started } }
    command: rq worker ai upscale --url $REDIS_URL
    mem_limit: ${AI_WORKER_MEM:-6g}
    shm_size: 512m

  web:
    build: { context: ./apps/web }
    environment:
      API_URL: http://api:8000
      NODE_ENV: production
    depends_on: { api: { condition: service_started } }

  caddy:
    image: caddy:2-alpine
    ports: ["${HTTP_PORT:-3000}:3000", "443:443"]
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
    depends_on: [web, api]

volumes:
  pgdata:
  caddy_data:
```

`Caddyfile`:

```caddy
:3000 {
  encode zstd gzip
  request_body {
    max_size 30MB
  }
  handle /api/* {
    reverse_proxy api:8000
  }
  handle {
    reverse_proxy web:3000
  }
}
```

### 12.2. `Dockerfile` cho API/worker

```dockerfile
FROM python:3.11-slim-bookworm

ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1

# Codec + OCR + OpenCV deps. Dùng Debian slim, KHÔNG dùng Alpine:
# Alpine thiếu libheif/libavif/libgl và musl gây lỗi wheel.
RUN apt-get update && apt-get install -y --no-install-recommends \
      libheif1 libde265-0 libaom3 libavif16 libwebp7 libjpeg62-turbo \
      libgl1 libglib2.0-0 \
      tesseract-ocr tesseract-ocr-vie tesseract-ocr-eng \
      curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

### 12.3. `.env.example`

```dotenv
# --- bắt buộc ---
POSTGRES_PASSWORD=change-me-strong-password
SECRET_KEY=change-me-64-hex-chars
ADMIN_EMAIL=admin@local
ADMIN_PASSWORD=change-me-now

# --- tuỳ chọn ---
HTTP_PORT=3000
MAX_UPLOAD_MB=25
MAX_PIXELS=40000000
AI_ENABLED=true
MODEL_TIER=standard            # low | standard
AI_WORKER_MEM=6g
QUOTA_AI_PER_DAY=100
QUOTA_UPSCALE_PER_DAY=10
FILE_TTL_HOURS=24
SECURE_COOKIES=false           # true nếu chạy sau HTTPS
```

### 12.4. Cài đặt

```bash
git clone <repo> && cd image-tools
cp .env.example .env && nano .env        # đổi 4 giá trị bắt buộc
make models                              # tải + verify model (~1.5GB)
make up                                  # docker compose up -d
open http://localhost:3000               # đăng nhập bằng ADMIN_EMAIL/PASSWORD
```

Mục tiêu: **< 15 phút** từ clone đến dùng được, kể cả thời gian tải model.

---

## 13. Kiểm thử

| Loại | Công cụ | Phạm vi |
| --- | --- | --- |
| Unit | pytest | `imageio` (magic bytes, pixel guard), `ops` (toạ độ crop), quota SQL, encode |
| Integration | pytest + testcontainers (hoặc service Postgres/Redis trong compose test) | job từ POST → worker → file kết quả |
| Golden image | pytest + `pixelmatch` | decode→op→encode với fixture cố định; ngưỡng SSIM |
| E2E | Playwright | login → upload → chỉnh → tải; invite; admin |
| Smoke | `scripts/smoke_test.py` | chạy trong CI và sau deploy |

**Fixture bắt buộc:**
- JPEG/PNG/WebP/AVIF/HEIC thật (HEIC lấy từ iPhone).
- 7 ảnh EXIF orientation 1–8.
- PNG có alpha (kiểm flatten nền trắng khi ra JPEG).
- Ảnh 1×1, ảnh 12000×12000 (phải bị chặn), file 0 byte.
- File giả mạo: `.jpg` nhưng là PDF; `.png` nhưng là zip.
- **Decompression bomb**: PNG 5000×5000 toàn một màu, nén còn ~10KB.

**`make smoke` phải cover:**
```
login(admin) → create invite → accept invite (user2)
→ compress 1 ảnh → poll tới done → tải về → so sánh < input
→ remove-bg 1 ảnh → có alpha
→ batch 3 ảnh → zip có 3 entry
→ vượt quota → 429
→ worker restart giữa job → job vẫn done
→ file hết TTL → 404 và file không còn trên đĩa
```

---

## 14. Runbook (tóm tắt — chi tiết trong `docs/RUNBOOK.md`)

| Triệu chứng | Nguyên nhân thường gặp | Xử lý |
| --- | --- | --- |
| `502` từ Caddy | api chưa lên / crash | `docker compose logs api`; thường là migration lỗi |
| Đăng nhập xong bị đá ra | `SECURE_COOKIES=true` nhưng chạy HTTP | đặt `false` |
| Upload 413 | vượt `MAX_UPLOAD_MB` hoặc Caddy `max_size` | tăng cả hai |
| Job kẹt `queued` mãi | worker chết / sai `REDIS_URL` | `docker compose ps`; `logs worker-ai` |
| Job kẹt `running` | worker bị kill | reaper sẽ requeue sau 5 phút; nếu không, restart worker |
| OOM kill worker | model tier quá cao với RAM | `MODEL_TIER=low`, hoặc `AI_WORKER_MEM` thấp hơn |
| Ảnh ra bị quay | thiếu `exif_transpose` | kiểm tra `load_image`; đây là bug, không phải cấu hình |
| HEIC lỗi | thiếu `libheif1`/`pillow-heif` | kiểm tra `python -c "import pillow_heif"` trong container |
| Đĩa đầy | TTL không chạy | `logs worker-core | grep cleaner`; chạy `make clean` thủ công |
| Mất toàn bộ dữ liệu | không backup | `make restore FILE=...`; xem `docs/RUNBOOK.md` |

---

## 15. Thứ tự xây dựng

| Mốc | Việc cụ thể | Deliverable |
| --- | --- | --- |
| **M1** | compose + Dockerfiles + migrations + auth + seed admin + invite + `/health` + layout FE | Đăng nhập được, invite được, health xanh |
| **M2** | `imageio` + `ops` + compress/convert/resize/crop + upload/preview/download + EXIF | 4 tool core đúng, DoD #4 & #6 |
| **M3** | batch + ZIP + history + quota + cleaner + reaper | DoD #7, #8 |
| **M4** | remove-bg, upscale (tiled), erase, blur, alt-text, id-photo, product-photo + model registry + check_licenses | 7 tool AI, DoD #5 |
| **M5** | admin dashboard + backup/restore + smoke + docs + hardening | Đủ 12 mục DoD |

**Đường găng:** M4 (AI) chiếm nhiều thời gian nhất vì phải tinh chỉnh tiền/hậu xử lý từng model. Nên làm `remove-bg` trước (giá trị cao nhất), `upscale` sau (nặng nhất).

---

## 16. Rủi ro kỹ thuật

| # | Rủi ro | Giảm thiểu |
| --- | --- | --- |
| T1 | OOM khi load nhiều model | `MODEL_TIER`, worker AI concurrency=1, `mem_limit`, lazy load, `evict` endpoint |
| T2 | Decompression bomb | `MAX_IMAGE_PIXELS` + kiểm tra `.size` trước decode + giới hạn byte |
| T3 | Ảnh bị quay 90° | `ImageOps.exif_transpose` + fixture orientation 1–8 trong CI |
| T4 | PNG alpha ra JPEG bị nền đen | flatten lên trắng tường minh trong `encode` + test |
| T5 | Alpine thiếu codec | dùng `python:3.11-slim-bookworm`; test HEIC/AVIF trong CI |
| T6 | Job treo khi worker restart | heartbeat + reaper (RQ không tự làm) |
| T7 | Model license drift | `registry.json` + `sha256` + `check_licenses.py` trong CI |
| T8 | Upload path traversal | tên file do server sinh (`job_id`), không dùng tên người dùng |
| T9 | Cookie không hoạt động sau proxy | same-origin rewrite + tài liệu `SECURE_COOKIES` |
| T10 | Florence-2 yếu tiếng Việt | test thực tế trước khi hứa; fallback alt tiếng Anh + dịch tay |

---

## 17. Câu hỏi kỹ thuật cần chốt

1. **Máy chủ**: Linux x86_64 hay Windows + Docker Desktop? Ảnh hưởng test và hướng dẫn.
2. **RAM thực tế**: 8GB hay 16GB? → quyết định `MODEL_TIER` mặc định và có bật BiRefNet-HQ không.
3. **GPU**: có không? Nếu có, thêm `docker-compose.gpu.yml` (onnxruntime-gpu) — upscale nhanh 10–30×.
4. **HTTPS**: có domain chưa? Nếu có, bật Caddy tự động TLS và `SECURE_COOKIES=true`.
5. **TTL**: 24h cho kết quả có phù hợp? Ảnh hưởng dung lượng đĩa (`users × jobs/ngày × 3MB`).
6. **Alt-text tiếng Việt**: chấp nhận chất lượng hiện tại của Florence-2, hay cần thêm bước dịch (tăng dependency)?

---

*Hết tài liệu. Bước tiếp theo: scaffold repo theo cấu trúc §3, bắt đầu từ M1.*
