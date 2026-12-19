// Kiểm thử copy/paste vùng chọn (selection-bar + thông báo + dán sang ảnh khác)
// và copy/paste layer từ khay layer (single layer, Background, multi-select, nhóm).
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

const browser = await chromium
  .launch(
    process.env.PLAYWRIGHT_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
      : undefined,
  )
  .catch(() => chromium.launch({ channel: "chrome" }));
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  permissions: ["clipboard-read", "clipboard-write"],
});
await context.route("**/api/state", (route) => route.fulfill({ json: STATE }));
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (err) => {
  pageErrors.push(err.message);
  console.log("PAGEERROR", err.message.slice(0, 180));
});

async function dropSolidImage(name, color, w = 600, h = 400) {
  await page.evaluate(
    async ({ name, color, w, h }) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, w, h);
      const blob = await new Promise((resolve) => c.toBlob(resolve, "image/png"));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], name, { type: "image/png" }));
      document
        .querySelector(".canvas-shell")
        .dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    },
    { name, color, w, h },
  );
  await page.waitForTimeout(500);
}

async function readActiveLayers() {
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(450);
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open("image-tools", 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction("pending", "readonly");
      const req = tx.objectStore("pending").getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return rows.map((r) => ({
      name: r.name,
      layers: JSON.parse(r.layersJson || "[]"),
    }));
  });
}

