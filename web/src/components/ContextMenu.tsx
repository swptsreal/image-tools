import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronRight, type LucideIcon } from "lucide-react";

export interface ContextMenuItem {
  kind?: "item" | "separator";
  id?: string;
  label?: string;
  icon?: LucideIcon;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  active?: boolean;
  onSelect?: () => void;
  children?: ContextMenuItem[];
}

function SubMenuPanel({
  anchor,
  items,
  onCloseAll,
  onCloseSub,
}: {
  anchor: DOMRect;
  items: ContextMenuItem[];
  onCloseAll: () => void;
  onCloseSub: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: anchor.right + 2, top: anchor.top });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const openLeft = anchor.right + rect.width + pad > window.innerWidth;
    const left = openLeft
      ? Math.max(pad, anchor.left - rect.width - 2)
      : Math.min(anchor.right + 2, window.innerWidth - rect.width - pad);
    const top = Math.max(pad, Math.min(anchor.top - 4, window.innerHeight - rect.height - pad));
    setPos({ left, top });
  }, [anchor, items.length]);

  return (
    <div
      ref={ref}
      className="context-menu context-submenu"
      role="menu"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          e.stopPropagation();
          onCloseSub();
        }
      }}
    >
      {items.map((item, index) =>
        item.kind === "separator" ? (
          <div key={`sub-sep-${index}`} className="context-menu-sep" role="separator" />
        ) : (
          <button
            key={item.id ?? `${item.label}-${index}`}
            type="button"
            role="menuitem"
            className={`context-menu-item${item.danger ? " danger" : ""}${item.active ? " active" : ""}`}
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return;
              item.onSelect?.();
              onCloseAll();
            }}
          >
            {item.active ? (
              <Check size={13} aria-hidden="true" />
            ) : (
              item.icon && <item.icon size={14} aria-hidden="true" />
            )}
            <span>{item.label}</span>
            {item.shortcut && <span className="context-menu-key">{item.shortcut}</span>}
          </button>
        ),
      )}
    </div>
  );
}

/**
 * Menu chuột phải dùng chung. Hỗ trợ submenu 2 cấp (hover/click/ArrowRight),
 * tự clamp trong viewport, đóng bằng Escape hoặc click ra ngoài.
 */
export default function ContextMenu({
  x,
  y,
  items,
  onClose,
}: {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [subState, setSubState] = useState<{
    index: number;
    anchor: DOMRect;
    items: ContextMenuItem[];
  } | null>(null);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    setPos({
      left: Math.max(pad, Math.min(x, window.innerWidth - rect.width - pad)),
      top: Math.max(pad, Math.min(y, window.innerHeight - rect.height - pad)),
    });
  }, [x, y, items.length]);

  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const container =
        (document.activeElement?.closest(".context-menu") as HTMLElement | null) ??
        menuRef.current;
      const buttons = Array.from(
        container?.querySelectorAll<HTMLButtonElement>(
          ":scope > .context-menu-item:not(:disabled)",
        ) ?? [],
      );
      if (buttons.length === 0) return;
      event.preventDefault();
      const index = buttons.findIndex((button) => button === document.activeElement);
      const next =
        event.key === "ArrowDown"
          ? (index + 1) % buttons.length
          : (index - 1 + buttons.length) % buttons.length;
      buttons[next]?.focus();
    };
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("scroll", onClose, true);
    const timer = window.setTimeout(() => {
      menuRef.current
        ?.querySelector<HTMLButtonElement>(".context-menu-item:not(:disabled)")
        ?.focus();
    }, 0);
    return () => {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", onClose, true);
      window.clearTimeout(timer);
    };
  }, [onClose]);

  function openSubmenu(index: number, item: ContextMenuItem, el: HTMLElement) {
    if (!item.children || item.children.length === 0 || item.disabled) {
      setSubState(null);
      return;
    }
    setSubState({
      index,
      anchor: el.getBoundingClientRect(),
      items: item.children,
    });
  }

  return createPortal(
    <div ref={rootRef}>
      <div
        ref={menuRef}
        className="context-menu"
        role="menu"
        style={{ left: pos.left, top: pos.top }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {items.map((item, index) => {
          if (item.kind === "separator") {
            return (
              <div key={`sep-${index}`} className="context-menu-sep" role="separator" />
            );
          }
          const hasSub = Boolean(item.children && item.children.length > 0);
          return (
            <button
              key={item.id ?? `${item.label}-${index}`}
              type="button"
              role="menuitem"
              aria-haspopup={hasSub ? "menu" : undefined}
              aria-expanded={hasSub ? subState?.index === index : undefined}
              className={`context-menu-item${item.danger ? " danger" : ""}${item.active ? " active" : ""}${hasSub && subState?.index === index ? " open" : ""}`}
              disabled={item.disabled}
              onMouseMove={(e) => {
                if (hasSub) {
                  if (subState?.index === index) return;
                  openSubmenu(index, item, e.currentTarget);
                } else if (subState) {
                  setSubState(null);
                }
              }}
              onKeyDown={(e) => {
                if (hasSub && e.key === "ArrowRight") {
                  e.preventDefault();
                  openSubmenu(index, item, e.currentTarget);
                  window.setTimeout(() => {
                    rootRef.current
                      ?.querySelector<HTMLButtonElement>(
                        ".context-submenu .context-menu-item:not(:disabled)",
                      )
                      ?.focus();
                  }, 0);
                }
              }}
              onClick={(e) => {
                if (item.disabled) return;
                if (hasSub) {
                  openSubmenu(index, item, e.currentTarget);
                  return;
                }
                item.onSelect?.();
                onClose();
              }}
            >
              {item.active ? (
                <Check size={13} aria-hidden="true" />
              ) : (
                item.icon && <item.icon size={14} aria-hidden="true" />
              )}
              <span>{item.label}</span>
              {item.shortcut && <span className="context-menu-key">{item.shortcut}</span>}
              {hasSub && <ChevronRight size={13} className="context-menu-chevron" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      {subState && (
        <SubMenuPanel
          anchor={subState.anchor}
          items={subState.items}
          onCloseAll={onClose}
          onCloseSub={() => setSubState(null)}
        />
      )}
    </div>,
    document.body,
  );
}
