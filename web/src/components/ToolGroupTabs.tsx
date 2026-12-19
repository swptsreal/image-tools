import { useEditor } from "../editor-context";
import { TOOLS, toolTabGroupOf } from "../tools";
import InspectorTabs, { type ChromeTabItem } from "./InspectorTabs";

/**
 * Thanh Chrome tab dùng chung cho các nhóm công cụ gộp:
 * - Nén ảnh (Nén ảnh | Nén theo KB)
 * - Transform (Resize | Canvas | Cắt viền | Ảnh thẻ | Ảnh sản phẩm)
 * - Chân dung (Retouch | Vá mụn | Mờ mặt)
 * - Tiện ích (Ảnh → PDF | Trích chữ | ICO / BMP | Tách lưới | Ghép ảnh | Nền & khung)
 */
export default function ToolGroupTabs() {
  const { toolId, openTool } = useEditor();
  const group = toolTabGroupOf(toolId);
  if (!group) return null;

  const activeId = group.tabs.some((tab) => tab.id === toolId)
    ? toolId
    : group.tabs[0]!.id;

  const items: ChromeTabItem[] = group.tabs.map((tab) => {
    const def = TOOLS.find((t) => t.id === tab.id);
    return {
      id: tab.id,
      label: tab.label,
      srSuffix: tab.id === "ocr" ? " (OCR)" : undefined,
      title: def?.title ?? tab.label,
    };
  });

  return (
    <InspectorTabs
      tabs={items}
      activeId={activeId}
      onSelect={openTool}
      ariaLabel={group.ariaLabel}
    />
  );
}
