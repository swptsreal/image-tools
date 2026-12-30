/** Layout + vẽ chữ nâng cao dùng chung cho canvas editor, bounds và render/export. */

import { fontFamilyCss } from "./fonts";
import { measureTextPathOverlay, paintTextPath } from "./text-path";

export interface TextLayerLike {
  type?: string;
  text?: unknown;
  fontSize?: unknown;
  fontId?: unknown;
  fontFamily?: unknown;
  fontWeight?: unknown;
  bold?: unknown;
  italic?: unknown;
  letterSpacing?: unknown;
  lineHeight?: unknown;
  textAlign?: unknown;
  boxWidth?: unknown;
  boxHeight?: unknown;
  autoFit?: unknown;
  background?: unknown;
  backgroundRadius?: unknown;
  outline?: unknown;
  outlineWidth?: unknown;
  shadow?: unknown;
  color?: unknown;
  x?: unknown;
  y?: unknown;
  textPath?: unknown;
}

export interface TextLine {
  text: string;
  width: number;
  /** Toạ độ tương đối so với góc trái-trên hộp chữ. */
  x: number;
  y: number;
}

export interface TextLayout {
  fontCss: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  width: number;
  height: number;
  lines: TextLine[];
  align: "left" | "center" | "right";
  text: string;
}

let measureCtx: CanvasRenderingContext2D | null = null;

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (!measureCtx && typeof document !== "undefined") {
    measureCtx = document.createElement("canvas").getContext("2d");
  }
  return measureCtx;
}

export function textFontWeight(overlay: TextLayerLike): number {
  const weight = Number(overlay.fontWeight);
  if (Number.isFinite(weight) && weight > 0) return weight;
  return overlay.bold ? 700 : 400;
}

export function textFontCss(overlay: TextLayerLike, fontSizePx: number): string {
  const family = fontFamilyCss(
    typeof overlay.fontId === "string" && overlay.fontId ? overlay.fontId : undefined,
    typeof overlay.fontFamily === "string" && overlay.fontFamily ? overlay.fontFamily : undefined,
  );
  return `${overlay.italic ? "italic " : ""}${textFontWeight(overlay)} ${fontSizePx}px ${family}`;
}

function applyFont(ctx: CanvasRenderingContext2D, overlay: TextLayerLike, fontPx: number) {
  ctx.font = textFontCss(overlay, fontPx);
  // Letter spacing được vẽ thủ công theo từng ký tự nên luôn đặt 0 ở context.
  try {
    (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "0px";
  } catch {
    /* trình duyệt cũ */
  }
}

function measureLine(ctx: CanvasRenderingContext2D, text: string, spacing: number): number {
  if (spacing === 0 || text.length === 0) return ctx.measureText(text || " ").width;
  const chars = Array.from(text);
  if (chars.length === 1) return ctx.measureText(chars[0]!).width;
  let width = 0;
  for (let i = 0; i < chars.length; i++) {
    width += ctx.measureText(chars[i]!).width;
    if (i < chars.length - 1) width += spacing;
  }
  return width;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  spacing: number,
): string[] {
  if (maxWidth <= 0) return [text];
  if (measureLine(ctx, text || " ", spacing) <= maxWidth) return [text];
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  const pushCurrent = () => {
    if (current.length > 0) {
      lines.push(current);
      current = "";
    }
  };
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measureLine(ctx, candidate, spacing) <= maxWidth) {
      current = candidate;
      continue;
    }
    pushCurrent();
    if (measureLine(ctx, word, spacing) <= maxWidth) {
      current = word;
      continue;
    }
    // Từ quá dài: cắt theo ký tự.
    const chars = Array.from(word);
    let chunk = "";
    for (const ch of chars) {
      const next = chunk + ch;
      if (chunk && measureLine(ctx, next, spacing) > maxWidth) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk = next;
      }
    }
    current = chunk;
  }
  pushCurrent();
  if (lines.length === 0) lines.push("");
  return lines;
}

function buildLayout(
  ctx: CanvasRenderingContext2D,
  overlay: TextLayerLike,
  scale: number,
  fontPx: number,
): TextLayout {
  applyFont(ctx, overlay, fontPx);
  const letterSpacing = Number(overlay.letterSpacing ?? 0) * scale;
  const lineHeightFactor = Math.max(0.6, Math.min(4, Number(overlay.lineHeight ?? 1.24)));
  const boxWidth = Math.max(0, Number(overlay.boxWidth ?? 0)) * scale;
  const rawLines = String(overlay.text ?? "").split("\n");
  const wrapped: string[] = [];
  for (const raw of rawLines) {
    const pieces = wrapText(ctx, raw, boxWidth, letterSpacing);
    if (pieces.length === 0) wrapped.push("");
    else wrapped.push(...pieces);
  }
  const measured = wrapped.map((line) => ({
    text: line,
    width: measureLine(ctx, line || " ", letterSpacing),
  }));
  const maxWidth = Math.max(...measured.map((line) => line.width), 1);
  const width = boxWidth > 0 ? Math.max(boxWidth, maxWidth) : maxWidth;
  const align =
    overlay.textAlign === "center" || overlay.textAlign === "right"
      ? (overlay.textAlign as "center" | "right")
      : "left";
  const lineHeight = fontPx * lineHeightFactor;
  const lines: TextLine[] = measured.map((line, index) => {
    let x = 0;
    if (boxWidth > 0) {
      if (align === "center") x = (boxWidth - line.width) / 2;
      else if (align === "right") x = boxWidth - line.width;
    } else if (align === "center") {
      x = (maxWidth - line.width) / 2;
    } else if (align === "right") {
      x = maxWidth - line.width;
    }
    return { text: line.text, width: line.width, x: Math.max(0, x), y: index * lineHeight };
  });
  const boxHeight =
    Number(overlay.boxHeight ?? 0) > 0
      ? Math.max(lines.length * lineHeight, Number(overlay.boxHeight) * scale)
      : lines.length * lineHeight;
  return {
    fontCss: textFontCss(overlay, fontPx),
    fontSize: fontPx,
    lineHeight,
    letterSpacing,
    width,
    height: Math.max(1, boxHeight),
    lines,
    align,
    text: String(overlay.text ?? ""),
  };
}

