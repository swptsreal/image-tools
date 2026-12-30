/** Chạy tool server (/api/jobs) dùng chung cho EditorPage và AI agent. */

import { api, type ApiJob, type Usage } from "../api";
import type { PendingFile } from "../files";
import { fileFromUrl } from "./data-url";
import { isBackground, isImageLayer } from "./layers";
import { backgroundFile, flattenDocument } from "./render-layers";
import type { LayerTransform } from "./layers";
import { wt } from "../i18n/locale";

function outputType(job: ApiJob, fallback: string): string {
  if (job.outFormat) return `image/${job.outFormat}`;
  return fallback || "image/png";
}

export interface RunServerToolArgs {
  item: PendingFile;
  toolId: string;
  params: Record<string, unknown>;
  label?: string;
  applyUsage: (usage: Usage) => void;
  setMask: (key: string, maskUrl: string | undefined, label?: string) => void;
  replacePending: (
    key: string,
    file: File,
    hideOverlays?: boolean,
    label?: string,
    transform?: LayerTransform,
  ) => void;
  replaceLayer: (key: string, layerId: string, file: File, label?: string) => Promise<void>;
}

const TOOL_LABELS: Record<string, string> = {
  get compress() {
    return wt("builtin.runTool.compress");
  },
  get convert() {
    return wt("builtin.runTool.convert");
  },
  get resize() {
    return wt("builtin.runTool.resize");
  },
  get trim() {
    return wt("builtin.runTool.trim");
  },
  get "remove-bg"() {
    return wt("builtin.runTool.remove-bg");
  },
  get upscale() {
    return wt("builtin.runTool.upscale");
  },
  get "id-photo"() {
    return wt("builtin.runTool.id-photo");
  },
  get "product-photo"() {
    return wt("builtin.runTool.product-photo");
  },
  get watermark() {
    return wt("builtin.runTool.watermark");
  },
};

/**
 * Chạy một tool server cho document hiện tại và ghi kết quả đúng target:
 * layer ảnh → replaceLayer; Background → replacePending; composite → flatten.
 * Trả về job để UI hiển thị thông tin.
 */
export async function runServerTool({
  item,
  toolId,
  params,
  label,
  applyUsage,
  setMask,
  replacePending,
  replaceLayer,
}: RunServerToolArgs): Promise<ApiJob> {
  const actionLabel = label ?? TOOL_LABELS[toolId] ?? toolId;
  const background = item.layers.find(isBackground);
  const selected = item.layers.find((layer) => layer.id === item.activeLayerId);
  const imageTarget = selected && isImageLayer(selected) ? selected : null;
  const backgroundTarget = Boolean(background && item.activeLayerId === background.id);
  const input = imageTarget
    ? await fileFromUrl(imageTarget.url, imageTarget.name)
    : backgroundTarget || !background
      ? await backgroundFile(item)
      : await flattenDocument(item);

  const { job, usage } = await api.createJob(input, toolId, params);
  applyUsage(usage);

  // Tải kết quả về máy để bước sau dùng chính bản vừa xử lý.
  const blob = await api.fetchBlob(job.fileUrl);
  const type = blob.type || outputType(job, item.file.type);
  const name = job.fileName || item.file.name;
  const file = new File([blob], name, { type, lastModified: Date.now() });

  // Xoá nền trong suốt trên Background: lưu mask non-destructive.
  if (
    toolId === "remove-bg" &&
    backgroundTarget &&
    !imageTarget &&
    params.background === "transparent"
  ) {
    const maskUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    setMask(item.key, maskUrl, actionLabel);
    return job;
  }

  if (imageTarget) {
    await replaceLayer(item.key, imageTarget.id, file, actionLabel);
    return job;
  }

  replacePending(item.key, file, !backgroundTarget, actionLabel);
  return job;
}
