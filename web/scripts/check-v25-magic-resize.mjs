// v2.5 W4: Magic Resize — preview, cover/contain, smart anchor, all pages, undo, F5.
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
  usage: { used: 0, limit: 100, remaining: 100, resetAt: Date.now() + 86400000 },
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 180)));
page.on("dialog", (d) => void d.accept());
await page.route("**/api/state", (route) => route.fulfill({ json: STATE }));
await page.route("**/api/jobs*", (route) => route.fulfill({ json: { jobs: [] } }));

const readLayers = () =>
  page.evaluate(async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open("image-tools", 1);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const rows = await new Promise((res, rej) => {
      const tx = db.transaction("pending", "readonly");
      const rq = tx.objectStore("pending").getAll();
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
    const row = rows.find((r) => (r.layersJson || "").includes('"shape"')) || rows[0];
    return row ? JSON.parse(row.layersJson || "[]") : [];
  });

const canvasDims = async () => [
  Number(await page.locator(".canvas-frame canvas").first().getAttribute("width")),
  Number(await page.locator(".canvas-frame canvas").first().getAttribute("height")),
];

const sampleCanvas = (x, y) =>
  page.evaluate(
    ({ x, y }) => {
      const c = document.querySelector(".canvas-layer");
      const ctx = c.getContext("2d");
      const d = ctx.getImageData(x, y, 1, 1).data;
      return [d[0], d[1], d[2], d[3]];
    },
    { x, y },
  );

async function openPagesTab() {
  await page.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await page.waitForSelector(".design-drawer");
  await page.getByRole("tab", { name: "Trang & kích thước" }).click();
  await page.waitForTimeout(250);
}

async function magicResize(w, h, { scope = "page", layout = "smart", bg = "cover", fill } = {}) {
  await page.locator("#resize-w").fill(String(w));
  await page.locator("#resize-h").fill(String(h));
  await page.locator("#resize-scope").selectOption(scope);
  await page.locator("#resize-layout").selectOption(layout);
  await page.locator("#resize-bgmode").selectOption(bg);
  if (fill) {
    await page.locator("#resize-fill").fill(fill);
  }
  await page.getByRole("button", { name: /Áp dụng/ }).click();
  await page.waitForTimeout(1500);
}

try {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Bắt đầu thiết kế mới" }).click();
  await page.waitForSelector(".design-drawer");
  await page.locator("#new-design-w").fill("1080");
  await page.locator("#new-design-h").fill("1080");
  await page.locator("#new-design-color").fill("#1e3a8a");
  await page.getByRole("button", { name: /Tạo thiết kế$/ }).click();
  await page.waitForTimeout(1100);
  await page.waitForFunction(() => document.querySelector(".canvas-frame canvas")?.width === 1080);

  // 1. Preview + contain fill đỏ
  await openPagesTab();
  await page.locator("#resize-w").fill("1080");
  await page.locator("#resize-h").fill("1920");
  await page.locator("#resize-bgmode").selectOption("contain");
  await page.locator("#resize-fill").fill("#ff0000");
  await page.getByRole("button", { name: /Xem trước/ }).click();
  await page.waitForTimeout(1000);
  const previewCount = await page.locator(".magic-preview img").count();
  await page.getByRole("button", { name: /Áp dụng/ }).click();
  await page.waitForTimeout(1500);
  const dimsContain = await canvasDims();
  await page.waitForTimeout(200);
  const corner = await sampleCanvas(4, 4);
  const center = await sampleCanvas(540, 960);
  const redCorner = corner[0] > 200 && corner[1] < 60 && corner[2] < 60;
  const blueCenter = center[2] > 90 && center[0] < 90;
  log(
    "Magic Resize contain: preview + nền fill đỏ, ảnh giữa xanh",
    previewCount === 1 && dimsContain[0] === 1080 && dimsContain[1] === 1920 && redCorner && blueCenter,
    `dims=${dimsContain.join("x")}, corner=${corner.join(",")}, center=${center.join(",")}`,
  );

  // 2. Undo trở lại 1080×1080
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(1000);
  const dimsUndo = await canvasDims();
  log("Undo Magic Resize trả lại kích thước cũ", dimsUndo[0] === 1080 && dimsUndo[1] === 1080, dimsUndo.join("x"));

  // 3. Smart anchor với shape giữa trang + nhân bản trang
  await page.getByRole("tab", { name: "Vẽ" }).click();
  await page.getByRole("button", { name: /^Chữ nhật$/ }).click();
  const box = await page.locator(".canvas-layer").first().boundingBox();
  await page.mouse.move(box.x + box.width * 0.36, box.y + box.height * 0.36);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.56, box.y + box.height * 0.56, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(1100);
  const beforeShape = (await readLayers()).find((l) => l.type === "shape");
  await page.locator(".page-add").click();
  await page.waitForTimeout(800);

  await openPagesTab();
  const scopeAllSelected = await page.locator("#resize-scope").selectOption("all");
  await magicResize(1080, 1920, { scope: "all", layout: "smart", bg: "cover" });
  const dimsAll = await canvasDims();
  if ((await page.locator(".page-chip").nth(0).getAttribute("aria-current")) !== "page") {
    await page.locator(".page-chip").nth(0).click();
    await page.waitForTimeout(700);
  }
  const afterLayers = await readLayers();
  const afterShape = afterLayers.find((l) => l.type === "shape");
  const centered =
    afterShape &&
    beforeShape &&
    Math.abs(afterShape.height - beforeShape.height) <= 1 &&
    Math.abs(afterShape.width - beforeShape.width) <= 1 &&
    Math.abs(afterShape.x - (1080 - afterShape.width) / 2) <= 2 &&
    Math.abs(afterShape.y - (1920 - afterShape.height) / 2) <= 2;
  log(
    "Smart Resize giữ layer giữa trang (neo center) + all pages",
    Array.isArray(scopeAllSelected) &&
      scopeAllSelected[0] === "all" &&
      dimsAll[0] === 1080 &&
      dimsAll[1] === 1920 &&
      Boolean(centered),
    afterShape && beforeShape
      ? `scope=${JSON.stringify(scopeAllSelected)}, dims=${dimsAll.join("x")}, before=${beforeShape.x},${beforeShape.y},${beforeShape.width}x${beforeShape.height} after=${afterShape.x},${afterShape.y},${afterShape.width}x${afterShape.height}`
      : "no shape",
  );

  // Trang 2 cũng được resize
  await page.locator(".page-chip").nth(1).click();
  await page.waitForTimeout(700);
  const dimsPage2 = await canvasDims();
  log("Trang 2 nhận kích thước mới khi scope=all", dimsPage2[0] === 1080 && dimsPage2[1] === 1920, dimsPage2.join("x"));

  // Undo all pages một lần
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(1000);
  const dimsUndo2 = await canvasDims();
  log("Undo all pages trả về 1080×1080", dimsUndo2[0] === 1080 && dimsUndo2[1] === 1080, dimsUndo2.join("x"));

  // F5 giữ kích thước
  await page.waitForTimeout(1200);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.waitForTimeout(1800);
  const dimsReload = await canvasDims();
  const chipsReload = await page.locator(".page-chip").count();
  log("F5 giữ kích thước Magic Resize + 2 trang", dimsReload[0] === 1080 && dimsReload[1] === 1080 && chipsReload === 2, `dims=${dimsReload.join("x")}, chips=${chipsReload}`);
} catch (err) {
  log("Kiểm thử Magic Resize", false, err instanceof Error ? err.message.slice(0, 240) : String(err));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
