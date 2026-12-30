// Phase 4 i18n parity & hardcoded-Vietnamese scanner.
// Usage: node scripts/check-i18n-parity.mjs
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
const VI_RE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/;

const EN_ALLOWLIST = new Set(["Tiếng Việt"]);

function flatten(obj, prefix = "", out = new Map()) {
  if (!obj || typeof obj !== "object") return out;
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out.set(key, v);
    else if (v && typeof v === "object" && !Array.isArray(v)) flatten(v, key, out);
  }
  return out;
}

function placeholders(str) {
  const withoutMustache = str.replace(/\{\{[^}]*\}\}/g, "");
  return [...withoutMustache.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:\\])\/\/.*$/gm, "$1");
}

let failures = 0;
const pass = (msg) => console.log(`PASS  ${msg}`);
const fail = (msg) => {
  failures++;
  console.log(`FAIL  ${msg}`);
};

const loadCatalog = async (lang) => {
  const dir = path.join(ROOT, "shared/i18n/messages", lang);
  const Cap = lang[0].toUpperCase() + lang.slice(1);
  const [coreMod, editorMod, panelsMod, composeMod, builtinMod, agentMod] = await Promise.all([
    import(pathToFileURL(path.join(dir, "core.ts")).href),
    import(pathToFileURL(path.join(dir, "editor.ts")).href),
    import(pathToFileURL(path.join(dir, "panels.ts")).href),
    import(pathToFileURL(path.join(dir, "compose.ts")).href),
    import(pathToFileURL(path.join(dir, "builtin.ts")).href),
    import(pathToFileURL(path.join(dir, "agent.ts")).href),
  ]);
  return {
    ...coreMod[`${lang}Core`],
    editor: editorMod[`${lang}Editor`],
    panels: panelsMod[`${lang}Panels`],
    compose: composeMod[`${lang}Compose`],
    builtin: builtinMod[`${lang}Builtin`],
    agent: agentMod[`${lang}Agent`],
  };
};

const en = await loadCatalog("en");
const vi = await loadCatalog("vi");

const enMap = flatten(en);
const viMap = flatten(vi);

const missingInVi = [...enMap.keys()].filter((k) => !viMap.has(k));
const extraInVi = [...viMap.keys()].filter((k) => !enMap.has(k));
const emptyEn = [...enMap.entries()].filter(([, v]) => v.trim() === "").map(([k]) => k);
const emptyVi = [...viMap.entries()].filter(([, v]) => v.trim() === "").map(([k]) => k);

if (missingInVi.length === 0 && extraInVi.length === 0) {
  pass(`Key parity EN/VI (${enMap.size} keys matched)`);
} else {
  fail(`Key parity mismatch — missingInVi=${missingInVi.slice(0, 10).join(",")} extraInVi=${extraInVi.slice(0, 10).join(",")}`);
}

if (emptyEn.length === 0 && emptyVi.length === 0) {
  pass("No empty message values in EN or VI");
} else {
  fail(`Empty values — en=${emptyEn.slice(0, 10).join(",")} vi=${emptyVi.slice(0, 10).join(",")}`);
}

const placeholderMismatches = [];
for (const [k, enVal] of enMap) {
  const viVal = viMap.get(k);
  if (typeof viVal !== "string") continue;
  const a = placeholders(enVal).join(",");
  const b = placeholders(viVal).join(",");
  if (a !== b) placeholderMismatches.push(`${k} (en:[${a}] vs vi:[${b}])`);
}
if (placeholderMismatches.length === 0) {
  pass("Placeholder {var} parity across all keys");
} else {
  fail(`Placeholder mismatch (${placeholderMismatches.length}): ${placeholderMismatches.slice(0, 10).join("; ")}`);
}

const viInEn = [];
for (const [k, enVal] of enMap) {
  if (EN_ALLOWLIST.has(enVal)) continue;
  if (VI_RE.test(enVal)) viInEn.push(`${k}: ${enVal.slice(0, 60)}`);
}
if (viInEn.length === 0) {
  pass("No Vietnamese text leaked into EN catalog");
} else {
  fail(`Vietnamese text in EN catalog (${viInEn.length}): ${viInEn.slice(0, 10).join(" | ")}`);
}

// Allowlist files whose VI literals are intentional VI static tables (not rendered in EN mode)
const SCAN_ALLOWLIST = new Set([
  "src/seo.ts",
  "web/src/tools.ts",
  "web/src/i18n/useTools.ts",
]);

const strayFiles = [];
for (const file of [...walk(path.join(ROOT, "src")), ...walk(path.join(ROOT, "web/src"))]) {
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  if (SCAN_ALLOWLIST.has(rel)) continue;
  const cleaned = stripComments(fs.readFileSync(file, "utf8"));
  const hits = [];
  cleaned.split(/\r?\n/).forEach((line, idx) => {
    if (!VI_RE.test(line)) return;
    // Allow explicit "Tiếng Việt" language name or regex character classes for Vietnamese accent folding
    if (/Tiếng Việt/.test(line) || /\[àá|NFD|\\u0300/.test(line)) return;
    hits.push(`${idx + 1}: ${line.trim().slice(0, 80)}`);
  });
  if (hits.length > 0) strayFiles.push({ rel, count: hits.length, sample: hits[0] });
}

if (strayFiles.length === 0) {
  pass("Zero hardcoded Vietnamese literals outside shared/i18n");
} else {
  const total = strayFiles.reduce((s, f) => s + f.count, 0);
  fail(
    `Found ${total} hardcoded VI lines in ${strayFiles.length} files:\n` +
      strayFiles
        .sort((a, b) => b.count - a.count)
        .slice(0, 20)
        .map((f) => `  ${String(f.count).padStart(4)}  ${f.rel}  (${f.sample})`)
        .join("\n"),
  );
}

console.log(failures === 0 ? "\nALL i18n PARITY CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures > 0 ? 1 : 0);
