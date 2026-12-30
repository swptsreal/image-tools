/** Multi-page document helpers: page seeds, background files, clone/serialize ký. */

import type { GuideLine, Layer, LayerGroup } from "./layers";
import { wt } from "../i18n/locale";

export type PageBackgroundKind = "image" | "solid" | "transparent";

export interface PageBackground {
  kind: PageBackgroundKind;
  color?: string;
  /** Runtime file/url (với nền solid/transparent là PNG sinh cùng kích thước trang). */
  file?: File;
  url?: string;
  hash?: string;
  type?: string;
}

export interface DocPage {
  id: string;
  name: string;
  width: number;
  height: number;
  background: PageBackground;
  /** Luôn có Background raster ở index 0. */
  layers: Layer[];
  groups: LayerGroup[];
  activeLayerId: string | null;
  guides: GuideLine[];
  grid: { visible: boolean; size: number };
  gridSnap?: boolean;
}

/** Trang đầu vào khi tạo thiết kế mới (chưa có background layer/URL runtime). */
export interface DesignPageSeed {
  id?: string;
  name: string;
  width: number;
  height: number;
  file: File;
  background: PageBackground;
  /** Overlay layers (không gồm Background raster); files.tsx sẽ chèn Background ở index 0. */
  layers: Layer[];
  groups: LayerGroup[];
  activeLayerId?: string | null;
  guides?: GuideLine[];
  grid?: { visible: boolean; size: number };
}

export interface DesignSeed {
  name: string;
  title?: string;
  pages: DesignPageSeed[];
  activePageId?: string;
}

export const MAX_PAGE_SIDE = 8192;
export const MIN_PAGE_SIDE = 16;
export const MAX_PAGE_PIXELS = 40_000_000;
export const MAX_PAGES = 100;
export const WARN_PAGES = 50;

export function validatePageSize(width: number, height: number): string | null {
  const w = Math.round(width);
  const h = Math.round(height);
  if (!Number.isFinite(w) || !Number.isFinite(h)) return wt("builtin.pages.sizeMustBeNumber");
  if (w < MIN_PAGE_SIDE || h < MIN_PAGE_SIDE || w > MAX_PAGE_SIDE || h > MAX_PAGE_SIDE) {
    return wt("builtin.pages.sizeOutOfRange", { min: MIN_PAGE_SIDE, max: MAX_PAGE_SIDE });
  }
  if (w * h > MAX_PAGE_PIXELS) {
    return wt("builtin.pages.pixelsExceeded");
  }
  return null;
}

