# PRD v2.7 — Đa ngôn ngữ en/vi (i18n)

**Trạng thái:** Thiết kế / Kế hoạch (chưa triển khai)  
**Ngày:** 29/12/2026  
**Liên quan:** [`V2-STATUS.md`](V2-STATUS.md) · [`PRD-v2.6.md`](PRD-v2.6.md) · [`PRD-v2.5.md`](PRD-v2.5.md)

---

## 1. Mục tiêu & phạm vi

Image Tools v2.7 bổ sung **đa ngôn ngữ Tiếng Việt / English** cho toàn bộ ứng dụng, giữ nguyên các nguyên tắc hiện tại:

- **Client-first**: đổi ngôn ngữ không gọi Worker, không tải lại ảnh, không mất document/layer/undo.
- **Không đổi schema dữ liệu**: giữ nguyên `PendingFile`, IndexedDB (`image-tools`, `image-tools-blobs`, `image-tools-library`, `image-tools-recipes`), Blob Store, document v2.3–v2.6.
- **Việt Nam là mặc định**: URL hiện tại không đổi, toàn bộ SEO đã index vẫn giữ giá trị; tiếng Anh là ngôn ngữ bổ sung.
- **SEO đa ngôn ngữ đúng chuẩn**: canonical riêng, `hreflang` vi/en/x-default, sitemap song ngữ, HTML render sẵn nội dung theo ngôn ngữ.
- **Không dịch nội dung người dùng**: tên file, tên layer, nội dung chữ người dùng nhập, dữ liệu CSV, tên preset người dùng tạo giữ nguyên.

### Ngoài phạm vi v2.7
- Không hỗ trợ ngôn ngữ thứ 3 (ja, ko, zh…) trong phase này; kiến trúc phải sẵn sàng thêm `Locale` mới sau này.
- Không đổi slug URL theo từng ngôn ngữ (ví dụ `/en/inpaint` giữ nguyên `inpaint`, không đổi thành `/en/object-removal`).
- Không tự động dịch nội dung người dùng bằng AI.
- Không thay đổi logic xử lý ảnh, quota, D1/R2/Images.

---

## 2. Hiện trạng

### 2.1 Số liệu khảo sát

| Hạng mục | Hiện trạng |
| --- | --- |
| File UI có chuỗi tiếng Việt | ~93 file `.ts/.tsx` |
| Chuỗi tiếng Việt hardcode | ~2.287 literal (chưa gồm một số template/CSV mẫu) |
| Tool definitions | 27 tool trong `web/src/tools.ts` (kèm label/nút/option/hint/note) |
| Server SEO | `src/seo.ts` (27 tool + FAQ + static pages + sitemap + prereender) |
| Client SEO | `web/src/seo.ts` (27 tool meta + static pages + `usePageMeta`) |
| API/Worker messages | ~41 chỗ trả `message`/`ToolError` tiếng Việt trong `src/*.ts` |
| Dữ liệu built-in | Template, resource SVG, recipe, brand kit mặc định, sample CSV |

Các file lớn nhất cần ưu tiên chia nhỏ namespace:

| File | Literal tiếng Việt |
| --- | ---: |
| `web/src/panels/ComposePanel.tsx` | 312 |
| `web/src/agent/tools.ts` | 202 |
| `web/src/lib/templates.ts` | 159 |
| `web/src/tools.ts` | 153 |
| `web/src/components/CommandPalette.tsx` | 129 |
| `web/src/components/DesignDrawer.tsx` | 127 |
| `web/src/components/LayerDock.tsx` | 127 |
| `web/src/seo.ts` | 83 |
| `web/src/agent/loop.ts` | 60 |
| `web/src/lib/resources.ts` | 48 |

### 2.2 Nền tảng SEO đã có (tận dụng cho i18n)

- Worker rewrite SEO theo pathname: title, description, canonical, robots, OG, JSON-LD.
- Prerender nội dung tĩnh (`#seo-prerender`) + nội dung `<h1>` trong app.
- Canonical dedupe: `/editor` → `/edit`, `/utilities` → `/image-to-pdf`.
- `run_worker_first: true`; sitemap động `/sitemap.xml` có `lastmod`; robots.txt tĩnh.
- Đây là nền tảng tốt để nhân đôi theo locale mà không phải làm lại từ đầu.

