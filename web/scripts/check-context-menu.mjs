// Right-click context menu: layer, filmstrip, canvas.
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
  c.height = 300;
  const x = c.getContext("2d");
  x.fillStyle = "#1e3a8a";
  x.fillRect(0, 0, 400, 300);
  return c.toDataURL("image/png");
});
await page.locator('.inspector-actions input[type="file"]').last().setInputFiles({
  name: "context.png",
  mimeType: "image/png",
  buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
});
await page.waitForTimeout(1400);
await page.getByRole("tab", { name: "Thêm" }).click();
await page.getByRole("button", { name: /Thêm chữ/i }).click();
await page.waitForTimeout(700);
await page.getByRole("tab", { name: "Thuộc tính" }).click();

const rows = () => page.locator(".layer-dock .layer-row").count();
const readLayers = () =>
  page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("image-tools", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const records = await new Promise((resolve, reject) => {
      const tx = db.transaction("pending", "readonly");
      const request = tx.objectStore("pending").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return JSON.parse(records[0]?.layersJson ?? "[]");
  });
const before = await rows();

// Text outline (layer style) lưu vào document.
await page.getByLabel("Màu viền chữ").fill("#ff0000");
await page.waitForTimeout(700);
const outlined = (await readLayers()).find((layer) => layer.type === "text")?.outline;
log("Viền chữ layer style", outlined === "#ff0000", `outline=${outlined}`);

const textRow = page.locator(".layer-dock .layer-row").filter({ hasText: "Nội dung mới" }).first();
await textRow.click({ button: "right" });
await page.waitForSelector(".context-menu");
const layerMenu = await page.locator(".context-menu-item").allTextContents();
log(
  "Chuột phải layer",
  layerMenu.some((item) => item.includes("Nhân bản")) &&
    layerMenu.some((item) => item.includes("Đổi tên")) &&
    layerMenu.some((item) => item.includes("Độ mờ")) &&
    layerMenu.some((item) => item.includes("Hoà trộn")) &&
    layerMenu.some((item) => item.includes("Xuất layer PNG")) &&
    layerMenu.some((item) => item.includes("Xoá lớp")),
  layerMenu.join(" | "),
);

await page.getByRole("menuitem", { name: /^Độ mờ$/i }).hover();
await page.waitForSelector(".context-submenu");
await page.getByRole("menuitem", { name: /Độ mờ 50%/i }).click();
await page.waitForTimeout(800);
const opacity = (await readLayers()).find((layer) => layer.type === "text")?.opacity;
log("Menu độ mờ nhanh", Math.abs(Number(opacity) - 0.5) < 0.01, `opacity=${opacity}`);

await textRow.click({ button: "right" });
await page.waitForSelector(".context-menu");
const downloadPromise = page.waitForEvent("download");
await page.getByRole("menuitem", { name: /Xuất layer PNG/i }).click();
const download = await downloadPromise;
log(
  "Menu xuất layer",
  download.suggestedFilename().endsWith(".png"),
  download.suggestedFilename(),
);

await textRow.click({ button: "right" });
await page.waitForSelector(".context-menu");

await page.getByRole("menuitem", { name: /Nhân bản lớp/i }).click();
await page.waitForTimeout(700);
const duplicated = await rows();
log("Menu nhân bản", duplicated === before + 1, `${before} → ${duplicated}`);

await page.locator(".layer-dock .layer-row").filter({ hasText: "Nội dung mới" }).first().click({ button: "right" });
await page.waitForSelector(".context-menu");
await page.getByRole("menuitem", { name: /Đổi tên lớp/i }).click();
const rename = page.locator(".layer-rename");
await rename.waitFor();
await rename.fill("Lớp mới");
await rename.press("Enter");
await page.waitForTimeout(600);
const renamed = await page.locator(".layer-dock .layer-row").filter({ hasText: "Lớp mới" }).count();
log("Menu đổi tên", renamed >= 1, `rows=${renamed}`);

await page.locator(".layer-dock .layer-row").filter({ hasText: "Lớp mới" }).first().click({ button: "right" });
await page.waitForSelector(".context-menu");
await page.getByRole("menuitem", { name: /Xoá lớp/i }).click();
await page.waitForTimeout(700);
const removed = await rows();
log("Menu xoá layer", removed === duplicated - 1, `${duplicated} → ${removed}`);

// Multi-select bằng Ctrl/Cmd+Click rồi thao tác hàng loạt.
await page.getByRole("tab", { name: "Thêm" }).click();
await page.getByRole("button", { name: /Thêm chữ/i }).click();
await page.waitForTimeout(600);
const textRows = page.locator(".layer-dock .layer-row").filter({ hasText: "Nội dung mới" });
const multiCount = await textRows.count();
await textRows.nth(0).click();
await textRows.nth(1).click({ modifiers: ["Control"] });
await page.waitForTimeout(300);
const multiRows = await page.locator(".layer-dock .layer-row.selected").count();
await textRows.nth(1).click({ button: "right" });
await page.waitForSelector(".context-menu");
const multiMenu = await page.locator(".context-menu-item").allTextContents();
log(
  "Multi-select layer",
  multiCount >= 2 &&
    multiRows >= 2 &&
    multiMenu.some((item) => item.includes("Xoá 2 lớp")) &&
    multiMenu.some((item) => item.includes("Căn trái")) &&
    multiMenu.some((item) => item.includes("Phân bố ngang")),
  `rows=${multiRows} menu=${multiMenu.join(" | ")}`,
);

await page.keyboard.press("Escape");
await page.waitForTimeout(200);
await textRows.nth(0).click();
await page.keyboard.press("Shift+F10");
await page.waitForSelector(".context-menu");
log("Shift+F10 mở menu layer", (await page.locator(".context-menu").count()) === 1);
await page.keyboard.press("Escape");
await page.waitForTimeout(200);

await textRows.nth(1).click({ modifiers: ["Control"] });
await textRows.nth(1).click({ button: "right" });
await page.waitForSelector(".context-menu");
const beforeBulk = await rows();
await page.getByRole("menuitem", { name: /Xoá 2 lớp/i }).click();
await page.waitForTimeout(800);
const afterBulk = await rows();
log("Xoá nhiều layer", afterBulk === beforeBulk - 2, `${beforeBulk} → ${afterBulk}`);

// History context menu: truncate các bước sau.
await page.getByRole("button", { name: "Lịch sử chỉnh sửa" }).click();
await page.waitForSelector(".history-row");
const historyBefore = await page.locator(".history-row").count();
const target = page.locator(".history-row").nth(1);
await target.click({ button: "right" });
await page.waitForSelector(".context-menu");
const historyMenu = await page.locator(".context-menu-item").allTextContents();
await page.getByRole("menuitem", { name: /Xoá các bước sau/i }).click();
await page.waitForTimeout(600);
const historyAfter = await page.locator(".history-row").count();
log(
  "History context truncate",
  historyMenu.some((item) => item.includes("Quay lại bước này")) &&
    historyAfter <= historyBefore - 1,
  `${historyBefore} → ${historyAfter}`,
);

const filmCount = () =>
  page.locator(".filmstrip .film-item").filter({ hasNotText: "+" }).count();
const docsBefore = await filmCount();
await page.locator(".history-row").nth(1).click({ button: "right" });
await page.waitForSelector(".context-menu");
const dupMenu = await page.locator(".context-menu-item").allTextContents();
await page.getByRole("menuitem", { name: /Nhân bản document/i }).click();
await page.waitForTimeout(900);
const docsAfter = await filmCount();
log(
  "History nhân bản document",
  dupMenu.some((item) => item.includes("Nhân bản document")) &&
    docsAfter === docsBefore + 1,
  `${docsBefore} → ${docsAfter}`,
);

await page.keyboard.press("Escape");
await page.waitForTimeout(300);
log(
  "Escape đóng history",
  (await page.locator('.shortcut-overlay[aria-label="Lịch sử"]').count()) === 0,
);

const film = page.locator(".filmstrip .film-item").filter({ hasNotText: "+" }).first();
await film.click({ button: "right" });
await page.waitForSelector(".context-menu");
const filmMenu = await page.locator(".context-menu-item").allTextContents();
log(
  "Chuột phải filmstrip",
  filmMenu.some((item) => item.includes("Tải ảnh này")) &&
    filmMenu.some((item) => item.includes("Xoá khỏi khay")),
  filmMenu.join(" | "),
);
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
log("Escape đóng menu", (await page.locator(".context-menu").count()) === 0);

// Right-click vùng trống canvas → menu thêm ảnh từ khay.
const canvas = page.locator(".canvas-layer:not(.doc-layer)").first();
const box = await canvas.boundingBox();
await page.mouse.click(box.x + 8, box.y + 8, { button: "right" });
await page.waitForSelector(".context-menu");
const canvasMenu = await page.locator(".context-menu-item").allTextContents();
await page.getByRole("menuitem", { name: /Thêm ảnh từ khay/i }).hover();
await page.waitForSelector(".context-submenu");
const traySub = await page.locator(".context-submenu .context-menu-item").allTextContents();
log(
  "Chuột phải canvas trống",
  canvasMenu.some((item) => item.includes("Dán ảnh từ clipboard")) &&
    canvasMenu.some((item) => item.includes("Thêm ảnh từ khay")) &&
    traySub.some((item) => item.includes("context.png")),
  `${canvasMenu.join(" | ")} -> [${traySub.join(", ")}]`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
