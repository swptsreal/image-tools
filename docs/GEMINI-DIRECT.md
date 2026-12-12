# Chốt phương án: Gemini trực tiếp (không qua provider)

**Trạng thái:** đã chốt — 2026-12-11  
**Thay thế:** phần chọn provider trong [`AGENT-BYOK.md`](AGENT-BYOK.md)  
**Liên quan:** [`PROVIDER-RESEARCH.md`](PROVIDER-RESEARCH.md)

---

## 1. Quyết định

- Chỉ dùng **Google Gemini API trực tiếp**:
  `https://generativelanguage.googleapis.com`.
- **Không** dùng 9Router, OpenRouter hay OpenAI trong P0.
- **Planner:** `gemini-3.5-flash-lite` (vision + function calling + 1M context).
- **Ảnh:** `gemini-2.5-flash-image` mặc định; `gemini-3.1-flash-image` khi cần
  chất lượng/chữ tốt hơn.
- **BYOK:** người dùng nhập Gemini API key trong Settings; app gọi trực tiếp từ
  browser; key mã hoá bằng passphrase, không đi qua server dự án.
- 9Router/OpenRouter/OpenAI giữ làm tài liệu tham khảo; có thể bật lại sau nếu
  cần, nhưng không nằm trong P0.

## 2. Vì sao chọn Gemini direct

| Lý do | Chi tiết |
| --- | --- |
| **OpenAI không edit được qua 9Router** | Adapter OpenAI của 9Router chỉ gửi `model/prompt/n/size/quality/response_format`, bỏ qua `image` → chỉ tạo ảnh mới, không sửa ảnh nguồn |
| **9Router CORS preflight lỗi** | `dashboardGuard.js` chặn `OPTIONS` của `/v1/*` khi bật auth → browser nhận 401, không ACAO. Gemini direct không có vấn đề này |
| **Một provider, một key** | Bỏ 9Router/OpenRouter/OpenAI; ít adapter, ít cấu hình, dễ test chi phí |
| **CORS Gemini OK** | Đã test preflight cho `gemini-3.5-flash-lite`, `gemini-2.5-flash-image`, `gemini-3.1-flash-image` — đều 200 + ACAO đúng origin |
| **Kiểm soát size** | Gemini direct cho phép `imageConfig` (2K/4K) với 3.1; qua 9Router bị bỏ qua |
| **Planner rẻ/free** | `gemini-3.5-flash-lite` có free tier, $0.30/$2.50 mỗi 1M token khi trả phí |
| **Linh hoạt 2.5/3.1** | 2.5 rẻ/nhanh; 3.1 chữ tiếng Việt và chi tiết tốt hơn; cùng một API shape |

### 2.1. Kết quả probe key thật (2026-12-11)

Key Google AI Studio trong `.env` (ban đầu free tier, sau đó bật billing):

| Hạng mục | Kết quả |
| --- | --- |
| Models | 50; có `gemini-3.5-flash-lite`, `gemini-2.5-flash-image`, `gemini-3.1-flash-image` |
| CORS | ✅ 200 + ACAO đúng origin cho cả 3 model |
| Planner tool call | ✅ `functionCall {name:"ping", args:{value:42}}` |
| Vision | ✅ mô tả đúng ảnh 64×64 |
| Ảnh **trước** billing | ❌ **429** `generate_content_free_tier_requests limit: 0` |
| Ảnh **sau** billing | ✅ 2.5 1K, 3.1 1K, 3.1 2K |

### Kết quả test ảnh sau billing

Ảnh test: 1024×1024 tổng hợp (nền xám, khối xanh, chữ "SẢN PHẨM MẪU").  
Prompt: thêm banner đỏ + chữ trắng "KHUYẾN MÃI 50%", giữ sản phẩm.

| | 2.5 | 3.1 1K | 3.1 2K |
| --- | --- | --- | --- |
| Thời gian | 9.7s | 6.6s | 13.4s |
| Kích thước | 1024² | 1024² | **2048²** |
| Định dạng | PNG | JPEG | JPEG |
| Output tokens (tổng) | 1290 | 1360 | 1899 |
| Giá niêm yết | $0.039 | $0.067 | $0.101 |
| Chữ tiếng Việt | đúng, hơi mềm | đúng, nét | đúng, rất nét |
| Giữ sản phẩm/bố cục | tốt | tốt | tốt |

