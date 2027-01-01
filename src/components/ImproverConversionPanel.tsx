import React, { useEffect, useState } from 'react';
import { Archive, CheckCircle2, Download, RotateCcw, ShieldAlert, Sparkles } from 'lucide-react';
import { TestOnlyBlock, type TestElementsVisibilityConfig } from './TestOnlyBlock';

export const ImproverConversionPanel: React.FC<{ testConfig?: TestElementsVisibilityConfig }> = ({
  testConfig,
}) => {
  const [backupState, setBackupState] = useState<any>(null);
  const [candidate, setCandidate] = useState<any>(null);
  const [scorecard, setScorecard] = useState<any>(null);
  const [actor, setActor] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await fetch('/api/improver/backups');
    if (res.ok) setBackupState(await res.json());
  };

  useEffect(() => {
    void load();
  }, []);

  const handleConvert = async (simulateViolation = false) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/improver/convert-ideal-system', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ simulate_guardrail_violation: simulateViolation }),
      });
      const out = await res.json();
      if (res.ok) {
        setCandidate(out.candidate);
        setMsg(
          out.candidate.guardrail_check?.passed
            ? `Generated candidate ${out.candidate.candidate_version} (${out.candidate.files.length} bot instruction files citing Ideal System control IDs). Confirmation Bot: ${out.candidate.confirmation_verdict.toUpperCase()}.`
            : `BLOCKED by Immutable Guardrails: ${(out.candidate.guardrail_check?.violations ?? []).join('; ')}`,
        );
      } else {
        setMsg(out.error || 'Conversion failed');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRunComparison = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/improver/compare-scorecard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseline_version: backupState?.active_version ?? 'v1.0',
          candidate_version: candidate?.candidate_version ?? 'candidate-vNext',
        }),
      });
      const out = await res.json();
      if (res.ok) {
        setScorecard(out.scorecard);
        setMsg(`Computed quantified comparison scorecard ${out.scorecard.id} across ${out.scorecard.cases.length} recorded case(s).`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleActivate = async () => {
    if (!candidate || !actor.trim()) {
      setMsg('Enter your name (actor) to approve and activate the candidate.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/improver/activate-candidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidate, actor: actor.trim(), scorecard_id: scorecard?.id ?? null }),
      });
      const out = await res.json();
      if (res.ok) {
        setBackupState(out);
        setCandidate(null);
        setMsg(`Activated ${out.activated_version}. Previous active instructions backed up as ${out.backup_created?.id} (max 5 backups retained).`);
      } else {
        setMsg(out.error || 'Activation blocked');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (backupId: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/improver/backups/${encodeURIComponent(backupId)}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: actor.trim() || 'User' }),
      });
      const out = await res.json();
      if (res.ok) {
        setBackupState(out);
        setMsg(`Restored backup ${backupId} (previous active backed up first as ${out.pre_restore_backup?.id}).`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExportScorecardJson = () => {
    if (!scorecard) return;
    const blob = new Blob([JSON.stringify(scorecard, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Forse-Quantified-Scorecard-${scorecard.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-2xl border border-amber-400/40 bg-slate-900/75 p-4 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-300" />
            Convert Ideal System to Bot Instructions · Backups (Max 5) · Quantified Comparison Scorecard
          </h2>
          <p className="text-[11px] text-slate-400">
            Active Instruction Set: <strong className="text-amber-300">{backupState?.active_instruction_version ?? 'v1.0'}</strong> ·
            Formula: <span className="font-mono text-cyan-300">{backupState?.scorecard_formula ?? 'Weighted 100-pt composite'}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleConvert(false)}
            className="rounded-xl bg-amber-400 hover:bg-amber-300 px-3.5 py-1.5 font-extrabold text-slate-950 disabled:opacity-45"
          >
            Convert Ideal System to bot instructions
          </button>
          <TestOnlyBlock config={testConfig} elementKey="guardrail_test_button" inline>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConvert(true)}
              className="rounded-lg bg-rose-950/60 px-2.5 py-1 font-bold text-rose-200 disabled:opacity-45"
            >
              Test Guardrail Block
            </button>
          </TestOnlyBlock>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRunComparison()}
            className="rounded-xl border border-cyan-500/50 bg-cyan-950/40 px-3 py-1.5 font-bold text-cyan-200 disabled:opacity-45"
          >
            Run Quantified Comparison
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-lg border border-cyan-500/40 bg-cyan-950/30 px-3 py-2 text-cyan-100">{msg}</div>
      )}

      {/* CANDIDATE PREVIEW & ACTIVATION */}
      {candidate && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-white">
              Candidate {candidate.candidate_version} (from Ideal System {candidate.ideal_system_version}) ·{' '}
              {candidate.files.length} files
            </div>
            <span
              className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                candidate.guardrail_check?.passed ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
              }`}
            >
              {candidate.guardrail_check?.passed ? 'GUARDRAILS PASSED' : 'GUARDRAIL VIOLATION BLOCKED'}
            </span>
          </div>
          {!candidate.guardrail_check?.passed && (
            <div className="rounded-lg border border-rose-500/50 bg-rose-950/40 p-2 text-rose-200 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" /> {(candidate.guardrail_check?.violations ?? []).join(' | ')}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
            {candidate.files.slice(0, 6).map((f: any) => (
              <div key={f.filename} className="rounded border border-slate-800 bg-slate-900/70 p-2 font-mono text-[10px]">
                <div className="text-amber-300 font-bold">{f.filename}</div>
                <div className="text-cyan-300">Control IDs: {(f.control_ids ?? []).join(', ')}</div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <input
              value={actor}
              onChange={(e) => setActor(e.target.value)}
              placeholder="Approver name (required)"
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white w-52"
            />
            <button
              type="button"
              disabled={!candidate.guardrail_check?.passed || !actor.trim() || busy}
              onClick={() => void handleActivate()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-4 py-1.5 font-extrabold text-slate-950 disabled:opacity-40"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Backup Active &amp; Activate Candidate
            </button>
          </div>
        </div>
      )}

      {/* QUANTIFIED COMPARISON SCORECARD */}
      {scorecard && (
        <div className="rounded-xl border border-cyan-500/35 bg-slate-950/80 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-white">
                Quantified Comparison Scorecard ({scorecard.id}) — {scorecard.champion_instruction_version} vs {scorecard.candidate_instruction_version}
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                Avg Champion: {scorecard.totals?.champion_avg_composite} · Avg Candidate: {scorecard.totals?.candidate_avg_composite} · Gate:{' '}
                <strong className={scorecard.totals?.passed_hard_gate ? 'text-emerald-300' : 'text-rose-300'}>
                  {scorecard.totals?.passed_hard_gate ? 'PASSED' : `BLOCKED (${scorecard.totals?.gate_summary})`}
                </strong>
              </div>
            </div>
            <button
              type="button"
              onClick={handleExportScorecardJson}
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/50 bg-cyan-950/40 px-2.5 py-1 font-bold text-cyan-200"
            >
              <Download className="w-3.5 h-3.5" /> Export JSON
            </button>
          </div>
          <div className="text-[10.5px] text-slate-400 italic">{scorecard.reperformance_record?.nondeterminism_note}</div>
        </div>
      )}

      {/* LAST 5 INSTRUCTION BACKUPS + RESTORE */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase text-amber-300 font-bold flex items-center gap-1.5">
            <Archive className="w-3.5 h-3.5" /> Instruction Backups (Retention: Max {backupState?.max_backups ?? 5} · Location: bot-instructions/.backups/)
          </span>
          <span className="font-mono text-[10px] text-slate-400">
            Stored: {backupState?.backups?.length ?? 0} / 5
          </span>
        </div>
        {(backupState?.backups?.length ?? 0) === 0 ? (
          <p className="text-slate-500">No backups yet — a backup is automatically created before every instruction activation.</p>
        ) : (
          <div className="space-y-1.5">
            {backupState.backups.map((b: any) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 font-mono text-[10.5px]">
                <div>
                  <span className="text-amber-300 font-bold">{b.id}</span> · {b.version_label} · Ideal {b.ideal_system_version} · {b.files.length} files · by {b.activated_by}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRestore(b.id)}
                  className="inline-flex items-center gap-1 rounded border border-cyan-500/50 bg-cyan-950/40 hover:bg-cyan-900/50 px-2.5 py-0.5 font-bold text-cyan-200"
                >
                  <RotateCcw className="w-3 h-3" /> Restore
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
