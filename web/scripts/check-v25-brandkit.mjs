// v2.5 W3: Brand Kit (màu, font, logo) + áp vào layer + F5.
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
await page.route("**/api/state", (route) => route.fulfill({ json: STATE }));
await page.route("**/api/jobs*", (route) => route.fulfill({ json: { jobs: [] } }));

const readPendingLayers = () =>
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
    const row = rows.find((item) => (item.layersJson || "").includes("Nội dung mới") || (item.pagesJson || "").includes("Nội dung mới")) || rows[0];
    return row ? JSON.parse(row.layersJson || "[]") : [];
  });

try {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Bắt đầu thiết kế mới" }).click();
  await page.waitForSelector(".design-drawer");
  await page.locator("#new-design-w").fill("800");
  await page.locator("#new-design-h").fill("800");
  await page.getByRole("button", { name: /Tạo thiết kế$/ }).click();
  await page.waitForTimeout(1000);
  await page.getByRole("tab", { name: "Thêm" }).click();
  await page.getByRole("button", { name: "Thêm chữ" }).click();
  await page.waitForTimeout(400);

  await page.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await page.getByRole("tab", { name: "Brand" }).click();
  await page.getByLabel("Tên màu thương hiệu").fill("Đỏ chính");
  await page.getByLabel("Mã màu thương hiệu").fill("#ff1122");
  await page.getByRole("button", { name: /Thêm màu/ }).click();
  await page.waitForTimeout(350);
  const swatchCount = await page.locator(".brand-swatch").count();
  await page.getByRole("button", { name: /Áp màu Đỏ chính/ }).click();
  await page.waitForTimeout(350);

  // add font + apply
  await page.getByLabel("Tên font thương hiệu").fill("Serif Brand");
  await page.getByLabel("Chọn font thương hiệu").selectOption("georgia");
  await page.getByRole("button", { name: /Thêm font/ }).click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /Áp font Serif Brand/ }).click();
  await page.waitForTimeout(300);

  // upload logo + insert
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 96;
    c.height = 48;
    const x = c.getContext("2d");
    x.fillStyle = "#00aa55";
    x.fillRect(0, 0, 96, 48);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.getByLabel("Tải lên logo thương hiệu").setInputFiles({
    name: "brand-logo.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await page.waitForTimeout(900);
  const logoRows = await page.locator(".brand-logo-row").count();
  const layersBefore = await page.locator(".layers-panel .layer-row").count();
  await page.getByRole("button", { name: /Chèn logo brand-logo/ }).click();
  await page.waitForTimeout(700);
  await page.getByLabel("Đóng bảng thiết kế").click();
  await page.waitForTimeout(300);
  const layersAfter = await page.locator(".layers-panel .layer-row").count();
  const quickSwatches = await page.locator(".brand-quick-row .swatch").count();
  log(
    "Thêm màu/font/logo + chèn logo layer + swatch nhanh",
    swatchCount === 1 && logoRows === 1 && layersAfter === layersBefore + 1 && quickSwatches === 1,
    `colors=${swatchCount}, logos=${logoRows}, layers=${layersBefore}→${layersAfter}, quick=${quickSwatches}`,
  );

  // verify layer props in IndexedDB after autosave
  await page.waitForTimeout(1000);
  const layers = await readPendingLayers();
  const textLayer = layers.find((l) => l.type === "text");
  const logoLayer = layers.find((l) => l.type === "logo");
  log(
    "Áp màu/font Brand vào text layer",
    Boolean(textLayer && String(textLayer.color || "").toLowerCase() === "#ff1122" && textLayer.fontId === "georgia"),
    textLayer ? `color=${textLayer.color}, fontId=${textLayer.fontId}` : "no text",
  );

  // F5 giữ brand color/font/logo + logo layer
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.waitForTimeout(1800);
  const filmLayers = await page.locator(".layers-panel .layer-row").count();
  const quickSwatchesAfter = await page.locator(".brand-quick-row .swatch").count();
  await page.getByRole("button", { name: "Thiết kế", exact: true }).click();
  await page.getByRole("tab", { name: "Brand" }).click();
  await page.waitForTimeout(400);
  const brandColorsAfter = await page.locator(".brand-swatch").count();
  const brandLogosAfter = await page.locator(".brand-logo-row").count();
  const brandFontsAfter = await page.locator(".brand-row").count();
  log(
    "F5 giữ Brand Kit + logo layer",
    filmLayers >= 3 && quickSwatchesAfter === 1 && brandColorsAfter === 1 && brandFontsAfter === 1 && brandLogosAfter === 1,
    `layers=${filmLayers}, quick=${quickSwatchesAfter}, colors=${brandColorsAfter}, fonts=${brandFontsAfter}, logos=${brandLogosAfter}`,
  );

  // Áp màu brand vào shape
  await page.getByLabel("Đóng bảng thiết kế").click();
  await page.getByRole("tab", { name: "Vẽ" }).click();
  await page.getByRole("button", { name: /^Chữ nhật$/ }).click();
  const box = await page.locator(".canvas-layer").first().boundingBox();
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  await page.locator(".brand-quick-row .swatch").first().click();
  await page.waitForTimeout(900);
  const layers2 = await readPendingLayers();
  const shape = layers2.find((l) => l.type === "shape");
  log(
    "Bấm swatch nhanh áp màu brand vào shape",
    Boolean(shape && String(shape.fill || "").toLowerCase() === "#ff1122"),
    shape ? `fill=${shape.fill}` : "no shape",
  );
} catch (err) {
  log("Kiểm thử Brand Kit", false, err instanceof Error ? err.message.slice(0, 220) : String(err));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
