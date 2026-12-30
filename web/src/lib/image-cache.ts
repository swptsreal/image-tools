/** Cache ảnh đã decode để đổi tool không bị nháy khung trắng. */

import { wt } from "../i18n/locale";

const MAX = 10;
const cache = new Map<string, HTMLImageElement>();

export function getCachedImage(src: string): HTMLImageElement | null {
  const image = cache.get(src);
  if (!image) return null;
  // LRU: đưa lên cuối.
  cache.delete(src);
  cache.set(src, image);
  return image;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  const cached = getCachedImage(src);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }

  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      cache.set(src, image);
      if (cache.size > MAX) {
        const oldest = cache.keys().next().value;
        if (oldest) cache.delete(oldest);
      }
      resolve(image);
    };
    image.onerror = () => reject(new Error(wt("builtin.imageCache.loadFailed")));
    image.src = src;
  });
}