function statusText() {
  return page.locator(".status-footer").innerText();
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

  // Thả 2 ảnh khác màu: red.png (#dc2626) và blue.png (#1d4ed8)
  await dropSolidImage("red.png", "#dc2626");
  await dropSolidImage("blue.png", "#1d4ed8");
  await page.waitForFunction(() => document.querySelectorAll('div.film-item[draggable="true"]').length === 2);

  // Chọn ảnh red.png (đầu tiên)
  await page.locator('div.film-item[title="red.png"]').click();
  await page.waitForTimeout(350);

  const box = await page.locator(".canvas-layer").first().boundingBox();
  const S = (x, y) => ({ x: box.x + (box.width * x) / 600, y: box.y + (box.height * y) / 400 });
  const drag = async (a, b, steps = 10) => {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps });
    await page.mouse.up();
    await page.waitForTimeout(250);
  };

  // 1. Tạo vùng chọn trên red.png -> bấm nút Copy trên selection-bar -> có thông báo
  await page.locator('button[aria-label="Chọn chữ nhật"]').click();
  await drag(S(100, 80), S(300, 240));
  await page.locator('.selection-bar button[aria-label="Sao chép vùng chọn"]').click();
  await page.waitForTimeout(300);
  const copyNotice = await statusText();
  log(
    "Selection-bar Copy hiện thông báo",
    copyNotice.includes("Đã sao chép vùng chọn"),
    `status="${copyNotice.trim()}"`,
  );

  // 2. Chuyển sang blue.png -> chuột phải canvas -> chọn "Dán ảnh từ clipboard"
  await page.locator('div.film-item[title="blue.png"]').click();
  await page.waitForTimeout(450);
  const box2 = await page.locator(".canvas-layer").first().boundingBox();
  await page.mouse.click(box2.x + box2.width * 0.85, box2.y + box2.height * 0.85, { button: "right" });
  await page.waitForSelector(".context-menu");
  await page.getByRole("menuitem", { name: /Dán ảnh.*từ clipboard/i }).click();
  await page.waitForTimeout(450);

  const pasteNotice = await statusText();
  const pastedPx = await canvasPixel(200, 160);
  const bgPx = await canvasPixel(500, 340);
  const docsAfterSelPaste = await readActiveLayers();
  const blueDoc = docsAfterSelPaste.find((d) => d.name === "blue.png");
  const hasSelLayer = blueDoc?.layers.some((l) => l.type === "image" && l.name === "Vùng chọn");
  log(
    "Dán vùng chọn sang ảnh khác qua menu Dán ảnh từ clipboard",
    Boolean(hasSelLayer) &&
      !pasteNotice.includes("không có ảnh") &&
      pastedPx &&
      pastedPx[0] > 180 &&
      pastedPx[2] < 80 &&
      bgPx &&
      bgPx[2] > 180,
    `hasSelLayer=${hasSelLayer} status="${pasteNotice.trim()}" pastedPx=${pastedPx} bgPx=${bgPx}`,
  );

  // 3. Copy Text layer từ khay layer (chuột phải) -> chuyển về red.png -> Dán lớp từ khay layer
  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.getByRole("button", { name: /Thêm chữ/i }).click();
  await page.waitForTimeout(400);

  const textRow = page.locator(".layer-dock .layer-row").filter({ hasText: "Nội dung mới" }).first();
  await textRow.click({ button: "right" });
  await page.waitForSelector(".context-menu");
  const menuItems = await page.locator(".context-menu-item").allTextContents();
  const hasCopyMenu = menuItems.some((m) => m.includes("Sao chép lớp"));
  const hasPasteMenu = menuItems.some((m) => m.includes("Dán lớp"));
  await page.getByRole("menuitem", { name: /^Sao chép lớp/i }).click();
  await page.waitForTimeout(300);
  const layerCopyNotice = await statusText();

  // Chuyển về red.png -> bấm nút Dán lớp trên thanh action khay layer
  await page.locator('div.film-item[title="red.png"]').click();
  await page.waitForTimeout(450);
  await page.locator('.layers-actions button[aria-label="Dán lớp"]').click();
  await page.waitForTimeout(450);
  const docsAfterLayerPaste = await readActiveLayers();
  const redDoc = docsAfterLayerPaste.find((d) => d.name === "red.png");
  const redHasText = redDoc?.layers.some((l) => l.type === "text" && l.text === "Nội dung mới");
  log(
    "Sao chép layer ở khay layer và dán sang ảnh khác",
    hasCopyMenu &&
      hasPasteMenu &&
      layerCopyNotice.includes("Đã sao chép lớp") &&
      Boolean(redHasText),
    `menu=${hasCopyMenu}/${hasPasteMenu} status="${layerCopyNotice.trim()}" redHasText=${redHasText}`,
  );

  // 4. Copy Background layer ở khay layer -> dán sang blue.png
  const bgRow = page.locator(".layer-dock .layer-row").filter({ hasText: "Background" }).first();
  await bgRow.click({ button: "right" });
  await page.waitForSelector(".context-menu");
  await page.getByRole("menuitem", { name: /^Sao chép lớp/i }).click();
  await page.waitForTimeout(350);

  await page.locator('div.film-item[title="blue.png"]').click();
  await page.waitForTimeout(450);
  await page.locator('.layers-actions button[aria-label="Dán lớp"]').click();
  await page.waitForTimeout(450);
  const docsAfterBgPaste = await readActiveLayers();
  const blueDoc2 = docsAfterBgPaste.find((d) => d.name === "blue.png");
  const hasRedBgLayer = blueDoc2?.layers.some((l) => l.type === "image" && l.name === "red.png");
  log(
    "Sao chép lớp Background ở khay layer và dán sang ảnh khác",
    Boolean(hasRedBgLayer),
    `layers=${blueDoc2?.layers.map((l) => `${l.type}:${l.name}`).join(", ")}`,
  );

  // 5. Chọn nhiều layer ở khay layer (blue.png có Vùng chọn + Nội dung mới + red.png) -> Sao chép 2 lớp -> dán sang red.png bằng Ctrl+V
  const rowsBlue = page.locator(".layer-dock .layer-row");
  await rowsBlue.nth(0).click();
  await rowsBlue.nth(1).click({ modifiers: ["Control"] });
  await rowsBlue.nth(1).click({ button: "right" });
  await page.waitForSelector(".context-menu");
  await page.getByRole("menuitem", { name: /Sao chép 2 lớp/i }).click();
  await page.waitForTimeout(350);
  const multiNotice = await statusText();

  await page.locator('div.film-item[title="red.png"]').click();
  await page.waitForTimeout(450);
  const redCountBefore = await page.locator(".layer-dock .layer-row").count();
  await page.keyboard.press("Control+v");
  await page.waitForTimeout(450);
  const redCountAfter = await page.locator(".layer-dock .layer-row").count();
  log(
    "Sao chép nhiều layer ở khay layer và dán bằng Ctrl+V sang ảnh khác",
    multiNotice.includes("2 lớp") && redCountAfter === redCountBefore + 2,
    `status="${multiNotice.trim()}" rows=${redCountBefore}→${redCountAfter}`,
  );

  // 6. Ảnh ngoài mới được copy vào OS clipboard (khác với layer nội bộ) vẫn dán đúng qua menu "Dán ảnh từ clipboard"
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 120;
    c.height = 120;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#16a34a";
    ctx.fillRect(0, 0, 120, 120);
    const blob = await new Promise((resolve) => c.toBlob(resolve, "image/png"));
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  });
  const boxRed = await page.locator(".canvas-layer").first().boundingBox();
  await page.mouse.click(boxRed.x + boxRed.width * 0.9, boxRed.y + boxRed.height * 0.9, { button: "right" });
  await page.waitForSelector(".context-menu");
  await page.getByRole("menuitem", { name: /Dán ảnh.*từ clipboard/i }).click();
  await page.waitForTimeout(450);
  const docsAfterExt = await readActiveLayers();
  const redDocExt = docsAfterExt.find((d) => d.name === "red.png");
  const hasExtClipboard = redDocExt?.layers.some((l) => l.type === "image" && l.name === "clipboard.png");
  log(
    "Ảnh mới từ clipboard hệ thống (ngoài app) vẫn dán đúng",
    Boolean(hasExtClipboard),
    `layers=${redDocExt?.layers.map((l) => `${l.type}:${l.name}`).join(", ")}`,
  );

  log("Không có lỗi runtime (pageerror)", pageErrors.length === 0, pageErrors.join(" | "));
} catch (err) {
  log("Kiểm thử clipboard layer", false, String(err).slice(0, 240));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
