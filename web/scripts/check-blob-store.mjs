// Kiểm tra Blob Store + dedupe history trên IndexedDB.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4173";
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

const makePng = (color) =>
  page.evaluate((fill) => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 240;
    const x = c.getContext("2d");
    x.fillStyle = fill;
    x.fillRect(0, 0, 320, 240);
    return c.toDataURL("image/png");
  }, color);

const bgUrl = await makePng("#1e3a8a");
const layerUrl = await makePng("#dc2626");

const [chooser] = await Promise.all([
  page.waitForEvent("filechooser"),
  page.getByRole("button", { name: "Thêm ảnh" }).click(),
]);
await chooser.setFiles([
  {
    name: "bg.png",
    mimeType: "image/png",
    buffer: Buffer.from(bgUrl.split(",")[1], "base64"),
  },
  {
    name: "overlay.png",
    mimeType: "image/png",
    buffer: Buffer.from(layerUrl.split(",")[1], "base64"),
  },
]);
await page.waitForTimeout(1000);

// Thêm ảnh thứ 2 làm image layer 2 lần (cùng nội dung ảnh → phải dedupe thành 1 blob).
const overlayThumb = page.locator('.film-item[title="overlay.png"]');
await overlayThumb.click({ button: "right" });
await page.getByRole("menuitem", { name: /Thêm vào layer/i }).click();
await page.waitForTimeout(800);
await overlayThumb.click({ button: "right" });
await page.getByRole("menuitem", { name: /Thêm vào layer/i }).click();
await page.waitForTimeout(800);

// Thêm thêm 2 bước history chữ để tạo nhiều snapshot cùng trỏ tới cùng 1 ảnh.
await page.getByRole("tab", { name: "Thêm" }).click();
await page.getByRole("button", { name: /Thêm chữ/i }).click();
await page.waitForTimeout(800);
await page.getByRole("button", { name: /Thêm chữ/i }).click();
await page.waitForTimeout(1400);

const inspectIdb = () =>
  page.evaluate(async () => {
    const readStore = (dbName, storeName) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open(dbName, 1);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(storeName)) return resolve([]);
          const tx = db.transaction(storeName, "readonly");
          const getAll = tx.objectStore(storeName).getAll();
          tx.oncomplete = () => resolve(getAll.result);
          tx.onerror = () => reject(tx.error);
        };
      });
    const [pending, blobs] = await Promise.all([
      readStore("image-tools", "pending"),
      readStore("image-tools-blobs", "blobs"),
    ]);
    const first = pending.find((d) => d.name === "bg.png");
    return {
      pendingCount: pending.length,
      blobCount: blobs.length,
      hasBlobHash: Boolean(first?.blobHash && !first?.blob),
      layersHasBlobRef: Boolean(first?.layersJson?.includes("blob-ref://")),
      layersHasDataUrl: Boolean(first?.layersJson?.includes("data:image/")),
      historyLen: first?.history?.length ?? 0,
      historyUsesHash: Boolean(
        first?.history?.every((h) => Boolean(h.fileHash) && !h.file),
      ),
    };
  });

const beforeReload = await inspectIdb();
log(
  "Blob store dedupe (2 unique blobs across layers + history)",
  beforeReload.blobCount === 2 &&
    beforeReload.hasBlobHash &&
    beforeReload.layersHasBlobRef &&
    !beforeReload.layersHasDataUrl &&
    beforeReload.historyLen >= 4 &&
    beforeReload.historyUsesHash,
  JSON.stringify(beforeReload),
);

// F5 reload → layer ảnh + chữ + history vẫn khôi phục đầy đủ và render được.
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(1800);

const layerCountAfterReload = await page.locator(".layers-panel .layer-row").count();
await page.keyboard.press("Control+z");
await page.waitForTimeout(600);
const layerCountAfterUndo = await page.locator(".layers-panel .layer-row").count();

log(
  "F5 khôi phục blob-ref layers & undo",
  layerCountAfterReload === 5 && layerCountAfterUndo === 4,
  `${layerCountAfterReload} → undo ${layerCountAfterUndo}`,
);

// Xoá toàn bộ ảnh trong khay → GC dọn sạch orphan blobs.
const closeButtons = page.locator(".film-item .film-x");
while ((await closeButtons.count()) > 0) {
  await closeButtons.first().click();
  await page.waitForTimeout(250);
}
await page.waitForTimeout(1200);

const afterClear = await inspectIdb();
log(
  "GC dọn orphan blobs khi xoá document",
  afterClear.pendingCount === 0 && afterClear.blobCount === 0,
  `pending=${afterClear.pendingCount}, blobs=${afterClear.blobCount}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
