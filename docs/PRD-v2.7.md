# PRD v2.7 — Đa ngôn ngữ en/vi (i18n)

**Trạng thái:** **Đã triển khai & deploy Phase 0–4** (30/12/2026 — Cloudflare Version ID `71528fde-a443-4bdf-bd2c-e07c63935a9f`): nền tảng i18n modular (2.344 key EN/VI parity), URL EN mặc định + `/vi`, lazy-load catalog `vi` (chunk riêng ~33.8 KB gzip), toàn bộ shell/panel/ComposePanel/LayerDock/DesignDrawer/Gemini Agent/built-in templates-resources-recipes-licenses/API messages/SEO song ngữ, rail đã giữ đúng thứ tự 11 nút. Còn lại các hạng mục thủ công: review câu chữ EN & gửi lại sitemap GSC.  
**Ngày:** 29/12/2026  
**Liên quan:** [`V2-STATUS.md`](V2-STATUS.md) · [`PRD-v2.6.md`](PRD-v2.6.md) · [`PRD-v2.5.md`](PRD-v2.5.md)

---

## 0. Quyết định đã chốt

1. **Mặc định là tiếng Anh ở URL gốc** (`/`, `/edit`, `/inpaint`…); **tiếng Việt thêm prefix `/vi`** (`/vi`, `/vi/edit`, `/vi/inpaint`…).
2. **Không** gợi ý/auto-redirect theo ngôn ngữ trình duyệt hay `localStorage`; ngôn ngữ chỉ xác định từ URL, người dùng đổi bằng nút chuyển ngôn ngữ.
3. **Bao gồm trong v2.7**: dịch toàn bộ UI, SEO, API, **Agent Gemini**, **template/resource/recipe built-in**, pháp lý (Privacy/Licenses).
4. Bản tiếng Anh phải được **review thủ công trước khi phát hành/index**; code hiện tại là tiếng Việt nên v2.7 lấy chuỗi hiện có làm bản VI và dịch toàn bộ ~2.287 chuỗi sang EN làm mặc định.

---

## 1. Mục tiêu & phạm vi

Image Tools v2.7 bổ sung **đa ngôn ngữ English / Tiếng Việt** cho toàn bộ ứng dụng, giữ nguyên các nguyên tắc hiện tại:

- **Client-first**: đổi ngôn ngữ không gọi Worker, không tải lại ảnh, không mất document/layer/undo.
- **Không đổi schema dữ liệu**: giữ nguyên `PendingFile`, IndexedDB (`image-tools`, `image-tools-blobs`, `image-tools-library`, `image-tools-recipes`), Blob Store, document v2.3–v2.6.
- **English là mặc định**: URL gốc `/` phục vụ tiếng Anh, đồng thời là `x-default`; tiếng Việt là bản địa hoá đầy đủ tại `/vi/...`.
- **SEO đa ngôn ngữ đúng chuẩn**: canonical riêng, `hreflang` en/vi/x-default, sitemap song ngữ, HTML render sẵn nội dung theo ngôn ngữ.
- **Không dịch nội dung người dùng**: tên file, tên layer, nội dung chữ người dùng nhập, dữ liệu CSV, tên preset người dùng tạo giữ nguyên.

### Ngoài phạm vi v2.7
- Không hỗ trợ ngôn ngữ thứ 3 (ja, ko, zh…) trong phase này; kiến trúc phải sẵn sàng thêm `Locale` mới sau này.
- Không đổi slug URL theo từng ngôn ngữ (ví dụ `/vi/inpaint` giữ nguyên `inpaint`, không đổi thành `/vi/xoa-vat-the`).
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

Vì code hiện tại là tiếng Việt, khi chuyển mặc định sang EN cần:
- **Dịch mới toàn bộ ~2.287 chuỗi sang tiếng Anh** (bản mặc định, phải review thủ công).
- **Bản tiếng Việt** kế thừa/cấu trúc lại chuỗi hiện có trong catalog `vi` (không mất nội dung cũ).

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
- Đây là nền tảng tốt để nhân bản theo locale mà không phải làm lại từ đầu.

### 2.3 Ảnh hưởng URL hiện tại (quan trọng)

Hiện tại toàn bộ URL gốc đang là tiếng Việt và đã/đang được Google index. Sau v2.7:
- URL gốc `/...` sẽ phục vụ **tiếng Anh** (canonical EN, `x-default`).
- URL tiếng Việt chuyển sang `/vi/...` (canonical VI).
- **Không redirect `/...` sang `/vi/...`** vì `/...` là bản English chính thức; người dùng/backlink cũ vào URL gốc sẽ thấy bản English và có nút chuyển sang `/vi/...`.
- Cần cập nhật internal link, sitemap, hreflang; gửi lại sitemap GSC và theo dõi chuyển đổi index cho cả 2 bản sau khi deploy.