- Một lần chạy, ảnh tổng hợp — không phải benchmark.
- Token tổng gồm thinking (3.1) + image; giá tính theo bảng chính thức.
- Cả hai render **đúng dấu tiếng Việt** ở cỡ chữ lớn; 3.1 nét và bão hoà hơn.
- 2.5 trả PNG, 3.1 trả JPEG → app phải xử lý cả hai.
- 3.1 2K: `imageConfig.imageSize: "2K"` hoạt động, output 2048×2048.

> **Kết luận:** free tier không có quyền ảnh; sau khi bật billing cả hai chạy.
> 2.5 đủ tốt cho chữ lớn; 3.1 nhỉnh hơn và có 2K. Cần test thêm ảnh thật/chữ nhỏ
> trước khi chốt default cho mọi trường hợp.

**Hệ quả cho BYOK:** phần lớn người dùng sẽ tạo key free tier. App phải:

- Phát hiện 429 `free_tier... limit: 0` khi gọi ảnh.
- Hiển thị banner: "Key Gemini này là free tier — chưa dùng được sửa ảnh.
  Bật billing trong Google Cloud Console rồi thử lại."
- Vẫn cho agent chạy các tool client/server (crop, chữ, màu, xoá nền…) — các
  tool này không cần Gemini image.
- Chỉ bật nút `generate_edit` khi key đã dùng được model ảnh (hoặc cho phép
  người dùng bỏ qua cảnh báo).

## 3. So sánh 2.5 và 3.1 (bản chốt)

| Tiêu chí | `gemini-2.5-flash-image` | `gemini-3.1-flash-image` |
| --- | --- | --- |
| Tên | Nano Banana (legacy) | Nano Banana 2 |
| Vai trò | **mặc định: rẻ, nhanh** | **chất lượng/chữ tốt hơn** |
| Giá 1K | **$0.039/ảnh** | $0.067/ảnh |
| Giá 2K | không hỗ trợ | $0.101/ảnh |
| Giá 4K | không hỗ trợ | $0.151/ảnh |
| Giá 0.5K | không hỗ trợ | $0.045/ảnh |
| Input | $0.30/M | $0.50/M |
| Độ phân giải | tối đa 1024×1024 | 0.5K / 1K / 2K / 4K |
| Tốc độ | ~9.7s (test 1K) | ~6.6s (1K), ~13.4s (2K) |
| Chữ/i18n | đúng dấu ở chữ lớn; hơi mềm | **nét hơn**, tốt hơn cho chữ nhỏ/multi-line |
| Chất lượng edit | tốt với lệnh đơn giản | tốt hơn, chi tiết hơn |
| Thinking | không hỗ trợ | có |
| Function calling | không | không |
| Ảnh tham chiếu | 1 ảnh nguồn | 1 ảnh nguồn (P0) |
| Watermark | SynthID | SynthID |
| Lưu dữ liệu | Google ~55 ngày | Google ~55 ngày |
| Free tier | không | không |
| Phù hợp | đổi màu, đổi nền, xoá vật thể, chỉnh nhẹ | chữ/typography, poster, chi tiết, 2K/4K |

### Chi phí 100 lần edit/tháng

| Model | 100 ảnh 1K | 100 ảnh 2K |
| --- | --- | --- |
| Gemini 2.5 Flash Image | **~$3.90** | không hỗ trợ |
| Gemini 3.1 Flash Image | ~$6.70 | ~$10.10 |
| Planner 3.5 Flash Lite | ~$0 (free tier) hoặc vài cent | — |

> Planner gần như không đáng kể so với chi phí ảnh. Một lệnh 8 bước với
> planner 3.5 Flash Lite thường < $0.01.

### Vì sao không dùng OpenAI nữa

| Model | Giá | Edit? | Ghi chú |
| --- | --- | --- | --- |
| `openai/gpt-image-2.5` qua 9Router | ~$0.006–0.053/ảnh | **Không** | Adapter bỏ `image` |
| OpenAI direct `/images/edits` | ~$0.013 medium → $0.053 high + input | Có | Cần key riêng, org verification, thêm adapter |
| `cx/gpt-image-2.5` (Codex) | subscription | Có (SSE) | Rủi ro điều khoản, không hợp tool public |

