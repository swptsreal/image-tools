/** Xuất SVG cho trang: node vector cho layer hỗ trợ, fallback raster toàn trang cho layer phức tạp. */

import { fontFamilyCss } from "./fonts";
import { isBackground, type Layer, type LayerGroup } from "./layers";
import { measureTextOverlay, layoutTextOverlay } from "./typography";
import { resolveBlobUrl } from "./blob-store";
import { ctx2d, makeCanvas } from "./canvas";
import { strokesBounds } from "./strokes";
import { wt } from "../i18n/locale";

function escapeXml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error(wt("builtin.svgExport.readImageFailed")));
    reader.readAsDataURL(blob);
  });
}

async function urlToDataUrl(url: string): Promise<string> {
  if (!url) return "";
  if (url.startsWith("data:")) return url;
  let target = url;
  if (url.startsWith("blob-ref://")) {
    const resolved = await resolveBlobUrl(url.slice("blob-ref://".length));
    if (resolved) target = resolved;
  }
  try {
    const response = await fetch(target);
    const blob = await response.blob();
    return await blobToDataUrl(blob);
  } catch {
    return "";
  }
}

function hasActiveStyle(rec: Record<string, unknown>): boolean {
  const style = rec.style as Record<string, unknown> | undefined;
  if (!style) return false;
  return Boolean(
    (style.stroke && Number((style.stroke as Record<string, unknown>).width ?? 0) > 0) ||
      style.dropShadow ||
      style.glow ||
      style.gradientOverlay,
  );
}

/** Kiểm tra trang có thể xuất vector trực tiếp không (nếu không → fallback PNG nhúng). */
export function isVectorSafePage(page: { layers: Layer[] }): boolean {
  for (const layer of page.layers) {
    const rec = layer as unknown as Record<string, unknown>;
    if (rec.hidden) continue;
    const type = String(rec.type ?? "");
    if (type === "adjust") return false;
    if (type === "text" && rec.textPath) return false;
    if (rec.mask) return false;
    if (rec.clippedTo) return false;
    if (hasActiveStyle(rec)) return false;
    if (Array.isArray(rec.eraseHoles) && rec.eraseHoles.length > 0) return false;
    if (Number(rec.fillOpacity ?? 1) < 0.999) return false;
    if (rec.svgSource && type === "image") return false;
  }
  return true;
}

interface ShapeBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function boxOfLayer(rec: Record<string, unknown>): ShapeBox {
  if (rec.type === "text") {
    const size = measureTextOverlay(rec);
    return {
      x: Number(rec.x ?? 0),
      y: Number(rec.y ?? 0),
      w: size.width,
      h: size.height,
    };
  }
  if (rec.type === "draw") {
    const strokes = Array.isArray(rec.strokes) ? rec.strokes : [];
    if (strokes.length > 0) {
      const b = strokesBounds(strokes as never);
      return { x: b.x, y: b.y, w: Math.max(1, b.w), h: Math.max(1, b.h) };
    }
  }
  if (rec.type === "brush") {
    const points = Array.isArray(rec.points) ? (rec.points as { x: number; y: number }[]) : [];
    if (points.length > 0) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of points) {
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x);
        maxY = Math.max(maxY, p.y);
      }
      return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
    }
  }
  return {
    x: Number(rec.x ?? 0),
    y: Number(rec.y ?? 0),
    w: Math.max(1, Number(rec.width ?? 1)),
    h: Math.max(1, Number(rec.height ?? 1)),
  };
}

function orientTransform(rec: Record<string, unknown>, box: ShapeBox): string {
  let rotation = Number(rec.rotation ?? 0);
  let mirror =
    typeof rec.mirror === "boolean" ? rec.mirror : Boolean(rec.flipX);
  if (typeof rec.mirror !== "boolean" && rec.flipY) {
    rotation = 180 - rotation;
    mirror = !mirror;
  }
  if (!rotation && !mirror) return "";
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return `translate(${cx} ${cy}) rotate(${rotation}) scale(${mirror ? -1 : 1} 1) translate(${-cx} ${-cy})`;
}

