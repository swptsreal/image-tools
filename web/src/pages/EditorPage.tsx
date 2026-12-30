import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { Copy, Cloud, Download, Redo2, SlidersHorizontal, Trash2, Undo2, X } from 'lucide-react';
import { ApiError, api, formatBytes, savedPercent, type ApiJob } from '../api';
import {
  DEFAULT_TOOL_ID,
  PRESETS,
  defaultParams,
  toolTabGroupOf,
  type Control,
} from '../tools';
import { useTools } from '../i18n/useTools';
import { useI18n } from '../i18n/I18nProvider';
import { useAppState } from '../state';
import { useStatus } from '../status-context';
import { useEditor } from '../editor-context';
import { useFiles, type PendingFile } from '../files';
import { runServerTool } from '../lib/run-tool';
import EditorCanvas from '../components/EditorCanvas';
import QuickToolbar from '../components/QuickToolbar';
import LayerDock from '../components/LayerDock';
import StatusFooter from '../components/StatusFooter';
import InspectorTabs from '../components/InspectorTabs';
import ToolGroupTabs from '../components/ToolGroupTabs';
import IdPhotoQuick from '../panels/IdPhotoQuick';
import ReplaceBgPanel from '../panels/ReplaceBgPanel';
import ContextMenu from '../components/ContextMenu';
import ConfirmDialog from '../components/ConfirmDialog';
import NumberInput from '../components/NumberInput';

const WORK_KEY = 'it_editor_work';

