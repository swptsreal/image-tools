import { useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  FolderCheck,
  Play,
  Plus,
  Save,
  Square,
  Trash2,
  Upload,
} from "lucide-react";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import InspectorTabs from "../components/InspectorTabs";
import NumberInput from "../components/NumberInput";
import { formatBytes } from "../api";
import { useAppState } from "../state";
import { usePreview } from "../preview-context";
import { usePanelStatus } from "../status-context";
import { saveAll } from "../lib/download";
import {
  BUILTIN_RECIPES,
  STEP_LABELS,
  defaultStep,
  deleteCustomRecipe,
  isServerStep,
  listAllRecipes,
  saveCustomRecipe,
  serverStepsCount,
  type BatchRecipe,
  type RecipeStep,
} from "../lib/recipes";
import { runRecipeOnFile, type BatchItemResult } from "../lib/batch-runner";
import {
  ClientToolbar,
  toFilmItems,
  useActiveImage,
  useFilePicker,
} from "./common";
import { useI18n } from "../i18n/I18nProvider";

const STEP_KINDS: RecipeStep["kind"][] = [
  "resize",
  "crop-aspect",
  "straighten",
  "adjust",
  "pad-frame",
  "watermark-text",
  "watermark-qr",
  "target-kb",
  "convert",
  "remove-bg",
  "upscale",
];

