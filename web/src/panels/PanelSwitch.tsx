import type { ClientPageId } from "../tools";
import PdfPanel from "./PdfPanel";
import IconPanel from "./IconPanel";
import GridPanel from "./GridPanel";
import CollagePanel from "./CollagePanel";
import OcrPanel from "./OcrPanel";
import BlurPanel from "./BlurPanel";
import InpaintPanel from "./InpaintPanel";
import TargetKbPanel from "./TargetKbPanel";
import AdjustPanel from "./AdjustPanel";
import RedactPanel from "./RedactPanel";
import CanvasPanel from "./CanvasPanel";
import CanvasSizePanel from "./CanvasSizePanel";
import CropPanel from "./CropPanel";
import ComposePanel from "./ComposePanel";
import RetouchPanel, { ClonePanel } from "./RetouchPanel";
import PortraitPanel from "./PortraitPanel";
import BatchPanel from "./BatchPanel";

const PANELS: Record<ClientPageId, () => React.JSX.Element> = {
  pdf: PdfPanel,
  icon: IconPanel,
  grid: GridPanel,
  collage: CollagePanel,
  ocr: OcrPanel,
  "face-blur": BlurPanel,
  inpaint: InpaintPanel,
  "target-kb": TargetKbPanel,
  adjust: AdjustPanel,
  redact: RedactPanel,
  canvas: CanvasPanel,
  "canvas-size": CanvasSizePanel,
  crop: CropPanel,
  compose: ComposePanel,
  clone: ClonePanel,
  retouch: RetouchPanel,
  portrait: PortraitPanel,
  batch: BatchPanel,
};

export default function ClientPanel({ id }: { id: ClientPageId }) {
  const Panel = PANELS[id];
  return <Panel />;
}