Nếu sau này cần OpenAI để edit, đó là **P1**, thêm adapter `openai-images`
riêng với key OpenAI; không đi qua 9Router.

## 4. Kiến trúc

```
Browser (AgentPanel)
  │  x-goog-api-key: <Gemini key của người dùng>
  ▼
generativelanguage.googleapis.com
  ├─ Planner: POST /v1beta/models/gemini-3.5-flash-lite:generateContent
  │            (systemInstruction + contents + tools/functionDeclarations)
  ├─ Ảnh:     POST /v1beta/models/gemini-2.5-flash-image:generateContent
  │            hoặc gemini-3.1-flash-image:generateContent
  │            (contents: inlineData ảnh + text; responseModalities IMAGE)
  └─ Tools:
       ├─ client → files.tsx / panels (0đ)
       └─ server → POST /api/jobs (quota Cloudflare)
```

Không có Worker proxy, không 9Router, không OpenRouter.

## 5. API contract

### 5.1. Auth & CORS

- Header: `x-goog-api-key: <GEMINI_API_KEY>` (không đặt key trong query string).
- CORS đã test ngày 2026-12-11 từ `https://image-tools.sonpt.dev`:

| Endpoint | Preflight | ACAO |
| --- | --- | --- |
| `models/gemini-3.5-flash-lite:generateContent` | 200 | echo origin |
| `models/gemini-2.5-flash-image:generateContent` | 200 | echo origin |
| `models/gemini-3.1-flash-image:generateContent` | 200 | echo origin |
| `models/gemini-3.1-flash-image-preview:generateContent` | 200 | echo origin |

### 5.2. Planner (function calling)

```jsonc
POST /v1beta/models/gemini-3.5-flash-lite:generateContent
x-goog-api-key: <key>

{
  "systemInstruction": { "parts": [{ "text": "<prompt hệ thống>" }] },
  "contents": [
    {
      "role": "user",
      "parts": [
        { "text": "<document summary + yêu cầu>" },
        { "inlineData": { "mimeType": "image/jpeg", "data": "<base64 thumbnail>" } }
      ]
    }
  ],
  "tools": [
    {
      "functionDeclarations": [
        {
          "name": "crop",
          "description": "Cắt ảnh theo toạ độ pixel",
          "parameters": {
            "type": "OBJECT",
            "properties": {
              "x": { "type": "NUMBER" },
              "y": { "type": "NUMBER" },
              "width": { "type": "NUMBER" },
              "height": { "type": "NUMBER" }
            },
            "required": ["x", "y", "width", "height"]
          }
        }
      ]
    }
  ],
  "toolConfig": { "functionCallingConfig": { "mode": "AUTO" } },
  "generationConfig": { "temperature": 0.2, "maxOutputTokens": 1200 }
}
```

Response:

```jsonc
{
  "candidates": [
    {
      "content": {
        "parts": [
          {
            "functionCall": {
              "name": "crop",
              "args": { "x": 0, "y": 0, "width": 800, "height": 800 }
            }
          }
        ]
      },
      "finishReason": "STOP"
    }
  ],
  "usageMetadata": { "promptTokenCount": 1200, "candidatesTokenCount": 40 }
}
```

- Gemini trả `functionCall` (không phải `tool_calls` của OpenAI).
- **Bắt buộc giữ nguyên part gốc**, đặc biệt `thoughtSignature`: khi gửi lại
  model turn, dùng `candidate.content.parts` y như nhận được. Không tái tạo
  `functionCall` từ `name/args` — sẽ mất `thoughtSignature` và Gemini 3 trả
  `400 ... missing a thought_signature in functionCall parts`. Với parallel
  calls, chỉ part đầu có signature; giữ nguyên cả mảng là an toàn nhất.
- Gửi kết quả tool:

```jsonc
{
  "role": "user",
  "parts": [
    {
      "functionResponse": {
        "name": "crop",
        "response": { "ok": true, "width": 800, "height": 800 }
      }
    }
  ]
}
```

- Có thể có `text` + `functionCall` cùng lúc; xử lý cả hai.
- Bỏ qua part `thought`; lấy `functionCall`/`text`.

### 5.3. Ảnh (edit + generate)

**2.5 Flash Image** (tối đa 1024×1024):