---

## 3. Quyết định thiết kế chính

| # | Hạng mục | Quyết định |
| --- | --- | --- |
| D1 | URL tiếng Anh (mặc định) | Không prefix: `/`, `/edit`, `/inpaint`, `/privacy`… |
| D2 | URL tiếng Việt | Prefix `/vi`: `/vi`, `/vi/edit`, `/vi/inpaint`, `/vi/privacy`… |
| D3 | Slug | Dùng chung slug cho cả 2 ngôn ngữ |
| D4 | Canonical | Mỗi URL tự canonical chính nó; `hreflang="en"` trỏ bản không prefix, `hreflang="vi"` trỏ `/vi/...`, `x-default` trỏ bản English không prefix |
| D5 | Nguồn ngôn ngữ | Chỉ xác định từ **URL**; không dùng cookie/`Accept-Language`/`localStorage` để thay đổi HTML hay redirect |
| D6 | `/en/...` | `301` bỏ prefix `/en` về URL English không prefix (`/en/inpaint` → `/inpaint`; `/en` → `/`) |
| D7 | Chuyển ngôn ngữ | Chỉ bằng nút chuyển ngôn ngữ; không gợi ý theo trình duyệt, không auto-redirect, không cần lưu `it_locale` để điều hướng |
| D8 | Thư viện | Module i18n nội bộ nhẹ (`shared/i18n`) + React context; không thêm dependency nặng |
| D9 | Kiểu dữ liệu message | Catalog TS theo namespace; `en` là schema gốc (default), `vi` bắt buộc `satisfies typeof en` để bảo đảm đủ key lúc compile |
| D10 | Tải catalog | `en` load mặc định (static); `vi` lazy-load khi URL bắt đầu `/vi` (giảm bundle ban đầu cho mặc định) |
| D11 | API message | Giữ `error` code ổn định; client gửi `x-it-locale`; Worker trả `message` theo locale, fallback `en` |
| D12 | Nội dung built-in | Template/recipe/resource lưu ID ổn định; metadata dịch theo locale; chữ mẫu trong template dịch lúc chèn (không sửa document cũ); EN là bản mặc định, VI là bản dịch |
| D13 | Định dạng dữ liệu | Dùng `Intl.NumberFormat` / `Intl.DateTimeFormat` / `Intl.PluralRules` (`en-US` mặc định, `vi-VN` cho `/vi`); file size/format kỹ thuật giữ đơn vị chuẩn |
| D14 | Không tự dịch nội dung người dùng | Layer name, text overlay, file name, CSV data, preset tên người dùng giữ nguyên |

### 3.1 Bảng URL & canonical

| Trang | English (mặc định) | Tiếng Việt (`/vi`) | Ghi chú |
| --- | --- | --- | --- |
| Trang chủ | `/` | `/vi` | canonical tương ứng; `x-default` = `/` |
| Studio Edit | `/edit` | `/vi/edit` | `/editor` → canonical `/edit`; `/vi/editor` → canonical `/vi/edit` |
| Tool | `/inpaint` | `/vi/inpaint` | giữ nguyên slug |
| Tiện ích PDF | `/image-to-pdf` | `/vi/image-to-pdf` | `/utilities` 301 `/image-to-pdf`; `/vi/utilities` 301 `/vi/image-to-pdf` |
| Chính sách dữ liệu | `/privacy` | `/vi/privacy` | |
| Giấy phép | `/licenses` | `/vi/licenses` | |
| Lịch sử | `/history` | `/vi/history` | `noindex, follow` cả 2 bản |
| Legacy `/en/...` | 301 bỏ `/en` | — | `/en/inpaint` → `/inpaint`, `/en` → `/` |
| Trailing slash | `/inpaint/` → 301 `/inpaint` | `/vi/inpaint/` → 301 `/vi/inpaint` | giữ query string |

> Ngôn ngữ không phụ thuộc `Accept-Language`, `navigator.language`, cookie hay `localStorage`; URL là nguồn chân lý duy nhất.

---

## 4. Kiến trúc kỹ thuật

### 4.1 Cấu trúc thư mục

