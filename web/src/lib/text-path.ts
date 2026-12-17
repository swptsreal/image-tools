/** Chữ trên đường cong: cung tròn, vòng tròn, đường cong mềm — dùng chung preview/export. */

import { fontFamilyCss } from "./fonts";

export interface TextPathConfig {
  kind: "none" | "circle" | "arc" | "curve";
  radius?: number;
  startAngle?: number;
  sweep?: number;
  bend?: number;
  offset?: number;
  flip?: boolean;
}

interface PathTextLayer {
  text?: unknown;
  fontSize?: unknown;
  fontId?: unknown;
  fontFamily?: unknown;
  fontWeight?: unknown;
  bold?: unknown;
  italic?: unknown;
  letterSpacing?: unknown;
  color?: unknown;
  outline?: unknown;
  outlineWidth?: unknown;
  shadow?: unknown;
  background?: unknown;
  backgroundRadius?: unknown;
  autoFit?: unknown;
  textPath?: unknown;
  x?: unknown;
  y?: unknown;
}

export interface PathGlyph {
  ch: string;
  /** Toạ độ tuyệt đối (document) của tâm glyph trên đường. */
  x: number;
  y: number;
  angle: number;
  width: number;
}

export interface TextPathLayout {
  kind: "circle" | "arc" | "curve";
  fontSize: number;
  fontCss: string;
  width: number;
  height: number;
  glyphs: PathGlyph[];
}

let measureCtx: CanvasRenderingContext2D | null = null;

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (!measureCtx && typeof document !== "undefined") {
    measureCtx = document.createElement("canvas").getContext("2d");
  }
  return measureCtx;
}

export function getTextPath(
  overlay: { textPath?: unknown },
): (TextPathConfig & { kind: "circle" | "arc" | "curve" }) | null {
  const raw = overlay.textPath;
  if (!raw || typeof raw !== "object") return null;
  const config = raw as TextPathConfig;
  if (config.kind !== "circle" && config.kind !== "arc" && config.kind !== "curve") {
    return null;
  }
  return config as TextPathConfig & { kind: "circle" | "arc" | "curve" };
}

function fontCssOf(overlay: PathTextLayer, fontPx: number): string {
  const weight = Number(overlay.fontWeight) > 0 ? Number(overlay.fontWeight) : overlay.bold ? 700 : 400;
  const family = fontFamilyCss(
    typeof overlay.fontId === "string" && overlay.fontId ? overlay.fontId : undefined,
    typeof overlay.fontFamily === "string" && overlay.fontFamily ? overlay.fontFamily : undefined,
  );
  return `${overlay.italic ? "italic " : ""}${weight} ${fontPx}px ${family}`;
}

function splitGraphemes(text: string): string[] {
  if (!text) return [];
  try {
    const segmenter = new Intl.Segmenter("vi", { granularity: "grapheme" });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  } catch {
    return Array.from(text);
  }
}

function measureGlyphs(
  ctx: CanvasRenderingContext2D,
  chars: string[],
  spacing: number,
): { widths: number[]; total: number } {
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total =
    widths.reduce((sum, width) => sum + width, 0) +
    Math.max(0, chars.length - 1) * spacing;
  return { widths, total };
}

const EMPTY_LAYOUT = (kind: TextPathLayout["kind"], fontPx: number): TextPathLayout => ({
  kind,
  fontSize: fontPx,
  fontCss: "",
  width: 1,
  height: Math.max(1, fontPx * 1.24),
  glyphs: [],
});

/**
 * Tính vị trí/góc quay từng glyph trên đường. Toạ độ tuyệt đối theo document.
 * `scale` dùng cho export scale (mặc định 1).
 */
