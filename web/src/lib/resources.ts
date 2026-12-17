/** Thư viện tài nguyên SVG built-in (icon/hình trang trí/khung/nền) + user resource. */

import type { ResourceRecord } from "./library";
import { loadBlob, storeBlob } from "./blob-store";

export type ResourceDef = ResourceRecord;

function svgWrap(body: string, viewBox = "0 0 128 128"): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="128" height="128" fill="none">${body}</svg>`;
}

function icon(paths: string): string {
  return svgWrap(
    `<g stroke="currentColor" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`,
  );
}

function deco(body: string): string {
  return svgWrap(`<g fill="currentColor" stroke="currentColor">${body}</g>`);
}

const ICON_DEFS: { id: string; name: string; tags: string; body: string }[] = [
  { id: "star", name: "Sao", tags: "star sao", body: `<polygon points="64,14 78,48 116,50 86,73 96,110 64,89 32,110 42,73 12,50 50,48"/>` },
  { id: "heart", name: "Tim", tags: "heart tim yeu", body: `<path d="M64 108C30 84 16 66 16 46c0-16 12-28 28-28 10 0 18 5 20 14 2-9 10-14 20-14 16 0 28 12 28 28 0 20-14 38-48 62Z"/>` },
  { id: "check", name: "Dấu tích", tags: "check tick dong y", body: `<path d="M22 66 50 94 106 34"/>` },
  { id: "plus", name: "Dấu cộng", tags: "plus cong them", body: `<path d="M64 22v84M22 64h84"/>` },
  { id: "arrow-right", name: "Mũi tên phải", tags: "arrow right mui ten", body: `<path d="M18 64h88M70 28l36 36-36 36"/>` },
  { id: "arrow-up-right", name: "Mũi tên chéo", tags: "arrow up right cheo", body: `<path d="M32 96 96 32M46 32h50v50"/>` },
  { id: "bell", name: "Chuông", tags: "bell chuong thong bao", body: `<path d="M64 16c-18 0-30 13-30 32v22L22 90h84L94 70V48c0-19-12-32-30-32Z"/><path d="M52 102a12 12 0 0 0 24 0"/>` },
  { id: "gift", name: "Quà", tags: "gift qua tang", body: `<rect x="20" y="52" width="88" height="58" rx="8"/><path d="M14 34h100v24H14zM64 34v76M64 34c-12-18-34-18-34-2 0 6 8 2 34 2Zm0 0c12-18 34-18 34-2 0 6-8 2-34 2Z"/>` },
  { id: "crown", name: "Vương miện", tags: "crown vuong mien", body: `<path d="M18 96 10 38l32 24 22-38 22 38 32-24-8 58Z"/>` },
  { id: "flame", name: "Lửa", tags: "flame lua hot", body: `<path d="M70 12c6 24-6 32-18 48-10 13-16 24-16 36 0 20 16 32 28 32s30-14 30-36c0-18-10-32-24-46-4 12-4 18-10 22 6-22 10-34 10-56Z"/>` },
  { id: "bolt", name: "Tia chớp", tags: "bolt zap tia chop", body: `<path d="M72 8 26 74h34l-6 46 48-70H66z"/>` },
  { id: "pin", name: "Vị trí", tags: "pin map vi tri", body: `<path d="M64 12c-22 0-38 16-38 38 0 28 38 66 38 66s38-38 38-66c0-22-16-38-38-38Z"/><circle cx="64" cy="50" r="14"/>` },
  { id: "cart", name: "Giỏ hàng", tags: "cart gio hang mua", body: `<path d="M14 22h18l14 64h58l12-44H40"/><circle cx="52" cy="104" r="8"/><circle cx="96" cy="104" r="8"/>` },
  { id: "bag", name: "Túi", tags: "bag tui shop", body: `<path d="M26 46h76l8 66H18z"/><path d="M44 46V34a20 20 0 0 1 40 0v12"/>` },
  { id: "tag", name: "Nhãn giá", tags: "tag gia nhan", body: `<path d="M16 20h52l44 44-48 48-48-48z"/><circle cx="42" cy="42" r="8"/>` },
  { id: "clock", name: "Đồng hồ", tags: "clock dong ho thoi gian", body: `<circle cx="64" cy="64" r="48"/><path d="M64 34v32l22 14"/>` },
  { id: "calendar", name: "Lịch", tags: "calendar lich ngay", body: `<rect x="16" y="28" width="96" height="84" rx="10"/><path d="M16 52h96M42 14v28M86 14v28"/>` },
  { id: "phone", name: "Điện thoại", tags: "phone dien thoai lien he", body: `<path d="M34 16c10 0 16 8 18 20l2 12-16 10c6 16 18 28 34 34l10-16 12 2c12 2 20 8 20 18 0 10-8 18-22 18C56 114 14 72 14 36c0-12 8-20 20-20Z"/>` },
  { id: "mail", name: "Thư", tags: "mail thu email", body: `<rect x="14" y="28" width="100" height="72" rx="8"/><path d="m14 38 50 34 50-34"/>` },
  { id: "camera", name: "Máy ảnh", tags: "camera may anh chup", body: `<path d="M18 42h22l8-14h32l8 14h22v58H18z"/><circle cx="64" cy="70" r="18"/>` },
  { id: "music", name: "Nhạc", tags: "music nhac am thanh", body: `<path d="M52 94V26l54-12v68"/><circle cx="36" cy="98" r="16"/><circle cx="90" cy="86" r="16"/>` },
  { id: "play", name: "Phát", tags: "play phat video", body: `<polygon points="38,20 104,64 38,108"/>` },
  { id: "search", name: "Tìm kiếm", tags: "search tim kiem", body: `<circle cx="54" cy="54" r="34"/><path d="m80 80 34 34"/>` },
  { id: "thumbs-up", name: "Thích", tags: "like thich thumbs", body: `<path d="M22 56h20v54H22zM42 108V54c10-8 18-24 22-42 6 0 12 4 12 14 0 8-4 16-6 22h32c8 0 14 8 12 18l-8 34c-2 6-6 8-12 8Z"/>` },
];

const DECO_DEFS: { id: string; name: string; tags: string; body: string }[] = [
  { id: "circle-solid", name: "Chấm tròn", tags: "circle tron", body: `<circle cx="64" cy="64" r="54" fill="currentColor"/>` },
  { id: "ring", name: "Vòng tròn", tags: "ring vong tron", body: `<circle cx="64" cy="64" r="48" fill="none" stroke="currentColor" stroke-width="12"/>` },
  { id: "blob-1", name: "Mảng màu 1", tags: "blob mang mau", body: `<path d="M20 66C16 32 48 10 78 18s40 42 28 68-42 34-66 20S24 86 20 66Z" fill="currentColor"/>` },
  { id: "blob-2", name: "Mảng màu 2", tags: "blob mang mau", body: `<path d="M14 76C10 40 36 14 68 14c36 0 50 28 44 58-6 34-34 48-64 40-22-6-30-18-34-36Z" fill="currentColor"/>` },
  { id: "wave", name: "Sóng", tags: "wave song", body: `<path d="M4 76c20-28 40-28 60 0s40 28 60 0" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round"/>` },
  { id: "zigzag", name: "Zigzag", tags: "zigzag ziczac", body: `<path d="M6 86 28 40l24 42 24-42 24 42 16-30" fill="none" stroke="currentColor" stroke-width="9" stroke-linejoin="round"/>` },
  { id: "burst", name: "Bùng nổ", tags: "burst no star", body: `<polygon points="64,6 76,42 114,26 92,58 122,76 84,82 94,118 64,94 34,118 44,82 6,76 36,58 14,26 52,42" fill="currentColor"/>` },
  { id: "speech", name: "Bong bóng thoại", tags: "speech bubble thoai", body: `<path d="M16 28h84a10 10 0 0 1 10 10v40a10 10 0 0 1-10 10H58L34 112v-24H26a10 10 0 0 1-10-10V38a10 10 0 0 1 10-10Z" fill="currentColor"/>` },
  { id: "ribbon", name: "Ruy băng", tags: "ribbon bang", body: `<path d="M20 18h88v44H20z" fill="currentColor"/><path d="M20 62h28l-4 46-24-14zM108 62H80l4 46 24-14z" fill="currentColor" opacity="0.75"/>` },
  { id: "dots", name: "Chấm bi", tags: "dots cham bi", body: `<g fill="currentColor"><circle cx="24" cy="24" r="10"/><circle cx="64" cy="24" r="10"/><circle cx="104" cy="24" r="10"/><circle cx="44" cy="64" r="10"/><circle cx="84" cy="64" r="10"/><circle cx="24" cy="104" r="10"/><circle cx="64" cy="104" r="10"/><circle cx="104" cy="104" r="10"/></g>` },
  { id: "underline", name: "Gạch chân", tags: "underline gach chan", body: `<path d="M8 52c30 16 82 16 112 0" fill="none" stroke="currentColor" stroke-width="12" stroke-linecap="round"/>` },
  { id: "confetti", name: "Confetti", tags: "confetti phao", body: `<g fill="currentColor"><rect x="18" y="16" width="14" height="28" rx="3" transform="rotate(-22 18 16)"/><rect x="92" y="22" width="14" height="28" rx="3" transform="rotate(30 92 22)"/><circle cx="62" cy="42" r="8"/><rect x="40" y="78" width="14" height="28" rx="3" transform="rotate(40 40 78)"/><circle cx="96" cy="88" r="9"/><circle cx="24" cy="104" r="6"/></g>` },
];

