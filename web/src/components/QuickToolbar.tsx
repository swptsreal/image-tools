import {
  Brush,
  CircleDashed,
  FlipHorizontal,
  FlipVertical,
  Hand,
  Lasso,
  MousePointer2,
  Pipette,
  RotateCcw,
  RotateCw,
  Shapes,
  Sparkles,
  SquareDashedMousePointer,
  WandSparkles,
} from 'lucide-react';
import { QUICK_TOOL_IDS, hubToolIdOf } from '../tools';
import { useTools } from '../i18n/useTools';
import { useEditor } from '../editor-context';
import { useToolMode } from '../tool-mode-context';
import { useAgent } from '../agent/agent-context';
import { ToolIcon } from '../icons';

const QUICK_IDS = QUICK_TOOL_IDS;

interface Props {
  canEdit: boolean;
  showEdit?: boolean;
  onRotate: (direction: 'left' | 'right') => void;
  onFlip: (axis: 'h' | 'v') => void;
}

export default function QuickToolbar({
  canEdit,
  showEdit = true,
  onRotate,
  onFlip,
}: Props) {
  const { toolId, openTool } = useEditor();
  const activeHubId = hubToolIdOf(toolId);
  const { mode, setMode } = useToolMode();
  const { toggle: toggleAgent } = useAgent();
  const allTools = useTools();
  const quick = QUICK_IDS.map((id) =>
    allTools.find((tool) => tool.id === id)
  ).filter((tool): tool is NonNullable<typeof tool> => Boolean(tool));

  return (
    <div className="editor-toolbar">
      <nav className="quick-tools" aria-label="Công cụ chỉnh nhanh">
        {quick.map((tool) => (
          <button
            key={tool.id}
            type="button"
            onClick={() => openTool(tool.id)}
            title={tool.title}
            aria-pressed={activeHubId === tool.id}
            className={`quick-tool${activeHubId === tool.id ? ' active' : ''}`}
          >
            <ToolIcon id={tool.id} size={15} />
            <span className="quick-tool-label">{tool.short}</span>
          </button>
        ))}
      </nav>

      <div className="toolbar-right">
        <button
          type="button"
          className="zoom-btn agent-launch"
          onClick={toggleAgent}
          title="Trợ lý AI (Ctrl/Cmd+K)"
          aria-label="Trợ lý AI"
        >
          <Sparkles size={15} />
        </button>

        <span className="toolbar-sep" aria-hidden="true" />

        <div className="editor-tools" role="group" aria-label="Chế độ chỉnh">
          <button
            type="button"
            className={`zoom-btn${mode === 'select' ? ' active' : ''}`}
            onClick={() => setMode('select')}
            title="Chọn (V)"
            aria-label="Chọn"
            aria-pressed={mode === 'select'}
          >
            <MousePointer2 size={15} />
          </button>
          <button
            type="button"
            className={`zoom-btn${mode === 'pan' ? ' active' : ''}`}
            onClick={() => setMode('pan')}
            title="Di chuyển (H)"
            aria-label="Di chuyển"
            aria-pressed={mode === 'pan'}
          >
            <Hand size={15} />
          </button>

          {toolId === 'edit' && (
            <>
              <button
                type="button"
                className={`zoom-btn${mode === 'brush' ? ' active' : ''}`}
                onClick={() => setMode('brush')}
                title="Vẽ tay (B)"
                aria-label="Vẽ tay"
                aria-pressed={mode === 'brush'}
              >
                <Brush size={15} />
              </button>
              <button
                type="button"
                className={`zoom-btn${mode === 'eyedropper' ? ' active' : ''}`}
                onClick={() => setMode('eyedropper')}
                title="Tìm màu (I)"
                aria-label="Tìm màu"
                aria-pressed={mode === 'eyedropper'}
              >
                <Pipette size={15} />
              </button>

              <span className="toolbar-sep" aria-hidden="true" />

              <button
                type="button"
                className={`zoom-btn${mode === 'marquee' ? ' active' : ''}`}
                onClick={() => setMode('marquee')}
                title="Vùng chọn chữ nhật (M)"
                aria-label="Chọn chữ nhật"
                aria-pressed={mode === 'marquee'}
              >
                <SquareDashedMousePointer size={15} />
              </button>
              <button
                type="button"
                className={`zoom-btn${mode === 'ellipse' ? ' active' : ''}`}
                onClick={() => setMode('ellipse')}
                title="Vùng chọn ellipse (Shift+M)"
                aria-label="Chọn ellipse"
                aria-pressed={mode === 'ellipse'}
              >
                <CircleDashed size={15} />
              </button>
              <button
                type="button"
                className={`zoom-btn${mode === 'lasso' ? ' active' : ''}`}
                onClick={() => setMode('lasso')}
                title="Vùng chọn tự do (L)"
                aria-label="Chọn lasso"
                aria-pressed={mode === 'lasso'}
              >
                <Lasso size={15} />
              </button>
              <button
                type="button"
                className={`zoom-btn${mode === 'wand' ? ' active' : ''}`}
                onClick={() => setMode('wand')}
                title="Magic wand (W)"
                aria-label="Magic wand"
                aria-pressed={mode === 'wand'}
              >
                <WandSparkles size={15} />
              </button>
            </>
          )}
        </div>

        <span className="toolbar-sep" aria-hidden="true" />

        <div className="editor-tools">
          {showEdit && (
            <>
              <button
                type="button"
                className="zoom-btn"
                onClick={() => onRotate('left')}
                disabled={!canEdit}
                title="Xoay trái 90°"
                aria-label="Xoay trái 90°"
              >
                <RotateCcw size={15} />
              </button>
              <button
                type="button"
                className="zoom-btn"
                onClick={() => onRotate('right')}
                disabled={!canEdit}
                title="Xoay phải 90°"
                aria-label="Xoay phải 90°"
              >
                <RotateCw size={15} />
              </button>
              <button
                type="button"
                className="zoom-btn"
                onClick={() => onFlip('h')}
                disabled={!canEdit}
                title="Lật ngang"
                aria-label="Lật ngang"
              >
                <FlipHorizontal size={15} />
              </button>
              <button
                type="button"
                className="zoom-btn"
                onClick={() => onFlip('v')}
                disabled={!canEdit}
                title="Lật dọc"
                aria-label="Lật dọc"
              >
                <FlipVertical size={15} />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
