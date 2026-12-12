// Kiểm tra Gemini API trực tiếp: key, CORS, planner tool call, vision, edit 2.5/3.1.
// Dùng:
//   node scripts/probe-gemini.mjs                 # chỉ kiểm tra key/models/CORS/planner
//   node scripts/probe-gemini.mjs --chat          # thêm chat + tool call
//   node scripts/probe-gemini.mjs --edit          # edit 2.5 + 3.1 (tốn phí)
//   node scripts/probe-gemini.mjs --edit --size 2K
//
// Đọc GEMINI_API_KEY / GEMINI_PLANNER_MODEL / GEMINI_IMAGE_MODEL từ .env (root)
// hoặc biến môi trường. Không in key.

import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

function loadEnv(file = ".env") {
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([^#=]+)=(.*)$/);
    if (!m) continue;
    out[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

const env = { ...loadEnv(), ...process.env };
const key = env.GEMINI_API_KEY || "";
const origin = env.PROBE_ORIGIN || "https://image-tools.sonpt.dev";
const plannerModel = env.GEMINI_PLANNER_MODEL || "gemini-3.5-flash-lite";
const image25 = env.GEMINI_IMAGE_MODEL_25 || "gemini-2.5-flash-image";
const image31 = env.GEMINI_IMAGE_MODEL_31 || "gemini-3.1-flash-image";
const args = process.argv.slice(2);
const sizeIndex = args.indexOf("--size");
const size = sizeIndex >= 0 ? (args[sizeIndex + 1] || "1K").toUpperCase() : "1K";
const inputIndex = args.indexOf("--input");
const inputFile = inputIndex >= 0 ? args[inputIndex + 1] : join("fixtures", "test-64x64.png");
const promptIndex = args.indexOf("--prompt");
const editPrompt = promptIndex >= 0
  ? args[promptIndex + 1]
  : "Make the entire image solid red. Keep the same composition and size.";
const onlyIndex = args.indexOf("--only");
const only = onlyIndex >= 0 ? (args[onlyIndex + 1] || "both") : "both";

if (!key) {
  console.error("Thiếu GEMINI_API_KEY (đặt trong .env hoặc biến môi trường)");
  process.exit(1);
}

const mask = `${key.slice(0, 6)}…${key.slice(-4)} (len ${key.length})`;
const base = "https://generativelanguage.googleapis.com/v1beta";
const headers = { "x-goog-api-key": key, "Content-Type": "application/json" };

async function api(path, body) {
  const res = await fetch(`${base}${path}`, {
    method: body ? "POST" : "GET",
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* ignore */ }
  if (!res.ok) {
    const msg = json?.error?.message || text.slice(0, 300);
    throw new Error(`HTTP ${res.status}: ${msg}`);
  }
  return json;
}

async function preflight(model) {
  const res = await fetch(`${base}/models/${model}:generateContent`, {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "x-goog-api-key,content-type",
    },
  });
  return {
    status: res.status,
    acao: res.headers.get("access-control-allow-origin"),
    acah: res.headers.get("access-control-allow-headers"),
  };
}

function partsOf(json) {
  return json?.candidates?.[0]?.content?.parts || [];
}

function usage(json) {
  const u = json?.usageMetadata || {};
  return `prompt=${u.promptTokenCount ?? "?"} out=${u.candidatesTokenCount ?? "?"}`;
}

async function main() {
  console.log(`Gemini: ${base}`);
  console.log(`Key: ${mask}`);
  console.log(`Planner: ${plannerModel} | Ảnh: ${image25} / ${image31} | size=${size}\n`);

  // 1. Models + quyền
  try {
    const list = await api("/models");
    const names = (list.models || []).map((m) => m.name.replace(/^models\//, ""));
    console.log(`Models: ${names.length}`);
    for (const id of [plannerModel, image25, image31]) {
      console.log(`  ${id}: ${names.includes(id) ? "có" : "KHÔNG thấy trong /models"}`);
    }
  } catch (error) {
    console.log(`/models lỗi: ${error.message}`);
  }

  // 2. CORS
  for (const model of [plannerModel, image25, image31]) {
    try {
      const pf = await preflight(model);
      const ok = (pf.status === 200 || pf.status === 204) && !!pf.acao;
      console.log(`CORS ${model}: HTTP ${pf.status} | ACAO=${pf.acao || "(none)"} ${ok ? "✓" : "✗"}`);
    } catch (error) {
      console.log(`CORS ${model}: lỗi ${error.message}`);
    }
  }

  // 3. Planner + tool call
  if (args.includes("--chat") || args.includes("--edit")) {
    try {
      const body = {
        systemInstruction: { parts: [{ text: "Bạn là trợ lý kiểm thử. Gọi tool khi được yêu cầu." }] },
        contents: [{ role: "user", parts: [{ text: "Call the ping tool with value 42. Do not answer in text." }] }],
        tools: [{
          functionDeclarations: [{
            name: "ping",
            description: "Ping",
            parameters: {
              type: "OBJECT",
              properties: { value: { type: "INTEGER" } },
              required: ["value"],
            },
          }],
        }],
        toolConfig: { functionCallingConfig: { mode: "AUTO" } },
        generationConfig: { maxOutputTokens: 200, temperature: 0.2 },
      };
      const r = await api(`/models/${plannerModel}:generateContent`, body);
      const fc = partsOf(r).find((p) => p.functionCall)?.functionCall;
      console.log(`\nPlanner tool call: ${fc ? JSON.stringify(fc) : "KHÔNG có functionCall"}`);
      console.log(`  ${usage(r)}`);
    } catch (error) {
      console.log(`\nPlanner tool call lỗi: ${error.message}`);
    }
  }

  // 4. Vision
  if (args.includes("--chat") || args.includes("--edit")) {
    const fixture = join("fixtures", "test-64x64.png");
    if (existsSync(fixture)) {
      try {
        const data = readFileSync(fixture).toString("base64");
        const body = {
          contents: [{
            role: "user",
            parts: [
              { inlineData: { mimeType: "image/png", data } },
              { text: "What is the dominant color? Answer one word." },
            ],
          }],
          generationConfig: { maxOutputTokens: 64, temperature: 0.2 },
        };
        const r = await api(`/models/${plannerModel}:generateContent`, body);
        const text = partsOf(r).filter((p) => p.text).map((p) => p.text).join(" ").trim();
        console.log(`Vision: ${text || "(không có text)"}`);
        console.log(`  ${usage(r)} | finish=${r?.candidates?.[0]?.finishReason}`);
      } catch (error) {
        console.log(`Vision lỗi: ${error.message}`);
      }
    }
  }

  // 5. Edit (tốn phí)
  if (args.includes("--edit")) {
    if (!existsSync(inputFile)) {
      console.log(`\nThiếu ${inputFile}; chạy: node scripts/make-fixture.mjs hoặc truyền --input`);
      return;
    }
    const lower = inputFile.toLowerCase();
    const mime = lower.endsWith(".jpg") || lower.endsWith(".jpeg") ? "image/jpeg" : "image/png";
    const data = readFileSync(inputFile).toString("base64");
    const inputTag = inputFile.split(/[\\/]/).pop().replace(/\.[^.]+$/, "").replace(/[^a-z0-9.-]+/gi, "-");
    let models = [
      { id: image25, tier: null },
      { id: image31, tier: size },
    ];
    if (only === "2.5") models = [models[0]];
    if (only === "3.1") models = [models[1]];
    console.log(`\nPrompt: ${editPrompt}`);
    for (const m of models) {
      console.log(`\nEdit ${m.id}${m.tier ? ` (${m.tier})` : ""} — có thể tốn phí…`);
      const body = {
        contents: [{
          role: "user",
          parts: [
            { inlineData: { mimeType: mime, data } },
            { text: editPrompt },
          ],
        }],
        generationConfig: {
          responseModalities: ["TEXT", "IMAGE"],
          ...(m.tier ? { imageConfig: { aspectRatio: "1:1", imageSize: m.tier } } : {}),
        },
      };
      const started = Date.now();
      try {
        const r = await api(`/models/${m.id}:generateContent`, body);
        const elapsed = Date.now() - started;
        const img = partsOf(r).find((p) => p.inlineData?.data)?.inlineData;
        const text = partsOf(r).filter((p) => p.text).map((p) => p.text).join(" ").trim();
        console.log(`  ${elapsed} ms | ${usage(r)} | finish=${r?.candidates?.[0]?.finishReason}`);
        if (text) console.log(`  text: ${text.slice(0, 200)}`);
        if (!img) {
          console.log(`  ✗ không có inlineData (blockReason=${r?.promptFeedback?.blockReason || "-"})`);
          continue;
        }
        mkdirSync("fixtures", { recursive: true });
        const ext = (img.mimeType || "image/png").includes("jpeg") ? "jpg" : "png";
        const out = join(
          "fixtures",
          `gemini-${m.id.replace(/[^a-z0-9.-]+/gi, "-")}${m.tier ? `-${m.tier}` : ""}-${inputTag}.${ext}`,
        );
        const buf = Buffer.from(img.data, "base64");
        writeFileSync(out, buf);
        console.log(`  ✓ ${img.mimeType}, ${buf.length} bytes → ${out}`);
      } catch (error) {
        const msg = error.message;
        console.log(`  ✗ ${msg}`);
        if (msg.includes("429") && (msg.includes("limit: 0") || msg.includes("free_tier"))) {
          console.log("  → Image models KHÔNG có free tier. Bật billing cho project của API key rồi thử lại.");
        } else if (msg.includes("403") || msg.includes("PERMISSION_DENIED")) {
          console.log("  → Kiểm tra Generative Language API đã bật và key có quyền model ảnh.");
        }
      }
    }
  }
}

main().catch((error) => {
  console.error("Lỗi:", error.message);
  process.exit(1);
});
