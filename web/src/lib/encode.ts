import { ctx2d, makeCanvas, toBlob } from "./canvas";

type Format = "image/jpeg" | "image/webp";

/** Nén lặp để đạt dung lượng mục tiêu, hoàn toàn ở trình duyệt. */
export async function encodeToTarget(
  canvas: HTMLCanvasElement,
  format: Format,
  targetBytes: number,
): Promise<{ blob: Blob; scale: number }> {
  let scale = 1;
  let working = canvas;

  for (let pass = 0; pass < 4; pass++) {
    let low = 0.25;
    let high = 0.96;
    let best: Blob | null = null;

    for (let i = 0; i < 8; i++) {
      const quality = (low + high) / 2;
      const blob = await toBlob(working, format, quality);
      if (blob.size <= targetBytes) {
        best = blob;
        low = quality;
      } else {
        high = quality;
      }
    }

    const smallest = await toBlob(working, format, 0.25);
    if (smallest.size <= targetBytes) {
      return { blob: best ?? smallest, scale };
    }

    // Vẫn quá lớn ở quality thấp nhất → thu nhỏ 15% rồi thử lại.
    if (pass === 3) return { blob: smallest, scale };
    scale *= 0.85;
    const next = makeCanvas(
      Math.max(1, Math.round(working.width * 0.85)),
      Math.max(1, Math.round(working.height * 0.85)),
    );
    ctx2d(next).drawImage(working, 0, 0, next.width, next.height);
    working = next;
  }

  return { blob: await toBlob(working, format, 0.5), scale };
}
