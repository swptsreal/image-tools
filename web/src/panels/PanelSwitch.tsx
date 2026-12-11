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
import CropPanel from "./CropPanel";
import ComposePanel from "./ComposePanel";
import PipelinePanel from "./PipelinePanel";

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
  crop: CropPanel,
  compose: ComposePanel,
  pipeline: PipelinePanel,
};

export default function ClientPanel({ id }: { id: ClientPageId }) {
  const Panel = PANELS[id];
  return <Panel />;
}
