// Tool nhiều ảnh dùng layer + mask của từng document.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

async function seed(page) {
  await page.goto(`${BASE}/edit`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.evaluate(async () => {
    const make = (w, h, color) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const x = c.getContext("2d");
      x.fillStyle = color;
      x.fillRect(0, 0, w, h);
      return c;
    };
    const blobOf = (canvas) =>
      new Promise((resolve) => canvas.toBlob(resolve, "image/png"));

    const first = make(300, 200, "#1e3a8a");
    const second = make(200, 300, "#16a34a");

    // Mask tròn cho ảnh 2: ngoài vòng tròn trong suốt.
    const mask = document.createElement("canvas");
    mask.width = 200;
    mask.height = 300;
    const mx = mask.getContext("2d");
    mx.fillStyle = "#ffffff";
    mx.beginPath();
    mx.arc(100, 150, 55, 0, Math.PI * 2);
    mx.fill();
    const maskUrl = mask.toDataURL("image/png");

    const firstBlob = await blobOf(first);
    const secondBlob = await blobOf(second);

    const layers1 = JSON.stringify([
      {
        id: "bg1",
        type: "raster",
        name: "Background",
        hidden: false,
        locked: true,
        groupId: null,
        isBackground: true,
      },
      {
        id: "txt",
        type: "text",
        text: "RED",
        x: 60,
        y: 70,
        fontSize: 48,
        color: "#FF0000",
        opacity: 1,
        bold: true,
        italic: false,
        shadow: false,
        background: null,
        hidden: false,
        locked: false,
      },
    ]);
    const layers2 = JSON.stringify([
      {
        id: "bg2",
        type: "raster",
        name: "Background",
        hidden: false,
        locked: true,
        groupId: null,
        isBackground: true,
        maskUrl,
      },
    ]);

    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("image-tools", 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains("pending")) {
          database.createObjectStore("pending", { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("pending", "readwrite");
      tx.objectStore("pending").clear();
      tx.objectStore("pending").put({
        key: "multi-a",
        name: "a.png",
        type: "image/png",
        lastModified: Date.now(),
        size: firstBlob.size,
        blob: firstBlob,
        layersJson: layers1,
        groupsJson: "[]",
        activeLayerId: null,
        updatedAt: Date.now(),
      });
      tx.objectStore("pending").put({
        key: "multi-b",
        name: "b.png",
        type: "image/png",
        lastModified: Date.now() + 1,
        size: secondBlob.size,
        blob: secondBlob,
        layersJson: layers2,
        groupsJson: "[]",
        activeLayerId: null,
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.waitForTimeout(1800);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await seed(page);
await page.goto(`${BASE}/collage`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(1400);
await page.getByRole("button", { name: /Ghép 2 ảnh/i }).click();
await page.waitForTimeout(2000);

const collage = await page.evaluate(() => {
  const canvas = document.querySelector(
    ".canvas-frame canvas:not(.canvas-layer):not(.canvas-overlay)",
  );
  if (!(canvas instanceof HTMLCanvasElement)) return null;
  const ctx = canvas.getContext("2d");
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let red = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] > 180 && data[i + 1] < 80 && data[i + 2] < 80) red++;
  }
  const cell = Math.floor((canvas.width - 12) / 2);
  const corner = ctx.getImageData(cell + 12 + 4, 4, 1, 1).data;
  const center = ctx.getImageData(cell + 12 + Math.floor(cell / 2), Math.floor(cell / 2), 1, 1).data;
  return { w: canvas.width, h: canvas.height, red, corner: [...corner], center: [...center] };
});

log("Collage 2 ảnh", Boolean(collage && collage.w === 1200), collage ? `${collage.w}×${collage.h}` : "không có");
log("Collage gồm layer text", Boolean(collage && collage.red > 200), `pixel đỏ=${collage?.red}`);
log(
  "Collage áp mask",
  Boolean(
    collage &&
      collage.corner[0] > 240 &&
      collage.corner[1] > 240 &&
      collage.corner[2] > 240 &&
      collage.center[1] > 100,
  ),
  `góc=${collage?.corner.join(",")} giữa=${collage?.center.join(",")}`,
);

await page.goto(`${BASE}/image-to-pdf`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(1400);
await page.getByRole("button", { name: /Tạo PDF \(2 ảnh\)/i }).click();
await page.waitForTimeout(2000);
const pdf = await page.evaluate(() => {
  const link = document.querySelector('a[download$=".pdf"]');
  return link
    ? { href: link.getAttribute("href") ?? "", label: link.textContent?.trim() ?? "" }
    : null;
});
log("PDF 2 ảnh", Boolean(pdf && pdf.href.startsWith("blob:")), pdf?.label ?? "không có link");

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
