// Kiểm tra editor: xoay nhanh trên canvas, zoom, vừa khung.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "https://image-tools.sonpt.dev";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 160)));

await page.goto(`${BASE}/compress-image`, { waitUntil: "domcontentloaded" });
await page.waitForSelector(".canvas-shell");

const dataUrl = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 400;
  c.height = 200;
  const x = c.getContext("2d");
  x.fillStyle = "#ffffff";
  x.fillRect(0, 0, 400, 200);
  x.fillStyle = "#111111";
  x.fillRect(20, 20, 120, 60);
  return c.toDataURL("image/png");
});

await page.locator('input[type="file"]').first().setInputFiles({
  name: "wide.png",
  mimeType: "image/png",
  buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
});
await page.waitForTimeout(1200);

const size = () =>
  page.evaluate(() => {
    const canvas = document.querySelector(".canvas-frame canvas:not(.canvas-overlay)");
    return canvas ? { w: canvas.width, h: canvas.height } : null;
  });

const before = await size();
console.log("trước khi xoay:", before);

await page.getByRole("button", { name: "Xoay phải 90°" }).click();
await page.waitForTimeout(2500);
const after = await size();
console.log("sau khi xoay:", after);

const rotated = Boolean(before && after && after.w === before.h && after.h === before.w);
console.log(rotated ? "PASS  xoay đổi 400×200 → 200×400" : "FAIL  xoay không đúng");

const zoomText = () => page.locator(".zoom-value").innerText();
const z0 = await zoomText();
await page.getByRole("button", { name: "Phóng to" }).click();
await page.getByRole("button", { name: "Phóng to" }).click();
await page.waitForTimeout(200);
const z1 = await zoomText();
console.log("zoom:", z0, "→", z1);
console.log(z1 !== z0 ? "PASS  zoom hoạt động" : "FAIL  zoom không đổi");

await page.getByRole("button", { name: "Vừa khung" }).click();
await page.waitForTimeout(300);
console.log("sau vừa khung:", await zoomText());

await browser.close();
process.exit(rotated && z1 !== z0 ? 0 : 1);
