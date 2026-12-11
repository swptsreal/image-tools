// Smoke test cho các tool chạy hoàn toàn ở trình duyệt.
// Chạy: node scripts/smoke-client.mjs
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, "../../fixtures/test-64x64.png");
const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";

const results = [];

function log(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
}

async function withPage(browser, path, fn) {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  try {
    await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForSelector(".canvas-shell", { timeout: 20000 });
    await fn(page);
  } finally {
    if (errors.length) {
      console.log(`  console errors on ${path}:`);
      errors.slice(0, 5).forEach((e) => console.log(`   · ${e.slice(0, 160)}`));
    }
    await context.close();
  }
}

async function upload(page, times = 1) {
  const input = page.locator('.inspector-actions input[type="file"]').last();
  const buffer = readFileSync(FIXTURE);
  const files = Array.from({ length: times }, (_, i) => ({
    name: `img-${i}.png`,
    mimeType: "image/png",
    buffer,
  }));
  await input.setInputFiles(files);
  await page.waitForTimeout(400);
}

const browser = await chromium.launch();

// ---------------------------------------------------------------- ICO / BMP
try {
  await withPage(browser, "/icon-export", async (page) => {
    await upload(page);
    await page.getByRole("button", { name: /Tạo favicon\.ico/i }).click();
    await page.waitForFunction(() => document.body.innerText.includes("Đã tạo favicon.ico"), undefined, {
      timeout: 20000,
    });
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 20000 }),
      page.getByRole("link", { name: /Tải xuống/i }).click(),
    ]);
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const buf = Buffer.concat(chunks);
    const isIco = buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0;
    log("ICO export", isIco && buf.length > 100, `${buf.length} bytes, magic=${isIco}`);
  });
} catch (err) {
  log("ICO export", false, String(err).slice(0, 120));
}

// ------------------------------------------------------------------ grid
try {
  await withPage(browser, "/grid-split", async (page) => {
    await upload(page);
    await page.getByRole("button", { name: /Tách 3×3/i }).click();
    await page.waitForFunction(() => document.body.innerText.includes("Đã tách 9 ô"), undefined, {
      timeout: 30000,
    });
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      page.getByRole("link", { name: /Tải ZIP/i }).click(),
    ]);
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const buf = Buffer.concat(chunks);
    const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
    log("Grid split", isZip && buf.length > 100, `${buf.length} bytes, zip=${isZip}`);
  });
} catch (err) {
  log("Grid split", false, String(err).slice(0, 120));
}

// ---------------------------------------------------------------- collage
try {
  await withPage(browser, "/collage", async (page) => {
    await upload(page, 2);
    await page.getByRole("button", { name: /Ghép 2 ảnh/i }).click();
    await page.waitForFunction(
      () => document.body.innerText.includes("Đã tạo bản ghép"),
      undefined,
      { timeout: 30000 },
    );
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      page.getByRole("link", { name: /Tải xuống/i }).click(),
    ]);
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const buf = Buffer.concat(chunks);
    log("Collage", buf.length > 500, `${buf.length} bytes`);
  });
} catch (err) {
  log("Collage", false, String(err).slice(0, 120));
}

// -------------------------------------------------------------- face blur
try {
  await withPage(browser, "/face-blur", async (page) => {
    await upload(page);
    await page.getByRole("button", { name: /^Phát hiện$/ }).click();
    await page.waitForFunction(
      () => {
        const t = document.body.innerText;
        return (
          /\d+ khuôn mặt, \d+ vùng chữ/.test(t) ||
          t.includes("Không tìm thấy gì để làm mờ") ||
          Boolean(document.querySelector(".notice.error"))
        );
      },
      undefined,
      { timeout: 90000 },
    );

    const errorBox = page.locator(".notice.error");
    if ((await errorBox.count()) > 0) {
      log("Face detect", false, (await errorBox.first().innerText()).slice(0, 200));
    } else {
      const text = await page.locator("body").innerText();
      const found = text.match(/\d+ khuôn mặt, \d+ vùng chữ/);
      log("Face detect", true, found ? found[0] : "0 khuôn mặt (ảnh gradient)");
    }
  });
} catch (err) {
  log("Face detect", false, String(err).slice(0, 160));
}

// --------------------------------------------------------------------- OCR
try {
  await withPage(browser, "/ocr", async (page) => {
    // Tạo ảnh có chữ ngay trong trình duyệt để test thật.
    const dataUrl = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 180;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#000000";
      ctx.font = "bold 72px sans-serif";
      ctx.fillText("HELLO 123", 24, 110);
      return canvas.toDataURL("image/png");
    });

    const buffer = Buffer.from(dataUrl.split(",")[1], "base64");
    await page
      .locator('.inspector-actions input[type="file"]')
      .last()
      .setInputFiles({ name: "text.png", mimeType: "image/png", buffer });
    await page.waitForTimeout(400);

    await page.getByRole("button", { name: /Đọc chữ/i }).click();
    await page.waitForFunction(
      () =>
        Boolean(document.querySelector("textarea")) ||
        Boolean(document.querySelector(".notice.error")) ||
        document.body.innerText.includes("Không tìm thấy chữ"),
      undefined,
      { timeout: 180000 },
    );

    const textarea = page.locator("textarea");
    if ((await textarea.count()) > 0) {
      const value = await textarea.first().inputValue();
      log("OCR", /HELLO/i.test(value), JSON.stringify(value.slice(0, 40)));
    } else {
      log("OCR", false, "không có kết quả");
    }
  });
} catch (err) {
  log("OCR", false, String(err).slice(0, 160));
}

await browser.close();

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
