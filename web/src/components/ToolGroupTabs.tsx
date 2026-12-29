import { useEditor } from "../editor-context";
import { toolTabGroupOf } from "../tools";
import { useTools } from "../i18n/useTools";
import { useI18n } from "../i18n/I18nProvider";
import InspectorTabs, { type ChromeTabItem } from "./InspectorTabs";

/**
 * Shared chrome-style tabs for grouped tools:
 * - Compress (Compress | Compress to KB)
 * - Transform (Resize | Canvas | Trim borders | ID Photo | Product Photo)
 * - Portrait (Retouch | Spot Healing | Face Blur)
 * - Utilities (Images → PDF | OCR | ICO / BMP | Grid Split | Collage | Background & Frame)
 */
export default function ToolGroupTabs() {
  const { toolId, openTool } = useEditor();
  const { t } = useI18n();
  const tools = useTools();
  const group = toolTabGroupOf(toolId);
  if (!group) return null;

  const activeId = group.tabs.some((tab) => tab.id === toolId)
    ? toolId
    : group.tabs[0]!.id;

  const items: ChromeTabItem[] = group.tabs.map((tab) => {
    const def = tools.find((item) => item.id === tab.id);
    return {
      id: tab.id,
      label: t(`tabLabels.${tab.id}`) ?? tab.label,
      srSuffix: tab.id === "ocr" ? " (OCR)" : undefined,
      title: def?.title ?? tab.label,
    };
  });

  return (
    <InspectorTabs
      tabs={items}
      activeId={activeId}
      onSelect={openTool}
      ariaLabel={t(`tabGroups.${group.hubId}`)}
    />
  );
}
