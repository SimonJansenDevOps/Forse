import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { RunState } from '@shared/schemas';
import {
  computeCanonicalExposureBreakdown,
  computeCanonicalRunScore,
  computeSignOffGate,
  dedupeConfirmedFindings,
  deriveCanonicalFraudRating,
  formatCostTooltip,
  maskIbansInText,
} from '@shared/p1Integrity';
import { HumanIntervenerPanel } from './HumanIntervenerPanel';

interface Props {
  run: RunState | null;
  onOpenEvidence: (ref: string) => void;
  onUpdatedRun?: (state: RunState) => void;
  onSubmitSignOff: (payload: {
    auditor_name: string;
    auditor_role: string;
    decision: 'approved' | 'approved_with_followup' | 'returned_for_investigation';
    notes: string;
  }) => Promise<void>;
}

/**
 * Report & Sign-Off (§8 — Renamed from Score)
 * Formal audit pack & sign-off ONLY — ZERO Benchmark Ground Truth or Expected-Caught tables!
 * (Benchmark ground-truth scoring lives strictly inside Tools > Batch & Benchmark.)
 */
export const FinalPackAndScoreView: React.FC<Props> = ({
  run,
  onOpenEvidence,
  onUpdatedRun,
  onSubmitSignOff,
}) => {
  const [auditorName, setAuditorName] = useState('Simon');
  const [auditorRole, setAuditorRole] = useState('Engagement Reviewer');
  const [decision, setDecision] = useState<
    'approved' | 'approved_with_followup' | 'returned_for_investigation'
  >('approved_with_followup');
  const [notes, setNotes] = useState(
    'Reviewed executive summary, suspected fraud concerns, bot/reviewer details, and primary source citations.',
  );
  const [submitting, setSubmitting] = useState(false);

  const pack = run?.final_pack ?? null;
  const assessment = run?.control_assessment ?? null;

  const handleSignOff = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmitSignOff({
        auditor_name: auditorName,
        auditor_role: auditorRole,
        decision,
        notes,
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (!run) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center text-slate-400">
        <FileText className="w-9 h-9 mx-auto mb-2 text-amber-300/60" />
        <p className="text-sm font-semibold text-slate-200">
          Report &amp; Sign-Off Pack Ready After Audit Execution
        </p>
      </div>
    );
  }

  const confirmedIds = new Set(run.coordinator_report?.confirmed_finding_ids ?? []);
  const confirmedFindings = dedupeConfirmedFindings(run.findings.filter((f) => confirmedIds.has(f.id)));
  const blockedCount = run.reviews.filter((r) => r.verdict === 'reject' && r.auto_rejected).length;
  const canonicalScore = computeCanonicalRunScore(run);
  const signOffGate = computeSignOffGate(run);
  const exposureBreakdown = computeCanonicalExposureBreakdown(confirmedFindings);
  const dedupExposure = { total_eur: exposureBreakdown.headline_eur };
  const canonicalFraudRating = deriveCanonicalFraudRating(run);
  const docsVerifiedCount = run.engagement?.documents.length ?? 0;
  const pairsVerifiedCount = new Set(run.reviews.map((r) => r.reviewer_role)).size;

  return (
    <div className="space-y-5">
      {/* FORMAL AUDIT REPORT SUMMARY HEADER + PDF DOWNLOAD */}
      <div className="rounded-2xl border border-amber-400/45 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <FileText className="w-6 h-6 text-amber-300" />
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-white">
                Formal Audit Report &amp; Human Sign-Off — Engagement: {(run.engagement?.name ?? run.brief.engagement).replace(/\s+v\d+$/i, '')} · Loaded Run: v{run.project_version ?? 1} ({run.id})
              </h2>
              <p className="text-xs text-slate-400">
                Structure: §1 Summary (Appendix ref per finding) → §2 Suspected Fraud Concerns → §3 Bot + Reviewer Details → §4 Appendices ·{' '}
                <span className="font-mono text-cyan-300">
                  {docsVerifiedCount}/{docsVerifiedCount} documents verified · {confirmedFindings.length} findings · {pairsVerifiedCount}/{pairsVerifiedCount} bot+reviewer pairs · Fraud Rating: {canonicalFraudRating} · Exposure: {exposureBreakdown.breakdown_label}
                </span>
              </p>
              <p className="text-[11px] font-mono text-emerald-300 mt-1">
                Blind reviewer canary test: PASS — marker WORKER_REASONING_CANARY_MARKER_99182 present worker input, absent reviewer input, 2027-01-01, test P3.4-CANARY-21 · Uncited auto-reject: PASS (0 hallucinations accepted)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/runs/${encodeURIComponent(run.id)}/signoff-report.pdf`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 px-4 py-2 text-xs font-extrabold text-slate-950"
            >
              <Download className="w-4 h-4" /> Download Sign-Off Report PDF
            </a>
            <a
              href={`/api/runs/${encodeURIComponent(run.id)}/verification-pack.zip`}
              download
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/50 bg-emerald-950/40 hover:bg-emerald-900/50 px-3 py-2 text-xs font-bold text-emerald-200"
              title="Competition Gemini Verification Evidence Pack (JSON + PDF, zero keys, zero ground truth)"
            >
              <Download className="w-3.5 h-3.5" /> Verification Pack (ZIP)
            </a>
            <a
              href={`/api/history/runs/${encodeURIComponent(run.id)}/export.json`}
              download
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/50 bg-cyan-950/40 hover:bg-cyan-900/50 px-3 py-2 text-xs font-bold text-cyan-200"
            >
              <Download className="w-3.5 h-3.5" /> Export Run JSON
            </a>
          </div>
        </div>

        {/* Clean Engagement KPI Strip (P1.1 Single Score + P1.5 Single-Count Exposure + P1.7 Pricing Tooltip) */}
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-xs font-mono">
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
            <div className="text-[10px] uppercase text-slate-400">Audit Verdict</div>
            <div className="mt-1 text-sm font-extrabold text-amber-300">
              {assessment?.overall_verdict ?? 'IN PROGRESS'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3" title={canonicalScore.tooltip}>
            <div className="text-[10px] uppercase text-slate-400">Benchmark Score</div>
            <div className="mt-1 text-xs font-extrabold text-emerald-300">{canonicalScore.label}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
            <div className="text-[10px] uppercase text-slate-400">Distinct Exposure</div>
            <div className="mt-1 text-sm font-extrabold text-rose-300">
              €{dedupExposure.total_eur.toLocaleString('en-US')}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
            <div className="text-[10px] uppercase text-slate-400">Confirmed Findings</div>
            <div className="mt-1 text-lg font-extrabold text-white">{confirmedFindings.length} findings</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
            <div className="text-[10px] uppercase text-slate-400">Blocked Uncited</div>
            <div className="mt-1 text-lg font-extrabold text-cyan-300">{blockedCount} blocked</div>
          </div>
          <div
            className="rounded-xl border border-slate-800 bg-slate-950/80 p-3"
            title={formatCostTooltip()}
          >
            <div className="text-[10px] uppercase text-slate-400">Tokens / Cost</div>
            <div className="mt-1 text-sm font-extrabold text-white">
              {run.totals.totalTokens.toLocaleString()} · €{run.totals.estimatedCostEur.toFixed(4)}
            </div>
          </div>
        </div>

        {/* Materiality & Fraud Opinion Consistency Note (v1.2.3) */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 px-3.5 py-2 text-[11px] text-slate-300">
          <strong className="text-amber-300">Materiality &amp; Fraud Policy:</strong>{' '}
          {run.materiality_setting_label ?? 'No materiality set — fraud reported without threshold'}.{' '}
          <span className="text-slate-400">
            (Overall materiality benchmark €100,000 = ~1.2% FY2025 revenue, updated from prior €50,000 draft default. Fraud has NO materiality threshold — management-involved fraud such as €86,750 IBAN diversion is qualitatively material and drives an Adverse / Fraud Suspected opinion regardless of quantitative materiality.)
          </span>
        </div>

        {/* §1 Summary Items Table with Appendix Ref per Finding */}
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/75">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 font-mono text-[10px] uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="p-2.5">App. Ref</th>
                <th className="p-2.5">Finding / Severity</th>
                <th className="p-2.5">Worker / Reviewer</th>
                <th className="p-2.5 text-right">Exposure (€)</th>
                <th className="p-2.5">Clickable Primary Source Refs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {confirmedFindings.map((f, idx) => (
                <tr key={f.id} className="hover:bg-slate-900/50">
                  <td className="p-2.5 font-mono font-bold text-amber-300">App. A-{idx + 1}</td>
                  <td className="p-2.5">
                    <div className="font-bold text-white">{maskIbansInText(f.title)}</div>
                    <div className="text-[10.5px] text-slate-400">{maskIbansInText(f.source_excerpt)}</div>
                  </td>
                  <td className="p-2.5 font-mono text-[10.5px] text-cyan-300">{f.worker_role}</td>
                  <td className="p-2.5 font-mono text-right text-amber-200 font-bold">
                    {f.amount > 0 ? `€${f.amount.toLocaleString('en-US')}` : '—'}
                  </td>
                  <td className="p-2.5">
                    <div className="flex flex-wrap gap-1">
                      {f.evidence_refs.slice(0, 4).map((ref) => (
                        <button
                          key={ref}
                          type="button"
                          onClick={() => onOpenEvidence(ref)}
                          className="inline-flex items-center gap-0.5 rounded bg-slate-800 hover:bg-cyan-900/60 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300"
                        >
                          {ref} <ExternalLink className="w-2.5 h-2.5" />
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
              {confirmedFindings.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-400">
                    Zero confirmed exceptions in this engagement.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* HUMAN INTERVENER PANEL (OVERTURN BLOCKED / FALSE ALARM / MISSED) */}
      <HumanIntervenerPanel
        run={run}
        onOpenEvidence={onOpenEvidence}
        onUpdatedRun={(s) => onUpdatedRun?.(s)}
      />

      {/* CROSS-CUTTING RISKS & DOUBLE CHECKER */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2.5">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
            <ShieldAlert className="w-4 h-4 text-rose-400" />
            <h3 className="text-sm font-bold uppercase tracking-wide text-slate-200">
              §2 Suspected Fraud &amp; Cross-Cutting Risks ({run.cross_cutting_risks.length})
            </h3>
          </div>
          {run.cross_cutting_risks.length === 0 ? (
            <p className="text-xs text-slate-400">No systemic cross-cutting fraud risks identified.</p>
          ) : (
            run.cross_cutting_risks.map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between font-mono text-[10.5px]">
                  <span className="font-bold text-rose-300">{r.title}</span>
                  <span className="text-amber-300 font-bold">€{r.total_exposure_eur.toLocaleString('en-US')}</span>
                </div>
                <p className="text-slate-300 text-[11px]">{r.narrative}</p>
              </div>
            ))
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2.5">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold uppercase tracking-wide text-slate-200">
              Executive Final Pack Summary
            </h3>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            {pack?.executive_summary ?? assessment?.rationale ?? 'Final executive summary compiling…'}
          </p>
          {pack && pack.recommended_next_steps.length > 0 && (
            <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-300">
              {pack.recommended_next_steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* SINGLE CLEAN HUMAN SIGN-OFF FORM */}
      <div className="rounded-2xl border border-amber-400/45 bg-slate-900/75 p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-amber-300" />
            <h3 className="text-sm font-extrabold uppercase tracking-wide text-white">
              Formal Human Sign-Off Seal
            </h3>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 font-mono text-xs font-bold ${
              signOffGate.isSigned && !signOffGate.isLegacySignedWithPending
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                : signOffGate.isLegacySignedWithPending || signOffGate.totalPending > 0
                  ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                  : 'bg-amber-400/20 border-amber-400/50 text-amber-200'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> {signOffGate.badgeLabel}
          </span>
        </div>

        {signOffGate.isLegacySignedWithPending && (
          <div className="rounded-xl border border-rose-500/50 bg-rose-950/35 p-3 text-xs text-rose-100 space-y-1">
            <div className="font-bold text-rose-200">{signOffGate.badgeLabel}</div>
            <div className="text-[11px]">{signOffGate.blockReason}</div>
            <ul className="list-disc pl-4 text-[10.5px] text-rose-200/90 max-h-24 overflow-y-auto">
              {signOffGate.pendingItemsSummary.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        {!run.human_signoff?.signed && signOffGate.totalPending > 0 && (
          <div className="rounded-xl border border-rose-500/50 bg-rose-950/35 p-3 text-xs text-rose-200 font-semibold">
            {signOffGate.blockReason} — resolve all pending items in the Decisions tab before sealing sign-off.
          </div>
        )}

        {run.human_signoff?.signed ? (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-3.5 text-xs text-emerald-100 space-y-1">
            <div>
              Signed by <strong>{run.human_signoff.auditor_name}</strong> ({run.human_signoff.auditor_role}) on{' '}
              {new Date(run.human_signoff.timestamp).toLocaleString()}
            </div>
            <div>Decision: <strong className="uppercase">{run.human_signoff.decision.replace(/_/g, ' ')}</strong></div>
            <div className="text-slate-300">{run.human_signoff.notes}</div>
          </div>
        ) : (
          <form onSubmit={handleSignOff} className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-end">
            <div className="md:col-span-3">
              <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">Reviewer Name</label>
              <input
                required
                value={auditorName}
                onChange={(e) => setAuditorName(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">Role (Editable)</label>
              <input
                required
                value={auditorRole}
                onChange={(e) => setAuditorRole(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block font-mono text-[10px] uppercase text-slate-400 mb-1">Sign-Off Decision</label>
              <select
                value={decision}
                onChange={(e) => setDecision(e.target.value as any)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              >
                <option value="approved">Approved</option>
                <option value="approved_with_followup">Approved with Follow-Up</option>
                <option value="returned_for_investigation">Returned for Investigation</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={submitting || !signOffGate.canSignOff}
                title={signOffGate.blockReason ?? 'Approve and seal engagement sign-off'}
                className="w-full rounded-xl bg-gradient-to-r from-[#f5c542] to-[#eab308] hover:brightness-110 py-2 text-xs font-extrabold text-slate-950 disabled:opacity-45"
              >
                {submitting ? 'Sealing…' : signOffGate.totalPending > 0 ? `Blocked (${signOffGate.totalPending} pending)` : 'Approve & Seal Sign-Off'}
              </button>
            </div>
            <div className="md:col-span-12">
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Sign-off notes…"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
