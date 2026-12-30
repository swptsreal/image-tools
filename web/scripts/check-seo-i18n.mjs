// Phase 4 SEO, sitemap, hreflang, redirects & API localization verification against Worker.
// Usage: BASE_URL=http://127.0.0.1:8789 node web/scripts/check-seo-i18n.mjs
const BASE = (process.env.BASE_URL ?? "http://127.0.0.1:8789").replace(/\/$/, "");
const ORIGIN = "https://image-tools.sonpt.dev";

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
}

// 1. Sitemap bilingual + hreflang
const smRes = await fetch(`${BASE}/sitemap.xml`);
const sm = await smRes.text();
const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const viLocs = locs.filter((u) => u === `${ORIGIN}/vi` || u.startsWith(`${ORIGIN}/vi/`));
const enLocs = locs.filter((u) => !viLocs.includes(u));
const hasXhtml = sm.includes('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
const hasForbidden = locs.some((u) => /\/(history|utilities|editor|en)(\/|$)/.test(u));
const altEnCount = (sm.match(/hreflang="en"/g) ?? []).length;
const altViCount = (sm.match(/hreflang="vi"/g) ?? []).length;
const altDefaultCount = (sm.match(/hreflang="x-default"/g) ?? []).length;
check(
  "Sitemap song ngữ EN/VI + hreflang đầy đủ, không chứa URL redirect/noindex",
  smRes.status === 200 &&
    hasXhtml &&
    !hasForbidden &&
    enLocs.length >= 25 &&
    enLocs.length === viLocs.length &&
    altEnCount === locs.length &&
    altViCount === locs.length &&
    altDefaultCount === locs.length,
  `total=${locs.length} en=${enLocs.length} vi=${viLocs.length} forbidden=${hasForbidden}`,
);

// 2. HTML SEO & prerender localized for EN root and /vi
async function inspectHtml(path) {
  const res = await fetch(`${BASE}${path}`);
  const html = await res.text();
  return {
    status: res.status,
    lang: html.match(/<html[^>]+lang="([^"]+)"/)?.[1] ?? "",
    title: html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "",
    canonical: html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/)?.[1] ?? "",
    hrefEn: html.match(/hreflang="en"[^>]+href="([^"]+)"/)?.[1] ?? "",
    hrefVi: html.match(/hreflang="vi"[^>]+href="([^"]+)"/)?.[1] ?? "",
    hrefDefault: html.match(/hreflang="x-default"[^>]+href="([^"]+)"/)?.[1] ?? "",
    ogLocale: html.match(/property="og:locale"[^>]+content="([^"]+)"/)?.[1] ?? "",
    hasPrerender: html.includes("id=\"seo-prerender\""),
    hasJsonLd: html.includes("application/ld+json"),
  };
}

const enHome = await inspectHtml("/");
check(
  "HTML / mặc định EN + canonical/hreflang/OG/JSON-LD",
  enHome.status === 200 &&
    enHome.lang === "en" &&
    enHome.canonical === `${ORIGIN}/` &&
    enHome.hrefEn === `${ORIGIN}/` &&
    enHome.hrefVi === `${ORIGIN}/vi` &&
    enHome.hrefDefault === `${ORIGIN}/` &&
    enHome.ogLocale === "en_US" &&
    enHome.hasPrerender &&
    enHome.hasJsonLd,
  JSON.stringify(enHome),
);

const viHome = await inspectHtml("/vi");
check(
  "HTML /vi là VI + canonical/hreflang/OG/JSON-LD",
  viHome.status === 200 &&
    viHome.lang === "vi" &&
    viHome.canonical === `${ORIGIN}/vi` &&
    viHome.hrefEn === `${ORIGIN}/` &&
    viHome.hrefVi === `${ORIGIN}/vi` &&
    viHome.hrefDefault === `${ORIGIN}/` &&
    viHome.ogLocale === "vi_VN" &&
    viHome.hasPrerender &&
    viHome.hasJsonLd,
  JSON.stringify(viHome),
);

const enInpaint = await inspectHtml("/inpaint");
const viInpaint = await inspectHtml("/vi/inpaint");
check(
  "HTML /inpaint (EN) và /vi/inpaint (VI) có title & canonical riêng",
  enInpaint.lang === "en" &&
    viInpaint.lang === "vi" &&
    enInpaint.canonical === `${ORIGIN}/inpaint` &&
    viInpaint.canonical === `${ORIGIN}/vi/inpaint` &&
    enInpaint.title !== viInpaint.title &&
    enInpaint.hrefVi === `${ORIGIN}/vi/inpaint` &&
    viInpaint.hrefEn === `${ORIGIN}/inpaint`,
  `en="${enInpaint.title}" | vi="${viInpaint.title}"`,
);

// 3. Redirects (301)
const redirects = [
  ["/en", "/"],
  ["/en/inpaint", "/inpaint"],
  ["/utilities", "/image-to-pdf"],
  ["/vi/utilities", "/vi/image-to-pdf"],
  ["/inpaint/", "/inpaint"],
  ["/vi/inpaint/", "/vi/inpaint"],
];
for (const [from, expectedPath] of redirects) {
  const res = await fetch(`${BASE}${from}`, { redirect: "manual" });
  const loc = res.headers.get("location") ?? "";
  const pathname = loc ? new URL(loc, BASE).pathname : "";
  check(`301 redirect ${from} → ${expectedPath}`, res.status === 301 && pathname === expectedPath, `status=${res.status} location=${loc}`);
}

// 4. API locale error messages
const apiEn = await fetch(`${BASE}/api/jobs`, { method: "POST" });
const apiEnBody = await apiEn.json();
const apiVi = await fetch(`${BASE}/api/jobs`, {
  method: "POST",
  headers: { "x-it-locale": "vi" },
});
const apiViBody = await apiVi.json();
check(
  "API /api/jobs trả lỗi EN mặc định và VI khi gửi x-it-locale: vi",
  apiEn.status === 400 &&
    apiEnBody.error === "INVALID_BODY" &&
    apiEnBody.message === "multipart/form-data is required." &&
    apiVi.status === 400 &&
    apiViBody.error === "INVALID_BODY" &&
    apiViBody.message === "Cần multipart/form-data.",
  `en="${apiEnBody.message}" | vi="${apiViBody.message}"`,
);

console.log(`\n${passed}/${passed + failed} PASS`);
process.exit(failed > 0 ? 1 : 0);
