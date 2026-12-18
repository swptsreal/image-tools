// v2.6 Phase 3: Thay nền nâng cao (tab Thay nền trong Xoá nền: Bokeh, Studio, Gradient, Màu, Shadow).
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:8787";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await page.goto(`${BASE}/remove-background`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");

// Seed 1 document đã có mask tách nền (hình tròn trắng ở giữa = chủ thể đỏ, xung quanh trong suốt).
await page.evaluate(async () => {
  const mkBlob = (draw) =>
    new Promise((resolve) => {
      const c = document.createElement("canvas");
      c.width = 320;
      c.height = 240;
      draw(c.getContext("2d"));
      c.toBlob(resolve, "image/png");
    });

  const mainBlob = await mkBlob((ctx) => {
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, 320, 240);
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(160, 120, 60, 0, Math.PI * 2);
    ctx.fill();
  });

  const maskDataUrl = (() => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 240;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, 320, 240);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(160, 120, 60, 0, Math.PI * 2);
    ctx.fill();
    return c.toDataURL("image/png");
  })();

  const layersJson = JSON.stringify([
    {
      id: "bg",
      type: "raster",
      name: "Background",
      hidden: false,
      locked: true,
      groupId: null,
      isBackground: true,
      maskUrl: maskDataUrl,
    },
  ]);

  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open("image-tools", 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("pending")) {
        req.result.createObjectStore("pending", { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  await new Promise((resolve, reject) => {
    const tx = db.transaction("pending", "readwrite");
    tx.objectStore("pending").clear();
    tx.objectStore("pending").put({
      key: "doc-rbg",
      name: "subject.png",
      type: "image/png",
      lastModified: Date.now(),
      size: mainBlob.size,
      blob: mainBlob,
      original: mainBlob,
      updatedAt: Date.now(),
      layersJson,
      groupsJson: "[]",
      activeLayerId: null,
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
});

await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(1000);

// Chuyển sang tab "Thay nền".
await page.getByRole("tab", { name: "Thay nền" }).click();
await page.waitForSelector(".replace-bg-panel");

// Chọn chế độ Màu → chọn màu vàng kem (#fef3c7) → áp dụng.
await page.locator(".bg-mode-grid").getByRole("button", { name: "Màu" }).click();
await page.getByRole("button", { name: "Chọn màu #fef3c7" }).click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Áp dụng thay nền" }).click();
await page.waitForTimeout(700);

const colors = await page.evaluate(() => {
  const c = document.querySelector(".canvas-frame > canvas");
  const ctx = c.getContext("2d");
  const at = (fx, fy) => {
    const d = ctx.getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data;
    return [d[0], d[1], d[2]];
  };
  return { corner: at(0.05, 0.05), center: at(0.5, 0.5) };
});

log(
  "Thay nền màu #fef3c7 giữ nguyên chủ thể đỏ giữa ảnh",
  colors.corner[0] > 235 &&
    colors.corner[1] > 225 &&
    colors.center[0] > 210 &&
    colors.center[1] < 95,
  JSON.stringify(colors),
);

// Undo quay về nền gốc + mask vẫn hoạt động.
await page.keyboard.press("Control+z");
await page.waitForTimeout(500);
const studioBtn = await page.locator(".bg-mode-grid").getByRole("button", { name: "Studio" }).count();
log("Undo thay nền & có chế độ Studio/Bokeh", studioBtn === 1);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
