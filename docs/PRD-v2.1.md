# Tài liệu Yêu cầu Sản phẩm (PRD) — Phiên bản 2.1
## Quick Image Tools: Instance riêng cho cá nhân & nhóm nhỏ

**Phiên bản:** 2.1
**Trạng thái:** Draft — chờ review
**Thay thế:** `PRD-v2.0.md` (bản public/free)
**Tài liệu liên quan:** `TECHNICAL_SOLUTION.md`

---

## 0. Thay đổi so với v2.0

| Hạng mục | v2.0 | v2.1 |
| --- | --- | --- |
| Đối tượng | Public, ai cũng dùng | **Người được mời**: cá nhân + nhóm ≤ 50 người |
| Triển khai | Hosted + self-host | **Một instance riêng**, self-host, 1 máy chủ |
| Kiến trúc | Client-side AI first | **FE + BE đầy đủ**, xử lý phía server |
| Đăng nhập | Không bắt buộc | **Bắt buộc**, tài khoản do admin tạo/invite |
| Tài khoản | GitHub OAuth (bên thứ ba) | **Email + mật khẩu**, không phụ thuộc dịch vụ ngoài |
| API công khai | Có (F18) | **Bỏ** — chưa cần tích hợp |
| Webhook, payment, email SaaS | Có/Không | **Bỏ tất cả** |
| Quy mô | Nghìn người dùng | **≤ 50 người, ~20 job đồng thời** |
| Mục tiêu | Tăng trưởng, adoption | **Chạy được ngay, ổn định, dễ bảo trì** |

> **Định vị mới:** một công cụ nội bộ tốt, không phải một sản phẩm đại chúng. Ưu tiên **đơn giản, đúng, ít lỗi** hơn tối ưu chi phí hay mở rộng.

---

## 1. Phạm vi & nguyên tắc

### 1.1. Bối cảnh sử dụng

- Triển khai trên **một máy chủ** (VPS, máy văn phòng, NAS) bằng `docker compose up`.
- Người dùng: **1 nhóm nhỏ** (gia đình, team 5–50 người, lớp học, cửa hàng). Không có đăng ký công khai.
- Admin tạo tài khoản hoặc gửi link mời. Người dùng đăng nhập bằng email + mật khẩu.
- Không cần scale ngang, không cần CDN, không cần multi-region.

### 1.2. Nguyên tắc

| # | Nguyên tắc | Hệ quả |
| --- | --- | --- |
| P1 | **Chạy được ngay** | `git clone` → `docker compose up` → dùng được. Không bước cấu hình thủ công nào bắt buộc |
| P2 | **Một đường xử lý duy nhất** | FE không tự xử lý ảnh; mọi thứ qua BE. Tránh hai implementation lệch nhau |
| P3 | **Không phụ thuộc dịch vụ ngoài** | Không OAuth, không payment, không analytics SaaS, không object storage đám mây. Chỉ Postgres + Redis + đĩa cục bộ |
| P4 | **Dữ liệu ngắn hạn** | Ảnh tải lên xoá ngay sau xử lý; kết quả giữ 24h (cấu hình được) |
| P5 | **Không có gì chạy ngầm ngoài phạm vi** | Không telemetry, không phone-home, không cron gọi ra ngoài |
| P6 | **Bảo trì bởi 1 người** | Ít service, ít bảng, ít abstraction. Log rõ, lỗi rõ |

### 1.3. Nguyên tắc đã đánh đổi có ý thức

> **Bỏ "xử lý 100% trên trình duyệt" của v1.0.**
>
> Lý do: yêu cầu hiện tại là *có FE + BE sẵn sàng dùng*, phục vụ nhóm người quen trên instance riêng. Khi đó, xử lý phía server **đơn giản hơn nhiều**: một pipeline Python duy nhất, chạy được trên mọi thiết bị (kể cả máy yếu/điện thoại cũ), không cần WebGPU, không cần tải model 60MB về máy, không lo OOM tab.
>
> Đánh đổi: ảnh rời khỏi thiết bị. **Chấp nhận được** vì (a) instance riêng, người dùng được mời; (b) ảnh xoá ngay sau xử lý; (c) không ai ngoài admin truy cập được.
>
> Nếu sau này cần mở public, có thể bật lại chế độ client-side như một fast-path bổ sung — kiến trúc pipeline đã tách rời nên không phải viết lại.

