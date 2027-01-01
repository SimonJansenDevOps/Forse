import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileCode2,
  FileText,
  Filter,
  GitCompare,
  Layers,
  Pause,
  Play,
  Power,
  Printer,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type { BatchRun, RunState, WorkerRole } from '@shared/schemas';

interface RunSummaryItem {
  id: string;
  started_at: string;
  finished_at?: string;
  duration_ms: number;
  mode: string;
  status: string;
  engagement_name: string;
  testset_id: string | null;
  project_key: string;
  project_version: number;
  baseline_run_id: string | null;
  rerun_focus_errors_only: boolean;
  disabled_worker_roles: WorkerRole[];
  verdict: string;
  findings_count: number;
  fs_errors: number;
  fraud_susceptibility: string;
  hallucinations_blocked: number;
  tokens: number;
  cost_eur: number;
  signed: boolean;
  batch_id?: string;
}

interface RunDiffFindingItem {
  id: string;
  rule_id: string;
  worker_role: string;
  title: string;
  severity: string;
  amount: number;
  evidence_refs: string[];
}

interface RunVersionDiffReport {
  project_key: string;
  engagement_name: string;
  baseline: {
    id: string;
    version: number;
    started_at: string;
    verdict: string;
    fs_errors: number;
    fraud_susceptibility: string;
    confirmed_findings: number;
    tokens: number;
    cost_eur: number;
    duration_ms: number;
  };
  current: {
    id: string;
    version: number;
    started_at: string;
    verdict: string;
    fs_errors: number;
    fraud_susceptibility: string;
    confirmed_findings: number;
    tokens: number;
    cost_eur: number;
    duration_ms: number;
    focus_errors_only: boolean;
    disabled_worker_roles: WorkerRole[];
  };
  deltas: {
    verdict_changed: boolean;
    fs_errors_delta: number;
    confirmed_findings_delta: number;
    tokens_delta: number;
    tokens_saved_pct: number;
    cost_eur_delta: number;
    duration_ms_delta: number;
  };
  resolved_findings: RunDiffFindingItem[];
  new_findings: RunDiffFindingItem[];
  persisting_findings: RunDiffFindingItem[];
  instruction_version_changes: Array<{
    role: string;
    baseline_version: string;
    current_version: string;
  }>;
  human_interventions_added: number;
  summary_narrative: string;
}

const TOGGLEABLE_BOTS: Array<{ role: WorkerRole; label: string; group: string }> = [
  { role: 'process_audit', label: 'Process Audit', group: 'Controls' },
  { role: 'je_anomaly', label: 'JE Anomaly', group: 'Core' },
  { role: 'consolidation', label: 'Consolidation', group: 'Group' },
  { role: 'cash_flow', label: 'Cash Flow', group: 'Core' },
  { role: 'cash_audit', label: 'Cash & Bank', group: 'Core' },
  { role: 'low_cpi_sales', label: 'Low-CPI Sales', group: 'Substantive' },
  { role: 'low_cpi_purchases', label: 'Low-CPI Purchases', group: 'Substantive' },
  { role: 'inventory_audit', label: 'Inventory & Mfg', group: 'Substantive' },
  { role: 'ma_contract', label: 'M&A / Contracts', group: 'Special' },
  { role: 'fs_math_checker', label: 'FS Math Check', group: 'FS Health' },
  { role: 'fs_cast_call_checker', label: 'FS Cast & Call', group: 'FS Health' },
  { role: 'fs_outlook_analyst', label: 'FS Ratios & Outlook', group: 'FS Health' },
  { role: 'fraud_consideration', label: 'Fraud Susceptibility', group: 'Risk' },
  { role: 'diagram_builder', label: 'Swimlane Diagrams', group: 'Visuals' },
];

interface Props {
  testSets: Array<{ id: string; label: string }>;
  activeBatch: BatchRun | null;
  defaultMode: 'live_gemini' | 'recorded_fallback';
  onStartBatch: (
    testsetIds: string[],
    mode: 'live_gemini' | 'recorded_fallback',
    opts?: { focusErrorsOnly?: boolean; disabledWorkerRoles?: WorkerRole[] },
  ) => Promise<void>;
  onPauseBatch: (batchId: string) => Promise<void>;
  onResumeBatch: (batchId: string) => Promise<void>;
  onRetryFailedBatch: (batchId: string) => Promise<void>;
  onScoreBatch: (batchId: string) => Promise<void>;
  onOpenPersistedRun: (runId: string) => Promise<void>;
  onWatchWarRoom: () => void;
}

