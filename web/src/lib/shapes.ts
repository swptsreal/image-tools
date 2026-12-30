/** Vẽ các hình dựng sẵn dùng chung cho canvas editor và khi flatten/export. */

import { wt } from "../i18n/locale";

export type ShapeKind =
  | "rect"
  | "square"
  | "ellipse"
  | "circle"
  | "line"
  | "arrow"
  | "curve"
  | "triangle"
  | "star";

export const SHAPE_LABELS: Record<ShapeKind, string> = {
  get rect() {
    return wt("builtin.shapes.rect");
  },
  get square() {
    return wt("builtin.shapes.square");
  },
  get ellipse() {
    return wt("builtin.shapes.ellipse");
  },
  get circle() {
    return wt("builtin.shapes.circle");
  },
  get line() {
    return wt("builtin.shapes.line");
  },
  get arrow() {
    return wt("builtin.shapes.arrow");
  },
  get curve() {
    return wt("builtin.shapes.curve");
  },
  get triangle() {
    return wt("builtin.shapes.triangle");
  },
  get star() {
    return wt("builtin.shapes.star");
  },
};

export const SHAPE_ORDER: ShapeKind[] = [
  "arrow",
  "line",
  "curve",
  "rect",
  "square",
  "ellipse",
  "circle",
  "triangle",
  "star",
];

const CLOSED: ShapeKind[] = [
  "rect",
  "square",
  "ellipse",
  "circle",
  "triangle",
  "star",
];

export function isClosedShape(shape: ShapeKind): boolean {
  return CLOSED.includes(shape);
}

/** Vuông/tròn giữ cạnh bằng nhau khi kéo hoặc resize. */
export function isAspectLockedShape(shape: ShapeKind): boolean {
  return shape === "square" || shape === "circle";
}

export interface ShapeGradient {
  from: string;
  to: string;
  /** Góc gradient tính theo độ (0 = trái→phải). */
  angle: number;
}

export interface ShapeStyle {
  shape: ShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string | null;
  fillGradient?: ShapeGradient | null;
  stroke: string | null;
  strokeWidth: number;
  strokeDash?: number[] | null;
  lineCap?: CanvasLineCap;
  lineJoin?: CanvasLineJoin;
  radius: number;
  /** Đường/mũi tên/cong: đảo hướng để giữ đúng chiều kéo. */
  invertX?: boolean;
  invertY?: boolean;
  shadow?: boolean;
  shadowBlur?: number;
  shadowColor?: string;
  shadowOffsetY?: number;
}

function starPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const outerX = w / 2;
  const outerY = h / 2;
  const innerRatio = 0.42;
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const ratio = i % 2 === 0 ? 1 : innerRatio;
    const px = cx + Math.cos(angle) * outerX * ratio;
    const py = cy + Math.sin(angle) * outerY * ratio;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/** Vẽ hình theo toạ độ ảnh gốc, nhân đồng bộ cả vị trí (x, y) lẫn kích thước theo `scale`. */
export function drawShape(
  ctx: CanvasRenderingContext2D,
  style: ShapeStyle,
  scale = 1,
) {
  const x = style.x * scale;
  const y = style.y * scale;
  const w = style.width * scale;
  const h = style.height * scale;
  const closed = isClosedShape(style.shape);
  const strokeWidth = Math.max(1, style.strokeWidth * scale);

  if (style.shadow) {
    ctx.shadowColor = style.shadowColor ?? "rgba(0,0,0,0.45)";
    ctx.shadowBlur = (style.shadowBlur ?? 18) * scale;
    ctx.shadowOffsetY = (style.shadowOffsetY ?? 8) * scale;
  }

  const startX = style.invertX ? x + w : x;
  const startY = style.invertY ? y + h : y;
  const endX = style.invertX ? x : x + w;
  const endY = style.invertY ? y : y + h;

  ctx.beginPath();
  if (style.shape === "rect" || style.shape === "square") {
    const radius = Math.min(Math.max(0, style.radius) * scale, w / 2, h / 2);
    if (radius > 0) ctx.roundRect(x, y, w, h, radius);
    else ctx.rect(x, y, w, h);
  } else if (style.shape === "ellipse" || style.shape === "circle") {
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if (style.shape === "triangle") {
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
  } else if (style.shape === "star") {
    starPath(ctx, x, y, w, h);
  } else if (style.shape === "line" || style.shape === "arrow") {
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
  } else if (style.shape === "curve") {
    const mx = (startX + endX) / 2;
    const my = (startY + endY) / 2;
    const dx = endX - startX;
    const dy = endY - startY;
    const length = Math.hypot(dx, dy) || 1;
    const bow = 0.26;
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(
      mx - (dy / length) * length * bow,
      my + (dx / length) * length * bow,
      endX,
      endY,
    );
  }

  if (closed && (style.fill || style.fillGradient)) {
    if (style.fillGradient) {
      const angle = ((style.fillGradient.angle ?? 0) * Math.PI) / 180;
      const cx = x + w / 2;
      const cy = y + h / 2;
      const half = Math.max(w, h) / 2 || 1;
      const gradient = ctx.createLinearGradient(
        cx - Math.cos(angle) * half,
        cy - Math.sin(angle) * half,
        cx + Math.cos(angle) * half,
        cy + Math.sin(angle) * half,
      );
      gradient.addColorStop(0, style.fillGradient.from);
      gradient.addColorStop(1, style.fillGradient.to);
      ctx.fillStyle = gradient;
    } else {
      ctx.fillStyle = style.fill!;
    }
    ctx.fill();
  }
  if (style.stroke && (!closed || style.strokeWidth > 0)) {
    ctx.strokeStyle = style.stroke;
    ctx.lineWidth = strokeWidth;
    ctx.lineJoin = style.lineJoin ?? "round";
    ctx.lineCap = style.lineCap ?? "round";
    if (style.strokeDash && style.strokeDash.length > 0) {
      ctx.setLineDash(style.strokeDash.map((value) => Math.max(0, value) * scale));
    }
    ctx.stroke();
    if (style.strokeDash && style.strokeDash.length > 0) ctx.setLineDash([]);
  }

  if (style.shape === "arrow") {
    const dx = endX - startX;
    const dy = endY - startY;
    const length = Math.hypot(dx, dy);
    if (length > 1) {
      const angle = Math.atan2(dy, dx);
      const head = Math.min(length * 0.45, Math.max(9 * scale, strokeWidth * 4));
      ctx.beginPath();
      ctx.moveTo(endX, endY);
      ctx.lineTo(
        endX - head * Math.cos(angle - Math.PI / 7),
        endY - head * Math.sin(angle - Math.PI / 7),
      );
      ctx.lineTo(
        endX - head * Math.cos(angle + Math.PI / 7),
        endY - head * Math.sin(angle + Math.PI / 7),
      );
      ctx.closePath();
      ctx.fillStyle =
        style.stroke ?? style.fill ?? style.fillGradient?.to ?? "#ffffff";
      ctx.fill();
    }
  }
}