```jsonc
POST /v1beta/models/gemini-2.5-flash-image:generateContent
x-goog-api-key: <key>

{
  "contents": [
    {
      "role": "user",
      "parts": [
        { "inlineData": { "mimeType": "image/png", "data": "<base64>" } },
        { "text": "Đổi áo thành màu đỏ, giữ nguyên khuôn mặt." }
      ]
    }
  ],
  "generationConfig": { "responseModalities": ["TEXT", "IMAGE"] }
}
```

**3.1 Flash Image** (0.5K/1K/2K/4K):

```jsonc
{
  "contents": [ ... ],
  "generationConfig": {
    "responseModalities": ["TEXT", "IMAGE"],
    "imageConfig": {
      "aspectRatio": "1:1",
      "imageSize": "2K"
    }
  }
}
```

Response:

```jsonc
{
  "candidates": [
    {
      "content": {
        "parts": [
          { "inlineData": { "mimeType": "image/png", "data": "<base64>" } }
        ]
      },
      "finishReason": "STOP"
    }
  ],
  "usageMetadata": { "promptTokenCount": 1200, "candidatesTokenCount": 1120 }
}
```

- Lấy part `inlineData` đầu tiên có `mimeType` bắt đầu `image/`.
- Nếu không có ảnh → kiểm tra `finishReason`/`promptFeedback.blockReason` và báo lỗi.
- Resize ảnh kết quả về đúng bounds của layer target (`cover`, căn giữa).
- 2.5 không nhận `imageConfig`; 3.1 nhận. Nếu 3.1 trả 400 vì `imageConfig`,
  fallback bỏ `imageConfig` (1K).
- Không có alpha thật; nếu cần nền trong suốt, dùng mask/segment hiện có của
  app (Cloudflare `segment=foreground` hoặc công cụ local).

### 5.4. Lỗi & safety

| Tình huống | Xử lý |
| --- | --- |
| 400 `INVALID_ARGUMENT` | Sai model/shape; log chi tiết, báo lỗi cấu hình |
| 403 `PERMISSION_DENIED` | Key không có quyền model/API; hướng dẫn bật Generative Language API |
| 429 `free_tier... limit: 0` | Image models không có free tier — bật billing, không retry |
| 429 khác (`RESOURCE_EXHAUSTED`) | Rate limit tạm thời — backoff + báo "thử lại sau" |
| 500/503 | Retry 1 lần với backoff; sau đó báo lỗi |
| `promptFeedback.blockReason` | Prompt bị chặn; hiển thị lý do, không retry |
| `finishReason: SAFETY` / `IMAGE_SAFETY` / `RECITATION` | Ảnh bị chặn; báo rõ, không retry mù |
| Không có `inlineData` | Model trả text/từ chối; hiển thị text, giữ document |
| Ảnh ra sai kích thước | Resize về target; không đổi document nếu lỗi |

## 6. Chọn model & kiểm soát chi phí

### 6.1. Routing

- Mặc định: `gemini-2.5-flash-image` (1K).
- Nếu prompt có **chữ nhỏ/nhiều dòng/logo/poster** hoặc người dùng chọn
  "Chất lượng cao" → `gemini-3.1-flash-image`.
- Chữ lớn đơn giản (ví dụ "KHUYẾN MÃI 50%") có thể dùng 2.5 — test 2026-12-11
  đã render đúng dấu; 3.1 chỉ nét hơn.
- Settings:
  - "Nhanh & rẻ" → 2.5.
  - "Cân bằng" → 2.5, tự lên 3.1 khi chữ nhỏ/multi-line.
  - "Chất lượng cao" → 3.1, 1K/2K.
- Nếu 3.1 lỗi/không có quyền → fallback 2.5 và ghi chú.
- Planner: `gemini-3.5-flash-lite`; nếu cần suy luận tốt hơn, cho phép đổi
  `gemini-3.1-flash`/`gemini-3.8-flash` (tuỳ quyền/key).

### 6.2. Guardrails

- Tối đa **1 ảnh/lệnh**.
- `maxOutputTokens` planner 1200; image không đặt (model tự sinh).
- Timeout: planner 60s; ảnh 120s (3.1 2K/4K có thể lâu hơn).
- Hiển thị ước tính chi phí trước khi chạy:
  - 2.5: $0.039
  - 3.1 1K: $0.067; 2K: $0.101; 4K: $0.151
- Không auto-retry ảnh nếu lỗi safety.
- Không gửi ảnh gốc nếu chưa consent.

