// Kiểm tra nhanh một instance 9Router: health, model, CORS preflight, chat, edit.
// Dùng: node scripts/probe-9router.mjs [--chat] [--edit <model>]
//
// Đọc NINE_ROUTER_BASE_URL / NINE_ROUTER_API_KEY từ .env (root) hoặc biến môi trường.
// Không in API key. Không tự chạy edit nếu không truyền --edit.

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
const base = (env.NINE_ROUTER_BASE_URL || "").replace(/\/+$/, "");
const key = env.NINE_ROUTER_API_KEY || "";
const origin = env.PROBE_ORIGIN || "https://image-tools.sonpt.dev";

if (!base) {
  console.error("Thiếu NINE_ROUTER_BASE_URL (đặt trong .env hoặc biến môi trường)");
  process.exit(1);
}

const mask = key ? `${key.slice(0, 6)}…${key.slice(-4)} (len ${key.length})` : "(không có)";
const root = base.replace(/\/v1$/, "");
const auth = key ? { Authorization: `Bearer ${key}` } : {};

async function json(path, init = {}) {
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: { ...auth, ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers || {}) },
  });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) {
    const err = body?.error?.message || body?.error || body?.message || text.slice(0, 200);
    throw new Error(`${path} → HTTP ${res.status}: ${err}`);
  }
  return body;
}

async function preflight() {
  const res = await fetch(`${base}/chat/completions`, {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "authorization,content-type",
    },
  });
  const acao = res.headers.get("access-control-allow-origin");
  const acah = res.headers.get("access-control-allow-headers");
  return { status: res.status, acao, acah };
}

function listModels(label, data) {
  console.log(`\n${label}: ${data.length}`);
  for (const model of data.slice(0, 20)) {
    console.log(`  - ${model.id}${model.owned_by ? ` (${model.owned_by})` : ""}`);
  }
  if (data.length > 20) console.log(`  … +${data.length - 20}`);
}

async function main() {
  console.log(`9Router: ${base}`);
  console.log(`Key: ${mask}\n`);

  try {
    const health = await fetch(`${root}/api/health`).then((r) => r.json());
    console.log("health:", JSON.stringify(health));
  } catch (error) {
    console.log("health: lỗi", error.message);
  }

  try {
    const version = await fetch(`${root}/api/version`).then((r) => r.json());
    console.log("version:", JSON.stringify(version));
  } catch {
    /* bỏ qua */
  }

  const pf = await preflight();
  const corsOk = (pf.status === 200 || pf.status === 204) && !!pf.acao;
  console.log(`\nCORS preflight: HTTP ${pf.status} | ACAO=${pf.acao || "(none)"} | ACAH=${pf.acah || "(none)"}`);
  if (!corsOk) {
    console.log("  ⚠ Browser sẽ chặn request. 9Router cần exempt OPTIONS khỏi auth");
    console.log("    (xem github.com/decolua/9router/issues/1381) hoặc đặt reverse proxy.");
  }

  let chat = [];
  let image = [];
  let vision = [];
  try {
    chat = (await json("/models")).data || [];
    listModels("Chat models", chat);
  } catch (error) {
    console.log("\nChat models: lỗi", error.message);
  }
  try {
    image = (await json("/models/image")).data || [];
    listModels("Image models", image);
    if (image.length === 0) {
      console.log("  ⚠ Chưa có model ảnh. Vào 9Router Dashboard → Providers để nối Gemini/OpenAI/fal/BFL.");
    }
  } catch (error) {
    console.log("\nImage models: lỗi", error.message);
  }
  try {
    vision = (await json("/models/image-to-text")).data || [];
    listModels("Vision models", vision);
  } catch (error) {
    console.log("\nVision models: lỗi", error.message);
  }

  const capable = chat.filter((m) => m.capabilities?.vision && m.capabilities?.tools);
  console.log(`\nPlanner phù hợp (vision + tools): ${capable.length}`);
  for (const m of capable.slice(0, 10)) console.log(`  - ${m.id}`);

  if (process.argv.includes("--chat")) {
    const model = env.PROBE_CHAT_MODEL || capable[0]?.id || "ds/deepseek-v4.1-flash";
    console.log(`\nChat test (${model})…`);
    try {
      const body = {
        model,
        messages: [{ role: "user", content: "Reply with exactly: pong" }],
        max_tokens: 16,
        stream: false,
      };
      const res = await json("/chat/completions", { method: "POST", body: JSON.stringify(body) });
      console.log("  →", JSON.stringify(res.choices?.[0]?.message?.content ?? res.choices?.[0]?.message));
      console.log("  usage:", JSON.stringify(res.usage));
    } catch (error) {
      console.log("  lỗi:", error.message);
    }
  }

  const editIndex = process.argv.indexOf("--edit");
  if (editIndex !== -1) {
    const model = process.argv[editIndex + 1] || env.PROBE_IMAGE_MODEL || image[0]?.id;
    if (!model) {
      console.log("\n--edit: chưa có image model để test.");
      return;
    }
    const fixture = join("fixtures", "test-64x64.png");
    if (!existsSync(fixture)) {
      console.log(`\n--edit: thiếu ${fixture}; chạy: node scripts/make-fixture.mjs`);
      return;
    }
    console.log(`\nEdit test (${model}) — có thể tốn phí upstream…`);
    const dataUrl = `data:image/png;base64,${readFileSync(fixture).toString("base64")}`;
    const body = {
      model,
      prompt: "Make the entire image solid red. Keep the same size.",
      image: dataUrl,
      n: 1,
    };
    const res = await fetch(`${base}/images/generations?response_format=binary`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const type = res.headers.get("content-type") || "";
    if (!res.ok) {
      console.log(`  lỗi HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
      return;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (!type.startsWith("image/")) {
      console.log(`  phản hồi không phải ảnh (${type}): ${buf.toString("utf8").slice(0, 300)}`);
      return;
    }
    mkdirSync("fixtures", { recursive: true });
    const out = join("fixtures", "9router-edit.png");
    writeFileSync(out, buf);
    console.log(`  ✓ ${type}, ${buf.length} bytes → ${out}`);
  }
}

main().catch((error) => {
  console.error("Lỗi:", error.message);
  process.exit(1);
});
