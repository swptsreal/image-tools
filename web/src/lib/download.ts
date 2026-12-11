import { zip } from "fflate";
import { downloadBlob } from "./canvas";

export function saveFile(file: File): void {
  downloadBlob(file, file.name);
}

export async function saveAll(files: File[]): Promise<void> {
  if (files.length === 0) return;
  const out: Record<string, Uint8Array> = {};
  const taken = new Set<string>();
  for (const file of files) {
    let name = file.name;
    const dot = name.lastIndexOf(".");
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    let index = 2;
    while (taken.has(name)) name = `${base}-${index++}${ext}`;
    taken.add(name);
    out[name] = new Uint8Array(await file.arrayBuffer());
  }
  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    zip(out, { level: 0 }, (err, data) => (err ? reject(err) : resolve(data)));
  });
  downloadBlob(
    new Blob([bytes.slice().buffer as ArrayBuffer], { type: "application/zip" }),
    `image-tools-${Date.now()}.zip`,
  );
}
