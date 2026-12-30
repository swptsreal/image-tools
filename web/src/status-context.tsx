import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { wt } from "./i18n/locale";

export type StatusKind = "idle" | "info" | "success" | "warn" | "error" | "progress";

export interface StatusState {
  kind: StatusKind;
  message: string;
  /** 0…1 nếu có tiến trình cụ thể. */
  progress?: number | null;
}

interface StatusContextValue {
  status: StatusState;
  notify: (message: string, kind?: Exclude<StatusKind, "idle" | "progress">, timeoutMs?: number) => void;  setProgress: (message: string, progress?: number | null) => void;
  clearProgress: () => void;
  clear: () => void;
}

const IDLE: StatusState = { kind: "idle", message: "" };
const Ctx = createContext<StatusContextValue | null>(null);

export function StatusProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<StatusState>(IDLE);
  const timer = useRef<number | null>(null);

  const stopTimer = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => () => stopTimer(), [stopTimer]);

  const notify = useCallback<StatusContextValue["notify"]>(
    (message, kind = "info", timeoutMs = 4000) => {
      stopTimer();
      setStatus({ kind, message });
      if (kind !== "error" && timeoutMs > 0) {
        timer.current = window.setTimeout(() => {
          timer.current = null;
          setStatus(IDLE);
        }, timeoutMs);
      }
    },
    [stopTimer],
  );

  const setProgress = useCallback<StatusContextValue["setProgress"]>(
    (message, progress = null) => {
      stopTimer();
      setStatus({ kind: "progress", message, progress });
    },
    [stopTimer],
  );

  const clearProgress = useCallback(() => {
    setStatus((prev) => (prev.kind === "progress" ? IDLE : prev));
  }, []);

  const clear = useCallback(() => {
    stopTimer();
    setStatus(IDLE);
  }, [stopTimer]);

  const value = useMemo(
    () => ({ status, notify, setProgress, clearProgress, clear }),
    [status, notify, setProgress, clearProgress, clear],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStatus(): StatusContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("StatusProvider must wrap the application");
  return ctx;
}

export interface PanelStatusInput {
  busy?: boolean | string | null;
  busyMessage?: string;
  progress?: string | null;
  error?: string | null;
  message?: string | null;
  warning?: string | null;
}

/**
 * Cầu nối cho panel: đẩy busy/error/progress/message/warning lên footer chung.
 * Panel vẫn giữ state cục bộ để disable nút; chỉ bỏ phần hiển thị trùng lặp.
 */
export function usePanelStatus(input: PanelStatusInput): void {
  const { notify, setProgress, clearProgress, clear } = useStatus();
  const { busy, busyMessage, progress, error, message, warning } = input;
  const errorRef = useRef(error);
  errorRef.current = error;

  useEffect(
    () => () => {
      clearProgress();
      if (errorRef.current) clear();
    },
    [clearProgress, clear],
  );

  useEffect(() => {
    if (error) return;
    if (progress) setProgress(progress);
    else if (busy) setProgress(busyMessage ?? wt("common.processing"));
    else clearProgress();
  }, [busy, busyMessage, progress, error, setProgress, clearProgress]);

  useEffect(() => {
    if (message && !error) notify(message, "success");
  }, [message, error, notify]);

  useEffect(() => {
    if (warning && !error) notify(warning, "warn", 7000);
  }, [warning, error, notify]);

  useEffect(() => {
    if (error) notify(error, "error");
  }, [error, notify]);
}

