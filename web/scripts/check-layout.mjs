// Canvas, inspector, filmstrip phải giữ nguyên kích thước khi đổi tool.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message.slice(0, 160)));

await page.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");
const dataUrl = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 400;
  c.height = 200;
  const x = c.getContext("2d");
  x.fillStyle = "#1e3a8a";
  x.fillRect(0, 0, 400, 200);
  return c.toDataURL("image/png");
});
await page.locator('input[type="file"]').last().setInputFiles({
  name: "a.png",
  mimeType: "image/png",
  buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
});
await page.waitForTimeout(900);

async function measure() {
  return page.evaluate(() => {
    const box = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    };
    return {
      canvas: box(".canvas-shell"),
      frame: box(".canvas-frame"),
      inspector: box(".inspector"),
      filmstrip: box(".filmstrip"),
    };
  });
}

const base = await measure();
console.log("gốc:", JSON.stringify(base));

const tools = ["Transform", "Chân dung", "Tiện ích", "Xoá vật thể", "Nén ảnh"];
const failures = [];

for (const name of tools) {
  const rail = page.locator(`.rail-btn[aria-label="${name}"]`);
  if ((await rail.count()) > 0) await rail.first().click();
  else await page.locator(`button[title="${name}"]`).first().click();
  await page.waitForTimeout(500);
  const now = await measure();
  const dock = await page.evaluate(() => ({
    dock: Boolean(document.querySelector(".layer-dock")),
    rows: document.querySelectorAll(".layer-dock .layer-row").length,
  }));
  const film = await page.evaluate(() => {
    const row = document.querySelector(".filmstrip .film-row");
    if (!(row instanceof HTMLElement)) return null;
    return {
      scrollY: row.scrollHeight - row.clientHeight,
      scrollX: row.scrollWidth - row.clientWidth,
    };
  });
  if (!dock.dock || dock.rows < 1) {
    failures.push(`${name}.layer-dock: ${JSON.stringify(dock)}`);
  }
  if (film && film.scrollY > 1) {
    failures.push(`${name}.film-row scroll dọc: ${film.scrollY}px`);
  }
  for (const key of ["canvas", "inspector", "filmstrip"]) {
    if (now[key]?.w !== base[key]?.w || now[key]?.h !== base[key]?.h) {
      failures.push(`${name}.${key}: ${JSON.stringify(base[key])} → ${JSON.stringify(now[key])}`);
    }
  }
  console.log(`${name}:`, JSON.stringify(now));
}

if (failures.length === 0) {
  console.log("PASS  canvas/inspector/filmstrip cố định khi đổi tool");
} else {
  console.log("FAIL  " + failures.join(" · "));
}

await browser.close();
process.exit(failures.length === 0 ? 0 : 1);