---

## 3. Quyết định thiết kế chính

| # | Hạng mục | Quyết định |
| --- | --- | --- |
| D1 | URL tiếng Việt | Giữ nguyên không prefix: `/`, `/edit`, `/inpaint`, `/privacy`… |
| D2 | URL tiếng Anh | Prefix `/en`: `/en`, `/en/edit`, `/en/inpaint`, `/en/privacy`… |
| D3 | Slug | Dùng chung slug cho cả 2 ngôn ngữ; chỉ khác prefix `/en` |
| D4 | Canonical | Mỗi URL tự canonical chính nó; `hreflang="vi"` trỏ bản không prefix, `hreflang="en"` trỏ `/en/...`, `x-default` trỏ bản tiếng Việt |
| D5 | Nguồn ngôn ngữ | Chỉ xác định từ **URL**; không dùng cookie/`Accept-Language` để thay đổi HTML của cùng một URL |
| D6 | Xử lý `/vi/...` | `301` về bỏ prefix (`/vi/inpaint` → `/inpaint`) |
| D7 | Lưu lựa chọn | `localStorage.it_locale` chỉ dùng cho trải nghiệm chuyển đổi; không auto-redirect `/` để tránh ảnh hưởng SEO/cache |
| D8 | Thư viện | Module i18n nội bộ nhẹ (`shared/i18n`) + React context; không thêm dependency nặng |
| D9 | Kiểu dữ liệu message | Catalog TS theo namespace; `en` bắt buộc `satisfies typeof vi` để bảo đảm đủ key lúc compile |
| D10 | Tải catalog | `vi` load mặc định; `en` lazy-load khi URL `/en` (giảm bundle ban đầu) |
| D11 | API message | Giữ `error` code ổn định; client gửi `x-it-locale`; Worker trả `message` theo locale, fallback `vi` |
| D12 | Nội dung built-in | Template/recipe/resource lưu ID ổn định; metadata dịch theo locale; chữ mẫu trong template dịch lúc chèn (không sửa document cũ) |
| D13 | Định dạng dữ liệu | Dùng `Intl.NumberFormat` / `Intl.DateTimeFormat` / `Intl.PluralRules`; file size/format kỹ thuật giữ đơn vị chuẩn |
| D14 | Không tự dịch nội dung người dùng | Layer name, text overlay, file name, CSV data, preset tên người dùng giữ nguyên |

### 3.1 Bảng URL & canonical

| Trang | Tiếng Việt | Tiếng Anh | Ghi chú |
| --- | --- | --- | --- |
| Trang chủ | `/` | `/en` | canonical tương ứng |
| Studio Edit | `/edit` | `/en/edit` | `/editor` → canonical `/edit`; `/en/editor` → canonical `/en/edit` |
| Tool | `/inpaint` | `/en/inpaint` | giữ nguyên slug |
| Tiện ích PDF | `/image-to-pdf` | `/en/image-to-pdf` | `/utilities` → 301 `/image-to-pdf`; `/en/utilities` → 301 `/en/image-to-pdf` |
| Chính sách dữ liệu | `/privacy` | `/en/privacy` | |
| Giấy phép | `/licenses` | `/en/licenses` | |
| Lịch sử | `/history` | `/en/history` | `noindex, follow` cả 2 bản |
| `/vi/...` | — | — | 301 bỏ `/vi` |
| Trailing slash | `/inpaint/` → 301 `/inpaint` | `/en/inpaint/` → 301 `/en/inpaint` | giữ query string |

> Không redirect theo `Accept-Language` hay `navigator.language` khi vào `/`. Người dùng đổi ngôn ngữ bằng nút chuyển ngôn ngữ; URL luôn là nguồn chân lý.

---

## 4. Kiến trúc kỹ thuật

### 4.1 Cấu trúc thư mục