function paintAttrs(rec: Record<string, unknown>, fill: string | null, extra: string[] = []): string {
  const attrs: string[] = [];
  if (fill) attrs.push(`fill="${escapeXml(fill)}"`);
  else attrs.push(`fill="none"`);
  const stroke = rec.stroke ? String(rec.stroke) : "";
  const strokeWidth = Number(rec.strokeWidth ?? 0);
  if (stroke && strokeWidth > 0) {
    attrs.push(`stroke="${escapeXml(stroke)}" stroke-width="${strokeWidth}" stroke-linejoin="${escapeXml(rec.lineJoin ?? "round")}" stroke-linecap="${escapeXml(rec.lineCap ?? "round")}"`);
    if (Array.isArray(rec.strokeDash) && rec.strokeDash.length > 0) {
      attrs.push(`stroke-dasharray="${(rec.strokeDash as number[]).map((v) => Number(v) || 0).join(" ")}"`);
    }
  }
  const opacity = Number(rec.opacity ?? 1);
  if (opacity < 0.999) attrs.push(`opacity="${Math.max(0, opacity)}"`);
  if (rec.blendMode && rec.blendMode !== "normal") {
    attrs.push(`style="mix-blend-mode:${escapeXml(rec.blendMode)}"`);
  }
  attrs.push(...extra);
  return attrs.join(" ");
}

