// Kiểm tra: tool server cần bấm Xử lý; xoay/lật ở client thì tức thời.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, "../../fixtures/test-64x64.png");
const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 160)));

const bytes = readFileSync(FIXTURE);

await page.goto(`${BASE}/compress-image`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");

await page
  .locator('input[type="file"]')
  .first()
  .setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: bytes }]);
await page.waitForTimeout(600);

// Chưa bấm Áp dụng → chưa có kết quả xử lý
const before = await page.evaluate(() =>
  Boolean(document.querySelector(".film-meta")?.textContent?.includes("→")),
);
console.log("kết quả trước khi bấm Áp dụng:", before ? "có (SAI)" : "chưa có (đúng)");

await page.getByRole("button", { name: /Áp dụng cho ảnh này/i }).click();
await page.waitForFunction(
  () => document.querySelector(".film-meta")?.textContent?.includes("→") ?? false,
  undefined,
  { timeout: 60000 },
);
await page.waitForTimeout(600);

const first = await page.locator(".film-meta").innerText();
console.log("sau khi bấm Áp dụng:", first.replace(/\s+/g, " ").trim().slice(0, 60));

// Đổi thông số → dirty, kết quả cũ vẫn giữ
await page.selectOption("#c-format", "webp");
await page.waitForTimeout(500);
const dirty = await page.locator(".dirty-hint").count();
const stillOld = (await page.locator(".film-meta").innerText()) === first;
console.log("báo hiệu cần áp dụng:", dirty > 0 ? "có" : "không");
console.log("kết quả cũ giữ nguyên (đúng editor):", stillOld);

await page.getByRole("button", { name: /Áp dụng cho ảnh này/i }).click();
await page.waitForTimeout(4000);
const second = await page.locator(".film-meta").innerText();
console.log("sau khi áp dụng lại:", second.replace(/\s+/g, " ").trim().slice(0, 60));

const applied = second.replace(/\s+/g, " ").trim() !== first.replace(/\s+/g, " ").trim();
const ok = !before && dirty > 0 && stillOld && applied;
console.log(ok ? "PASS  đúng mô hình: server cần bấm, client tức thời" : "FAIL");

await browser.close();
process.exit(ok ? 0 : 1);