```text
shared/
  i18n/
    config.ts                 # LOCALES, DEFAULT_LOCALE, Locale, parse/localize/switch helpers
    translate.ts              # getValue, interpolate, plural, format helpers
    messages/
      vi/
        common.ts             # nút, trạng thái, lỗi chung
        layout.ts             # rail, topbar, footer, shortcuts
        tools.ts              # 27 tool: title, short, blurb, note, controls
        panels/
          compose.ts
          adjust.ts
          design.ts
          retouch.ts
          ...
        components.ts         # DownloadButton, LayerDock, CommandPalette...
        seo.ts                # meta, FAQ, heading, prerender
        api.ts                # message lỗi server, warning
        templates.ts
        recipes.ts
        resources.ts
        agent.ts
        legal.ts
        index.ts              # gộp namespace
      en/
        ... (cùng cấu trúc, `satisfies typeof vi`)
        index.ts

src/
  seo.ts                      # dùng shared/i18n messages/seo + tools meta
  i18n.ts                     # locale cho Worker/API
  index.ts                    # canonical/hreflang/prerender/sitemap theo locale

web/src/
  i18n/
    I18nProvider.tsx          # locale từ URL, lazy load en, t(), format
    useI18n.ts
    rich-text.tsx             # render câu có <strong>/link từ token, không dangerouslySetInnerHTML
  components/
    LanguageSwitch.tsx
  tools.ts                    # chỉ giữ cấu trúc + key, không còn text cứng
  seo.ts                      # meta client theo locale
```

**Chia sẻ giữa Worker và web**: đặt catalog trong `shared/i18n`. Cần cập nhật:
- `tsconfig.json` root: `include` thêm `shared/**/*.ts` (và `resolveJsonModule` nếu dùng JSON).
- `web/tsconfig.json`: thêm `../shared` hoặc alias `@shared`.
- `web/vite.config.ts`: alias `@shared` → `../shared`; `server.fs.allow` cho phép đọc thư mục cha khi dev.

### 4.2 Định dạng message & API dịch

```ts
// shared/i18n/messages/vi/tools.ts
export const toolsMessages = {
  inpaint: {
    title: "Xoá vật thể thừa trong ảnh (AI)",
    short: "Xoá vật thể",
    blurb: "Tô vùng cần xoá, AI lấp đầy bằng nội dung xung quanh.",
    note: "Thử nghiệm: model MI-GAN chạy trong trình duyệt, cần tải ~27MB lần đầu.",
  },
  // ...
};

// shared/i18n/messages/en/tools.ts
import type { toolsMessages as viTools } from "../vi/tools";
export const toolsMessages = {
  inpaint: {
    title: "AI Object Removal",
    short: "Object Removal",
    blurb: "Brush over an object and AI fills the area with matching surroundings.",
    note: "Experimental: MI-GAN runs in your browser and downloads ~27MB on first use.",
  },
} satisfies typeof viTools;
```

Quy ước:
- Key dạng `namespace.entity.field`, không chứa câu tiếng Việt.
- Biến nội suy dùng `{name}`, `{count}`, `{maxMb}`.
- Số ít/nhiều dùng key `one`/`other` + `Intl.PluralRules` (EN), tiếng Việt dùng một dạng.
- Không lưu HTML trong message; câu có nhấn mạnh/link dùng component `RichText` hoặc chia đoạn, tránh `dangerouslySetInnerHTML` (riêng prerender phía Worker tự escape HTML).
- Thiếu key: test fail CI; runtime fallback về `vi` và cảnh báo console ở dev.

API i18n tối thiểu:

```ts
type Locale = "vi" | "en";
const LOCALES = ["vi", "en"] as const;
const DEFAULT_LOCALE: Locale = "vi";

t(locale, "tools.inpaint.title"): string
t(locale, "download.allCount", { count: 3 }): string
formatNumber(locale, value, options?): string
formatDate(locale, timestamp, options?): string
```

### 4.3 URL helpers (dùng chung client + Worker)

```ts
parseLocale(pathname): { locale: Locale; basePath: string; hasLocalePrefix: boolean }
localizePath(basePath, locale): string        // "/inpaint" + "en" → "/en/inpaint"
switchLocalePath(pathname, nextLocale): string
canonicalPathForTool(toolPath, locale): string
toLocalePath("/edit", "vi") // "/edit"
toLocalePath("/edit", "en") // "/en/edit"
```

