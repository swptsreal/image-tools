// Ảnh đi qua nhiều tool: nén KB → chỉnh màu → undo/redo, không đổi route.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, "../../fixtures/test-64x64.png");
const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await page.goto(`${BASE}/compress-to-size`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page
  .locator('.inspector-actions input[type="file"]')
  .last()
  .setInputFiles({ name: "p.png", mimeType: "image/png", buffer: readFileSync(FIXTURE) });
await page.waitForTimeout(700);

await page.locator(".inspector-body input[type=number]").first().fill("100");
await page.locator(".inspector-body select").first().selectOption("image/webp");
await page.waitForTimeout(1200);
await page.locator(".inspector-actions").getByRole("button", { name: /^Nén ảnh$/i }).click();
await page.waitForTimeout(900);

const first = await page.locator(".film-meta").innerText();
console.log("sau nén KB:", first.replace(/\s+/g, " ").trim().slice(0, 60));

// Đi tiếp sang chỉnh màu, dùng chính ảnh vừa nén.
await page.locator('.quick-tool[title="Chỉnh màu & filter"]').click();
await page.waitForTimeout(500);
const carried = await page.locator(".film-meta").innerText();
const carriedOk = carried.includes("832") || !carried.includes("7.7 KB");
console.log("ảnh mang sang tool sau:", carried.replace(/\s+/g, " ").trim().slice(0, 60));

await page.getByRole("button", { name: /^Ấm$/ }).click();
await page.waitForTimeout(900);
await page.locator(".inspector-actions").getByRole("button", { name: /^Chỉnh màu$/i }).click();
await page.waitForTimeout(900);

const after = await page.locator(".film-meta").innerText();
const undo = page.getByRole("button", { name: "Hoàn tác" });
const canUndo = await undo.isEnabled();
await undo.click();
await page.waitForTimeout(700);
const undone = await page.locator(".film-meta").innerText();

const redo = page.getByRole("button", { name: "Làm lại" });
const canRedo = await redo.isEnabled();
await redo.click();
await page.waitForTimeout(700);
const redone = await page.locator(".film-meta").innerText();

const sameRoute = new URL(page.url()).pathname === "/editor";
const ok =
  carriedOk &&
  canUndo &&
  canRedo &&
  sameRoute &&
  after !== undone &&
  redone !== undone;

console.log(
  ok
    ? "PASS  pipeline nhiều tool + undo/redo"
    : `FAIL  carried=${carriedOk} undo=${canUndo} redo=${canRedo} route=${sameRoute}`,
);

await browser.close();
process.exit(ok ? 0 : 1);
