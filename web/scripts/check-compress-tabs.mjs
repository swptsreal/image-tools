// Kiểm tra gộp Nén KB vào Nén ảnh thành 2 tab — không gọi API thật.
// Chạy: cd web && node scripts/check-compress-tabs.mjs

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

const browser = await chromium.launch({ channel: "chrome" });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.route("**/api/state", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(state),
    }),
  );

  await page.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".editor");

  const quick = page.locator(".quick-tools");
  await quick.locator('button[title="Nén ảnh"]').click();
  await page.waitForSelector(".compress-tabs");

  const tabs = page.locator(".compress-tabs .seg-tab");
  log("Có đúng 2 tab", (await tabs.count()) === 2, `count=${await tabs.count()}`);
  log(
    "Tab Nén ảnh active",
    (await tabs.nth(0).getAttribute("aria-selected")) === "true",
  );
  log(
    "Quick toolbar không còn Nén theo KB",
    (await quick.locator('button[title="Nén theo KB"]').count()) === 0,
  );

  await tabs.nth(1).click();
  await page.waitForFunction(
    () => document.querySelector(".inspector-title")?.textContent?.includes("Nén theo KB"),
  );
  log("Chuyển sang tab Nén theo KB", true);
  log("URL vẫn /editor", new URL(page.url()).pathname === "/editor", page.url());
  log(
    "Tab Nén KB active",
    (await tabs.nth(1).getAttribute("aria-selected")) === "true",
  );

  await tabs.nth(0).click();
  await page.waitForFunction(
    () => document.querySelector(".inspector-title")?.textContent?.trim() === "Nén ảnh",
  );
  log("Quay lại tab Nén ảnh", true);

  await context.close();
} catch (error) {
  log("Compress tabs", false, String(error).slice(0, 300));
} finally {
  await browser.close();
}

const failed = results.filter((result) => !result.ok).length;
console.log(`\n${results.length - failed}/${results.length} PASS`);
process.exit(failed > 0 ? 1 : 0);
