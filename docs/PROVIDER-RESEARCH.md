# Nghiên cứu provider & model ảnh cho AI agent

**Ngày:** 2026-12-11  
**Mục đích:** chọn provider/model cho tính năng "Chỉnh sửa bằng AI agent" trong
[`AGENT-BYOK.md`](AGENT-BYOK.md) — chạy hoàn toàn ở trình duyệt, BYOK, không có
backend trung gian.  
**Phương pháp:** đọc tài liệu chính thức + kiểm tra CORS thật bằng `OPTIONS`
preflight từ origin `https://image-tools.sonpt.dev` (ngày 2026-12-11).

> **Chốt cuối 2026-12-11:** P0 dùng **Gemini trực tiếp** (planner
> `gemini-3.5-flash-lite`, ảnh `gemini-2.5-flash-image`/`gemini-3.1-flash-image`).
> Không dùng 9Router/OpenRouter/OpenAI. Quyết định + API contract:
> [`GEMINI-DIRECT.md`](GEMINI-DIRECT.md). Tài liệu này giữ lại để tham khảo.

---

## 1. Kết luận nhanh

| Câu hỏi | Kết luận |
| --- | --- |
| Provider chính nên chọn | **Gemini trực tiếp** (đã chốt 2026-12-11): planner 3.5 Flash Lite + ảnh 2.5/3.1 |
| Sửa ảnh chất lượng cao | **Gemini 3.1 Flash Image** (NB2) direct; OpenAI direct nếu cần chữ/chi tiết tối đa |
| Sửa ảnh chính xác chữ/chi tiết | **GPT Image 2.5/2.6** — chỉ khi gọi OpenAI direct `/images/edits`; **không** qua 9Router |
| Sửa ảnh rẻ, nhanh | **Gemini 2.5 Flash Image** direct ($0.039/1K) |
| Custom provider / 9Router | **Hoãn** — 9Router có CORS preflight lỗi và OpenAI adapter không edit; xem §3.6 |
| OpenCode (Console/Zen) làm provider | **Không dùng trực tiếp từ browser** — POST không có CORS; muốn dùng phải có proxy |
| OpenCode làm agent runtime | **Không phù hợp** với SPA tĩnh; chỉ khả thi nếu thêm backend/DO |
| OpenCode để phát triển tính năng | **Có** — dùng như dev agent, không phụ thuộc runtime |

Điểm quan trọng: **"OpenAI-compatible" chỉ đủ cho planner**. Đường sửa ảnh
không có chuẩn chung, nên phải có adapter riêng cho từng nhóm. **P0 chỉ dùng
Gemini direct**; các adapter dưới đây giữ để tham khảo:

- `gemini` → `POST /v1beta/models/{model}:generateContent` (P0)
- `openrouter-images` → `POST https://openrouter.ai/api/v1/images`
- `openai-images` → `POST https://api.openai.com/v1/images/edits`
- `gemini-interactions` → `POST https://generativelanguage.googleapis.com/v1beta/interactions`
- `fal-run` → `POST https://fal.run/<model>` (tuỳ chọn)

Đề xuất bỏ nhánh `chat/completions + modalities` đã ghi trong bản thảo trước:
OpenRouter hiện có Image API riêng, còn Gemini có Interactions API; dùng đúng
API sẽ ổn định hơn.

---

## 2. Ma trận CORS (kiểm tra thực tế)

Gửi `OPTIONS` với `Origin: https://image-tools.sonpt.dev`,
`Access-Control-Request-Method: POST`,
`Access-Control-Request-Headers: authorization,content-type`:

| Host | Preflight | `Access-Control-Allow-Origin` | Dùng được từ browser? |
| --- | --- | --- | --- |
| `openrouter.ai` | 204 | `*` | **Có** (chat + `/api/v1/images`) |
| `api.openai.com` | 200 | `*` (chat echo origin) | **Có** (chat + `/images/edits`) |
| `generativelanguage.googleapis.com` | 200 | echo origin | **Có** (Interactions + generateContent) |
| `api.x.ai` | 200 | `*` | **Có** (chat + `/images/edits`) |
| `fal.run` | 200 | echo origin | **Có** (sync endpoint) |
| `api.together.xyz` | 200 | `*` | **Có** (images) |
| 9Router (tự host) | route `ACAO: *`; guard chặn OPTIONS | `*` | **Có điều kiện** — phải fix OPTIONS/auth (§3.6) |
| `opencode.ai/inference/...` | `GET` 200 `*`; `POST` 401 **không** ACAO; `OPTIONS` 404 | — | **Không** (POST bị chặn) |
| `api.replicate.com` | 200 nhưng **không** ACAO | — | **Không** |
| `router.huggingface.co` | 200 | `*` | Có (text; ảnh không phải chuẩn) |

