import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { wt } from "./i18n/locale";

export interface Shortcut {
  keys: string;
  label: string;
  handler: (event: KeyboardEvent) => void;
  allowInInput?: boolean;
}

interface Entry {
  scope: string;
  priority: number;
  get: () => Shortcut[];
}

interface ShortcutsContextValue {
  register: (scope: string, get: () => Shortcut[], priority?: number) => () => void;
  list: () => { scope: string; keys: string; label: string }[];
  version: number;
}

const Ctx = createContext<ShortcutsContextValue | null>(null);

function isEditing(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element) return false;
  const tag = element.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    element.isContentEditable
  );
}

function comboOf(event: KeyboardEvent): string {
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push("mod");
  if (event.altKey) parts.push("alt");
  const key = event.key.toLowerCase();
  if (event.shiftKey && key !== "?" && key !== "+") parts.push("shift");
  if (key === " ") parts.push("space");
  else if (key === "+") parts.push("plus");
  else if (key === "=") parts.push("equal");
  else if (key === "-") parts.push("minus");
  else parts.push(key);
  return parts.join("+");
}

export function displayKeys(keys: string): string {
  return keys
    .split("+")
    .map((part) => {
      if (part === "mod") return "Ctrl/Cmd";
      if (part === "alt") return "Alt";
      if (part === "shift") return "Shift";
      if (part === "arrowleft") return "←";
      if (part === "arrowright") return "→";
      if (part === "pagedown") return "PageDown";
      if (part === "pageup") return "PageUp";
      if (part === "plus") return "+";
      if (part === "space") return "Space";
      return part.length === 1 ? part.toUpperCase() : part;
    })
    .join(" + ");
}

export function ShortcutsProvider({ children }: { children: ReactNode }) {
  const entries = useRef<Entry[]>([]);
  const [version, setVersion] = useState(0);

  const register = useCallback(
    (scope: string, get: () => Shortcut[], priority = 0) => {
      const entry: Entry = { scope, priority, get };
      entries.current = [...entries.current, entry];
      setVersion((value) => value + 1);
      return () => {
        entries.current = entries.current.filter((item) => item !== entry);
        setVersion((value) => value + 1);
      };
    },
    [],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const combo = comboOf(event);
      const editing = isEditing(event.target);
      const ordered = [...entries.current].sort((a, b) => b.priority - a.priority);

      for (const entry of ordered) {
        for (const shortcut of entry.get()) {
          if (shortcut.keys !== combo) continue;
          if (editing && !shortcut.allowInInput) continue;
          event.preventDefault();
          event.stopPropagation();
          shortcut.handler(event);
          return;
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const list = useCallback(() => {
    const seen = new Set<string>();
    const out: { scope: string; keys: string; label: string }[] = [];
    for (const entry of entries.current) {
      for (const shortcut of entry.get()) {
        const id = `${entry.scope}|${shortcut.keys}|${shortcut.label}`;
        if (seen.has(id)) continue;
        seen.add(id);
        out.push({ scope: entry.scope, keys: shortcut.keys, label: shortcut.label });
      }
    }
    return out;
  }, []);

  const value = useMemo(
    () => ({ register, list, version }),
    [register, list, version],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useShortcuts(
  scope: string,
  shortcuts: Shortcut[],
  priority = 0,
): void {
  const { register } = useShortcutsContext();
  const ref = useRef(shortcuts);
  ref.current = shortcuts;

  useEffect(() => register(scope, () => ref.current, priority), [register, scope, priority]);
}

export function useShortcutsContext(): ShortcutsContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error(wt("builtin.context.shortcutsProvider"));
  return ctx;
}
