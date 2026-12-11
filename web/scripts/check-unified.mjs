// Mọi công cụ phải sống trong một editor duy nhất tại /editor.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await page.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".editor");

const initialTitle = await page.locator(".inspector-title").innerText();
const initialOk = /Edit/.test(initialTitle);
if (!initialOk) console.log(`FAIL  tool mặc định: ${initialTitle}`);

const total = await page
  .locator(".quick-tools button, .rail-group:not(.rail-foot) button")
  .count();
const failures = [];

// Rail dọc không được lặp lại tool nhanh ở toolbar ngang.
const duplication = await page.evaluate(() => {
  const quick = [...document.querySelectorAll(".quick-tool")].map(
    (node) => node.getAttribute("title") ?? "",
  );
  const rail = [...document.querySelectorAll(".rail-btn")].map(
    (node) => node.getAttribute("aria-label") ?? "",
  );
  return quick.filter((title) => rail.includes(title));
});
if (duplication.length > 0) failures.push(`rail trùng quick: ${duplication.join(", ")}`);

for (let index = 0; index < total; index++) {
  const button = page
    .locator(".quick-tools button, .rail-group:not(.rail-foot) button")
    .nth(index);
  const label = await button.getAttribute("aria-label");
  await button.click();
  await page.waitForTimeout(150);

  const state = await page.evaluate(() => ({
    path: location.pathname,
    editor: Boolean(document.querySelector(".editor")),
    title: document.querySelector(".inspector-title")?.textContent ?? "",
  }));

  if (state.path !== "/editor" || !state.editor || state.title.trim() === "") {
    failures.push(`${label}: path=${state.path} editor=${state.editor} title=${state.title}`);
  }
}

// Link cũ vẫn mở đúng tool trong editor.
await page.goto(`${BASE}/ocr`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".editor");
await page.waitForFunction(() => location.pathname === "/editor", undefined, { timeout: 10000 });
const legacy = await page.evaluate(() => ({
  path: location.pathname,
  title: document.querySelector(".inspector-title")?.textContent ?? "",
  canvas: Boolean(document.querySelector(".canvas-shell")),
}));

console.log(`đã kiểm tra ${total} công cụ`);
if (failures.length > 0) {
  failures.forEach((line) => console.log("FAIL ", line));
} else {
  console.log("PASS  mọi công cụ mở tại chỗ trong /editor");
}

const legacyOk =
  legacy.path === "/editor" && legacy.canvas && /Trích chữ \(OCR\)/.test(legacy.title);
console.log(
  legacyOk
    ? "PASS  link cũ /ocr mở editor đúng tool"
    : `FAIL  link cũ: ${JSON.stringify(legacy)}`,
);

await browser.close();
process.exit(failures.length === 0 && legacyOk && initialOk ? 0 : 1);