> CORS có thể thay đổi. Trong app nên có nút **Kiểm tra kết nối** gọi thử một
> request nhỏ và báo lỗi CORS rõ ràng.

---

## 3. So sánh provider

| Provider | Chat vision + tools | Sửa ảnh | CORS | Giá tham khảo | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| **OpenRouter** | Có | `/api/v1/images` + `input_references` | ✅ | $0.02–0.13/ảnh | **Đề xuất làm chính**; một key, nhiều model, có `provider.zdr`/`data_collection` |
| **Google Gemini** | Có (Gemini 3.x) | Interactions API (Nano Banana) | ✅ | $0.0336/1K → $0.34/8K | Alpha, tách layer, segmentation, mask cứng, upscale; **không có function calling trên model ảnh** |
| **OpenAI** | Có | `/v1/images/edits` (multipart, mask, markup) | ✅ | ~$0.006 low → $0.053 high (1024²) | Chữ/chi tiết tốt nhất; cần **Organization Verification**; giữ request 30 ngày |
| **fal.ai** | Không cần | `fal.run` sync (FLUX, Qwen, NB…) | ✅ | FLUX 3 $0.048/1K; Klein $0.009 | Rẻ, nhanh; API riêng, không OpenAI-compatible |
| **xAI** | Có (Grok 4.x) | `POST /v1/images/edits` | ✅ | Grok Imagine $0.04–0.08 | Tối đa 5 ảnh tham chiếu; ít model hơn |
| **Together AI** | Có | `/v1/images/generations` | ✅ | tuỳ model | Có thể dùng dự phòng |
| **OpenCode Console** | Có (OpenAI-compatible) | `/images/edits`, `/images/generations` | ❌ POST | GPT Image $1.00/ảnh; NB2.1 ~$0.034; Grok $0.04 | **Không gọi trực tiếp từ browser**; free model chỉ dùng trong OpenCode |
| **Replicate** | Không | Có | ❌ | tuỳ model | Loại vì CORS |

### 3.1. OpenRouter

- Base: `https://openrouter.ai/api/v1`
- Chat: `/chat/completions` — vision + function calling, CORS `*`.
- Ảnh: `POST /api/v1/images`
  - `model`, `prompt`, `input_references[]` (URL HTTPS hoặc `data:image/...;base64,...`),
    `resolution`/`aspect_ratio`/`size`, `quality`, `output_format`, `n`.
  - Trả `data[0].b64_json` hoặc `url` (hết hạn sau 24h), kèm `usage.cost`.
  - `provider: { zdr: true, data_collection: "deny", sort: "price" }` để siết riêng tư/giá.
- Model ảnh tiêu biểu (giá lấy từ endpoints API ngày 11/12/2026):

| Model | Refs | Giá | Ghi chú |
| --- | --- | --- | --- |
| `google/gemini-nano-banana-3` | 14 | ~$0.0336/1K (token) | Chất lượng biên tập cao, alpha/layer/segmentation |
| `google/gemini-nano-banana-2.1` | 14 | ~$0.0336/1K | Nhanh/rẻ hơn, vẫn tốt |
| `openai/gpt-image-2.6-sunburst` | 16 | ~$0.053 high (1024²) | Chữ/chi tiết, markup; chậm |
| `black-forest-labs/flux-3-image` | 10 | $0.048/1K, $0.10/2K | Bám prompt tốt |
| `black-forest-labs/flux-3-image-klein` | 10 | $0.009/1K | Rẻ nhất trong nhóm tốt |
| `qwen/qwen-image-3` | 3 | $0.03/ảnh 1K/2K | Rẻ, chữ tốt |
| `bytedance-seed/seedream-5-5` | 10 | $0.02/ảnh ($0.035 high-res) | Rẻ, thẩm mỹ tốt |
| `x-ai/grok-imagine-image-2.0` | 5 | $0.04–0.08 | Nhanh |

