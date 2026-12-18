// v2.4: clipping mask, layer mask từ vùng chọn, mask brush (cọ hiện / tẩy ẩn), F5.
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
    const json = rows.map((r) => r.layersJson || "").find((j) => j.includes('"shape"')) || "[]";
    return JSON.parse(json).filter((l) => l.type !== "raster");
  });
}

function pixel(x, y) {
  return page.evaluate(
    ({ x, y }) => {
      const canvas = document.querySelector(".canvas-layer");
      if (!(canvas instanceof HTMLCanvasElement)) return null;
      const ctx = canvas.getContext("2d");
      return ctx ? [...ctx.getImageData(x, y, 1, 1).data] : null;
    },
    { x, y },
  );
}
const isBg = (c) => Boolean(c && Math.abs(c[0] - 30) < 12 && Math.abs(c[1] - 58) < 12 && Math.abs(c[2] - 138) < 16);
const isOrange = (c) => Boolean(c && c[0] > 200 && c[1] < 160 && c[2] < 70);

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

  // Shapes
  await page.getByRole("button", { name: /^Chữ nhật$/ }).click();
  await drag(S(100, 120), S(350, 360));
  await page.getByRole("button", { name: /^Tròn$/ }).click();
  await drag(S(220, 220), S(430, 420));
  await page.getByRole("button", { name: /^Chọn$/ }).click();
  await page.waitForTimeout(200);

  // Clipping: circle over rect, area (400,320) inside circle but outside rect
  const beforeClip = await pixel(400, 320);
  await page.locator(".layers-panel .layer-row").filter({ hasText: "Tròn" }).click();
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: /^Clipping$/ }).click();
  await page.waitForTimeout(500);
  const afterClip = await pixel(400, 320);
  const clippedOverlays = await storedOverlays();
  const circle = clippedOverlays.find((l) => l.shape === "circle");
  const rectLayer = clippedOverlays.find((l) => l.shape === "rect");
  const clipOk = Boolean(circle?.clippedTo) && circle.clippedTo === rectLayer?.id && isOrange(beforeClip) && isBg(afterClip);
  await page.getByRole("button", { name: /^Clipping$/ }).click();
  await page.waitForTimeout(450);
  const unclipped = await pixel(400, 320);
  log(
    "Clipping mask giới hạn theo alpha layer dưới",
    clipOk && isOrange(unclipped),
    `trước=${beforeClip} clip=${afterClip} bỏ=${unclipped} clippedTo=${Boolean(circle?.clippedTo)}`,
  );

  // Rect mask from selection
  await page.locator(".layers-panel .layer-row").filter({ hasText: "Chữ nhật" }).click();
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.locator('button[aria-label="Chọn chữ nhật"]').click();
  await drag(S(180, 160), S(260, 320));
  await page.getByRole("button", { name: /Mask từ vùng chọn/ }).click();
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  const visibleIn = await pixel(220, 240);
  const hiddenOut = await pixel(320, 200);
  let overlays = await storedOverlays();
  let rect = overlays.find((l) => l.shape === "rect");
  log(
    "Layer mask từ vùng chọn",
    Boolean(rect?.mask?.ref) && isOrange(visibleIn) && isBg(hiddenOut),
    `trong=${visibleIn} ngoài=${hiddenOut} ref=${Boolean(rect?.mask?.ref)}`,
  );

  // Mask brush with eraser hides inside visible region
  const refBefore = rect.mask.ref;
  await page.getByRole("button", { name: /^Sửa mask$/ }).click();
  await page.waitForTimeout(200);
  await page.getByRole("tab", { name: "Vẽ" }).click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: /^Tẩy$/ }).click();
  await page.waitForTimeout(150);
  await drag(S(190, 200), S(255, 200), 10);
  await page.waitForTimeout(400);
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: /^Sửa mask$/ }).click();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  const erasedPixel = await pixel(220, 200);
  const keptPixel = await pixel(220, 280);
  overlays = await storedOverlays();
  rect = overlays.find((l) => l.shape === "rect");
  log(
    "Mask brush: Tẩy ẩn vùng mask",
    rect.mask.ref !== refBefore && isBg(erasedPixel) && isOrange(keptPixel),
    `ref đổi=${rect.mask.ref !== refBefore} pixel xoá=${erasedPixel} giữ=${keptPixel}`,
  );

  // F5 persists mask
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.waitForTimeout(2400);
  const restored = await storedOverlays();
  const rectRestored = restored.find((l) => l.shape === "rect");
  const afterReload = await pixel(220, 200);
  const badgeCount = await page.locator(".layer-mask-badge").count();
  log(
    "F5 giữ layer mask + clipping",
    Boolean(rectRestored?.mask?.ref) &&
      restored.some((l) => l.shape === "circle" && l.clippedTo) === false &&
      badgeCount >= 1 &&
      isBg(afterReload),
    `badge=${badgeCount} pixel=${afterReload}`,
  );
} catch (err) {
  log("Kiểm thử mask/clipping", false, String(err).slice(0, 240));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
