import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Database,
  FileCode2,
  FileText,
  HardDrive,
  KeyRound,
  Lock,
  Plug,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Sliders,
  UploadCloud,
  Wrench,
} from 'lucide-react';
import { APP_RELEASE_CHANGELOG, AVAILABLE_MODELS, FORSE_APP_VERSION, createDefaultRegistry } from '@shared/registry';
import type { AppSettings, BotAssignment, ErpConnector, ErpQueryLog } from '@shared/schemas';
import { ProvidersVaultPanel } from './ProvidersVaultPanel';
import { IdealSystemSettingsPanel } from './IdealSystemSettingsPanel';
import { AuditMethodologyPanel } from './AuditMethodologyPanel';
import {
  DEFAULT_TEST_ELEMENT_FLAGS,
  TEST_ELEMENT_CATALOG,
  TestOnlyBlock,
  type TestElementKey,
  type TestElementsVisibilityConfig,
} from './TestOnlyBlock';

export type SettingsTabId =
  | 'providers'
  | 'models'
  | 'runtime'
  | 'methodology'
  | 'cycles'
  | 'integrations'
  | 'storage'
  | 'developer';

interface Props {
  initialTab?: SettingsTabId;
  settings: AppSettings;
  assignments: BotAssignment[];
  sessionsCount: number;
  onSaveSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onProviderStatusChange: (ok: boolean, prov?: 'google-gemini' | 'agy-cli') => void;
  onOpenBatchBenchmark: () => void;
  onOpenReviewImprover: () => void;
  onDemoResetDone: () => Promise<void>;
}

const TABS: Array<{ id: SettingsTabId; label: string; scope: string; icon: React.ReactNode }> = [
  { id: 'providers', label: 'Providers & Keys', scope: 'Applies to: whole app', icon: <KeyRound className="w-3.5 h-3.5" /> },
  { id: 'models', label: 'Models & Bots', scope: 'Applies to: next run', icon: <Bot className="w-3.5 h-3.5" /> },
  { id: 'runtime', label: 'Runtime', scope: 'Applies to: next run', icon: <Sliders className="w-3.5 h-3.5" /> },
  { id: 'methodology', label: 'Audit Methodology', scope: 'Applies to: whole app / pinned per engagement', icon: <FileText className="w-3.5 h-3.5" /> },
  { id: 'cycles', label: 'Cycles & Instructions', scope: 'Applies to: whole app / future engagements', icon: <Cpu className="w-3.5 h-3.5" /> },
  { id: 'integrations', label: 'Integrations (ERP)', scope: 'Applies to: whole app', icon: <Plug className="w-3.5 h-3.5" /> },
  { id: 'storage', label: 'Data & Storage', scope: 'Applies to: whole app', icon: <HardDrive className="w-3.5 h-3.5" /> },
  { id: 'developer', label: 'Developer / Admin', scope: 'Applies to: whole app (test / admin)', icon: <Wrench className="w-3.5 h-3.5" /> },
];