function shapeGeometry(
  rec: Record<string, unknown>,
  defs: string[],
  idPrefix: string,
): string {
  const box = boxOfLayer(rec);
  const { x, y, w, h } = box;
  const shape = String(rec.shape ?? "rect");
  const fillGradient = rec.fillGradient as
    | { from?: string; to?: string; angle?: number }
    | null
    | undefined;
  let fill = rec.fill ? String(rec.fill) : null;
  if (fillGradient?.from && fillGradient?.to) {
    const gid = `${idPrefix}-grad`;
    const angle = ((Number(fillGradient.angle ?? 0) * Math.PI) / 180);
    const x1 = 0;
    const y1 = 0;
    const x2 = Math.cos(angle);
    const y2 = Math.sin(angle);
    defs.push(
      `<linearGradient id="${gid}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${escapeXml(fillGradient.from)}"/><stop offset="1" stop-color="${escapeXml(fillGradient.to)}"/></linearGradient>`,
    );
    fill = `url(#${gid})`;
  }
  const extra: string[] = [];
  if (rec.shadow) {
    const fid = `${idPrefix}-shadow`;
    defs.push(
      `<filter id="${fid}" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="${Number(rec.shadowOffsetY ?? 8)}" stdDeviation="${Math.max(0, Number(rec.shadowBlur ?? 18) / 2)}" flood-color="${escapeXml(rec.shadowColor ?? "rgba(0,0,0,0.45)")}"/></filter>`,
    );
    extra.push(`filter="url(#${fid})"`);
  }
  const transform = orientTransform(rec, box);
  const transformAttr = transform ? ` transform="${transform}"` : "";
  const attrs = paintAttrs(rec, fill, extra);
  const strokeAttrs = paintAttrs({ ...rec, fill: null }, null, []);

  if (shape === "rect" || shape === "square") {
    const radius = Math.max(0, Math.min(Number(rec.radius ?? 0), w / 2, h / 2));
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" ${attrs}${transformAttr}/>`;
  }
  if (shape === "ellipse" || shape === "circle") {
    return `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" ${attrs}${transformAttr}/>`;
  }
  if (shape === "triangle") {
    return `<polygon points="${x + w / 2},${y} ${x + w},${y + h} ${x},${y + h}" ${attrs}${transformAttr}/>`;
  }
  if (shape === "star") {
    const pts: string[] = [];
    for (let i = 0; i < 10; i++) {
      const angle = (Math.PI / 5) * i - Math.PI / 2;
      const ratio = i % 2 === 0 ? 1 : 0.42;
      pts.push(`${x + w / 2 + Math.cos(angle) * (w / 2) * ratio},${y + h / 2 + Math.sin(angle) * (h / 2) * ratio}`);
    }
    return `<polygon points="${pts.join(" ")}" ${attrs}${transformAttr}/>`;
  }
  if (shape === "line" || shape === "arrow" || shape === "curve") {
    const invertX = Boolean(rec.invertX);
    const invertY = Boolean(rec.invertY);
    const sx = invertX ? x + w : x;
    const sy = invertY ? y + h : y;
    const ex = invertX ? x : x + w;
    const ey = invertY ? y : y + h;
    const strokeColor = rec.stroke ? String(rec.stroke) : rec.fill ? String(rec.fill) : "#ffffff";
    const width = Math.max(1, Number(rec.strokeWidth ?? 4));
    if (shape === "curve") {
      const mx = (sx + ex) / 2;
      const my = (sy + ey) / 2;
      const dx = ex - sx;
      const dy = ey - sy;
      const length = Math.hypot(dx, dy) || 1;
      const cx = mx - (dy / length) * length * 0.26;
      const cy = my + (dx / length) * length * 0.26;
      return `<path d="M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}" fill="none" stroke="${escapeXml(strokeColor)}" stroke-width="${width}" stroke-linecap="round"${rec.opacity !== undefined && Number(rec.opacity) < 1 ? ` opacity="${Number(rec.opacity)}"` : ""}/>`;
    }
    let out = `<line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="${escapeXml(strokeColor)}" stroke-width="${width}" stroke-linecap="round"${rec.opacity !== undefined && Number(rec.opacity) < 1 ? ` opacity="${Number(rec.opacity)}"` : ""}/>`;
    if (shape === "arrow") {
      const angle = Math.atan2(ey - sy, ex - sx);
      const head = Math.min(Math.hypot(ex - sx, ey - sy) * 0.45, Math.max(9, width * 4));
      const p1 = [ex - head * Math.cos(angle - Math.PI / 7), ey - head * Math.sin(angle - Math.PI / 7)];
      const p2 = [ex - head * Math.cos(angle + Math.PI / 7), ey - head * Math.sin(angle + Math.PI / 7)];
      out += `<polygon points="${ex},${ey} ${p1[0]},${p1[1]} ${p2[0]},${p2[1]}" fill="${escapeXml(strokeColor)}"/>`;
    }
    return out;
  }
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${attrs} ${strokeAttrs}${transformAttr}/>`;
}

function pathFromPoints(points: { x: number; y: number }[], closed = false): string {
  if (points.length === 0) return "";
  return (
    `M ${points[0]!.x} ${points[0]!.y} ` +
    points
      .slice(1)
      .map((p) => `L ${p.x} ${p.y}`)
      .join(" ") +
    (closed ? " Z" : "")
  );
}

function textNodeSvg(rec: Record<string, unknown>, ctx: CanvasRenderingContext2D): string {
  const box = boxOfLayer(rec);
  const layout = layoutTextOverlay(ctx, rec as never, 1);
  const fontSize = layout.fontSize;
  const family = fontFamilyCss(
    typeof rec.fontId === "string" && rec.fontId ? rec.fontId : undefined,
    typeof rec.fontFamily === "string" && rec.fontFamily ? rec.fontFamily : undefined,
  );
  const x = Number(rec.x ?? 0);
  const y = Number(rec.y ?? 0);
  const color = String(rec.color ?? "#ffffff");
  const attrs: string[] = [
    `font-family="${escapeXml(family)}"`,
    `font-size="${fontSize}"`,
    `font-weight="${layout.lines.length >= 0 ? Number(rec.fontWeight ?? (rec.bold ? 700 : 400)) : 400}"`,
    `fill="${escapeXml(color)}"`,
  ];
  if (rec.italic) attrs.push(`font-style="italic"`);
  if (layout.letterSpacing) attrs.push(`letter-spacing="${layout.letterSpacing}"`);
  if (rec.outline) {
    attrs.push(
      `stroke="${escapeXml(rec.outline)}" stroke-width="${Math.max(1, Number(rec.outlineWidth ?? 2))}" paint-order="stroke fill" stroke-linejoin="round"`,
    );
  }
  if (Number(rec.opacity ?? 1) < 0.999) attrs.push(`opacity="${Number(rec.opacity)}"`);
  if (rec.blendMode && rec.blendMode !== "normal") {
    attrs.push(`style="mix-blend-mode:${escapeXml(rec.blendMode)}"`);
  }
  let out = "";
  const bg = rec.background ? String(rec.background) : "";
  if (bg) {
    const pad = fontSize * 0.18;
    const radius = Math.max(0, Number(rec.backgroundRadius ?? 0));
    out += `<rect x="${x - pad}" y="${y - pad}" width="${layout.width + pad * 2}" height="${layout.height + pad * 2}" rx="${Math.min(radius, (layout.width + pad * 2) / 2, (layout.height + pad * 2) / 2)}" fill="${escapeXml(bg)}"/>`;
  }
  const texts: string[] = [];
  for (const line of layout.lines) {
    if (!line.text) continue;
    texts.push(
      `<text x="${x + line.x}" y="${y + line.y}" dominant-baseline="text-before-edge" ${attrs.join(" ")}>${escapeXml(line.text)}</text>`,
    );
  }
  const transform = orientTransform(rec, box);
  out += texts.join("");
  return transform ? `<g transform="${transform}">${out}</g>` : out;
}

async function vectorLayerSvg(
  rec: Record<string, unknown>,
  ctx: CanvasRenderingContext2D,
  defs: string[],
  idPrefix: string,
): Promise<string> {
  if (rec.hidden) return "";
  const type = String(rec.type ?? "");
  const box = boxOfLayer(rec);
  if (type === "text") return textNodeSvg(rec, ctx);
  if (type === "shape") return shapeGeometry(rec, defs, idPrefix);
  if (type === "image" || type === "logo" || type === "sticker") {
    const url = String(rec.url ?? "");
    const dataUrl = await urlToDataUrl(url);
    if (!dataUrl) return "";
    const transform = orientTransform(rec, box);
    const transformAttr = transform ? ` transform="${transform}"` : "";
    const opacity = Number(rec.opacity ?? 1);
    const opacityAttr = opacity < 0.999 ? ` opacity="${opacity}"` : "";
    const blend =
      rec.blendMode && rec.blendMode !== "normal"
        ? ` style="mix-blend-mode:${escapeXml(rec.blendMode)}"`
        : "";
    return `<image href="${escapeXml(dataUrl)}" x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" preserveAspectRatio="none"${opacityAttr}${blend}${transformAttr}/>`;
  }
  if (type === "draw") {
    const strokes = Array.isArray(rec.strokes) ? (rec.strokes as Array<Record<string, unknown>>) : [];
    const transform = orientTransform(rec, box);
    const parts = strokes
      .filter((stroke) => Array.isArray(stroke.points) && (stroke.points as unknown[]).length > 0)
      .map((stroke) => {
        const d = pathFromPoints(stroke.points as { x: number; y: number }[]);
        return `<path d="${d}" fill="none" stroke="${escapeXml(stroke.color ?? "#f97316")}" stroke-width="${Number(stroke.width ?? 4)}" stroke-linecap="round" stroke-linejoin="round" opacity="${Number(stroke.opacity ?? 1)}"/>`;
      });
    const wrapped = parts.join("");
    return transform ? `<g transform="${transform}">${wrapped}</g>` : wrapped;
  }
  if (type === "brush") {
    const points = Array.isArray(rec.points) ? (rec.points as { x: number; y: number }[]) : [];
    if (points.length === 0) return "";
    const d = pathFromPoints(points);
    return `<path d="${d}" fill="none" stroke="${escapeXml(rec.color ?? "#f97316")}" stroke-width="${Number(rec.width ?? 4)}" stroke-linecap="round" stroke-linejoin="round" opacity="${Number(rec.opacity ?? 1)}"/>`;
  }
  return "";
}

