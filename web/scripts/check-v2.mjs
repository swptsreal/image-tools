// Kiểm tra các tool client mới của v2.0: nén KB, chỉnh màu, che thông tin, nền & khung.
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

async function open(browser, path) {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));
  await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".canvas-shell");
  await page.waitForSelector(".inspector-actions");
  return { context, page };
}

async function upload(page, name = "a.png") {
  await page
    .locator('.inspector-actions input[type="file"]')
    .last()
    .setInputFiles({ name, mimeType: "image/png", buffer: readFileSync(FIXTURE) });
  await page.waitForTimeout(700);
}

async function apply(page, label) {
  await page
    .locator(".inspector-actions")
    .getByRole("button", { name: new RegExp(`^${label}$`, "i") })
    .click();
}

const browser = await chromium.launch();

// ------------------------------------------------------------ nén theo KB
try {
  const { context, page } = await open(browser, "/compress-to-size");
  let downloads = 0;
  page.on("download", () => downloads++);
  await upload(page);

  await page.locator(".inspector-body input[type=number]").first().fill("100");
  await page.locator(".inspector-body select").first().selectOption("image/webp");
  await page.waitForFunction(() => document.body.innerText.includes("Mục tiêu 100 KB"), undefined, {
    timeout: 30000,
  });
  await page.waitForFunction(() => !document.querySelector(".canvas-busy"), undefined, {
    timeout: 30000,
  });

  const info = await page.locator(".film-meta").innerText();
  const kb = Number((info.match(/([\d.]+) KB/) ?? [])[1] ?? 999);
  await apply(page, "Nén ảnh");
  await page.waitForTimeout(800);
  const after = await page.locator(".film-meta").innerText();
  log(
    "Nén KB",
    kb <= 110 && after.length > 0 && downloads === 0,
    `${info.replace(/\s+/g, " ").trim()} · download=${downloads}`,
  );
  await context.close();
} catch (err) {
  log("Nén KB", false, String(err).slice(0, 140));
}

// ---------------------------------------------------------- chỉnh màu live
try {
  const { context, page } = await open(browser, "/adjust-image");
  let downloads = 0;
  page.on("download", () => downloads++);
  await upload(page);

  await page.getByRole("button", { name: /^Ấm$/ }).click();
  await page.waitForTimeout(900);
  await page.waitForFunction(() => !document.querySelector(".canvas-busy"), undefined, {
    timeout: 30000,
  });

  await apply(page, "Chỉnh màu");
  await page.waitForTimeout(700);
  const done = await page.locator(".inspector-body").innerText();
  log("Chỉnh màu live", done.includes("Đã áp dụng"), done.replace(/\s+/g, " ").trim().slice(0, 70));
  await context.close();
} catch (err) {
  log("Chỉnh màu live", false, String(err).slice(0, 140));
}

// -------------------------------------------------------------- che thông tin
try {
  const { context, page } = await open(browser, "/redact");
  let downloads = 0;
  page.on("download", () => downloads++);
  await upload(page);
  await page.waitForTimeout(400);

  const mask = page.locator(".canvas-layer:not(.doc-layer)");
  const box = await mask.boundingBox();
  if (!box) throw new Error("không có canvas mask");
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.65, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(700);

  await apply(page, "Che thông tin");
  await page.waitForTimeout(600);
  const done = await page.locator(".film-meta").innerText();
  const center = await page.evaluate(() => {
    const canvas = document.querySelector(".canvas-frame > canvas");
    if (!(canvas instanceof HTMLCanvasElement)) return null;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const px = ctx.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data;
    return [px[0], px[1], px[2]];
  });
  log(
    "Che thông tin",
    done.includes("Đã che") && Boolean(center && center[0] < 20 && center[1] < 20 && center[2] < 20),
    `${done.replace(/\s+/g, " ").trim().slice(0, 50)} · pixel=${center?.join(",")}`,
  );
  await context.close();
} catch (err) {
  log("Che thông tin", false, String(err).slice(0, 140));
}

// --------------------------------------------------------------- nền & khung
try {
  const { context, page } = await open(browser, "/canvas");
  await upload(page);
  await page.getByRole("button", { name: /^1:1$/ }).click();
  await page.waitForTimeout(600);
  await page.waitForFunction(() => !document.querySelector(".canvas-busy"), undefined, {
    timeout: 30000,
  });
  await apply(page, "Tạo khung");
  await page.waitForTimeout(700);

  const size = await page.evaluate(() => {
    const canvas = document.querySelector(".canvas-frame > canvas");
    return canvas instanceof HTMLCanvasElement ? { w: canvas.width, h: canvas.height } : null;
  });
  log(
    "Nền & khung 1:1",
    Boolean(size && size.w === size.h),
    size ? `${size.w}×${size.h}` : "không có canvas",
  );
  await context.close();
} catch (err) {
  log("Nền & khung 1:1", false, String(err).slice(0, 140));
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);

