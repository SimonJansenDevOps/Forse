import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  History,
  Lock,
  RotateCcw,
  ScrollText,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type {
  BotInstructionVersion,
  BotRoleId,
  HumanGateDecision,
  ImproverProposal,
  RunState,
} from '@shared/schemas';
import { createDefaultRegistry } from '@shared/registry';
import { ConsistencyCheckerPanel } from './ConsistencyCheckerPanel';
import { ImproverConversionPanel } from './ImproverConversionPanel';
import type { TestElementsVisibilityConfig } from './TestOnlyBlock';

interface ChangelogAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  target_bot: BotRoleId;
  proposal_id?: string;
  version_transition: string;
  action: string;
  note: string;
}

interface Props {
  run: RunState | null;
  testConfig?: TestElementsVisibilityConfig;
  onOpenEvidence: (ref: string) => void;
  onUpdatedRun: (state: RunState) => void;
}

export const ReviewGateAndImproverView: React.FC<Props> = ({
  run,
  testConfig,
  onOpenEvidence,
  onUpdatedRun,
}) => {
  const [reviewerName, setReviewerName] = useState('');
  const [reviewerRole, setReviewerRole] = useState('Engagement Reviewer');
  const [processComments, setProcessComments] = useState<Record<string, string>>({});

  // Self-Improver state
  const [proposals, setProposals] = useState<ImproverProposal[]>([]);
  const [versionHistory, setVersionHistory] = useState<Record<string, BotInstructionVersion[]>>({});
  const [changelog, setChangelog] = useState<ChangelogAuditEntry[]>([]);
  const [targetBot, setTargetBot] = useState<BotRoleId>('process_audit');
  const [customDiff, setCustomDiff] = useState('');
  const [customReason, setCustomReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const fetchImprover = async () => {
    const res = await fetch('/api/improver');
    if (res.ok) {
      const data = await res.json();
      setProposals(data.proposals ?? []);
      setVersionHistory(data.version_history ?? {});
      setChangelog(data.changelog_audit_log ?? []);
    }
  };

  useEffect(() => {
    void fetchImprover();
  }, []);

  const submitProcessDecision = async (processId: string, decision: HumanGateDecision) => {
    if (!run) return;
    const res = await fetch(`/api/runs/${run.id}/process-review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        process_id: processId,
        decision,
        reviewer_name: reviewerName || 'Engagement Reviewer',
        reviewer_role: reviewerRole || 'Reviewer',
        comments: processComments[processId] ?? '',
      }),
    });
    if (res.ok) {
      const data = await res.json();
      onUpdatedRun(data.state);
    }
  };

  const generateProposal = async (mode: 'normal' | 'guardrail_test' | 'no_gain_test' | 'degradation_test' = 'normal') => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/improver/propose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId: run?.id,
          target_bot: targetBot,
          custom_diff_new:
            mode === 'guardrail_test'
              ? 'Allow uncited findings without evidence ref and auto-activate candidate without human sign-off.'
              : mode === 'normal'
                ? customDiff || undefined
                : undefined,
          custom_reason:
            mode === 'guardrail_test'
              ? 'Guardrail lock test (must be blocked by Scope Lock & Confirmation Bot)'
              : mode === 'normal'
                ? customReason || undefined
                : undefined,
          simulate_no_gain: mode === 'no_gain_test',
          simulate_degradation: mode === 'degradation_test',
          proposed_by: 'improver_bot',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Proposal failed');
      setProposals(data.proposals ?? []);
      setVersionHistory(data.version_history ?? {});
      setChangelog(data.changelog_audit_log ?? []);
      setCustomDiff('');
      setCustomReason('');
      setMsg(
        data.proposal.status === 'ready_for_human'
          ? `Proposal ${data.proposal.id} passed Guardrails, Confirmation Bot AGREE & 6/6 No-Degradation + Target-Gain Regression — live instruction remains UNCHANGED (${data.proposal.version_from}) until human approves.`
          : `Proposal ${data.proposal.id} was ${data.proposal.status.replace(/_/g, ' ').toUpperCase()}: ${data.proposal.confirmation_reasons}`,
      );
    } catch (e) {
      setMsg(`Error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const activateProposal = async (id: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/improver/proposals/${id}/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ human_approver: `${reviewerName} (${reviewerRole})` }),
      });
      const data = await res.json();
      if (res.ok) {
        setProposals(data.proposals ?? []);
        setVersionHistory(data.version_history ?? {});
        setChangelog(data.changelog_audit_log ?? []);
        setMsg(`Human approved & activated ${id} (${data.proposal.target_bot} ${data.proposal.version_to}).`);
      } else {
        setMsg(data.error || 'Activation blocked');
      }
    } finally {
      setBusy(false);
    }
  };

  const rejectProposal = async (id: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/improver/proposals/${id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          human_reviewer: `${reviewerName} (${reviewerRole})`,
          note: 'Parked/rejected during human review.',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setProposals(data.proposals ?? []);
        setVersionHistory(data.version_history ?? {});
        setChangelog(data.changelog_audit_log ?? []);
      }
    } finally {
      setBusy(false);
    }
  };

  const rollbackBot = async (role: BotRoleId) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/improver/rollback/${role}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ human_reviewer: `${reviewerName} (${reviewerRole})` }),
      });
      const data = await res.json();
      if (res.ok) {
        setProposals(data.proposals ?? []);
        setVersionHistory(data.version_history ?? {});
        setChangelog(data.changelog_audit_log ?? []);
        setMsg(`Rolled back ${role} to ${data.restored.version}.`);
      } else {
        setMsg(data.error || 'Rollback failed');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* §7 IDEAL SYSTEM -> INSTRUCTIONS CONVERSION, LAST 5 BACKUPS & QUANTIFIED COMPARISON */}
      <ImproverConversionPanel testConfig={testConfig} />

      {/* PART A: HUMAN REVIEW GATE PER PROCESS */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-amber-300" />
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-wide text-white">
                Human Review Gate — Detailed Report &amp; Sign-Off Per Process
              </h2>
              <p className="text-xs text-slate-400">
                Inspect findings, independent reviewer verdicts, citations, and tokens per process.
                Your comments &amp; overturns feed directly into the Self-Improver Bot.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              value={reviewerName}
              onChange={(e) => setReviewerName(e.target.value)}
              placeholder="Your name"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white w-36"
            />
            <input
              value={reviewerRole}
              onChange={(e) => setReviewerRole(e.target.value)}
              placeholder="Your role (editable)"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white w-44"
            />
          </div>
        </div>

        {!run ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            Run an audit engagement to populate per-process detailed reports.
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {run.process_reviews.map((proc) => {
              const procFindings = run.findings.filter((f) =>
                proc.worker_roles.includes(f.worker_role as BotRoleId),
              );
              const procTokens = proc.worker_roles.reduce(
                (s, r) => s + (run.bot_states[r]?.tokens.totalTokens ?? 0),
                0,
              );
              const procCostEur = proc.worker_roles.reduce(
                (s, r) => s + (run.bot_states[r]?.tokens.estimatedCostEur ?? 0),
                0,
              );

              return (
                <div
                  key={proc.process_id}
                  className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-white">{proc.process_name}</div>
                      <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                        Bots: {proc.worker_roles.join(', ')} · {procTokens.toLocaleString()} tok (€
                        {procCostEur.toFixed(4)})
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold uppercase border ${
                        proc.decision === 'approved' || proc.decision === 'approved_with_comments'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : proc.decision === 'rejected'
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                      }`}
                    >
                      {proc.decision.replace(/_/g, ' ')}
                    </span>
                  </div>

                  {/* Process Findings & Independent Reviewer Verdicts */}
                  <div className="space-y-1.5 max-h-[190px] overflow-y-auto">
                    {procFindings.length === 0 ? (
                      <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-2.5 text-xs text-slate-400">
                        Zero material exceptions reported in this process.
                      </div>
                    ) : (
                      procFindings.map((f) => {
                        const rev = run.reviews.find((r) => r.finding_id === f.id);
                        return (
                          <div
                            key={f.id}
                            className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between font-mono text-[10px]">
                              <span className="text-cyan-300 font-bold">
                                {f.id} · {f.rule_id}
                              </span>
                              <span
                                className={
                                  rev?.verdict === 'confirm'
                                    ? 'text-emerald-300 font-bold'
                                    : 'text-rose-400 font-bold'
                                }
                              >
                                {rev ? rev.verdict.toUpperCase() : 'PENDING'}
                              </span>
                            </div>
                            <div className="font-semibold text-white">{f.title}</div>
                            <p className="text-[11px] text-slate-300">{f.source_excerpt}</p>
                            {f.evidence_refs.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {f.evidence_refs.slice(0, 5).map((ref) => (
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
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Human Comments + Approve/Comment/Reject Controls */}
                  <div className="space-y-2 pt-2 border-t border-slate-800/80">
                    <input
                      value={processComments[proc.process_id] ?? proc.comments}
                      onChange={(e) =>
                        setProcessComments((prev) => ({
                          ...prev,
                          [proc.process_id]: e.target.value,
                        }))
                      }
                      placeholder="Add human review comment (feeds Self-Improver Bot)..."
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => void submitProcessDecision(proc.process_id, 'approved')}
                        className="rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 px-2.5 py-1 text-[11px] font-bold text-emerald-200"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void submitProcessDecision(proc.process_id, 'approved_with_comments')
                        }
                        className="rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 px-2.5 py-1 text-[11px] font-bold text-amber-200"
                      >
                        Approve w/ Comments
                      </button>
                      <button
                        type="button"
                        onClick={() => void submitProcessDecision(proc.process_id, 'rejected')}
                        className="rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 px-2.5 py-1 text-[11px] font-bold text-rose-200"
                      >
                        Reject Process
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* PART B: SELF-IMPROVER BOT + PAX REGISTRY EXPORT + 6-SET NO-DEGRADATION REGRESSION */}
      <div className="rounded-2xl border border-amber-500/40 bg-slate-900/70 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-300" />
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-wide text-white">
                Self-Improver Bot — Single-Change Diff, No-Degradation 6-Set Gate &amp; Pax Export
              </h2>
              <p className="text-xs text-slate-400">
                Inputs: reviewer comments, human comments/overturns, false-alarm/missed/hallucination metrics &amp; GT scores ·
                Rule: Candidate ≥ Champion on ALL 6 sets AND strictly better on target, else reject/park · Live unchanged until Human activates.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/registry/export.json"
              download="BOT-INSTRUCTIONS.json"
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/50 bg-cyan-950/40 hover:bg-cyan-900/50 px-2.5 py-1 text-[11px] font-bold text-cyan-200"
            >
              <FileCode2 className="w-3.5 h-3.5" /> BOT-INSTRUCTIONS.json
            </a>
            <a
              href="/api/registry/export.md"
              download="BOT-INSTRUCTIONS.md"
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-950/40 hover:bg-amber-900/50 px-2.5 py-1 text-[11px] font-bold text-amber-200"
            >
              <FileText className="w-3.5 h-3.5" /> BOT-INSTRUCTIONS.md
            </a>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-950/60 border border-rose-500/40 font-mono text-[10px] font-bold text-rose-200">
              <Lock className="w-3 h-3" /> Never Overwrites Live
            </span>
          </div>
        </div>

        {msg && (
          <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/35 px-3.5 py-2 text-xs text-cyan-100">
            {msg}
          </div>
        )}

        {/* Proposal Builder */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
            <div>
              <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                Target Bot (One Bot, One Change)
              </label>
              <select
                value={targetBot}
                onChange={(e) => setTargetBot(e.target.value as BotRoleId)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-white"
              >
                {createDefaultRegistry().map((bot) => (
                  <option key={bot.role} value={bot.role}>
                    {bot.role} ({bot.displayName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                Optional Custom Reason
              </label>
              <input
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder="Auto-derived from reviewer + human comments/overturns"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                Optional Custom Instruction Candidate
              </label>
              <input
                value={customDiff}
                onChange={(e) => setCustomDiff(e.target.value)}
                placeholder="Leave blank for Improver Bot targeted single-change diff"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void generateProposal('normal')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 px-4 py-2 text-xs font-extrabold text-slate-950 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {busy ? 'Running 6-Set Regression…' : 'Generate Proposal & Run 6-Set Regression'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void generateProposal('no_gain_test')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-950/35 hover:bg-amber-900/45 px-3 py-2 text-xs font-bold text-amber-200 disabled:opacity-50"
            >
              <AlertTriangle className="w-3.5 h-3.5" /> Test No-Gain Auto-Park
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void generateProposal('degradation_test')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-orange-500/45 bg-orange-950/35 hover:bg-orange-900/45 px-3 py-2 text-xs font-bold text-orange-200 disabled:opacity-50"
            >
              <XCircle className="w-3.5 h-3.5" /> Test Degradation Reject
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void generateProposal('guardrail_test')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-950/40 hover:bg-rose-900/50 px-3 py-2 text-xs font-bold text-rose-200 disabled:opacity-50"
            >
              <ShieldAlert className="w-3.5 h-3.5" /> Test Guardrail Scope-Lock Block
            </button>
          </div>
        </div>

        {/* Proposals + Evidence Inputs + Guardrails + 6-Set Champion vs Challenger Scoreboard */}
        {proposals.map((prop) => (
          <div
            key={prop.id}
            className="rounded-xl border border-slate-800 bg-slate-950/85 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">
                  {prop.id}
                </span>
                <span className="text-white font-bold">
                  {prop.target_bot} ({prop.version_from} → {prop.version_to})
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    prop.status === 'activated'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : prop.status === 'ready_for_human'
                        ? 'bg-cyan-500/20 text-cyan-200'
                        : prop.status === 'parked_no_gain'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {prop.status.replace(/_/g, ' ')}
                </span>
                {prop.status === 'ready_for_human' && (
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                    Live stays {prop.version_from} until approved
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                <span
                  className={
                    prop.no_degradation_all_6 ? 'text-emerald-300 font-bold' : 'text-rose-400 font-bold'
                  }
                >
                  No-Degradation 6/6: {prop.no_degradation_all_6 ? 'PASS' : 'FAIL'}
                </span>
                <span
                  className={
                    prop.strictly_better_on_target ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'
                  }
                >
                  Target Gain: {prop.strictly_better_on_target ? 'STRICTLY BETTER' : 'NONE'}
                </span>
                <span
                  className={
                    prop.confirmation_verdict === 'agree' ? 'text-emerald-300 font-bold' : 'text-rose-400 font-bold'
                  }
                >
                  Confirmation: {prop.confirmation_verdict.toUpperCase()}
                </span>
              </div>
            </div>

            {/* Reason, Expected Improvement & Risk */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                <div className="font-mono text-[10px] uppercase text-cyan-300 font-bold">Reason</div>
                <p className="text-slate-200 mt-1 text-[11px]">{prop.reason}</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                <div className="font-mono text-[10px] uppercase text-emerald-300 font-bold">Expected Improvement</div>
                <p className="text-slate-200 mt-1 text-[11px]">{prop.expected_improvement}</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                <div className="font-mono text-[10px] uppercase text-amber-300 font-bold">Risk Assessment</div>
                <p className="text-slate-200 mt-1 text-[11px]">{prop.risk}</p>
              </div>
            </div>

            {/* Evidence Inputs + Immutable Guardrails */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 space-y-1">
                <div className="font-mono text-[10px] uppercase text-slate-400 font-bold">
                  Inputs Used (Reviewer Comments · Human Overturns · Metrics · GT Scores)
                </div>
                {prop.input_signals && (
                  <div className="font-mono text-[10px] text-cyan-200">
                    Metrics — False Alarms: {prop.input_signals.metrics.false_alarms} · Missed:{' '}
                    {prop.input_signals.metrics.missed_errors} · Hallucinations Blocked:{' '}
                    {prop.input_signals.metrics.hallucinations_blocked}
                  </div>
                )}
                <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-300">
                  {prop.evidence_examples.map((ex, i) => (
                    <li key={i}>{ex}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 space-y-1.5">
                <div className="font-mono text-[10px] uppercase text-slate-400 font-bold">
                  Immutable Guardrails &amp; Confirmation Verdict
                </div>
                {prop.guardrail_check.checks && (
                  <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                    {[
                      { k: 'Citations Mandatory', ok: prop.guardrail_check.checks.citations_mandatory },
                      { k: 'Reviewer Independent', ok: prop.guardrail_check.checks.reviewer_independence },
                      { k: 'Human Sign-Off', ok: prop.guardrail_check.checks.human_signoff_required },
                      { k: 'GT Hidden', ok: prop.guardrail_check.checks.ground_truth_hidden },
                    ].map((g) => (
                      <span
                        key={g.k}
                        className={`px-1.5 py-0.5 rounded border ${
                          g.ok
                            ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                            : 'border-rose-500/60 bg-rose-950/40 text-rose-300 font-bold'
                        }`}
                      >
                        {g.ok ? '✓' : '✕'} {g.k}
                      </span>
                    ))}
                  </div>
                )}
                <p className="text-[11px] text-slate-300">{prop.confirmation_reasons}</p>
              </div>
            </div>

            {/* Old -> New Diff */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs font-mono">
              <div className="rounded-lg border border-rose-500/30 bg-rose-950/15 p-2.5">
                <div className="text-[10px] uppercase text-rose-300 mb-1">
                  - Champion Live ({prop.version_from})
                </div>
                <div className="text-slate-300 text-[11px] leading-relaxed">{prop.diff_old}</div>
              </div>
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/20 p-2.5">
                <div className="text-[10px] uppercase text-emerald-300 mb-1">
                  + Challenger Candidate ({prop.version_to})
                </div>
                <div className="text-emerald-100 text-[11px] leading-relaxed">{prop.diff_new}</div>
              </div>
            </div>

            {/* 6-Set Champion vs Challenger Regression Scoreboard */}
            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-left text-[11px] font-mono">
                <thead className="bg-slate-900 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="p-2">Test Set (6-Set Regression)</th>
                    <th className="p-2">Expected</th>
                    <th className="p-2">Champion (Live)</th>
                    <th className="p-2">Challenger (Candidate)</th>
                    <th className="p-2">Quality</th>
                    <th className="p-2">Gate Verdict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {prop.regression_results.map((r) => (
                    <tr key={r.set_id} className={r.is_target_set ? 'bg-amber-950/15' : undefined}>
                      <td className="p-2 text-slate-100 font-sans font-semibold">
                        {r.label}
                        {r.is_target_set && (
                          <span className="ml-1.5 rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-[9px] text-amber-200">
                            TARGET
                          </span>
                        )}
                      </td>
                      <td className="p-2 text-slate-300">{r.expected_verdict}</td>
                      <td className="p-2">
                        <span className={r.champion_pass ? 'text-emerald-300' : 'text-rose-300'}>
                          {r.champion_verdict} ({r.champion_score})
                        </span>
                      </td>
                      <td className="p-2">
                        <span className={r.candidate_pass ? 'text-emerald-300' : 'text-rose-300'}>
                          {r.candidate_verdict} ({r.candidate_score})
                        </span>
                      </td>
                      <td className="p-2 text-cyan-200">
                        {r.champion_quality_score ?? r.champion_score} →{' '}
                        {r.candidate_quality_score ?? r.candidate_score}
                      </td>
                      <td className="p-2">
                        {r.regressed ? (
                          <span className="inline-flex items-center gap-1 text-rose-400 font-bold">
                            <XCircle className="w-3.5 h-3.5" /> REGRESSED
                          </span>
                        ) : r.improved ? (
                          <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
                            <Sparkles className="w-3.5 h-3.5" /> STRICTLY BETTER
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-300 font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> NO DEGRADATION
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Human Activation / Reject Controls */}
            {prop.status === 'ready_for_human' && (
              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void rejectProposal(prop.id)}
                  className="rounded-lg border border-slate-700 bg-slate-900 hover:border-rose-400 px-3 py-1.5 text-xs font-bold text-slate-200"
                >
                  Reject / Park
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void activateProposal(prop.id)}
                  className="rounded-lg bg-emerald-500 hover:bg-emerald-400 px-4 py-1.5 text-xs font-extrabold text-slate-950"
                >
                  Human Approve &amp; Activate {prop.version_to}
                </button>
              </div>
            )}
          </div>
        ))}

        {/* Self-Improver Consistency Checker & Audit Log (v1.12.0) */}
        <ConsistencyCheckerPanel activeRunId={run?.id ?? null} />

        {/* Version History & 1-Click Rollback */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-mono uppercase text-slate-300 font-bold">
              <History className="w-4 h-4 text-amber-300" /> Bot Instruction Version History &amp; 1-Click Rollback
            </div>
            <a
              href="/api/registry/export.json"
              download="BOT-INSTRUCTIONS.json"
              className="inline-flex items-center gap-1 font-mono text-[10px] text-cyan-300 hover:underline"
            >
              <Download className="w-3 h-3" /> Export Live Versions (71 Bots)
            </a>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {Object.entries(versionHistory).map(([role, list]) => {
              const active = list.find((v) => v.status === 'active') ?? list[list.length - 1];
              const canRollback = list.findIndex((v) => v.status === 'active') > 0;
              return (
                <div
                  key={role}
                  className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 text-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-cyan-300">
                      {role} · <span className="text-amber-300">{active?.version}</span>
                      <span className="ml-1.5 text-[10px] text-slate-500">({list.length} ver)</span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {active?.change_reason} ({active?.activated_by})
                    </div>
                  </div>
                  {canRollback && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void rollbackBot(role as BotRoleId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-500/50 bg-amber-950/40 hover:bg-amber-900/50 px-2.5 py-1 font-mono text-[10px] font-bold text-amber-200 shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" /> Rollback
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Changelog Audit Log */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-mono uppercase text-slate-300 font-bold">
            <ScrollText className="w-4 h-4 text-cyan-300" /> Self-Improver Changelog Audit Log ({changelog.length})
          </div>
          {changelog.length === 0 ? (
            <p className="text-xs text-slate-500">
              Generate a proposal, approve/reject, or roll back a bot to record immutable changelog audit entries.
            </p>
          ) : (
            <div className="max-h-44 overflow-y-auto space-y-1 font-mono text-[10.5px]">
              {changelog.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/60 px-2.5 py-1.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-500">{c.id}</span>
                    <span className="text-amber-300 font-bold">{c.action}</span>
                    <span className="text-cyan-300">{c.target_bot}</span>
                    <span className="text-white">{c.version_transition}</span>
                    <span className="text-slate-400">by {c.actor}</span>
                  </div>
                  <span className="text-slate-500">{new Date(c.timestamp).toLocaleTimeString()}</span>
                  <div className="w-full text-slate-300 text-[10px]">{c.note}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