## 7. Key & riêng tư

- BYOK: key Gemini lưu mã hoá (PBKDF2 + AES-GCM) trong IndexedDB; mở khoá mỗi
  phiên; không lưu plaintext; không gửi key về Worker.
- Không dùng `VITE_*` cho key — Vite sẽ nhúng vào bundle.
- Consent:
  - Gửi thumbnail ≤1536px cho planner.
  - Gửi ảnh gốc khi `generate_edit`.
  - Google trả phí: không dùng dữ liệu huấn luyện; lưu ~55 ngày.
  - Free tier: có thể dùng dữ liệu để cải thiện sản phẩm → cảnh báo.
  - Ảnh Gemini có **SynthID** (watermark vô hình).
- Safety filters của Google có thể chặn ảnh người thật/nội dung nhạy cảm; báo rõ.

## 8. P0 triển khai

### File

```
web/src/agent/
  types.ts              Gemini config, message, tool schema
  key-store.ts          PBKDF2 + AES-GCM, IndexedDB
  providers/gemini.ts   planner + image (generateContent)
  context.ts            document summary + thumbnail 1536px
  tools.ts              schema + executor (client/server)
  loop.ts               agent loop, cap, abort
  AgentPanel.tsx        chat UI
  AgentSettings.tsx     key, planner model, quality toggle, consent
web/src/lib/run-tool.ts        tách từ EditorPage.runOne
web/src/files.tsx              + beginBatch/endBatch
web/src/components/QuickToolbar.tsx  + nút AI
web/src/pages/PrivacyPage.tsx        + mục Gemini
web/scripts/check-agent.mjs          mock Gemini
scripts/probe-gemini.mjs             kiểm tra Gemini thật
```

### Bỏ khỏi P0

- `providers/9router.ts`
- `providers/image.ts` (OpenRouter/OpenAI)
- `providers/gemini.ts` bản Interactions (để P1)
- Mọi phụ thuộc 9Router/OpenRouter/OpenAI.

### P0 checklist

**Trạng thái 2026-12-12:** code P0 đã xong; mock test 13/13; typecheck/build pass.
Không gọi Gemini thật trong lần này (theo yêu cầu tiết kiệm chi phí).
Bổ sung kiểm thử footer/merge: `check-status-footer.mjs` 2/2,
`check-download-convert.mjs` 6/6, `check-compress-tabs.mjs` 7/7.

- [x] `gemini.ts`: planner `generateContent` + tools; image 2.5/3.1; parse
      `functionCall`/`inlineData`.
- [x] `key-store.ts`: Gemini key mã hoá (PBKDF2 600k + AES-GCM), auto-lock.
- [x] `context.ts`: thumbnail + document summary; target file theo layer.
- [x] `tools.ts`: 18 tool client/server + `generate_edit`.
- [x] `loop.ts`: cap bước, abort, lỗi safety/429, functionResponse.
- [x] `AgentPanel` + `AgentSettings` + `AgentConsent` + nút AI + `mod+k`;
      banner free-tier (`429 limit: 0`).
- [x] Batch history (`beginBatch`/`endBatch`) — 1 snapshot/lệnh.
- [x] `generate_edit` 3 nhánh target.
- [x] Privacy + docs.
- [x] `check-agent.mjs` mock 13/13; `probe-gemini.mjs` sẵn sàng.
- [~] Gọi Gemini thật cho `generate_edit`/`run_tool`: chưa chạy lại (chờ đồng ý).

## 9. Kiểm thử

### Mock (CI, không tốn tiền)

Playwright `page.route` cho:
- `**/models/gemini-3.5-flash-lite:generateContent` → trả `functionCall`/text.
- `**/models/gemini-2.5-flash-image:generateContent` → trả `inlineData`.
- `**/models/gemini-3.1-flash-image:generateContent` → trả `inlineData` + size.

Đã chạy `web/scripts/check-agent.mjs`: **13/13 PASS**, không gọi Gemini thật.
Bao gồm test giữ `thoughtSignature` qua nhiều lượt planner.

Case:

1. 1 tool call.
2. Nhiều tool call.
3. `functionCall` args sai → validate, retry 1 lần.
4. 429 → báo lỗi, không mất document.
5. Safety → báo lỗi, không đổi ảnh.
6. Ảnh không có `inlineData` → báo lỗi.
7. Undo lệnh trả nguyên trạng.
8. Key encrypt/unlock/lock.
9. Batch history 1 bước/lệnh.

