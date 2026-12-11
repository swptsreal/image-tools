// F5: giữ nguyên ảnh đang chỉnh và kết quả đã xử lý.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, "../../fixtures/test-64x64.png");
const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 160)));

const bytes = readFileSync(FIXTURE);

await page.goto(`${BASE}/compress-image`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");

await page
  .locator('input[type="file"]')
  .first()
  .setInputFiles([
    { name: "p1.png", mimeType: "image/png", buffer: bytes },
    { name: "p2.png", mimeType: "image/png", buffer: bytes },
  ]);
await page.waitForTimeout(600);

const before = await page.evaluate(() => ({
  url: location.pathname,
  images: document.querySelectorAll(".film-row .film-item img").length,
}));
console.log("trước F5:", before);

await page.getByRole("button", { name: /Áp dụng cho tất cả \(2\)/i }).click();
await page.waitForSelector(".batch-confirm");
await page.getByRole("button", { name: /Chạy 1 ảnh/i }).click();
await page.waitForFunction(
  () => (document.querySelector(".film-head")?.textContent ?? "").includes("2 ảnh · đã chỉnh"),
  undefined,
  { timeout: 120000 },
);
await page.waitForTimeout(800);

const metaBefore = await page.locator(".film-meta").innerText();

await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(2000);

const after = await page.evaluate(() => ({
  url: location.pathname,
  images: document.querySelectorAll(".film-row .film-item img").length,
  meta: document.querySelector(".film-meta")?.textContent ?? "",
  ready: document.querySelector(".film-head")?.textContent ?? "",
}));

console.log("sau F5:", { url: after.url, images: after.images });
console.log("film-head:", after.ready.replace(/\s+/g, " ").trim());

const keptImages = after.images === before.images;
const keptOutput = after.meta.includes("KB") && !after.meta.includes("7.7 KB");
const sameRate = after.url === "/editor";

console.log(
  keptImages && keptOutput && sameRate
    ? "PASS  F5 giữ ảnh và kết quả"
    : `FAIL  ảnh=${keptImages} kết quả=${keptOutput} route=${sameRate} meta=${after.meta}`,
);

await browser.close();
process.exit(keptImages && keptOutput && sameRate ? 0 : 1);
