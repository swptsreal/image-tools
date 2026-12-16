// v2.4: vùng chọn (marquee/lasso/wand), fill, delete→mask, copy/cut/paste, feather, phím tắt.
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

function canvasPixel(x, y) {
  return page.evaluate(
    ({ x, y }) => {
      const canvas = document.querySelector(".canvas-layer");
      if (!(canvas instanceof HTMLCanvasElement)) return null;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      return [...ctx.getImageData(x, y, 1, 1).data];
    },
    { x, y },
  );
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
    await page.waitForTimeout(300);
  };

  // 1. Marquee + fill
  await page.locator('button[aria-label="Chọn chữ nhật"]').click();
  await drag(S(200, 150), S(450, 350));
  const barVisible = await page.locator(".selection-bar").isVisible();
  await page.getByRole("button", { name: /Tô màu vùng chọn/ }).click();
  await page.waitForTimeout(400);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  const inside = await canvasPixel(300, 250);
  const outside = await canvasPixel(600, 100);
  let overlays = await storedOverlays();
  log(
    "Marquee + tô màu vùng chọn",
    barVisible &&
      overlays.some((l) => l.type === "image" && l.name === "Tô vùng chọn") &&
      inside && Math.abs(inside[0] - 249) < 30 && Math.abs(inside[1] - 115) < 30 &&
      outside && Math.abs(outside[0] - 30) < 12 && Math.abs(outside[2] - 138) < 15,
    `pixel trong=${inside} ngoài=${outside} layers=${overlays.length}`,
  );

  // Undo removes fill layer
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(450);
  overlays = await storedOverlays();
  log("Undo xoá lớp tô vùng chọn", !overlays.some((l) => l.name === "Tô vùng chọn"), `layers=${overlays.length}`);

  // 2. Shape + selection + Delete → layer mask non-destructive
  await page.getByRole("button", { name: /^Chữ nhật$/ }).click();
  await drag(S(150, 180), S(450, 400));
  await page.getByRole("button", { name: /^Chọn$/ }).click();
  await page.waitForTimeout(200);
  await page.locator('button[aria-label="Chọn chữ nhật"]').click();
  await drag(S(200, 220), S(300, 340));
  await page.getByRole("button", { name: /^Xoá$/ }).click();
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  overlays = await storedOverlays();
  const shape = overlays.find((l) => l.type === "shape");
  const holePixel = await canvasPixel(250, 280);
  const keptPixel = await canvasPixel(400, 350);
  log(
    "Delete vùng chọn tạo layer mask (không xoá layer)",
    Boolean(shape?.mask?.ref) &&
      holePixel && Math.abs(holePixel[2] - 138) < 15 &&
      keptPixel && keptPixel[0] > 200,
    `mask=${Boolean(shape?.mask?.ref)} trong=${holePixel} ngoài=${keptPixel}`,
  );

  // 3. Copy / paste selection creates image layer
  await page.locator('button[aria-label="Chọn chữ nhật"]').click();
  await drag(S(340, 260), S(440, 380));
  await page.keyboard.press("Control+c");
  await page.waitForTimeout(250);
  await page.keyboard.press("Control+v");
  await page.waitForTimeout(450);
  overlays = await storedOverlays();
  log(
    "Copy / paste vùng chọn",
    overlays.filter((l) => l.type === "image").some((l) => l.name === "Vùng chọn"),
    `imageLayers=${overlays.filter((l) => l.type === "image").map((l) => l.name).join(",")}`,
  );

  // 4. Lasso + ellipse + Escape clears selection
  await page.locator('button[aria-label="Chọn ellipse"]').click();
  await drag(S(100, 100), S(220, 200));
  const ellipseBar = await page.locator(".selection-bar").isVisible();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  const cleared = (await page.getByRole("button", { name: /Tô màu vùng chọn/ }).count()) === 0;
  await page.locator('button[aria-label="Chọn lasso"]').click();
  await drag(S(500, 300), S(650, 420), 16);
  const lassoBar = await page.locator(".selection-bar").isVisible();
  log("Ellipse / lasso + Esc bỏ chọn", ellipseBar && cleared && lassoBar, `ellipse=${ellipseBar} cleared=${cleared} lasso=${lassoBar}`);

  // 5. Magic wand on background
  await page.getByRole("button", { name: /^Chọn$/ }).click();
  await page.locator('button[aria-label="Magic wand"]').click();
  await page.mouse.click(S(650, 120).x, S(650, 120).y);
  await page.waitForTimeout(300);
  const wandActive = await page.locator(".selection-bar").isVisible();
  await page.getByRole("button", { name: /Tô màu vùng chọn/ }).click();
  await page.waitForTimeout(400);
  await page.keyboard.press("Escape");
  overlays = await storedOverlays();
  log(
    "Magic wand chọn theo màu + fill",
    wandActive && overlays.filter((l) => l.name === "Tô vùng chọn").length >= 1,
    `wand=${wandActive} fills=${overlays.filter((l) => l.name === "Tô vùng chọn").length}`,
  );
} catch (err) {
  log("Kiểm thử vùng chọn", false, String(err).slice(0, 240));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