Quy tắc:
- `parseLocale("/")` → `{ locale:"vi", basePath:"/" }`
- `parseLocale("/en")` → `{ locale:"en", basePath:"/" }`
- `parseLocale("/en/inpaint")` → `{ locale:"en", basePath:"/inpaint" }`
- `parseLocale("/vi/inpaint")` → được xử lý ở Worker 301 trước; client nếu gặp sẽ điều hướng về `/inpaint`.
- Không nhận diện `/english` là prefix (chỉ segment chính xác `/en`).

### 4.4 React app

#### Provider & lazy catalog
- `App` bọc ngoài bởi `I18nProvider`; locale lấy từ `useLocation().pathname`.
- `vi` có trong bundle chính; `en` nạp bằng dynamic `import()` khi phát hiện `/en`. Trong lúc nạp, hiển thị shell tối/skeleton ngắn hoặc chờ trước khi render UI để tránh nháy chữ Việt trên trang English.
- `I18nProvider` cung cấp: `{ locale, t, formatNumber, formatDate, formatBytes, path, switchLocale }`.
- `usePageMeta(locale)` cập nhật `document.title`, description, canonical, OG, robots, `<html lang>`, `og:locale`.

#### Routing
- Không nhân đôi code route: định nghĩa helper `localizedRoutes(locale)` hoặc trong `App` dùng hai nhánh route (`/` và `/en/*`) trỏ cùng component.
- `ToolRoute` và `EditorProvider` phải dùng **basePath** (đã bỏ prefix locale) để gọi `toolByPath`; khi `openTool(id)` điều hướng phải bọc `toLocalePath(tool.path, locale)`.
- `window.location.pathname` vẫn giữ `/en/...`; mọi canonical/client meta dùng path đã có prefix.

#### Language switcher
- Vị trí: topbar cạnh quota/command palette; dạng nút nhỏ `VI | EN` hoặc menu `🌐 Tiếng Việt / English`.
- Hành vi:
  1. Tính base path hiện tại (ví dụ `/inpaint`, `/edit` hay `/grid-split`).
  2. `navigate(switchLocalePath(location.pathname, next), { replace: false })`, giữ query/hash.
  3. Không reload trang, không mất document/layer/undo/filmstrip; chỉ đổi URL + text UI.
  4. Lưu `localStorage.setItem("it_locale", next)`.
  5. Toggle ở `/editor`: dùng tool hiện tại để giữ đúng trang (`/editor` ↔ `/en/editor`; canonical vẫn `/edit`).
- Không auto redirect `/` theo `localStorage`; nếu muốn gợi ý, chỉ hiển thị nút chuyển ngôn ngữ.

#### Tools definitions
- Tách `web/src/tools.ts` thành:
  - `ToolDef` cấu trúc: `id`, `path`, `group`, `clientPage`, `hidden`, `badge`, `controls` (kind/name/min/max/step/default; text lấy từ catalog).
  - `getToolText(toolId)` hoặc hook `useTools()` trả bản đã dịch; giữ helper `toolByPath`, `isEditorPath`, `toolsByGroup`.
- Các component không phải React (ví dụ helper tạo prompt, `batch-runner`, `recipes`) nhận `locale` hoặc `t` từ caller.
- `normalizeSearch`: với `vi` giữ bỏ dấu; với `en` lowercase + bỏ dấu câu; có thể tìm cả alias tiếng Việt không dấu để người dùng quen.

### 4.5 Worker / SEO

#### `src/seo.ts` theo locale
- `resolveSeo(pathname)` → parse locale từ path; tra catalog `shared/i18n/messages/{locale}/seo.ts` + tool metadata.
- Mọi field (`title`, `description`, `heading`, `jsonLd`, `prerenderHtml`) theo locale.
- `prerenderHtml`:
  - Link nội bộ dùng `localizePath` (trang EN chỉ link `/en/...`; trang VI link không prefix).
  - Có thể thêm link chuyển ngôn ngữ `hreflang` trong `<head>` và `<link rel="alternate">`.
  - Không trộn tiếng Việt vào prerender trang EN (trừ tên thương hiệu "Image Tools", tên format).