export const SettingsView: React.FC<Props> = ({
  initialTab = 'providers',
  settings,
  assignments,
  sessionsCount,
  onSaveSettings,
  onProviderStatusChange,
  onOpenBatchBenchmark,
  onOpenReviewImprover,
  onDemoResetDone,
}) => {
  const [tab, setTab] = useState<SettingsTabId>(initialTab);
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [roleDraft, setRoleDraft] = useState<BotAssignment[]>(assignments);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [roleSearch, setRoleSearch] = useState('');

  // Integrations (ERP) state
  const [connectors, setConnectors] = useState<ErpConnector[]>([]);
  const [queryLog, setQueryLog] = useState<ErpQueryLog[]>([]);
  const [selectedErpId, setSelectedErpId] = useState('exact-online');
  const [erpBusy, setErpBusy] = useState(false);

  // Cycles & Instructions state
  const [improverInfo, setImproverInfo] = useState<{ proposalsCount: number; versionsCount: number }>({
    proposalsCount: 0,
    versionsCount: 0,
  });
  const [uploadInstrMsg, setUploadInstrMsg] = useState<string | null>(null);
  const instrFileRef = useRef<HTMLInputElement | null>(null);

  // Developer Reset state
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setDraft(settings);
    setRoleDraft(assignments);
    setDirty(false);
  }, [settings, assignments]);

  useEffect(() => {
    void (async () => {
      const [eRes, iRes] = await Promise.all([fetch('/api/erp/connectors'), fetch('/api/improver')]);
      if (eRes.ok) {
        const d = await eRes.json();
        setConnectors(d.connectors ?? []);
        setQueryLog(d.query_log ?? []);
      }
      if (iRes.ok) {
        const d = await iRes.json();
        setImproverInfo({
          proposalsCount: (d.proposals ?? []).filter((p: any) => p.status === 'ready_for_human').length,
          versionsCount: Object.keys(d.version_history ?? {}).length,
        });
      }
    })();
  }, []);

  const activeTabMeta = TABS.find((t) => t.id === tab) ?? TABS[0];

  const handleSave = async () => {
    setSaving(true);
    setSaveMsg(null);
    try {
      const roleOverrides: AppSettings['role_overrides'] = {};
      for (const a of roleDraft) {
        roleOverrides[a.role] = {
          model: a.model,
          provider: a.provider,
          temperature: Number(Math.min(1, Math.max(0, a.temperature)).toFixed(2)),
        };
      }
      await onSaveSettings({
        ...draft,
        role_overrides: roleOverrides,
      });
      setDirty(false);
      setSaveMsg(`Saved ${activeTabMeta.label} (${activeTabMeta.scope}).`);
    } finally {
      setSaving(false);
    }
  };

  const handleResetModels = () => {
    setRoleDraft(createDefaultRegistry());
    setDirty(true);
    setSaveMsg('Reset bot registry to defaults — click Save Changes to apply to next run.');
  };

  const handleUploadInstructionFile = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/instructions/upload', { method: 'POST', body: fd });
    const data = await res.json();
    if (res.ok) {
      setUploadInstrMsg(`Uploaded app-wide instruction file: ${data.path}`);
    } else {
      setUploadInstrMsg(`Upload failed: ${data.error}`);
    }
  };

  const selectedErp = connectors.find((c) => c.id === selectedErpId) ?? connectors[0] ?? null;

  const handleErpAction = async (kind: 'scope' | 'test' | 'revoke') => {
    if (!selectedErp) return;
    setErpBusy(true);
    try {
      const url = `/api/erp/connectors/${selectedErp.id}/${kind}`;
      const body =
        kind === 'scope'
          ? { approve_scope: true, approved_by: 'Simon' }
          : { actor: 'Simon' };
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const d = await res.json();
        setConnectors(d.connectors ?? []);
        setQueryLog(d.query_log ?? []);
      }
    } finally {
      setErpBusy(false);
    }
  };

  const handleResetDemoData = async () => {
    if (resetConfirmText.trim() !== 'RESET') return;
    setResetBusy(true);
    try {
      const res = await fetch('/api/admin/reset-demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'RESET' }),
      });
      if (res.ok) {
        setResetConfirmText('');
        await onDemoResetDone();
        setSaveMsg('Demo run history cleared (typed RESET confirmed).');
      }
    } finally {
      setResetBusy(false);
    }
  };

  const filteredRoles = roleDraft.filter(
    (a) =>
      !roleSearch.trim() ||
      `${a.displayName} ${a.role} ${a.bandMandate} ${a.model}`.toLowerCase().includes(roleSearch.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      {/* HEADER + 7 TAB BAR */}
      <div className="rounded-2xl border border-amber-400/35 bg-slate-900/75 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-extrabold text-white">App-Wide Settings (Single Source of Truth)</h1>
            <p className="text-xs text-slate-400">
              All app-wide controls live here — zero engagement-specific fields. Changes automatically propagate across War Room, Jobs, and future runs.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-cyan-500/40 bg-cyan-950/40 px-2.5 py-1 font-mono text-[10px] font-bold text-cyan-200">
              {activeTabMeta.scope}
            </span>
            {dirty && (
              <span className="rounded-full border border-amber-400/60 bg-amber-950/50 px-2.5 py-1 font-mono text-[10px] font-bold text-amber-200">
                Unsaved changes
              </span>
            )}
            {tab !== 'providers' && tab !== 'integrations' && (
              <button
                type="button"
                disabled={saving || !dirty}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 disabled:opacity-45"
              >
                <Save className="w-3.5 h-3.5" /> {saving ? 'Saving…' : 'Save Changes'}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 border-t border-slate-800 pt-3">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                tab === t.id
                  ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                  : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {saveMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-4 py-2 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{saveMsg}</span>
        </div>
      )}

      {/* TAB 1: PROVIDERS & KEYS */}
      {tab === 'providers' && (
        <ProvidersVaultPanel
          onStatusChange={onProviderStatusChange}
          testConfig={{
            show_test_elements: settings.show_test_elements === true,
            test_element_flags: settings.test_element_flags as TestElementsVisibilityConfig['test_element_flags'],
          }}
        />
      )}

      {/* TAB 2: MODELS & BOTS (SINGLE SOURCE OF TRUTH) */}
      {tab === 'models' && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-extrabold text-white">
                Bot Role Registry ({roleDraft.length} Roles) — Single Source of Truth
              </h2>
              <p className="text-xs text-slate-400">
                Applies to: next run · Tools &gt; Bot Roles links here and never duplicates editable model/temperature controls.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={roleSearch}
                onChange={(e) => setRoleSearch(e.target.value)}
                placeholder="Filter bot role…"
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleResetModels}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 hover:border-amber-400 px-2.5 py-1 text-xs text-slate-200"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[520px] overflow-y-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 sticky top-0 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="p-2.5">Bot Role &amp; Version</th>
                  <th className="p-2.5">Model / Provider</th>
                  <th className="p-2.5">Temperature (0.00 – 1.00)</th>
                  <th className="p-2.5">Guardrails</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredRoles.map((a) => (
                  <tr key={a.role} className="hover:bg-slate-800/30">
                    <td className="p-2.5">
                      <div className="font-bold text-white">
                        {a.displayName}{' '}
                        <span className="font-mono text-[10px] text-amber-300">{a.instructionVersion}</span>
                      </div>
                      <div className="font-mono text-[10px] text-cyan-300">{a.role} · {a.bandMandate}</div>
                    </td>
                    <td className="p-2.5">
                      <select
                        value={a.model}
                        onChange={(e) => {
                          const found = AVAILABLE_MODELS.find((m) => m.model === e.target.value);
                          setRoleDraft((prev) =>
                            prev.map((x) =>
                              x.role === a.role
                                ? { ...x, model: e.target.value, provider: found?.provider ?? 'google-gemini' }
                                : x,
                            ),
                          );
                          setDirty(true);
                        }}
                        className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                      >
                        {AVAILABLE_MODELS.map((m) => (
                          <option key={m.model} value={m.model}>
                            {m.model} ({m.provider})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-2.5">
                      <input
                        type="number"
                        min={0}
                        max={1}
                        step={0.05}
                        value={Number(a.temperature.toFixed(2))}
                        onChange={(e) => {
                          const v = Math.min(1, Math.max(0, Number(e.target.value) || 0));
                          const clean = Math.round(v * 100) / 100;
                          setRoleDraft((prev) =>
                            prev.map((x) => (x.role === a.role ? { ...x, temperature: clean } : x)),
                          );
                          setDirty(true);
                        }}
                        className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                      />
                    </td>
                    <td className="p-2.5 font-mono text-[10px]">
                      <span className="inline-flex items-center gap-1 rounded bg-rose-950/60 border border-rose-500/35 px-1.5 py-0.5 text-rose-300">
                        <Lock className="w-2.5 h-2.5" /> GroundTruth: NO
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: RUNTIME (SINGLE SOURCE OF TRUTH) */}
      {tab === 'runtime' && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4 text-xs">
          <h2 className="text-sm font-extrabold text-white">Runtime Execution Defaults (Applies to: next run)</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-2.5">
              <div className="font-mono text-[10px] uppercase text-amber-300 font-bold">Default Runtime Mode</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDraft((d) => ({ ...d, default_mode: 'live_gemini' }));
                    setDirty(true);
                  }}
                  className={`py-2 rounded-lg font-bold border ${
                    draft.default_mode === 'live_gemini'
                      ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                  }`}
                >
                  Live Gemini API (Server Vault)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraft((d) => ({ ...d, default_mode: 'recorded_fallback' }));
                    setDirty(true);
                  }}
                  className={`py-2 rounded-lg font-bold border ${
                    draft.default_mode === 'recorded_fallback'
                      ? 'bg-amber-400 border-amber-300 text-slate-950'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                  }`}
                >
                  Recorded Fallback (Not Live)
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Header status badge reflects this setting directly (click the badge anywhere to return here).
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-3">
              <div className="flex flex-wrap gap-4">
                <div>
                  <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">
                    Rate-Limit Pacing (ms between live batches)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    step={50}
                    value={draft.rate_limit_pacing_ms}
                    onChange={(e) => {
                      setDraft((d) => ({ ...d, rate_limit_pacing_ms: Math.max(0, Number(e.target.value) || 0) }));
                      setDirty(true);
                    }}
                    className="w-36 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">
                    Max Parallel Batch Cap (default 3)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={draft.max_parallel_batch ?? 3}
                    onChange={(e) => {
                      setDraft((d) => ({ ...d, max_parallel_batch: Math.min(10, Math.max(1, Number(e.target.value) || 1)) }));
                      setDirty(true);
                    }}
                    className="w-24 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">
                    Demo Run Cap (live runs/session)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={draft.demo_run_cap ?? 5}
                    onChange={(e) => {
                      setDraft((d) => ({ ...d, demo_run_cap: Math.min(50, Math.max(1, Number(e.target.value) || 5)) }));
                      setDirty(true);
                    }}
                    className="w-24 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-white"
                  />
                </div>
              </div>
              <div className="rounded-lg border border-cyan-500/35 bg-cyan-950/20 p-2.5 text-[11px] text-cyan-100">
                <strong>Judge Budget Estimate (gemini-3.5-flash-lite):</strong> ~22,000–26,000 tokens/run · ~€0.0036–€0.0044/run · ~15–25s/run · 6-key vault pool rotates automatically on HTTP 429.
              </div>
              <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.track_tokens_cost}
                  onChange={(e) => {
                    setDraft((d) => ({ ...d, track_tokens_cost: e.target.checked }));
                    setDirty(true);
                  }}
                />
                Track single-source token &amp; EUR cost telemetry
              </label>
              <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.show_progress_bar}
                  onChange={(e) => {
                    setDraft((d) => ({ ...d, show_progress_bar: e.target.checked }));
                    setDirty(true);
                  }}
                />
                Show live progress bar in War Room center table
              </label>
              <label className="flex items-center gap-2 text-amber-200 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="setting-display-landing-scroll"
                  checked={Boolean(draft.display_landing_scroll_animation)}
                  onChange={(e) => {
                    setDraft((d) => ({ ...d, display_landing_scroll_animation: e.target.checked }));
                    setDirty(true);
                  }}
                />
                Display landing scroll animation at startup
              </label>
              <label className="flex items-center gap-2 text-cyan-200 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="setting-use-live-warroom"
                  checked={draft.use_live_warroom !== false}
                  onChange={(e) => {
                    setDraft((d) => ({ ...d, use_live_warroom: e.target.checked }));
                    setDirty(true);
                  }}
                />
                Use live warroom
              </label>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CYCLES & INSTRUCTIONS + IDEAL SYSTEM + TYPOLOGY RISK PROFILES */}
      {tab === 'cycles' && (
        <div className="space-y-4">
          <IdealSystemSettingsPanel />
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-extrabold text-white">
                App-Wide Bot Instruction Files &amp; New Cycle Upload (`bot-instructions/`)
              </h2>
              <p className="text-xs text-slate-400">
                Applies to: whole app / future engagements · 24 versioned `.md` files + `FORSE-BOT-INSTRUCTIONS-FULL.md`.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href="/api/registry/export.json"
                download="BOT-INSTRUCTIONS.json"
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/50 bg-cyan-950/40 px-3 py-1.5 font-bold text-cyan-200"
              >
                <FileCode2 className="w-3.5 h-3.5" /> Export BOT-INSTRUCTIONS.json
              </a>
              <a
                href="/api/registry/export.md"
                download="BOT-INSTRUCTIONS.md"
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-950/40 px-3 py-1.5 font-bold text-amber-200"
              >
                <FileText className="w-3.5 h-3.5" /> Export BOT-INSTRUCTIONS.md
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-3">
              <div className="font-bold text-white">Upload New Cycle / Bot Instruction File (.md)</div>
              <p className="text-slate-400">
                Adds or updates a versioned instruction file inside `bot-instructions/` for future runs.
              </p>
              <input
                ref={instrFileRef}
                type="file"
                accept=".md,.txt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUploadInstructionFile(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => instrFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 px-4 py-2 font-extrabold text-slate-950"
              >
                <UploadCloud className="w-4 h-4" /> Upload Instruction (.md)
              </button>
              {uploadInstrMsg && <div className="text-emerald-300 font-mono text-[11px]">{uploadInstrMsg}</div>}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-3">
              <div className="font-bold text-white">Self-Improver Proposals &amp; Version Rollback</div>
              <p className="text-slate-300">
                Tracked versioned bots: <strong className="text-cyan-300">{improverInfo.versionsCount}</strong> ·
                Proposals awaiting human approval:{' '}
                <strong className="text-amber-300">{improverInfo.proposalsCount}</strong>
              </p>
              <button
                type="button"
                onClick={onOpenReviewImprover}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-950/40 hover:bg-amber-900/50 px-4 py-2 font-bold text-amber-200"
              >
                Open Tools &gt; Review &amp; Improver (Activate / Rollback) →
              </button>
            </div>
          </div>
        </div>
        </div>
      )}

      {/* TAB 4b: AUDIT METHODOLOGY (CANONICAL v4 20 CYCLES, 12x20 MATRIX, R01-R50) */}
      {tab === 'methodology' && <AuditMethodologyPanel />}

      {/* TAB 5: INTEGRATIONS (ERP — HONEST "Roadmap — not connected" LABELS) */}
      {tab === 'integrations' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h2 className="text-sm font-extrabold text-white">ERP Integrations ({connectors.length})</h2>
              <span className="rounded bg-amber-950/60 border border-amber-500/40 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                Roadmap — not connected
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[480px] overflow-y-auto">
              {connectors.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedErpId(c.id)}
                  className={`text-left rounded-xl border p-2.5 transition ${
                    selectedErp?.id === c.id
                      ? 'border-amber-400 bg-amber-950/25'
                      : 'border-slate-800 bg-slate-950/75 hover:border-slate-600'
                  }`}
                >
                  <div className="text-xs font-bold text-white">{c.name}</div>
                  <div className="text-[10px] text-slate-400">{c.vendor} · {c.region}</div>
                  <div className="mt-1 font-mono text-[9.5px] text-amber-300">Roadmap — not connected</div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            {selectedErp && (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-white">{selectedErp.name}</h3>
                    <div className="font-mono text-[10.5px] text-amber-300">Roadmap — not connected (Read-Only Stub)</div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-rose-950/60 border border-rose-500/40 font-mono text-[10px] text-rose-300">
                    Read-Only · No Write-Back
                  </span>
                </div>
                <p className="text-slate-300">
                  OAuth / API credentials will be stored server-side only once this connector moves from Roadmap to live. You can pre-approve read-only scope or test the sandbox stub below.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={erpBusy}
                    onClick={() => void handleErpAction('scope')}
                    className="rounded-lg border border-emerald-500/50 bg-emerald-950/40 px-3 py-1.5 font-bold text-emerald-200"
                  >
                    1. Approve Read-Only Scope
                  </button>
                  <button
                    type="button"
                    disabled={erpBusy}
                    onClick={() => void handleErpAction('test')}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1.5 font-extrabold text-slate-950"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> 2. Test Stub (Not Live)
                  </button>
                  <button
                    type="button"
                    disabled={erpBusy}
                    onClick={() => void handleErpAction('revoke')}
                    className="rounded-lg border border-rose-500/50 bg-rose-950/40 px-3 py-1.5 font-bold text-rose-200"
                  >
                    Revoke
                  </button>
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-2 text-xs">
              <div className="font-mono text-[10.5px] uppercase text-slate-300 font-bold">
                ERP Query &amp; Scope Audit Log ({queryLog.length})
              </div>
              {queryLog.length === 0 ? (
                <p className="text-slate-500">No connector queries logged yet.</p>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-1.5 font-mono text-[10.5px]">
                  {queryLog.map((q) => (
                    <div key={q.id} className="rounded-lg border border-slate-800 bg-slate-950 p-2">
                      <span className="text-amber-300 font-bold">{q.connector_id}</span> · {q.status.toUpperCase()} — {q.note}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: DATA & STORAGE */}
      {tab === 'storage' && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4 text-xs">
          <h2 className="text-sm font-extrabold text-white">Data, Retention &amp; Versioning Storage (Applies to: whole app)</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-3">
              <div className="font-mono text-[10px] uppercase text-cyan-300 font-bold">Run Database</div>
              <p className="text-slate-300">
                Active persisted data: <strong className="text-white">{sessionsCount} engagement sets</strong> (see Engagements header for total run records persisted) · Stored locally in{' '}
                <code className="text-amber-200">data/forse-history.json</code> + <code className="text-amber-200">data/engagements/</code>.
              </p>
              <div>
                <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">Retention Period (days)</label>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={draft.retention_days}
                  onChange={(e) => {
                    setDraft((d) => ({ ...d, retention_days: Number(e.target.value) || 365 }));
                    setDirty(true);
                  }}
                  className="w-32 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.auto_save_versions}
                  onChange={(e) => {
                    setDraft((d) => ({ ...d, auto_save_versions: e.target.checked }));
                    setDirty(true);
                  }}
                />
                Automatically version every re-run (v1 → v2 → v3…)
              </label>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-3">
              <div className="font-mono text-[10px] uppercase text-amber-300 font-bold">Audit Trail Export</div>
              <p className="text-slate-400">
                Export all recorded runs or download per-engagement bundles from the Engagements home table.
              </p>
              <a
                href="/api/history/runs"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/50 bg-cyan-950/40 px-3.5 py-2 font-bold text-cyan-200"
              >
                <Database className="w-4 h-4" /> View Persisted Run History JSON
              </a>
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: DEVELOPER / ADMIN (ISOLATED — NEVER IN ENGAGEMENT MENUS OR HEADER) */}
      {tab === 'developer' && (
        <div className="rounded-2xl border border-rose-500/35 bg-slate-900/75 p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <ShieldAlert className="w-5 h-5 text-rose-400" />
            <div>
              <h2 className="text-sm font-extrabold text-white">Developer / Admin Controls (Test &amp; Diagnostic Only)</h2>
              <p className="text-slate-400">
                Isolated strictly inside Settings &gt; Developer / Admin — never exposed inside engagement menus or the top header.
              </p>
            </div>
          </div>

          {/* P1.9 MASTER & PER-ELEMENT TEST-ONLY VISIBILITY CONTROLS (INSTANT, NO RESTART) */}
          <div className="rounded-xl border border-amber-400/50 bg-slate-950/90 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div>
                <div className="font-mono text-[10.5px] uppercase text-amber-300 font-extrabold">
                  Test-Only Elements Master Control (Instant — Zero Restart)
                </div>
                <p className="text-[11px] text-slate-400">
                  Turn OFF for judge / competition / public demo mode. Hides every hazard-bordered TEST ONLY element across all screens instantly without affecting product flows.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 rounded-xl border border-amber-400/60 bg-amber-400/15 px-3 py-1.5 cursor-pointer font-bold text-amber-200">
                <input
                  type="checkbox"
                  checked={settings.show_test_elements === true}
                  onChange={(e) => {
                    const nextVal = e.target.checked;
                    setDraft((d) => ({ ...d, show_test_elements: nextVal }));
                    void onSaveSettings({ show_test_elements: nextVal });
                    setSaveMsg(
                      nextVal
                        ? 'Test-only elements ENABLED (shown in hazard amber/black blocks).'
                        : 'Test-only elements HIDDEN globally (judge/demo mode active).',
                    );
                  }}
                />
                Show test-only elements ({settings.show_test_elements === true ? 'ON' : 'OFF'})
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {TEST_ELEMENT_CATALOG.map((item) => {
                const flags = {
                  ...DEFAULT_TEST_ELEMENT_FLAGS,
                  ...(settings.test_element_flags ?? {}),
                };
                const checked = settings.show_test_elements === true && flags[item.key] !== false;
                return (
                  <label
                    key={item.key}
                    className={`flex items-start gap-2 rounded-lg border p-2 text-[11px] cursor-pointer ${
                      settings.show_test_elements !== true
                        ? 'border-slate-800/60 bg-slate-950/40 opacity-50'
                        : 'border-slate-800 bg-slate-900/70'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={settings.show_test_elements !== true}
                      checked={checked}
                      onChange={(e) => {
                        const nextFlags: Record<string, boolean> = {
                          ...flags,
                          [item.key]: e.target.checked,
                        };
                        setDraft((d) => ({ ...d, test_element_flags: nextFlags }));
                        void onSaveSettings({ test_element_flags: nextFlags });
                      }}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="text-white">{item.label}</strong>{' '}
                      <span className="font-mono text-[9.5px] text-cyan-300">({item.screen})</span>
                      <div className="text-[10.5px] text-slate-400">{item.description}</div>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <TestOnlyBlock
              config={{
                show_test_elements: settings.show_test_elements === true,
                test_element_flags: settings.test_element_flags as Partial<Record<TestElementKey, boolean>>,
              }}
              elementKey="fault_injection_toggle"
              label="Fault Injection & Diagnostic Toggles"
            >
              <div className="space-y-3">
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.inject_uncited_test}
                    onChange={(e) => {
                      setDraft((d) => ({ ...d, inject_uncited_test: e.target.checked }));
                      setDirty(true);
                    }}
                  />
                  <span>
                    <strong className="text-rose-300">TEST ONLY — never enable for competition/demo runs:</strong> Inject uncited-finding test claim (defaults OFF for new runs; War Room banner always reflects each run&apos;s recorded flag)
                  </span>
                </label>
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.simulate_double_split}
                    onChange={(e) => {
                      setDraft((d) => ({ ...d, simulate_double_split: e.target.checked }));
                      setDirty(true);
                    }}
                  />
                  Simulate Leader / Confirmation double-split Human Escalation stop
                </label>
                <div className="flex flex-wrap gap-2 pt-1">
                  <TestOnlyBlock
                    config={{
                      show_test_elements: settings.show_test_elements === true,
                      test_element_flags: settings.test_element_flags as Partial<Record<TestElementKey, boolean>>,
                    }}
                    elementKey="fault_injection_toggle"
                    inline
                  >
                    <button
                      type="button"
                      onClick={async () => {
                        setSaveMsg('Rate limited — retrying in 2s (simulated HTTP 429 test)…');
                        const r = await fetch('/api/admin/test-429-recovery', { method: 'POST' });
                        const d = await r.json();
                        if (r.ok) {
                          setSaveMsg(
                            `429 Recovery Test PASSED: ${(d.timeline ?? []).map((t: any) => t.step).join(' → ')}`,
                          );
                        } else {
                          setSaveMsg(`429 Test Error: ${d.error || 'failed'}`);
                        }
                      }}
                      className="rounded-lg bg-amber-950/60 hover:bg-amber-900/60 px-2.5 py-1 font-bold text-amber-200"
                    >
                      Simulate 429 Rate-Limit Recovery
                    </button>
                  </TestOnlyBlock>
                  <TestOnlyBlock
                    config={{
                      show_test_elements: settings.show_test_elements === true,
                      test_element_flags: settings.test_element_flags as Partial<Record<TestElementKey, boolean>>,
                    }}
                    elementKey="benchmark_scorecards"
                    inline
                  >
                    <button
                      type="button"
                      onClick={onOpenBatchBenchmark}
                      className="rounded-lg bg-amber-950/60 px-2.5 py-1 font-bold text-amber-200 hover:bg-amber-900/60"
                    >
                      Open Tools &gt; Benchmark Scorecards →
                    </button>
                  </TestOnlyBlock>
                  <TestOnlyBlock
                    config={{
                      show_test_elements: settings.show_test_elements === true,
                      test_element_flags: settings.test_element_flags as Partial<Record<TestElementKey, boolean>>,
                    }}
                    elementKey="corpus_import"
                    inline
                  >
                    <button
                      type="button"
                      onClick={async () => {
                        setSaveMsg('Importing 16-case test corpus as ordinary engagements (stripping ground-truth files)…');
                        const r = await fetch('/api/admin/import-16-corpus', { method: 'POST' });
                        const d = await r.json();
                        if (r.ok) {
                          setSaveMsg(`Imported ${d.imported_count} test-case engagements into Engagements (ground-truth & README files stripped).`);
                          await onDemoResetDone();
                        } else {
                          setSaveMsg(`Corpus import error: ${d.error || 'failed'}`);
                        }
                      }}
                      className="rounded-lg bg-cyan-950/60 hover:bg-cyan-900/60 px-2.5 py-1 font-bold text-cyan-200"
                    >
                      Import 16-Case Test Corpus
                    </button>
                  </TestOnlyBlock>
                </div>
              </div>
            </TestOnlyBlock>

            <TestOnlyBlock
              config={{
                show_test_elements: settings.show_test_elements === true,
                test_element_flags: settings.test_element_flags as Partial<Record<TestElementKey, boolean>>,
              }}
              elementKey="demo_reset"
              label="Danger Zone — Reset Demo Run History"
            >
              <div className="space-y-3">
                <p className="text-slate-300">
                  Irreversibly clears recorded demo runs and batch logs. Type <code className="text-rose-300 font-bold">RESET</code> below to confirm.
                </p>
                <div className="flex items-center gap-2">
                  <input
                    value={resetConfirmText}
                    onChange={(e) => setResetConfirmText(e.target.value)}
                    placeholder='Type "RESET" to confirm'
                    className="rounded-lg border border-rose-500/40 bg-slate-950 px-3 py-1.5 font-mono text-white"
                  />
                  <button
                    type="button"
                    disabled={resetBusy || resetConfirmText.trim() !== 'RESET'}
                    onClick={() => void handleResetDemoData()}
                    className="rounded-lg bg-rose-600 hover:bg-rose-500 px-3.5 py-1.5 font-extrabold text-white disabled:opacity-40"
                  >
                    {resetBusy ? 'Resetting…' : 'Reset Demo Data'}
                  </button>
                </div>
              </div>
            </TestOnlyBlock>
          </div>

          {/* RELEASE CHANGELOG (VERSION NUMBERING RULE: v1.1.68 baseline -> v1.2.0) */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-[10px] uppercase text-amber-300 font-bold">
                Changelog (Current: {FORSE_APP_VERSION} · Baseline: v1.1.68)
              </div>
              <span className="font-mono text-[10px] text-slate-400">
                Rule: tweak → 3rd num · functionality → 2nd num · major → Simon only
              </span>
            </div>
            <div className="space-y-2">
              {APP_RELEASE_CHANGELOG.map((entry) => (
                <div key={entry.version} className="rounded-lg border border-slate-800 bg-slate-900/75 p-3 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span className="font-extrabold text-amber-300">{entry.version}</span>
                    <span className="text-slate-400">{entry.date}</span>
                    <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9.5px] uppercase text-cyan-200">
                      {entry.type}
                    </span>
                  </div>
                  <p className="text-slate-200 text-[11.5px]">{entry.summary}</p>
                  <div className="font-mono text-[10px] text-slate-400">
                    Files ({entry.files_changed.length}): {entry.files_changed.slice(0, 6).join(', ')}
                    {entry.files_changed.length > 6 ? ` +${entry.files_changed.length - 6} more` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