export default function BatchPanel() {
  const { t } = useI18n();
  const image = useActiveImage();
  const { state, applyUsage } = useAppState();
  const { setPreviewFile } = usePreview();
  const picker = useFilePicker(image.addFiles);

  const [recipes, setRecipes] = useState<BatchRecipe[]>(BUILTIN_RECIPES);
  const [selectedId, setSelectedId] = useState<string>(BUILTIN_RECIPES[0]!.id);
  const [draftName, setDraftName] = useState<string>(BUILTIN_RECIPES[0]!.name);
  const [steps, setSteps] = useState<RecipeStep[]>(BUILTIN_RECIPES[0]!.steps);
  const [addKind, setAddKind] = useState<RecipeStep["kind"]>("resize");

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmQuota, setConfirmQuota] = useState(false);
  const [sampleResult, setSampleResult] = useState<BatchItemResult | null>(null);
  const [sampleUrl, setSampleUrl] = useState<string | null>(null);
  const [batchResults, setBatchResults] = useState<BatchItemResult[]>([]);

  const sampleUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  usePanelStatus({
    busy,
    busyMessage: progress ?? t("panels.batch.busyDefault"),
    error,
    message:
      batchResults.length > 0
        ? t("panels.batch.doneMany", { count: batchResults.length })
        : sampleResult
          ? t("panels.batch.sampleDone", {
              inSize: formatBytes(sampleResult.inBytes),
              outSize: formatBytes(sampleResult.outBytes),
            })
          : null,
  });

  useEffect(() => {
    void listAllRecipes().then((list) => setRecipes(list));
  }, []);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (sampleUrlRef.current) URL.revokeObjectURL(sampleUrlRef.current);
    },
    [],
  );

  useEffect(() => {
    setPreviewFile(sampleResult?.file ?? null);
    return () => setPreviewFile(null);
  }, [sampleResult, setPreviewFile]);

  const currentRecipe = useMemo<BatchRecipe>(
    () => ({
      id: selectedId,
      name: draftName.trim() || t("panels.batch.newRecipeName"),
      description: t("panels.batch.stepsCountDesc", { count: steps.length }),
      builtin: recipes.find((r) => r.id === selectedId)?.builtin,
      updatedAt: Date.now(),
      steps,
    }),
    [selectedId, draftName, steps, recipes, t],
  );

  const serverCount = serverStepsCount(currentRecipe);
  const totalQuotaNeeded = serverCount * image.pending.length;
  const remaining = state.usage.remaining;

  function chooseRecipe(id: string) {
    const found = recipes.find((r) => r.id === id);
    if (!found) return;
    setSelectedId(found.id);
    setDraftName(found.name);
    setSteps(found.steps.map((s) => ({ ...s })));
    setConfirmQuota(false);
    setBatchResults([]);
    setError(null);
  }

  function updateStep(index: number, patch: Partial<RecipeStep>) {
    setSteps((prev) =>
      prev.map((item, i) => (i === index ? ({ ...item, ...patch } as RecipeStep) : item)),
    );
  }

  async function saveCurrentAsCustom() {
    const isBuiltin = recipes.find((r) => r.id === selectedId)?.builtin;
    const id = isBuiltin
      ? `custom:${crypto.randomUUID()}`
      : selectedId.startsWith("custom:")
        ? selectedId
        : `custom:${crypto.randomUUID()}`;
    const toSave: BatchRecipe = {
      id,
      name: draftName.trim() || t("panels.batch.myRecipeName"),
      description: t("panels.batch.stepsCountDesc", { count: steps.length }),
      builtin: false,
      updatedAt: Date.now(),
      steps,
    };
    await saveCustomRecipe(toSave);
    const updated = await listAllRecipes();
    setRecipes(updated);
    setSelectedId(id);
  }

  async function removeCurrentCustom() {
    const target = recipes.find((r) => r.id === selectedId);
    if (!target || target.builtin) return;
    await deleteCustomRecipe(target.id);
    const updated = await listAllRecipes();
    setRecipes(updated);
    chooseRecipe(updated[0]!.id);
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(currentRecipe, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(currentRecipe.name || "recipe").toLowerCase().replace(/\s+/g, "-")}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function importJson(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? "{}")) as Partial<BatchRecipe>;
        if (!Array.isArray(parsed.steps) || parsed.steps.length === 0) {
          throw new Error(t("panels.batch.invalidJson"));
        }
        const id = `custom:${crypto.randomUUID()}`;
        const imported: BatchRecipe = {
          id,
          name: String(parsed.name ?? t("panels.batch.importedRecipeName")).slice(0, 60),
          description: t("panels.batch.stepsCountDesc", { count: parsed.steps.length }),
          builtin: false,
          updatedAt: Date.now(),
          steps: parsed.steps as RecipeStep[],
        };
        void saveCustomRecipe(imported).then(async () => {
          const updated = await listAllRecipes();
          setRecipes(updated);
          setSelectedId(id);
          setDraftName(imported.name);
          setSteps(imported.steps);
          setError(null);
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : t("panels.batch.readJsonError"));
      }
    };
    reader.readAsText(file);
  }

  async function runSample() {
    if (!image.active || steps.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    setProgress(t("panels.batch.runningSample"));
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await runRecipeOnFile(image.active.file, currentRecipe, {
        applyUsage,
        signal: ctrl.signal,
      });
      if (sampleUrlRef.current) URL.revokeObjectURL(sampleUrlRef.current);
      const url = URL.createObjectURL(res.file);
      sampleUrlRef.current = url;
      setSampleUrl(url);
      setSampleResult({
        key: image.active.key,
        originalName: image.active.file.name,
        ...res,
      });
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setError(err instanceof Error ? err.message : t("panels.batch.sampleFailed"));
      }
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function runAll(skipConfirm = false) {
    if (image.pending.length === 0 || steps.length === 0 || busy) return;
    if (serverCount > 0 && !skipConfirm) {
      setConfirmQuota(true);
      return;
    }
    setConfirmQuota(false);
    setBusy(true);
    setError(null);
    setBatchResults([]);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const out: BatchItemResult[] = [];
    try {
      for (let i = 0; i < image.pending.length; i++) {
        if (ctrl.signal.aborted) break;
        const item = image.pending[i]!;
        setProgress(
          t("panels.batch.runningItem", {
            current: i + 1,
            total: image.pending.length,
            name: item.file.name,
          }),
        );
        const res = await runRecipeOnFile(item.file, currentRecipe, {
          applyUsage,
          signal: ctrl.signal,
        });
        out.push({
          key: item.key,
          originalName: item.file.name,
          ...res,
        });
        setBatchResults([...out]);
      }
      if (out[0]) {
        if (sampleUrlRef.current) URL.revokeObjectURL(sampleUrlRef.current);
        const url = URL.createObjectURL(out[0].file);
        sampleUrlRef.current = url;
        setSampleUrl(url);
        setSampleResult(out[0]);
      }
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setError(err instanceof Error ? err.message : t("panels.batch.batchFailed"));
      }
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  function applyBatchToFilmstrip() {
    for (const row of batchResults) {
      image.replacePending(
        row.key,
        row.file,
        false,
        t("panels.batch.historyLabel", { name: currentRecipe.name }),
      );
    }
    setSampleUrl(null);
    setSampleResult(null);
  }

  const totalIn = batchResults.reduce((s, r) => s + r.inBytes, 0);
  const totalOut = batchResults.reduce((s, r) => s + r.outBytes, 0);
  const isCustomSelected = !recipes.find((r) => r.id === selectedId)?.builtin;

  return (
    <EditorShell
      toolbar={<ClientToolbar />}
      canvas={
        <EditorCanvas
          src={sampleUrl ?? image.active?.url ?? null}
          maskSrc={sampleUrl ? undefined : image.backgroundMaskUrl}
          alt={image.active?.file.name ?? ""}
          onDropFiles={image.addFiles}
          onPick={picker.open}
          processing={busy}
          showDocumentOverlay={!sampleUrl}
        />
      }
      filmstrip={
        <Filmstrip
          items={toFilmItems(image.pending)}
          activeId={image.activeId}
          onSelect={(key) => {
            image.setActiveId(key);
            const found = batchResults.find((r) => r.key === key);
            if (found) {
              if (sampleUrlRef.current) URL.revokeObjectURL(sampleUrlRef.current);
              const url = URL.createObjectURL(found.file);
              sampleUrlRef.current = url;
              setSampleUrl(url);
              setSampleResult(found);
            }
          }}
          onRemove={image.removePending}
          onAdd={picker.open}
          left={t("panels.batch.queueCount", { count: image.pending.length })}
          footer={
            batchResults.length > 0 ? (
              <div className="film-meta">
                <span className="delta good">
                  {t("panels.common.imagesCount", { count: batchResults.length })} · {formatBytes(totalIn)} → {formatBytes(totalOut)}
                </span>
              </div>
            ) : null
          }
        />
      }
      inspector={
        <>
          <InspectorTabs
            tabs={[{ id: "batch", label: t("panels.batch.tabLabel") }]}
            activeId="batch"
            ariaLabel={t("panels.batch.tabLabel")}
          />

          <div className="inspector-body">
            <p className="inspector-desc">{t("panels.batch.desc")}</p>
            <div className="field">
              <label htmlFor="recipe-select">{t("panels.batch.selectRecipe")}</label>
              <select
                id="recipe-select"
                className="select"
                value={selectedId}
                onChange={(e) => chooseRecipe(e.target.value)}
              >
                {recipes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.builtin ? "" : "★ "}
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="recipe-name">{t("panels.batch.recipeName")}</label>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  id="recipe-name"
                  className="input"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void saveCurrentAsCustom()}
                  title={t("panels.batch.saveRecipeTitle")}
                  aria-label={t("panels.batch.saveRecipeAria")}
                >
                  <Save size={13} aria-hidden="true" />
                </button>
                {isCustomSelected && (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => void removeCurrentCustom()}
                    title={t("panels.batch.deleteRecipeTitle")}
                    aria-label={t("panels.batch.deleteRecipeAria")}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <div className="notice" data-server-cost={totalQuotaNeeded}>
              {serverCount === 0 ? (
                <span>
                  <b>{t("panels.batch.freeClientOnly")}</b>
                  {t("panels.batch.freeClientOnlyDesc")}
                </span>
              ) : (
                <span>
                  {t("panels.batch.aiStepsCostBefore")}
                  <b>{t("panels.batch.aiStepsCount", { count: serverCount })}</b>
                  {t("panels.batch.aiStepsMid")}
                  <b>{t("panels.batch.creditsNeeded", { count: totalQuotaNeeded })}</b>
                  {t("panels.batch.aiStepsForImages", { count: image.pending.length })}
                  {remaining !== null
                    ? t("panels.batch.creditsRemaining", { remaining })
                    : ""}
                  .
                </span>
              )}
            </div>

            <div className="field">
              <label>{t("panels.batch.stepsLabel", { count: steps.length })}</label>
              <div className="recipe-steps">
                {steps.map((step, index) => (
                  <div key={step.id} className="recipe-step-card">
                    <div className="recipe-step-head">
                      <strong>
                        {index + 1}. {STEP_LABELS[step.kind]}
                      </strong>
                      <button
                        type="button"
                        className="zoom-btn"
                        aria-label={t("panels.batch.removeStepAria", { n: index + 1 })}
                        onClick={() =>
                          setSteps((prev) => prev.filter((_, i) => i !== index))
                        }
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>

                    {step.kind === "resize" && (
                      <div className="qr-row">
                        <NumberInput
                          className="input"
                          min={64}
                          max={8000}
                          value={step.maxWidth}
                          aria-label={t("panels.batch.maxWidthAria")}
                          onChange={(next) =>
                            updateStep(index, { maxWidth: next })
                          }
                        />
                        <NumberInput
                          className="input"
                          min={64}
                          max={8000}
                          value={step.maxHeight}
                          aria-label={t("panels.batch.maxHeightAria")}
                          onChange={(next) =>
                            updateStep(index, { maxHeight: next })
                          }
                        />
                      </div>
                    )}

                    {step.kind === "crop-aspect" && (
                      <select
                        className="select"
                        value={step.ratio}
                        onChange={(e) =>
                          updateStep(index, {
                            ratio: e.target.value as typeof step.ratio,
                          })
                        }
                      >
                        {["1:1", "4:5", "16:9", "9:16", "4:3", "3:4"].map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    )}

                    {step.kind === "adjust" && (
                      <select
                        className="select"
                        value={step.preset}
                        onChange={(e) =>
                          updateStep(index, {
                            preset: e.target.value as typeof step.preset,
                          })
                        }
                      >
                        <option value="auto">{t("panels.batch.adjustPresets.auto")}</option>
                        <option value="clear">{t("panels.batch.adjustPresets.clear")}</option>
                        <option value="warm">{t("panels.batch.adjustPresets.warm")}</option>
                        <option value="cool">{t("panels.batch.adjustPresets.cool")}</option>
                        <option value="mono">{t("panels.batch.adjustPresets.mono")}</option>
                        <option value="doc">{t("panels.batch.adjustPresets.doc")}</option>
                      </select>
                    )}

                    {step.kind === "pad-frame" && (
                      <div className="qr-row">
                        <select
                          className="select"
                          value={step.ratio}
                          onChange={(e) =>
                            updateStep(index, {
                              ratio: e.target.value as typeof step.ratio,
                            })
                          }
                        >
                          <option value="1:1">1:1</option>
                          <option value="4:5">4:5</option>
                          <option value="9:16">9:16</option>
                          <option value="original">{t("panels.common.keepRatio")}</option>
                        </select>
                        <NumberInput
                          className="input"
                          min={0}
                          max={400}
                          value={step.padding}
                          style={{ width: 72 }}
                          onChange={(next) =>
                            updateStep(index, { padding: next })
                          }
                        />
                        <input
                          type="color"
                          className="qr-color"
                          value={step.color}
                          onChange={(e) => updateStep(index, { color: e.target.value })}
                        />
                      </div>
                    )}

                    {step.kind === "watermark-text" && (
                      <input
                        className="input"
                        value={step.text}
                        placeholder={t("panels.batch.watermarkPlaceholder")}
                        onChange={(e) => updateStep(index, { text: e.target.value })}
                      />
                    )}

                    {step.kind === "watermark-qr" && (
                      <input
                        className="input"
                        value={step.text}
                        placeholder={t("panels.batch.qrPlaceholder")}
                        onChange={(e) => updateStep(index, { text: e.target.value })}
                      />
                    )}

                    {step.kind === "target-kb" && (
                      <div className="qr-row">
                        <NumberInput
                          className="input"
                          min={20}
                          max={5000}
                          value={step.targetKb}
                          onChange={(next) =>
                            updateStep(index, { targetKb: next })
                          }
                        />
                        <select
                          className="select"
                          value={step.format}
                          onChange={(e) =>
                            updateStep(index, {
                              format: e.target.value as "jpeg" | "webp",
                            })
                          }
                        >
                          <option value="webp">WebP</option>
                          <option value="jpeg">JPEG</option>
                        </select>
                      </div>
                    )}

                    {step.kind === "convert" && (
                      <div className="qr-row">
                        <select
                          className="select"
                          value={step.format}
                          onChange={(e) =>
                            updateStep(index, {
                              format: e.target.value as "jpeg" | "png" | "webp",
                            })
                          }
                        >
                          <option value="jpeg">JPEG</option>
                          <option value="webp">WebP</option>
                          <option value="png">PNG</option>
                        </select>
                        <NumberInput
                          className="input"
                          min={30}
                          max={100}
                          value={step.quality}
                          style={{ width: 72 }}
                          onChange={(next) =>
                            updateStep(index, { quality: next })
                          }
                        />
                      </div>
                    )}

                    {step.kind === "straighten" && (
                      <NumberInput
                        className="input"
                        min={-45}
                        max={45}
                        step={0.5}
                        value={step.angle}
                        onChange={(next) =>
                          updateStep(index, { angle: next })
                        }
                      />
                    )}

                    {isServerStep(step) && (
                      <div className="hint">{t("panels.batch.serverStepHint")}</div>
                    )}
                  </div>
                ))}
              </div>

              <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                <select
                  className="select"
                  value={addKind}
                  aria-label={t("panels.batch.addStepAria")}
                  onChange={(e) => setAddKind(e.target.value as RecipeStep["kind"])}
                >
                  {STEP_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {STEP_LABELS[k]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setSteps((prev) => [...prev, defaultStep(addKind)])}
                >
                  <Plus size={13} aria-hidden="true" />
                  {t("panels.batch.addStepBtn")}
                </button>
              </div>
            </div>

            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={exportJson}
                style={{ flex: 1 }}
              >
                <Download size={13} aria-hidden="true" /> {t("panels.batch.exportJson")}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => importRef.current?.click()}
                style={{ flex: 1 }}
              >
                <Upload size={13} aria-hidden="true" /> {t("panels.batch.importJson")}
              </button>
              <input
                ref={importRef}
                type="file"
                accept="application/json"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) importJson(f);
                  e.target.value = "";
                }}
              />
            </div>

            {confirmQuota && (
              <div className="notice batch-confirm" role="alert" style={{ flexDirection: "column", gap: 8 }}>
                <span>
                  {t("panels.batch.confirmQuotaText", {
                    credits: totalQuotaNeeded,
                    images: image.pending.length,
                  })}
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => void runAll(true)}
                  >
                    {t("panels.batch.confirmRunBtn", { credits: totalQuotaNeeded })}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => setConfirmQuota(false)}
                  >
                    {t("panels.common.cancel")}
                  </button>
                </div>
              </div>
            )}

            {batchResults.length > 0 && (
              <div className="notice" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <strong>
                  {t("panels.batch.doneSummary", {
                    count: batchResults.length,
                    inSize: formatBytes(totalIn),
                    outSize: formatBytes(totalOut),
                  })}
                </strong>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => void saveAll(batchResults.map((r) => r.file))}
                  >
                    <Download size={13} aria-hidden="true" /> {t("panels.batch.downloadZip")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={applyBatchToFilmstrip}
                  >
                    <FolderCheck size={13} aria-hidden="true" /> {t("panels.batch.applyToTray")}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="inspector-actions">
            {busy ? (
              <button
                type="button"
                className="btn btn-block"
                onClick={() => abortRef.current?.abort()}
              >
                <Square size={13} aria-hidden="true" /> {t("panels.batch.cancelRun")}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-block"
                  onClick={() => void runSample()}
                  disabled={!image.active || steps.length === 0}
                >
                  {t("panels.batch.testOneBtn")}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => void runAll(false)}
                  disabled={image.pending.length === 0 || steps.length === 0}
                >
                  <Play size={13} aria-hidden="true" />
                  {t("panels.batch.runAllBtn", { count: image.pending.length })}
                </button>
              </>
            )}
            {picker.input}
          </div>
        </>
      }
    />
  );
}
