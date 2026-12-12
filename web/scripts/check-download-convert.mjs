// Tải ảnh có tuỳ chọn chuyển đổi định dạng; AVIF dùng server mock.
// Chạy: cd web && node scripts/check-download-convert.mjs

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
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  let jobsCalls = 0;

  await page.route("**/api/state", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(state),
    }),
  );
  await page.route("**/api/jobs", async (route) => {
    jobsCalls += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({
        job: {
          id: "job-avif",
          tool: "convert",
          status: "done",
          createdAt: Date.now(),
          finishedAt: Date.now(),
          expiresAt: Date.now() + 86400000,
          inBytes: fixture.length,
          outBytes: 100,
          outFormat: "avif",
          width: 64,
          height: 64,
          error: null,
          warnings: [],
          fileUrl: "/api/files/avif-test",
          inputUrl: "/api/files/in",
          downloadUrl: "/api/files/avif-test",
          fileName: "agent.avif",
        },
        usage: { ...state.usage, used: 1, remaining: 99 },
      }),
    });
  });
  await page.route("**/api/files/avif-test", (route) =>
    route.fulfill({
      status: 200,
      contentType: "image/avif",
      headers: { "access-control-allow-origin": "*" },
      body: Buffer.from([0, 0, 0, 32, 102, 116, 121, 112, 97, 118, 105, 102]),
    }),
  );

  await page.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".editor");
  const initialFooter = await page.locator(".status-footer").innerText();
  log("Footer hiển thị trạng thái sẵn sàng", initialFooter.includes("Sẵn sàng"), initialFooter);
  await page
    .locator('input[type="file"]')
    .last()
    .setInputFiles({ name: "agent.png", mimeType: "image/png", buffer: fixture });
  await page.waitForTimeout(600);

  log(
    "Quick toolbar không còn Đổi định dạng",
    (await page.locator('.quick-tools button[title="Đổi định dạng"]').count()) === 0,
  );

  const trigger = page.locator(".topbar").getByRole("button", { name: /Tải xuống/i });
  await trigger.click();
  await page.waitForSelector(".download-pop");
  const options = await page.locator(".download-pop select option").allInnerTexts();
  log("Có tùy chọn AVIF khi tải", options.some((label) => label.includes("AVIF")), options.join(" | "));

  await page.locator(".download-pop select").selectOption("image/avif");
  const [avifDownload] = await Promise.all([
    page.waitForEvent("download", { timeout: 30000 }),
    page.getByRole("button", { name: /Tải ảnh này/i }).click(),
  ]);
  log(
    "Tải AVIF qua server",
    avifDownload.suggestedFilename().endsWith(".avif") && jobsCalls === 1,
    `${avifDownload.suggestedFilename()} jobs=${jobsCalls}`,
  );

  // JPEG chạy client-side, không gọi /api/jobs.
  await trigger.click();
  await page.waitForSelector(".download-pop");
  await page.locator(".download-pop select").selectOption("image/jpeg");
  const [jpegDownload] = await Promise.all([
    page.waitForEvent("download", { timeout: 30000 }),
    page.getByRole("button", { name: /Tải ảnh này/i }).click(),
  ]);
  log(
    "Tải JPEG client-side",
    jpegDownload.suggestedFilename().endsWith(".jpg") && jobsCalls === 1,
    `${jpegDownload.suggestedFilename()} jobs=${jobsCalls}`,
  );
  await page.waitForFunction(
    () => document.querySelector(".status-footer")?.textContent?.includes("Đã tạo file tải xuống."),
    undefined,
    { timeout: 5000 },
  );
  const footer = await page.locator(".status-footer").innerText();
  log("Footer báo tải xong", footer.includes("Đã tạo file tải xuống."), footer.slice(0, 100));

  await context.close();
} catch (error) {
  log("Download convert", false, String(error).slice(0, 300));
} finally {
  await browser.close();
}

const failed = results.filter((result) => !result.ok).length;
console.log(`\n${results.length - failed}/${results.length} PASS`);
process.exit(failed > 0 ? 1 : 0);
