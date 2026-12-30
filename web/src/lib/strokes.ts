/** Nét vẽ tay dùng chung cho canvas editor và khi flatten/export. */

import { wt } from "../i18n/locale";

export type PenKind = "pen" | "brush" | "marker" | "pencil";

export interface StrokePoint {
  x: number;
  y: number;
}

export interface DrawStroke {
  id: string;
  pen: PenKind;
  color: string;
  /** Độ dày nét tính bằng px của ảnh gốc. */
  width: number;
  /** Độ mờ 0..1. */
  opacity: number;
  points: StrokePoint[];
}

export const PEN_LABELS: Record<PenKind, string> = {
  get pen() {
    return wt("builtin.strokes.pen");
  },
  get brush() {
    return wt("builtin.strokes.brush");
  },
  get marker() {
    return wt("builtin.strokes.marker");
  },
  get pencil() {
    return wt("builtin.strokes.pencil");
  },
};

export const PEN_ORDER: PenKind[] = ["brush", "pen", "marker", "pencil"];

interface PenStyle {
  /** Hệ số nhân độ dày người dùng chọn. */
  widthScale: number;
  /** Độ mờ gốc của loại bút (nhân với opacity của nét). */
  alpha: number;
  cap: CanvasLineCap;
  /** Cọ lông thu nhỏ ở hai đầu nét. */
  taper: boolean;
}

const PEN_STYLE: Record<PenKind, PenStyle> = {
  brush: { widthScale: 1, alpha: 1, cap: "round", taper: true },
  pen: { widthScale: 0.55, alpha: 1, cap: "round", taper: false },
  marker: { widthScale: 1.5, alpha: 0.38, cap: "butt", taper: false },
  pencil: { widthScale: 0.5, alpha: 0.7, cap: "round", taper: false },
};

export function penAlpha(pen: PenKind): number {
  return PEN_STYLE[pen].alpha;
}

export function previewStrokeWidth(pen: PenKind, width: number): number {
  return Math.max(0.5, width * PEN_STYLE[pen].widthScale);
}

export function penLineCap(pen: PenKind): CanvasLineCap {
  return PEN_STYLE[pen].cap;
}

/** Path mượt qua các điểm: quadratic qua trung điểm từng cặp. */
export function traceStroke(
  ctx: CanvasRenderingContext2D,
  points: StrokePoint[],
  scale = 1,
) {
  if (points.length === 0) return;
  ctx.beginPath();
  const first = points[0]!;
  ctx.moveTo(first.x * scale, first.y * scale);
  if (points.length === 1) {
    // Chấm tròn cho một lần bấm.
    ctx.lineTo(first.x * scale, first.y * scale);
    return;
  }
  for (let i = 1; i < points.length - 1; i++) {
    const current = points[i]!;
    const next = points[i + 1]!;
    ctx.quadraticCurveTo(
      current.x * scale,
      current.y * scale,
      ((current.x + next.x) / 2) * scale,
      ((current.y + next.y) / 2) * scale,
    );
  }
  const last = points[points.length - 1]!;
  ctx.lineTo(last.x * scale, last.y * scale);
}

/** Vẽ nét cọ có thu nhỏ hai đầu, chia thành các đoạn để đổi độ dày. */
function strokeTapered(
  ctx: CanvasRenderingContext2D,
  points: StrokePoint[],
  width: number,
  scale: number,
) {
  const count = points.length;
  const chunks = Math.min(28, Math.max(2, Math.ceil(count / 8)));
  for (let chunk = 0; chunk < chunks; chunk++) {
    const start = Math.max(0, Math.floor((chunk * count) / chunks) - 1);
    const end = Math.min(count - 1, Math.floor(((chunk + 1) * count) / chunks));
    if (end <= start) continue;
    const middle = (start + end) / 2 / Math.max(1, count - 1);
    const taper = 0.55 + 0.45 * Math.sin(Math.PI * middle);
    ctx.beginPath();
    ctx.moveTo(points[start]!.x * scale, points[start]!.y * scale);
    for (let i = start + 1; i <= end; i++) {
      ctx.lineTo(points[i]!.x * scale, points[i]!.y * scale);
    }
    ctx.lineWidth = Math.max(0.5, width * taper);
    ctx.stroke();
  }
}

/**
 * Vẽ một nét. `applyOpacity = false` dùng cho canvas preview khi vẽ:
 * nét được vẽ đặc và độ mờ do CSS của canvas đảm nhiệm để không bị
 * cộng dồn alpha ở các đoạn chồng nhau.
 */
