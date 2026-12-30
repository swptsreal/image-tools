/** Chuyển File/Blob ↔ data URL / File cho layer ảnh. */

import { wt } from "../i18n/locale";

export function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error(wt("builtin.dataUrl.readFailed")));
    reader.readAsDataURL(file);
  });
}

export async function fileFromUrl(
  url: string,
  name: string,
  fallbackType = "image/png",
): Promise<File> {
  const response = await fetch(url);
  const blob = await response.blob();
  return new File([blob], name, {
    type: blob.type || fallbackType,
    lastModified: Date.now(),
  });
}