### 1.4. KPI

| Chỉ số | Mục tiêu |
| --- | --- |
| **Thời gian từ `git clone` đến dùng được** | **< 15 phút** (máy sạch, có Docker) |
| Task Completion Rate | > 95% (nhóm nhỏ, người dùng quen) |
| Thời gian xử lý p95 (ảnh ≤ 12MP) | Nén/convert/resize < 1.5s; AI < 10s; upscale < 30s |
| Tỷ lệ job lỗi | < 1% |
| Uptime (giờ hành chính) | > 99% |
| Số bước cấu hình thủ công sau khi deploy | **0** (trừ mật khẩu admin) |
| Dung lượng đĩa tiêu thụ | < 20GB ở tải bình thường |

---

## 2. Người dùng & phân quyền

### 2.1. Vai trò

| Vai trò | Quyền |
| --- | --- |
| **Admin** | Toàn bộ + quản lý người dùng, invite, quota, xem thống kê, xoá dữ liệu, xem cấu hình |
| **Member** | Dùng mọi công cụ, xem lịch sử của chính mình, đổi mật khẩu |

Không có vai trò thứ ba. Không có "viewer" — nhóm nhỏ không cần.

### 2.2. Mô hình tổ chức

**Single-tenant.** Một instance = một nhóm. Không có khái niệm workspace/tổ chức lồng nhau.

- Tất cả thành viên dùng chung một không gian, nhưng **lịch sử tách riêng theo người dùng** (member chỉ thấy job của mình; admin thấy tất cả).
- Chia sẻ kết quả: admin có thể tạo link tải tạm (tuỳ chọn, Phase sau).

> Nếu sau này cần nhiều nhóm độc lập → đó là instance thứ hai, không phải tính năng mới. Giữ đơn giản.

### 2.3. Persona

| Persona | Nhu cầu |
| --- | --- |
| **Admin / người dựng hệ thống** | Deploy một lần, ít phải sửa. Cần: log rõ, backup, thêm người dễ |
| **Thành viên nhóm (seller, marketer, sinh viên)** | Mở là dùng, không cần hiểu kỹ thuật. Cần: kéo thả, kết quả nhanh, không phải đăng ký |
| **Người dùng nặng (photographer, seller)** | Batch, upscale, xử lý ảnh lớn. Cần: hàng đợi, tải ZIP, lịch sử 24h |

---

## 3. Tính năng

### 3.1. Nhóm Core (chạy server, trả kết quả nhanh)

| ID | Tính năng | Ghi chú |
| --- | --- | --- |
| F1 | **Nén ảnh** | 3 preset + slider; chế độ mục tiêu dung lượng; before/after |
| F2 | **Đổi định dạng** | JPG/PNG/WebP/AVIF/BMP/ICO; HEIC → JPG/PNG |
| F3 | **Resize & Crop** | px/%, lock ratio, preset kích thước, xoay/lật |
| F4 | **Upload đa năng** | Kéo-thả, chọn file, dán clipboard |
| F5 | **Batch + ZIP** | Tối đa 50 ảnh/lần (cấu hình), tải lẻ hoặc ZIP |
| F6 | **Ảnh → PDF** | Ghép nhiều ảnh thành PDF, chọn thứ tự, khổ giấy |

Yêu cầu chung cho nhóm Core:
- Xử lý xong < 2s với ảnh ≤ 12MP (p95).
- Trả về before/after + dung lượng tiết kiệm.
- Nếu kết quả lớn hơn file gốc → cảnh báo, cho giữ bản gốc.
- Giữ đúng EXIF orientation (ảnh điện thoại không bị quay).

### 3.2. Nhóm AI (chạy server, CPU)

| ID | Tính năng | Model | Thời gian mục tiêu |
| --- | --- | --- | --- |
| F7 | **Xoá nền** | BiRefNet-lite (MIT) + MODNet (Apache-2.0) cho ảnh chân dung | < 6s |
| F8 | **Upscale 2x/4x** | Real-ESRGAN (BSD-3-Clause) | < 30s (ảnh ≤ 4MP) |
| F9 | **Xoá vật thể** (brush + inpainting) | MI-GAN (MIT) | < 10s |
| F10 | **Làm mờ tự động** (mặt/biển số/chữ) | MediaPipe (Apache-2.0) + Tesseract (Apache-2.0) | < 8s |
| F11 | **Alt-text & SEO metadata** | Florence-2-base (MIT) | < 8s |
| F12 | **Ảnh thẻ tự động** | BiRefNet/MODNet + MediaPipe FaceMesh | < 8s |
| F13 | **Chuẩn hoá ảnh sản phẩm** | BiRefNet + xử lý ảnh | < 8s |

