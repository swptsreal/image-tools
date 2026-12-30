import { X } from "lucide-react";
import { displayKeys, useShortcutsContext } from "../shortcuts-context";
import { useI18n } from "../i18n/I18nProvider";

const KNOWN_SCOPES = new Set(["global", "Edit", "canvas"]);

export default function ShortcutHelp({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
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
    <div
      className="shortcut-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t("editor.shortcuts.title")}
    >
      <div className="shortcut-card" data-version={version}>
        <div className="shortcut-head">
          <div>
            <div className="shortcut-title">{t("editor.shortcuts.title")}</div>
            <div className="hint">{t("editor.shortcuts.hint")}</div>
          </div>
          <button type="button" className="zoom-btn" onClick={onClose} aria-label={t("common.close")}>
            <X size={15} />
          </button>
        </div>

        <div className="shortcut-body">
          {[...groups.entries()].map(([scope, items]) => (
            <div key={scope} className="shortcut-group">
              <div className="shortcut-scope">
                {KNOWN_SCOPES.has(scope) ? t(`editor.shortcuts.scopes.${scope}`) : scope}
              </div>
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
