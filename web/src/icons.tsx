import type { LucideIcon } from "lucide-react";
import {
  AppWindow,
  ArrowLeftRight,
  Brush,
  Crop,
  Eraser,
  EyeOff,
  FileText,
  Frame,
  Gauge,
  IdCard,
  Images,
  LayoutGrid,
  Minimize2,
  PenTool,
  Scaling,
  ScanFace,
  ScanText,
  Scissors,
  SlidersHorizontal,
  Stamp,
  Tag,
  Type,
  ZoomIn,
} from "lucide-react";

const TOOL_ICONS: Record<string, LucideIcon> = {
  compress: Minimize2,
  "target-kb": Gauge,
  convert: ArrowLeftRight,
  resize: Scaling,
  crop: Crop,
  trim: Scissors,
  adjust: SlidersHorizontal,
  "remove-bg": Eraser,
  upscale: ZoomIn,
  "id-photo": IdCard,
  "product-photo": Tag,
  watermark: Type,
  edit: PenTool,
  "watermark-logo": Stamp,
  "image-to-pdf": FileText,
  "face-blur": ScanFace,
  redact: EyeOff,
  canvas: Frame,
  ocr: ScanText,
  "icon-export": AppWindow,
  "grid-split": LayoutGrid,
  collage: Images,
  inpaint: Brush,
};

export function ToolIcon({ id, size = 16 }: { id: string; size?: number }) {
  const Icon = TOOL_ICONS[id] ?? LayoutGrid;
  return <Icon size={size} strokeWidth={1.75} aria-hidden="true" />;
}