export default function EditorPage() {
  const { toolId } = useEditor();
  const { t, path } = useI18n();
  const tools = useTools();
  const tool =
    tools.find((item) => item.id === toolId) ??
    tools.find((item) => item.id === DEFAULT_TOOL_ID) ??
    tools[0]!;

  const { state, applyUsage } = useAppState();
  const { setProgress: setGlobalProgress, notify, clearProgress } = useStatus();
  const {
    pending,
    activeKey,
    setActiveKey,
    addFiles,
    removePending,
    replacePending,
    setMask,
    replaceLayer,
    undoPending,
    redoPending,
    clearPending,
  } = useFiles();

  const [params, setParams] = useState<Record<string, unknown>>(() =>
    defaultParams(tool)
  );
  const [idTab, setIdTab] = useState<'ai' | 'quick'>('ai');
  const [bgTab, setBgTab] = useState<'remove' | 'replace'>('remove');
  const [replacePreviewUrl, setReplacePreviewUrl] = useState<string | null>(null);
  const [activeSize, setActiveSize] = useState<{ w: number; h: number } | null>(null);
  const [confirmAction, setConfirmAction] = useState<'clear' | 'download' | null>(null);

  useEffect(() => {
    const onBgTab = (event: Event) => {
      const next = (event as CustomEvent<'remove' | 'replace'>).detail;
      if (next === 'remove' || next === 'replace') setBgTab(next);
    };
    window.addEventListener('it:bg-tab', onBgTab);
    return () => window.removeEventListener('it:bg-tab', onBgTab);
  }, []);

  useEffect(() => {
    if (tool.id !== 'remove-bg' || bgTab !== 'replace') {
      setReplacePreviewUrl(null);
    }
  }, [tool.id, bgTab]);
  const [filmMenu, setFilmMenu] = useState<{ x: number; y: number; key: string } | null>(
    null,
  );
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [busyAll, setBusyAll] = useState(false);
  const [batchConfirm, setBatchConfirm] = useState<string[] | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);
  const [sheetBusy, setSheetBusy] = useState(false);
  const [lastJob, setLastJob] = useState<{ key: string; job: ApiJob } | null>(
    null
  );
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!inspectorOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setInspectorOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspectorOpen]);

  const runToken = useRef(0);
  const aliveRef = useRef(true);
  const firstTool = useRef(true);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  const active =
    pending.find((item) => item.key === activeKey) ?? pending[0] ?? null;
  const activeId = active?.key ?? null;
  const meta = lastJob && lastJob.key === activeId ? lastJob.job : null;

  const exhausted = state.usage.remaining === 0;
  const limit = state.usage.remaining;
  const busy = busyAll || busyKey !== null;
  const processingActive = Boolean(activeId) && busyKey === activeId;
  const canUndo = Boolean(active && active.cursor > 0);
  const canRedo = Boolean(active && active.cursor < active.history.length - 1);

  const upscaleCaps = (() => {
    if (!activeSize) return { can2: true, can4: true };
    const { w, h } = activeSize;
    const pixels = w * h;
    const withinDim = w <= 2000 && h <= 2000;
    return {
      can2: withinDim && pixels <= 2_250_000,
      can4: withinDim && pixels <= 450_000,
    };
  })();
  const upscaleBlocked =
    tool.id === 'upscale' && Boolean(activeSize) && !upscaleCaps.can2;

  useEffect(() => {
    if (!active) setActiveSize(null);
  }, [active]);

  useEffect(() => {
    if (tool.id !== 'upscale') return;
    if (!upscaleCaps.can4 && upscaleCaps.can2 && String(params.factor ?? '2') === '4') {
      setParams((prev) => ({ ...prev, factor: '2' }));
    }
  }, [tool.id, upscaleCaps.can2, upscaleCaps.can4, params.factor]);

  // Khôi phục công việc sau khi F5.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(WORK_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        toolId?: string;
        params?: Record<string, unknown>;
      };
      if (saved.toolId !== toolId) return;

      if (saved.params) setParams({ ...defaultParams(tool), ...saved.params });
    } catch {
      /* bỏ qua */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lưu thông số mỗi khi có thay đổi.
  useEffect(() => {
    try {
      localStorage.setItem(WORK_KEY, JSON.stringify({ toolId, params }));
    } catch {
      /* bỏ qua */
    }
  }, [toolId, params]);

  // Đổi tool → thông số mới, nhưng ảnh và pipeline giữ nguyên.
  useEffect(() => {
    if (firstTool.current) {
      firstTool.current = false;
      return;
    }
    setParams(defaultParams(tool));
    setDirty(false);
    setError(null);
    setBatchConfirm(null);
  }, [toolId, tool]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      runToken.current++;
    };
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      runToken.current++;
    };
  }, []);

  useEffect(() => {
    if (progress) setGlobalProgress(progress);
    else clearProgress();
  }, [progress, setGlobalProgress, clearProgress]);

  useEffect(() => {
    if (error) notify(error, "error");
  }, [error, notify]);

  useEffect(() => {
    if (exhausted) {
      notify(
        t('editor.page.limitExhausted', { limit: state.usage.limit }),
        "warn",
        0,
      );
    }
  }, [exhausted, state.usage.limit, notify, t]);

  function setParam(name: string, value: unknown) {
    setParams((prev) => ({ ...prev, [name]: value }));
    setDirty(true);
  }

  function pick() {
    inputRef.current?.click();
  }

  function onPick(input: FileList | File[] | null) {
    setError(null);
    addFiles(input);
    setDirty(true);
  }

  function removeImage(key: string) {
    removePending(key);
    if (activeKey === key) setActiveKey(null);
  }

  function openFilmMenu(event: ReactMouseEvent, key: string) {
    event.preventDefault();
    event.stopPropagation();
    setActiveKey(key);
    setFilmMenu({ x: event.clientX, y: event.clientY, key });
  }

  function downloadFilm() {
    const item = filmMenu ? pending.find((entry) => entry.key === filmMenu.key) : null;
    if (!item) return;
    const link = document.createElement('a');
    link.href = item.url;
    link.download = item.file.name;
    link.click();
  }

  async function copyFilm() {
    const item = filmMenu ? pending.find((entry) => entry.key === filmMenu.key) : null;
    if (!item) return;
    try {
      const blob = await fetch(item.url).then((response) => response.blob());
      await navigator.clipboard.write([
        new ClipboardItem({ [blob.type || 'image/png']: blob }),
      ]);
    } catch {
      /* clipboard không khả dụng */
    }
  }

  async function runOne(item: PendingFile, index: number, total: number) {
    setBusyKey(item.key);
    setProgress(
      total > 1
        ? t('editor.page.processingMulti', {
            index: index + 1,
            total,
            name: item.file.name,
          })
        : t('editor.page.processingSingle', { name: item.file.name })
    );

    const job = await runServerTool({
      item,
      toolId: tool.id,
      params,
      label: tool.title,
      applyUsage,
      setMask,
      replacePending,
      replaceLayer,
    });

    if (!aliveRef.current) return null;
    setLastJob({ key: item.key, job });
    return job;
  }

  async function applyActive(): Promise<boolean> {
    if (!active || busy) return false;

    const token = ++runToken.current;
    setBusyAll(false);
    setError(null);
    setBatchConfirm(null);

    try {
      const job = await runOne(active, 0, 1);
      if (token !== runToken.current) return false;
      setDirty(false);
      if (job && job.warnings.length > 0) {
        notify(job.warnings[0]!, 'warn', 7000);
      } else {
        notify(t('editor.page.processedSuccess'), 'success');
      }
      return true;
    } catch (err) {
      if (token !== runToken.current) return false;
      if (err instanceof ApiError && err.code === 'LIMIT_REACHED') {
        setError(err.message);
        try {
          applyUsage((await api.state()).usage);
        } catch {
          /* ignore */
        }
      } else {
        setError(
          err instanceof Error ? err.message : t('editor.page.processingFailed')
        );
      }
      return false;
    } finally {
      if (token === runToken.current) {
        setBusyKey(null);
        setProgress(null);
      }
    }
  }

  /** Chạy ảnh đang chọn trước, sau đó mới xin xác nhận chạy phần còn lại. */
  async function applyRepresentative() {
    if (!active || busy || pending.length <= 1) return;
    const ok = await applyActive();
    if (!ok) return;
    const rest = pendingRef.current
      .filter((item) => item.key !== active.key)
      .map((item) => item.key);
    if (rest.length > 0) setBatchConfirm(rest);
  }

  async function runBatch(ids: string[]) {
    if (ids.length === 0 || busyAll) return;

    const token = ++runToken.current;
    setBatchConfirm(null);
    setBusyAll(true);
    setError(null);

    try {
      let done = 0;
      for (const id of ids) {
        if (!aliveRef.current || runToken.current !== token) return;
        const item = pendingRef.current.find((entry) => entry.key === id);
        if (!item) continue;
        await runOne(item, done + 1, ids.length + 1);
        done++;
      }
      setDirty(false);
    } catch (err) {
      if (token !== runToken.current) return;
      if (err instanceof ApiError && err.code === 'LIMIT_REACHED') {
        setError(err.message);
        try {
          applyUsage((await api.state()).usage);
        } catch {
          /* ignore */
        }
      } else {
        setError(
          err instanceof Error ? err.message : t('editor.page.batchFailed')
        );
      }
    } finally {
      if (token === runToken.current) {
        setBusyAll(false);
        setBusyKey(null);
        setProgress(null);
      }
    }
  }

  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const files = Array.from(event.clipboardData?.files ?? []);
      if (files.length > 0) {
        setError(null);
        addFiles(files);
        setDirty(true);
      }
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addFiles]);

  /** Xoay/lật chạy ngay trên trình duyệt — không gọi server, không tốn lượt. */
  async function quickEdit(kind: 'rotL' | 'rotR' | 'flipH' | 'flipV') {
    if (!active || busy) return;

    setGlobalProgress(t('editor.page.rotatingProgress'));
    try {
      const { rotateDocument } = await import('../lib/rotate');
      const { file, transform } = await rotateDocument(active, kind);
      replacePending(
        active.key,
        file,
        false,
        t('editor.actions.rotateFlipHistory'),
        transform
      );
      setDirty(true);
      notify(t('editor.page.rotatedSuccess'), 'success');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('editor.page.editFailed')
      );
    } finally {
      clearProgress();
    }
  }

  async function downloadZip() {
    if (pending.length === 0) return;

    setZipping(true);
    setError(null);
    setGlobalProgress(t('download.creatingZip'));
    try {
      const { buildZip, downloadBytes } = await import('../lib/zip');
      const bytes = await buildZip(
        pending.map((item) => ({ url: item.url, name: item.file.name })),
        (url) => api.fetchBytes(url)
      );
      downloadBytes(bytes, `image-tools-${Date.now()}.zip`);
      notify(t('download.zipReady', { count: pending.length }), 'success');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('download.exportError')
      );
    } finally {
      setZipping(false);
      clearProgress();
    }
  }

  async function downloadSheet() {
    if (!active) return;
    setSheetBusy(true);
    setError(null);
    setGlobalProgress(t('editor.page.creatingSheet'));
    try {
      const [{ photoSheet }, { downloadBytes }] = await Promise.all([
        import('../lib/pdf'),
        import('../lib/zip'),
      ]);

      const sheet = await photoSheet(active.file, {
        photoWidthPx: meta?.width ?? 354,
        photoHeightPx: meta?.height ?? 472,
      });

      downloadBytes(
        sheet.bytes,
        `${t('editor.page.sheetFilePrefix')}-${Date.now()}.pdf`
      );
      notify(t('editor.page.sheetCreated'), 'success');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('editor.page.sheetFailed')
      );
    } finally {
      setSheetBusy(false);
      clearProgress();
    }
  }

  function renderControl(control: Control) {
    if (control.kind === 'select') {
      if (tool.id === 'upscale' && control.name === 'factor') {
        const available = control.options.filter((opt) =>
          opt.value === '4' ? upscaleCaps.can4 : upscaleCaps.can2,
        );
        if (available.length === 0) {
          return (
            <div className="notice warn" key={control.name}>
              {t('editor.page.upscaleExceeded', {
                width: activeSize?.w ?? 0,
                height: activeSize?.h ?? 0,
              })}
            </div>
          );
        }
        const rawVal = String(params[control.name] ?? control.default);
        const value = available.some((opt) => opt.value === rawVal)
          ? rawVal
          : available[0]!.value;
        const factorNum = value === '4' ? 4 : 2;
        const tip =
          factorNum === 4
            ? activeSize
              ? t('editor.page.upscaleTip4xSized', {
                  width: activeSize.w,
                  height: activeSize.h,
                  outWidth: activeSize.w * 4,
                  outHeight: activeSize.h * 4,
                })
              : t('editor.page.upscaleTip4x')
            : activeSize
              ? t('editor.page.upscaleTip2xSized', {
                  width: activeSize.w,
                  height: activeSize.h,
                  outWidth: activeSize.w * 2,
                  outHeight: activeSize.h * 2,
                })
              : t('editor.page.upscaleTip2x');
        return (
          <div className="field" key={control.name}>
            <label htmlFor={`c-${control.name}`}>{control.label}</label>
            <select
              id={`c-${control.name}`}
              className="select"
              value={value}
              onChange={(e) => setParam(control.name, e.target.value)}
            >
              {available.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <span className="hint">{tip}</span>
          </div>
        );
      }
      return (
        <div className="field" key={control.name}>
          <label htmlFor={`c-${control.name}`}>{control.label}</label>
          <select
            id={`c-${control.name}`}
            className="select"
            value={String(params[control.name] ?? control.default)}
            onChange={(e) => setParam(control.name, e.target.value)}
          >
            {control.options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (control.kind === 'number') {
      const current = Number(params[control.name] ?? control.default);
      return (
        <div className="field" key={control.name}>
          <label htmlFor={`c-${control.name}`}>{control.label}</label>
          <NumberInput
            id={`c-${control.name}`}
            className="input"
            inputMode="numeric"
            min={control.min}
            max={control.max}
            step={control.step ?? 1}
            placeholder={control.placeholder}
            value={current}
            emptyValue={0}
            blankValue={control.default === 0 ? 0 : undefined}
            onChange={(next) => setParam(control.name, next)}
          />
          {control.suffix && <span className="hint">{control.suffix}</span>}
        </div>
      );
    }

    if (control.kind === 'range') {
      const current = Number(params[control.name] ?? control.default);
      const shown =
        control.decimals !== undefined
          ? current.toFixed(control.decimals)
          : String(current);
      return (
        <div className="field" key={control.name}>
          <label htmlFor={`c-${control.name}`}>
            {control.label} — {shown}
            {control.suffix}
          </label>
          <input
            id={`c-${control.name}`}
            type="range"
            min={control.min}
            max={control.max}
            step={control.step}
            value={current}
            onChange={(e) => setParam(control.name, Number(e.target.value))}
          />
        </div>
      );
    }

    if (control.kind === 'text') {
      return (
        <div className="field" key={control.name}>
          <label htmlFor={`c-${control.name}`}>{control.label}</label>
          <input
            id={`c-${control.name}`}
            className="input"
            type="text"
            maxLength={control.maxLength}
            placeholder={control.placeholder}
            value={String(params[control.name] ?? control.default)}
            onChange={(e) => setParam(control.name, e.target.value)}
          />
          {control.hint && <span className="hint">{control.hint}</span>}
        </div>
      );
    }

    if (control.kind === 'color') {
      return (
        <div className="field" key={control.name}>
          <label htmlFor={`c-${control.name}`}>{control.label}</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input
              id={`c-${control.name}`}
              type="color"
              value={String(params[control.name] ?? control.default)}
              onChange={(e) =>
                setParam(control.name, e.target.value.toUpperCase())
              }
              style={{
                width: 44,
                height: 32,
                padding: 2,
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                borderRadius: 7,
                cursor: 'pointer',
              }}
            />
            <span className="hint mono">
              {String(params[control.name] ?? control.default)}
            </span>
          </div>
        </div>
      );
    }

    return (
      <div className="field" key={control.name}>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={params[control.name] === true}
            onChange={(e) => setParam(control.name, e.target.checked)}
          />
          <span>
            {control.label}
            {control.hint && (
              <span className="hint" style={{ display: 'block' }}>
                {control.hint}
              </span>
            )}
          </span>
        </label>
      </div>
    );
  }

  return (
    <div className={`editor${inspectorOpen ? ' inspector-open' : ''}`}>
      <div className="editor-main">
        <QuickToolbar
          canEdit={Boolean(active) && !busy}
          onRotate={(dir) => void quickEdit(dir === 'left' ? 'rotL' : 'rotR')}
          onFlip={(axis) => void quickEdit(axis === 'h' ? 'flipH' : 'flipV')}
        />

        {batchConfirm && (
          <div className="editor-alerts">
            {batchConfirm && (
              <div className="notice batch-confirm">
                <span>
                  {t('editor.page.batchConfirmPrompt', { count: batchConfirm.length })}{' '}
                  <b>{t('editor.page.batchConfirmCredits', { count: batchConfirm.length })}</b>.
                </span>
                <span style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setBatchConfirm(null)}
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => void runBatch(batchConfirm)}
                  >
                    {t('editor.page.batchConfirmRun', { count: batchConfirm.length })}
                  </button>
                </span>
              </div>
            )}
          </div>
        )}

        <EditorCanvas
          src={
            tool.id === 'remove-bg' && bgTab === 'replace' && replacePreviewUrl
              ? replacePreviewUrl
              : (active?.url ?? null)
          }
          showDocumentOverlay={!(tool.id === 'remove-bg' && bgTab === 'replace' && replacePreviewUrl)}
          alt={active?.file.name ?? ''}
          processing={processingActive}
          onDropFiles={onPick}
          onPick={pick}
          onImageSize={setActiveSize}
        />

        <div className="filmstrip">
          <div className="film-head">
            <span>
              {pending.length === 1
                ? t('editor.page.imageCountOne')
                : t('editor.page.imageCountMany', { count: pending.length })}
            </span>
            <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              {tool.id === 'id-photo' && active && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void downloadSheet()}
                  disabled={sheetBusy}
                >
                  {sheetBusy ? t('download.creating') : t('editor.page.printSheetPdf')}
                </button>
              )}
              <button
                type="button"
                className="zoom-btn"
                onClick={() => active && undoPending(active.key)}
                disabled={!canUndo || busy}
                title={t('editor.actions.undo')}
                aria-label={t('editor.actions.undo')}
              >
                <Undo2 size={14} />
              </button>
              <button
                type="button"
                className="zoom-btn"
                onClick={() => active && redoPending(active.key)}
                disabled={!canRedo || busy}
                title={t('editor.actions.redo')}
                aria-label={t('editor.actions.redo')}
              >
                <Redo2 size={14} />
              </button>
              {pending.length > 0 && (
                <button
                  type="button"
                  className="zoom-btn film-icon-danger"
                  onClick={() => setConfirmAction('clear')}
                  disabled={busy}
                  title={t('editor.page.clearAll')}
                  aria-label={t('editor.page.clearAll')}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              )}
              {pending.length > 1 && (
                <button
                  type="button"
                  className="zoom-btn"
                  onClick={() => setConfirmAction('download')}
                  disabled={zipping}
                  title={zipping ? t('editor.page.compressing') : t('editor.page.downloadAllZip')}
                  aria-label={t('editor.page.downloadAllZip')}
                >
                  {zipping ? (
                    <span className="spin" aria-hidden="true" />
                  ) : (
                    <Download size={14} aria-hidden="true" />
                  )}
                </button>
              )}
            </span>
          </div>

          <div className="film-row">
            <button
              type="button"
              className="film-item"
              onClick={pick}
              title={t('editor.page.addImages')}
              aria-label={t('editor.page.addImages')}
              style={{
                display: 'grid',
                placeItems: 'center',
                color: 'var(--muted)',
                fontSize: 18,
                borderStyle: 'dashed',
              }}
            >
              +
            </button>

            {pending.map((item) => (
              <div
                key={item.key}
                className={`film-item${activeId === item.key ? ' active' : ''}`}
                onClick={() => setActiveKey(item.key)}
                onContextMenu={(e) => openFilmMenu(e, item.key)}
                title={item.file.name}
              >
                <img src={item.url} alt={item.file.name} />
                {item.cursor > 0 && (
                  <span className="film-dot" aria-hidden="true" />
                )}
                <button
                  type="button"
                  className="film-x"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeImage(item.key);
                  }}
                  aria-label={t('editor.page.removeImage', { name: item.file.name })}
                >
                  <X size={10} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          {active && (
            <div className="film-meta">
              {meta && meta.inBytes !== null ? (
                <span>
                  {formatBytes(meta.inBytes)} → {formatBytes(active.file.size)}
                </span>
              ) : (
                <span>{formatBytes(active.file.size)}</span>
              )}
              {(() => {
                const saved = meta
                  ? savedPercent(meta.inBytes, active.file.size)
                  : null;
                if (saved === null) return null;
                return (
                  <span className={saved > 0 ? 'delta good' : 'delta bad'}>
                    {saved > 0 ? `-${saved}%` : `+${Math.abs(saved)}%`}
                  </span>
                );
              })()}
              {meta?.width && meta.height && (
                <span>
                  {meta.width}×{meta.height}
                </span>
              )}
            </div>
          )}
        </div>
        <StatusFooter />
        <button
          type="button"
          className="inspector-fab"
          onClick={() => setInspectorOpen((value) => !value)}
          aria-label={inspectorOpen ? t('editor.shell.closeToolsPanel') : t('editor.shell.openToolsPanel')}
          aria-expanded={inspectorOpen}
          aria-controls="editor-inspector"
          title={t('editor.shell.toolsAndLayers')}
        >
          <SlidersHorizontal size={17} aria-hidden="true" />
          <span>{t('editor.shell.toolsLabel')}</span>
        </button>
      </div>

      {inspectorOpen && (
        <button
          type="button"
          className="inspector-backdrop"
          aria-label={t('editor.shell.closeToolsPanel')}
          onClick={() => setInspectorOpen(false)}
        />
      )}

      <aside
        id="editor-inspector"
        className={`inspector${inspectorOpen ? ' open' : ''}`}
        aria-label={t('editor.shell.toolsPanelAria')}
      >
        <button
          type="button"
          className="inspector-close"
          onClick={() => setInspectorOpen(false)}
          aria-label={t('editor.shell.closeToolsPanel')}
          title={t('common.close')}
        >
          <X size={17} aria-hidden="true" />
        </button>
        {toolTabGroupOf(tool.id) ? (
          <ToolGroupTabs />
        ) : tool.id === 'remove-bg' ? (
          <InspectorTabs
            tabs={[
              { id: 'remove', label: t('editor.page.removeBgTab'), badge: 'AI' },
              { id: 'replace', label: t('editor.page.replaceBgTab') },
            ]}
            activeId={bgTab}
            onSelect={(id) => setBgTab(id as 'remove' | 'replace')}
            ariaLabel={t('editor.page.bgTabsAria')}
          />
        ) : (
          <InspectorTabs
            tabs={[{ id: tool.id, label: tool.title, badge: tool.badge }]}
            activeId={tool.id}
            ariaLabel={tool.title}
          />
        )}

        <div className="inspector-body">
          {!(tool.id === 'remove-bg' && bgTab === 'replace') && (
            <p className="inspector-desc">{tool.blurb}</p>
          )}
          {tool.id === 'id-photo' && (
            <div
              className="seg-tabs"
              role="tablist"
              aria-label={t('editor.page.idPhotoModeAria')}
            >
              <button
                type="button"
                role="tab"
                aria-selected={idTab === 'ai'}
                className={`seg-tab${idTab === 'ai' ? ' active' : ''}`}
                onClick={() => setIdTab('ai')}
              >
                {t('editor.page.idPhotoAiCrop')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={idTab === 'quick'}
                className={`seg-tab${idTab === 'quick' ? ' active' : ''}`}
                onClick={() => setIdTab('quick')}
              >
                {t('editor.page.idPhotoQuickCrop')}
              </button>
            </div>
          )}

          {tool.id === 'id-photo' && idTab === 'quick' ? (
            <IdPhotoQuick />
          ) : tool.id === 'remove-bg' && bgTab === 'replace' ? (
            <ReplaceBgPanel
              onPreviewUrl={setReplacePreviewUrl}
              onRunRemoveBg={() => void applyActive()}
              removingBg={busy}
            />
          ) : (
            <>
              {tool.controls.map(renderControl)}

              {(tool.id === 'resize' || tool.id === 'crop') && (
                <div className="field">
                  <label>{t('editor.page.quickSizes')}</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() =>
                          setParams((prev) => ({
                            ...prev,
                            width: preset.width,
                            height: preset.height,
                          }))
                        }
                      >
                        {t(`editor.presets.${preset.id}`)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {tool.note && <div className="notice">{tool.note}</div>}

              <div className="privacy-line">
                <Cloud
                  size={12}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  style={{ marginTop: 2 }}
                />
                <span>
                  {t('editor.page.cloudflarePrivacy', {
                    hours: state.config.fileTtlHours,
                  })}{' '}
                  <a href={path('/privacy')}>{t('editor.page.privacyDetails')}</a>
                </span>
              </div>
            </>
          )}
        </div>

        {!(
          (tool.id === 'id-photo' && idTab === 'quick') ||
          (tool.id === 'remove-bg' && bgTab === 'replace')
        ) && (
          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => void applyActive()}
              disabled={busy || !active || exhausted || upscaleBlocked}
            >
              {busy && !busyAll ? (
                <>
                  <span className="spin" aria-hidden="true" />
                  {t('common.processing')}
                </>
              ) : (
                tool.title
              )}
            </button>

            {pending.length > 1 &&
              tool.id !== 'upscale' &&
              tool.id !== 'remove-bg' && (
              <button
                type="button"
                className="btn btn-block"
                onClick={() => void applyRepresentative()}
                disabled={busy || !active || exhausted}
              >
                {t('editor.page.applyAll', { count: pending.length })}
              </button>
            )}
          </div>
        )}

        <input
          ref={inputRef}
          type="file"
          accept={tool.accept}
          multiple
          className="sr-only"
          onChange={(e) => {
            onPick(e.target.files);
            e.target.value = '';
          }}
        />
        <LayerDock />
      </aside>

      <ConfirmDialog
        open={confirmAction === 'clear'}
        title={t('editor.page.clearConfirmTitle')}
        message={t('editor.page.clearConfirmMessage', { count: pending.length })}
        confirmLabel={t('editor.page.clearAll')}
        danger
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          setConfirmAction(null);
          clearPending();
        }}
      />

      <ConfirmDialog
        open={confirmAction === 'download'}
        title={t('editor.page.downloadConfirmTitle')}
        message={t('editor.page.downloadConfirmMessage', { count: pending.length })}
        confirmLabel={t('editor.page.downloadConfirmAction')}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          setConfirmAction(null);
          void downloadZip();
        }}
      />

      {filmMenu && (
        <ContextMenu
          x={filmMenu.x}
          y={filmMenu.y}
          onClose={() => setFilmMenu(null)}
          items={[
            {
              id: 'select',
              label: t('editor.page.selectThisImage'),
              onSelect: () => setActiveKey(filmMenu.key),
            },
            {
              id: 'download',
              label: t('editor.page.downloadThisImage'),
              icon: Download,
              onSelect: downloadFilm,
            },
            {
              id: 'copy',
              label: t('editor.page.copyImage'),
              icon: Copy,
              onSelect: () => void copyFilm(),
            },
            { kind: 'separator' },
            {
              id: 'remove',
              label: t('editor.page.removeFromTray'),
              icon: Trash2,
              danger: true,
              onSelect: () => removeImage(filmMenu.key),
            },
          ]}
        />
      )}
    </div>
  );
}
