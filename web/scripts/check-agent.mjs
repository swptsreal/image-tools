// Smoke test AI agent với Gemini mock — KHÔNG gọi API thật, không tốn phí.
// Chạy: cd web && node scripts/check-agent.mjs
// Cần Vite dev server: npm run dev (cổng 5173) hoặc BASE_URL trỏ tới server.

import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:5173";
const results = [];
const log = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const state = {
  public: true,
  config: {
    fileTtlHours: 24,
    maxUploadMb: 25,
    avifMaxDim: 1200,
    dailyLimit: 100,
    perIpLimit: 60,
  },
  usage: { used: 0, limit: 100, remaining: 100, resetAt: Date.now() + 86400000 },
};

const browser = await chromium.launch({ channel: "chrome" });

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on("pageerror", (error) => console.log("PAGEERROR", error.message.slice(0, 200)));

  let plannerCalls = 0;
  let imageCalls = 0;
  let realGeminiCalls = 0;
  let textSignatureSeen = false;
  let editSignatureSeen = false;
  const imageBase64 = readFileSync(
    fileURLToPath(new URL("../../fixtures/test-64x64.png", import.meta.url)),
  ).toString("base64");

  // Bất kỳ request Gemini nào không được mock đều bị chặn (an toàn chi phí).
  await page.route("**generativelanguage.googleapis.com/**", async (route) => {
    realGeminiCalls += 1;
    await route.abort("blockedbyclient");
  });

  await page.route("**/api/state", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(state),
    }),
  );

  await page.route("**/models/*:generateContent", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "x-goog-api-key,content-type",
        },
      });
      return;
    }
    const url = route.request().url();
    if (/flash-image/.test(url)) {
      imageCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({
          candidates: [
            {
              content: {
                role: "model",
                parts: [{ inlineData: { mimeType: "image/png", data: imageBase64 } }],
              },
              finishReason: "STOP",
            },
          ],
          usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 1290 },
        }),
      });
      return;
    }

    plannerCalls += 1;
    const call = plannerCalls;
    const post = route.request().postDataJSON();
    const modelParts = (post?.contents ?? [])
      .filter((content) => content?.role === "model")
      .flatMap((content) => content?.parts ?? []);
    if (modelParts.some((part) => part?.functionCall?.name === "add_text_layer" && part?.thoughtSignature === "sig-text")) {
      textSignatureSeen = true;
    }
    if (modelParts.some((part) => part?.functionCall?.name === "generate_edit" && part?.thoughtSignature === "sig-edit")) {
      editSignatureSeen = true;
    }
    let body;
    if (call === 1) {
      body = {
        candidates: [
          {
            content: {
              role: "model",
              parts: [
                {
                  thoughtSignature: "sig-text",
                  functionCall: {
                    name: "add_text_layer",
                    args: { text: "Xin chào", x: 20, y: 20, fontSize: 64, color: "#FF3B30" },
                  },
                },
                {
                  functionCall: {
                    name: "add_shape_layer",
                    args: { shape: "rect", x: 40, y: 120, width: 200, height: 80, fill: "#5b8cff" },
                  },
                },
              ],
            },
            finishReason: "STOP",
          },
        ],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 },
      };
    } else if (call === 3) {
      body = {
        candidates: [
          {
            content: {
              role: "model",
              parts: [
                {
                  thoughtSignature: "sig-edit",
                  functionCall: {
                    name: "generate_edit",
                    args: { prompt: "Đổi toàn bộ ảnh sang màu đỏ" },
                  },
                },
              ],
            },
            finishReason: "STOP",
          },
        ],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20 },
      };
    } else {
      body = {
        candidates: [
          {
            content: {
              role: "model",
              parts: [{ text: call === 2 ? "Đã thêm chữ và hình." : "Đã xử lý xong." }],
            },
            finishReason: "STOP",
          },
        ],
        usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 10 },
      };
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(body),
    });
  });

  await page.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".editor", { timeout: 15000 });

  // Ảnh mẫu 400×300.
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 300;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#f2f2f2";
    ctx.fillRect(0, 0, 400, 300);
    ctx.fillStyle = "#2f6bff";
    ctx.fillRect(100, 80, 200, 140);
    return canvas.toDataURL("image/png");
  });
  await page
    .locator('input[type="file"]')
    .last()
    .setInputFiles({
      name: "agent.png",
      mimeType: "image/png",
      buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
    });
  await page.waitForTimeout(600);

  // Mở panel.
  await page.getByRole("button", { name: "Trợ lý AI", exact: true }).click();
  await page.waitForSelector(".agent-panel");

  // Cấu hình key giả (không gọi mạng).
  await page.locator('.agent-field input[type="password"]').first().fill("AQ.test-key-agent");
  await page.locator('.agent-field input[type="password"]').nth(1).fill("test123");
  await page.getByRole("button", { name: /Lưu & mở khoá/ }).click();
  await page.waitForSelector(".agent-compose textarea", { timeout: 10000 });

  // Gửi prompt → consent → agent chạy với mock.
  await page.locator(".agent-compose textarea").fill("Thêm chữ Xin chào và một hình chữ nhật");
  await page.locator(".agent-send").click();
  await page.getByRole("button", { name: /Đồng ý & tiếp tục/ }).click();
  await page.waitForSelector(".agent-step", { timeout: 15000 });
  await page.waitForFunction(
    () => document.querySelector(".agent-body")?.textContent?.includes("Đã xong"),
    undefined,
    { timeout: 20000 },
  );

  const layerNames = await page.locator(".layer-name").allInnerTexts();
  log(
    "Agent thêm text layer",
    layerNames.some((name) => name.includes("Xin chào")),
    layerNames.join(" | ").slice(0, 120),
  );
  log(
    "Agent thêm shape layer",
    layerNames.some((name) => name.toLowerCase() === "rect"),
    layerNames.join(" | ").slice(0, 120),
  );
  await page.waitForFunction(
    () => document.querySelector(".status-footer")?.textContent?.includes("AI đã xong."),
    undefined,
    { timeout: 5000 },
  );
  const footerText = await page.locator(".status-footer").innerText();
  log("Footer báo AI xong", footerText.includes("AI đã xong."), footerText.slice(0, 100));
  log("Planner gọi 2 lần", plannerCalls === 2, `plannerCalls=${plannerCalls}`);
  log("thoughtSignature của text call được giữ", textSignatureSeen);
  log("Không gọi Gemini thật", realGeminiCalls === 0, `realCalls=${realGeminiCalls}`);

  // Batch history: 1 lần undo phải xoá cả 2 layer.
  await page.locator(".agent-undo").click();
  await page.waitForTimeout(500);
  const afterUndo = await page.locator(".layer-name").allInnerTexts();
  log(
    "Hoàn tác lệnh xoá cả 2 layer",
    !afterUndo.some((name) => name.includes("Xin chào")) &&
      !afterUndo.some((name) => name.toLowerCase() === "rect"),
    afterUndo.join(" | ").slice(0, 120),
  );

  // Lệnh 2: generate_edit (mock ảnh, không gọi API thật).
  await page.locator(".agent-compose textarea").fill("Đổi toàn bộ ảnh sang màu đỏ");
  await page.locator(".agent-send").click();
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll(".layer-name")).some((node) =>
        node.textContent?.includes("AI edit"),
      ),
    undefined,
    { timeout: 20000 },
  );
  await page.waitForFunction(
    () => document.querySelector(".agent-body")?.textContent?.includes("Đã xử lý xong."),
    undefined,
    { timeout: 20000 },
  );
  const afterEdit = await page.locator(".layer-name").allInnerTexts();
  log(
    "generate_edit thêm layer AI edit",
    afterEdit.some((name) => name.includes("AI edit")),
    afterEdit.join(" | ").slice(0, 120),
  );
  log("Image API gọi 1 lần (mock)", imageCalls === 1, `imageCalls=${imageCalls}`);
  log("thoughtSignature của edit call được giữ", editSignatureSeen);
  log("Không gọi Gemini thật (lần 2)", realGeminiCalls === 0, `realCalls=${realGeminiCalls}`);

  await page.waitForTimeout(800);
  await page.locator(".topbar .download-wrap > button").click();
  await page.waitForSelector(".download-pop");
  const hint = await page.locator(".download-pop .download-file-hint").innerText();
  log(
    "Header tải bản composite sau AI edit",
    hint.includes("agent-compose-preview") || hint.includes("agent-composite"),
    hint.slice(0, 120),
  );
  const popoverOnTop = await page.evaluate(() => {
    const pop = document.querySelector(".download-pop");
    if (!(pop instanceof HTMLElement)) return false;
    const rect = pop.getBoundingClientRect();
    const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + 20);
    return Boolean(top && (top === pop || pop.contains(top)));
  });
  log("Popover tải xuống nằm trên Agent panel", popoverOnTop);

  await context.close();
} catch (error) {
  log("Agent smoke", false, String(error).slice(0, 300));
} finally {
  await browser.close();
}

const failed = results.filter((result) => !result.ok).length;
console.log(`\n${results.length - failed}/${results.length} PASS`);
process.exit(failed > 0 ? 1 : 0);
