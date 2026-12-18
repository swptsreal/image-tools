import { useEffect, useRef } from "react";

export interface ChromeTabItem {
  id: string;
  label: string;
  /** Hậu tố chỉ dành cho trình đọc màn hình / truy vấn tiêu đề đầy đủ. */
  srSuffix?: string;
  badge?: string;
  title?: string;
  /** Ghim cố định tab ở mép phải thanh tab. */
  pinRight?: boolean;
}

interface Props {
  tabs: ChromeTabItem[];
  activeId: string;
  onSelect?: (id: string) => void;
  ariaLabel: string;
  /** Tiêu đề công cụ gốc (ẩn) khi nhãn tab con khác tên công cụ (vd: Edit, Cắt ảnh). */
  srToolTitle?: string;
}

/**
 * Thanh tab gắn đỉnh inspector theo phong cách Chrome tab:
 * tiêu đề nằm trực tiếp trên tab, tab đang chọn nối liền xuống phần nội dung bên dưới.
 */
export default function InspectorTabs({
  tabs,
  activeId,
  onSelect,
  ariaLabel,
  srToolTitle,
}: Props) {
  const barRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({
      behavior: "smooth",
      inline: "nearest",
      block: "nearest",
    });
  }, [activeId]);

  const single = tabs.length === 1;

  return (
    <div
      ref={barRef}
      className={`chrome-tabbar${single ? " is-single" : ""}`}
      role="tablist"
      aria-label={ariaLabel}
      onWheel={(e) => {
        const bar = barRef.current;
        if (!bar || bar.scrollWidth <= bar.clientWidth) return;
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          bar.scrollLeft += e.deltaY;
        }
      }}
    >
      {srToolTitle && <span className="sr-only inspector-title">{srToolTitle}</span>}
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        const isTitle = !srToolTitle && active;
        return (
          <button
            key={tab.id}
            ref={active ? activeRef : undefined}
            type="button"
            role="tab"
            aria-selected={active}
            title={tab.title ?? tab.label}
            className={`chrome-tab${active ? " active" : ""}${isTitle ? " inspector-title" : ""}${single ? " single" : ""}${tab.pinRight ? " chrome-tab-pin-right" : ""}`}
            onClick={() => onSelect?.(tab.id)}
          >
            <span className="chrome-tab-label">
              {tab.label}
              {tab.srSuffix && <span className="sr-only">{tab.srSuffix}</span>}
            </span>
            {tab.badge && <span className="badge chrome-tab-badge">{tab.badge}</span>}
          </button>
        );
      })}
    </div>
  );
}