export function layoutTextOverlay(
  ctx: CanvasRenderingContext2D,
  overlay: TextLayerLike,
  scale = 1,
): TextLayout {
  const baseFont = Math.max(1, Number(overlay.fontSize ?? 32) * scale);
  let fontPx = baseFont;
  let layout = buildLayout(ctx, overlay, scale, fontPx);
  const boxWidth = Math.max(0, Number(overlay.boxWidth ?? 0)) * scale;
  if (boxWidth > 0 && overlay.autoFit) {
    let guard = 0;
    while (
      layout.lines.some((line) => line.width > boxWidth + 0.5) &&
      fontPx > 4 &&
      guard < 16
    ) {
      const widest = Math.max(...layout.lines.map((line) => line.width), 1);
      fontPx = Math.max(4, fontPx * Math.min(0.94, boxWidth / widest));
      layout = buildLayout(ctx, overlay, scale, fontPx);
      guard++;
    }
  }
  return layout;
}

/** Kích thước hộp chữ theo toạ độ document (dùng cho bounds/snap/mask). */
export function measureTextOverlay(overlay: TextLayerLike) {
  const pathSize = overlay.textPath ? measureTextPathOverlay(overlay) : null;
  if (pathSize) {
    return { width: Math.max(1, pathSize.width), height: Math.max(1, pathSize.height) };
  }
  const ctx = getMeasureCtx();
  if (!ctx) {
    const fontSize = Number(overlay.fontSize ?? 32);
    const lines = String(overlay.text ?? "").split("\n");
    const width =
      Number(overlay.boxWidth ?? 0) > 0
        ? Number(overlay.boxWidth)
        : Math.max(...lines.map((line) => line.length), 1) * fontSize * 0.56;
    return { width, height: Math.max(1, lines.length) * fontSize * 1.24 };
  }
  const layout = layoutTextOverlay(ctx, overlay, 1);
  return { width: Math.max(1, layout.width), height: Math.max(1, layout.height) };
}

function drawTextLine(
  ctx: CanvasRenderingContext2D,
  line: TextLine,
  x: number,
  y: number,
  mode: "fill" | "stroke",
  spacing: number,
) {
  if (line.text.length === 0) return;
  if (spacing === 0) {
    if (mode === "fill") ctx.fillText(line.text, x, y);
    else ctx.strokeText(line.text, x, y);
    return;
  }
  const chars = Array.from(line.text);
  let cursor = x;
  for (const ch of chars) {
    if (mode === "fill") ctx.fillText(ch, cursor, y);
    else ctx.strokeText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + spacing;
  }
}

/** Vẽ toàn bộ nội dung text (nền, viền, chữ) tại toạ độ document; caller tự orient/alpha. */
export function paintTextOverlay(
  ctx: CanvasRenderingContext2D,
  overlay: TextLayerLike,
  scale = 1,
) {
  if (overlay.textPath && paintTextPath(ctx, overlay, scale)) return;
  const x = Number(overlay.x ?? 0) * scale;
  const y = Number(overlay.y ?? 0) * scale;
  const layout = layoutTextOverlay(ctx, overlay, scale);
  const fontPx = layout.fontSize;
  const bgColor = overlay.background ? String(overlay.background) : null;
  if (bgColor) {
    const pad = fontPx * 0.18;
    const radius = Math.max(0, Number(overlay.backgroundRadius ?? 0) * scale);
    const bx = x - pad;
    const by = y - pad;
    const bw = layout.width + pad * 2;
    const bh = layout.height + pad * 2;
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    if (radius > 0) ctx.roundRect(bx, by, bw, bh, Math.min(radius, bw / 2, bh / 2));
    else ctx.rect(bx, by, bw, bh);
    ctx.fill();
  }
  applyFont(ctx, overlay, fontPx);
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.fillStyle = String(overlay.color ?? "#FFFFFF");
  if (overlay.shadow) {
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = fontPx * 0.16;
    ctx.shadowOffsetY = fontPx * 0.05;
  }
  for (const line of layout.lines) {
    const lineX = x + line.x;
    const lineY = y + line.y;
    if (overlay.outline) {
      ctx.strokeStyle = String(overlay.outline);
      ctx.lineWidth = Math.max(1, Number(overlay.outlineWidth ?? 2) * scale);
      ctx.lineJoin = "round";
      drawTextLine(ctx, line, lineX, lineY, "stroke", layout.letterSpacing);
    }
    drawTextLine(ctx, line, lineX, lineY, "fill", layout.letterSpacing);
  }
}