```text
shared/
  i18n/
    config.ts                 # LOCALES, DEFAULT_LOCALE="en", Locale, parse/localize/switch helpers
    translate.ts              # getValue, interpolate, plural, format helpers
    messages/
      en/                     # schema gốc / default locale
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
      vi/
        ... (cùng cấu trúc, `satisfies typeof en`)
        index.ts

src/
  seo.ts                      # dùng shared/i18n messages/seo + tools meta; default EN, nhánh VI cho /vi
  i18n.ts                     # locale cho Worker/API
  index.ts                    # canonical/hreflang/prerender/sitemap theo locale; redirect /en, /vi...

web/src/
  i18n/
    I18nProvider.tsx          # locale từ URL, load catalog en/vi, t(), format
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
// shared/i18n/messages/en/tools.ts (nguồn mặc định)
export const toolsMessages = {
  inpaint: {
    title: "Remove Unwanted Objects from Photos with AI",
    short: "Object Removal",
    blurb: "Brush over what to remove and AI fills the area with matching surroundings.",
    note: "Experimental: MI-GAN runs in your browser and downloads ~27MB on first use.",
  },
  // ...
};

// shared/i18n/messages/vi/tools.ts
import type { toolsMessages as enTools } from "../en/tools";
export const toolsMessages = {
  inpaint: {
    title: "Xoá vật thể thừa trong ảnh (AI)",
    short: "Xoá vật thể",
    blurb: "Tô vùng cần xoá, AI lấp đầy bằng nội dung xung quanh.",
    note: "Thử nghiệm: model MI-GAN chạy trong trình duyệt, cần tải ~27MB lần đầu.",
  },
} satisfies typeof enTools;
```

Quy ước:
- Key dạng `namespace.entity.field`, không chứa câu tiếng Việt/tiếng Anh.
- Biến nội suy dùng `{name}`, `{count}`, `{maxMb}`.
- Số ít/nhiều dùng key `one`/`other` + `Intl.PluralRules` (EN & VI).
- Không lưu HTML trong message; câu có nhấn mạnh/link dùng component `RichText` hoặc chia đoạn, tránh `dangerouslySetInnerHTML` (riêng prerender phía Worker tự escape HTML).
- Thiếu key: test fail CI; runtime fallback về `en` và cảnh báo console ở dev.

API i18n tối thiểu:

```ts
type Locale = "en" | "vi";
const LOCALES = ["en", "vi"] as const;
const DEFAULT_LOCALE: Locale = "en";

t(locale, "tools.inpaint.title"): string
t(locale, "download.allCount", { count: 3 }): string
formatNumber(locale, value, options?): string
formatDate(locale, timestamp, options?): string
```

### 4.3 URL helpers (dùng chung client + Worker)

```ts
parseLocale(pathname): { locale: Locale; basePath: string; hadLocalePrefix: boolean }
localizePath(basePath, locale): string        // "/inpaint" + "vi" → "/vi/inpaint"; "en" → "/inpaint"
switchLocalePath(pathname, nextLocale): string
canonicalPathForTool(toolPath, locale): string
toLocalePath("/edit", "en") // "/edit"
toLocalePath("/edit", "vi") // "/vi/edit"
```

Quy tắc:
- `parseLocale("/")` → `{ locale:"en", basePath:"/" }`
- `parseLocale("/vi")` → `{ locale:"vi", basePath:"/" }`
- `parseLocale("/vi/inpaint")` → `{ locale:"vi", basePath:"/inpaint" }`
- `parseLocale("/inpaint")` → `{ locale:"en", basePath:"/inpaint" }`
- `/en` và `/en/*` là prefix legacy của English: Worker 301 về URL không prefix; client nếu gặp sẽ điều hướng thay thế.
- Không nhận diện `/english` là prefix (chỉ segment chính xác `/vi`; `/en` chỉ để redirect).

### 4.4 React app

#### Provider & lazy catalog
- `App` bọc ngoài bởi `I18nProvider`; locale lấy từ `useLocation().pathname`.
- `en` là catalog mặc định trong bundle chính; `vi` nạp bằng dynamic `import()` khi phát hiện prefix `/vi`. Trong lúc nạp, hiển thị shell tối/skeleton ngắn hoặc chờ trước khi render UI để tránh nháy chữ English trên trang Vietnamese.
- `I18nProvider` cung cấp: `{ locale, t, formatNumber, formatDate, formatBytes, path, switchLocale }`.
- `usePageMeta(locale)` cập nhật `document.title`, description, canonical, OG, robots, `<html lang>`, `og:locale`.
- `web/index.html` mặc định `lang="en"`, title/description mặc định tiếng Anh (khớp bản `/`).

#### Routing
- Không nhân đôi code route: định nghĩa helper `localizedRoutes(locale)` hoặc trong `App` dùng hai nhánh route (`/` cho EN và `/vi/*` cho VI) trỏ cùng component.
- `ToolRoute` và `EditorProvider` phải dùng **basePath** (đã bỏ prefix locale) để gọi `toolByPath`; khi `openTool(id)` điều hướng phải bọc `toLocalePath(tool.path, locale)`.
- `window.location.pathname` vẫn giữ `/vi/...` cho bản VI; mọi canonical/client meta dùng path locale tương ứng.

