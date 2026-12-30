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
import { useI18n } from '../i18n/I18nProvider';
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
  const { t } = useI18n();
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
      <nav className="quick-tools" aria-label={t('editor.toolbar.quickToolsAria')}>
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
          title={t('editor.toolbar.aiAssistantTitle')}
          aria-label={t('editor.toolbar.aiAssistantAria')}
        >
          <Sparkles size={15} />
        </button>

        <span className="toolbar-sep" aria-hidden="true" />

        <div className="editor-tools" role="group" aria-label={t('editor.toolbar.modesAria')}>
          <button
            type="button"
            className={`zoom-btn${mode === 'select' ? ' active' : ''}`}
            onClick={() => setMode('select')}
            title={t('editor.toolbar.selectTitle')}
            aria-label={t('editor.toolbar.selectAria')}
            aria-pressed={mode === 'select'}
          >
            <MousePointer2 size={15} />
          </button>
          <button
            type="button"
            className={`zoom-btn${mode === 'pan' ? ' active' : ''}`}
            onClick={() => setMode('pan')}
            title={t('editor.toolbar.panTitle')}
            aria-label={t('editor.toolbar.panAria')}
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
                title={t('editor.toolbar.brushTitle')}
                aria-label={t('editor.toolbar.brushAria')}
                aria-pressed={mode === 'brush'}
              >
                <Brush size={15} />
              </button>
              <button
                type="button"
                className={`zoom-btn${mode === 'eyedropper' ? ' active' : ''}`}
                onClick={() => setMode('eyedropper')}
                title={t('editor.toolbar.eyedropperTitle')}
                aria-label={t('editor.toolbar.eyedropperAria')}
                aria-pressed={mode === 'eyedropper'}
              >
                <Pipette size={15} />
              </button>

              <span className="toolbar-sep" aria-hidden="true" />

              <button
                type="button"
                className={`zoom-btn${mode === 'marquee' ? ' active' : ''}`}
                onClick={() => setMode('marquee')}
                title={t('editor.toolbar.marqueeTitle')}
                aria-label={t('editor.toolbar.marqueeAria')}
                aria-pressed={mode === 'marquee'}
              >
                <SquareDashedMousePointer size={15} />
              </button>
              <button
                type="button"
                className={`zoom-btn${mode === 'ellipse' ? ' active' : ''}`}
                onClick={() => setMode('ellipse')}
                title={t('editor.toolbar.ellipseTitle')}
                aria-label={t('editor.toolbar.ellipseAria')}
                aria-pressed={mode === 'ellipse'}
              >
                <CircleDashed size={15} />
              </button>
              <button
                type="button"
                className={`zoom-btn${mode === 'lasso' ? ' active' : ''}`}
                onClick={() => setMode('lasso')}
                title={t('editor.toolbar.lassoTitle')}
                aria-label={t('editor.toolbar.lassoAria')}
                aria-pressed={mode === 'lasso'}
              >
                <Lasso size={15} />
              </button>
              <button
                type="button"
                className={`zoom-btn${mode === 'wand' ? ' active' : ''}`}
                onClick={() => setMode('wand')}
                title={t('editor.toolbar.wandTitle')}
                aria-label={t('editor.toolbar.wandAria')}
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
                title={t('editor.actions.rotateLeft')}
                aria-label={t('editor.actions.rotateLeft')}
              >
                <RotateCcw size={15} />
              </button>
              <button
                type="button"
                className="zoom-btn"
                onClick={() => onRotate('right')}
                disabled={!canEdit}
                title={t('editor.actions.rotateRight')}
                aria-label={t('editor.actions.rotateRight')}
              >
                <RotateCw size={15} />
              </button>
              <button
                type="button"
                className="zoom-btn"
                onClick={() => onFlip('h')}
                disabled={!canEdit}
                title={t('editor.actions.flipHorizontal')}
                aria-label={t('editor.actions.flipHorizontal')}
              >
                <FlipHorizontal size={15} />
              </button>
              <button
                type="button"
                className="zoom-btn"
                onClick={() => onFlip('v')}
                disabled={!canEdit}
                title={t('editor.actions.flipVertical')}
                aria-label={t('editor.actions.flipVertical')}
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
