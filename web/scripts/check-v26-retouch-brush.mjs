// v2.6 Phase 1: Clone Stamp (C) & Spot Healing (J) trong inspector riêng "Clone & Vá mụn" — non-destructive Retouch layer + Undo + F5.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:8787";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await page.goto(`${BASE}/edit`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");

// 0. Edit KHÔNG còn nút Clone Stamp / Spot Healing trong quick toolbar / inspector Edit.
const editCloneCount = await page.locator('.editor-toolbar button[aria-label="Clone Stamp"]').count();
const editHealCount = await page.locator('.editor-toolbar button[aria-label="Spot Healing"]').count();
const editRetouchBox = await page.locator(".retouch-box").count();
log(
  "Edit không còn chứa Clone/Heal gây rối",
  editCloneCount === 0 && editHealCount === 0 && editRetouchBox === 0,
  `clone=${editCloneCount} heal=${editHealCount} box=${editRetouchBox}`,
);

// Ảnh test: nền xanh (#0284c7), bên trái có hình vuông đỏ (#ef4444), giữa có chấm đen (#000000) để test Spot Heal.
const imgUrl = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 400;
  c.height = 300;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#0284c7";
  ctx.fillRect(0, 0, 400, 300);
  ctx.fillStyle = "#ef4444";
  ctx.fillRect(40, 100, 80, 80);
  ctx.fillStyle = "#000000";
  ctx.beginPath();
  ctx.arc(280, 150, 10, 0, Math.PI * 2);
  ctx.fill();
  return c.toDataURL("image/png");
});

const [chooser] = await Promise.all([
  page.waitForEvent("filechooser"),
  page.getByRole("button", { name: "Thêm ảnh" }).click(),
]);
await chooser.setFiles({
  name: "retouch.png",
  mimeType: "image/png",
  buffer: Buffer.from(imgUrl.split(",")[1], "base64"),
});
await page.waitForTimeout(900);

// Đọc pixel hiển thị cuối cùng (nền + DocumentOverlay).
const sampleVisiblePixel = (nx, ny) =>
  page.evaluate(
    ([fx, fy]) => {
      const base = document.querySelector(".canvas-frame > canvas");
      const docLayer = document.querySelector(".canvas-layer.doc-layer");
      const out = document.createElement("canvas");
      out.width = base.width;
      out.height = base.height;
      const ctx = out.getContext("2d");
      ctx.drawImage(base, 0, 0);
      if (docLayer && docLayer.width > 0) {
        ctx.drawImage(docLayer, 0, 0, out.width, out.height);
      }
      const d = ctx.getImageData(
        Math.floor(out.width * fx),
        Math.floor(out.height * fy),
        1,
        1,
      ).data;
      return [d[0], d[1], d[2]];
    },
    [nx, ny],
  );

// 1. Phím J mở tab "Vá mụn" trong nhóm Chân dung và xoá chấm đen.
await page.keyboard.press("j");
await page.waitForTimeout(350);
const title = await page.locator(".inspector-title").innerText();
const healSelected = await page
  .getByRole("tablist", { name: "Công cụ Chân dung" })
  .getByRole("tab", { name: "Vá mụn" })
  .getAttribute("aria-selected");

const liveCanvas = page.locator(".retouch-live");
const box = await liveCanvas.boundingBox();
if (!box) throw new Error("Không thấy canvas retouch");

const beforeDot = await sampleVisiblePixel(0.7, 0.5);
await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.5);
await page.waitForTimeout(600);
const afterDot = await sampleVisiblePixel(0.7, 0.5);
const hasRetouchLayer = await page
  .locator(".layers-panel .layer-row")
  .filter({ hasText: "Retouch" })
  .count();
log(
  "Phím J mở Vá mụn (Chân dung), xoá chấm đen & tạo layer Retouch",
  /Vá mụn/.test(title) &&
    healSelected === "true" &&
    beforeDot[2] < 30 &&
    afterDot[2] > 140 &&
    hasRetouchLayer === 1,
  `title="${title}" before=${beforeDot} after=${afterDot} layers=${hasRetouchLayer}`,
);

// 2. Phím C mở rail tool riêng Clone Stamp: Alt+Click vào ô đỏ (0.20, 0.47) → vẽ sang (0.50, 0.47).
await page.keyboard.press("c");
await page.waitForTimeout(250);
const cloneTitle = await page.locator(".inspector-title").innerText();
const cloneRailActive = await page
  .locator('.rail-btn[aria-label="Clone Stamp"]')
  .getAttribute("aria-pressed");
const cloneBox = await page.locator(".retouch-live").boundingBox();
await page.keyboard.down("Alt");
await page.mouse.click(cloneBox.x + cloneBox.width * 0.2, cloneBox.y + cloneBox.height * 0.47);
await page.keyboard.up("Alt");
await page.waitForTimeout(200);
const beforeClone = await sampleVisiblePixel(0.5, 0.47);
await page.mouse.click(cloneBox.x + cloneBox.width * 0.5, cloneBox.y + cloneBox.height * 0.47);
await page.waitForTimeout(600);
const afterClone = await sampleVisiblePixel(0.5, 0.47);
log(
  "Clone Stamp (C) mở rail tool riêng, Alt+Click lấy mẫu & nhân bản đỏ",
  /Clone Stamp/.test(cloneTitle) &&
    cloneRailActive === "true" &&
    beforeClone[0] < 40 &&
    afterClone[0] > 180,
  `title="${cloneTitle}" railActive=${cloneRailActive} before=${beforeClone} after=${afterClone}`,
);

// 3. F5 giữ nguyên layer Retouch & Undo hoàn tác nét Clone.
await page.waitForTimeout(1100);
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
await page.waitForTimeout(1800);
// Sau F5 mở lại Retouch hoặc đọc layer ngay trên editor.
const retouchAfterF5 = await page
  .locator(".layers-panel .layer-row")
  .filter({ hasText: "Retouch" })
  .count();
await page.keyboard.press("Control+z");
await page.waitForTimeout(600);
const afterUndo = await page.evaluate(() => {
  const base = document.querySelector(".canvas-frame > canvas");
  const overlay =
    document.querySelector(".canvas-layer.doc-layer") ??
    document.querySelector(".canvas-layer");
  const out = document.createElement("canvas");
  out.width = base.width;
  out.height = base.height;
  const ctx = out.getContext("2d");
  ctx.drawImage(base, 0, 0);
  if (overlay && overlay.width > 0) {
    ctx.drawImage(overlay, 0, 0, out.width, out.height);
  }
  const d = ctx.getImageData(
    Math.floor(out.width * 0.5),
    Math.floor(out.height * 0.47),
    1,
    1,
  ).data;
  return [d[0], d[1], d[2]];
});
log(
  "F5 giữ layer Retouch & Undo hoàn tác nét Clone",
  retouchAfterF5 === 1 && afterUndo[0] < 40,
  `retouchF5=${retouchAfterF5} afterUndo=${afterUndo}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
