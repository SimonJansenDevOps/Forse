import React, { useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Gavel,
  PlusCircle,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { Finding, RunState } from '@shared/schemas';

interface Props {
  run: RunState | null;
  onOpenEvidence: (ref: string) => void;
  onUpdatedRun: (state: RunState) => void;
}

/**
 * ITEM 5 (Human Intervener & Clickable Verdict Details) +
 * ITEM 8 (Proper Structured Sign-Off Report PDF Download)
 */
export const HumanIntervenerPanel: React.FC<Props> = ({
  run,
  onOpenEvidence,
  onUpdatedRun,
}) => {
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(null);
  const [actorName, setActorName] = useState('Simon');
  const [actorRole, setActorRole] = useState('Engagement Reviewer');
  const [rationale, setRationale] = useState('');
  const [reinstateRef, setReinstateRef] = useState('');
  const [busy, setBusy] = useState(false);

  // Log missed finding form
  const [missedTitle, setMissedTitle] = useState('');
  const [missedAmount, setMissedAmount] = useState('0');
  const [missedRef, setMissedRef] = useState('');
  const [missedReason, setMissedReason] = useState('');

  if (!run) return null;

  const latestReview = new Map(run.reviews.map((r) => [r.finding_id, r]));
  const confirmedIds = new Set(run.coordinator_report?.confirmed_finding_ids ?? []);
  const falseAlarmIds = new Set(run.score_report?.false_alarm_finding_ids ?? []);

  const confirmedList = run.findings.filter((f) => confirmedIds.has(f.id));
  const blockedList = run.findings.filter((f) => latestReview.get(f.id)?.verdict === 'reject');
  const missedSpecs = (run.score_report?.details ?? []).filter((d) => !d.caught);
  const selectedFinding: Finding | null = selectedFindingId
    ? run.findings.find((f) => f.id === selectedFindingId) ?? null
    : null;
  const selectedRev = selectedFinding ? latestReview.get(selectedFinding.id) : null;

  const submitIntervention = async (payload: {
    target_type: 'finding' | 'hallucination' | 'false_alarm' | 'missed_finding';
    finding_id?: string;
    action:
      | 'overturn_confirm'
      | 'overturn_dismiss_false_alarm'
      | 'reinstate_blocked'
      | 'log_missed_finding';
    title: string;
    rationale: string;
    evidence_refs: string[];
    amount_eur?: number;
  }) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/runs/${run.id}/intervene`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          actor_name: actorName || 'Simon',
          actor_role: actorRole || 'Engagement Reviewer',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        onUpdatedRun(data.state);
        setRationale('');
        setReinstateRef('');
        setMissedTitle('');
        setMissedAmount('0');
        setMissedRef('');
        setMissedReason('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* ITEM 8: STRUCTURED SIGN-OFF REPORT PDF DOWNLOAD CARD */}
      <div className="rounded-2xl border border-amber-400/50 bg-gradient-to-r from-[#0c1a38] via-[#0b1732] to-[#1a1829] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2 text-amber-300 font-mono text-[11px] font-extrabold uppercase tracking-wider">
            <FileText className="w-4 h-4" /> Formal Audit Sign-Off Report PDF (Simon Structure)
          </div>
          <p className="text-xs text-slate-200 leading-relaxed">
            <strong>1. Executive Summary</strong> (items table with Appendix Ref per finding) →{' '}
            <strong>2. Suspected Fraud Concerns</strong> →{' '}
            <strong>3. Bot + Independent Reviewer Pair Details</strong> (steps, findings, transaction circumstances) →{' '}
            <strong>4. Appendices</strong> (exact document/page/row refs, FS 16 ratios, Low-CPI Sales &amp; Purchases, Cash Audit, Rights Matrix &amp; editable Sign-Off Seal).
          </p>
        </div>
        <a
          href={`/api/runs/${run.id}/signoff-report.pdf`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#f5c542] to-[#eab308] hover:brightness-110 px-4 py-2.5 text-xs font-extrabold text-[#050b19] shadow-[0_0_24px_rgba(245,197,66,0.35)] shrink-0"
        >
          <Download className="w-4 h-4" /> Download Sign-Off Report PDF
        </a>
      </div>

      {/* ITEM 5: HUMAN INTERVENER & CLICKABLE VERDICT INSPECTOR */}
      <div className="rounded-2xl border border-indigo-400/40 bg-slate-900/75 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-extrabold uppercase tracking-wide text-white flex items-center gap-2">
              <Gavel className="w-4 h-4 text-indigo-400" /> Human Intervener &amp; Clickable Verdict Inspector
            </h3>
            <p className="text-xs text-slate-400">
              Click any finding or blocked hallucination to view full details &amp; primary refs — overturn false alarms, reinstate blocked claims (with verified ref), or log missed findings.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <input
              value={actorName}
              onChange={(e) => setActorName(e.target.value)}
              placeholder="Reviewer name"
              className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-white"
            />
            <input
              value={actorRole}
              onChange={(e) => setActorRole(e.target.value)}
              placeholder="Role (editable)"
              className="w-40 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200"
            />
          </div>
        </div>

        {/* 4 Summary Counters */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 font-mono text-xs">
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/25 p-2.5">
            <div className="text-[9.5px] uppercase text-emerald-300">Confirmed Findings</div>
            <div className="text-lg font-extrabold text-white">{confirmedList.length}</div>
          </div>
          <div className="rounded-xl border border-rose-500/45 bg-rose-950/25 p-2.5">
            <div className="text-[9.5px] uppercase text-rose-300">Hallucinations / Blocked</div>
            <div className="text-lg font-extrabold text-rose-200">{blockedList.length}</div>
          </div>
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 p-2.5">
            <div className="text-[9.5px] uppercase text-amber-300">False Alarms / Missed</div>
            <div className="text-lg font-extrabold text-amber-200">
              {falseAlarmIds.size} FP · {missedSpecs.length} Missed
            </div>
          </div>
          <div className="rounded-xl border border-indigo-400/40 bg-indigo-950/25 p-2.5">
            <div className="text-[9.5px] uppercase text-indigo-300">Human Interventions</div>
            <div className="text-lg font-extrabold text-indigo-200">
              {run.human_interventions?.length ?? 0}
            </div>
          </div>
        </div>

        {/* Interactive Findings & Blocked Hallucinations Selector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {run.findings.map((f) => {
              const rev = latestReview.get(f.id);
              const isConfirmed = confirmedIds.has(f.id);
              const isBlocked = rev?.verdict === 'reject';
              const isFp = falseAlarmIds.has(f.id);
              const isSel = selectedFindingId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSelectedFindingId(f.id)}
                  className={`w-full text-left rounded-xl border p-3 transition ${
                    isSel
                      ? 'border-amber-400 bg-amber-950/25'
                      : isBlocked
                        ? 'border-rose-500/45 bg-rose-950/20 hover:border-rose-400'
                        : 'border-slate-800 bg-slate-950/80 hover:border-cyan-400/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px]">
                    <span className="font-bold text-cyan-300">
                      {f.id} · {f.worker_role}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {isFp && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-200 font-bold">
                          FALSE ALARM
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded font-bold uppercase ${
                          isConfirmed
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : isBlocked
                              ? 'bg-rose-500/25 text-rose-200'
                              : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {isConfirmed ? 'CONFIRMED' : isBlocked ? 'BLOCKED / REJECTED' : 'PENDING'}
                      </span>
                    </div>
                  </div>
                  <div className="text-xs font-bold text-white mt-1">{f.title}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                    Refs: {f.evidence_refs.length > 0 ? f.evidence_refs.join(', ') : 'NONE (Uncited)'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Selected Finding Details + Overturn Controls */}
          <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-950/85 p-3.5 space-y-3">
            {!selectedFinding ? (
              <div className="text-xs text-slate-400 py-8 text-center">
                Click any finding or blocked hallucination on the left to inspect its full evidence citations, reviewer re-derivation, and overturn controls.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between font-mono text-[10.5px]">
                  <span className="font-bold text-amber-300">
                    {selectedFinding.id} · {selectedFinding.rule_id}
                  </span>
                  {selectedFinding.amount > 0 && (
                    <span className="text-white font-bold">
                      €{selectedFinding.amount.toLocaleString('en-US')}
                    </span>
                  )}
                </div>
                <div className="text-sm font-extrabold text-white">{selectedFinding.title}</div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {selectedFinding.source_excerpt}
                </p>

                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 text-[11px]">
                  <div className="font-mono text-[9.5px] uppercase text-slate-400">
                    Independent Reviewer Verdict ({selectedRev?.reviewer_role ?? 'N/A'})
                  </div>
                  <div
                    className={`mt-0.5 font-semibold ${
                      selectedRev?.verdict === 'confirm' ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {selectedRev
                      ? `${selectedRev.verdict.toUpperCase()} — ${selectedRev.reasons}`
                      : 'Pending'}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {selectedFinding.evidence_refs.length > 0 ? (
                    selectedFinding.evidence_refs.map((ref) => (
                      <button
                        key={ref}
                        type="button"
                        onClick={() => onOpenEvidence(ref)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 font-mono text-[10px] text-cyan-200"
                      >
                        Verify {ref} <ExternalLink className="w-3 h-3" />
                      </button>
                    ))
                  ) : (
                    <span className="text-[11px] font-mono text-rose-300">
                      0 source refs (auto-rejected by Trust Gate)
                    </span>
                  )}
                </div>

                <div className="border-t border-slate-800 pt-2.5 space-y-2 text-xs">
                  <textarea
                    rows={2}
                    value={rationale}
                    onChange={(e) => setRationale(e.target.value)}
                    placeholder="Human intervention rationale (recorded in audit trail & Sign-Off PDF)..."
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white focus:border-amber-400 focus:outline-none"
                  />
                  {selectedRev?.verdict === 'reject' && (
                    <input
                      value={reinstateRef}
                      onChange={(e) => setReinstateRef(e.target.value)}
                      placeholder="Verified source ref required to reinstate (e.g. AP-053)"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-cyan-200 focus:border-amber-400 focus:outline-none"
                    />
                  )}
                  <div className="flex flex-wrap gap-2">
                    {confirmedIds.has(selectedFinding.id) ? (
                      <button
                        type="button"
                        disabled={busy || !rationale.trim()}
                        onClick={() =>
                          void submitIntervention({
                            target_type: 'false_alarm',
                            finding_id: selectedFinding.id,
                            action: 'overturn_dismiss_false_alarm',
                            title: selectedFinding.title,
                            rationale: rationale.trim(),
                            evidence_refs: selectedFinding.evidence_refs,
                            amount_eur: selectedFinding.amount,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-500 hover:bg-rose-400 px-3 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-45"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Overturn &amp; Dismiss as False Alarm
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || !rationale.trim() || !reinstateRef.trim()}
                        onClick={() =>
                          void submitIntervention({
                            target_type: 'hallucination',
                            finding_id: selectedFinding.id,
                            action: 'reinstate_blocked',
                            title: selectedFinding.title,
                            rationale: rationale.trim(),
                            evidence_refs: [reinstateRef.trim()],
                            amount_eur: selectedFinding.amount,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 disabled:opacity-45"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Overturn &amp; Reinstate with Citation
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Log a Missed Finding Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!missedTitle.trim() || !missedRef.trim() || !missedReason.trim()) return;
            void submitIntervention({
              target_type: 'missed_finding',
              action: 'log_missed_finding',
              title: missedTitle.trim(),
              rationale: missedReason.trim(),
              evidence_refs: missedRef
                .split(/[,;\s]+/)
                .map((s) => s.trim())
                .filter(Boolean),
              amount_eur: Number(missedAmount) || 0,
            });
          }}
          className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs"
        >
          <span className="md:col-span-12 font-mono text-[10px] uppercase text-amber-300 font-bold flex items-center gap-1.5">
            <PlusCircle className="w-3.5 h-3.5" /> Raise Missed Finding (Human Intervener — Clickable Ref Mandatory)
          </span>
          <input
            value={missedTitle}
            onChange={(e) => setMissedTitle(e.target.value)}
            placeholder="Missed finding title..."
            className="md:col-span-3 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
          />
          <input
            type="number"
            value={missedAmount}
            onChange={(e) => setMissedAmount(e.target.value)}
            placeholder="Amount (€)"
            className="md:col-span-2 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-amber-200"
          />
          <input
            value={missedRef}
            onChange={(e) => setMissedRef(e.target.value)}
            placeholder="Source Ref (e.g. AP-062, FS-P2-CA)"
            className="md:col-span-2 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-cyan-200"
          />
          <input
            value={missedReason}
            onChange={(e) => setMissedReason(e.target.value)}
            placeholder="Circumstances & reason..."
            className="md:col-span-3 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
          />
          <button
            type="submit"
            disabled={busy || !missedTitle.trim() || !missedRef.trim() || !missedReason.trim()}
            className="md:col-span-2 rounded-lg bg-indigo-500 hover:bg-indigo-400 px-3 py-1.5 font-extrabold text-white disabled:opacity-45"
          >
            Log Missed Finding
          </button>
        </form>

        {/* Logged Interventions History */}
        {(run.human_interventions?.length ?? 0) > 0 && (
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase text-indigo-300 font-bold">
              Recorded Human Interventions ({run.human_interventions.length})
            </div>
            {run.human_interventions.map((h) => (
              <div
                key={h.id}
                className="rounded-lg border border-indigo-500/35 bg-indigo-950/25 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-mono text-indigo-300 font-bold">{h.id}</span> ·{' '}
                  <span className="uppercase font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-amber-300">
                    {h.action.replace(/_/g, ' ')}
                  </span>{' '}
                  <strong className="text-white">{h.title}</strong> —{' '}
                  <span className="text-slate-300">{h.rationale}</span>
                </div>
                <span className="font-mono text-[10px] text-slate-400">
                  {h.actor_name} ({h.actor_role})
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