#### Language switcher
- Vị trí: topbar cạnh quota/command palette; dạng nút nhỏ `EN | VI` hoặc menu `🌐 English / Tiếng Việt`.
- Hành vi:
  1. Tính base path hiện tại (ví dụ `/inpaint` ↔ `/vi/inpaint`, `/edit` ↔ `/vi/edit`).
  2. `navigate(switchLocalePath(location.pathname, next), { replace: false })`, giữ query/hash.
  3. Không reload trang, không mất document/layer/undo/filmstrip; chỉ đổi URL + text UI.
  4. Không auto-redirect, không gợi ý theo ngôn ngữ trình duyệt; không lưu `localStorage` để điều hướng.
  5. Ở `/edit` ↔ `/vi/edit`; nếu đang ở `/editor` thì chuyển `/vi/editor` (hoặc base path tương ứng), canonical vẫn `/edit` / `/vi/edit`.
  6. Cập nhật `<html lang="en|vi">` và `document.title` ngay khi đổi.

#### Tools definitions
- Tách `web/src/tools.ts` thành:
  - `ToolDef` cấu trúc: `id`, `path`, `group`, `clientPage`, `hidden`, `badge`, `controls` (kind/name/min/max/step/default; text lấy từ catalog).
  - `getToolText(locale, toolId)` hoặc hook `useTools()` trả bản đã dịch; giữ helper `toolByPath`, `isEditorPath`, `toolsByGroup`.
- Các component không phải React (ví dụ helper tạo prompt, `batch-runner`, `recipes`) nhận `locale` hoặc `t` từ caller.
- `normalizeSearch`: với `vi` giữ bỏ dấu; với `en` lowercase + bỏ dấu câu; có thể hỗ trợ thêm alias tiếng Việt không dấu để người dùng quen.

### 4.5 Worker / SEO

#### `src/seo.ts` theo locale
- `resolveSeo(pathname)` → parse locale từ path; mặc định EN; nhánh VI cho `/vi/...`; tra catalog `shared/i18n/messages/{locale}/seo.ts` + tool metadata.
- Mọi field (`title`, `description`, `heading`, `jsonLd`, `prerenderHtml`) theo locale.
- `prerenderHtml`:
  - Link nội bộ dùng `localizePath` (trang EN chỉ link không prefix; trang VI chỉ link `/vi/...`).
  - Có `<link rel="alternate" hreflang="...">` trong `<head>`.
  - Không trộn tiếng Việt vào prerender trang EN và ngược lại (trừ tên thương hiệu "Image Tools", tên format, license names).
- `buildSitemapXml()`:
  - Xuất đủ 2 locale: 29 URL × 2 = 58 URL.
  - `xmlns:xhtml="http://www.w3.org/1999/xhtml"`.
  - Mỗi `<url>` có `<loc>`, `<lastmod>`, và 3 `<xhtml:link rel="alternate" hreflang="en|vi|x-default" href="...">`.
  - Không gồm `/history` (noindex) hoặc URL redirect (`/utilities`, `/editor`, `/en/...`).

Ví dụ một cặp entry:

```xml
<url>
  <loc>https://image-tools.sonpt.dev/inpaint</loc>
  <lastmod>2026-12-29</lastmod>
  <xhtml:link rel="alternate" hreflang="en" href="https://image-tools.sonpt.dev/inpaint"/>
  <xhtml:link rel="alternate" hreflang="vi" href="https://image-tools.sonpt.dev/vi/inpaint"/>
  <xhtml:link rel="alternate" hreflang="x-default" href="https://image-tools.sonpt.dev/inpaint"/>
</url>
<url>
  <loc>https://image-tools.sonpt.dev/vi/inpaint</loc>
  <lastmod>2026-12-29</lastmod>
  <xhtml:link rel="alternate" hreflang="en" href="https://image-tools.sonpt.dev/inpaint"/>
  <xhtml:link rel="alternate" hreflang="vi" href="https://image-tools.sonpt.dev/vi/inpaint"/>
  <xhtml:link rel="alternate" hreflang="x-default" href="https://image-tools.sonpt.dev/inpaint"/>
</url>
```

#### HTML output & headers
- Rewrite `<html lang="en|vi">` (mặc định `en`).
- Rewrite title/description/robots/canonical/OG/Twitter/JSON-LD bằng nội dung locale.
- Thêm/rewrite 3 thẻ:
  - `<link rel="alternate" hreflang="en" href="...">`
  - `<link rel="alternate" hreflang="vi" href="...">`
  - `<link rel="alternate" hreflang="x-default" href="...">` (English)
