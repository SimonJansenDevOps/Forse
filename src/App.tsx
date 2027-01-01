import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Calculator,
  ChevronDown,
  ClipboardCheck,
  FileSearch,
  FileText,
  FolderOpen,
  GitMerge,
  Layers,
  Play,
  Scale,
  Settings,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { createDefaultRegistry, DEFAULT_GEMINI_MODEL, FORSE_APP_VERSION } from '@shared/registry';
import { computeSignOffGate, formatCostTooltip } from '@shared/p1Integrity';
import {
  DEFAULT_TEST_ELEMENT_FLAGS,
  isTestElementVisible,
  type TestElementsVisibilityConfig,
} from './components/TestOnlyBlock';
import type {
  AppSettings,
  BatchRun,
  BotAssignment,
  EngagementSetup,
  RunState,
  WorkerRole,
} from '@shared/schemas';
import { BotBrainScanView } from './components/BotBrainScanView';
import { DecisionsAndDisagreements } from './components/DecisionsAndDisagreements';
import { DiagramsView } from './components/DiagramsView';
import {
  EngagementsHomeView,
  type EngagementSessionRow,
} from './components/EngagementsHomeView';
import { EvidenceAndTrailView } from './components/EvidenceAndTrailView';
import { FinalPackAndScoreView } from './components/FinalPackAndScoreView';
import { FsHealthAndFraudView } from './components/FsHealthAndFraudView';
import { HistoryAndBatchView } from './components/HistoryAndBatchView';
import { InventoryAuditView } from './components/InventoryAuditView';
import { JobBoardAndRegistry } from './components/JobBoardAndRegistry';
import { LowCpiCashAndRightsView } from './components/LowCpiCashAndRightsView';
import { ReviewGateAndImproverView } from './components/ReviewGateAndImproverView';
import { SettingsView, type SettingsTabId } from './components/SettingsView';
import { WarRoom, type WarRoomLiveEvent } from './components/WarRoom';
import { WarRoomV2 } from './components/WarRoomV2';

type TabId =
  | 'engagements'
  | 'warroom'
  | 'warroom_v2'
  | 'fs_fraud'
  | 'bot_brain_scan'
  | 'diagrams'
  | 'evidence'
  | 'decisions'
  | 'report_signoff'
  | 'tools_review_improver'
  | 'tools_jobs'
  | 'tools_batch_benchmark'
  | 'settings';