- `buildSitemapXml()`:
  - Xuất đủ 2 locale: 29 URL × 2 = 58 URL.
  - `xmlns:xhtml="http://www.w3.org/1999/xhtml"`.
  - Mỗi `<url>` có `<loc>`, `<lastmod>`, và 3 `<xhtml:link rel="alternate" hreflang="vi|en|x-default" href="...">`.
  - Không gồm `/history` (noindex) hoặc URL redirect (`/utilities`, `/editor`).

Ví dụ một entry:

```xml
<url>
  <loc>https://image-tools.sonpt.dev/en/inpaint</loc>
  <lastmod>2026-12-29</lastmod>
  <xhtml:link rel="alternate" hreflang="vi" href="https://image-tools.sonpt.dev/inpaint"/>
  <xhtml:link rel="alternate" hreflang="en" href="https://image-tools.sonpt.dev/en/inpaint"/>
  <xhtml:link rel="alternate" hreflang="x-default" href="https://image-tools.sonpt.dev/inpaint"/>
</url>
```

#### HTML output & headers
- Rewrite `<html lang="vi|en">`.
- Rewrite title/description/robots/canonical/OG/Twitter/JSON-LD bằng nội dung locale.
- Thêm/rewrite 3 thẻ:
  - `<link rel="alternate" hreflang="vi" href="...">`
  - `<link rel="alternate" hreflang="en" href="...">`
  - `<link rel="alternate" hreflang="x-default" href="...">`
- `og:locale`: `vi_VN` / `en_US`; `og:locale:alternate` còn lại.
- Header canonical `Link: <...>; rel="canonical"` theo đúng origin production như hiện tại.
- Cache: response khác nhau theo URL nên không cần `Vary: Accept-Language`; nếu có `Vary` thì chỉ `Accept-Language` cho API message, không áp dụng cho HTML.
- Redirects:
  - `/vi/...` → 301 bỏ vi
  - `/en/editor` → có thể 200 canonical `/en/edit` (giống `/editor`) hoặc 301; thống nhất với bản vi
  - `/en/utilities` → 301 `/en/image-to-pdf`
  - trailing slash theo từng locale.

### 4.6 API & Worker messages

- Giữ nguyên `error` code (`FILE_TOO_LARGE`, `INVALID_PARAMS`, `LIMIT_REACHED`…) để client logic ổn định.
- Client `api.ts` thêm header `x-it-locale: currentLocale` (và `Accept-Language: vi|en` để tương thích proxy).
- Worker `localeFromRequest(c.req)` đọc `x-it-locale` → fallback `Accept-Language` → `vi`.
- Catalog `shared/i18n/messages/{vi,en}/api.ts` chứa message lỗi và warning; `limitMessage`, `ToolError`, response `message` dùng helper `apiT(locale, key, params)`.
- Với `warnings` trong `publicJob`/`transformImage`:
  - Trả kèm `warningCodes: string[]` (P1) song song `warnings` đã dịch; UI ưu tiên code nếu có.
  - `outFormat`/tên file kỹ thuật giữ nguyên.
- Lịch sử job (`/api/jobs`) không lưu locale; message lỗi/warning dịch theo request hiện tại.

### 4.7 Dữ liệu built-in & nội dung người dùng

| Loại | Cách xử lý |
| --- | --- |
| Tool definitions | Text trong catalog; cấu trúc/control giữ trong `tools.ts` |
| Template built-in | `name`, `category`, `description` dịch; text mẫu của trang dùng key theo locale khi tạo từ template; template ID giữ nguyên |
| User template / design `.itdesign` | Không dịch nội dung; metadata người dùng giữ nguyên |
| Recipe built-in | `name`, `description`, step labels dịch; ID và cấu trúc bước giữ nguyên |
| Resource SVG built-in | `name`, `category` dịch; SVG path giữ nguyên |
| Brand Kit mặc định | Không dịch (dữ liệu người dùng) |
| CSV mẫu / tiêu đề cột | Giữ nguyên dữ liệu người dùng; nếu có file mẫu UI thì dịch tên file mô tả |
| License page | Tên thư viện/model giữ nguyên; phần giải thích dịch; nội dung pháp lý EN cần review |
| Chữ trên ảnh do AI/tool tạo | Giữ ngôn ngữ mặc định của template/tool; không tự dịch chữ người dùng |