export function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: DrawStroke,
  scale = 1,
  applyOpacity = true,
  preview = false,
) {
  if (stroke.points.length === 0) return;
  const style = PEN_STYLE[stroke.pen];
  const layerAlpha = ctx.globalAlpha;
  const alpha = applyOpacity
    ? Math.max(0, Math.min(1, stroke.opacity)) * style.alpha
    : 1;
  const width = Math.max(0.5, stroke.width * scale) * style.widthScale;

  ctx.save();
  ctx.lineJoin = "round";
  ctx.strokeStyle = stroke.color;

  if (stroke.pen === "brush") {
    // Quầng mềm quanh nét để phân biệt với bút mực.
    ctx.globalAlpha = layerAlpha * alpha * 0.28;
    ctx.lineCap = "round";
    ctx.lineWidth = width * 1.5;
    traceStroke(ctx, stroke.points, scale);
    ctx.stroke();

    ctx.globalAlpha = layerAlpha * alpha;
    if (style.taper && stroke.points.length >= 4 && alpha > 0.98) {
      strokeTapered(ctx, stroke.points, width, scale);
    } else {
      ctx.lineWidth = width;
      traceStroke(ctx, stroke.points, scale);
      ctx.stroke();
    }
  } else if (stroke.pen === "marker") {
    ctx.globalAlpha = layerAlpha * alpha;
    ctx.lineCap = preview ? "round" : "butt";
    ctx.lineWidth = width;
    traceStroke(ctx, stroke.points, scale);
    ctx.stroke();
  } else if (stroke.pen === "pencil") {
    const pencilWidth = Math.max(0.5, width * 0.75);
    const offset = Math.max(0.6, width * 0.35);
    const grain = Math.max(0.25, width * 0.18);
    ctx.lineCap = "round";
    ctx.globalAlpha = layerAlpha * alpha * 0.55;
    ctx.lineWidth = pencilWidth;
    traceStroke(
      ctx,
      stroke.points.map((point, index) => ({
        x: point.x + Math.sin(index * 1.7) * grain,
        y: point.y + Math.cos(index * 2.3) * grain,
      })),
      scale,
    );
    ctx.stroke();
    ctx.globalAlpha = layerAlpha * alpha * 0.35;
    ctx.lineWidth = pencilWidth * 0.7;
    traceStroke(
      ctx,
      stroke.points.map((point, index) => ({
        x: point.x + offset + Math.cos(index * 2.1) * grain,
        y: point.y - offset * 0.6 + Math.sin(index * 1.3) * grain,
      })),
      scale,
    );
    ctx.stroke();
  } else {
    ctx.globalAlpha = layerAlpha * alpha;
    ctx.lineCap = "round";
    ctx.lineWidth = width;
    traceStroke(ctx, stroke.points, scale);
    ctx.stroke();
  }

  ctx.restore();
}

/** Hộp bao của toàn bộ nét, đã cộng nửa độ dày. Toạ độ theo ảnh gốc. */
export function strokesBounds(strokes: DrawStroke[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let pad = 0;
  for (const stroke of strokes) {
    pad = Math.max(pad, stroke.width * 0.8);
    for (const point of stroke.points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 0, h: 0 };
  return {
    x: minX - pad,
    y: minY - pad,
    w: Math.max(1, maxX - minX + pad * 2),
    h: Math.max(1, maxY - minY + pad * 2),
  };
}

export function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  if (dx === 0 && dy === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(
    0,
    Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)),
  );
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Click có trúng nét không (dùng thay cho hộp bao để chọn layer vẽ tay). */
export function strokesHit(
  strokes: DrawStroke[],
  x: number,
  y: number,
  tolerance = 0,
): boolean {
  for (const stroke of strokes) {
    const limit = stroke.width / 2 + tolerance;
    if (stroke.points.length === 1) {
      const point = stroke.points[0]!;
      if (Math.hypot(x - point.x, y - point.y) <= limit) return true;
      continue;
    }
    for (let i = 1; i < stroke.points.length; i++) {
      const a = stroke.points[i - 1]!;
      const b = stroke.points[i]!;
      if (distanceToSegment(x, y, a.x, a.y, b.x, b.y) <= limit) return true;
    }
  }
  return false;
}

export function translateStrokes(
  strokes: DrawStroke[],
  dx: number,
  dy: number,
): DrawStroke[] {
  return strokes.map((stroke) => ({
    ...stroke,
    points: stroke.points.map((point) => ({ x: point.x + dx, y: point.y + dy })),
  }));
}

/** Rút gọn điểm theo Ramer–Douglas–Peucker để giảm dữ liệu lưu/undo. */
export function simplifyPoints(
  points: StrokePoint[],
  tolerance: number,
): StrokePoint[] {
  if (points.length <= 2 || tolerance <= 0) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    const a = points[start]!;
    const b = points[end]!;
    let farthest = 0;
    let index = -1;
    for (let i = start + 1; i < end; i++) {
      const point = points[i]!;
      const distance = distanceToSegment(point.x, point.y, a.x, a.y, b.x, b.y);
      if (distance > farthest) {
        farthest = distance;
        index = i;
      }
    }
    if (index >= 0 && farthest > tolerance) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  const out = points.filter((_, index) => keep[index] === 1);
  return out.length >= 2 ? out : points;
}
