// Test cho các tính năng thêm ở vòng này: watermark logo, làm mờ chữ, inpaint giữ kích thước.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, "../../fixtures/test-64x64.png");
const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";

const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

async function newPage(browser) {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));
  return { context, page };
}

async function makeImage(page, width, height, draw) {
  const dataUrl = await page.evaluate(
    ({ w, h, kind }) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (kind === "logo") {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = "#e11d48";
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#111111";
        ctx.font = "bold 48px sans-serif";
        ctx.fillText("CCCD 012345678901", 10, h / 2 + 16);
        ctx.fillStyle = "#2563eb";
        ctx.fillRect(0, 0, w, 10);
      }
      return canvas.toDataURL("image/png");
    },
    { w: width, h: height, kind: draw },
  );
  return Buffer.from(dataUrl.split(",")[1], "base64");
}

const browser = await chromium.launch();

// ------------------------------------------------------------ watermark logo
try {
  const { context, page } = await newPage(browser);
  await page.goto(`${BASE}/watermark-logo`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");

  const picker = page.locator('.inspector-actions input[type="file"]').last();
  const raw = readFileSync(FIXTURE);
  await picker.setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: raw },
    { name: "b.png", mimeType: "image/png", buffer: raw },
  ]);
  await page.waitForTimeout(400);

  const logo = await makeImage(page, 96, 96, "logo");
  await page
    .locator('.inspector-body input[type="file"]')
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: logo });
  await page.waitForTimeout(400);

  await page.keyboard.press("Control+s");
  await page.waitForTimeout(500);
  await page.waitForFunction(
    () =>
      document
        .querySelector(".inspector-actions .quota-note")
        ?.textContent?.includes("Đã tự lưu") ?? false,
    undefined,
    { timeout: 10000 },
  );

  await page.locator(".topbar").getByRole("button", { name: /Tải xuống/i }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 20000 }),
    page.locator(".download-pop").getByRole("button", { name: /Tải ảnh này/i }).click(),
  ]);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const buf = Buffer.concat(chunks);
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  log("Watermark logo", isPng && buf.length > 500, `${buf.length} bytes, png=${isPng}`);
  await context.close();
} catch (err) {
  log("Watermark logo", false, String(err).slice(0, 140));
}

// ------------------------------------------------------------ blur with text
try {
  const { context, page } = await newPage(browser);
  await page.goto(`${BASE}/face-blur`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");

  const image = await makeImage(page, 640, 200, "text");
  await page
    .locator('.inspector-actions input[type="file"]')
    .last()
    .setInputFiles({
      name: "text.png",
      mimeType: "image/png",
      buffer: image,
    });
  await page.waitForTimeout(400);

  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /^Phát hiện$/ }).click();

  try {
    await page.waitForFunction(
      () => /\d+ khuôn mặt, \d+ vùng chữ/.test(document.body.innerText),
      undefined,
      { timeout: 180000 },
    );
  } catch (err) {
    console.log("---- nội dung trang ----");
    console.log((await page.locator(".inspector").innerText()).slice(-700));
    throw err;
  }

  const text = await page.locator("body").innerText();
  const match = text.match(/(\d+) khuôn mặt, (\d+) vùng chữ/);
  const textBoxes = match ? Number(match[2]) : 0;
  log("Blur text (OCR)", textBoxes > 0, match ? match[0] : "không đọc được kết quả");

  await page.getByRole("button", { name: /^Làm mờ$/ }).click();
  await page.waitForFunction(
    () => document.body.innerText.includes("Đã áp dụng làm mờ"),
    undefined,
    { timeout: 30000 },
  );

  await page.locator(".topbar").getByRole("button", { name: /Tải xuống/i }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 30000 }),
    page.locator(".download-pop").getByRole("button", { name: /Tải ảnh này/i }).click(),
  ]);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  log("Blur apply", Buffer.concat(chunks).length > 500, `${Buffer.concat(chunks).length} bytes`);
  await context.close();
} catch (err) {
  log("Blur text (OCR)", false, String(err).slice(0, 140));
}

// ---------------------------------------------------------------- inpaint size
try {
  const { context, page } = await newPage(browser);
  await page.goto(`${BASE}/inpaint`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");

  const image = await makeImage(page, 320, 240, "text");
  await page
    .locator('.inspector-actions input[type="file"]')
    .last()
    .setInputFiles({
      name: "photo.png",
      mimeType: "image/png",
      buffer: image,
    });
  await page.waitForTimeout(1200);

  await page.waitForFunction(() => {
    const mask = document.querySelector(".canvas-layer:not(.doc-layer)");
    return mask instanceof HTMLCanvasElement && mask.width > 0;
  }, undefined, { timeout: 30000 });

  const mask = page.locator(".canvas-layer:not(.doc-layer)");
  const box = await mask.boundingBox();
  if (!box) throw new Error("không lấy được canvas");

  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx - 25, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 25, cy, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(200);

  await page
    .locator(".inspector-actions")
    .getByRole("button", { name: /^Xoá vật thể$/ })
    .click();
  await page.waitForFunction(
    () => document.body.innerText.includes("Đã xoá vật thể"),
    undefined,
    { timeout: 300000 },
  );

  const size = await page.evaluate(() => {
    const canvas = document.querySelector(".canvas-frame > canvas");
    return canvas instanceof HTMLCanvasElement
      ? { w: canvas.width, h: canvas.height }
      : null;
  });
  log(
    "Inpaint giữ kích thước",
    size?.w === 320 && size?.h === 240,
    size ? `${size.w}×${size.h} (mong đợi 320×240)` : "không có ảnh",
  );
  await context.close();
} catch (err) {
  log("Inpaint giữ kích thước", false, String(err).slice(0, 140));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);