export function layoutTextPath(
  ctx: CanvasRenderingContext2D,
  overlay: PathTextLayer,
  scale = 1,
  pathOverride?: TextPathConfig | null,
): TextPathLayout | null {
  const path = pathOverride ?? getTextPath(overlay);
  if (!path || path.kind === "none") return null;
  const baseFont = Math.max(1, Number(overlay.fontSize ?? 32) * scale);
  const spacing = Number(overlay.letterSpacing ?? 0) * scale;
  const text = String(overlay.text ?? "").replace(/\s*\n+\s*/g, " ").replace(/\r/g, " ");
  const chars = splitGraphemes(text);
  const originX = Number(overlay.x ?? 0) * scale;
  const originY = Number(overlay.y ?? 0) * scale;
  const dir = path.flip ? -1 : 1;
  const offsetFrac = Math.max(-1, Math.min(1, Number(path.offset ?? 0) / 100));
  let fontPx = baseFont;
  let fontCss = fontCssOf(overlay, fontPx);
  ctx.font = fontCss;
  let measured = measureGlyphs(ctx, chars, spacing);
  if (chars.length === 0) {
    return EMPTY_LAYOUT(path.kind, fontPx);
  }

  // autoFit cho vòng tròn: giảm font tối thiểu 40% nếu tổng glyph > chu vi.
  if (path.kind === "circle" && path.radius && Number(path.radius) > 0 && overlay.autoFit) {
    const radius = Number(path.radius) * scale;
    const circumference = Math.PI * 2 * radius;
    let guard = 0;
    while (measured.total > circumference && fontPx > baseFont * 0.4 && guard < 20) {
      const ratio = Math.max(0.7, circumference / measured.total);
      fontPx = Math.max(baseFont * 0.4, fontPx * ratio);
      fontCss = fontCssOf(overlay, fontPx);
      ctx.font = fontCss;
      measured = measureGlyphs(ctx, chars, spacing);
      guard++;
    }
  }

  const glyphs: PathGlyph[] = [];
  const total = measured.total;
  let cursor = 0;

  if (path.kind === "circle") {
    const radius = Math.max(
      8 * scale,
      Number(path.radius) > 0
        ? Number(path.radius) * scale
        : Math.max(total / (Math.PI * 2), fontPx * 1.15),
    );
    const cx = originX + radius;
    const cy = originY + radius;
    const start = ((Number(path.startAngle ?? -90) * Math.PI) / 180);
    const shift = offsetFrac * Math.PI * 2 * radius;
    for (let i = 0; i < chars.length; i++) {
      const glyphWidth = measured.widths[i]!;
      const centerDist = cursor + glyphWidth / 2;
      const angle = start + (dir * (shift + centerDist)) / radius;
      const gx = cx + radius * Math.cos(angle);
      const gy = cy + radius * Math.sin(angle);
      let rotation = angle + (dir * Math.PI) / 2;
      if (dir < 0) rotation += Math.PI;
      glyphs.push({ ch: chars[i]!, x: gx, y: gy, angle: rotation, width: glyphWidth });
      cursor += glyphWidth + spacing;
    }
    return {
      kind: "circle",
      fontSize: fontPx,
      fontCss,
      width: radius * 2,
      height: radius * 2,
      glyphs,
    };
  }

  if (path.kind === "arc") {
    const sweepDeg = Math.max(10, Math.min(350, Number(path.sweep ?? 120)));
    const sweep = (sweepDeg * Math.PI) / 180;
    const radius = Math.max(
      8 * scale,
      Number(path.radius) > 0
        ? Number(path.radius) * scale
        : Math.max(total / sweep, fontPx * 1.4),
    );
    const width = radius * 2;
    const height = radius + fontPx * 1.8;
    const cx = originX + radius;
    const cy = originY + radius;
    const centerAngle = ((Number(path.startAngle ?? -90) * Math.PI) / 180);
    const arcStart = centerAngle - sweep / 2;
    const shift = offsetFrac * sweep * radius;
    for (let i = 0; i < chars.length; i++) {
      const glyphWidth = measured.widths[i]!;
      const centerDist = cursor + glyphWidth / 2;
      const angle = arcStart + (dir * (shift + centerDist)) / radius;
      const gx = cx + radius * Math.cos(angle);
      const gy = cy + radius * Math.sin(angle);
      let rotation = angle + (dir * Math.PI) / 2;
      if (dir < 0) rotation += Math.PI;
      glyphs.push({ ch: chars[i]!, x: gx, y: gy, angle: rotation, width: glyphWidth });
      cursor += glyphWidth + spacing;
    }
    return { kind: "arc", fontSize: fontPx, fontCss, width, height, glyphs };
  }

  // curve: võng mềm theo bề rộng chữ
  const bend = Math.max(-1, Math.min(1, Number(path.bend ?? 0.5)));
  const width = Math.max(total, fontPx * 2);
  const arch = bend * width * 0.3;
  const height = Math.max(fontPx * 1.5, Math.abs(arch) + fontPx * 1.6);
  const baseY = originY + fontPx * 0.95 + (arch < 0 ? -arch : 0);
  const shift = offsetFrac * width;
  for (let i = 0; i < chars.length; i++) {
    const glyphWidth = measured.widths[i]!;
    const centerDist = cursor + glyphWidth / 2 + shift;
    cursor += glyphWidth + spacing;
    if (centerDist < 0 || centerDist > width) continue;
    const t = centerDist / width;
    const gx = originX + t * width;
    const gy = baseY - arch * 4 * t * (1 - t);
    const dy = (-arch * 4 * (1 - 2 * t)) / width;
    let angle = Math.atan2(dy * dir, 1);
    if (dir < 0) angle += Math.PI;
    glyphs.push({ ch: chars[i]!, x: gx, y: gy, angle, width: glyphWidth });
  }
  return { kind: "curve", fontSize: fontPx, fontCss, width, height, glyphs };
}