- `og:locale`: `en_US` mặc định / `vi_VN`; `og:locale:alternate` còn lại.
- Header canonical `Link: <...>; rel="canonical"` theo đúng origin production.
- Cache: response khác nhau theo URL nên không cần `Vary: Accept-Language`; không dùng `Accept-Language` cho HTML.
- Redirects:
  - `/en` → 301 `/`; `/en/*` → 301 bỏ `/en` (giữ query, bỏ trailing slash nếu có).
  - `/vi/utilities` → 301 `/vi/image-to-pdf`; `/utilities` → 301 `/image-to-pdf`.
  - `/vi/editor` → 200 canonical `/vi/edit` (giống `/editor` → canonical `/edit`) hoặc 301 thống nhất một kiểu với bản EN.
  - Trailing slash theo từng locale.

### 4.6 API & Worker messages

- Giữ nguyên `error` code (`FILE_TOO_LARGE`, `INVALID_PARAMS`, `LIMIT_REACHED`…) để client logic ổn định.
- Client `api.ts` thêm header `x-it-locale: currentLocale` (và `Accept-Language: en|vi` để tương thích proxy).
- Worker `localeFromRequest(c.req)` đọc `x-it-locale` → fallback `Accept-Language` → **`en`**.
- Catalog `shared/i18n/messages/{en,vi}/api.ts` chứa message lỗi và warning; `limitMessage`, `ToolError`, response `message` dùng helper `apiT(locale, key, params)`.
- Với `warnings` trong `publicJob`/`transformImage`:
  - Trả kèm `warningCodes: string[]` (P1) song song `warnings` đã dịch; UI ưu tiên code nếu có.
  - `outFormat`/tên file kỹ thuật giữ nguyên.
- Lịch sử job (`/api/jobs`) không lưu locale; message lỗi/warning dịch theo request hiện tại.
- API response mặc định tiếng Anh khi không có header locale.

### 4.7 Dữ liệu built-in & nội dung người dùng

| Loại | Cách xử lý |
| --- | --- |
| Tool definitions | Text trong catalog EN (nguồn) + VI; cấu trúc/control giữ trong `tools.ts` |
| Template built-in | `name`, `category`, `description` dịch; text mẫu của trang dùng key theo locale khi tạo từ template; template ID giữ nguyên; EN mặc định, VI bản dịch |
| User template / design `.itdesign` | Không dịch nội dung; metadata người dùng giữ nguyên |
| Recipe built-in | `name`, `description`, step labels dịch EN/VI; ID và cấu trúc bước giữ nguyên |
| Resource SVG built-in | `name`, `category` dịch EN/VI; SVG path giữ nguyên |
| Brand Kit mặc định | Không dịch (dữ liệu người dùng) |
| CSV mẫu / tiêu đề cột | Giữ nguyên dữ liệu người dùng; nếu có file mẫu UI thì dịch tên file mô tả; sample placeholders EN/VI theo locale |
| License page | Tên thư viện/model giữ nguyên; phần giải thích dịch EN/VI; nội dung pháp lý EN cần review trước khi phát hành |
| Chữ trên ảnh do AI/tool tạo | Giữ ngôn ngữ mặc định của template/tool; không tự dịch chữ người dùng |

### 4.8 Định dạng & accessibility

- `formatNumber(locale, n)`, `formatDate(locale, ts)` dùng `Intl` (`en-US` mặc định, `vi-VN` cho `/vi`); không tự viết lại công thức ngày.
- `formatBytes` dùng đơn vị kỹ thuật (`B`, `KB`, `MB`), dấu thập phân theo locale.
- `<html lang>` và `document.documentElement.lang` cập nhật theo locale (`en` mặc định, `vi` cho `/vi`).
- `aria-label`, `title`, `placeholder` đều dịch.
- Text nút tiếng Anh thường dài hơn tiếng Việt (~20–35%): test layout mobile/tablet cho các nút chính; cho phép `min-width: 0`, ellipsis/nowrap hợp lý; không để tràn inspector. Bản VI cũng cần kiểm tra lại sau khi tách chuỗi.
- Error/toast/status footer: message phải dịch cả chuỗi động (`Created ZIP with 3 images`, `Converting image 1/5…`; bản VI tương ứng).

### 4.9 Agent Gemini