const DEFAULT_SETTINGS: AppSettings = {
  default_mode: 'live_gemini',
  rate_limit_pacing_ms: 150,
  max_parallel_batch: 3,
  demo_run_cap: 5,
  track_tokens_cost: true,
  show_progress_bar: true,
  display_landing_scroll_animation: false,
  use_live_warroom: true,
  inject_uncited_test: false,
  simulate_double_split: false,
  show_test_elements: false,
  test_element_flags: { ...DEFAULT_TEST_ELEMENT_FLAGS },
  retention_days: 365,
  auto_save_versions: true,
  role_overrides: {},
};

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('warroom');
  const [showLandingIntro, setShowLandingIntro] = useState<boolean>(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>('providers');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [rerunConfirmOpen, setRerunConfirmOpen] = useState(false);
  const [fsSubTab, setFsSubTab] = useState<'fs_fraud' | 'inventory' | 'lowcpi_cash_rights'>('fs_fraud');

  const [appSettings, setAppSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [assignments, setAssignments] = useState<BotAssignment[]>(() => createDefaultRegistry());
  const [hasServerKey, setHasServerKey] = useState(false);
  const [activeProvider, setActiveProvider] = useState<'google-gemini' | 'agy-cli'>('google-gemini');

  const [sessions, setSessions] = useState<EngagementSessionRow[]>([]);
  const [testSets, setTestSets] = useState<Array<{ id: string; label: string }>>([]);
  const [erpConnectors, setErpConnectors] = useState<Array<{ id: string; name: string; region: string }>>([]);

  // Currently loaded engagement session
  const [activeSetId, setActiveSetId] = useState<string | null>(null);
  const [dataset, setDataset] = useState<any | null>(null);
  const [run, setRun] = useState<RunState | null>(null);
  const [readOnlyHistoryMode, setReadOnlyHistoryMode] = useState(false);
  const [activeBatch, setActiveBatch] = useState<BatchRun | null>(null);
  const [liveEvent, setLiveEvent] = useState<WarRoomLiveEvent | null>(null);
  const [starting, setStarting] = useState(false);
  const [highlightedRef, setHighlightedRef] = useState<string | null>(null);

  // Quick Sign-Off modal
  const [signoffModalOpen, setSignoffModalOpen] = useState(false);
  const [reviewerName, setReviewerName] = useState('Simon');
  const [reviewerRole, setReviewerRole] = useState('Engagement Reviewer');
  const [signoffNotes, setSignoffNotes] = useState(
    'Verified findings, primary source citations, and independent reviewer verdicts.',
  );
  const [submittingSignoff, setSubmittingSignoff] = useState(false);

  const sseRef = useRef<EventSource | null>(null);
  const batchSseRef = useRef<EventSource | null>(null);
  const lastBatchRunIdRef = useRef<string | null>(null);
  const eventSeqRef = useRef(0);

  const refreshSessions = useCallback(async () => {
    const [sRes, hRes] = await Promise.all([
      fetch('/api/engagements/sessions'),
      fetch('/api/health'),
    ]);
    if (sRes.ok) {
      const d = await sRes.json();
      setSessions(d.sessions ?? []);
    }
    if (hRes.ok) {
      const h = await hRes.json();
      if (Array.isArray(h.testSets)) setTestSets(h.testSets);
    }
  }, []);

  const connectStream = useCallback(
    (runId: string) => {
      sseRef.current?.close();
      setReadOnlyHistoryMode(false);
      const es = new EventSource(`/api/runs/${runId}/stream`);
      sseRef.current = es;

      es.addEventListener('snapshot', (ev) => {
        setRun(JSON.parse((ev as MessageEvent).data));
      });
      es.addEventListener('state_update', (ev) => {
        const next: RunState = JSON.parse((ev as MessageEvent).data);
        setRun(next);
        if (next.status === 'awaiting_human_signoff' || next.status === 'completed' || next.status === 'failed') {
          void refreshSessions();
        }
      });

      const handleLiveEvent = (type: string) => (ev: Event) => {
        const parsed = JSON.parse((ev as MessageEvent).data);
        if (parsed.state) setRun(parsed.state);
        eventSeqRef.current += 1;
        setLiveEvent({ seq: eventSeqRef.current, type, payload: parsed.payload });
      };

      for (const t of [
        'layer_change',
        'bot_status',
        'message',
        'finding',
        'review',
        'escalation_required',
        'telemetry',
        'completed',
        'failed',
      ]) {
        es.addEventListener(t, handleLiveEvent(t));
      }
      es.onerror = () => es.close();
    },
    [refreshSessions],
  );

  const connectBatchStream = useCallback(
    (batchId: string) => {
      batchSseRef.current?.close();
      const es = new EventSource(`/api/batches/${batchId}/stream`);
      batchSseRef.current = es;
      const handleBatch = (ev: Event) => {
        const b: BatchRun = JSON.parse((ev as MessageEvent).data);
        setActiveBatch(b);
        const runningItem = b.items.find((i) => i.status === 'running' && i.run_id);
        if (runningItem?.run_id && runningItem.run_id !== lastBatchRunIdRef.current) {
          lastBatchRunIdRef.current = runningItem.run_id;
          setActiveSetId(runningItem.testset_id);
          connectStream(runningItem.run_id);
        }
        if (b.status === 'completed' || b.status === 'failed') {
          void refreshSessions();
        }
      };
      es.addEventListener('snapshot', handleBatch);
      es.addEventListener('batch_update', handleBatch);
    },
    [connectStream, refreshSessions],
  );

  useEffect(() => {
    void (async () => {
      try {
        const [healthRes, setRes, regRes, sessRes, erpRes] = await Promise.all([
          fetch('/api/health'),
          fetch('/api/settings'),
          fetch('/api/registry'),
          fetch('/api/engagements/sessions'),
          fetch('/api/erp/connectors'),
        ]);
        if (healthRes.ok) {
          const h = await healthRes.json();
          setHasServerKey(Boolean(h.hasServerGeminiKey));
          if (h.providerStatus?.active_provider) setActiveProvider(h.providerStatus.active_provider);
          if (Array.isArray(h.testSets)) setTestSets(h.testSets);
        }
        let loadedSettings: AppSettings = DEFAULT_SETTINGS;
        if (setRes.ok) {
          const s = await setRes.json();
          if (s.settings) {
            loadedSettings = { ...DEFAULT_SETTINGS, ...s.settings };
            setAppSettings(loadedSettings);
            if (loadedSettings.display_landing_scroll_animation) {
              setShowLandingIntro(true);
            }
          }
        }
        if (regRes.ok) {
          const r = await regRes.json();
          if (Array.isArray(r.assignments)) setAssignments(r.assignments);
        }
        if (sessRes.ok) {
          const ss = await sessRes.json();
          const list: EngagementSessionRow[] = ss.sessions ?? [];
          setSessions(list);
          // §11 Startup routing: returning user last opened engagement OR seeded fraud engagement in selected War Room
          if (list.length > 0) {
            let lastId: string | null = null;
            try {
              lastId = window.localStorage.getItem('forse_last_opened_set_id');
            } catch {
              lastId = null;
            }
            const startupSession =
              (lastId ? list.find((s) => s.set_id === lastId) : null) ??
              list.find((s) => s.set_id === 'set-6-hidden-iban-fraud') ??
              list.find((s) => /fraud/i.test(String(s.verdict || s.name || ''))) ??
              list[0];
            if (startupSession) {
              setActiveSetId(startupSession.set_id);
              const dsRes = await fetch(`/api/dataset?testsetId=${encodeURIComponent(startupSession.set_id)}`);
              if (dsRes.ok) setDataset(await dsRes.json());
              if (startupSession.latest_run_id) {
                const rRes = await fetch(`/api/history/runs/${encodeURIComponent(startupSession.latest_run_id)}`);
                if (rRes.ok) {
                  setRun(await rRes.json());
                  setReadOnlyHistoryMode(true);
                }
              }
              setActiveTab('warroom');
            }
          } else {
            setActiveTab('engagements');
          }
        }
        if (erpRes.ok) {
          const erp = await erpRes.json();
          setErpConnectors(
            (erp.connectors ?? []).map((c: any) => ({ id: c.id, name: c.name, region: c.region })),
          );
        }
      } catch (e) {
        console.error('Initial bootstrap failed', e);
      }
    })();

    const closeTools = () => setToolsOpen(false);
    window.addEventListener('click', closeTools);
    return () => {
      window.removeEventListener('click', closeTools);
      sseRef.current?.close();
      batchSseRef.current?.close();
    };
  }, []);

  const effectiveMode: 'live_gemini' | 'recorded_fallback' =
    appSettings.default_mode === 'live_gemini' && hasServerKey ? 'live_gemini' : appSettings.default_mode;

  const launchRun = useCallback(
    async (opts?: {
      overrideMode?: 'live_gemini' | 'recorded_fallback';
      engagementId?: string;
      testsetId?: string;
    }) => {
      const selectedMode = opts?.overrideMode ?? effectiveMode;
      setStarting(true);
      try {
        const res = await fetch('/api/runs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            options: {
              mode: selectedMode,
              engagementId: opts?.engagementId ?? dataset?.metadata?.id,
              testsetId: opts?.testsetId ?? activeSetId ?? undefined,
              simulateDoubleSplitEscalation: appSettings.simulate_double_split,
              injectUncitedFindingTest: appSettings.inject_uncited_test,
            },
            assignments,
          }),
        });
        if (!res.ok) return;
        const { runId } = await res.json();
        connectStream(runId);
      } finally {
        setStarting(false);
      }
    },
    [effectiveMode, dataset, activeSetId, appSettings, assignments, connectStream],
  );

  const handleSaveSettings = async (patch: Partial<AppSettings>) => {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.settings) setAppSettings(data.settings);
      if (Array.isArray(data.assignments)) setAssignments(data.assignments);
    }
  };

  const handleOpenEngagement = async (
    session: EngagementSessionRow,
    versionRunId?: string,
    targetTab?: TabId,
  ) => {
    const resolvedTab: TabId = targetTab ?? 'warroom';
    setActiveSetId(session.set_id);
    try {
      window.localStorage.setItem('forse_last_opened_set_id', session.set_id);
    } catch {
      // ignore storage errors
    }
    const dsRes = await fetch(`/api/dataset?testsetId=${encodeURIComponent(session.set_id)}`);
    if (dsRes.ok) setDataset(await dsRes.json());

    const runToLoad = versionRunId ?? session.latest_run_id;
    if (runToLoad) {
      const rRes = await fetch(`/api/history/runs/${encodeURIComponent(runToLoad)}`);
      if (rRes.ok) {
        sseRef.current?.close();
        setRun(await rRes.json());
        setReadOnlyHistoryMode(true);
      }
    } else {
      setRun(null);
      setReadOnlyHistoryMode(false);
    }
    setActiveTab(resolvedTab);
  };

  const handleSignOffFromTable = async (session: EngagementSessionRow) => {
    await handleOpenEngagement(session, undefined, 'report_signoff');
  };

  const handleCreatedEngagement = (payload: any, autoRun: boolean) => {
    setDataset(payload);
    if (Array.isArray(payload.sessions)) setSessions(payload.sessions);
    if (Array.isArray(payload.testSets)) setTestSets(payload.testSets);
    const newSetId = payload.registered_set?.id ?? payload.metadata?.testset_id ?? null;
    setActiveSetId(newSetId);
    setRun(null);
    setReadOnlyHistoryMode(false);
    if (autoRun && newSetId) {
      setActiveTab('warroom');
      void launchRun({ engagementId: payload.metadata.id, testsetId: newSetId });
    } else {
      setActiveTab('bot_brain_scan');
    }
  };

  const handleStartBatch = async (
    testsetIds: string[],
    batchMode: 'live_gemini' | 'recorded_fallback',
    batchOpts?: { focusErrorsOnly?: boolean; disabledWorkerRoles?: WorkerRole[] },
  ) => {
    const res = await fetch('/api/batches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        testsetIds,
        mode: batchMode,
        injectUncitedFindingTest: appSettings.inject_uncited_test,
        focusErrorsOnly: Boolean(batchOpts?.focusErrorsOnly),
        disabledWorkerRoles: batchOpts?.disabledWorkerRoles ?? [],
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setActiveBatch(data.batch);
      connectBatchStream(data.batch.id);
      setActiveTab('tools_batch_benchmark');
    }
  };

  const handlePauseBatch = async (batchId: string) => {
    const res = await fetch(`/api/batches/${batchId}/pause`, { method: 'POST' });
    if (res.ok) setActiveBatch((await res.json()).batch);
  };

  const handleResumeBatch = async (batchId: string) => {
    const res = await fetch(`/api/batches/${batchId}/resume`, { method: 'POST' });
    if (res.ok) {
      const b = (await res.json()).batch;
      setActiveBatch(b);
      connectBatchStream(b.id);
    }
  };

  const handleRetryFailedBatch = async (batchId: string) => {
    const res = await fetch(`/api/batches/${batchId}/retry-failed`, { method: 'POST' });
    if (res.ok) {
      const b = (await res.json()).batch;
      setActiveBatch(b);
      connectBatchStream(b.id);
    }
  };

  const handleScoreBatch = async (batchId: string) => {
    const res = await fetch(`/api/batches/${batchId}/score`, { method: 'POST' });
    if (res.ok) setActiveBatch((await res.json()).batch);
  };

  const handleOpenPersistedRun = async (runId: string) => {
    const res = await fetch(`/api/history/runs/${runId}`);
    if (!res.ok) return;
    const saved: RunState = await res.json();
    sseRef.current?.close();
    setRun(saved);
    setReadOnlyHistoryMode(true);
    const setId = saved.project_key ?? saved.engagement?.testset_id ?? null;
    if (setId) {
      setActiveSetId(setId);
      const dsRes = await fetch(`/api/dataset?testsetId=${encodeURIComponent(setId)}`);
      if (dsRes.ok) setDataset(await dsRes.json());
    }
    setActiveTab('warroom');
  };

  const handlePauseRun = async () => {
    if (!run) return;
    const res = await fetch(`/api/runs/${run.id}/pause`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: reviewerName || 'Simon' }),
    });
    if (res.ok) setRun({ ...(await res.json()).state });
  };

  const handleResumeRun = async () => {
    if (!run) return;
    const res = await fetch(`/api/runs/${run.id}/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: reviewerName || 'Simon' }),
    });
    if (res.ok) setRun({ ...(await res.json()).state });
  };

  const handleStopRun = async () => {
    if (!run) return;
    const res = await fetch(`/api/runs/${run.id}/stop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: reviewerName || 'Simon' }),
    });
    if (res.ok) setRun({ ...(await res.json()).state });
  };

  const handleResolveEscalation = async (payload: {
    decided_by: string;
    choice: string;
    notes: string;
  }) => {
    if (!run) return;
    const res = await fetch(`/api/runs/${run.id}/escalate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) setRun((await res.json()).state);
  };

  const handleSubmitSignOff = async (payload: {
    auditor_name: string;
    auditor_role: string;
    decision: 'approved' | 'approved_with_followup' | 'returned_for_investigation';
    notes: string;
  }) => {
    if (!run) return;
    setSubmittingSignoff(true);
    try {
      const res = await fetch(`/api/runs/${run.id}/signoff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setRun((await res.json()).state);
        setSignoffModalOpen(false);
        await refreshSessions();
      }
    } finally {
      setSubmittingSignoff(false);
    }
  };

  const handleSaveEngagementDetails = async (setId: string, setupPatch: Partial<EngagementSetup>) => {
    const res = await fetch(`/api/engagements/sets/${encodeURIComponent(setId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: setupPatch.company_name, setup: setupPatch }),
    });
    if (res.ok) {
      await refreshSessions();
    }
  };

  const activeSession = sessions.find((s) => s.set_id === activeSetId) ?? null;
  const engagementLoaded = Boolean(activeSetId || dataset || run);
  const activeName =
    activeSession?.name ?? dataset?.metadata?.name ?? run?.engagement?.name ?? null;
  const activeClient =
    activeSession?.client ?? run?.brief?.client_synthetic ?? activeName;
  const activePeriod =
    activeSession?.period ?? run?.brief?.period ?? 'FY 2025';

  const headerTokens = run ? run.totals.totalTokens : sessions.reduce((s, r) => s + r.tokens, 0);
  const headerCostEur = run ? run.totals.estimatedCostEur : sessions.reduce((s, r) => s + r.cost_eur, 0);
  const signoffGate = computeSignOffGate(run);
  const signoffDone = signoffGate.isSigned && !signoffGate.isLegacySignedWithPending;
  const signoffReady = signoffGate.canSignOff;
  const isRunning = run?.status === 'running' || run?.status === 'awaiting_human_escalation';
  const currentMode = run?.mode ?? effectiveMode;
  const testConfig: TestElementsVisibilityConfig = {
    show_test_elements: appSettings.show_test_elements === true,
    test_element_flags: appSettings.test_element_flags as TestElementsVisibilityConfig['test_element_flags'],
  };

  // §11 Single War Room nav entry (no competing War Room v1 + v2 items when Live War Room is selected)
  const useLiveWarRoom = appSettings.use_live_warroom !== false;
  const engagementNavItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    {
      id: 'warroom',
      label: 'War Room',
      icon: useLiveWarRoom ? <Sparkles className="w-3.5 h-3.5 text-amber-300" /> : <ShieldCheck className="w-3.5 h-3.5" />,
    },
    { id: 'fs_fraud', label: 'FS & Fraud', icon: <Calculator className="w-3.5 h-3.5" /> },
    { id: 'bot_brain_scan', label: 'Bot Brain Scan', icon: <FileSearch className="w-3.5 h-3.5" /> },
    { id: 'diagrams', label: 'Diagrams', icon: <GitMerge className="w-3.5 h-3.5" /> },
    { id: 'evidence', label: 'Evidence', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'decisions', label: 'Decisions', icon: <Scale className="w-3.5 h-3.5" /> },
    { id: 'report_signoff', label: 'Report & Sign-off', icon: <ClipboardCheck className="w-3.5 h-3.5" /> },
  ];

  const isToolsActive =
    activeTab === 'tools_review_improver' ||
    activeTab === 'tools_jobs' ||
    activeTab === 'tools_batch_benchmark';

  return (
    <div className="min-h-screen flex flex-col text-slate-100">
      {/* CLEAN HEADER (§1: Logo, Active Engagement Name/Client/Period, Mode Status Badge -> Settings > Runtime, Tokens/Cost, Sign-Off Status ONLY!) */}
      <header className="sticky top-0 z-40 min-h-[60px] px-4 py-1.5 flex items-center justify-between gap-3 bg-gradient-to-b from-[#050b19]/96 to-[#071024]/92 border-b border-amber-400/20 backdrop-blur-xl">
        {/* Left: FORSE Logo + Active Engagement Identity + Mode Status Badge */}
        <div className="flex items-center gap-3 shrink-0 min-w-0">
          <button
            type="button"
            onClick={() => setActiveTab('engagements')}
            className="w-9 h-9 rounded-[10px] bg-gradient-to-br from-[#f5c542] to-[#d97706] flex items-center justify-center shadow-[0_0_20px_rgba(245,197,66,0.35)] shrink-0"
            title="Engagements Home"
          >
            <ShieldCheck className="w-5 h-5 text-[#050b19]" />
          </button>
          <div className="flex flex-col justify-center leading-none pr-2 border-r border-slate-700/60">
            <span className="text-[15px] font-extrabold tracking-[0.14em] text-white">FORSE</span>
            <span className="font-mono text-[9.5px] font-bold tracking-wider text-amber-300/90 mt-0.5">
              {FORSE_APP_VERSION}
            </span>
          </div>

          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              {activeName ? (
                <span className="text-xs font-bold text-white truncate max-w-[260px]" title={`${activeName} · ${activeClient} · ${activePeriod}`}>
                  {activeName}{' '}
                  <span className="font-mono text-[10px] text-slate-400 font-normal">
                    · {activePeriod}
                  </span>
                </span>
              ) : (
                <span className="text-xs font-mono text-slate-400">No engagement loaded</span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSettingsTab('runtime');
                  setActiveTab('settings');
                }}
                title="Mode status — click to open Settings > Runtime"
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-mono text-[9px] font-bold uppercase tracking-wider border transition ${
                  currentMode === 'live_gemini'
                    ? activeProvider === 'agy-cli'
                      ? 'bg-indigo-500/20 border-indigo-400/60 text-indigo-200'
                      : 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                    : 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    currentMode === 'live_gemini'
                      ? activeProvider === 'agy-cli'
                        ? 'bg-indigo-400'
                        : 'bg-emerald-400'
                      : 'bg-amber-400'
                  }`}
                />
                {currentMode === 'live_gemini'
                  ? activeProvider === 'agy-cli'
                    ? 'Mode: AGY CLI (Dev/Test)'
                    : 'Mode: Live Gemini'
                  : 'Mode: Recorded'}
              </button>
              {run && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-mono text-[9px] font-bold uppercase tracking-wider border ${
                    run.status === 'running' && run.mode === 'live_gemini'
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 animate-pulse'
                      : 'bg-slate-800/90 border-amber-400/40 text-amber-200'
                  }`}
                >
                  {run.status === 'running' && run.mode === 'live_gemini'
                    ? '● LIVE RUN'
                    : `■ RECORDED RUN — ${run.id} — ${new Date(run.started_at).toLocaleString()}`}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right: Single-Source Run Telemetry (Tokens & Cost) + Test Elements Indicator + Sign-Off Status */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setSettingsTab('developer');
              setActiveTab('settings');
            }}
            title="Toggle test-only elements in Settings > Developer / Admin (OFF for judge/demo mode)"
            className={`px-2 py-1 rounded-lg font-mono text-[9.5px] font-black uppercase tracking-wider border transition whitespace-nowrap ${
              testConfig.show_test_elements
                ? 'bg-amber-400 text-black border-black shadow-[0_0_0_1px_#f59e0b]'
                : 'bg-slate-900/80 text-slate-400 border-slate-700 hover:text-slate-200'
            }`}
          >
            TEST ELEMENTS: {testConfig.show_test_elements ? 'ON' : 'OFF'}
          </button>
          {appSettings.track_tokens_cost && (
            <>
              <div
                className="hidden sm:flex flex-col px-2.5 py-1 rounded-[10px] bg-[#0f1d3d]/75 border border-slate-700/40 min-w-[78px]"
                title={run ? 'Tokens for loaded run' : `Sum of tokens across ${sessions.length} engagement sets`}
              >
                <span className="text-[8px] uppercase tracking-wider text-slate-400">
                  {run ? 'Run Tokens' : 'Total Tokens'}
                </span>
                <span className="font-mono text-[11.5px] font-bold text-white">
                  {headerTokens.toLocaleString()}
                </span>
              </div>
              <div
                className="hidden md:flex flex-col px-2.5 py-1 rounded-[10px] bg-[#0f1d3d]/75 border border-slate-700/40 min-w-[76px]"
                title={formatCostTooltip(DEFAULT_GEMINI_MODEL)}
              >
                <span className="text-[8px] uppercase tracking-wider text-slate-400">Est. Cost</span>
                <span className="font-mono text-[11.5px] font-bold text-amber-300">
                  €{headerCostEur.toFixed(4)}
                </span>
              </div>
            </>
          )}

          {engagementLoaded && (
            <button
              type="button"
              onClick={() => setActiveTab('report_signoff')}
              title={signoffGate.blockReason ?? signoffGate.badgeLabel}
              className={`rounded-[10px] px-3 py-2 text-[10.5px] font-extrabold uppercase tracking-wider border transition whitespace-nowrap ${
                signoffDone
                  ? 'bg-gradient-to-r from-emerald-500 to-emerald-600 border-emerald-400 text-emerald-950'
                  : signoffGate.isLegacySignedWithPending || signoffGate.totalPending > 0
                    ? 'bg-rose-500/20 border-rose-400/60 text-rose-200 hover:bg-rose-500/30'
                    : signoffReady
                      ? 'bg-gradient-to-r from-[#f5c542] to-[#eab308] border-amber-300 text-[#050b19]'
                      : 'bg-amber-500/15 border-amber-400/50 text-amber-300 hover:bg-amber-500/25'
              }`}
            >
              {signoffGate.badgeLabel}
            </button>
          )}
        </div>
      </header>

      {/* FINAL STRUCTURED NAVIGATION BAR (§1: Engagements | Current Engagement Group | Tools Dropdown | Settings) */}
      <nav className="flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 bg-[#050b19]/95 border-b border-slate-800/90 z-30">
        <div className="flex flex-wrap items-center gap-1">
          {/* Top-Level: Engagements */}
          <button
            type="button"
            onClick={() => setActiveTab('engagements')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] font-bold transition ${
              activeTab === 'engagements'
                ? 'bg-amber-400/20 text-amber-200 border border-amber-400/50'
                : 'text-slate-300 hover:text-white border border-transparent'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" /> Engagements
          </button>

          <span className="h-4 w-px bg-slate-800 mx-1" />

          {/* Current Engagement Group (enabled only when an engagement is loaded) */}
          {engagementNavItems.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={!engagementLoaded}
              onClick={() => setActiveTab(item.id)}
              title={!engagementLoaded ? 'Open or create an engagement first' : item.label}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition disabled:opacity-35 disabled:cursor-not-allowed ${
                activeTab === item.id
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                  : 'text-slate-400 hover:text-slate-100 border border-transparent'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        {/* Right Nav: Tools Dropdown + Settings */}
        <div className="flex items-center gap-1.5">
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setToolsOpen((o) => !o)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] font-bold border transition ${
                isToolsActive
                  ? 'bg-violet-500/20 text-violet-200 border-violet-400/50'
                  : 'text-slate-300 hover:text-white border-slate-800 bg-slate-900/70'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" /> Tools <ChevronDown className="w-3 h-3" />
            </button>
            {toolsOpen && (
              <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-slate-700 bg-[#071024] p-1.5 shadow-2xl z-50 space-y-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    setActiveTab('tools_review_improver');
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-slate-200 hover:bg-violet-500/20"
                >
                  <ClipboardCheck className="w-3.5 h-3.5 text-amber-300" /> Review &amp; Improver
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    setActiveTab('tools_jobs');
                  }}
                  className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-slate-200 hover:bg-violet-500/20"
                >
                  <Briefcase className="w-3.5 h-3.5 text-cyan-300" /> Bot Roles
                </button>
                {isTestElementVisible(testConfig, 'benchmark_scorecards') && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsOpen(false);
                      setActiveTab('tools_batch_benchmark');
                    }}
                    className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-amber-200 bg-[#14110a] border border-amber-400/70 hover:bg-amber-950/50"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Layers className="w-3.5 h-3.5 text-amber-300" /> Benchmark Scorecards
                    </span>
                    <span className="rounded bg-amber-400 px-1 py-0.5 font-mono text-[8px] font-black text-black">
                      TEST
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] font-bold border transition ${
              activeTab === 'settings'
                ? 'bg-amber-400/20 text-amber-200 border-amber-400/50'
                : 'text-slate-300 hover:text-white border-slate-800 bg-slate-900/70'
            }`}
          >
            <Settings className="w-3.5 h-3.5" /> Settings
          </button>
        </div>
      </nav>

      {/* ACTIVE ENGAGEMENT RUN ACTION STRIP (Re-run / Start Fresh Live Run inside engagement) */}
      {engagementLoaded &&
        (activeTab === 'warroom' || readOnlyHistoryMode) &&
        activeTab !== 'engagements' &&
        activeTab !== 'settings' &&
        !isToolsActive && (
          <div className="px-4 py-1.5 bg-slate-950/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono text-slate-300">
              {readOnlyHistoryMode && run
                ? `Engagement: ${activeName.replace(/\s+v\d+$/i, '')} · Loaded Run: v${run.project_version ?? 1} (${run.id})`
                : run
                  ? `Engagement: ${activeName.replace(/\s+v\d+$/i, '')} · Loaded Run: v${run.project_version ?? 1} · Status: ${run.status.toUpperCase()}`
                  : `Draft Engagement Ready: ${activeName.replace(/\s+v\d+$/i, '')}`}
            </span>
            <button
              type="button"
              disabled={starting || isRunning}
              onClick={() => setRerunConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 px-3 py-1 text-[11px] font-extrabold text-slate-950 disabled:opacity-45"
            >
              <Play className="w-3 h-3" /> {run ? 'Re-run as new version (live)' : 'Start Audit Run'}
            </button>
          </div>
        )}

      {/* CONFIRM RE-RUN MODAL (§5 — NEVER ONE-CLICK ACCIDENTAL LIVE RUN) */}
      {rerunConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-[#020612]/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-amber-400/50 bg-[#081229] p-5 space-y-3 shadow-2xl text-xs">
            <h3 className="text-sm font-extrabold text-white">Confirm Re-run as New Version</h3>
            <p className="text-slate-300">
              Engagement: <strong>{activeName}</strong> · Mode:{' '}
              <strong className="text-amber-300">{effectiveMode === 'live_gemini' ? 'Live Gemini API' : 'Recorded Fallback'}</strong>
            </p>
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 font-mono text-[11px] space-y-1">
              <div>Instruction Version: <span className="text-cyan-300">{run?.instruction_set_version ?? 'v1.0 (active)'}</span></div>
              <div>Ideal System Version: <span className="text-cyan-300">{run?.ideal_system_version ?? 'v1.0 (active)'}</span></div>
              <div>Estimated Cost Warning: <span className="text-amber-300">~24,000 tokens (~€0.004)</span></div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRerunConfirmOpen(false)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-1.5 font-bold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setRerunConfirmOpen(false);
                  void launchRun();
                }}
                className="rounded-lg bg-amber-400 hover:bg-amber-300 px-4 py-1.5 font-extrabold text-slate-950"
              >
                Confirm &amp; Launch
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FAIL-LOUD BANNER IF LIVE RUNTIME FAILS */}
      {run?.status === 'failed' && run.error && (
        <div className="px-4 py-2 bg-rose-950/90 border-b border-rose-500/60 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-100 z-30">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              <strong>Runtime Error:</strong> {run.error}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void launchRun({ overrideMode: 'recorded_fallback' })}
            className="rounded-lg bg-amber-400 hover:bg-amber-300 px-3 py-1 text-xs font-extrabold text-slate-950"
          >
            Retry in Recorded Fallback
          </button>
        </div>
      )}

      {/* §11 OPTIONAL STARTUP LANDING SCROLL ANIMATION (only shown when Settings checkbox is checked!) */}
      {showLandingIntro && (
        <div
          data-testid="startup-landing-intro"
          className="fixed inset-0 z-[120] bg-[#020612]/96 backdrop-blur-xl flex flex-col items-center justify-center p-6 text-center space-y-5"
        >
          <img
            src="/forse-logo-transparent.png"
            alt="Forse Logo"
            className="w-32 h-32 object-contain animate-pulse"
          />
          <div className="space-y-2 max-w-lg">
            <div className="font-mono text-xs tracking-[0.28em] uppercase text-amber-300">
              FORSE {FORSE_APP_VERSION} · ASSURANCE, RE-ASSURED
            </div>
            <h1 className="text-3xl font-extrabold text-white tracking-tight">
              The AI audit team that checks itself.
            </h1>
            <p className="text-xs text-slate-300">
              18 specialist monolith groups · 49 real registry bots · blind reviewer isolation · human sign-off gate.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowLandingIntro(false)}
            className="rounded-xl bg-amber-400 hover:bg-amber-300 px-6 py-2.5 text-xs font-extrabold text-slate-950 shadow-[0_0_24px_rgba(245,197,66,0.45)]"
          >
            Enter {useLiveWarRoom ? 'Live War Room' : 'War Room'} →
          </button>
        </div>
      )}

      {/* MAIN WORKSPACE (§11: single War Room route controlled by Settings -> Runtime -> Use live warroom) */}
      {(activeTab === 'warroom' || activeTab === 'warroom_v2') && useLiveWarRoom ? (
        <WarRoomV2
          run={run}
          liveEvent={liveEvent}
          onNavigateTab={(tab) => setActiveTab(tab === 'warroom_v2' ? 'warroom' : tab)}
          onOpenEvidence={(ref) => {
            setHighlightedRef(ref);
            setActiveTab('evidence');
          }}
          onPauseRun={handlePauseRun}
          onResumeRun={handleResumeRun}
          onStopRun={handleStopRun}
          onOpenRerunConfirm={() => setRerunConfirmOpen(true)}
        />
      ) : activeTab === 'warroom' || activeTab === 'warroom_v2' ? (
        <WarRoom
          run={run}
          liveEvent={liveEvent}
          testConfig={testConfig}
          onOpenEvidence={(ref) => {
            setHighlightedRef(ref);
            setActiveTab('evidence');
          }}
          onOpenImprover={() => setActiveTab('tools_review_improver')}
          onOpenFsFraud={() => setActiveTab('fs_fraud')}
          onOpenVerdictInspector={() => setActiveTab('report_signoff')}
          onPauseRun={handlePauseRun}
          onResumeRun={handleResumeRun}
          onStopRun={handleStopRun}
          onResolveEscalation={handleResolveEscalation}
        />
      ) : (
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 py-5">
          {activeTab === 'engagements' && (
            <EngagementsHomeView
              sessions={sessions}
              activeSetId={activeSetId}
              defaultMode={effectiveMode}
              erpConnectors={erpConnectors}
              onRefreshSessions={refreshSessions}
              onOpenEngagement={handleOpenEngagement}
              onSignOffEngagement={handleSignOffFromTable}
              onCreatedEngagement={handleCreatedEngagement}
              onStartBatchRun={(ids, m) => handleStartBatch(ids, m)}
            />
          )}

          {activeTab === 'fs_fraud' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFsSubTab('fs_fraud')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                    fsSubTab === 'fs_fraud'
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  FS Health Checker (16 Ratios) &amp; Fraud Consideration
                </button>
                <button
                  type="button"
                  onClick={() => setFsSubTab('inventory')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                    fsSubTab === 'inventory'
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  Inventory, Goods Movement &amp; Manufacturing Pillar
                </button>
                <button
                  type="button"
                  onClick={() => setFsSubTab('lowcpi_cash_rights')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                    fsSubTab === 'lowcpi_cash_rights'
                      ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  Low-CPI Sales &amp; Purchases · Cash Audit · Rights &amp; Extra Docs
                </button>
              </div>
              {fsSubTab === 'fs_fraud' ? (
                <FsHealthAndFraudView
                  run={run}
                  onOpenEvidence={(ref) => {
                    setHighlightedRef(ref);
                    setActiveTab('evidence');
                  }}
                  onUpdatedRun={(s) => setRun({ ...s })}
                />
              ) : fsSubTab === 'inventory' ? (
                <InventoryAuditView
                  run={run}
                  onOpenEvidence={(ref) => {
                    setHighlightedRef(ref);
                    setActiveTab('evidence');
                  }}
                />
              ) : (
                <LowCpiCashAndRightsView
                  run={run}
                  onOpenEvidence={(ref) => {
                    setHighlightedRef(ref);
                    setActiveTab('evidence');
                  }}
                />
              )}
            </div>
          )}

          {activeTab === 'bot_brain_scan' && (
            <BotBrainScanView
              engagement={dataset?.metadata ?? run?.engagement ?? null}
              run={run}
              setup={activeSession?.setup}
              onAttachExtraDocs={(updatedStore) => {
                setDataset(updatedStore);
                void refreshSessions();
              }}
              onSaveEngagementDetails={handleSaveEngagementDetails}
              onOpenErpSettings={() => {
                setSettingsTab('integrations');
                setActiveTab('settings');
              }}
            />
          )}

          {activeTab === 'diagrams' && (
            <DiagramsView
              run={run}
              dataset={dataset}
              onOpenEvidence={(ref) => {
                setHighlightedRef(ref);
                setActiveTab('evidence');
              }}
              onOpenReport={() => setActiveTab('report_signoff')}
            />
          )}

          {activeTab === 'evidence' && (
            <EvidenceAndTrailView
              dataset={dataset}
              run={run}
              highlightedRef={highlightedRef}
              onClearHighlight={() => setHighlightedRef(null)}
            />
          )}

          {activeTab === 'decisions' && (
            <DecisionsAndDisagreements
              run={run}
              onOpenEvidence={(ref) => {
                setHighlightedRef(ref);
                setActiveTab('evidence');
              }}
              onUpdatedRun={(s) => setRun({ ...s })}
            />
          )}

          {activeTab === 'report_signoff' && (
            <FinalPackAndScoreView
              run={run}
              onOpenEvidence={(ref) => {
                setHighlightedRef(ref);
                setActiveTab('evidence');
              }}
              onUpdatedRun={(s) => setRun({ ...s })}
              onSubmitSignOff={handleSubmitSignOff}
            />
          )}

          {activeTab === 'tools_review_improver' && (
            <ReviewGateAndImproverView
              run={run}
              testConfig={testConfig}
              onOpenEvidence={(ref) => {
                setHighlightedRef(ref);
                setActiveTab('evidence');
              }}
              onUpdatedRun={(s) => setRun({ ...s })}
            />
          )}

          {activeTab === 'tools_jobs' && (
            <JobBoardAndRegistry
              run={run}
              assignments={assignments}
              onOpenModelsSettings={() => {
                setSettingsTab('models');
                setActiveTab('settings');
              }}
              onUpdatedRun={(s) => setRun({ ...s })}
            />
          )}

          {activeTab === 'tools_batch_benchmark' && (
            <HistoryAndBatchView
              testSets={testSets}
              activeBatch={activeBatch}
              defaultMode={effectiveMode}
              onStartBatch={handleStartBatch}
              onPauseBatch={handlePauseBatch}
              onResumeBatch={handleResumeBatch}
              onRetryFailedBatch={handleRetryFailedBatch}
              onScoreBatch={handleScoreBatch}
              onOpenPersistedRun={handleOpenPersistedRun}
              onWatchWarRoom={() => setActiveTab('warroom')}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              initialTab={settingsTab}
              settings={appSettings}
              assignments={assignments}
              sessionsCount={sessions.length}
              onSaveSettings={handleSaveSettings}
              onProviderStatusChange={(ok, prov) => {
                setHasServerKey(ok);
                if (prov) setActiveProvider(prov);
              }}
              onOpenBatchBenchmark={() => setActiveTab('tools_batch_benchmark')}
              onOpenReviewImprover={() => setActiveTab('tools_review_improver')}
              onDemoResetDone={refreshSessions}
            />
          )}
        </main>
      )}

      {/* QUICK SIGN-OFF MODAL */}
      {signoffModalOpen && (
        <div
          onClick={() => setSignoffModalOpen(false)}
          className="fixed inset-0 z-50 bg-[#020612]/80 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-amber-400/55 bg-[#081229] p-5 space-y-3 shadow-2xl"
          >
            <h3 className="text-base font-extrabold text-white">Human Sign-Off</h3>
            <input
              value={reviewerName}
              onChange={(e) => setReviewerName(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              placeholder="Your name"
            />
            <input
              value={reviewerRole}
              onChange={(e) => setReviewerRole(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              placeholder="Your role"
            />
            <textarea
              rows={2}
              value={signoffNotes}
              onChange={(e) => setSignoffNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSignoffModalOpen(false)}
                className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs text-slate-300"
              >
                Close
              </button>
              <button
                type="button"
                disabled={!run || submittingSignoff}
                onClick={() =>
                  void handleSubmitSignOff({
                    auditor_name: reviewerName,
                    auditor_role: reviewerRole,
                    decision: 'approved_with_followup',
                    notes: signoffNotes,
                  })
                }
                className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 disabled:opacity-50"
              >
                Approve &amp; Seal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