export function measureTextPathOverlay(overlay: PathTextLayer): {
  width: number;
  height: number;
  kind: "circle" | "arc" | "curve";
} | null {
  const path = getTextPath(overlay);
  if (!path) return null;
  const ctx = getMeasureCtx();
  if (!ctx) {
    const fontPx = Number(overlay.fontSize ?? 32);
    const width = path.kind === "curve" ? 240 : Math.max(fontPx * 3, 120);
    const height = path.kind === "curve" ? fontPx * 2.2 : Math.max(fontPx * 3, 120);
    return { width, height, kind: path.kind };
  }
  const layout = layoutTextPath(ctx, overlay, 1);
  if (!layout) return null;
  return {
    width: Math.max(1, layout.width),
    height: Math.max(1, layout.height),
    kind: layout.kind,
  };
}

/** Vẽ chữ trên đường; trả false nếu layer không có textPath hợp lệ. */
export function paintTextPath(
  ctx: CanvasRenderingContext2D,
  overlay: PathTextLayer,
  scale = 1,
): boolean {
  const path = getTextPath(overlay);
  if (!path) return false;
  const layout = layoutTextPath(ctx, overlay, scale);
  if (!layout) return false;
  const x = Number(overlay.x ?? 0) * scale;
  const y = Number(overlay.y ?? 0) * scale;
  const fontPx = layout.fontSize;
  const bgColor = overlay.background ? String(overlay.background) : null;
  if (bgColor) {
    const pad = fontPx * 0.18;
    const radius = Math.max(0, Number(overlay.backgroundRadius ?? 0) * scale);
    ctx.save();
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    const bx = x - pad;
    const by = y - pad;
    const bw = layout.width + pad * 2;
    const bh = layout.height + pad * 2;
    if (radius > 0) ctx.roundRect(bx, by, bw, bh, Math.min(radius, bw / 2, bh / 2));
    else ctx.rect(bx, by, bw, bh);
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  ctx.font = layout.fontCss;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = String(overlay.color ?? "#FFFFFF");
  if (overlay.shadow) {
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = fontPx * 0.16;
    ctx.shadowOffsetY = fontPx * 0.05;
  }
  const outlineColor = overlay.outline ? String(overlay.outline) : null;
  const outlineWidth = Math.max(1, Number(overlay.outlineWidth ?? 2) * scale);
  for (const glyph of layout.glyphs) {
    ctx.save();
    ctx.translate(glyph.x, glyph.y);
    ctx.rotate(glyph.angle);
    if (outlineColor) {
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = outlineWidth;
      ctx.lineJoin = "round";
      ctx.strokeText(glyph.ch, -glyph.width / 2, 0);
    }
    ctx.fillText(glyph.ch, -glyph.width / 2, 0);
    ctx.restore();
  }
  ctx.restore();
  return true;
}