function frameDefs(): { id: string; name: string; tags: string; body: string }[] {
  const b = (body: string) =>
    svgWrap(`<g stroke="currentColor" fill="none" stroke-width="10">${body}</g>`, "0 0 128 128");
  return [
    { id: "frame-corners", name: "Khung 4 góc", tags: "frame khung goc", body: b(`<path d="M16 42V16h26M86 16h26v26M112 86v26H86M42 112H16V86"/>`) },
    { id: "frame-polaroid", name: "Khung Polaroid", tags: "frame polaroid khung anh", body: b(`<rect x="16" y="12" width="96" height="104" rx="4" stroke-width="8"/>`) },
    { id: "frame-double", name: "Khung đôi", tags: "frame doi vien", body: b(`<rect x="12" y="12" width="104" height="104" rx="10"/><rect x="24" y="24" width="80" height="80" rx="5" stroke-width="4" opacity="0.6"/>`) },
    { id: "frame-dashed", name: "Khung nét đứt", tags: "frame dashed net dut", body: svgWrap(`<rect x="14" y="14" width="100" height="100" rx="12" fill="none" stroke="currentColor" stroke-width="8" stroke-dasharray="14 10"/>`) },
    { id: "frame-circle", name: "Khung tròn", tags: "frame tron circle", body: b(`<circle cx="64" cy="64" r="50"/>`) },
    { id: "frame-ticket", name: "Khung vé", tags: "frame ticket ve", body: b(`<path d="M14 28h100v20a16 16 0 0 0 0 32v20H14V80a16 16 0 0 0 0-32Z"/>`) },
    { id: "frame-banner", name: "Khung biểu ngữ", tags: "frame banner bieu ngu", body: b(`<path d="M14 30h100v68H14zM14 46l-4-16h112l-4 16"/>`) },
    { id: "frame-tape", name: "Khung băng dính", tags: "frame tape bang dinh", body: b(`<rect x="14" y="18" width="100" height="92" rx="4"/><path d="M4 34h36M88 94h36" stroke-width="12" opacity="0.75"/>`) },
  ];
}