### 3.2. Google Gemini direct

- Endpoint mới: `POST https://generativelanguage.googleapis.com/v1beta/interactions`
  - Header: `x-goog-api-key`, `Content-Type`, `Api-Revision: 2026-05-20`.
  - Input: `[{type:"text"},{type:"image", mime_type, data}]`.
  - Output: `steps[].content[].data` (base64).
- Model: `gemini-nano-banana-3`, `gemini-nano-banana-2.1`,
  `gemini-3.1-flash-lite-image`, `gemini-3.1-flash-image`,
  `gemini-3-pro-image`, `gemini-2.5-flash-image`.
- Giá NB3 (official): input $1.50/M; output ảnh $30/M →
  1K $0.0336, 2K $0.0504, 4K $0.113, 8K $0.3402. **Không có free tier.**
- Tính năng đáng giá cho editor:
  - Alpha transparency (RGBA) — giữ nền trong suốt.
  - Tách 3–6 layer full-canvas từ một ảnh.
  - Segmentation object → PNG trong suốt.
  - Hard mask editing (giữ nguyên pixel ngoài mask).
  - Upscale 2K/4K/8K.
- Hạn chế: model ảnh **không hỗ trợ function calling / structured outputs** →
  phải dùng model text khác làm planner. Ảnh ra có **SynthID** (watermark vô hình)
  → phải ghi trong consent/privacy.
- Dữ liệu: bản trả phí không dùng để huấn luyện; Google giữ request tới 55 ngày
  cho chống lạm dụng.

### 3.3. OpenAI direct

- Chat: `POST /v1/chat/completions` (vision + tools), CORS echo origin.
- Ảnh: `POST /v1/images/edits` (multipart: `image`, `mask?`, `prompt`, `model`,
  `size`, `quality`, `response_format`) và `/v1/images/generations`.
- Model hiện tại: `gpt-image-2.5-sunburst`, `gpt-image-2.5-flare`,
  `gpt-image-2.6-sunburst`, `gpt-image-2.6-flare`.
- Giá: image input $8/M token, image output $30/M, text input $5/M.
  Ước tính 1024×1024: ~$0.006 (low), $0.013 (medium), $0.053 (high).
- Cần **API Organization Verification** cho GPT Image → rào cản với người dùng BYOK.
- Giữ request 30 ngày.

### 3.4. fal.ai

- `POST https://fal.run/<model>` chạy đồng bộ, CORS echo origin; có SDK browser.
- Model: FLUX 3 / FLUX 3.1 / FLUX 3 Klein, Qwen Image Edit, Nano Banana, Seedream.
- Giá: FLUX 3 edit $0.048/1K; FLUX 3 Klein $0.009/1K; FLUX 3.1 edit ~$0.03.
- Không phải OpenAI-compatible; cần adapter riêng.

### 3.5. xAI

- `POST https://api.x.ai/v1/images/edits` (và `/generations`), CORS `*`.
- Model `grok-imagine-image-2.0`; sửa tới 5 ảnh tham chiếu; 1K/2K.
- Giá $0.04 (low 1K) → $0.08 (medium 2K); input $0.01/ảnh.

### 3.6. 9Router (custom provider, tự host)

