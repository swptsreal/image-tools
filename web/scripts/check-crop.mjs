// Crop trực tiếp: kéo khung, khoá tỉ lệ, áp dụng đúng kích thước.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

async function makePage(browser) {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));
  await page.goto(`${BASE}/crop-image`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");

  const dataUrl = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 400;
    c.height = 200;
    const x = c.getContext("2d");
    x.fillStyle = "#ffffff";
    x.fillRect(0, 0, 400, 200);
    x.fillStyle = "#111111";
    x.fillRect(40, 40, 120, 60);
    return c.toDataURL("image/png");
  });
  await page
    .locator('.inspector-actions input[type="file"]')
    .last()
    .setInputFiles({
      name: "wide.png",
      mimeType: "image/png",
      buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
    });
  await page.waitForTimeout(900);
  return { context, page };
}

async function canvasSize(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector(".canvas-frame > canvas");
    return canvas instanceof HTMLCanvasElement ? { w: canvas.width, h: canvas.height } : null;
  });
}

const browser = await chromium.launch();

try {
  const { context, page } = await makePage(browser);
  await page.getByRole("button", { name: /^1:1$/ }).click();
  await page.waitForTimeout(300);
  await page.locator(".inspector-actions").getByRole("button", { name: /^Cắt ảnh$/i }).click();
  await page.waitForTimeout(800);
  const size = await canvasSize(page);
  const done = await page.locator(".film-meta").innerText();
  log(
    "Crop 1:1",
    size?.w === 200 && size?.h === 200 && done.includes("Đã cắt"),
    size ? `${size.w}×${size.h}` : "không có canvas",
  );
  await context.close();
} catch (err) {
  log("Crop 1:1", false, String(err).slice(0, 140));
}

try {
  const { context, page } = await makePage(browser);
  const mask = page.locator(".canvas-layer:not(.doc-layer)");
  const box = await mask.boundingBox();
  if (!box) throw new Error("không có canvas crop");

  await page.mouse.move(box.x + box.width * 0.02, box.y + box.height * 0.02);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.75, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  await page.locator(".inspector-actions").getByRole("button", { name: /^Cắt ảnh$/i }).click();
  await page.waitForTimeout(800);

  const size = await canvasSize(page);
  log(
    "Crop tự do",
    size?.w === 292 && size?.h === 146,
    size ? `${size.w}×${size.h} (mong đợi 292×146)` : "không có canvas",
  );
  await context.close();
} catch (err) {
  log("Crop tự do", false, String(err).slice(0, 140));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);

