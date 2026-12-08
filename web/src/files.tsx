import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

export interface PendingFile {
  key: string;
  file: File;
  url: string;
}

interface FilesContextValue {
  pending: PendingFile[];
  addFiles: (input: FileList | File[] | null) => void;
  removePending: (key: string) => void;
  clearPending: () => void;
  /** Lấy toàn bộ danh sách chờ ra khỏi queue, KHÔNG thu hồi URL (chuyển quyền sở hữu). */
  detachPending: () => PendingFile[];
  /** Trả lại các file chưa xử lý (URL vẫn còn hiệu lực). */
  restorePending: (items: PendingFile[]) => void;
  /** Thu hồi một URL do provider quản lý (dùng khi bỏ kết quả). */
  release: (url: string) => void;
}

const Ctx = createContext<FilesContextValue | null>(null);

export function FilesProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingFile[]>([]);
  const owned = useRef<Set<string>>(new Set());

  const release = useCallback((url: string) => {
    if (owned.current.delete(url)) URL.revokeObjectURL(url);
  }, []);

  const addFiles = useCallback((input: FileList | File[] | null) => {
    if (!input) return;
    const files = Array.from(input);
    if (files.length === 0) return;

    setPending((prev) => [
      ...prev,
      ...files.map((file) => {
        const url = URL.createObjectURL(file);
        owned.current.add(url);
        return { key: crypto.randomUUID(), file, url };
      }),
    ]);
  }, []);

  const removePending = useCallback(
    (key: string) => {
      setPending((prev) => {
        const target = prev.find((item) => item.key === key);
        if (target) release(target.url);
        return prev.filter((item) => item.key !== key);
      });
    },
    [release],
  );

  const clearPending = useCallback(() => {
    setPending((prev) => {
      prev.forEach((item) => release(item.url));
      return [];
    });
  }, [release]);

  const detachPending = useCallback(() => {
    const taken = pending;
    setPending([]);
    return taken;
  }, [pending]);

  const restorePending = useCallback((items: PendingFile[]) => {
    if (items.length === 0) return;
    setPending((prev) => [...items, ...prev]);
  }, []);

  // Dọn toàn bộ URL khi ứng dụng unmount.
  useEffect(() => {
    const urls = owned.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  return (
    <Ctx.Provider
      value={{ pending, addFiles, removePending, clearPending, detachPending, restorePending, release }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useFiles(): FilesContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("FilesProvider chưa được bọc ngoài ứng dụng");
  return ctx;
}
