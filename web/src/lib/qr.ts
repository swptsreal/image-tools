/** Tạo mã QR thuần client bằng uqr (MIT) — xuất Data URL PNG hoặc SVG. */

import { encode } from "uqr";
import { ctx2d, makeCanvas } from "./canvas";

export type QrEcc = "L" | "M" | "Q" | "H";

export interface QrConfig {
  text: string;
  ecc: QrEcc;
  fg: string;
  bg: string;
  transparentBg: boolean;
  margin: number;
  rounded: boolean;
  /** Kích thước PNG render (px), mặc định 512 để sắc nét khi phóng to. */
  renderSize?: number;
}

export const DEFAULT_QR_CONFIG: QrConfig = {
  text: "https://image-tools.sonpt.dev",
  ecc: "M",
  fg: "#111827",
  bg: "#ffffff",
  transparentBg: false,
  margin: 2,
  rounded: false,
  renderSize: 512,
};

export function renderQrToCanvas(config: QrConfig): HTMLCanvasElement {
  const value = config.text.trim() || " ";
  const border = Math.max(0, Math.min(8, Math.round(config.margin)));
  const result = encode(value, { ecc: config.ecc, border });
  const modules = result.size;
  const pixelSize = Math.max(128, Math.min(2048, config.renderSize ?? 512));
  const cell = pixelSize / modules;
  const canvas = makeCanvas(pixelSize, pixelSize);
  const ctx = ctx2d(canvas);

  if (!config.transparentBg) {
    ctx.fillStyle = config.bg || "#ffffff";
    ctx.fillRect(0, 0, pixelSize, pixelSize);
  } else {
    ctx.clearRect(0, 0, pixelSize, pixelSize);
  }

  ctx.fillStyle = config.fg || "#111827";
  const radius = config.rounded ? cell * 0.34 : 0;

  for (let row = 0; row < modules; row++) {
    const line = result.data[row]!;
    for (let col = 0; col < modules; col++) {
      if (!line[col]) continue;
      const x = col * cell;
      const y = row * cell;
      if (config.rounded) {
        const pad = cell * 0.06;
        const w = Math.max(1, cell - pad * 2);
        const r = Math.min(radius, w / 2);
        ctx.beginPath();
        ctx.roundRect(x + pad, y + pad, w, w, r);
        ctx.fill();
      } else {
        // Tránh khe hở subpixel giữa các ô liền nhau.
        ctx.fillRect(
          Math.floor(x),
          Math.floor(y),
          Math.ceil(x + cell) - Math.floor(x),
          Math.ceil(y + cell) - Math.floor(y),
        );
      }
    }
  }
  return canvas;
}

export function renderQrToDataUrl(config: QrConfig): string {
  return renderQrToCanvas(config).toDataURL("image/png");
}

export function renderQrToSvg(config: QrConfig): string {
  const value = config.text.trim() || " ";
  const border = Math.max(0, Math.min(8, Math.round(config.margin)));
  const result = encode(value, { ecc: config.ecc, border });
  const modules = result.size;
  const rx = config.rounded ? ' rx="0.32" ry="0.32"' : "";
  const rects: string[] = [];

  for (let row = 0; row < modules; row++) {
    const line = result.data[row]!;
    for (let col = 0; col < modules; col++) {
      if (!line[col]) continue;
      rects.push(`<rect x="${col}" y="${row}" width="1" height="1"${rx}/>`);
    }
  }

  const bgRect = config.transparentBg
    ? ""
    : `<rect width="${modules}" height="${modules}" fill="${config.bg || "#ffffff"}"/>`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${modules} ${modules}" width="512" height="512" shape-rendering="${config.rounded ? "geometricPrecision" : "crispEdges"}">`,
    bgRect,
    `<g fill="${config.fg || "#111827"}">${rects.join("")}</g>`,
    "</svg>",
  ].join("");
}