- System prompt/planner prompt theo locale: mặc định English; `/vi` dùng prompt tiếng Việt (hoặc prompt tiếng Anh kèm chỉ thị trả lời bằng tiếng Việt — chốt theo chất lượng thực tế khi test).
- Tool descriptions/user-facing labels trong `agent/tools.ts` lấy theo catalog EN/VI; tool name/JSON schema giữ ổn định.
- Kết quả agent trả lời theo ngôn ngữ UI hiện tại; nếu người dùng yêu cầu ngôn ngữ khác trong prompt thì ưu tiên yêu cầu đó.
- Command Palette & ShortcutHelp: nhãn/hành động theo locale; tìm kiếm không dấu cho VI và không phân biệt hoa thường cho cả hai.
- Toàn bộ Agent Gemini + template/resource/recipe built-in **nằm trong scope v2.7** (không tách sang v2.7.1).

---

## 5. Lộ trình triển khai

> Lưu ý: code hiện tại là tiếng Việt. Khi triển khai, việc dịch **EN** (bản mặc định) là khối lượng chính; bản **VI** tái sử dụng chuỗi hiện có, chuẩn hoá lại theo key. Cả 2 bản đều phải review thủ công trước khi phát hành/index.

### Phase 0 — Nền tảng i18n (không đổi UI đáng kể)
- Tạo `shared/i18n` (`config` với `DEFAULT_LOCALE="en"`, `translate`, catalog `en` skeleton + `vi` parity `satisfies`).
- `I18nProvider`, `useI18n`, `parseLocale/localizePath/switchLocalePath` (`en` root, `vi` prefix, `/en` redirect).
- Cập nhật `App`, `ToolRoute`, `EditorProvider`, `Layout` sang basePath + locale; thêm `LanguageSwitch` (có thể ẩn sau feature flag ban đầu).
- Refactor `tools.ts` sang metadata key (chưa cần dịch hết panel ngay).
- Worker: parse `/vi`, mặc định EN, `resolveSeo` theo locale, hreflang, canonical, redirect `/en`, `/vi/utilities`, sitemap song ngữ, prerender localized (catalog SEO/tools); đổi `web/index.html` default `lang="en"` + meta EN.
- Test nền: route `/` (EN), `/vi` (VI), `/en` → 301, chuyển ngôn ngữ giữ document, canonical/hreflang/sitemap, parity key.

**Điều kiện xong:** build + typecheck pass; trang chủ, Edit, Grid, Inpaint chạy ở cả 2 locale với catalog skeleton; SEO Worker đúng.

### Phase 1 — Public surface & SEO
- Dịch EN (và hoàn thiện VI): Layout, rail, topbar, footer, Home, CommandPalette, ShortcutHelp, StatusFooter, DownloadButton, dialogs dùng chung, error/toast chung.
- Dịch toàn bộ tool metadata (title/short/blurb/note/controls labels/options) EN + VI.
- Dịch Privacy, Licenses (EN review kỹ, VI review lại); cập nhật `web/src/seo.ts` + `src/seo.ts`; sitemap/hreflang; prerender EN mặc định + VI `/vi`.
- API error/warning messages theo `x-it-locale`, fallback EN; test API EN/VI.
- Loại bỏ chuỗi tiếng Việt hardcode trong shell/Home bằng check CI (bản EN không còn tiếng Việt).

### Phase 2 — Core tools (nhóm cơ bản + tiện ích)
- Dịch các panel: Target KB, Adjust, Canvas, Canvas Size, Crop, Grid, Collage, PDF, OCR, Icon, Batch, Blur/Redact/Inpaint/ReplaceBg/Portrait/Retouch/Clone (nhóm client).
- Dịch EditorPage (tool server: compress/convert/resize/id-photo/product-photo/remove-bg/upscale/trim…).
- Dịch LayerDock, InspectorExtras, PageBar, DesignDrawer, các modal: QR, GenFill, Design file.
- Template/resource/recipe metadata + chữ mẫu template EN/VI; kiểm tra overflow layout mobile/tablet.

### Phase 3 — Compose/Edit chuyên sâu + Agent + dữ liệu built-in
- Tách namespace và dịch `ComposePanel.tsx` (312 literal), `AdjustPanel`, `LayerDock` phần nâng cao, `lib/templates.ts`, `lib/resources.ts`, `agent/tools.ts`, `agent/loop.ts`, `AgentPanel`, provider errors.
- **Trong scope v2.7**: dịch toàn bộ Agent Gemini, template/resource/recipe built-in EN + VI, sample text, sample placeholders/CSV; không tách v2.7.1.
- Dịch toàn bộ notification/status động còn lại; JSON-LD/FAQ EN/VI.
- Rà soát `Intl` format, plural EN/VI, accessible labels, alt text; kiểm tra agent trả lời đúng ngôn ngữ.
- Chạy toàn bộ bộ Playwright hiện có ở locale mặc định EN và bổ sung test `/vi`.