### Probe thật (thủ công)

`scripts/probe-gemini.mjs` đọc `.env`:

```bash
GEMINI_API_KEY=...
GEMINI_PLANNER_MODEL=gemini-3.5-flash-lite
GEMINI_IMAGE_MODEL=gemini-2.5-flash-image
```

Kết quả 2026-12-11: planner/tool/vision OK; ảnh 429 vì free tier limit 0
(xem §2.1). Sau khi bật billing, chạy lại:

1. `GET /v1beta/models` (kiểm tra key/quyền).
2. Planner + tool call.
3. Vision (64×64 fixture).
4. Edit 2.5 (1K).
5. Edit 3.1 (1K và 2K).
6. Đo latency + `usageMetadata`.

5 prompt so sánh 2.5/3.1:

1. Đổi áo đỏ, giữ mặt.
2. Xoá vật thể góc dưới phải.
3. Chữ "KHUYẾN MÃI 50%" vàng, viền đen.
4. Đổi nền studio trắng.
5. Làm sáng, giữ bố cục.

### Footer trạng thái (mock)

Toàn bộ tiến trình/lỗi/thông báo đi qua footer chung (`StatusProvider` +
`StatusFooter` trong `Layout`). Panel giữ state để disable nút nhưng không tự
render `notice` busy/error nữa. `web/scripts/check-status-footer.mjs` mock
`/api/state` và chạy panel PDF để xác nhận:

1. Footer xuất hiện đúng 1 lần trên trang.
2. Panel PDF báo "Đã tạo PDF 1 trang." qua footer.

Các script liên quan: `check-agent.mjs` (agent + footer AI xong),
`check-download-convert.mjs` (footer AVIF/JPEG), `check-compress-tabs.mjs`
(2 tab nén). Tất cả dùng mock, không gọi Gemini/Cloudflare thật.

## 10. Rủi ro mở

| Rủi ro | Giảm thiểu |
| --- | --- |
| Model preview bị bỏ | Dùng ID stable `gemini-3.1-flash-image`; cho phép nhập tay |
| 2.5 chỉ 1K | Mặc định chấp nhận; 3.1 cho 2K/4K |
| 3.1 đắt hơn 1.7× | Mặc định 2.5; chỉ lên 3.1 khi cần chữ/chất lượng |
| Safety chặn nhầm | Hiển thị lý do; cho người dùng sửa prompt; không retry mù |
| Rate limit/free tier | Planner free tier có giới hạn; **image models free tier = 0** → bật billing trước khi test ảnh |
| Ảnh ra lệch size/aspect | Resize `cover` về target; giữ bố cục |
| Key lộ do XSS | Mã hoá + passphrase + tự khoá; không nhúng bundle |
| SynthID/privacy | Ghi trong consent/privacy; dùng paid tier nếu ảnh nhạy cảm |
| Google đổi API shape | Adapter tách riêng; test mock + probe |

## 11. Quyết định thay thế gì

| Hạng mục | Cũ | Mới |
| --- | --- | --- |
| Provider | OpenRouter/9Router/OpenAI | **Gemini direct** |
| Planner | `openai/gpt-5-nano` / 9Router | `gemini-3.5-flash-lite` |
| Ảnh | OpenRouter/9Router/OpenAI | `gemini-2.5-flash-image` / `gemini-3.1-flash-image` |
| Adapter | `openrouter-images`, `9router-images`, `openai-images` | `gemini` (planner + image) |
| Proxy | Cần cho 9Router | **Không cần** |
| Key | 9Router/OpenRouter | **Gemini API key** |

## 12. Nguồn

- Gemini 3.5 Flash Lite: <https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite>
- Gemini 2.5 Flash Image: <https://ai.google.dev/gemini-api/docs/models/gemini-2.5-flash-image>
- Gemini 3.1 Flash Image: <https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-image>
- Image generation: <https://ai.google.dev/gemini-api/docs/image-generation>
- Function calling: <https://ai.google.dev/gemini-api/docs/function-calling>
- Pricing: <https://ai.google.dev/gemini-api/docs/pricing>
- CORS test: 2026-12-11, origin `https://image-tools.sonpt.dev`
