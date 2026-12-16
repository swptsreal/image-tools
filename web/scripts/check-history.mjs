// Global undo/redo + history panel xuyên layer.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await page.goto(`${BASE}/edit`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
const dataUrl = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 400;
  c.height = 200;
  const x = c.getContext("2d");
  x.fillStyle = "#1e3a8a";
  x.fillRect(0, 0, 400, 200);
  return c.toDataURL("image/png");
});
await page.locator('.inspector-actions input[type="file"]').last().setInputFiles({
  name: "bg.png",
  mimeType: "image/png",
  buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
});
await page.waitForTimeout(1200);

const layers = () => page.locator(".layers-panel .layer-row").count();
const canvasBox = await page.locator(".canvas-layer").first().boundingBox();
async function addShapeByDrag() {
  if (!canvasBox) throw new Error("không có canvas");
  await page.getByRole("tab", { name: "Vẽ" }).click();
  await page.getByRole("button", { name: /^Chữ nhật$/ }).click();
  await page.mouse.move(canvasBox.x + canvasBox.width * 0.2, canvasBox.y + canvasBox.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(canvasBox.x + canvasBox.width * 0.6, canvasBox.y + canvasBox.height * 0.6, {
    steps: 10,
  });
  await page.mouse.up();
}

await page.getByRole("tab", { name: "Thêm" }).click();
await page.getByRole("button", { name: /Thêm chữ/i }).click();
await page.waitForTimeout(900);
const afterText = await layers();
await addShapeByDrag();
await page.waitForTimeout(900);
const afterShape = await layers();

await page.keyboard.press("Control+z");
await page.waitForTimeout(500);
const undone = await layers();
await page.keyboard.press("Control+Shift+z");
await page.waitForTimeout(500);
const redone = await layers();

log(
  "Undo/redo layer",
  afterText === 2 && afterShape === 3 && undone === 2 && redone === 3,
  `${afterText} → ${afterShape} → ${undone} → ${redone}`,
);

await page.getByRole("button", { name: "Lịch sử chỉnh sửa" }).click();
await page.waitForSelector(".history-row");
const rows = await page.locator(".history-row").count();
const current = await page.locator(".history-row.active").count();
await page.locator(".history-row").last().click();
await page.waitForTimeout(600);
const restored = await layers();
log(
  "History panel",
  rows >= 3 && current === 1 && restored === 1,
  `rows=${rows} current=${current} restored=${restored}`,
);

// F5 vẫn giữ lịch sử và undo được.
await page.getByRole("tab", { name: "Thêm" }).click();
await page.getByRole("button", { name: /Thêm chữ/i }).click();
await page.waitForTimeout(700);
await addShapeByDrag();
await page.waitForTimeout(1400);
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(2200);
const beforeUndo = await layers();
await page.keyboard.press("Control+z");
await page.waitForTimeout(700);
const afterUndo = await layers();
await page.getByRole("button", { name: "Lịch sử chỉnh sửa" }).click();
await page.waitForSelector(".history-row");
const rowsAfter = await page.locator(".history-row").count();
log(
  "F5 giữ lịch sử",
  beforeUndo === 3 && afterUndo === 2 && rowsAfter === 3,
  `${beforeUndo} → ${afterUndo}, rows=${rowsAfter}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