### Phase 4 — QA, performance & phát hành
- Quét chuỗi Việt còn sót trong locale EN và chuỗi Anh chưa dịch trong `/vi`; review ngôn ngữ tự nhiên (không dịch máy thô).
- Review thủ công toàn bộ bản EN trước khi phát hành/index (yêu cầu đã chốt).
- Đo bundle: `en` mặc định trong bundle chính; `vi` lazy-load; không tăng initial bundle quá ngưỡng (ví dụ ≤ +5–8KB gzip so với hiện tại cho default EN; VI load khi cần).
- GSC: deploy, gửi lại sitemap có hreflang (cả EN root và VI `/vi`); kiểm tra URL Inspection cả 2 bản; xác nhận canonical/hreflang; theo dõi index cho URL gốc chuyển sang EN và URL `/vi` mới.
- Cập nhật README/V2-STATUS, hướng dẫn thêm key & ngôn ngữ mới.

### Ước lượng sơ bộ
- Phase 0: ~1–2 ngày.
- Phase 1: ~2–3 ngày (nhiều file nhưng chuỗi ngắn, có thể tách namespace; gồm dịch EN + rà VI).
- Phase 2: ~4–6 ngày (nhiều panel; ưu tiên theo tần suất dùng).
- Phase 3: ~3–4 ngày (ComposePanel/agent/template nặng nhất).
- Phase 4: ~2 ngày (QA + bundle + SEO migration).
- Tổng: ~12–17 ngày làm việc một người; có thể song song hóa theo namespace/panel.

---

## 6. Kiểm thử & tiêu chí nghiệm thu

### 6.1 Test mới
- `web/scripts/check-i18n.mjs`:
  1. `/` mặc định tiếng Anh; `/vi` tiếng Việt; topbar/rail/Home/tool title đúng ngôn ngữ.
  2. Chuyển `EN → VI → EN` ở `/edit`, `/vi/edit`, `/inpaint`, `/vi/grid-split`: URL đổi đúng, không mất ảnh/layer/undo đang có; không có auto-redirect theo browser/localStorage.
  3. Deep link `/vi/inpaint`, `/vi/edit`, `/vi/privacy`, `/vi/licenses`: app render đúng, `document.documentElement.lang="vi"`, title/canonical/OG VI; `/inpaint` mặc định `lang="en"`.
  4. Không còn chuỗi Việt trong các bề mặt chính khi EN (allowlist: thương hiệu, tên file/format, nội dung người dùng, license names); bản VI không còn chuỗi UI tiếng Anh chưa dịch.
  5. Số/ngày/plural EN/VI (`1 image` vs `3 images`; `1 ảnh` vs `3 ảnh`); `formatBytes` hiển thị đúng.
  6. Template built-in chèn ở EN có text mẫu tiếng Anh; chèn ở VI có text tiếng Việt; document đã lưu ở VI/EN không bị đổi khi mở ở locale kia.
- `web/scripts/check-seo-i18n.mjs` (hoặc Node test chạy `wrangler dev`):
  - `/sitemap.xml` có đủ 2 locale, `xhtml:link` en/vi/x-default đúng cặp (x-default = EN root), không có URL redirect.
  - HTML `/inpaint` và `/vi/inpaint`: title/description/canonical/`html lang`/hreflang/JSON-LD/prerender localized; `/` là EN, `/vi` là VI.
  - `/en/inpaint` 301 `/inpaint`; `/en` 301 `/`; `/vi/utilities` 301 `/vi/image-to-pdf`; `/utilities` 301 `/image-to-pdf`; trailing slash 301 đúng locale.
  - API `POST /api/jobs` không header locale → message EN; `x-it-locale: vi` → message VI.
- `node scripts/check-i18n-parity.mjs`:
  - So khớp key `en`/`vi` theo namespace; fail nếu thiếu/thừa; fail nếu placeholder `{...}` lệch nhau.
  - Quét source code tìm ký tự tiếng Việt ngoài `shared/i18n` và test allowlist (bản thân source UI không được hardcode).
- Chạy lại bộ test hiện có (tối thiểu các check chính: `check-unified`, `check-download`, `check-v25-*`, `check-v26-*`, `check-number-inputs`, `check-grid-split`, `check-mobile`, `check-adjustments-style`…) ở locale `en` mặc định; bổ sung biến thể `/vi` cho các luồng chính.

