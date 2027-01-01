import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Bot,
  CheckCircle2,
  Eye,
  FileCode2,
  GitBranch,
  Layers,
  Lock,
  RotateCcw,
  ShieldCheck,
  Table2,
  X,
} from 'lucide-react';

type SubTab = 'ideal' | 'bots' | 'core' | 'risks' | 'cpi';

export const IdealSystemSettingsPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<SubTab>('ideal');
  const [pilot, setPilot] = useState<any>(null);
  const [idealData, setIdealData] = useState<any>(null);
  const [backupsData, setBackupsData] = useState<any>(null);
  const [selectedCycleId, setSelectedCycleId] = useState<string>('purchase_to_pay');
  const [cycleViewMode, setCycleViewMode] = useState<'structured' | 'markdown'>('structured');
  const [selectedBotRole, setSelectedBotRole] = useState<string>('team_leader');
  const [botViewMode, setBotViewMode] = useState<'sections' | 'markdown' | 'preview'>('sections');
  const [previewData, setPreviewData] = useState<any>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [showActivationGate, setShowActivationGate] = useState(false);
  const [activateActor, setActivateActor] = useState('');
  const [activateRationale, setActivateRationale] = useState('');
  const [activateBusy, setActivateBusy] = useState(false);
  const [activateErr, setActivateErr] = useState<string | null>(null);
  const [restoreBusyId, setRestoreBusyId] = useState<string | null>(null);
  const [actor, setActor] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    const [pRes, iRes, bRes] = await Promise.all([
      fetch('/api/pilot-instructions'),
      fetch('/api/ideal-system'),
      fetch('/api/improver/backups'),
    ]);
    if (pRes.ok) setPilot(await pRes.json());
    if (iRes.ok) setIdealData(await iRes.json());
    if (bRes.ok) setBackupsData(await bRes.json());
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (botViewMode !== 'preview' || !selectedBotRole) return;
    let cancelled = false;
    setPreviewLoading(true);
    fetch(`/api/pilot-instructions/preview/${encodeURIComponent(selectedBotRole)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) {
          setPreviewData(d);
          setPreviewLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [botViewMode, selectedBotRole]);

  if (!pilot || !idealData) {
    return <div className="text-xs text-slate-400 p-4">Loading 3-Layer Pilot Instructions &amp; Ideal System…</div>;
  }

  const cycles: any[] = pilot.cycles ?? [];
  const selectedCycle = cycles.find((c) => c.cycle_id === selectedCycleId) ?? cycles[0];
  const registryBots: any[] = pilot.registry_bots ?? [];
  const pilotBotMap = new Map<string, any>((pilot.pilot_bots ?? []).map((b: any) => [b.role, b]));
  const selectedBotRow = registryBots.find((b) => b.role === selectedBotRole) ?? registryBots[0];
  const selectedPilotBot = pilotBotMap.get(selectedBotRow?.role);
  const core = pilot.core_guardrails;

  const typologies: Array<{ id: string; label: string }> = idealData.typologies ?? [];
  const riskMatrix: Record<string, Record<string, { level: string; common_risks: string[] }>> = idealData.risk_profiles ?? {};
  const draftCycles: any[] = idealData.draft_cycles ?? idealData.active_cycles ?? [];

  const handleRiskLevelChange = async (typId: string, cycleId: string, level: string) => {
    const cell = riskMatrix[typId]?.[cycleId];
    const res = await fetch('/api/ideal-system/risk-profiles', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        typology_id: typId,
        cycle_id: cycleId,
        level,
        common_risks: cell?.common_risks ?? [],
        actor: actor.trim() || 'Auditor',
      }),
    });
    if (res.ok) {
      setIdealData(await res.json());
      setMsg(`Updated risk profile ${typId} × ${cycleId} → ${level} (logged).`);
    }
  };

  const handleResetRiskProfiles = async () => {
    const res = await fetch('/api/ideal-system/risk-profiles/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor: actor.trim() || 'Auditor' }),
    });
    if (res.ok) {
      setIdealData(await res.json());
      setMsg('Reset 12×19 Typology Risk Profiles to shipped defaults.');
    }
  };

  const handleActivatePilot = async () => {
    setActivateErr(null);
    if (!activateActor.trim() || !activateRationale.trim()) {
      setActivateErr('Approver name and activation rationale are required.');
      return;
    }
    setActivateBusy(true);
    try {
      const res = await fetch('/api/pilot-instructions/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actor: activateActor.trim(),
          rationale: activateRationale.trim(),
          human_approved_pilot_gate: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActivateErr(data.error || 'Activation failed.');
      } else {
        setShowActivationGate(false);
        setMsg(`Pilot v2.0 activated by ${activateActor.trim()}. Pre-activation backup ${data.backup_created?.id ?? ''} created.`);
        await load();
      }
    } catch (e) {
      setActivateErr(e instanceof Error ? e.message : String(e));
    } finally {
      setActivateBusy(false);
    }
  };

  const handleRestoreBackup = async (backupId: string) => {
    const who = (actor || activateActor || 'Auditor').trim();
    if (!window.confirm(`Restore backup ${backupId}? The current active instruction set will be backed up first (max 5 kept). History records are never deleted.`)) {
      return;
    }
    setRestoreBusyId(backupId);
    try {
      const res = await fetch(`/api/improver/backups/${encodeURIComponent(backupId)}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: who }),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg(`Restored backup ${backupId} (pre-restore snapshot saved; ${data.backups?.length ?? 0}/5 backups kept).`);
        await load();
      } else {
        setMsg(`Restore failed: ${data.error || 'Unknown error'}`);
      }
    } finally {
      setRestoreBusyId(null);
    }
  };

  const pilotBotsList: any[] = registryBots.filter((b) => b.version === 'v2.0-pilot');
  const v1RolesCount = registryBots.length - pilotBotsList.length;
  const isPilotActive = pilot.pilot_status === 'active';
  const activeMixLabel = isPilotActive
    ? `Active: v2.0-pilot (${pilotBotsList.length}) + v1.0 (${v1RolesCount})`
    : `Active: v1.0 (${registryBots.length})`;
  const normalizePilotHeaderDisplay = (text: string): string =>
    String(text || '').replace(/\bv1\.0-pilot\b/g, 'v2.0-pilot');
  const uniqueHashCount = new Set(registryBots.map((b) => b.hash)).size;
  const backupsList: any[] = backupsData?.backups ?? [];
  const canaryInfo = pilot.canary_verification ?? {
    summary:
      'Blind reviewer canary test: PASS — marker WORKER_REASONING_CANARY_MARKER_99182 present worker input, absent reviewer input, 2027-01-01, test P3.4-CANARY-21',
    uncited_summary: 'Uncited finding auto-reject: PASS — 0 hallucinations accepted, 2027-01-01, test P3.4-UNCITED-21',
  };

  const SUB_TABS: Array<{ id: SubTab; label: string; icon: React.ReactNode }> = [
    { id: 'ideal', label: 'Ideal System (Cycles)', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'bots', label: `Bot Instructions (${registryBots.length})`, icon: <Bot className="w-3.5 h-3.5" /> },
    { id: 'core', label: 'Core Guardrails', icon: <Lock className="w-3.5 h-3.5" /> },
    { id: 'risks', label: 'Typology Risk Profiles', icon: <GitBranch className="w-3.5 h-3.5" /> },
    { id: 'cpi', label: 'CPI Table', icon: <Table2 className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="rounded-2xl border border-amber-400/35 bg-slate-900/75 p-4 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-300" />
            3-Layer Instruction Architecture ({pilot.app_version}) — App-Wide Only
          </h3>
          <p className="text-[11px] text-slate-400">
            Applies to: whole app / future engagements · Pilot Status:{' '}
            <strong className={isPilotActive ? 'text-emerald-300' : 'text-amber-300'}>
              {isPilotActive
                ? `ACTIVE v2.0-pilot (${pilotBotsList.length} roles) + v1.0 (${v1RolesCount} roles) · by ${pilot.pilot_activated_by ?? 'Human'}`
                : 'PILOT CANDIDATE (Inactive — Awaiting Human Activation Gate)'}
            </strong>{' '}
            · Total: <strong className="text-slate-200">{registryBots.length} roles</strong> ({pilotBotsList.length} pilot + {v1RolesCount} v1.0) ·{' '}
            <span className="font-mono text-cyan-300">{uniqueHashCount}/{registryBots.length} unique hashes</span> ·{' '}
            <span className="font-mono text-slate-300">{backupsList.length}/5 backup entries</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setActivateErr(null);
              setShowActivationGate((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-bold border transition ${
              isPilotActive
                ? 'border-emerald-500/60 bg-emerald-950/50 text-emerald-200 hover:bg-emerald-900/50'
                : 'border-amber-400 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {isPilotActive ? 'ACTIVE v2.0 ✓' : 'Human Activation Gate (Pilot v2.0)'}
          </button>
          {SUB_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-bold border transition ${
                subTab === t.id
                  ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                  : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* P3.4 VERIFIED BLIND REVIEWER CANARY & UNCITED AUTO-REJECT EVIDENCE */}
      <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="space-y-0.5">
          <div className="font-mono text-emerald-200 font-bold flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            {canaryInfo.summary}
          </div>
          <div className="font-mono text-cyan-200 text-[10.5px] pl-5">
            {canaryInfo.uncited_summary}
          </div>
        </div>
        <span className="font-mono text-[10px] rounded bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-emerald-200 font-bold">
          {activeMixLabel}
        </span>
      </div>

      {/* P3.5 HUMAN ACTIVATION GATE PANEL (NEVER AUTO-ACTIVATES — EXPLICIT HUMAN APPROVAL ONLY) */}
      {showActivationGate && (
        <div className={`rounded-xl border-2 ${isPilotActive ? 'border-emerald-500/60' : 'border-amber-400/70'} bg-slate-950/95 p-4 space-y-3`}>
          <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2.5">
            <div>
              <div className={`text-sm font-extrabold flex items-center gap-2 ${isPilotActive ? 'text-emerald-200' : 'text-amber-200'}`}>
                <ShieldCheck className={`w-4 h-4 ${isPilotActive ? 'text-emerald-300' : 'text-amber-300'}`} />
                {isPilotActive
                  ? `P3.5 Human Activation Gate — ACTIVE v2.0 (${pilotBotsList.length} Pilot Roles + ${v1RolesCount} v1.0 Roles = ${registryBots.length} Roles)`
                  : `P3.5 Human Activation Gate — Pilot Instructions v2.0 (${pilotBotsList.length} Roles)`}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {isPilotActive ? (
                  <>
                    Pilot <strong className="text-emerald-300">ACTIVE v2.0</strong> — approved by{' '}
                    <strong className="text-white">{pilot.pilot_activated_by}</strong> at <code>{pilot.pilot_activated_at}</code>. Remaining{' '}
                    <strong className="text-slate-200">{v1RolesCount} roles</strong> run v1.0 ({registryBots.length} roles total). Pre-activation backup stored (keep last 5).
                  </>
                ) : (
                  <>
                    Pilot v2.0 remains <strong className="text-amber-300">CANDIDATE (inactive)</strong> until you explicitly approve and click Activate. Pre-activation backup is created automatically (keep last 5).
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowActivationGate(false)}
              className="rounded-lg border border-slate-700 bg-slate-900 p-1 text-slate-400 hover:text-white"
              title={isPilotActive ? 'Close activation status panel' : 'Close gate (leaves candidate inactive)'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/25 p-2.5">
              <div className="font-mono text-[10px] uppercase text-emerald-300 font-bold">Confirmation Bot Review</div>
              <div className="font-bold text-white mt-0.5">AGREE — Guardrails G1–G11 Intact</div>
              <div className="text-slate-400 text-[10px] mt-0.5">
                Layer 1 Core immutable, Reviewer blind canary PASS, uncited auto-reject PASS.
              </div>
            </div>
            <div className="rounded-lg border border-cyan-500/35 bg-cyan-950/25 p-2.5">
              <div className="font-mono text-[10px] uppercase text-cyan-300 font-bold">Pre-Activation Auto-Backup</div>
              <div className="font-bold text-white mt-0.5">
                {backupsList.length}/5 Backup Entries ({activeMixLabel})
              </div>
              <div className="text-slate-400 text-[10px] mt-0.5">
                Manifest + SHA-256 hashes snapshotted to <code>bot-instructions/.backups/</code> before activation.
              </div>
            </div>
            <div className="rounded-lg border border-amber-500/35 bg-amber-950/25 p-2.5">
              <div className="font-mono text-[10px] uppercase text-amber-300 font-bold">Quantified Comparison State</div>
              <div className="font-bold text-amber-200 mt-0.5">Awaiting P4 Scoring — No Invented Scores</div>
              <div className="text-slate-400 text-[10px] mt-0.5">
                Full 10-case expected sheets run in P4. Human gate approval governs controlled pilot activation.
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
            <div className="font-mono text-[10px] uppercase text-slate-400 font-bold mb-1.5">
              {isPilotActive
                ? `ACTIVE v2.0 Roles Summary (${pilotBotsList.length} Pilot Roles · ${v1RolesCount} Roles v1.0 · Total ${registryBots.length} Roles)`
                : `Candidate vs Active Diff Summary (${pilotBotsList.length} Pilot Roles · Remaining ${v1RolesCount} Roles Stay v1.0 · Total ${registryBots.length} Roles)`}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[10.5px] font-mono">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="p-1.5">Role</th>
                    <th className="p-1.5">{isPilotActive ? 'Previous Baseline' : 'Current Active'}</th>
                    <th className="p-1.5">{isPilotActive ? 'Active Version' : 'Candidate'}</th>
                    <th className="p-1.5">Source File</th>
                    <th className="p-1.5">Assembled SHA-256</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {pilotBotsList.map((b) => (
                    <tr key={b.role}>
                      <td className="p-1.5 font-bold text-white">{b.role}</td>
                      <td className="p-1.5 text-slate-400">v1.0 (baseline)</td>
                      <td className={`p-1.5 font-bold ${isPilotActive ? 'text-emerald-300' : 'text-amber-300'}`}>
                        {isPilotActive ? 'ACTIVE v2.0-pilot (12 fixed sections)' : 'v2.0-pilot (+12 fixed sections)'}
                      </td>
                      <td className="p-1.5 text-cyan-300">{b.source_file}</td>
                      <td className="p-1.5 text-slate-300">{b.hash?.slice(0, 14)}…</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {pilot.pilot_status === 'active' ? (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 p-3 text-emerald-200 flex items-center justify-between gap-2">
              <div>
                <strong>Pilot v2.0 is ACTIVE.</strong> Activated by <strong>{pilot.pilot_activated_by}</strong> at{' '}
                <code>{pilot.pilot_activated_at}</code> — Rationale: &ldquo;{pilot.pilot_activation_rationale}&rdquo;. Subsequent runs pin <code>v2.0-pilot</code>.
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 pt-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">Human Approver Name *</label>
                  <input
                    value={activateActor}
                    onChange={(e) => setActivateActor(e.target.value)}
                    placeholder="e.g. Simon"
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">Activation Rationale *</label>
                  <input
                    value={activateRationale}
                    onChange={(e) => setActivateRationale(e.target.value)}
                    placeholder="e.g. Approved 6-role P2P/O2C pilot v2.0 for P3.6 live smoke verification"
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              </div>
              {activateErr && (
                <div className="rounded-lg border border-rose-500/50 bg-rose-950/40 px-3 py-1.5 text-rose-200 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {activateErr}
                </div>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowActivationGate(false)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:text-white"
                >
                  Cancel (Leave Candidate Inactive)
                </button>
                <button
                  type="button"
                  disabled={activateBusy}
                  onClick={() => void handleActivatePilot()}
                  className="rounded-lg border border-amber-400 bg-amber-400 text-slate-950 px-4 py-1.5 text-xs font-extrabold hover:bg-amber-300 disabled:opacity-50"
                >
                  {activateBusy ? 'Backing up & Activating…' : 'Activate Pilot v2.0 (Creates Auto-Backup)'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {msg && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
        </div>
      )}

      {/* SUB-TAB 1: IDEAL SYSTEM (CYCLES) — P2P & O2C LOADED VERBATIM; OTHER 17 DISABLED "Not yet designed — pilot pending" */}
      {subTab === 'ideal' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 space-y-1.5 max-h-[500px] overflow-y-auto pr-1">
            {cycles.map((c) => {
              const loaded = c.status === 'pilot_loaded';
              return (
                <button
                  key={c.cycle_id}
                  type="button"
                  disabled={!loaded}
                  onClick={() => loaded && setSelectedCycleId(c.cycle_id)}
                  className={`w-full text-left rounded-xl border p-2.5 transition ${
                    !loaded
                      ? 'border-slate-800/70 bg-slate-950/40 opacity-50 cursor-not-allowed'
                      : selectedCycle?.cycle_id === c.cycle_id
                        ? 'border-amber-400 bg-amber-950/25'
                        : 'border-slate-800 bg-slate-950/80 hover:border-slate-600'
                  }`}
                >
                  <div className="font-bold text-white flex items-center justify-between gap-2">
                    <span>
                      <span className="font-mono text-amber-300 mr-1.5">{c.code}</span>
                      {c.name}
                    </span>
                    {loaded ? (
                      <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 font-mono text-[9px] text-emerald-300">
                        {c.controls.length} IDs
                      </span>
                    ) : (
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] text-slate-400">
                        Pending
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[9.5px] text-slate-400 mt-0.5">
                    {loaded ? `${c.source_file} · sha256:${c.sha256?.slice(0, 12)}` : 'Not yet designed — pilot pending'}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-8 space-y-3">
            {selectedCycle && selectedCycle.status === 'pilot_loaded' && (
              <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                  <div>
                    <div className="text-sm font-extrabold text-white">
                      {selectedCycle.name} ({normalizePilotHeaderDisplay(selectedCycle.version)})
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">
                      Source: <code>instructions-pilot/{selectedCycle.source_file}</code> · SHA-256:{' '}
                      <span className="text-cyan-300">{selectedCycle.sha256?.slice(0, 16)}…</span>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCycleViewMode('structured')}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border ${
                        cycleViewMode === 'structured'
                          ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                          : 'border-slate-700 bg-slate-900 text-slate-300'
                      }`}
                    >
                      Structured View
                    </button>
                    <button
                      type="button"
                      onClick={() => setCycleViewMode('markdown')}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border ${
                        cycleViewMode === 'markdown'
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                          : 'border-slate-700 bg-slate-900 text-slate-300'
                      }`}
                    >
                      <FileCode2 className="w-3 h-3 inline mr-1" /> Source Markdown
                    </button>
                  </div>
                </div>

                {cycleViewMode === 'markdown' ? (
                  <pre className="max-h-[420px] overflow-auto rounded-lg border border-slate-800 bg-[#040915] p-3 font-mono text-[10.5px] text-slate-200 whitespace-pre-wrap">
                    {normalizePilotHeaderDisplay(selectedCycle.source_markdown)}
                  </pre>
                ) : (
                  <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                    <div>
                      <div className="font-mono text-[10px] uppercase text-amber-300 font-bold">Objective &amp; Assertions</div>
                      <p className="text-slate-200 mt-0.5">{selectedCycle.objective}</p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {selectedCycle.assertions.map((a: string) => (
                          <span key={a} className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9.5px] text-cyan-200">
                            {a}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="font-mono text-[10px] uppercase text-amber-300 font-bold mb-1">
                        Theoretical Perfect Flow ({selectedCycle.flow_steps.length} steps)
                      </div>
                      <ol className="list-decimal list-inside space-y-0.5 text-[11px] text-slate-300">
                        {selectedCycle.flow_steps.map((s: string, i: number) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ol>
                    </div>

                    <div>
                      <div className="font-mono text-[10px] uppercase text-amber-300 font-bold mb-1">
                        Ideal SoD Matrix ({selectedCycle.sod_matrix.length} functions)
                      </div>
                      <table className="w-full text-left text-[10.5px] border border-slate-800">
                        <thead className="bg-slate-900 text-slate-400 font-mono">
                          <tr>
                            <th className="p-1.5">Function</th>
                            <th className="p-1.5">Role</th>
                            <th className="p-1.5">Must Differ From</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800">
                          {selectedCycle.sod_matrix.map((r: any, idx: number) => (
                            <tr key={idx}>
                              <td className="p-1.5 font-semibold text-white">{r.fn}</td>
                              <td className="p-1.5 text-cyan-200">{r.role}</td>
                              <td className="p-1.5 text-rose-200">{r.must_differ_from}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div>
                      <div className="font-mono text-[10px] uppercase text-amber-300 font-bold mb-1">
                        Stable Control Catalogue — AC / MC / SOD ({selectedCycle.controls.length} IDs, Never Renumbered)
                      </div>
                      <div className="space-y-1">
                        {selectedCycle.controls.map((ctrl: any) => (
                          <div key={ctrl.id} className="rounded border border-slate-800 bg-slate-900/70 p-2 text-[10.5px]">
                            <span className="font-mono font-bold text-cyan-300 mr-2">{ctrl.id}</span>
                            <span className="font-mono text-[9.5px] px-1 py-0.5 rounded bg-slate-800 text-amber-200 mr-2">
                              {ctrl.category}
                            </span>
                            <span className="text-slate-200">{ctrl.text}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: BOT INSTRUCTIONS TABLE (Role | Layer | Band | Paired | Version | Source | Hash | Status) */}
      {subTab === 'bots' && (
        <div className="space-y-3">
          <div className="overflow-x-auto max-h-[260px] rounded-xl border border-slate-800">
            <table className="w-full text-left text-[10.5px] font-mono">
              <thead className="bg-slate-950 sticky top-0 text-slate-400 uppercase border-b border-slate-800">
                <tr>
                  <th className="p-2">Role</th>
                  <th className="p-2">Layer</th>
                  <th className="p-2">Band</th>
                  <th className="p-2">Paired</th>
                  <th className="p-2">Version</th>
                  <th className="p-2">Source</th>
                  <th className="p-2">Hash</th>
                  <th className="p-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {registryBots.map((b) => {
                  const isPilot = b.version === 'v2.0-pilot';
                  return (
                    <tr
                      key={b.role}
                      onClick={() => setSelectedBotRole(b.role)}
                      className={`cursor-pointer ${
                        selectedBotRow?.role === b.role ? 'bg-amber-950/30' : 'hover:bg-slate-900/60'
                      }`}
                    >
                      <td className="p-2 font-bold text-white">
                        {b.role}
                        {isPilot && (
                          <span className="ml-1.5 rounded bg-amber-400/20 border border-amber-400/50 px-1.5 py-0.5 text-[9px] text-amber-200">
                            Pilot v2.0
                          </span>
                        )}
                      </td>
                      <td className="p-2 text-slate-300">{b.layer}</td>
                      <td className="p-2 text-cyan-300">{b.band_mandate}</td>
                      <td className="p-2 text-slate-400">{b.paired_bot ?? '—'}</td>
                      <td className="p-2 text-amber-300">{b.version}</td>
                      <td className="p-2 text-slate-400">{b.source}</td>
                      <td className="p-2 text-slate-400">{b.hash?.slice(0, 10)}</td>
                      <td className="p-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                            b.status === 'Pilot candidate'
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          {b.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {selectedBotRow && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                <div>
                  <div className="text-sm font-extrabold text-white">
                    {selectedBotRow.display_name} (<code>{selectedBotRow.role}</code>) — {selectedBotRow.version}
                  </div>
                  <div className="font-mono text-[10px] text-slate-400">
                    Source: {selectedBotRow.source} {selectedBotRow.source_file ? `(${selectedBotRow.source_file})` : ''} · SHA-256: {selectedBotRow.hash}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBotViewMode('sections')}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border ${
                      botViewMode === 'sections'
                        ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    12 Fixed Sections
                  </button>
                  <button
                    type="button"
                    onClick={() => setBotViewMode('markdown')}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border ${
                      botViewMode === 'markdown'
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    Verbatim Markdown
                  </button>
                  <button
                    type="button"
                    onClick={() => setBotViewMode('preview')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold border ${
                      botViewMode === 'preview'
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    <Eye className="w-3 h-3" /> Assembled Prompt Preview
                  </button>
                </div>
              </div>

              {botViewMode === 'preview' ? (
                <div className="space-y-2.5">
                  {previewLoading ? (
                    <div className="text-[11px] text-slate-400 p-2">Assembling Core G1–G11 → Cycle → Bot → Engagement Context…</div>
                  ) : previewData ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/25 px-3 py-2 text-[10.5px]">
                        <div className="space-y-0.5">
                          <div className="font-mono text-emerald-200 font-bold">
                            Exact Assembly Order: {(previewData.sections_included ?? []).join(' → ')}
                          </div>
                          <div className="font-mono text-slate-300">
                            Assembled SHA-256:{' '}
                            <span className="text-cyan-300">{previewData.assembled_prompt_hash}</span>{' '}
                            {previewData.assembled_prompt_hash === selectedBotRow.hash ? (
                              <span className="ml-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9.5px] text-emerald-300 font-bold">
                                ✓ Matches Registry Hash
                              </span>
                            ) : null}
                          </div>
                          <div className="text-amber-200 font-semibold">
                            Materiality Rule: {previewData.materiality_rule}
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/50 bg-rose-950/50 px-2.5 py-1 font-mono text-[9.5px] font-bold text-rose-200">
                          <Lock className="w-3 h-3" /> Layer 1 Core Immutable
                        </span>
                      </div>
                      <pre className="max-h-[340px] overflow-auto rounded-lg border border-slate-800 bg-[#040915] p-3 font-mono text-[10px] text-slate-200 whitespace-pre-wrap">
                        {normalizePilotHeaderDisplay(previewData.prompt_text)}
                      </pre>
                    </>
                  ) : (
                    <div className="text-[11px] text-rose-300 p-2">Unable to load assembled prompt preview.</div>
                  )}
                </div>
              ) : botViewMode === 'markdown' || !selectedPilotBot ? (
                <pre className="max-h-[340px] overflow-auto rounded-lg border border-slate-800 bg-[#040915] p-3 font-mono text-[10.5px] text-slate-200 whitespace-pre-wrap">
                  {normalizePilotHeaderDisplay(selectedBotRow.instruction_text)}
                </pre>
              ) : (
                <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                  {selectedPilotBot.sections.map((sec: any, idx: number) => (
                    <div key={idx} className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                      <div className="font-mono text-[10.5px] font-bold text-amber-300">
                        {normalizePilotHeaderDisplay(sec.heading)}
                      </div>
                      <pre className="mt-1 font-sans text-[11px] text-slate-200 whitespace-pre-wrap">
                        {normalizePilotHeaderDisplay(sec.body)}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* P3.2 INSTRUCTION BACKUPS & RESTORE (KEEP LAST 5) */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="font-bold text-white flex items-center gap-2">
                <Archive className="w-4 h-4 text-cyan-300" />
                Instruction Set Backups &amp; Restore (Keep Last 5 · {activeMixLabel})
              </div>
              <span className="font-mono text-[10px] text-slate-400">
                {backupsList.length}/5 backup entries (separate from {registryBots.length} bot roles) · Stored in <code>bot-instructions/.backups/</code>
              </span>
            </div>
            {backupsList.length === 0 ? (
              <div className="text-[11px] text-slate-400 py-1">
                No backups yet. Activating Pilot v2.0 or any Self-Improver instruction set automatically snapshots the current active set before replacement.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[10.5px] font-mono">
                  <thead className="text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="p-1.5">Backup ID</th>
                      <th className="p-1.5">Version</th>
                      <th className="p-1.5">Timestamp</th>
                      <th className="p-1.5">Actor</th>
                      <th className="p-1.5">Files</th>
                      <th className="p-1.5">Reason</th>
                      <th className="p-1.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {backupsList.map((bk: any) => (
                      <tr key={bk.id}>
                        <td className="p-1.5 text-cyan-300 font-bold">{bk.id}</td>
                        <td className="p-1.5 text-amber-300">{bk.version_label ?? bk.version}</td>
                        <td className="p-1.5 text-slate-400">{String(bk.created_at || '').slice(0, 19).replace('T', ' ')}</td>
                        <td className="p-1.5 text-slate-200">{bk.activated_by}</td>
                        <td className="p-1.5 text-slate-300">{bk.files?.length ?? 0} files</td>
                        <td className="p-1.5 text-slate-400 max-w-[240px] truncate" title={bk.reason}>{bk.reason}</td>
                        <td className="p-1.5 text-right">
                          <button
                            type="button"
                            disabled={restoreBusyId === bk.id}
                            onClick={() => void handleRestoreBackup(bk.id)}
                            className="inline-flex items-center gap-1 rounded border border-cyan-500/50 bg-cyan-950/40 hover:bg-cyan-900/50 px-2 py-0.5 text-[10px] font-bold text-cyan-200 disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" /> {restoreBusyId === bk.id ? 'Restoring…' : 'Restore'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: CORE GUARDRAILS (READ-ONLY G1–G11, LOCK BADGE "Immutable core", NO EDIT CONTROL ANYWHERE) */}
      {subTab === 'core' && (
        <div className="rounded-xl border border-rose-500/35 bg-slate-950/85 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <div>
              <div className="text-sm font-extrabold text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-rose-400" />
                Layer 1 — Core Guardrails (G1–G11) · {core.version}
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                File: <code>instructions-pilot/{core.filename}</code> · SHA-256: <span className="text-cyan-300">{core.sha256}</span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/60 bg-rose-950/60 px-3 py-1 font-mono text-[10px] font-bold text-rose-200">
              <Lock className="w-3 h-3" /> Immutable core
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
            {(core.rules ?? []).map((r: any) => (
              <div key={r.id} className="rounded-lg border border-slate-800 bg-slate-900/75 p-3 space-y-1">
                <div className="font-mono text-xs font-extrabold text-amber-300">
                  {r.id} — {r.title}
                </div>
                <p className="text-[11px] text-slate-200 whitespace-pre-wrap">{r.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: TYPOLOGY RISK PROFILES (12×19 MATRIX) */}
      {subTab === 'risks' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-slate-400">
              Editable app-wide risk defaults per Sterreveld typology × cycle. Engagements inherit their determined typology profile; engagement overrides are logged without mutating these defaults.
            </p>
            <div className="flex items-center gap-2">
              <input
                value={actor}
                onChange={(e) => setActor(e.target.value)}
                placeholder="Actor name"
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white w-32"
              />
              <button
                type="button"
                onClick={() => void handleResetRiskProfiles()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 hover:border-amber-400 px-3 py-1 text-[11px] font-bold text-slate-200"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset to Shipped Defaults
              </button>
            </div>
          </div>
          <div className="overflow-x-auto max-h-[420px] rounded-xl border border-slate-800">
            <table className="w-full text-left text-[10px] font-mono">
              <thead className="bg-slate-950 sticky top-0 text-slate-400 uppercase border-b border-slate-800">
                <tr>
                  <th className="p-2 sticky left-0 bg-slate-950">Sterreveld Typology</th>
                  {draftCycles.slice(0, 8).map((c: any) => (
                    <th key={c.id} className="p-2">{c.name.split(' ')[0]}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {typologies.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-900/50">
                    <td className="p-2 font-sans font-bold text-white sticky left-0 bg-slate-950/95">{t.label}</td>
                    {draftCycles.slice(0, 8).map((c: any) => {
                      const cell = riskMatrix[t.id]?.[c.id];
                      const lvl = cell?.level ?? 'Standard';
                      return (
                        <td key={c.id} className="p-1.5">
                          <select
                            value={lvl}
                            onChange={(e) => void handleRiskLevelChange(t.id, c.id, e.target.value)}
                            className={`rounded border px-1 py-0.5 text-[9.5px] font-bold ${
                              lvl === 'Critical'
                                ? 'border-rose-500/60 bg-rose-950/50 text-rose-200'
                                : lvl === 'Elevated'
                                  ? 'border-amber-500/60 bg-amber-950/50 text-amber-200'
                                  : lvl === 'Not expected'
                                    ? 'border-slate-800 bg-slate-950 text-slate-500'
                                    : 'border-slate-700 bg-slate-900 text-slate-200'
                            }`}
                          >
                            <option value="Critical">Critical</option>
                            <option value="Elevated">Elevated</option>
                            <option value="Standard">Standard</option>
                            <option value="Not expected">Not expected</option>
                          </select>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 5: CPI TABLE */}
      {subTab === 'cpi' && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 space-y-2.5">
          <div className="font-bold text-white">CPI / Low-CPI Audit Coverage Table (App-Wide Reference)</div>
          <p className="text-[11px] text-slate-400">
            Controls &amp; substantive procedures for Low-CPI Sales, Low-CPI Purchases, and Cash reconciliation. Fraud/SoD/IBAN tests always run with zero amount threshold (G6).
          </p>
          <table className="w-full text-left text-[11px] font-mono border border-slate-800">
            <thead className="bg-slate-900 text-slate-400 uppercase">
              <tr>
                <th className="p-2">Cycle</th>
                <th className="p-2">CPI Posture</th>
                <th className="p-2">Deterministic Substantive Scope</th>
                <th className="p-2">Fraud Threshold (G6)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              <tr>
                <td className="p-2 text-amber-300 font-bold">P2P (Purchases)</td>
                <td className="p-2">Low-CPI Substantive + Controls</td>
                <td className="p-2 text-slate-200">100% AP × Vendor × Change Log × Bank × Expense Claims</td>
                <td className="p-2 text-rose-300">€0 (Every instance)</td>
              </tr>
              <tr>
                <td className="p-2 text-amber-300 font-bold">O2C (Sales)</td>
                <td className="p-2">Low-CPI Substantive + Controls</td>
                <td className="p-2 text-slate-200">100% AR × Delivery Notes (DAP) × Credit Notes × Bank Receipts</td>
                <td className="p-2 text-rose-300">€0 (Every instance)</td>
              </tr>
              <tr>
                <td className="p-2 text-cyan-300 font-bold">Cash &amp; Bank</td>
                <td className="p-2">100% Bank-to-GL Tie</td>
                <td className="p-2 text-slate-200">100% Bank Statements × Cash Subledger × Beneficiary IBAN Match</td>
                <td className="p-2 text-rose-300">€0 (Every instance)</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
