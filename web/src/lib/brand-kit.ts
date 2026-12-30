/** Brand Kit helpers: validate màu/font/logo, lưu logo vào Blob Store. */

import { loadBlob, resolveBlobUrl, storeBlob } from "./blob-store";
import {
  newLibId,
  normalizeHex,
  type BrandColor,
  type BrandFont,
  type BrandKit,
  type BrandLogo,
} from "./library";
import { sanitizeSvgText } from "./svg-sanitize";
import { loadImage } from "./image-cache";
import { wt } from "../i18n/locale";

export const MAX_BRAND_COLORS = 30;
export const MAX_BRAND_FONTS = 10;
export const MAX_BRAND_LOGOS = 10;
export const MAX_BRAND_LOGO_BYTES = 2 * 1024 * 1024;

export function addBrandColor(kit: BrandKit, name: string, hexInput: string): BrandKit {
  const hex = normalizeHex(hexInput);
  if (!hex) throw new Error(wt("builtin.brandKit.errors.invalidHex"));
  if (kit.colors.length >= MAX_BRAND_COLORS) {
    throw new Error(wt("builtin.brandKit.errors.maxColors", { max: MAX_BRAND_COLORS }));
  }
  const color: BrandColor = {
    id: newLibId("color"),
    name: name.trim().slice(0, 40) || hex,
    hex,
  };
  return { ...kit, colors: [...kit.colors, color] };
}

export function removeBrandColor(kit: BrandKit, id: string): BrandKit {
  return { ...kit, colors: kit.colors.filter((color) => color.id !== id) };
}

export function addBrandFont(
  kit: BrandKit,
  name: string,
  fontId: string,
  role?: "heading" | "body",
): BrandKit {
  if (!fontId) throw new Error(wt("builtin.brandKit.errors.noFontSelected"));
  if (kit.fonts.length >= MAX_BRAND_FONTS) {
    throw new Error(wt("builtin.brandKit.errors.maxFonts", { max: MAX_BRAND_FONTS }));
  }
  const font: BrandFont = {
    id: newLibId("font"),
    name: name.trim().slice(0, 40) || fontId,
    fontId,
    role,
  };
  return { ...kit, fonts: [...kit.fonts, font] };
}

export function removeBrandFont(kit: BrandKit, id: string): BrandKit {
  return { ...kit, fonts: kit.fonts.filter((font) => font.id !== id) };
}

export function removeBrandLogo(kit: BrandKit, id: string): BrandKit {
  return { ...kit, logos: kit.logos.filter((logo) => logo.id !== id) };
}

export async function addBrandLogo(
  kit: BrandKit,
  file: File,
  name?: string,
): Promise<BrandKit> {
  if (kit.logos.length >= MAX_BRAND_LOGOS) {
    throw new Error(wt("builtin.brandKit.errors.maxLogos", { max: MAX_BRAND_LOGOS }));
  }
  if (file.size > MAX_BRAND_LOGO_BYTES) {
    throw new Error(wt("builtin.brandKit.errors.logoTooLarge"));
  }
  let blob: Blob;
  let mime = file.type || "image/png";
  if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name)) {
    const raw = await file.text();
    const sanitized = sanitizeSvgText(raw);
    blob = new Blob([sanitized.svg], { type: "image/svg+xml" });
    mime = "image/svg+xml";
  } else if (/^image\/(png|jpeg|webp)$/.test(mime)) {
    blob = file;
  } else {
    throw new Error(wt("builtin.brandKit.errors.logoUnsupported"));
  }
  const stored = await storeBlob(blob);
  const url = URL.createObjectURL(new Blob([blob], { type: mime }));
  let width = 128;
  let height = 128;
  try {
    const image = await loadImage(url);
    width = image.naturalWidth || 128;
    height = image.naturalHeight || 128;
  } catch {
    /* giữ mặc định */
  } finally {
    URL.revokeObjectURL(url);
  }
  const logo: BrandLogo = {
    id: newLibId("logo"),
    name: (name ?? file.name.replace(/\.[^.]+$/, "")).trim().slice(0, 40) || "Logo",
    ref: `blob-ref://${stored.hash}`,
    width,
    height,
  };
  return { ...kit, logos: [...kit.logos, logo] };
}

export async function brandLogoUrl(logo: BrandLogo): Promise<string | null> {
  const ref = logo.ref;
  if (ref.startsWith("blob-ref://")) {
    return resolveBlobUrl(ref.slice("blob-ref://".length));
  }
  if (ref.startsWith("data:") || ref.startsWith("blob:")) return ref;
  const blob = await loadBlob(ref);
  return blob ? URL.createObjectURL(blob) : null;
}

export function exportBrandKitJson(kit: BrandKit): string {
  return JSON.stringify(
    { format: "image-tools-brand", version: 1, brandKit: kit },
    null,
    2,
  );
}