async function renderWholePageRaster(
  page: { layers: Layer[]; groups: LayerGroup[]; file?: File },
): Promise<{ dataUrl: string; width: number; height: number }> {
  const { renderPageCanvas } = await import("./render-layers");
  const canvas = await renderPageCanvas(page, 1);
  return {
    dataUrl: canvas.toDataURL("image/png"),
    width: canvas.width,
    height: canvas.height,
  };
}

export async function exportSvgPage(
  page: { layers: Layer[]; groups: LayerGroup[]; file?: File; width?: number; height?: number },
  options: { forceRaster?: boolean } = {},
): Promise<string> {
  const vectorSafe = !options.forceRaster && isVectorSafePage(page);
  if (!vectorSafe) {
    const raster = await renderWholePageRaster(page);
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${raster.width}" height="${raster.height}" viewBox="0 0 ${raster.width} ${raster.height}"><image href="${raster.dataUrl}" x="0" y="0" width="${raster.width}" height="${raster.height}"/></svg>`;
  }

  const bg = page.layers.find(isBackground) as unknown as Record<string, unknown> | undefined;
  const bgData = bg ? await urlToDataUrl(String(bg.url ?? "")) : "";
  let width = Number(page.width ?? 0);
  let height = Number(page.height ?? 0);
  if ((!width || !height) && bg?.url) {
    try {
      const { loadImage } = await import("./image-cache");
      const img = await loadImage(String(bg.url));
      width = width || img.naturalWidth;
      height = height || img.naturalHeight;
    } catch {
      width = width || 1080;
      height = height || 1080;
    }
  }
  if (!width || !height) {
    width = 1080;
    height = 1080;
  }
  const measure = makeCanvas(16, 16);
  const ctx = ctx2d(measure);
  const defs: string[] = [];
  const body: string[] = [];
  if (bgData) {
    const hidden = Boolean(bg?.hidden);
    body.push(
      `<image href="${escapeXml(bgData)}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none"${hidden ? ` display="none"` : ""}/>`,
    );
  }
  const overlays = page.layers.filter((layer) => !isBackground(layer)) as unknown as Record<string, unknown>[];
  const groupById = new Map((page.groups ?? []).map((group) => [group.id, group]));
  const drawnGroups = new Set<string>();
  let counter = 0;
  for (const rec of overlays) {
    const gid = typeof rec.groupId === "string" ? rec.groupId : null;
    const group = gid ? groupById.get(gid) : undefined;
    if (group) {
      if (drawnGroups.has(group.id)) continue;
      drawnGroups.add(group.id);
      if (group.hidden) continue;
      const children = overlays.filter((child) => child.groupId === group.id);
      const inner: string[] = [];
      for (const child of children) {
        inner.push(await vectorLayerSvg(child, ctx, defs, `l${counter++}`));
      }
      const style =
        group.blendMode && group.blendMode !== "normal"
          ? ` style="mix-blend-mode:${escapeXml(group.blendMode)}"`
          : "";
      body.push(
        `<g data-name="${escapeXml(group.name)}" opacity="${Number(group.opacity ?? 1)}"${style}>${inner.join("")}</g>`,
      );
      continue;
    }
    const node = await vectorLayerSvg(rec, ctx, defs, `l${counter++}`);
    if (node) body.push(node);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${Math.round(width)}" height="${Math.round(height)}" viewBox="0 0 ${Math.round(width)} ${Math.round(height)}">${defs.length ? `<defs>${defs.join("")}</defs>` : ""}${body.join("")}</svg>`;
}
