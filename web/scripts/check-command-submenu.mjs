// Kiểm tra Command Palette (Ctrl+Shift+P, tìm tiếng Việt không dấu) và Submenu Context Menu.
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

const imgUrl = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 400;
  c.height = 300;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#0f766e";
  ctx.fillRect(0, 0, 400, 300);
  return c.toDataURL("image/png");
});

const [chooser] = await Promise.all([
  page.waitForEvent("filechooser"),
  page.getByRole("button", { name: "Thêm ảnh" }).click(),
]);
await chooser.setFiles({
  name: "cmd.png",
  mimeType: "image/png",
  buffer: Buffer.from(imgUrl.split(",")[1], "base64"),
});
await page.waitForTimeout(800);

// 1. Ctrl+Shift+P mở Command Palette, tìm không dấu "phoi canh" → chuyển sang Crop tab Phối cảnh.
await page.keyboard.press("Control+Shift+P");
await page.waitForSelector(".cmd-palette");
await page.locator(".cmd-input").fill("phoi canh");
await page.waitForTimeout(150);
const topCmd = await page.locator(".cmd-item").first().innerText();
await page.keyboard.press("Enter");
await page.waitForTimeout(450);

const perspSelected = await page
  .getByRole("tab", { name: "Phối cảnh" })
  .getAttribute("aria-selected");
log(
  "Command Palette (Ctrl+Shift+P) tìm không dấu → mở tab Phối cảnh",
  topCmd.includes("Chỉnh phối cảnh") && perspSelected === "true",
  `top="${topCmd.replace(/\s+/g, " ").trim()}" selected=${perspSelected}`,
);

// 2. Ctrl+K vẫn mở/đóng Trợ lý AI (không bị xung đột với Command Palette).
await page.keyboard.press("Control+k");
await page.waitForTimeout(250);
const agentOpen = (await page.locator(".agent-panel").count()) === 1;
await page.keyboard.press("Control+k");
await page.waitForTimeout(200);
log("Ctrl+K giữ nguyên cho Trợ lý AI", agentOpen, `agentOpen=${agentOpen}`);

// 3. Dùng Command Palette gõ "ma qr" → mở Edit và bật modal QR.
await page.keyboard.press("Control+Shift+P");
await page.waitForSelector(".cmd-palette");
await page.locator(".cmd-input").fill("ma qr");
await page.waitForTimeout(150);
await page.keyboard.press("Enter");
await page.waitForSelector(".qr-modal");
const qrOpen = (await page.locator(".qr-modal").count()) === 1;
await page.keyboard.press("Escape");
await page.waitForTimeout(200);
log("Command Palette mở nhanh modal QR", qrOpen);

// 4. Submenu Context Menu trong LayerDock: mở submenu Hoà trộn (Blend) → chọn Multiply.
await page.getByRole("tab", { name: "Thêm" }).click();
await page.getByRole("button", { name: /Thêm chữ/i }).click();
await page.waitForTimeout(500);
const textRow = page
  .locator(".layer-dock .layer-row")
  .filter({ hasText: "Nội dung mới" })
  .first();
await textRow.click({ button: "right" });
await page.waitForSelector(".context-menu");
await page.getByRole("menuitem", { name: /Hoà trộn/i }).hover();
await page.waitForSelector(".context-submenu");
await page.getByRole("menuitem", { name: "Multiply" }).click();
await page.waitForTimeout(400);

const blendValue = await page.locator(".layer-blend select").inputValue();
log(
  "Submenu Context Menu (Blend → Multiply)",
  blendValue === "multiply",
  `blend=${blendValue}`,
);

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} pass`);
process.exit(failed === 0 ? 0 : 1);
