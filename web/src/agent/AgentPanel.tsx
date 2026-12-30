import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Loader2,
  Settings,
  Sparkles,
  Square,
  Undo2,
  X,
} from 'lucide-react';
import { useAgent } from './agent-context';
import { useI18n } from '../i18n/I18nProvider';
import { useAppState } from '../state';
import { useEditor } from '../editor-context';
import { useFiles } from '../files';
import { useStatus } from '../status-context';
import { runAgent } from './loop';
import { getConfig, hasStoredConfig, isUnlocked, touch } from './key-store';
import AgentConsent from './AgentConsent';
import AgentSettings from './AgentSettings';
import type { AgentStep, GeminiConfig } from './types';

const CONSENT_KEY = 'it_agent_consent';

interface ChatItem {
  id: string;
  role: 'user' | 'assistant' | 'info' | 'error' | 'step';
  text?: string;
  step?: AgentStep;
}

const SUGGESTION_KEYS = [
  'agent.panel.suggestions.removeBgWhite',
  'agent.panel.suggestions.saleText',
  'agent.panel.suggestions.squareCrop',
  'agent.panel.suggestions.brightenSharpen',
] as const;

function qualityLabel(
  config: GeminiConfig | null,
  unconfiguredLabel: string,
): string {
  if (!config) return unconfiguredLabel;
  if (config.quality === 'fast') return '2.5 · 1K';
  if (config.quality === 'high') return `3.1 · ${config.imageSize}`;
  return '2.5 / 3.1';
}

