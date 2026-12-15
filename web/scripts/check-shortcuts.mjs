// Hệ thống shortcut: help, tool, mode, save, undo, zoom.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, "../../fixtures/test-64x64.png");
const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";

const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await page.goto(`${BASE}/edit`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.locator('input[type="file"]').last().setInputFiles({
  name: "a.png",
  mimeType: "image/png",
  buffer: readFileSync(FIXTURE),
});
await page.waitForTimeout(900);

// Mặc định là Edit
const title = await page.locator(".inspector-title").innerText();
log("Mặc định Edit", /Edit/.test(title), title);

// ? mở help, Esc đóng
await page.keyboard.press("Shift+Slash");
await page.waitForTimeout(200);
const helpOpen = await page.locator(".shortcut-overlay").count();
await page.keyboard.press("Escape");
await page.waitForTimeout(200);
const helpClosed = (await page.locator(".shortcut-overlay").count()) === 0;
log("Help ? / Esc", helpOpen === 1 && helpClosed);

// B chuyển sang vẽ tay
await page.keyboard.press("b");
await page.waitForTimeout(150);
const brushActive = await page
  .locator('button[aria-label="Vẽ tay"]')
  .getAttribute("aria-pressed");
await page.keyboard.press("v");
const selectActive = await page
  .locator('button[aria-label="Chọn"]')
  .getAttribute("aria-pressed");
log("Mode V/B", brushActive === "true" && selectActive === "true");

// T thêm chữ
const before = await page.locator(".layer-row").count();
await page.keyboard.press("t");
await page.waitForTimeout(250);
const after = await page.locator(".layer-row").count();
log("T thêm chữ", after === before + 1, `${before} → ${after}`);

// Ctrl+S lưu trong Edit (flush IndexedDB), không tải file
let downloads = 0;
page.on("download", () => downloads++);
await page.keyboard.press("Control+s");
await page.waitForTimeout(900);
const savedInIdb = await page.evaluate(
  () =>
    new Promise((resolve) => {
      const req = indexedDB.open("image-tools", 1);
      req.onerror = () => resolve(0);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("pending")) return resolve(0);
        const tx = db.transaction("pending", "readonly");
        const get = tx.objectStore("pending").getAll();
        tx.oncomplete = () => resolve(get.result?.length ?? 0);
        tx.onerror = () => resolve(0);
      };
    }),
);
log("Ctrl+S lưu", savedInIdb >= 1 && downloads === 0, `idb=${savedInIdb} downloads=${downloads}`);

// Ctrl+Z hoàn tác một bước raster (Nén theo KB trong tab Nén ảnh)
await page.locator('.quick-tool[title="Nén ảnh"]').click();
await page.waitForTimeout(400);
await page.getByRole("tab", { name: "Nén theo KB" }).click();
await page.waitForTimeout(1000);
await page.locator(".inspector-actions").getByRole("button", { name: /^Nén ảnh$/i }).click();
await page.waitForTimeout(1200);
await page.keyboard.press("Control+z");
await page.waitForTimeout(400);
const undoEnabled = await page.getByRole("button", { name: "Làm lại" }).isEnabled();
log("Ctrl+Z hoàn tác", undoEnabled);

// Alt+1 mở tool nhanh
await page.keyboard.press("Alt+1");
await page.waitForTimeout(400);
const quickTitle = await page.locator(".inspector-title").innerText();
log("Alt+1 mở tool nhanh", /Nén ảnh/.test(quickTitle), quickTitle);

const brushButtons = await page.locator('button[aria-label="Vẽ tay"]').count();
const selectButtons = await page.locator('button[aria-label="Chọn"]').count();
log(
  "Brush chỉ Edit, V/H toàn cục",
  brushButtons === 0 && selectButtons === 1,
  `brush=${brushButtons} select=${selectButtons}`,
);

// + / 0 zoom
const z0 = await page.locator(".zoom-value").innerText();
await page.keyboard.press("+");
await page.waitForTimeout(200);
const z1 = await page.locator(".zoom-value").innerText();
await page.keyboard.press("0");
await page.waitForTimeout(200);
const z2 = await page.locator(".zoom-value").innerText();
log("Zoom + / 0", z0 !== z1 && z2 === "100%", `${z0} → ${z1} → ${z2}`);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
