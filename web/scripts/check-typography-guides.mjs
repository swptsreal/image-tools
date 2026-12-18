// v2.4: typography nâng cao (font, giãn cách, line-height, căn lề, khung wrap, auto-fit, upload font)
// + ruler/guide kéo tay, grid, snap vào guide, F5.
import { fileURLToPath } from "node:url";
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
    const json = rows.map((r) => r.layersJson || "").find((j) => j.includes('"text"')) || "[]";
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
    await page.waitForTimeout(300);
  };

  // Add text + typography controls
  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.getByRole("button", { name: /^Thêm chữ$/ }).click();
  await page.waitForTimeout(350);
  await page.getByRole("tab", { name: "Thuộc tính" }).click();
  await page.waitForTimeout(150);
  await page.locator("#ov-text").fill("Hello v2.4 xin chào");
  await page.locator("#ov-font").selectOption("georgia");
  await page.locator('input[aria-label="Giãn cách chữ (px)"]').fill("8");
  await page.locator('input[aria-label="Chiều cao dòng"]').fill("1.6");
  await page.locator('select[aria-label="Căn lề chữ"]').selectOption("center");
  await page.locator('input[aria-label="Rộng khung chữ (0 = tự do)"]').fill("240");
  await page.getByRole("button", { name: /^Auto-fit$/ }).click();
  await page.getByRole("button", { name: /Nền chữ/ }).click();
  await page.waitForTimeout(200);
  await page.locator('input[aria-label="Bo góc nền chữ"]').fill("10");
  await page.waitForTimeout(400);
  let overlays = await storedOverlays();
  let text = overlays.find((l) => l.type === "text");
  log(
    "Typography: font, giãn cách, line-height, căn lề, khung wrap, auto-fit",
    text?.fontId === "georgia" &&
      text?.letterSpacing === 8 &&
      Math.abs(Number(text?.lineHeight) - 1.6) < 0.01 &&
      text?.textAlign === "center" &&
      text?.boxWidth === 240 &&
      text?.autoFit === true &&
      text?.backgroundRadius === 10,
    JSON.stringify({
      font: text?.fontId,
      ls: text?.letterSpacing,
      lh: text?.lineHeight,
      align: text?.textAlign,
      bw: text?.boxWidth,
      fit: text?.autoFit,
      br: text?.backgroundRadius,
    }),
  );

  // Custom font upload
  const fontFile = fileURLToPath(new URL("../public/fonts/BeVietnamPro-Regular.ttf", import.meta.url));
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Tải lên font", exact: true }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles(fontFile);
  await page.waitForTimeout(900);
  const options = await page.locator("#ov-font option").allTextContents();
  overlays = await storedOverlays();
  text = overlays.find((l) => l.type === "text");
  const meta = await page.evaluate(() => JSON.parse(localStorage.getItem("it_custom_fonts_v1") || "[]"));
  log(
    "Tải lên font người dùng (.ttf) + áp vào layer chữ",
    options.some((o) => o.includes("(của tôi)")) &&
      String(text?.fontId ?? "").startsWith("custom-") &&
      meta.length === 1,
    `options=${options.length} fontId=${text?.fontId} meta=${meta.length}`,
  );

  // Rulers + guides
  await page.getByRole("tab", { name: "Vẽ" }).click();
  await page.getByRole("button", { name: /^Chọn$/ }).click();
  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.getByRole("button", { name: /^Thước$/ }).click();
  await page.waitForTimeout(450);
  const rulerTop = await page.locator(".ruler-top").boundingBox();
  const rulerLeft = await page.locator(".ruler-left").boundingBox();
  if (rulerTop) await drag({ x: rulerTop.x + rulerTop.width * 0.5, y: rulerTop.y + 8 }, { x: rulerTop.x + rulerTop.width * 0.5, y: rulerTop.y + 180 }, 8);
  if (rulerLeft) await drag({ x: rulerLeft.x + 8, y: rulerLeft.y + rulerLeft.height * 0.4 }, { x: box.x + (box.width * 120) / 800, y: rulerLeft.y + rulerLeft.height * 0.4 }, 12);
  await page.waitForTimeout(400);
  let guideChips = await page.locator(".guide-chip").allTextContents();
  const view = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("it_docview_"));
    return key ? JSON.parse(localStorage.getItem(key) || "{}") : null;
  });
  log(
    "Thước kéo tay tạo guide ngang + dọc",
    Boolean(rulerTop && rulerLeft) &&
      guideChips.length === 2 &&
      view?.guides?.length === 2 &&
      view?.rulers === true,
    `chips=${guideChips.join("|")} guides=${view?.guides?.length}`,
  );

  // Grid toggle
  await page.getByRole("button", { name: /^Lưới$/ }).click();
  await page.locator('input[aria-label="Cỡ ô lưới"]').fill("40");
  await page.waitForTimeout(350);
  const viewGrid = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("it_docview_"));
    return key ? JSON.parse(localStorage.getItem(key) || "{}") : null;
  });
  log("Lưới bật/tắt + cỡ ô", viewGrid?.gridVisible === true && viewGrid?.gridSize === 40, JSON.stringify(viewGrid));

  // Snap to guide x = ~120: add shape then drag near guide
  await page.getByRole("tab", { name: "Vẽ" }).click();
  await page.getByRole("button", { name: /^Chữ nhật$/ }).click();
  await drag(S(300, 380), S(460, 500));
  await page.getByRole("button", { name: /^Chọn$/ }).click();
  await page.waitForTimeout(200);
  // shape left=300, width=160, center=380; move center to 202 => left=122 -> snap to 120
  const start = S(380, 440);
  const target = S(202, 440);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 20 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  overlays = await storedOverlays();
  const rect = overlays.find((l) => l.type === "shape");
  log(
    "Snap layer vào guide dọc",
    rect && Math.abs(Number(rect.x) - 120) <= 1.5,
    `x=${rect?.x} (guide=120)`,
  );

  // F5 persistence of guides/grid/rulers
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.waitForTimeout(2300);
  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.waitForTimeout(150);
  const restoredChips = await page.locator(".guide-chip").count();
  const rulerRestored = await page.locator(".ruler-top").count();
  log(
    "F5 giữ thước, guide, lưới",
    restoredChips === 2 && rulerRestored === 1,
    `guides=${restoredChips} ruler=${rulerRestored}`,
  );
} catch (err) {
  log("Kiểm thử typography/guides", false, String(err).slice(0, 240));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
