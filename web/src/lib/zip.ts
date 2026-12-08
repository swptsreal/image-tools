import { zip } from "fflate";

export interface ZipEntry {
  url: string;
  name: string;
}

function uniqueName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let i = 2;
  while (taken.has(`${base}-${i}${ext}`)) i++;
  return `${base}-${i}${ext}`;
}

/**
 * ZIP được tạo ở trình duyệt (không phải Worker) để không tốn CPU server
 * và không bị giới hạn 10ms của Workers Free.
 */
export async function buildZip(
  entries: ZipEntry[],
  fetchBytes: (url: string) => Promise<Uint8Array>,
  onProgress?: (done: number, total: number) => void,
): Promise<Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  const taken = new Set<string>();
  let done = 0;

  for (const entry of entries) {
    const bytes = await fetchBytes(entry.url);
    const name = uniqueName(entry.name, taken);
    taken.add(name);
    files[name] = bytes;
    done++;
    onProgress?.(done, entries.length);
  }

  return new Promise<Uint8Array>((resolve, reject) => {
    zip(files, { level: 0 }, (err, data) => (err ? reject(err) : resolve(data)));
  });
}

export function downloadBytes(bytes: Uint8Array, filename: string): void {
  const buffer = bytes.slice().buffer as ArrayBuffer;
  const blob = new Blob([buffer], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
