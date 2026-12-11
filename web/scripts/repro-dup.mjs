// Hồi quy: danh sách ảnh không bị nhân đôi khi chuyển qua lại giữa các tool.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, "../../fixtures/test-64x64.png");
const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const count = () =>
  page.locator(".film-row .film-item img, .pending-item img").count();

const bytes = readFileSync(FIXTURE);

await page.goto(`${BASE}/compress-image`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page
  .locator('input[type="file"]')
  .first()
  .setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: bytes },
    { name: "b.png", mimeType: "image/png", buffer: bytes },
  ]);
await page.waitForTimeout(500);

const results = [];
async function step(label) {
  const n = await count();
  results.push(n);
  console.log(`${label}: ${n} ảnh`);
}

await step("sau khi thêm 2 ảnh");

await page.getByRole("button", { name: "Crop", exact: true }).click();
await page.waitForTimeout(600);
await step("sang Cắt ảnh");

await page.getByRole("button", { name: "Resize", exact: true }).click();
await page.waitForTimeout(600);
await step("sang Resize");

await page.locator(".rail-brand").click();
await page.waitForTimeout(500);
await page.locator(".tool-card", { hasText: "Nén ảnh" }).first().click();
await page.waitForTimeout(600);
await step("qua trang chủ rồi về Nén");

await page.getByRole("button", { name: "Trích chữ (OCR)", exact: true }).click();
await page.waitForTimeout(600);
await step("sang OCR (client tool)");

const stable = results.every((n) => n === 2);
console.log(stable ? "PASS  không nhân đôi ảnh" : "FAIL  số lượng thay đổi");
await browser.close();
process.exit(stable ? 0 : 1);