### 6.2 Tiêu chí nghiệm thu
- [x] Tất cả URL công khai có bản EN (root) và VI (`/vi/...`), canonical/hreflang đúng, sitemap song ngữ hợp lệ (`check-seo-i18n.mjs` 11/11 PASS).
- [x] Chuyển ngôn ngữ không reload mất trạng thái; không ảnh hưởng IndexedDB/document v2.3–v2.6 (`check-i18n.mjs` 13/13 PASS).
- [x] Không còn literal tiếng Việt hardcode trong UI EN (trừ allowlist đã định nghĩa); bản VI đầy đủ (`check-i18n-parity.mjs` 2.344 key PASS).
- [x] Không có missing key/placeholder mismatch khi build (`vi satisfies typeof en` + `check-i18n-parity.mjs`).
- [x] Layout mobile/tablet/desktop không tràn ngang ở cả 2 ngôn ngữ (`enOverflow=0px`, `viOverflow=0px` tại `390×844`).
- [x] API errors/warnings/limit messages trả đúng ngôn ngữ theo request (mặc định EN, `x-it-locale: vi` trả VI).
- [x] Agent Gemini + template/resource/recipe built-in hoạt động đúng cả EN/VI.
- [x] `npm run typecheck` + `npm --prefix web run build` pass; `en` default không phình bundle quá ngưỡng; `vi` lazy load (`dist/assets/vi-*.js` 99.54 kB / 33.80 kB gzip).
- [ ] Privacy/Licenses EN & VI được review thủ công; không dịch sai điều khoản/giấy phép.
- [ ] Bản EN đã review thủ công trước khi phát hành/index & gửi lại sitemap GSC sau khi deploy.

---

## 7. Rủi ro & biện pháp

| Rủi ro | Mức độ | Biện pháp |
| --- | --- | --- |
| Chuyển mặc định từ VI sang EN làm thay đổi ngôn ngữ URL gốc đã index | Cao | Giữ canonical EN ở root, thêm `/vi` + hreflang + switcher; gửi lại sitemap; theo dõi GSC; nội dung EN/VI đầy đủ; không redirect root sang `/vi` |
| ~2.287 chuỗi, dễ sót khi dịch thủ công | Cao | Catalog typed `en` gốc + `vi satisfies`, script parity, quét ký tự Việt trong CI, chia phase theo namespace |
| Chất lượng bản dịch EN chưa tự nhiên/sai thuật ngữ | Cao | Review thủ công bắt buộc trước phát hành/index; glossary thuật ngữ (Layer, Mask, Clone Stamp, LUT, Batch Recipe…); test UI |
| Nút/label EN dài gây tràn layout mobile | Trung bình | Test responsive EN/VI; `min-width:0`, ellipsis/wrap hợp lý; ưu tiên nhãn ngắn |
| Template EN chữ dài hơn làm lệch layout/auto-fit | Trung bình | Dùng key `template.*` cho sample text EN/VI; kiểm tra thumbnails/render cả 2 locale; giữ template ID |
| Trùng nội dung SEO en/vi hoặc hreflang sai | Cao | Canonical self, alternate reciprocal, x-default = EN root; test Worker HTML + sitemap; `/en/*` 301 |
| Cache/CDN trả nhầm ngôn ngữ | Trung bình | Locale nằm trong URL; không `Vary: Accept-Language` cho HTML; test `/vi` với cookie/locale khác nhau |
| Bundle phình do 2 catalog | Trung bình | EN mặc định tối ưu; VI lazy-load; tách namespace; server chỉ import subset SEO/API |
| Agent trả lời sai ngôn ngữ / lộ prompt tiếng Việt ở EN | Trung bình | System prompt theo locale; test mock Gemini cho EN/VI; tool labels localized |
| Pháp lý EN/VI thiếu chính xác | Trung bình | Review kỹ Privacy/Licenses trước khi index; giữ nguyên license names/links |
| Người dùng quen URL VI cũ | Trung bình | Switcher dễ thấy; `/vi` rõ ràng; nội dung VI đầy đủ; thông báo thay đổi nếu cần |

---

## 8. Ghi chú triển khai còn lại (không chặn thiết kế)

- Chốt câu chữ EN cho toàn bộ UI/SEO/legal trong quá trình triển khai; glossary thống nhất thuật ngữ.
- Quyết định chi tiết redirect `/vi/editor`: 200 canonical `/vi/edit` (khuyến nghị, giống `/editor` hiện tại) hay 301 `/vi/edit` cho cả 2 locale.
- Chốt thông điệp thông báo cho người dùng cũ khi URL gốc chuyển sang tiếng Anh (nếu cần banner nhỏ một lần).
- Chốt ngưỡng bundle chính xác sau khi đo thực tế (đề xuất ≤ +8KB gzip cho initial default EN so với hiện tại).