function backgroundDefs(): { id: string; name: string; tags: string; body: string }[] {
  return [
    {
      id: "bg-dots",
      name: "Nền chấm bi",
      tags: "bg background nen dots",
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128"><rect width="128" height="128" fill="#ffffff"/><g fill="currentColor" opacity="0.35"><circle cx="16" cy="16" r="4"/><circle cx="48" cy="16" r="4"/><circle cx="80" cy="16" r="4"/><circle cx="112" cy="16" r="4"/><circle cx="32" cy="48" r="4"/><circle cx="64" cy="48" r="4"/><circle cx="96" cy="48" r="4"/><circle cx="16" cy="80" r="4"/><circle cx="48" cy="80" r="4"/><circle cx="80" cy="80" r="4"/><circle cx="112" cy="80" r="4"/><circle cx="32" cy="112" r="4"/><circle cx="64" cy="112" r="4"/><circle cx="96" cy="112" r="4"/></g></svg>`,
    },
    {
      id: "bg-grid",
      name: "Nền ô lưới",
      tags: "bg background nen grid luoi",
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128"><rect width="128" height="128" fill="#ffffff"/><g stroke="currentColor" stroke-width="2" opacity="0.28"><path d="M0 32h128M0 64h128M0 96h128M32 0v128M64 0v128M96 0v128"/></g></svg>`,
    },
    {
      id: "bg-stripes",
      name: "Nền sọc chéo",
      tags: "bg background nen stripes soc",
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128"><rect width="128" height="128" fill="#ffffff"/><g stroke="currentColor" stroke-width="10" opacity="0.22"><path d="M-20 20 20-20M-20 68 68-20M-20 116 116-20M20 148 148 20M68 148 148 68M116 148 148 116"/></g></svg>`,
    },
    {
      id: "bg-wave",
      name: "Nền sóng",
      tags: "bg background nen wave song",
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128"><rect width="128" height="128" fill="#ffffff"/><path d="M0 84c20-24 44-24 64 0s44 24 64 0v44H0Z" fill="currentColor" opacity="0.25"/><path d="M0 100c20-18 44-18 64 0s44 18 64 0v28H0Z" fill="currentColor" opacity="0.18"/></svg>`,
    },
    {
      id: "bg-confetti",
      name: "Nền confetti",
      tags: "bg background nen confetti",
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128"><rect width="128" height="128" fill="#ffffff"/><g fill="currentColor" opacity="0.35"><rect x="14" y="18" width="8" height="18" rx="2" transform="rotate(-25 14 18)"/><circle cx="86" cy="28" r="6"/><rect x="104" y="62" width="8" height="18" rx="2" transform="rotate(35 104 62)"/><circle cx="42" cy="70" r="5"/><rect x="24" y="98" width="8" height="16" rx="2" transform="rotate(20 24 98)"/><circle cx="98" cy="106" r="5"/></g></svg>`,
    },
    {
      id: "bg-gradient-blob",
      name: "Nền mảng màu",
      tags: "bg background nen blob gradient",
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128"><rect width="128" height="128" fill="#ffffff"/><circle cx="28" cy="24" r="44" fill="currentColor" opacity="0.22"/><circle cx="108" cy="104" r="48" fill="currentColor" opacity="0.18"/></svg>`,
    },
  ];
}