- Repo: [github.com/decolua/9router](https://github.com/decolua/9router), MIT, Node 20+.
- Chạy: `npm install -g 9router && 9router` hoặc Docker/VPS/Cloudflare Workers;
  dashboard `http://localhost:20128`, API `http://localhost:20128/v1`.
  Deploy trên VPS/Workers có HTTPS sẽ tránh được giới hạn mixed content.
- Là gateway OpenAI-compatible: chat, models, images, TTS, STT, embeddings,
  web search.
- Auth: `Authorization: Bearer <9router key>` (Dashboard → Keys); có thể tắt
  auth và bỏ header.
- **CORS (quan trọng):** route handlers trả `ACAO: *`, nhưng
  `src/dashboardGuard.js` chặn mọi `/v1/*` — kể cả `OPTIONS` — nếu không có API
  key. Preflight của browser **không gửi Authorization** → 401, không ACAO,
  browser chặn request.
  - Issue: <https://github.com/decolua/9router/issues/1381> (open).
  - Fix: cho `OPTIONS` đi qua guard trước khi check auth:
    ```js
    if (isPublicLlmApi(pathname) && request.method === "OPTIONS") {
      return NextResponse.next();
    }
    ```
    hoặc reverse proxy trả OPTIONS + CORS. POST thật vẫn cần key.
  - Đã test instance 0.5.112: `OPTIONS` → 401; `OPTIONS + Authorization` → 200;
    `POST + Authorization` → 200 + `ACAO: *`.
- Endpoints hữu ích:
  - `GET /v1/models` — chat/LLM
  - `GET /v1/models/image` — model ảnh
  - `GET /v1/models/image-to-text` — model vision
  - `GET /v1/models/info?id=<alias/model>` — params/capabilities (size, quality, edit…)
  - `POST /v1/chat/completions` — chat/vision/tools
  - `POST /v1/images/generations?response_format=binary` — ảnh, trả raw bytes
- **Sửa ảnh:** không có `/images/edits`; gửi `image` (data URL hoặc URL) hoặc
  `images[]` trong body của `/images/generations`.
  - Adapter có đọc `image`/`images[]`: `gemini`, `nanobanana`, `fal-ai`,
    `black-forest-labs`, `runwayml`, `codex`.
  - `openai`, `minimax`, `openrouter`, `recraft`, `xai` dùng adapter OpenAI
    **không đọc `image`** → không edit được qua đường này.
  - `gemini` adapter nhận `data:image/...;base64,...` và chuyển thành
    `inlineData` → **an toàn nhất cho ảnh từ canvas**.
  - `nanobanana` nhận `image`/`images[]` (imageUrls), `fal-ai` nhận `image_url`,
    BFL nhận `image_prompt`, runway nhận `image` — cần test data URL/URL.
- Response: JSON `data[0].b64_json` hoặc `url`; `?response_format=binary` trả
  raw bytes (`image/png|jpeg`).
- Model ID: `alias/model`, ví dụ `gemini/gemini-3-pro-image-preview`,
  `openai/dall-e-3`, `black-forest-labs/...`, `fal-ai/...`; combo có
  `owned_by: "combo"`.
- Chi phí: 9Router MIT, miễn phí; người dùng trả upstream. Có thể route qua
  subscription/free tier → **người dùng tự chịu trách nhiệm điều khoản provider**.
- Riêng tư: chạy trên máy/VPS người dùng; request logs nếu bật
  `ENABLE_REQUEST_LOGS`; upstream retention tuỳ provider.
- Hạn chế:
  - Phải tự chạy 9Router (npm/Docker/VPS).
  - App HTTPS gọi `http://localhost:20128`: Chrome/Edge/Firefox thường cho phép;
    Safari có thể chặn mixed content → dùng HTTPS tunnel/reverse proxy.
  - Ảnh async (nanobanana/fal/BFL/runway) có thể 30–120s → timeout 180s.
  - Không phải mọi model ảnh đều edit được. `/v1/models/info` có thể trả
    `params: []` (ví dụ `gemini/gemini-3-pro-image-preview`), nên **dò edit theo
    provider prefix** (`gemini`, `nanobanana`, `fal-ai`, `black-forest-labs`,
    `runwayml`, `codex`) hoặc probe một ảnh nhỏ.

Ví dụ edit:

```jsonc
POST http://localhost:20128/v1/images/generations?response_format=binary
Authorization: Bearer sk-...
{
  "model": "gemini/gemini-3-pro-image-preview",
  "prompt": "đổi áo thành màu đỏ, giữ nguyên khuôn mặt",
  "image": "data:image/png;base64,...",
  "size": "1024x1024",
  "n": 1
}
```

Khám phá model:

```bash
curl http://localhost:20128/v1/models/image
curl "http://localhost:20128/v1/models/info?id=gemini/gemini-3-pro-image-preview"
```

#### Kết quả probe instance (2026-12-11)

Chạy `node scripts/probe-9router.mjs --chat` trên một VPS của người dùng:

| Hạng mục | Kết quả |
| --- | --- |
| Version | `0.5.112` (mới nhất `0.6.1`, có update) |
| Health | `{"ok":true}` |
| Chat models | 58 |
| Planner vision + tools | 41 (gồm `en-speed`, `en-balanced`, `ds/deepseek-v4.1-flash`, `ocg/gpt-6-luna`…) |
| Chat test | `en-speed` → `pong`, `cost: 0` |
| Tool calling | `ds/deepseek-v4.1-flash` trả `tool_calls` đúng |
| Vision | `ocg/gpt-6-luna` mô tả đúng ảnh 64×64 (24 prompt tokens) |
| Image models | **0** — chưa nối provider ảnh (Gemini/OpenAI/fal/BFL) |
| CORS preflight | **401, không ACAO** — browser bị chặn |

Kết luận: planner và tool calling đã chạy; cần **(1)** fix CORS OPTIONS và
**(2)** nối một provider ảnh trước khi test `generate_edit`.

### 3.7. So sánh model ảnh trên 9Router (Gemini vs OpenAI)

Ba model người dùng đang cân nhắc:

| Tiêu chí | `gemini/gemini-2.5-flash-image` | `gemini/gemini-3.1-flash-image-preview` | `openai/gpt-image-2.5` |
| --- | --- | --- | --- |
| Tên | Nano Banana (legacy) | Nano Banana 2 | GPT Image 2.5 |
| **Edit qua 9Router** | ✅ (`image` → `inlineData`) | ✅ (`image` → `inlineData`) | ❌ adapter OpenAI bỏ qua `image` |
| Giá 1K | **$0.039/ảnh** | $0.067/ảnh | ~$0.006 low / $0.013 medium / $0.053 high |
| Giá 2K / 4K | không hỗ trợ | $0.101 / $0.151 | theo `size`/`quality` |
| Input | $0.30/M | $0.50/M | $8/M image, $5/M text |
| Tốc độ | **nhanh nhất** | nhanh | chậm hơn (Sunburst), Flare nhanh hơn |
| Chất lượng edit | tốt, đơn giản | **tốt hơn**, chi tiết hơn | tốt nhất về chữ/chi tiết (nếu gọi trực tiếp) |
| Chữ tiếng Việt | trung bình | **tốt hơn** (improved i18n) | tốt nhất |
| Ảnh tham chiếu | 1 | 1 qua 9Router | 1 (nếu edit trực tiếp) |
| Kiểm soát size | ❌ 9Router bỏ qua `size` | ❌ 9Router bỏ qua `size` | ✅ `size`, `quality` |
| 2K/4K qua 9Router | ❌ | ❌ (adapter không truyền `imageConfig`) | ✅ nếu model hỗ trợ |
| Watermark | SynthID | SynthID | C2PA/metadata (tuỳ) |
| Lưu dữ liệu | Google ~55 ngày | Google ~55 ngày | OpenAI 30 ngày |
| Phù hợp với agent | **mặc định, rẻ + nhanh** | **khi cần chữ/chi tiết** | chỉ generation qua 9Router; muốn edit phải gọi OpenAI direct |

**Chi phí 100 lần edit/tháng** (chưa tính planner, thường < $0.10):

| Model | 100 ảnh 1K |
| --- | --- |
| Gemini 2.5 Flash Image | **~$3.90** |
| Gemini 3.1 Flash Image | ~$6.70 |
| OpenAI GPT Image 2.5 medium | ~$1.32 (nhưng không edit qua 9Router) |
| OpenAI GPT Image 2.5 high | ~$5.27 (không edit qua 9Router) |

**Kết luận cho tính năng "sửa ảnh đang mở":**

1. **Mặc định: Gemini 2.5 Flash Image** — rẻ nhất, nhanh nhất, edit chạy qua
   9Router. Phù hợp đổi màu, xoá vật thể, đổi nền, chỉnh nhẹ.
2. **Nâng cấp: Gemini 3.1 Flash Image** — chữ tiếng Việt và chi tiết tốt hơn,
   nhưng đắt ~1.7×. Nên dùng khi prompt có chữ/typography hoặc cần độ chính xác
   cao.
3. **OpenAI gpt-image-2.5 không dùng để edit qua 9Router** — adapter OpenAI của
   9Router chỉ gửi `model/prompt/n/size/quality/response_format`, bỏ qua
   `image`. Nếu cần OpenAI để edit, phải:
   - gọi trực tiếp `POST https://api.openai.com/v1/images/edits`, hoặc
   - dùng `cx/gpt-image-2.5` (Codex) nếu có ChatGPT Plus/Pro — nhưng là
     subscription + SSE, rủi ro điều khoản, không khuyến nghị cho tool public.
4. **Chiến lược hybrid:** Gemini 2.5 cho đa số lệnh; tự chuyển Gemini 3.1 khi
   prompt chứa "chữ/logo/tiêu đề/typography" hoặc người dùng chọn "Chất lượng
   cao". OpenAI direct chỉ thêm sau nếu thật sự cần chữ/độ chính xác tối đa.

**Hạn chế của Gemini qua 9Router:**

- Adapter Gemini của 9Router (`open-sse/handlers/imageProviders/gemini.js`)
  chỉ gửi `contents` + `responseModalities`, **không gửi `size`, `quality`,
  `aspect_ratio`, `imageConfig`**. Vì vậy output mặc định 1K; muốn 2K/4K phải
  patch 9Router hoặc gọi Gemini direct.
- Không có `background: transparent` qua adapter này. Nếu cần nền trong suốt,
  dùng mask/segment hiện có của app hoặc Gemini direct (NB3).
- Chỉ nhận 1 ảnh tham chiếu (`body.image || body.images[0]`).

**Việc cần test sau khi nối Gemini vào 9Router:**

Chạy cùng 5 prompt với cả 2.5 và 3.1, đo thời gian + chi phí + chất lượng:

1. "Đổi áo thành màu đỏ, giữ nguyên mặt."
2. "Xoá vật thể ở góc dưới phải."
3. "Thêm chữ 'KHUYẾN MÃI 50%' màu vàng, viền đen."
4. "Đổi nền thành studio trắng."
5. "Giữ nguyên bố cục, làm sáng ảnh."

Lệnh probe:

```bash
node scripts/probe-9router.mjs --edit gemini/gemini-2.5-flash-image
node scripts/probe-9router.mjs --edit gemini/gemini-3.1-flash-image-preview
```


Lưu ý: 9Router có auto-fallback (Subscription → Cheap → Free). Cùng một
`model` có thể được phục vụ bởi account/provider khác nhau; app không cần biết.

---

## 4. Model planner (vision + tools)

Lọc từ OpenRouter, có image input + tools, giá ngày 11/12/2026:

| Model | Input $/M | Output $/M | Context | Ghi chú |
| --- | --- | --- | --- | --- |
| `qwen/qwen3.7-flash` | 0.03 | 0.13 | 1M | Rẻ nhất; cần test tool calling tiếng Việt |
| `deepseek/deepseek-v4.1-flash` | 0.04 | 0.25 | 1M | Tiếng Việt tốt (cần test) |
| `openai/gpt-5-nano` | 0.05 | 0.40 | 400K | **Cân bằng tốt, đề xuất mặc định** |
| `openai/gpt-6-luna` | 0.10 | 0.50 | 1M | Mạnh hơn, giá vừa |
| `z-ai/glm-5.3-flash` | 0.10 | 0.34 | 1M | Rẻ, cần test vision |
| `google/gemini-3.5-flash-lite` | 0.30 | 2.50 | 1M | Hiểu ảnh tốt, tiếng Việt tốt |
| `google/gemini-3.8-flash` | 0.82 | 4.12 | 1M | Mạnh nhất, đắt |
| `nvidia/nemotron-3.5-super-vl:free` | 0 | 0 | 1M | Free, rate limit thấp |

Chi phí planner cho một lệnh (ảnh 1536px + prompt + 2–3 vòng tool) thường
< $0.001 với `gpt-5-nano` — không đáng kể so với $0.02–0.13 của một lần sửa ảnh.

---

## 5. OpenCode có dùng được không?

### 5.1. Làm provider (OpenCode Console, trước là Zen)

**Có model ảnh và endpoint OpenAI-compatible:**

- Chat: `https://opencode.ai/inference/openai/v1/chat/completions`
- Ảnh: `https://opencode.ai/inference/openai/v1/images/generations`
  và `/images/edits` (OpenAI/xAI), Gemini native `/google/v1beta/models/<model>:generateContent`.
- Model ảnh: `gpt-image-2.5-sunburst`, `gemini-nano-banana-2.1`,
  `grok-imagine-image-2.0`.
- Vision: nhiều model (Gemini, Qwen Omni, Nemotron VL…).

**Nhưng không dùng trực tiếp từ browser được:**

- `GET /inference/v1/models` trả `Access-Control-Allow-Origin: *` nhưng
  `Allow-Methods: GET, OPTIONS` — **không có POST**.
- `POST /inference/openai/v1/chat/completions` với `Origin` trả `401` **không
  kèm ACAO**; `OPTIONS` trên endpoint đó trả `404`.
- Trình duyệt sẽ chặn preflight → không thể gọi từ app SPA.

**Rào cản khác:**

- Free-tier chat model **chỉ dùng được trong OpenCode**; harness khác nhận 403,
  kể cả có API key. Muốn dùng API ngoài phải trả tiền hoặc mua Go.
- Giá ảnh không cạnh tranh: GPT Image 2.5 **$1.00/ảnh** (OpenAI direct ~$0.05
  high), NB2.1 ~$0.034, Grok $0.04.
- Muốn dùng phải thêm proxy trên Worker → key người dùng đi qua server dự án,
  trái với kiến trúc BYOK không backend.

**Kết luận:** không chọn OpenCode làm provider cho P0.

### 5.2. Làm agent runtime

- OpenCode có SDK/server, kể cả Cloudflare Durable Objects SDK.
- Nhưng nó là **coding agent** (đọc file, chạy lệnh, MCP), không phải image
  editor. Để dùng phải viết plugin/tool cho editor, thêm backend, lưu key,
  chịu latency và chi phí.
- Với một web tool công khai, miễn phí, không đăng nhập: **không phù hợp**.
- Chỉ khả thi ở chế độ "power user": chạy `opencode serve` trên máy và app kết
  nối localhost — không đáng làm ở P0.

### 5.3. Làm công cụ phát triển

- **Có.** Dùng OpenCode/Gemini CLI để viết code, chạy test, review.
- Không thêm dependency runtime; không ảnh hưởng người dùng cuối.

---

## 6. Đề xuất kiến trúc sau nghiên cứu

> **Chốt P0:** chỉ dùng nhánh **Gemini direct** (planner + ảnh). Các provider
> khác giữ để tham khảo/P1. Xem [`GEMINI-DIRECT.md`](GEMINI-DIRECT.md).

```
Planner (chat OpenAI-compatible)
  ├─ OpenRouter  https://openrouter.ai/api/v1/chat/completions
  ├─ OpenAI      https://api.openai.com/v1/chat/completions
  ├─ 9Router     http://localhost:20128/v1/chat/completions
  └─ Local       http://localhost:11434/v1/chat/completions

Image adapter (chọn theo provider)
  ├─ OpenRouter  POST /api/v1/images      (input_references, b64_json)
  ├─ OpenAI      POST /v1/images/edits    (multipart, mask)
  ├─ 9Router     POST /v1/images/generations?response_format=binary
  │                (image/images[] cho edit; CORS *)
  ├─ Gemini      POST /v1beta/interactions (P1: alpha, layer, mask, upscale)
  └─ fal         POST https://fal.run/...  (P2: FLUX rẻ)
```

### Cấu hình gợi ý

```jsonc
{
  "provider": "openrouter",
  "baseUrl": "https://openrouter.ai/api/v1",
  "apiKey": "sk-or-…",
  "model": "openai/gpt-5-nano",
  "imageMode": "openrouter-images",
  "imageModel": "google/gemini-nano-banana-3",
  "imageFallback": "black-forest-labs/flux-3-image-klein",
  "privacy": { "zdr": true, "dataCollection": "deny" }
}
```

Preset khác:

| Preset | Planner | Image edit |
| --- | --- | --- |
| OpenRouter – chất lượng | `openai/gpt-5-nano` | `google/gemini-nano-banana-3` |
| OpenRouter – rẻ | `qwen/qwen3.7-flash` | `black-forest-labs/flux-3-image-klein` |
| OpenAI direct | `gpt-5-nano` | `gpt-image-2.5-sunburst` |
| Gemini direct (P1) | `gemini-3.5-flash-lite` | `gemini-nano-banana-3` |
| 9Router (custom) | tuỳ model trong `/v1/models` | `/v1/images/generations` + model `gemini/...` |
| Local (Ollama) | `qwen2.5-vl` | không |

---

## 7. Riêng tư & pháp lý

| Provider | Lưu dữ liệu | Huấn luyện | Ghi chú |
| --- | --- | --- | --- |
| OpenRouter | tuỳ endpoint | `data_collection: "deny"` để chặn | `zdr: true` nếu cần zero-retention |
| Google Gemini (trả phí) | tới 55 ngày | Không | Ảnh có SynthID |
| OpenAI | 30 ngày | Không (API) | Cần org verification |
| fal | tuỳ model | tuỳ model | Kiểm tra từng model |
| xAI | theo chính sách xAI | tuỳ | — |
| 9Router (tự host) | tuỳ cấu hình/log | tuỳ upstream | Bật/tắt `ENABLE_REQUEST_LOGS`; 9Router không lưu nếu không bật |
| OpenCode Console | zero-retention (trừ free) | Free có thể dùng để cải thiện | OpenAI 30 ngày, Google 55 ngày |

Consent trong app phải nêu rõ: provider nào, ảnh gốc có gửi hay không, có
watermark SynthID không (Gemini), và cách thu hồi.

---

## 8. Việc cần xác minh lại trước khi code

1. Model ID và giá có thể đổi; đọc lại `/api/v1/images/models` và trang giá.
2. CORS có thể bị siết; giữ nút "Kiểm tra kết nối" và thông báo lỗi rõ.
3. `gpt-image-*` cần Organization Verification → hướng dẫn trong Settings.
4. Gemini phải dùng `Api-Revision: 2026-05-20` và đúng shape `interactions`.
5. Kiểm tra chất lượng tiếng Việt trên ảnh (chữ "Sale", dấu) giữa NB3, GPT Image,
   Qwen, Seedream trước khi chọn mặc định.
6. Kiểm tra giới hạn kích thước ảnh đầu vào của từng model (min edge/max pixels).
7. Thử `zdr: true` + `data_collection: "deny"` trên OpenRouter có làm giảm
   danh sách model khả dụng không.
8. Với 9Router: kiểm tra `/v1/models/image` + `/v1/models/info` trả
   `capabilities.edit`/`params` đúng; thử edit bằng `gemini/...` trước, sau đó
   `nanobanana`/`fal-ai`/BFL; xác nhận `?response_format=binary` trả bytes.

---

## 9. Nguồn

- OpenRouter Image Generation: <https://openrouter.ai/docs/features/multimodal/image-generation>
- OpenRouter Image Models API: <https://openrouter.ai/api/v1/images/models>
- Google Nano Banana: <https://ai.google.dev/gemini-api/docs/image-generation>
- Google Nano Banana 3 + pricing: <https://ai.google.dev/gemini-api/docs/models/gemini-nano-banana-3>
- OpenAI Image generation: <https://developers.openai.com/api/docs/guides/image-generation>
- OpenAI pricing: <https://developers.openai.com/api/docs/pricing>
- OpenCode Console models: <https://opencode.ai/docs/console/models/>
- OpenCode Console base URLs: <https://opencode.ai/docs/console/harnesses/>
- 9Router repo: <https://github.com/decolua/9router>
- 9Router setup skill: <https://raw.githubusercontent.com/decolua/9router/master/skills/9router/SKILL.md>
- 9Router image skill: <https://raw.githubusercontent.com/decolua/9router/master/skills/9router-image/SKILL.md>
- 9Router image route: <https://raw.githubusercontent.com/decolua/9router/master/src/app/api/v1/images/generations/route.js>
- fal FLUX: <https://fal.ai/flux-kontext> · <https://fal.ai/pricing.md>
- xAI image editing: <https://docs.grok.com/developers/model-capabilities/images/editing>
