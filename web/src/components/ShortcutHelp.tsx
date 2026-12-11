import { X } from "lucide-react";
import { displayKeys, useShortcutsContext } from "../shortcuts-context";

const SCOPE_LABELS: Record<string, string> = {
  global: "Toàn cục",
  Edit: "Edit",
  canvas: "Canvas",
};

export default function ShortcutHelp({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { list, version } = useShortcutsContext();
  if (!open) return null;

  const shortcuts = list();
  const groups = new Map<string, typeof shortcuts>();
  for (const item of shortcuts) {
    const bucket = groups.get(item.scope) ?? [];
    bucket.push(item);
    groups.set(item.scope, bucket);
  }

  return (
    <div className="shortcut-overlay" role="dialog" aria-modal="true" aria-label="Phím tắt">
      <div className="shortcut-card" data-version={version}>
        <div className="shortcut-head">
          <div>
            <div className="shortcut-title">Phím tắt</div>
            <div className="hint">Nhấn ? để mở, Esc để đóng.</div>
          </div>
          <button type="button" className="zoom-btn" onClick={onClose} aria-label="Đóng">
            <X size={15} />
          </button>
        </div>

        <div className="shortcut-body">
          {[...groups.entries()].map(([scope, items]) => (
            <div key={scope} className="shortcut-group">
              <div className="shortcut-scope">{SCOPE_LABELS[scope] ?? scope}</div>
              {items.map((item) => (
                <div className="shortcut-row" key={`${item.keys}-${item.label}`}>
                  <span>{item.label}</span>
                  <kbd>{displayKeys(item.keys)}</kbd>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