Quy tắc chung:
- Mọi job AI có **progress** (5 → 100%) và **huỷ được** (hủy = xoá job khỏi queue nếu chưa chạy).
- Job > 10s tự chuyển sang chế độ nền, FE hiện tiến trình và cho phép đóng tab.
- Không bao giờ trả ảnh rỗng/lỗi mà không có thông báo rõ.

### 3.3. Nhóm nền tảng

| ID | Tính năng | Chi tiết |
| --- | --- | --- |
| F14 | **Đăng nhập** | Email + mật khẩu. Session HttpOnly cookie. Không có đăng ký công khai |
| F15 | **Mời thành viên** | Admin tạo link invite (hết hạn 7 ngày, dùng 1 lần). Không cần SMTP — admin copy link gửi tay |
| F16 | **Quản lý người dùng** | Admin: thêm/xoá/đổi vai trò/reset mật khẩu. Member: đổi mật khẩu của mình |
| F17 | **Hạn mức ngày** | Theo người dùng, theo nhóm tính năng (core / AI / upscale). Mặc định: core không giới hạn, AI 100/ngày, upscale 10/ngày |
| F18 | **Lịch sử job** | 24h. Xem, tải lại, xoá. Admin thấy tất cả. Tự xoá sau TTL |
| F19 | **Admin dashboard** | Số job/ngày, theo tool, thời gian xử lý, dung lượng đĩa, top người dùng |
| F20 | **Health & trạng thái** | `/health` cho từng service; banner trong UI nếu worker chết |

### 3.4. Loại khỏi phạm vi (chốt)

| Tính năng | Lý do |
| --- | --- |
| Đăng ký công khai | Không cần; tăng rủi ro abuse |
| OAuth (Google/GitHub) | Phụ thuộc bên thứ ba |
| Thanh toán, credit, gói | Không có doanh thu |
| Public API, API key, webhook | Chưa cần tích hợp |
| Multi-tenant / workspace lồng nhau | Nhóm nhỏ, một instance |
| Đồng bộ đám mây, Google Drive | Phụ thuộc bên thứ ba |
| App mobile native | Web responsive đủ |
| CDN, load balancer, scale ngang | Một máy |
| Analytics SaaS / telemetry | Không phone-home |
| Email transactional (SMTP) | Invite qua link copy tay |

---

## 4. Luồng người dùng

### 4.1. Lần đầu (Admin)

1. `docker compose up -d`.
2. Mở `http://<ip>:3000` → trang đăng nhập.
3. Đăng nhập bằng `ADMIN_EMAIL` / `ADMIN_PASSWORD` trong `.env` (seed tự động lần đầu).
4. Vào **Quản lý người dùng** → tạo invite → copy link gửi cho thành viên.

### 4.2. Thành viên tham gia

1. Mở link invite → đặt mật khẩu → vào thẳng trang chủ.
2. Không cần xác thực email, không cần chờ duyệt.

### 4.3. Dùng công cụ

1. Vào `/compress-image` (hoặc tool khác).
2. Kéo ảnh → kiểm tra hợp lệ (định dạng, dung lượng, số pixel).
3. Server xử lý với thông số mặc định tốt nhất → hiện kết quả + before/after.
4. Tinh chỉnh thông số nếu cần → tự xử lý lại (debounce 400ms).
5. Tải về hoặc "Tải tất cả (.zip)" nếu batch.
6. Lịch sử 24h cho phép tải lại.

### 4.4. Luồng job dài (upscale, batch lớn)

1. Bấm chạy → job vào queue → FE hiện tiến trình.
2. Nếu > 10s: hiện "Đang xử lý — bạn có thể đóng tab, quay lại trong 24h".
3. Xong → kết quả xuất hiện trong Lịch sử + thông báo trong app (không email).

---

## 5. Kiến trúc tổng thể