export const HistoryAndBatchView: React.FC<Props> = ({
  testSets,
  activeBatch,
  defaultMode,
  onStartBatch,
  onPauseBatch,
  onResumeBatch,
  onRetryFailedBatch,
  onScoreBatch,
  onOpenPersistedRun,
  onWatchWarRoom,
}) => {
  const [selectedSets, setSelectedSets] = useState<string[]>(() => testSets.map((t) => t.id));
  const [batchMode, setBatchMode] = useState<'live_gemini' | 'recorded_fallback'>(defaultMode);
  const [focusErrorsOnly, setFocusErrorsOnly] = useState<boolean>(false);
  const [disabledBots, setDisabledBots] = useState<WorkerRole[]>([]);
  const [showBotToggles, setShowBotToggles] = useState<boolean>(true);
  const [batches, setBatches] = useState<BatchRun[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [runs, setRuns] = useState<RunSummaryItem[]>([]);
  const [projectFilter, setProjectFilter] = useState<string>('ALL');
  const [compareAId, setCompareAId] = useState<string>('');
  const [compareBId, setCompareBId] = useState<string>('');
  const [compareA, setCompareA] = useState<RunState | null>(null);
  const [compareB, setCompareB] = useState<RunState | null>(null);
  const [activeDiff, setActiveDiff] = useState<RunVersionDiffReport | null>(null);
  const [diffLoading, setDiffLoading] = useState<boolean>(false);
  const [diffError, setDiffError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (selectedSets.length === 0 && testSets.length > 0) {
      setSelectedSets(testSets.map((t) => t.id));
    }
  }, [testSets, selectedSets.length]);

  const refreshHistory = async () => {
    const [bRes, rRes, sRes] = await Promise.all([
      fetch('/api/batches'),
      fetch('/api/history/runs'),
      fetch('/api/engagements/sessions'),
    ]);
    if (bRes.ok) {
      const bData = await bRes.json();
      setBatches(bData.batches ?? []);
    }
    if (rRes.ok) {
      const rData = await rRes.json();
      setRuns(rData.runs ?? []);
    }
    if (sRes.ok) {
      const sData = await sRes.json();
      setSessions(sData.sessions ?? []);
    }
  };

  useEffect(() => {
    void refreshHistory();
  }, [activeBatch?.status, activeBatch?.current_index, activeBatch?.scored_against_ground_truth]);

  const displayedBatch: BatchRun | null =
    (selectedBatchId &&
      (activeBatch?.id === selectedBatchId
        ? activeBatch
        : batches.find((b) => b.id === selectedBatchId))) ||
    activeBatch ||
    batches[0] ||
    null;

  // Map project_key -> highest version number already saved
  const projectLatestVersion = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of runs) {
      const key = r.project_key || r.testset_id || r.engagement_name;
      const prev = map.get(key) ?? 0;
      if (r.project_version > prev) map.set(key, r.project_version);
    }
    return map;
  }, [runs]);

  const projectKeys = useMemo(() => {
    const set = new Set<string>();
    for (const r of runs) {
      set.add(r.project_key || r.testset_id || r.engagement_name);
    }
    return Array.from(set).sort();
  }, [runs]);

  const filteredRuns = useMemo(() => {
    if (projectFilter === 'ALL') return runs;
    return runs.filter((r) => (r.project_key || r.testset_id || r.engagement_name) === projectFilter);
  }, [runs, projectFilter]);

  const toggleSet = (id: string) => {
    setSelectedSets((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleBotDisabled = (role: WorkerRole) => {
    setDisabledBots((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role],
    );
  };

  const handleOpenDiffVsInitial = async (runId: string) => {
    setDiffLoading(true);
    setDiffError(null);
    try {
      const res = await fetch(`/api/history/runs/${encodeURIComponent(runId)}/diff`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setDiffError(errData.error || `Could not load difference report (${res.status})`);
        return;
      }
      const data = await res.json();
      setActiveDiff(data.diff ?? null);
    } catch (err) {
      setDiffError(err instanceof Error ? err.message : String(err));
    } finally {
      setDiffLoading(false);
    }
  };

  const handleDownloadDiffJson = (diff: RunVersionDiffReport) => {
    const blob = new Blob([JSON.stringify(diff, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Forse-Diff-${diff.project_key}-v${diff.current.version}-vs-v${diff.baseline.version}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleQuickRerunSet = async (testsetId: string) => {
    if (busy || activeBatch?.status === 'running') return;
    setBusy(true);
    try {
      await onStartBatch([testsetId], batchMode, {
        focusErrorsOnly,
        disabledWorkerRoles: disabledBots,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCompare = async () => {
    if (!compareAId || !compareBId) return;
    const [aRes, bRes] = await Promise.all([
      fetch(`/api/history/runs/${compareAId}`),
      fetch(`/api/history/runs/${compareBId}`),
    ]);
    if (aRes.ok) setCompareA(await aRes.json());
    if (bRes.ok) setCompareB(await bRes.json());
  };

  const handlePrintPdf = (batch: BatchRun) => {
    const w = window.open('', '_blank', 'width=1060,height=800');
    if (!w) return;
    const rowsHtml = batch.items
      .map(
        (it) => `<tr>
          <td>${it.testset_id} <strong>v${it.project_version ?? 1}</strong></td>
          <td>${it.status.toUpperCase()}</td>
          <td><strong>${it.verdict ?? '—'}</strong></td>
          <td>${it.findings_count}</td>
          <td>${it.false_positives ?? 'UNSCORED'}</td>
          <td>${it.hallucinations_blocked}</td>
          <td>${it.fraud_susceptibility ?? '—'}</td>
          <td>${it.fs_errors}</td>
          <td>${it.tokens.toLocaleString()}</td>
          <td>€${it.cost_eur.toFixed(5)}</td>
          <td>${(it.duration_ms / 1000).toFixed(1)}s</td>
          <td><strong>${it.score_grade}</strong> ${it.score_reasons}</td>
        </tr>`,
      )
      .join('');
    w.document.write(`<!doctype html><html><head><title>Forse Batch Report ${batch.id}</title>
      <style>body{font-family:Inter,Arial,sans-serif;padding:24px;color:#0f172a}
      h1{margin:0 0 6px} p{color:#475569;font-size:12px}
      table{width:100%;border-collapse:collapse;margin-top:16px;font-size:11px}
      th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left}
      th{background:#f1f5f9;text-transform:uppercase;font-size:10px}</style></head>
      <body><h1>Forse — Batch Audit Report (${batch.id})</h1>
      <p>Created: ${batch.created_at} | Mode: ${batch.mode} | Errors-Only Focus: ${batch.focus_errors_only ? 'YES' : 'NO'} | Disabled Bots: ${batch.disabled_worker_roles?.length ? batch.disabled_worker_roles.join(', ') : 'None'} | Total Tokens: ${batch.total_tokens.toLocaleString()} | Total Est. Cost: €${batch.total_cost_eur.toFixed(5)} | Ground-Truth Scored: ${batch.scored_against_ground_truth ? 'YES (Post-Batch Test Mode)' : 'NO (Blind Batch)'}</p>
      <table><thead><tr><th>Set / Ver</th><th>Status</th><th>Verdict</th><th>Findings</th><th>FP</th><th>Blocked</th><th>Fraud Rating</th><th>FS Errors</th><th>Tokens</th><th>Cost</th><th>Duration</th><th>Score</th></tr></thead>
      <tbody>${rowsHtml}</tbody></table></body></html>`);
    w.document.close();
    w.focus();
    w.print();
  };

  const anySelectedHasPriorVersion = selectedSets.some((id) => (projectLatestVersion.get(id) ?? 0) > 0);
  const enabledBotCount = TOGGLEABLE_BOTS.length - disabledBots.length;

  return (
    <div className="space-y-6">
      {/* §3 BENCHMARK SCORECARDS (READ-ONLY RESULTS — SINGLE BATCH RUNNER LIVES IN ENGAGEMENTS) */}
      <div className="rounded-2xl border border-amber-400/35 bg-slate-900/70 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <Layers className="w-5 h-5 text-amber-300" />
            <div>
              <h2 className="text-base font-extrabold text-white">
                Benchmark Scorecards — Latest Run Single Source of Truth (Identical to Engagements &amp; Report)
              </h2>
              <p className="text-xs text-slate-400">
                Ground truth is test-mode only, bots cannot access it (canReadGroundTruth=false). All test cases run via{' '}
                <strong className="text-amber-200">Engagements</strong>.
              </p>
            </div>
          </div>
          <span className="rounded-lg border border-emerald-500/40 bg-emerald-950/35 px-2.5 py-1 font-mono text-[10px] font-bold text-emerald-300">
            canReadGroundTruth=false
          </span>
        </div>

        {/* LATEST-RUN SINGLE SOURCE SCORECARDS TABLE (REPLACES STALE BATCH AT TOP) */}
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/85">
          <table className="w-full text-left text-[11px] font-mono">
            <thead className="bg-slate-900 text-[9.5px] uppercase text-slate-300 border-b border-slate-800">
              <tr>
                <th className="p-2.5">Engagement / Set</th>
                <th className="p-2.5">Latest Ver</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5">Verdict</th>
                <th className="p-2.5">Canonical Benchmark Score</th>
                <th className="p-2.5">Checks (Caught/Exp)</th>
                <th className="p-2.5">Scored Source &amp; Date</th>
                <th className="p-2.5 text-right">Tokens / Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {sessions.map((s) => {
                const cs = s.canonical_score;
                const checksStr =
                  cs?.total_expected !== null && cs?.total_expected !== undefined
                    ? `${cs.caught ?? 0}/${cs.total_expected} checks`
                    : cs?.unscored_reason || 'unscored';
                return (
                  <tr key={s.set_id} className="hover:bg-slate-900/60">
                    <td className="p-2.5 font-sans font-bold text-white">
                      {s.name}
                      <div className="font-mono text-[9.5px] text-slate-400 font-normal">{s.set_id}</div>
                    </td>
                    <td className="p-2.5 text-amber-300 font-bold">v{s.last_version}</td>
                    <td className="p-2.5 text-slate-300">{s.status_label ?? s.status}</td>
                    <td className="p-2.5 text-amber-200 font-bold">{s.verdict}</td>
                    <td className="p-2.5 text-emerald-300 font-bold" title={s.score_tooltip}>
                      {s.score_label}
                    </td>
                    <td className="p-2.5 text-cyan-200">{checksStr}</td>
                    <td className="p-2.5 text-slate-400">
                      {cs?.scoring_source ?? 'unscored'}
                      {cs?.scored_at ? ` · ${new Date(cs.scored_at).toLocaleDateString()}` : ''}
                    </td>
                    <td className="p-2.5 text-right text-slate-200">
                      {s.tokens.toLocaleString()} · €{Number(s.cost_eur ?? 0).toFixed(4)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="px-3 py-2 bg-slate-900/60 border-t border-slate-800 text-[10.5px] text-slate-400 space-y-0.5">
            <div>
              <strong className="text-slate-200">What is a &quot;check&quot;?</strong> Each check equals one planted error or expected control verdict in that set&apos;s external ground-truth sheet (e.g. Set 6 has 1 planted hidden-IBAN fraud → <code>1/1</code>; Set 4 has 3 P2P + 4 FS planted errors → <code>7/7</code>; Set 1 has 0 planted errors → <code>0/0 CLEAN</code>).
            </div>
            <div>
              <strong className="text-slate-200">Set 5 &amp; Set 7 notes:</strong> Set 5 latest run shows <code>UNSCORED — blind batch run awaiting post-batch scoring</code> because its latest execution ran in blind batch mode prior to post-batch scoring. Set 7 is not present in current sessions (import via Developer/Admin or create via New Engagement if needed).
            </div>
          </div>
        </div>

        {/* HISTORICAL BATCH RECORD (SEPARATELY LABELLED — NEVER MIXED WITH LATEST SINGLE-SOURCE SCORES) */}
        {displayedBatch && (
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
            <div className="text-[10.5px] font-mono uppercase text-slate-400 font-bold">
              Historical batch {new Date(displayedBatch.created_at).toLocaleString()} ({displayedBatch.id}) — archived snapshot (see Latest Run table above for current canonical scores)
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                <span className="text-amber-300 font-bold">{displayedBatch.id}</span>
                <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-200 uppercase text-[10px] font-bold">
                  {displayedBatch.status}
                </span>
                {displayedBatch.focus_errors_only && (
                  <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                    ERRORS-ONLY FOCUS
                  </span>
                )}
                {(displayedBatch.disabled_worker_roles?.length ?? 0) > 0 && (
                  <span className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[10px] font-bold">
                    {displayedBatch.disabled_worker_roles.length} BOTS OFF
                  </span>
                )}
                <span className="text-slate-400">
                  {displayedBatch.items.filter((i) => i.status === 'done').length}/
                  {displayedBatch.items.length} done · {displayedBatch.total_tokens.toLocaleString()} tok · €
                  {displayedBatch.total_cost_eur.toFixed(5)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {displayedBatch.status === 'running' && (
                  <>
                    <button
                      type="button"
                      onClick={onWatchWarRoom}
                      className="rounded-lg bg-cyan-500/20 border border-cyan-400/50 px-2.5 py-1 text-[11px] font-bold text-cyan-200"
                    >
                      Watch Active Set in War Room →
                    </button>
                    <button
                      type="button"
                      onClick={() => void onPauseBatch(displayedBatch.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-500/50 bg-amber-950/40 px-2.5 py-1 text-[11px] font-bold text-amber-200"
                    >
                      <Pause className="w-3 h-3" /> Pause
                    </button>
                  </>
                )}
                {displayedBatch.status === 'paused' && (
                  <button
                    type="button"
                    onClick={() => void onResumeBatch(displayedBatch.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-slate-950"
                  >
                    <Play className="w-3 h-3" /> Resume
                  </button>
                )}
                {displayedBatch.items.some((i) => i.status === 'failed') && (
                  <button
                    type="button"
                    onClick={() => void onRetryFailedBatch(displayedBatch.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-950/40 px-2.5 py-1 text-[11px] font-bold text-rose-200"
                  >
                    <RotateCcw className="w-3 h-3" /> Retry Failed Only
                  </button>
                )}
                {(displayedBatch.status === 'completed' || displayedBatch.status === 'failed') && (
                  <>
                    <button
                      type="button"
                      onClick={() => void onScoreBatch(displayedBatch.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1 text-[11px] font-extrabold text-slate-950"
                    >
                      <Award className="w-3.5 h-3.5" />
                      {displayedBatch.scored_against_ground_truth
                        ? 'Re-Score vs Ground Truth'
                        : 'Score Batch vs Ground Truth (Test Mode)'}
                    </button>
                    <a
                      href={`/api/batches/${displayedBatch.id}/export.csv`}
                      className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/50 bg-cyan-950/40 px-2.5 py-1 text-[11px] font-bold text-cyan-200"
                    >
                      <Download className="w-3 h-3" /> Export CSV
                    </a>
                    <button
                      type="button"
                      onClick={() => handlePrintPdf(displayedBatch)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-600 bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white"
                    >
                      <Printer className="w-3 h-3" /> Print Batch PDF
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-left text-[11px] font-mono">
                <thead className="bg-slate-900 text-[9.5px] uppercase text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="p-2">Test Set / Version</th>
                    <th className="p-2">Status</th>
                    <th className="p-2">Verdict</th>
                    <th className="p-2 text-right">Findings</th>
                    <th className="p-2 text-right">Blocked</th>
                    <th className="p-2">Fraud Rating</th>
                    <th className="p-2 text-right">FS Err</th>
                    <th className="p-2 text-right">Tokens / €</th>
                    <th className="p-2">Score</th>
                    <th className="p-2 text-right">JSON / Report / Diff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {displayedBatch.items.map((it) => {
                    const ver = it.project_version ?? 1;
                    return (
                      <tr key={it.testset_id} className="hover:bg-slate-900/50">
                        <td className="p-2 font-sans font-semibold text-white">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-amber-400/20 border border-amber-400/40 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-200">
                              v{ver}
                            </span>
                            <span>{it.label}</span>
                          </div>
                        </td>
                        <td className="p-2">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase ${
                              it.status === 'done'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : it.status === 'running'
                                  ? 'bg-cyan-500/20 text-cyan-200 animate-pulse'
                                  : it.status === 'failed'
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {it.status}
                          </span>
                        </td>
                        <td className="p-2 text-amber-200 font-bold">{it.verdict ?? '—'}</td>
                        <td className="p-2 text-right text-slate-200">{it.findings_count}</td>
                        <td className="p-2 text-right text-cyan-300">{it.hallucinations_blocked}</td>
                        <td className="p-2 text-rose-200">{it.fraud_susceptibility ?? '—'}</td>
                        <td className="p-2 text-right text-amber-300">{it.fs_errors}</td>
                        <td className="p-2 text-right text-slate-200">
                          {it.tokens.toLocaleString()} / €{it.cost_eur.toFixed(4)}
                        </td>
                        <td className="p-2">
                          {it.score_grade === 'PASS' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-300 font-bold" title={it.score_reasons}>
                              <CheckCircle2 className="w-3.5 h-3.5" /> PASS
                            </span>
                          ) : it.score_grade === 'FAIL' ? (
                            <span className="inline-flex items-center gap-1 text-rose-400 font-bold" title={it.score_reasons}>
                              <XCircle className="w-3.5 h-3.5" /> FAIL
                            </span>
                          ) : (
                            <span className="text-slate-500">{it.score_grade}</span>
                          )}
                        </td>
                        <td className="p-2 text-right">
                          {it.run_id && it.status === 'done' && (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1">
                              <a
                                href={`/api/history/runs/${encodeURIComponent(it.run_id)}/export.json`}
                                download
                                title="Download full audit JSON for this version"
                                className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-cyan-950 border border-cyan-500/40 px-1.5 py-0.5 text-[10px] text-cyan-200 font-bold"
                              >
                                <FileCode2 className="w-3 h-3" /> JSON
                              </a>
                              <a
                                href={`/api/runs/${encodeURIComponent(it.run_id)}/signoff-report.pdf`}
                                target="_blank"
                                rel="noreferrer"
                                title="Open formal Sign-Off Audit Report PDF for this version"
                                className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-amber-950 border border-amber-400/40 px-1.5 py-0.5 text-[10px] text-amber-200 font-bold"
                              >
                                <FileText className="w-3 h-3" /> PDF
                              </a>
                              {(ver > 1 || it.baseline_run_id) && (
                                <button
                                  type="button"
                                  onClick={() => void handleOpenDiffVsInitial(it.run_id!)}
                                  title="View Difference Report vs Initial v1 Run"
                                  className="inline-flex items-center gap-1 rounded bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-400/50 px-1.5 py-0.5 text-[10px] text-emerald-200 font-bold"
                                >
                                  <GitCompare className="w-3 h-3" /> Diff vs v1
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void onOpenPersistedRun(it.run_id!)}
                                className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 px-1.5 py-0.5 text-[10px] text-white font-bold"
                              >
                                <Eye className="w-3 h-3" /> Inspect
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {batches.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono">
                <span className="text-slate-400">Saved Batches:</span>
                {batches.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBatchId(b.id)}
                    className={`px-2 py-0.5 rounded border ${
                      displayedBatch.id === b.id
                        ? 'border-amber-400 text-amber-300 bg-amber-950/30'
                        : 'border-slate-800 text-slate-400'
                    }`}
                  >
                    {b.id}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* VERSION DIFFERENCE REPORT PANEL (vN vs Initial v1) */}
      {(diffLoading || diffError || activeDiff) && (
        <div className="rounded-2xl border border-emerald-400/50 bg-slate-900/90 p-5 space-y-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <GitCompare className="w-5 h-5 text-emerald-300" />
              <div>
                <h3 className="text-base font-extrabold text-white">
                  {activeDiff
                    ? `Version Difference Report — ${activeDiff.engagement_name} (v${activeDiff.current.version} vs Initial v${activeDiff.baseline.version})`
                    : 'Loading Version Difference Report…'}
                </h3>
                {activeDiff && (
                  <p className="text-xs text-slate-300">{activeDiff.summary_narrative}</p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {activeDiff && (
                <>
                  <a
                    href={`/api/history/runs/${encodeURIComponent(activeDiff.current.id)}/export.json`}
                    download
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/50 bg-cyan-950/40 px-2.5 py-1 text-[11px] font-bold text-cyan-200"
                  >
                    <FileCode2 className="w-3.5 h-3.5" /> v{activeDiff.current.version} JSON
                  </a>
                  <a
                    href={`/api/runs/${encodeURIComponent(activeDiff.current.id)}/signoff-report.pdf`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-950/40 px-2.5 py-1 text-[11px] font-bold text-amber-200"
                  >
                    <FileText className="w-3.5 h-3.5" /> v{activeDiff.current.version} PDF
                  </a>
                  <button
                    type="button"
                    onClick={() => handleDownloadDiffJson(activeDiff)}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-950/40 px-2.5 py-1 text-[11px] font-bold text-emerald-200"
                  >
                    <Download className="w-3.5 h-3.5" /> Diff JSON
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setActiveDiff(null);
                  setDiffError(null);
                }}
                className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {diffLoading && <div className="text-xs font-mono text-cyan-300">Computing diff vs initial v1 run…</div>}
          {diffError && <div className="text-xs font-mono text-rose-300">{diffError}</div>}

          {activeDiff && (
            <div className="space-y-4">
              {/* Side-by-Side KPI Cards */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 font-mono text-xs">
                <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                  <div className="text-[10px] uppercase text-slate-400">Verdict Change</div>
                  <div className="mt-1 font-bold text-amber-200">
                    v{activeDiff.baseline.version}: {activeDiff.baseline.verdict}
                  </div>
                  <div className="font-bold text-emerald-300">
                    v{activeDiff.current.version}: {activeDiff.current.verdict}
                  </div>
                  <div className="mt-1 text-[10px] text-slate-400">
                    {activeDiff.deltas.verdict_changed ? 'CHANGED' : 'UNCHANGED'}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                  <div className="text-[10px] uppercase text-slate-400">Confirmed Findings</div>
                  <div className="mt-1 text-lg font-extrabold text-white">
                    {activeDiff.baseline.confirmed_findings} → {activeDiff.current.confirmed_findings}
                  </div>
                  <div
                    className={`text-[10px] font-bold ${
                      activeDiff.deltas.confirmed_findings_delta <= 0
                        ? 'text-emerald-300'
                        : 'text-rose-300'
                    }`}
                  >
                    Δ {activeDiff.deltas.confirmed_findings_delta >= 0 ? '+' : ''}
                    {activeDiff.deltas.confirmed_findings_delta} ({activeDiff.resolved_findings.length} resolved,{' '}
                    {activeDiff.new_findings.length} new)
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                  <div className="text-[10px] uppercase text-slate-400">FS Errors</div>
                  <div className="mt-1 text-lg font-extrabold text-amber-300">
                    {activeDiff.baseline.fs_errors} → {activeDiff.current.fs_errors}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Δ {activeDiff.deltas.fs_errors_delta >= 0 ? '+' : ''}
                    {activeDiff.deltas.fs_errors_delta}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                  <div className="text-[10px] uppercase text-slate-400">Tokens &amp; Efficiency</div>
                  <div className="mt-1 text-sm font-extrabold text-cyan-200">
                    {activeDiff.baseline.tokens.toLocaleString()} → {activeDiff.current.tokens.toLocaleString()}
                  </div>
                  <div
                    className={`text-[10px] font-bold ${
                      activeDiff.deltas.tokens_saved_pct > 0 ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {activeDiff.deltas.tokens_saved_pct > 0
                      ? `${activeDiff.deltas.tokens_saved_pct}% tokens saved`
                      : `Δ ${activeDiff.deltas.tokens_delta >= 0 ? '+' : ''}${activeDiff.deltas.tokens_delta.toLocaleString()} tok`}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                  <div className="text-[10px] uppercase text-slate-400">Est. Cost / Time</div>
                  <div className="mt-1 text-sm font-extrabold text-white">
                    €{activeDiff.baseline.cost_eur.toFixed(4)} → €{activeDiff.current.cost_eur.toFixed(4)}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {(activeDiff.baseline.duration_ms / 1000).toFixed(1)}s →{' '}
                    {(activeDiff.current.duration_ms / 1000).toFixed(1)}s
                  </div>
                </div>
              </div>

              {/* Active Re-Run Controls Metadata */}
              {(activeDiff.current.focus_errors_only ||
                activeDiff.current.disabled_worker_roles.length > 0 ||
                activeDiff.instruction_version_changes.length > 0) && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-[11px] font-mono">
                  {activeDiff.current.focus_errors_only && (
                    <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-emerald-300 font-bold">
                      Focused on Previous Errors Only
                    </span>
                  )}
                  {activeDiff.current.disabled_worker_roles.length > 0 && (
                    <span className="text-rose-200">
                      Switched OFF ({activeDiff.current.disabled_worker_roles.length}):{' '}
                      {activeDiff.current.disabled_worker_roles.join(', ')}
                    </span>
                  )}
                  {activeDiff.instruction_version_changes.length > 0 && (
                    <span className="text-amber-200">
                      Instruction Updates:{' '}
                      {activeDiff.instruction_version_changes
                        .map((c) => `${c.role} (${c.baseline_version}→${c.current_version})`)
                        .join('; ')}
                    </span>
                  )}
                </div>
              )}

              {/* Findings Delta Lists */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/15 p-3 space-y-2">
                  <div className="font-bold text-emerald-300">
                    Resolved / Not Re-Flagged ({activeDiff.resolved_findings.length})
                  </div>
                  {activeDiff.resolved_findings.length === 0 ? (
                    <div className="text-[11px] text-slate-500">None resolved vs v{activeDiff.baseline.version}.</div>
                  ) : (
                    <ul className="space-y-1.5 max-h-44 overflow-y-auto">
                      {activeDiff.resolved_findings.map((f) => (
                        <li key={f.id} className="rounded bg-slate-950/80 p-2 border border-slate-800">
                          <div className="font-mono text-[10px] text-emerald-300">
                            {f.rule_id} · {f.worker_role} · €{f.amount.toLocaleString()}
                          </div>
                          <div className="text-[11px] text-slate-200">{f.title}</div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border border-rose-500/35 bg-rose-950/15 p-3 space-y-2">
                  <div className="font-bold text-rose-300">
                    New Findings in v{activeDiff.current.version} ({activeDiff.new_findings.length})
                  </div>
                  {activeDiff.new_findings.length === 0 ? (
                    <div className="text-[11px] text-slate-500">No new findings vs v{activeDiff.baseline.version}.</div>
                  ) : (
                    <ul className="space-y-1.5 max-h-44 overflow-y-auto">
                      {activeDiff.new_findings.map((f) => (
                        <li key={f.id} className="rounded bg-slate-950/80 p-2 border border-slate-800">
                          <div className="font-mono text-[10px] text-rose-300">
                            {f.rule_id} · {f.worker_role} · €{f.amount.toLocaleString()}
                          </div>
                          <div className="text-[11px] text-slate-200">{f.title}</div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3 space-y-2">
                  <div className="font-bold text-slate-200">
                    Persisting Findings ({activeDiff.persisting_findings.length})
                  </div>
                  {activeDiff.persisting_findings.length === 0 ? (
                    <div className="text-[11px] text-slate-500">No persisting findings.</div>
                  ) : (
                    <ul className="space-y-1.5 max-h-44 overflow-y-auto">
                      {activeDiff.persisting_findings.map((f) => (
                        <li key={f.id} className="rounded bg-slate-900/90 p-2 border border-slate-800">
                          <div className="font-mono text-[10px] text-amber-300">
                            {f.rule_id} · {f.worker_role} · €{f.amount.toLocaleString()}
                          </div>
                          <div className="text-[11px] text-slate-300">{f.title}</div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PART B: PERSISTENT RUN HISTORY, VERSIONING & SIDE-BY-SIDE COMPARE */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="text-base font-extrabold text-white">
                Persisted Project Version History ({runs.length} Saved Runs — Survives Reload &amp; Restart)
              </h2>
              <p className="text-xs text-slate-400">
                Every version (v1, v2, v3…) provides direct JSON export, Sign-Off Report PDF, Difference Report vs v1,
                and 1-click Re-Run with your selected error focus / bot toggles.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                className="bg-transparent font-mono text-[11px] text-white outline-none"
              >
                <option value="ALL">All Projects ({runs.length})</option>
                {projectKeys.map((pk) => (
                  <option key={pk} value={pk}>
                    {pk} ({runs.filter((r) => (r.project_key || r.testset_id || r.engagement_name) === pk).length} ver)
                  </option>
                ))}
              </select>
            </div>

            <select
              value={compareAId}
              onChange={(e) => setCompareAId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white max-w-[180px]"
            >
              <option value="">Run A…</option>
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  v{r.project_version} {r.testset_id ?? r.engagement_name} ({r.id.slice(-6)})
                </option>
              ))}
            </select>
            <select
              value={compareBId}
              onChange={(e) => setCompareBId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white max-w-[180px]"
            >
              <option value="">Run B…</option>
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  v{r.project_version} {r.testset_id ?? r.engagement_name} ({r.id.slice(-6)})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!compareAId || !compareBId}
              onClick={() => void handleCompare()}
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 border border-cyan-400/50 hover:bg-cyan-500/30 px-3 py-1.5 text-xs font-bold text-cyan-200 disabled:opacity-40"
            >
              <GitCompare className="w-3.5 h-3.5" /> Compare Runs
            </button>
          </div>
        </div>

        {/* Side-by-Side Comparison Card */}
        {compareA && compareB && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-xl border border-cyan-500/40 bg-cyan-950/20 p-3.5 text-xs font-mono">
            {[
              { label: 'Run A', r: compareA },
              { label: 'Run B', r: compareB },
            ].map(({ label, r }) => (
              <div key={label} className="rounded-lg border border-slate-800 bg-slate-950/85 p-3 space-y-1">
                <div className="text-amber-300 font-bold">
                  {label}: v{r.project_version ?? 1} · {r.id} ({r.engagement?.name})
                </div>
                <div>Mode: {r.mode} · Verdict: <strong className="text-emerald-300">{r.control_assessment?.overall_verdict}</strong></div>
                <div>Confirmed Findings: {r.coordinator_report?.confirmed_finding_ids.length ?? 0} · FS Errors: {r.fs_health_report?.fs_errors_count ?? 0}</div>
                <div>Fraud Rating: {r.fraud_consideration_report?.susceptibility_rating ?? '—'}</div>
                <div>Tokens: {r.totals.totalTokens.toLocaleString()} · Cost: €{r.totals.estimatedCostEur.toFixed(5)} · Calls: {r.totals.apiCalls}</div>
                <div>
                  Errors-Only: {r.rerun_focus_errors_only ? 'YES' : 'NO'} · Disabled Bots:{' '}
                  {r.disabled_worker_roles?.length ? r.disabled_worker_roles.join(', ') : 'None'}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="overflow-x-auto max-h-[420px] overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/75">
          <table className="w-full text-left text-[11px] font-mono">
            <thead className="bg-slate-900 sticky top-0 text-[9.5px] uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="p-2.5">Ver / Run ID</th>
                <th className="p-2.5">Project / Engagement</th>
                <th className="p-2.5">Scope / Mode</th>
                <th className="p-2.5">Verdict</th>
                <th className="p-2.5 text-right">Findings / FS</th>
                <th className="p-2.5 text-right">Tokens / €</th>
                <th className="p-2.5">Sign-Off</th>
                <th className="p-2.5 text-right">JSON · Report PDF · Diff · Re-Run</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredRuns.map((r) => (
                <tr key={r.id} className="hover:bg-slate-900/50">
                  <td className="p-2.5">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-amber-400/20 border border-amber-400/40 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                        v{r.project_version}
                      </span>
                      <span className="text-cyan-300 font-bold">{r.id}</span>
                    </div>
                    <div className="text-[9.5px] text-slate-500 mt-0.5">
                      {new Date(r.started_at).toLocaleString()}
                    </div>
                  </td>
                  <td className="p-2.5 font-sans text-white font-medium">
                    <div>{r.engagement_name}</div>
                    <div className="font-mono text-[9.5px] text-slate-500">{r.project_key}</div>
                  </td>
                  <td className="p-2.5 space-y-0.5">
                    <div>
                      <span
                        className={
                          r.mode === 'live_gemini' ? 'text-emerald-300 font-bold' : 'text-amber-300'
                        }
                      >
                        {r.mode === 'live_gemini' ? 'LIVE' : 'FALLBACK'}
                      </span>
                    </div>
                    {r.rerun_focus_errors_only && (
                      <div className="text-[9.5px] text-emerald-300">Errors Only</div>
                    )}
                    {r.disabled_worker_roles.length > 0 && (
                      <div
                        className="text-[9.5px] text-rose-300"
                        title={`Switched off: ${r.disabled_worker_roles.join(', ')}`}
                      >
                        {r.disabled_worker_roles.length} bots OFF
                      </div>
                    )}
                  </td>
                  <td className="p-2.5 text-amber-200 font-bold">{r.verdict}</td>
                  <td className="p-2.5 text-right text-slate-200">
                    {r.findings_count} / <span className="text-amber-300">{r.fs_errors} FS</span>
                  </td>
                  <td className="p-2.5 text-right text-slate-200">
                    {r.tokens.toLocaleString()} / €{r.cost_eur.toFixed(4)}
                  </td>
                  <td className="p-2.5">
                    {r.signed ? (
                      <span className="text-emerald-300 font-bold">SIGNED</span>
                    ) : (
                      <span className="text-slate-500">PENDING</span>
                    )}
                  </td>
                  <td className="p-2.5 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1">
                      <a
                        href={`/api/history/runs/${encodeURIComponent(r.id)}/export.json`}
                        download
                        title={`Download full JSON for v${r.project_version}`}
                        className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-cyan-950 border border-cyan-500/40 px-2 py-1 text-[10px] text-cyan-200 font-bold"
                      >
                        <FileCode2 className="w-3 h-3" /> JSON
                      </a>
                      <a
                        href={`/api/runs/${encodeURIComponent(r.id)}/signoff-report.pdf`}
                        target="_blank"
                        rel="noreferrer"
                        title={`Open formal Sign-Off Report PDF for v${r.project_version}`}
                        className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-amber-950 border border-amber-400/40 px-2 py-1 text-[10px] text-amber-200 font-bold"
                      >
                        <FileText className="w-3 h-3" /> PDF
                      </a>
                      {r.project_version > 1 && (
                        <button
                          type="button"
                          onClick={() => void handleOpenDiffVsInitial(r.id)}
                          title="Compare this version against initial v1 run"
                          className="inline-flex items-center gap-1 rounded bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-400/50 px-2 py-1 text-[10px] text-emerald-200 font-bold"
                        >
                          <GitCompare className="w-3 h-3" /> Diff vs v1
                        </button>
                      )}
                      {r.testset_id && (
                        <button
                          type="button"
                          disabled={busy || activeBatch?.status === 'running'}
                          onClick={() => void handleQuickRerunSet(r.testset_id!)}
                          title={`Re-run ${r.testset_id} as v${(projectLatestVersion.get(r.project_key) ?? r.project_version) + 1} with current Errors-Only & Bot toggles`}
                          className="inline-flex items-center gap-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 px-2 py-1 text-[10px] text-amber-200 font-bold disabled:opacity-40"
                        >
                          <RefreshCw className="w-3 h-3" /> v{(projectLatestVersion.get(r.project_key) ?? r.project_version) + 1}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void onOpenPersistedRun(r.id)}
                        className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-[10px] text-white font-bold"
                      >
                        <Eye className="w-3 h-3" /> Open
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