function buildBuiltinResources(): ResourceDef[] {
  const out: ResourceDef[] = [];
  for (const item of ICON_DEFS) {
    out.push({
      id: `res-icon-${item.id}`,
      name: item.name,
      category: "icon",
      tags: item.tags.split(" "),
      svg: icon(item.body),
      builtin: true,
      tintable: true,
    });
  }
  for (const item of DECO_DEFS) {
    out.push({
      id: `res-shape-${item.id}`,
      name: item.name,
      category: "shape",
      tags: item.tags.split(" "),
      svg: deco(item.body),
      builtin: true,
      tintable: true,
    });
  }
  for (const item of frameDefs()) {
    out.push({
      id: `res-frame-${item.id}`,
      name: item.name,
      category: "frame",
      tags: item.tags.split(" "),
      svg: item.body,
      builtin: true,
      tintable: true,
    });
  }
  for (const item of backgroundDefs()) {
    out.push({
      id: `res-${item.id}`,
      name: item.name,
      category: "background",
      tags: item.tags.split(" "),
      svg: item.body,
      builtin: true,
      tintable: true,
    });
  }
  return out;
}

export const BUILTIN_RESOURCES: ResourceDef[] = buildBuiltinResources();

export const RESOURCE_CATEGORIES: { id: ResourceDef["category"]; label: string }[] = [
  { id: "icon", label: "Icon" },
  { id: "shape", label: "Trang trí" },
  { id: "frame", label: "Khung" },
  { id: "background", label: "Nền" },
];

export function resourceSvg(resource: ResourceDef, color = "#f97316"): string {
  return resource.svg.replace(/currentColor/g, color);
}

export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function resourcePreviewUrl(resource: ResourceDef, color = "#f97316"): string {
  return svgToDataUrl(resourceSvg(resource, color));
}

export async function resolveResourceSvg(resource: ResourceDef): Promise<string> {
  if (resource.svg) return resource.svg;
  if (resource.blobRef) {
    const ref = resource.blobRef;
    const hash = ref.startsWith("blob-ref://") ? ref.slice("blob-ref://".length) : ref;
    const blob = await loadBlob(hash);
    if (blob) return await blob.text();
  }
  return "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 128 128\"></svg>";
}

export async function saveUserResourceSvg(input: {
  name: string;
  category: ResourceDef["category"];
  tags?: string[];
  svg: string;
  tintable?: boolean;
}): Promise<ResourceDef> {
  const sanitizedSvg = input.svg;
  const blob = new Blob([sanitizedSvg], { type: "image/svg+xml" });
  const stored = await storeBlob(blob);
  return {
    id: `user-res-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: input.name.trim().slice(0, 60) || "Tài nguyên của tôi",
    category: input.category,
    tags: input.tags ?? [],
    svg: "",
    blobRef: `blob-ref://${stored.hash}`,
    builtin: false,
    tintable: input.tintable ?? true,
    createdAt: Date.now(),
  };
}