### 4.8 Định dạng & accessibility

- `formatNumber(locale, n)`, `formatDate(locale, ts)` dùng `Intl` (`vi-VN`, `en-US`); không tự viết lại công thức ngày.
- `formatBytes` dùng đơn vị kỹ thuật (`B`, `KB`, `MB`), dấu thập phân theo locale.
- `<html lang>` và `document.documentElement.lang` cập nhật theo locale; `aria-label`, `title`, `placeholder` đều dịch.
- Text nút tiếng Anh thường dài hơn tiếng Việt (~20–35%): test layout mobile/tablet cho các nút chính; cho phép `min-width: 0`, ellipsis/nowrap hợp lý; không để tràn inspector.
- Error/toast/status footer: message phải dịch cả chuỗi động (`Đã tạo ZIP 3 ảnh`, `Đang chuyển ảnh 1/5…`).

### 4.9 Agent Gemini

- System prompt/planner prompt theo locale: truyền `Respond in {language}` / prompt tiếng Anh cho `en`.
- Tool descriptions/user-facing labels trong `agent/tools.ts` lấy theo catalog; tool name/JSON schema giữ ổn định.
- Kết quả agent vẫn trả lời ngôn ngữ người dùng; nếu người dùng yêu cầu ngôn ngữ khác thì ưu tiên yêu cầu đó.
- Command Palette & ShortcutHelp: nhãn/hành động theo locale; tìm kiếm không dấu cho vi và không phân biệt hoa thường cho cả hai.

---

## 5. Lộ trình triển khai

### Phase 0 — Nền tảng i18n (không đổi UI đáng kể)
- Tạo `shared/i18n` (`config`, `translate`, catalog `vi` skeleton + `en` parity).
- `I18nProvider`, `useI18n`, `parseLocale/localizePath/switchLocalePath`.
- Cập nhật `App`, `ToolRoute`, `EditorProvider`, `Layout` sang basePath + locale; thêm `LanguageSwitch` (có thể ẩn sau feature flag ban đầu).
- Refactor `tools.ts` sang metadata key (chưa cần dịch hết panel ngay).
- Worker: parse `/en`, `resolveSeo` theo locale, hreflang, canonical, redirect `/vi`, `/en/utilities`, sitemap song ngữ, prerender localized (catalog SEO/tools).
- Test nền: route `/`, `/en`, chuyển ngôn ngữ giữ document, canonical/hreflang/sitemap, parity key.

**Điều kiện xong:** build + typecheck pass; trang chủ, Edit, Grid, Inpaint chạy ở cả 2 locale với catalog skeleton; SEO Worker đúng.

### Phase 1 — Public surface & SEO
- Dịch: Layout, rail, topbar, footer, Home, CommandPalette, ShortcutHelp, StatusFooter, DownloadButton, dialogs dùng chung, error/toast chung.
- Dịch toàn bộ tool metadata (title/short/blurb/note/controls labels/options).
- Dịch Privacy, Licenses (EN review kỹ); cập nhật `web/src/seo.ts` + `src/seo.ts`; sitemap/hreflang; prerender EN.
- API error/warning messages theo `x-it-locale`; test English API.
- Ẩn/loại bỏ mọi chuỗi tiếng Việt hardcode trong shell/Home bằng check CI.

### Phase 2 — Core tools (nhóm cơ bản + tiện ích)
- Dịch các panel: Target KB, Adjust, Canvas, Canvas Size, Crop, Grid, Collage, PDF, OCR, Icon, Batch, Blur/Redact/Inpaint/ReplaceBg/Portrait/Retouch/Clone (nhóm client).
- Dịch EditorPage (tool server: compress/convert/resize/id-photo/product-photo/remove-bg/upscale/trim…).
- Dịch LayerDock, InspectorExtras, PageBar, DesignDrawer, các modal: QR, GenFill, Design file.
- Template/resource/recipe metadata + chữ mẫu template EN; kiểm tra overflow layout mobile/tablet.