export default function AgentPanel() {
  const { t } = useI18n();
  const { open, setOpen } = useAgent();
  const { state, applyUsage } = useAppState();
  const { toolId } = useEditor();
  const { notify, setProgress: setStatusProgress, clearProgress } = useStatus();
  const {
    active,
    pending,
    undoPending,
    setLayers,
    setGroups,
    setActiveLayerId,
    replacePending,
    replaceLayer,
    setMask,
    beginBatch,
    endBatch,
    addDesignDocument,
    addPage,
    deletePage,
    setActivePage,
    renamePage,
    reorderPage,
    replacePages,
  } = useFiles();

  const [stored, setStored] = useState(false);
  const [unlocked, setUnlocked] = useState(() => isUnlocked());
  const [config, setConfig] = useState<GeminiConfig | null>(() => getConfig());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [consent, setConsent] = useState(() => {
    try {
      return localStorage.getItem(CONSENT_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [consentOpen, setConsentOpen] = useState(false);
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [input, setInput] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageBlocked, setImageBlocked] = useState(false);

  const activeRef = useRef(active);
  activeRef.current = active;
  const abortRef = useRef<AbortController | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const pendingGoalRef = useRef<string | null>(null);

  useEffect(() => {
    void hasStoredConfig().then((value) => setStored((prev) => prev || value));
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !running) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, running, setOpen]);

  useEffect(() => {
    bodyRef.current?.scrollTo({
      top: bodyRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, running]);

  const refresh = useCallback(
    () => new Promise<void>((resolve) => setTimeout(resolve, 20)),
    []
  );

  function push(item: Omit<ChatItem, 'id'>) {
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), ...item }]);
  }

  function appendStep(step: AgentStep) {
    setMessages((prev) => {
      const index = prev.findIndex(
        (item) => item.role === 'step' && item.step?.id === step.id
      );
      if (index < 0)
        return [...prev, { id: crypto.randomUUID(), role: 'step', step }];
      const next = prev.slice();
      next[index] = { ...next[index]!, step };
      return next;
    });
  }

  async function send(goalOverride?: string, allowConsent = false) {
    const goal = (goalOverride ?? input).trim();
    if (!goal || running) return;
    if (!isUnlocked()) {
      setConfig(null);
      setUnlocked(false);
      setSettingsOpen(true);
      const message = t('agent.panel.sessionLocked');
      setError(message);
      notify(message, 'error');
      return;
    }
    if (!activeRef.current) {
      const message = t('agent.panel.openImageFirst');
      setError(message);
      notify(message, 'error');
      return;
    }
    if (!config || !unlocked) {
      setSettingsOpen(true);
      const message = t('agent.panel.configureKeyFirst');
      setError(message);
      notify(message, 'error');
      return;
    }
    if (!consent && !allowConsent) {
      pendingGoalRef.current = goal;
      setConsentOpen(true);
      return;
    }
    pendingGoalRef.current = null;

    setError(null);
    setInput('');
    push({ role: 'user', text: goal });
    setRunning(true);
    setStatusProgress(t('agent.panel.processing'));
    touch();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await runAgent({
        config,
        goal,
        getDoc: () => activeRef.current,
        film: pending,
        files: {
          setLayers,
          setGroups,
          setActiveLayerId,
          replacePending,
          replaceLayer,
          setMask,
          beginBatch,
          endBatch,
          addDesignDocument,
          addPage,
          deletePage,
          setActivePage,
          renamePage,
          reorderPage,
          replacePages,
        },
        applyUsage,
        signal: controller.signal,
        refresh,
        onEvent: (event) => {
          if (event.type === 'assistant')
            push({ role: 'assistant', text: event.text });
          else if (event.type === 'step') {
            appendStep(event.step);
            if (event.step.status === 'running') {
              setStatusProgress(`${event.step.label}…`);
            } else if (event.step.status === 'error') {
              notify(event.step.result ?? t('agent.errors.toolFailed'), 'error');
            }
            if (
              event.step.status === 'error' &&
              /billing|free tier|limit[:\s]*0/i.test(event.step.result ?? '')
            ) {
              setImageBlocked(true);
            }
          } else if (event.type === 'info')
            push({ role: 'info', text: event.text });
          else if (event.type === 'error') {
            push({ role: 'error', text: event.text });
            setError(event.text);
            notify(event.text, 'error');
            if (/billing|free tier|limit[:\s]*0/i.test(event.text))
              setImageBlocked(true);
          } else if (event.type === 'done') {
            clearProgress();
            notify(t('agent.panel.doneNotify'), 'success');
            push({
              role: 'info',
              text: t('agent.panel.doneInfo'),
            });
          }
        },
      });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        const text = err instanceof Error ? err.message : t('agent.errors.agentFailed');
        setError(text);
        notify(text, 'error');
      }
    } finally {
      clearProgress();
      abortRef.current = null;
      setRunning(false);
    }
  }

  function stop() {
    abortRef.current?.abort();
    notify(t('agent.panel.stopped'), 'info');
  }

  function undo() {
    if (!active || running) return;
    undoPending(active.key);
    push({ role: 'info', text: t('agent.panel.undone') });
    notify(t('agent.panel.undone'), 'info');
  }

  if (!open) return null;

  const ready = Boolean(config && unlocked);
  const cost =
    config?.quality === 'high'
      ? t('agent.panel.costHigh')
      : t('agent.panel.costStandard');

  return (
    <section className="agent-panel" role="dialog" aria-label={t('agent.panel.title')}>
      <header className="agent-head">
        <div className="agent-title">
          <Sparkles size={17} />
          <div>
            <strong>{t('agent.panel.title')}</strong>
            <span className="agent-model">
              {qualityLabel(config, t('agent.panel.unconfigured'))}
            </span>
          </div>
        </div>
        <div className="agent-head-actions">
          <span className="agent-badge">{toolId}</span>
          <button
            type="button"
            className="agent-icon-btn"
            onClick={() => setSettingsOpen((value) => !value)}
            title={t('agent.settings.title')}
            aria-label={t('agent.settings.title')}
          >
            <Settings size={15} />
          </button>
          <button
            type="button"
            className="agent-icon-btn"
            onClick={() => setOpen(false)}
            title={t('agent.panel.close')}
            aria-label={t('agent.panel.closeAria')}
            disabled={running}
          >
            <X size={15} />
          </button>
        </div>
      </header>

      <div className="agent-body" ref={bodyRef}>
        {settingsOpen || (!ready && messages.length === 0) ? (
          <AgentSettings
            config={config}
            stored={stored}
            unlocked={unlocked}
            onSaved={(next) => {
              setConfig(next);
              setUnlocked(true);
              setStored(true);
              setSettingsOpen(false);
              setImageBlocked(false);
            }}
            onLocked={() => {
              setConfig(null);
              setUnlocked(false);
              setSettingsOpen(true);
            }}
            onCleared={() => {
              setConfig(null);
              setUnlocked(false);
              setStored(false);
              setSettingsOpen(true);
            }}
            onClose={ready ? () => setSettingsOpen(false) : undefined}
          />
        ) : consentOpen ? (
          <AgentConsent
            onCancel={() => setConsentOpen(false)}
            onAccept={() => {
              try {
                localStorage.setItem(CONSENT_KEY, '1');
              } catch {
                /* bỏ qua */
              }
              const goal = pendingGoalRef.current;
              pendingGoalRef.current = null;
              setConsent(true);
              setConsentOpen(false);
              void send(goal ?? undefined, true);
            }}
          />
        ) : (
          <>
            {messages.length === 0 && (
              <div className="agent-empty">
                <Sparkles size={22} />
                <strong>{t('agent.panel.emptyTitle')}</strong>
                <p>{t('agent.panel.emptyDesc')}</p>
                <div className="agent-chips">
                  {SUGGESTION_KEYS.map((key) => {
                    const suggestion = t(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        className="agent-chip"
                        onClick={() => void send(suggestion)}
                      >
                        {suggestion}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {messages.map((item) => {
              if (item.role === 'step' && item.step) {
                const step = item.step;
                return (
                  <div key={item.id} className={`agent-step ${step.status}`}>
                    <span className="agent-step-dot" />
                    <div className="agent-step-body">
                      <strong>{step.label}</strong>
                      {step.result && <span>{step.result}</span>}
                      {step.status === 'running' && (
                        <Loader2 className="agent-spin" size={12} />
                      )}
                    </div>
                  </div>
                );
              }
              return (
                <div key={item.id} className={`agent-msg ${item.role}`}>
                  {item.role === 'error' && <AlertTriangle size={13} />}
                  {item.text}
                </div>
              );
            })}

            {running && (
              <div className="agent-msg info agent-typing">
                <span className="spin" aria-hidden="true" /> {t('agent.panel.thinking')}
              </div>
            )}
          </>
        )}
      </div>

      {!settingsOpen && !consentOpen && ready && (
        <>
          {imageBlocked && (
            <div
              className="agent-notice error"
              style={{ margin: '0 12px 8px' }}
            >
              {t('agent.panel.freeTierNotice')}
            </div>
          )}
          <div className="agent-compose">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={t('agent.panel.placeholder')}
              rows={2}
              disabled={running}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                  event.preventDefault();
                  void send();
                }
              }}
            />
            {running ? (
              <button
                type="button"
                className="agent-send stop"
                onClick={stop}
                title={t('agent.panel.stop')}
              >
                <Square size={15} />
              </button>
            ) : (
              <button
                type="button"
                className="agent-send"
                onClick={() => void send()}
                disabled={!input.trim()}
                title={t('agent.panel.sendTitle')}
              >
                <ArrowUp size={16} />
              </button>
            )}
          </div>

          <footer className="agent-footer">
            <span title={t('agent.panel.costTitle')}>{cost}</span>
            <button
              type="button"
              className="agent-undo"
              onClick={undo}
              disabled={!active || running}
              title={t('agent.panel.undoTitle')}
            >
              <Undo2 size={13} /> {t('agent.panel.undo')}
            </button>
          </footer>
        </>
      )}

      {error && (
        <div className="agent-toast" role="alert">
          {error}
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label={t('agent.panel.dismissError')}
          >
            <X size={12} />
          </button>
        </div>
      )}
    </section>
  );
}
