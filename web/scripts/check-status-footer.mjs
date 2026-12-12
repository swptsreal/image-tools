// Footer là nơi hiển thị thống nhất cho panel client (PDF) — không gọi API thật.
// Chạy: cd web && node scripts/check-status-footer.mjs

import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const fixture = readFileSync(
  fileURLToPath(new URL("../../fixtures/test-64x64.png", import.meta.url)),
);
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

  await page.goto(`${BASE}/image-to-pdf`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  log("Footer có mặt", (await page.locator(".status-footer").count()) === 1);
  await page
    .locator('input[type="file"]')
    .last()
    .setInputFiles({ name: "pdf.png", mimeType: "image/png", buffer: fixture });
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /Tạo PDF \(1 ảnh\)/ }).click();
  await page.waitForFunction(
    () => document.querySelector(".status-footer")?.textContent?.includes("Đã tạo PDF 1 trang."),
    undefined,
    { timeout: 15000 },
  );
  const footer = await page.locator(".status-footer").innerText();
  log("Panel PDF báo thành công qua footer", footer.includes("Đã tạo PDF 1 trang."), footer);

  await context.close();
} catch (error) {
  log("Status footer", false, String(error).slice(0, 300));
} finally {
  await browser.close();
}

const failed = results.filter((result) => !result.ok).length;
console.log(`\n${results.length - failed}/${results.length} PASS`);
process.exit(failed > 0 ? 1 : 0);