### Phase 3 — Compose/Edit chuyên sâu + Agent + pháp lý
- Tách namespace và dịch `ComposePanel.tsx` (312 literal), `AdjustPanel`, `LayerDock` phần nâng cao, `lib/templates.ts`, `lib/resources.ts`, `agent/tools.ts`, `agent/loop.ts`, `AgentPanel`, provider errors.
- Dịch toàn bộ notification/status động còn lại; JSON-LD/FAQ EN; sample CSV/template nếu có.
- Rà soát `Intl` format, plural EN, accessible labels, alt text; kiểm tra agent trả lời tiếng Anh đúng ngữ cảnh.
- Chạy toàn bộ bộ Playwright hiện có ở `BASE_URL` với locale `vi` (mặc định) và bổ sung test `en`.

### Phase 4 — QA, performance & phát hành
- Quét chuỗi Việt còn sót trong locale EN; review ngôn ngữ tự nhiên (không dịch máy thô).
- Đo bundle: đảm bảo catalog EN là chunk lazy, không làm tăng initial bundle quá ngưỡng (ví dụ ≤ +5–8KB gzip cho `vi` mặc định; EN load khi cần).
- GSC: deploy, gửi lại sitemap có hreflang; kiểm tra URL Inspection `/en/...` và `/...`; xác nhận canonical/hreflang; theo dõi lỗi mềm.
- Cập nhật README/V2-STATUS, hướng dẫn thêm key & ngôn ngữ mới.

### Ước lượng sơ bộ
- Phase 0: ~1–2 ngày.
- Phase 1: ~2–3 ngày (nhiều file nhưng chuỗi ngắn, có thể tách namespace).
- Phase 2: ~4–6 ngày (nhiều panel; ưu tiên theo tần suất dùng).
- Phase 3: ~3–4 ngày (ComposePanel/agent nặng nhất).
- Phase 4: ~2 ngày (QA + SEO).
- Tổng: ~12–17 ngày làm việc một người; có thể song song hóa theo namespace/panel.

---

## 6. Kiểm thử & tiêu chí nghiệm thu

### 6.1 Test mới
- `web/scripts/check-i18n.mjs`:
  1. `/` mặc định tiếng Việt; `/en` tiếng Anh; topbar/rail/Home/tool title đúng ngôn ngữ.
  2. Chuyển `VI → EN → VI` ở `/edit`, `/inpaint`, `/grid-split`: URL đổi đúng, không mất ảnh/layer/undo đang có, `localStorage.it_locale` lưu đúng.
  3. Deep link `/en/inpaint`, `/en/edit`, `/en/privacy`, `/en/licenses`: app render đúng, `document.documentElement.lang="en"`, title/canonical/OG EN.
  4. Không còn chuỗi Việt trong các bề mặt chính khi EN (allowlist: tên thương hiệu, tên file/format, nội dung người dùng, license names).
  5. Số/ngày/plural EN `1 image` vs `3 images`; `formatBytes` hiển thị đúng.
  6. Template built-in chèn ở EN có text mẫu tiếng Anh; document đã lưu ở VI không bị đổi khi mở ở EN.
- `web/scripts/check-seo-i18n.mjs` (hoặc Node test chạy `wrangler dev`):
  - `/sitemap.xml` có đủ 2 locale, `xhtml:link` vi/en/x-default đúng cặp, không có URL redirect.
  - HTML `/inpaint` và `/en/inpaint`: title/description/canonical/`html lang`/hreflang/JSON-LD/prerender localized.
  - `/vi/inpaint` 301 `/inpaint`; `/en/utilities` 301 `/en/image-to-pdf`; `/en/inpaint/` 301 `/en/inpaint`.
  - API `POST /api/jobs` với `x-it-locale: en` trả message tiếng Anh; `vi` giữ tiếng Việt.
- `node scripts/check-i18n-parity.mjs`:
  - So khớp key vi/en theo namespace; fail nếu thiếu/thừa; fail nếu placeholder `{...}` lệch nhau.
  - Quét source code tìm ký tự tiếng Việt ngoài `shared/i18n` và test allowlist.
- Chạy lại bộ test hiện có (tối thiểu các check chính: `check-unified`, `check-download`, `check-v25-*`, `check-v26-*`, `check-number-inputs`, `check-grid-split`, `check-mobile`, `check-adjustments-style`…) ở locale `vi`; bổ sung biến thể EN cho các luồng chính.