```
         ┌──────────────────────────────────────────────┐
         │  Caddy (reverse proxy, TLS tuỳ chọn)         │
         │   /        → web:3000                        │
         │   /api/*   → api:8000                        │
         └───────┬──────────────────────┬───────────────┘
                 │                      │
        ┌────────▼────────┐    ┌────────▼─────────┐
        │  web  (Next.js)  │    │  api  (FastAPI)  │
        │  FE, SSR, UI     │    │  auth, job CRUD  │
        └──────────────────┘    └────┬──────┬──────┘
                                     │      │
                          ┌──────────▼──┐ ┌─▼──────────────┐
                          │  Postgres   │ │  Redis (queue) │
                          │ users/jobs  │ └─┬──────────────┘
                          └─────────────┘   │
                                  ┌─────────▼──────────┐
                                  │  worker (Python)   │
                                  │  Pillow + ONNX     │
                                  │  BiRefNet/ESRGAN/  │
                                  │  MI-GAN/Florence-2 │
                                  └─────────┬──────────┘
                                            │
                                  ┌─────────▼──────────┐
                                  │  ./data (volume)   │
                                  │  uploads/ outputs/ │
                                  │  TTL cleanup       │
                                  └────────────────────┘
```

**Quyết định:**
- **Không S3/MinIO.** Đĩa cục bộ + volume. Ít thành phần, ít lỗi.
- **Không Celery.** RQ hoặc worker tuần tự — đủ cho 50 người.
- **Không microservice.** 3 container app (web, api, worker) + 2 hạ tầng (postgres, redis).
- **Không cache CDN.** Next.js tự phục vụ asset tĩnh.

---

## 6. Yêu cầu phi chức năng

| Hạng mục | Yêu cầu |
| --- | --- |
| **Máy chủ tối thiểu** | 4 vCPU, 8GB RAM, 40GB SSD, Linux x86_64 |
| **Máy chủ khuyến nghị** | 8 vCPU, 16GB RAM, 100GB SSD (nếu dùng upscale nhiều) |
| **Người dùng đồng thời** | 10–20 |
| **Job đồng thời** | 2 (worker concurrency), queue chịu được 200 job |
| **Dung lượng ảnh tối đa** | 25MB/ảnh, 50 ảnh/lần, cạnh dài ≤ 8192px, ≤ 40MP |
| **Lưu trữ** | Ảnh gốc xoá ngay sau xử lý; kết quả 24h; DB giữ 7 ngày |
| **Backup** | `pg_dump` hằng ngày, giữ 7 bản, script có sẵn |
| **Bảo mật** | HTTPS (tuỳ chọn nhưng khuyến nghị), mật khẩu hash argon2, session HttpOnly, CSRF token, rate-limit đăng nhập |
| **Ngôn ngữ UI** | Tiếng Việt (có thể thêm EN sau) |
| **Trình duyệt** | Chrome/Edge/Safari/Firefox bản mới; không cần WebGPU |
| **Offline nội bộ** | Chạy được trong LAN không có internet (sau khi đã pull image/model) |

---

## 7. "Sẵn sàng sử dụng" — Definition of Done

Đây là tiêu chí nghiệm thu của toàn dự án. **Không đạt đủ 12 mục = chưa xong.**

1. [ ] `git clone` → `cp .env.example .env` → `docker compose up -d` chạy trên Ubuntu 22.04 sạch, không lỗi.
2. [ ] Lần đầu khởi động tự tạo admin từ `ADMIN_EMAIL`/`ADMIN_PASSWORD`; đăng nhập được.
3. [ ] Admin tạo invite → người thứ hai đặt mật khẩu → đăng nhập được.
4. [ ] 6 tool Core hoạt động đúng: nén, convert, resize, crop, batch+ZIP, ảnh→PDF.
5. [ ] 7 tool AI hoạt động: xoá nền, upscale, eraser, blur, alt-text, ảnh thẻ, product enhancer.
6. [ ] Ảnh có EXIF orientation 1–8 không bị quay/lật sau xử lý.
7. [ ] Restart container giữa lúc chạy → job không mất, hoàn tất sau khi worker lên lại.
8. [ ] File hết TTL bị xoá thật (kiểm tra bằng script, không chỉ đọc code).
9. [ ] Backup + restore DB đã được chạy thử và khôi phục thành công.
10. [ ] `make smoke` chạy qua toàn bộ luồng chính, exit code 0.
11. [ ] Log không chứa nội dung ảnh, không chứa mật khẩu, không chứa path đầy đủ của ảnh người dùng.
12. [ ] Tài liệu: `README.md`, `DEPLOY.md`, `RUNBOOK.md` (xử lý sự cố thường gặp) đầy đủ.

