// Đổi tool không được để canvas trống ở frame đầu tiên.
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
  x.fillStyle = "#ef4444";
  x.fillRect(0, 0, 400, 200);
  return c.toDataURL("image/png");
});
await page.locator('input[type="file"]').last().setInputFiles({
  name: "red.png",
  mimeType: "image/png",
  buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
});
await page.waitForTimeout(900);

const tools = [
  "Nén theo KB",
  "Cắt ảnh",
  "Chỉnh màu & filter",
  "Che thông tin",
  "Nền & khung",
  "Edit",
  "Làm mờ khuôn mặt",
  "Xuất ICO / BMP",
  "Tách lưới",
  "Nén ảnh",
];

const failures = [];
for (const name of tools) {
  const rail = page.locator(`.rail-btn[aria-label="${name}"]`);
  if ((await rail.count()) > 0) await rail.first().click();
  else await page.locator(`button[title="${name}"]`).first().click();

  const painted = await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => {
          const canvas = document.querySelector(".canvas-frame > canvas");
          if (!(canvas instanceof HTMLCanvasElement)) return resolve(0);
          const data = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
          if (!data) return resolve(0);
          let count = 0;
          for (let i = 0; i < data.length; i += 40) {
            if (data[i + 3] > 0 && data[i] > 150) count++;
          }
          resolve(count);
        });
      }),
  );
  if (painted < 10) failures.push(`${name} (${painted})`);
  await page.waitForTimeout(120);
}

if (failures.length === 0) {
  console.log(`PASS  không nháy canvas trắng qua ${tools.length} tool`);
} else {
  console.log(`FAIL  canvas trống: ${failures.join(", ")}`);
}

await browser.close();
process.exit(failures.length === 0 ? 0 : 1);
