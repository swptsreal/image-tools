import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
import { wt } from "./i18n/locale";

interface PreviewContextValue {
  /** File của preview chưa commit; header dùng file này thay cho ảnh hiện tại. */
  previewFile: File | null;
  setPreviewFile: (file: File | null) => void;
}

const Ctx = createContext<PreviewContextValue | null>(null);

export function PreviewProvider({ children }: { children: ReactNode }) {
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  return <Ctx.Provider value={{ previewFile, setPreviewFile }}>{children}</Ctx.Provider>;
}

export function usePreview(): PreviewContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error(wt("builtin.context.previewProvider"));
  return ctx;
}