### 6.2 Tiêu chí nghiệm thu
- [ ] Tất cả URL công khai có bản `/en/...` tương ứng, canonical/hreflang đúng, sitemap song ngữ hợp lệ.
- [ ] Chuyển ngôn ngữ không reload mất trạng thái; không ảnh hưởng IndexedDB/document v2.3–v2.6.
- [ ] Không còn literal tiếng Việt hardcode trong UI EN (trừ allowlist đã định nghĩa).
- [ ] Không có missing key/placeholder mismatch khi build.
- [ ] Layout mobile/tablet/desktop không tràn ngang ở cả 2 ngôn ngữ.
- [ ] API errors/warnings/limit messages trả đúng ngôn ngữ theo request.
- [ ] `npm run typecheck` + `npm --prefix web run build` pass; initial bundle không tăng quá ngưỡng định trước; catalog EN lazy load.
- [ ] Privacy/Ngôn ngữ pháp lý EN được review; không dịch sai điều khoản/giấy phép.

---

## 7. Rủi ro & biện pháp

| Rủi ro | Mức độ | Biện pháp |
| --- | --- | --- |
| ~2.287 chuỗi, dễ sót khi dịch thủ công | Cao | Catalog typed + `satisfies`, script parity, quét ký tự Việt trong CI, chia phase theo namespace |
| Nút/label tiếng Anh dài gây tràn layout mobile | Trung bình | Test responsive EN; dùng `min-width:0`, `text-overflow`, cho phép wrap; ưu tiên nhãn ngắn |
| Template EN chữ dài hơn làm lệch layout/auto-fit | Trung bình | Dùng key `template.*` cho sample text; kiểm tra template thumbnails/render ở EN; giữ template ID |
| Trùng nội dung SEO vi/en hoặc hreflang sai | Cao | Canonical self, alternate reciprocal, x-default vi; test Worker HTML + sitemap; không redirect theo Accept-Language |
| Cache/CDN trả nhầm ngôn ngữ | Trung bình | Locale nằm trong URL; không `Vary: Accept-Language` cho HTML; test `/en` với cookie/locale khác nhau |
| Bundle phình do 2 catalog | Trung bình | Lazy-load EN; tách namespace; đo bundle; chỉ server import subset SEO/API |
| Dịch máy làm sai thuật ngữ kỹ thuật | Trung bình | Glossary thuật ngữ (Layer, Mask, Clone Stamp, LUT, Batch Recipe…); review thủ công Phase 4 |
| Agent trả lời sai ngôn ngữ / tool description lộ tiếng Việt | Trung bình | System prompt theo locale; test mock Gemini yêu cầu EN; tool labels localized |
| Pháp lý EN thiếu chính xác | Trung bình | Review kỹ Privacy/Licenses trước khi index; giữ nguyên license names/links |
| Người dùng quen URL cũ | Thấp | Giữ nguyên URL VI; `/vi/*` chuyển hướng; `/en` mới hoàn toàn; switcher dễ thấy |

---

## 8. Việc cần chốt trước khi triển khai

1. Xác nhận **VI mặc định không prefix, EN tiền tố `/en`** (khuyến nghị) hay dùng `/vi` + `/en`?
2. Có giữ nguyên slug tiếng Anh dùng chung (`/en/inpaint`, `/en/grid-split`) hay muốn slug riêng bản địa hóa ở phase sau?
3. Có cần hiển thị gợi ý chuyển sang EN khi trình duyệt là tiếng Anh (không auto-redirect) hay chỉ dùng nút chuyển?
4. Phase v2.7 có bao gồm dịch toàn bộ **Agent Gemini** và **template/resource/recipe built-in** ngay, hay tách thành v2.7.1 sau khi xong UI + SEO?
5. Chất lượng bản dịch EN: dùng nội bộ/AI hỗ trợ rồi review thủ công, hay chờ dịch giả chuyên ngành trước khi index `/en`?
6. Ngưỡng bundle tối đa cho initial load sau khi thêm i18n (đề xuất: catalog EN lazy; không tăng initial gzip quá ~8KB).
