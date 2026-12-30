// v2.7 i18n: English default at root, Vietnamese under /vi, language switch + localized SEO/meta.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const state = {
  public: true,
  config: { fileTtlHours: 24, maxUploadMb: 25, avifMaxDim: 1200, dailyLimit: 100, perIpLimit: 60 },
  usage: { used: 0, limit: 100, remaining: 100, resetAt: Date.now() + 86400000 },
};

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.route("**/api/state", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(state) }),
  );
  await context.route("**/api/jobs*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ jobs: [] }) }),
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message.slice(0, 120)));

  const snap = () =>
    page.evaluate(() => ({
      path: location.pathname,
      lang: document.documentElement.lang,
      h1: [...document.querySelectorAll("h1")].map((el) => el.textContent?.trim() ?? ""),
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href"),
      hreflang: [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((el) => ({
        lang: el.getAttribute("hreflang"),
        href: el.getAttribute("href"),
      })),
      railEdit: document.querySelector('.rail-btn[aria-label="Edit"]')?.getAttribute("aria-label") ?? "",
    }));

  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  const enHome = await snap();
  log(
    "Trang chủ mặc định là tiếng Anh",
    enHome.path === "/" &&
      enHome.lang === "en" &&
      enHome.h1.some((text) => text.includes("image tools")) &&
      enHome.canonical === "https://image-tools.sonpt.dev/" &&
      enHome.hreflang.some((l) => l.lang === "vi" && l.href === "https://image-tools.sonpt.dev/vi") &&
      enHome.hreflang.some((l) => l.lang === "x-default" && l.href === "https://image-tools.sonpt.dev/"),
    JSON.stringify(enHome),
  );

  await page.locator(".lang-switch .lang-btn", { hasText: "VI" }).click();
  await page.waitForTimeout(350);
  const viHome = await snap();
  log(
    "Nút chuyển EN → VI đổi URL /vi và giữ nguyên app",
    viHome.path === "/vi" &&
      viHome.lang === "vi" &&
      viHome.h1.some((text) => text.includes("công cụ")) &&
      viHome.canonical === "https://image-tools.sonpt.dev/vi",
    JSON.stringify(viHome),
  );

  await page.locator(".lang-switch .lang-btn", { hasText: "EN" }).click();
  await page.waitForTimeout(350);
  const backEn = await snap();
  log("Chuyển VI → EN trở lại URL gốc", backEn.path === "/" && backEn.lang === "en", JSON.stringify(backEn));

  await page.goto(`${BASE}/vi/compress-image`, { waitUntil: "networkidle" });
  const viControls = await page.locator(".inspector-body label").allInnerTexts();
  const viDesc = await page.locator(".inspector-desc").innerText();
  await page.goto(`${BASE}/compress-image`, { waitUntil: "networkidle" });
  const enControls = await page.locator(".inspector-body label").allInnerTexts();
  const enDesc = await page.locator(".inspector-desc").innerText();
  log(
    "Tool labels + controls dịch theo locale (/compress-image)",
    enControls.includes("Compression level") &&
      viControls.includes("Mức nén") &&
      enDesc.includes("Reduce file size") &&
      viDesc.includes("Giảm dung lượng"),
    `en=${enControls.join("|")} vi=${viControls.join("|")}`,
  );

  await page.goto(`${BASE}/privacy`, { waitUntil: "networkidle" });
  const enPrivacy = await page.locator("h1").innerText();
  await page.goto(`${BASE}/vi/privacy`, { waitUntil: "networkidle" });
  const viPrivacy = await page.locator("h1").innerText();
  log(
    "Trang pháp lý có bản EN + VI",
    enPrivacy === "Data & Privacy Policy" && viPrivacy === "Chính sách dữ liệu",
    `${enPrivacy} | ${viPrivacy}`,
  );

  await page.goto(`${BASE}/grid-split`, { waitUntil: "networkidle" });
  const enGridBtn = await page.locator(".inspector-actions .btn-primary").innerText();
  const enGridLabel = await page.locator(".inspector-body label").first().innerText();
  await page.goto(`${BASE}/vi/grid-split`, { waitUntil: "networkidle" });
  const viGridBtn = await page.locator(".inspector-actions .btn-primary").innerText();
  const viGridLabel = await page.locator(".inspector-body label").first().innerText();
  log(
    "Tách lưới dịch EN/VI",
    enGridBtn.includes("Split") && viGridBtn.includes("Tách") && enGridLabel === "Columns" && viGridLabel === "Số cột",
    `${enGridBtn} / ${viGridBtn}; ${enGridLabel} / ${viGridLabel}`,
  );

  await page.goto(`${BASE}/vi/edit`, { waitUntil: "networkidle" });
  await page.locator(".lang-switch .lang-btn", { hasText: "EN" }).click();
  await page.waitForTimeout(350);
  const editEn = await snap();
  log(
    "Đổi ngôn ngữ ở /vi/edit giữ đúng tool",
    editEn.path === "/edit" && editEn.lang === "en" && editEn.canonical === "https://image-tools.sonpt.dev/edit",
    JSON.stringify(editEn),
  );

  // Rail order & hidden sub-tool check (must only show Design + 9 hub tools + History = 11 rail-btn items)
  const railLabelsEn = await page.evaluate(() =>
    [...document.querySelectorAll("aside.rail .rail-btn")].map((el) => el.getAttribute("aria-label") ?? ""),
  );
  const expectedRailEn = [
    "Design — templates, pages, brand, data",
    "Edit",
    "Clone Stamp",
    "Remove Background",
    "AI Upscale",
    "Remove Objects (AI)",
    "Portrait Retouch",
    "Redact Info",
    "Utilities",
    "Batch Recipe",
    "History",
  ];
  log(
    "Thanh rail đúng thứ tự và không bị bung tool ẩn",
    railLabelsEn.length === expectedRailEn.length &&
      railLabelsEn.every((lbl, i) => lbl === expectedRailEn[i]),
    `got(${railLabelsEn.length}): ${railLabelsEn.join(" | ")}`,
  );

  // Check zero stray Vietnamese text across visible EN /edit UI (rail, toolbar, inspector, LayerDock)
  const VI_RE =
    /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/;
  const enVisibleText = await page.evaluate(() => document.body.innerText);
  const enViLines = enVisibleText
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.includes("Tiếng Việt") && VI_RE.test(s));
  log(
    "Không có text tiếng Việt lọt ra UI tiếng Anh tại /edit",
    enViLines.length === 0,
    enViLines.slice(0, 5).join(" | "),
  );

  // Open DesignDrawer in EN & insert first template, check text is localized EN and switch EN -> VI keeps canvas intact
  await page.locator(".rail-design-btn").click();
  await page.waitForTimeout(300);
  const drawerTextEn = await page.locator(".design-drawer").innerText();
  const drawerViLines = drawerTextEn
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && VI_RE.test(s));
  log(
    "DesignDrawer hiển thị hoàn toàn tiếng Anh",
    drawerTextEn.length > 20 && drawerViLines.length === 0,
    drawerViLines.slice(0, 5).join(" | "),
  );
  await page.locator(".design-drawer .design-actions .btn-primary").click();
  await page.waitForTimeout(600);
  const filmCountBefore = await page.locator(".film-item").count();
  await page.locator(".lang-switch .lang-btn", { hasText: "VI" }).click();
  await page.waitForTimeout(450);
  const filmCountAfter = await page.locator(".film-item").count();
  log(
    "Đổi EN → VI giữ nguyên tài liệu & layer đang mở",
    filmCountBefore >= 1 && filmCountAfter === filmCountBefore && page.url().includes("/vi/"),
    `films: ${filmCountBefore} -> ${filmCountAfter}, url=${page.url()}`,
  );

  // Mobile viewport overflow check in EN and VI
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  const enOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await page.goto(`${BASE}/vi`, { waitUntil: "networkidle" });
  const viOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  log(
    "Mobile 390×844 không tràn ngang ở cả EN và VI",
    enOverflow <= 2 && viOverflow <= 2,
    `enOverflow=${enOverflow}px viOverflow=${viOverflow}px`,
  );

  log("Không có lỗi runtime", errors.length === 0, errors.join(" | "));
  await context.close();
} catch (error) {
  log("Kiểm thử i18n", false, String(error).slice(0, 300));
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} PASS`);
process.exit(failed > 0 ? 1 : 0);
