// v2.4: layer nâng cao (merge down, lock alpha, fill opacity, color tag) + shape gradient/dash.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:5173";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};
const STATE = {
  public: true,
  config: { fileTtlHours: 24, maxUploadMb: 25, avifMaxDim: 1200, dailyLimit: 100 },
  usage: { used: 0, limit: 100, remaining: 100, resetAt: 0 },
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.route("**/api/state", (route) => route.fulfill({ json: STATE }));
const page = await context.newPage();
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 180)));

async function storedOverlays() {
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(500);
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("image-tools", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction("pending", "readonly");
      const request = tx.objectStore("pending").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const json = rows.map((r) => r.layersJson || "").find((j) => j.includes('"shape"') || j.includes('"image"')) || "[]";
    return JSON.parse(json).filter((l) => l.type !== "raster");
  });
}

try {
  await page.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 800;
    c.height = 600;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(0, 0, 800, 600);
    const blob = await new Promise((resolve) => c.toBlob(resolve, "image/png"));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "bg.png", { type: "image/png" }));
    document.querySelector(".canvas-shell").dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await page.waitForFunction(() => document.querySelector(".canvas-frame canvas:not(.canvas-layer)")?.width === 800);
  await page.waitForTimeout(400);
  const box = await page.locator(".canvas-layer").first().boundingBox();
  const S = (x, y) => ({ x: box.x + (box.width * x) / 800, y: box.y + (box.height * y) / 600 });
  const drag = async (a, b, steps = 12) => {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps });
    await page.mouse.up();
    await page.waitForTimeout(280);
  };

  // Two shapes
  await page.getByRole("button", { name: /^Chữ nhật$/ }).click();
  await drag(S(250, 150), S(430, 320));
  await page.getByRole("button", { name: /^Tròn$/ }).click();
  await drag(S(360, 240), S(560, 420));
  await page.getByRole("button", { name: /^Chọn$/ }).click();
  await page.waitForTimeout(150);

  // Select circle, advanced fields
  await page.locator(".layers-panel .layer-row").filter({ hasText: "Tròn" }).click();
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.waitForTimeout(150);
  await page.locator('select[aria-label="Nhãn màu layer"]').selectOption("red");
  await page.getByRole("button", { name: /^Khoá alpha$/ }).click();
  await page.locator('input[aria-label="Fill opacity (tuỳ chỉnh)"]').fill("40");
  await page.waitForTimeout(350);
  let overlays = await storedOverlays();
  let circle = overlays.find((l) => l.shape === "circle");
  log(
    "Layer nâng cao: nhãn màu, khoá alpha, fill opacity",
    circle?.colorTag === "red" && circle?.lockAlpha === true && Math.abs(Number(circle?.fillOpacity) - 0.4) < 0.001,
    `tag=${circle?.colorTag} lock=${circle?.lockAlpha} fill=${circle?.fillOpacity}`,
  );
  const tagVisible = await page.locator(".layer-tag-red").count();

  // Shape gradient / dash / cap on rect
  await page.locator(".layers-panel .layer-row").filter({ hasText: "Chữ nhật" }).click();
  await page.waitForTimeout(200);
  await page.locator(".inspector-body .field", { hasText: "Gradient nền" }).locator("button").click();
  await page.waitForTimeout(200);
  await page.locator('input[aria-label="Gradient từ màu"]').fill("#ff0000");
  await page.locator('input[aria-label="Gradient đến màu"]').fill("#0000ff");
  await page.locator('input[aria-label="Góc gradient nền"]').fill("90");
  await page.locator('select[aria-label="Kiểu nét đứt"]').selectOption("dash");
  await page.locator('select[aria-label="Đầu nét"]').selectOption("square");
  await page.locator('select[aria-label="Nối nét"]').selectOption("bevel");
  await page.waitForTimeout(350);
  overlays = await storedOverlays();
  const rect = overlays.find((l) => l.shape === "rect");
  log(
    "Shape nâng cao: gradient nền, nét đứt, đầu/nối nét",
    rect?.fillGradient?.from === "#ff0000" &&
      rect?.fillGradient?.to === "#0000ff" &&
      rect?.fillGradient?.angle === 90 &&
      JSON.stringify(rect?.strokeDash) === "[12,8]" &&
      rect?.lineCap === "square" &&
      rect?.lineJoin === "bevel" &&
      tagVisible >= 1,
    `grad=${JSON.stringify(rect?.fillGradient)} dash=${JSON.stringify(rect?.strokeDash)} cap=${rect?.lineCap}/${rect?.lineJoin} tagDot=${tagVisible}`,
  );

  // Merge down circle onto rect
  await page.locator(".layers-panel .layer-row").filter({ hasText: "Tròn" }).click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: /Gộp xuống/ }).click();
  await page.waitForTimeout(900);
  overlays = await storedOverlays();
  const shapesAfter = overlays.filter((l) => l.type === "shape").length;
  const mergedImage = overlays.find((l) => l.type === "image");
  log(
    "Gộp xuống (merge down) thành ảnh raster",
    shapesAfter === 0 && Boolean(mergedImage) && mergedImage.width === 800 && mergedImage.height === 600,
    `shapes=${shapesAfter} image=${Boolean(mergedImage)} size=${mergedImage?.width}x${mergedImage?.height}`,
  );

  // Undo merge
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(500);
  overlays = await storedOverlays();
  log(
    "Undo gộp xuống phục hồi 2 hình",
    overlays.filter((l) => l.type === "shape").length === 2 && !overlays.some((l) => l.type === "image"),
    `shapes=${overlays.filter((l) => l.type === "shape").length}`,
  );

  // Lock alpha: fill selection only where rect alpha exists
  const rectNow = overlays.find((l) => l.shape === "rect");
  // Ensure rect lockAlpha = true
  await page.locator(".layers-panel .layer-row").filter({ hasText: "Chữ nhật" }).click();
  await page.waitForTimeout(150);
  const lockBtn = page.getByRole("button", { name: /^Khoá alpha$/ });
  if ((await lockBtn.getAttribute("aria-pressed")) !== "true") await lockBtn.click();
  await page.waitForTimeout(200);
  await page.locator('button[aria-label="Chọn chữ nhật"]').click();
  // selection: from 60px left of rect to 100px inside
  await drag(S(rectNow.x - 60, rectNow.y + 20), S(rectNow.x + 100, rectNow.y + 90));
  await page.getByRole("button", { name: /Tô màu vùng chọn/ }).click();
  await page.waitForTimeout(450);
  await page.keyboard.press("Escape");
  overlays = await storedOverlays();
  const fillLayer = overlays.find((l) => l.type === "image" && l.name === "Tô vùng chọn");
  let lockAlphaOk = false;
  if (fillLayer) {
    lockAlphaOk = await page.evaluate(
      ({ outsideX, outsideY, insideX, insideY }) => {
        const canvas = document.querySelector(".canvas-layer");
        if (!(canvas instanceof HTMLCanvasElement)) return false;
        const ctx = canvas.getContext("2d");
        if (!ctx) return false;
        const a = [...ctx.getImageData(outsideX, outsideY, 1, 1).data];
        const b = [...ctx.getImageData(insideX, insideY, 1, 1).data];
        const outsideIsBg = Math.abs(a[0] - 30) < 15 && Math.abs(a[2] - 138) < 20;
        const insideIsOrange = b[0] > 190 && b[1] > 80 && b[1] < 170 && b[2] < 90;
        return outsideIsBg && insideIsOrange;
      },
      {
        outsideX: Math.round(rectNow.x - 20),
        outsideY: Math.round(rectNow.y + 50),
        insideX: Math.round(rectNow.x + 40),
        insideY: Math.round(rectNow.y + 50),
      },
    );
  }  log("Lock alpha giới hạn fill theo pixel đã có", lockAlphaOk, `fillLayer=${Boolean(fillLayer)}`);
} catch (err) {
  log("Kiểm thử layer nâng cao", false, String(err).slice(0, 240));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