---

## 8. Model & license

Tất cả model phải **OSI-approved**, tự host, chạy CPU được.

| Tác vụ | Model | License | Ghi chú |
| --- | --- | --- | --- |
| Xoá nền | **BiRefNet-lite** | MIT | Chất lượng tốt nhất trong nhóm permissive |
| Xoá nền (chân dung, nhẹ) | **MODNet** | Apache-2.0 | Nhanh, ít RAM |
| Upscale | **Real-ESRGAN** x2/x4 | BSD-3-Clause | Chuẩn de-facto |
| Inpainting | **MI-GAN** | MIT | Nhẹ, thiết kế on-device |
| Face / landmark | **MediaPipe** | Apache-2.0 | Ổn định, nhẹ |
| OCR | **Tesseract** (`vie` + `eng`) | Apache-2.0 | Đơn giản hơn PaddleOCR |
| Alt-text | **Florence-2-base** (0.23B) | MIT | Chạy CPU được, ~3–8s/ảnh |
| Codec | Pillow + libjpeg-turbo, libwebp, libavif, libheif | BSD/Apache | Có thể thêm mozjpeg binary để nén tốt hơn |

**Bị loại:** `@imgly/background-removal` (AGPL), RMBG-1.4/2.0/3.0 (CC BY-NC), LaMa weights (CC BY-NC-SA), CodeFormer (S-Lab NC), GFPGAN (nhúng StyleGAN2 NC), Ultralytics YOLO (AGPL).

**Cơ chế:** `models/registry.json` + script `check_licenses.py` chạy trong CI/Makefile, fail nếu có model không OSI-approved.

---

## 9. Vận hành

| Việc | Cách làm |
| --- | --- |
| Cập nhật phiên bản | `docker compose pull && docker compose up -d`; migration tự chạy |
| Backup | `make backup` → `data/backups/db-YYYYMMDD.sql.gz`, giữ 7 bản |
| Restore | `make restore FILE=...` |
| Xem log | `docker compose logs -f api worker` |
| Dọn đĩa | Cron trong worker, chạy mỗi 15 phút |
| Thêm người | Admin UI → invite |
| Xoá người | Admin UI → vô hiệu hoá (giữ job lịch sử) hoặc xoá hẳn |
| Đổi quota | `.env` → restart api (hoặc trong Admin UI nếu có) |
| Tắt toàn bộ AI | `AI_ENABLED=false` → restart |
| Kiểm tra sức khoẻ | `GET /health` trả trạng thái db/redis/worker/model |

---

## 10. Lộ trình xây dựng

| Mốc | Nội dung | Thời lượng | Điều kiện xong |
| --- | --- | --- | --- |
| **M1 — Khung chạy được** | Docker compose, Postgres, Redis, FastAPI skeleton, Next.js skeleton, auth, seed admin, migration | 1 tuần | Đăng nhập được, health xanh |
| **M2 — Core engine** | Pipeline nén/convert/resize/crop, upload, preview, download, EXIF orientation | 1 tuần | 4 tool core đúng |
| **M3 — Batch & lịch sử** | Batch 50, ZIP streaming, job list, TTL cleanup, quota | 1 tuần | DoD #4, #7, #8 |
| **M4 — AI** | BiRefNet, Real-ESRGAN, MI-GAN, MediaPipe blur, Florence-2 alt-text, ảnh thẻ | 1.5 tuần | 7 tool AI đúng |
| **M5 — Hoàn thiện** | Admin dashboard, backup/restore, smoke test, tài liệu, hardening | 0.5 tuần | Đủ 12 mục DoD |

**Tổng: ~5 tuần cho 1 dev full-stack.** Có thể song song hoá nếu có 2 người.

---

## 11. Rủi ro