export function newPageId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `page-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export interface BackgroundOptions {
  width: number;
  height: number;
  kind: PageBackgroundKind;
  color?: string;
  gradient?: { colors: string[]; angle?: number } | null;
  name?: string;
}

/** Tạo PNG nền trắng/trong suốt/gradient cùng kích thước trang (client-only). */
export async function createBackgroundFile(opts: BackgroundOptions): Promise<File> {
  const { width, height } = opts;
  const error = validatePageSize(width, height);
  if (error) throw new Error(error);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(wt("builtin.canvas.unsupported"));
  if (opts.gradient && opts.gradient.colors.length >= 2) {
    const angle = ((opts.gradient.angle ?? 135) * Math.PI) / 180;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const half = Math.max(canvas.width, canvas.height);
    const x0 = cx - Math.cos(angle) * half;
    const y0 = cy - Math.sin(angle) * half;
    const x1 = cx + Math.cos(angle) * half;
    const y1 = cy + Math.sin(angle) * half;
    const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
    const colors = opts.gradient.colors;
    colors.forEach((color, index) => {
      gradient.addColorStop(index / Math.max(1, colors.length - 1), color);
    });
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  } else if (opts.kind !== "transparent") {
    ctx.fillStyle = opts.color || "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => (value ? resolve(value) : reject(new Error(wt("builtin.pages.backgroundCreateFailed")))), "image/png");
  });
  const name = opts.name ?? `design-${canvas.width}x${canvas.height}.png`;
  return new File([blob], name, { type: "image/png" });
}

export async function createBlankPageSeed(input: {
  name: string;
  width: number;
  height: number;
  kind?: PageBackgroundKind;
  color?: string;
  gradient?: { colors: string[]; angle?: number } | null;
  title?: string;
}): Promise<DesignPageSeed> {
  const error = validatePageSize(input.width, input.height);
  if (error) throw new Error(error);
  const kind = input.kind ?? "solid";
  const file = await createBackgroundFile({
    width: input.width,
    height: input.height,
    kind,
    color: input.color ?? "#ffffff",
    gradient: input.gradient ?? null,
  });
  return {
    name: input.name,
    width: Math.round(input.width),
    height: Math.round(input.height),
    file,
    background: { kind, color: input.color ?? "#ffffff" },
    layers: [],
    groups: [],
    activeLayerId: null,
    guides: [],
    grid: { visible: false, size: 24 },
  };
}

export function defaultGrid(): { visible: boolean; size: number } {
  return { visible: false, size: 24 };
}

/** Clone nông đủ sâu cho snapshot history. */
export function clonePage(page: DocPage): DocPage {
  return {
    ...page,
    background: { ...page.background },
    layers: page.layers.map((layer) => {
      const copy = { ...layer } as Layer;
      const rec = copy as unknown as Record<string, unknown>;
      if (rec.mask && typeof rec.mask === "object") rec.mask = { ...(rec.mask as object) };
      if (rec.style && typeof rec.style === "object") rec.style = { ...(rec.style as object) };
      return copy;
    }),
    groups: page.groups.map((group) => ({ ...group })),
    guides: page.guides.map((guide) => ({ ...guide })),
    grid: { ...page.grid },
  };
}

/** Clone JSON cho layer/group, sinh id mới và remap groupId/clippedTo. */
export function cloneLayersWithNewIds(
  layers: Layer[],
  groups: LayerGroup[],
  regenerateIds = true,
): { layers: Layer[]; groups: LayerGroup[] } {
  const clonedLayers = JSON.parse(JSON.stringify(layers)) as Record<string, unknown>[];
  const clonedGroups = JSON.parse(JSON.stringify(groups)) as LayerGroup[];
  if (!regenerateIds) {
    return { layers: clonedLayers as unknown as Layer[], groups: clonedGroups };
  }
  const newId = () =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `id-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const groupMap = new Map<string, string>();
  for (const group of clonedGroups) {
    const id = newId();
    groupMap.set(group.id, id);
    group.id = id;
  }
  const layerMap = new Map<string, string>();
  for (const layer of clonedLayers) {
    const old = String(layer.id ?? "");
    const id = newId();
    if (old) layerMap.set(old, id);
    layer.id = id;
  }
  for (const layer of clonedLayers) {
    const gid = typeof layer.groupId === "string" ? layer.groupId : null;
    if (gid && groupMap.has(gid)) layer.groupId = groupMap.get(gid)!;
    else if (gid) layer.groupId = gid;
    const clipped = typeof layer.clippedTo === "string" ? layer.clippedTo : null;
    if (clipped && layerMap.has(clipped)) layer.clippedTo = layerMap.get(clipped)!;
  }
  return { layers: clonedLayers as unknown as Layer[], groups: clonedGroups };
}

/** Chữ ký nhẹ cho auto-save (bỏ File/url blob tạm thời). */
export function pageSignature(page: DocPage): string {
  return [
    page.id,
    page.name,
    page.width,
    page.height,
    page.background.kind,
    page.background.color ?? "",
    page.background.file?.name ?? "",
    page.background.file?.size ?? "",
    page.background.file?.lastModified ?? "",
    JSON.stringify(page.guides),
    JSON.stringify(page.grid),
    page.activeLayerId ?? "",
    JSON.stringify(page.groups),
    JSON.stringify(page.layers, (key, value) => {
      if (key === "url" && page.background.kind === "image" && value === page.background.url) return "";
      return value;
    }),
  ].join("|");
}

export function styleScale(style: unknown, sx: number, sy: number, s: number): unknown {
  if (!style || typeof style !== "object") return style;
  const st = style as Record<string, Record<string, unknown> | undefined | null>;
  const out: Record<string, unknown> = {};
  const copy = (value: Record<string, unknown> | undefined | null) =>
    value ? { ...value } : value;
  if (st.stroke) {
    const stroke = copy(st.stroke);
    if (stroke) stroke.width = Number(stroke.width ?? 0) * s;
    out.stroke = stroke;
  }
  if (st.dropShadow) {
    const shadow = copy(st.dropShadow);
    if (shadow) {
      shadow.blur = Number(shadow.blur ?? 0) * s;
      shadow.x = Number(shadow.x ?? 0) * sx;
      shadow.y = Number(shadow.y ?? 0) * sy;
    }
    out.dropShadow = shadow;
  }
  if (st.glow) {
    const glow = copy(st.glow);
    if (glow) glow.blur = Number(glow.blur ?? 0) * s;
    out.glow = glow;
  }
  if (st.gradientOverlay) out.gradientOverlay = st.gradientOverlay;
  return out;
}