| # | Rủi ro | Mức | Giảm thiểu |
| --- | --- | --- | --- |
| R1 | **Hết RAM** khi load nhiều model (BiRefNet + ESRGAN + Florence-2 ≈ 700MB–1.2GB) | Cao | Worker concurrency = 1; lazy-load model; giới hạn ảnh ≤ 40MP; swap 2GB |
| R2 | **Decompression bomb** (ảnh nhỏ nhưng giải nén ra gigapixel) | Cao | `Image.MAX_IMAGE_PIXELS`, kiểm tra header trước khi decode, giới hạn pixel tuyệt đối |
| R3 | Job dài chiếm worker, người khác phải chờ | TB | Queue + progress + timeout cứng (180s) + huỷ được |
| R4 | **Đĩa đầy** do TTL lỗi | TB | Cleanup cron + cảnh báo khi > 80% + giới hạn upload/người/ngày |
| R5 | Codec lạ (HEIC/AVIF) lỗi trên server | TB | Dùng base image Debian slim (không Alpine) với libheif/libavif đầy đủ; test fixture thật |
| R6 | Người dùng quên mật khẩu, không có email reset | TB | Admin reset mật khẩu trực tiếp trong UI |
| R7 | Mất DB (không backup) | Cao | Backup script + nhắc trong README + test restore trong DoD |
| R8 | Model license bị thay đổi ở bản mới | TB | Pin version + `registry.json` + CI check |
| R9 | Chạy sau reverse proxy sai → cookie/HTTPS lỗi | TB | Cấu hình `TRUSTED_ORIGIN`, `SECURE_COOKIES` qua env, tài liệu rõ |
| R10 | Một dev nghỉ → không ai bảo trì | TB | Tài liệu RUNBOOK, tránh abstraction lạ, ít dependency |

---

## 12. Câu hỏi cần chốt

1. **Xác nhận bỏ xử lý client-side** (ảnh sẽ upload lên server) — đúng ý bạn chứ? Nếu cần giữ "ảnh không rời máy" thì phạm vi và thời gian tăng đáng kể.
2. **Máy chủ dự kiến** là gì? (VPS Linux, máy Windows có Docker Desktop, NAS Synology?) → ảnh hưởng cách đóng gói và hướng dẫn.
3. **Có GPU không?** Nếu có, upscale nhanh hơn nhiều; nếu không, giới hạn upscale 10/ngày/người.
4. **Số người thực tế** dự kiến (5? 20? 50?) → chốt sizing và quota.
5. **Có cần HTTPS** ngay không, hay chạy LAN HTTP trước? (Caddy tự động Let's Encrypt nếu có domain.)
6. **Ngôn ngữ UI**: chỉ tiếng Việt, hay cần tiếng Anh?
7. **Thời gian lưu kết quả**: 24h đủ chưa? (Ảnh hưởng dung lượng đĩa.)

---

## 13. Phụ lục — Ma trận tính năng

| ID | Tính năng | Vai trò | Phase | Chạy ở |
| --- | --- | --- | --- | --- |
| F1 | Nén ảnh | Member | M2 | Server |
| F2 | Đổi định dạng | Member | M2 | Server |
| F3 | Resize & Crop | Member | M2 | Server |
| F4 | Upload đa năng | Member | M2 | FE |
| F5 | Batch + ZIP | Member | M3 | Server |
| F6 | Ảnh → PDF | Member | M3 | Server |
| F7 | Xoá nền | Member | M4 | Server |
| F8 | Upscale | Member | M4 | Server |
| F9 | Xoá vật thể | Member | M4 | Server |
| F10 | Làm mờ tự động | Member | M4 | Server |
| F11 | Alt-text | Member | M4 | Server |
| F12 | Ảnh thẻ | Member | M4 | Server |
| F13 | Product enhancer | Member | M4 | Server |
| F14 | Đăng nhập | All | M1 | API |
| F15 | Mời thành viên | Admin | M1 | API |
| F16 | Quản lý người dùng | Admin | M1 | API |
| F17 | Hạn mức ngày | All | M3 | API |
| F18 | Lịch sử job | All | M3 | API |
| F19 | Admin dashboard | Admin | M5 | API + FE |
| F20 | Health | Admin | M1 | API |

---

*Hết tài liệu. Thiết kế kỹ thuật chi tiết (schema, API, pipeline, Docker): `TECHNICAL_SOLUTION.md`.*
