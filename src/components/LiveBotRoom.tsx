import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  Cpu,
  ExternalLink,
  MessageSquareWarning,
  ShieldAlert,
  Sparkles,
  Terminal,
  XCircle,
} from 'lucide-react';
import type { BotAssignment, BotRoleId, BotRoomMessage, RunState } from '@shared/schemas';
import { BotHierarchyCanvas } from './BotHierarchyCanvas';

interface Props {
  run: RunState | null;
  assignments: BotAssignment[];
  onOpenEvidence: (ref: string) => void;
  onResolveEscalation: (payload: { decided_by: string; choice: string; notes: string }) => Promise<void>;
  onJumpToTab: (tab: string) => void;
}

function badgeForKind(kind: BotRoomMessage['kind']) {
  switch (kind) {
    case 'disagreement':
      return { label: 'DISAGREE', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' };
    case 'escalation':
      return { label: 'ESCALATION', cls: 'bg-rose-500/25 text-rose-200 border-rose-500/60' };
    case 'review_reject':
      return { label: 'REJECTED', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/50' };
    case 'review_confirm':
      return { label: 'CONFIRMED', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' };
    case 'decision':
      return { label: 'DECISION', cls: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40' };
    case 'worker_finding':
      return { label: 'FINDING', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' };
    case 'handoff':
      return { label: 'HANDOFF', cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' };
    case 'risk':
      return { label: 'RISK', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' };
    case 'double_check':
      return { label: 'DOUBLE-CHECK', cls: 'bg-violet-500/20 text-violet-300 border-violet-500/40' };
    case 'final_review':
      return { label: 'FINAL PACK', cls: 'bg-emerald-500/25 text-emerald-200 border-emerald-400/50' };
    case 'human':
      return { label: 'HUMAN GATE', cls: 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/50' };
    default:
      return { label: kind.toUpperCase(), cls: 'bg-slate-700/50 text-slate-300 border-slate-600' };
  }
}

export const LiveBotRoom: React.FC<Props> = ({
  run,
  assignments,
  onOpenEvidence,
  onResolveEscalation,
  onJumpToTab,
}) => {
  const [selectedBot, setSelectedBot] = useState<BotRoleId | null>(null);
  const [filter, setFilter] = useState<'all' | 'debates' | 'findings' | 'handoffs'>('all');
  const [escalationChoice, setEscalationChoice] = useState(
    'Approve Expanded Deterministic Scope (Option A + Fraud/Cut-Off Testing) and Classify Unapproved AP > €25k as Material Control Exceptions',
  );
  const [escalationBy, setEscalationBy] = useState('Simon (Engagement Partner)');
  const [escalationNotes, setEscalationNotes] = useState(
    'Proceed immediately with full population testing; flag deputy DoA gap in Management Letter.',
  );
  const [submittingEsc, setSubmittingEsc] = useState(false);

  const pendingEscalation = run?.decisions.find((d) => d.escalation === 'human_required');

  const filteredMessages = useMemo(() => {
    const list = run?.messages ?? [];
    return list
      .filter((m) => {
        if (selectedBot && m.from_bot !== selectedBot && m.to_bot !== selectedBot) {
          return false;
        }
        if (filter === 'debates') {
          return ['disagreement', 'escalation', 'review_reject', 'decision', 'human'].includes(m.kind);
        }
        if (filter === 'findings') {
          return ['worker_finding', 'review_confirm', 'review_reject', 'risk', 'double_check'].includes(
            m.kind,
          );
        }
        if (filter === 'handoffs') {
          return m.kind === 'handoff' || m.kind === 'coordinator';
        }
        return true;
      })
      .slice()
      .reverse();
  }, [run?.messages, selectedBot, filter]);

  const handleEscalateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingEsc(true);
    try {
      await onResolveEscalation({
        decided_by: escalationBy,
        choice: escalationChoice,
        notes: escalationNotes,
      });
    } finally {
      setSubmittingEsc(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Human Escalation Alert Banner when Leader & Confirmation split twice */}
      {run?.status === 'awaiting_human_escalation' && pendingEscalation && (
        <form
          onSubmit={handleEscalateSubmit}
          className="rounded-2xl border-2 border-rose-500/80 bg-rose-950/50 p-5 shadow-[0_0_32px_rgba(244,63,94,0.25)] space-y-4"
        >
          <div className="flex items-start gap-3">
            <AlertOctagon className="w-7 h-7 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 text-[11px] font-mono font-bold uppercase rounded bg-rose-500 text-white">
                  Bots Halted — Split Twice
                </span>
                <span className="text-xs font-mono text-rose-200">{pendingEscalation.id}</span>
              </div>
              <h3 className="text-lg font-bold text-white">
                Human Escalation Required: {pendingEscalation.topic}
              </h3>
              <p className="text-sm text-rose-100/90">
                <strong>Confirmation Bot Round 2 Disagreement:</strong>{' '}
                {pendingEscalation.confirmation_reasons}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-mono uppercase text-rose-200 mb-1">
                Human Decision Maker
              </label>
              <input
                value={escalationBy}
                onChange={(e) => setEscalationBy(e.target.value)}
                className="w-full rounded-lg border border-rose-500/40 bg-slate-950/80 px-3 py-2 text-sm text-white focus:outline-none focus:border-rose-400"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-mono uppercase text-rose-200 mb-1">
                Governing Ruling
              </label>
              <select
                value={escalationChoice}
                onChange={(e) => setEscalationChoice(e.target.value)}
                className="w-full rounded-lg border border-rose-500/40 bg-slate-950/80 px-3 py-2 text-sm text-white focus:outline-none focus:border-rose-400"
              >
                <option value="Approve Expanded Deterministic Scope (Option A + Fraud/Cut-Off Testing) and Classify Unapproved AP > €25k as Material Control Exceptions">
                  Approve Team Leader Revised Scope + Classify Exceptions (Proceed)
                </option>
                <option value="Approve Scope + Flag Unapproved AP > €25k Immediately as Suspected Fraud for Forensic Escalation">
                  Adopt Confirmation Bot Stricter Fraud Classification (Proceed)
                </option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-mono uppercase text-rose-200 mb-1">
              Partner Rationale / Notes
            </label>
            <input
              value={escalationNotes}
              onChange={(e) => setEscalationNotes(e.target.value)}
              className="w-full rounded-lg border border-rose-500/40 bg-slate-950/80 px-3 py-2 text-sm text-white focus:outline-none focus:border-rose-400"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submittingEsc}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-500 hover:bg-rose-400 px-5 py-2.5 text-sm font-bold text-white transition disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submittingEsc ? 'Resuming Bot Team...' : 'Submit Human Ruling & Resume Audit Bots'}
            </button>
          </div>
        </form>
      )}

      {/* Ready for Sign-Off Callout */}
      {run?.status === 'awaiting_human_signoff' && (
        <div className="rounded-2xl border border-emerald-500/60 bg-emerald-950/40 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
            <div>
              <h3 className="font-bold text-emerald-100">
                Final Reviewer Approved Audit Pack — Score:{' '}
                {run.score_report?.planted_caught}/{run.score_report?.planted_total} Planted Errors Caught
                {' · '}Hallucinations Accepted: {run.score_report?.hallucinations_accepted}
              </h3>
              <p className="text-xs text-emerald-200/80">
                Review the Fraud-Path Diagram, Reviewer Disagreements, and submit Human Sign-Off to seal the audit trail.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onJumpToTab('diagrams')}
              className="rounded-lg border border-emerald-400/40 bg-slate-900/80 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-emerald-200"
            >
              Inspect Fraud Path
            </button>
            <button
              type="button"
              onClick={() => onJumpToTab('score')}
              className="rounded-lg bg-emerald-500 hover:bg-emerald-400 px-4 py-1.5 text-xs font-bold text-slate-950"
            >
              Open Score & Human Sign-Off →
            </button>
          </div>
        </div>
      )}

      {/* Interactive 7-Layer Org Canvas */}
      <BotHierarchyCanvas
        run={run}
        assignments={assignments}
        selectedBot={selectedBot}
        onSelectBot={(role) => setSelectedBot((prev) => (prev === role ? null : role))}
      />

      {/* Split Live Bot Room: Left = Live Debate & Execution Feed, Right = Gemini Runtime Network/Call Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Live Bot Argument & Execution Stream */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-slate-900/60 flex flex-col h-[480px]">
          <div className="p-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquareWarning className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-200">
                Live Bot Room Feed
              </h3>
              {selectedBot && (
                <button
                  type="button"
                  onClick={() => setSelectedBot(null)}
                  className="inline-flex items-center gap-1 rounded-full bg-cyan-500/20 border border-cyan-400/40 px-2 py-0.5 text-[11px] font-mono text-cyan-200"
                >
                  Filter: {selectedBot} <XCircle className="w-3 h-3" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1 bg-slate-950/80 p-1 rounded-lg border border-slate-800 text-[11px]">
              {(
                [
                  ['all', 'All'],
                  ['debates', 'Debates & Rejects'],
                  ['findings', 'Findings'],
                  ['handoffs', 'Handoffs'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-2 py-0.5 rounded font-medium transition ${
                    filter === key
                      ? 'bg-cyan-500/20 text-cyan-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
            {filteredMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 px-6">
                <Sparkles className="w-8 h-8 mb-2 text-cyan-500/60" />
                <p className="text-sm font-medium text-slate-300">
                  Bot Room Ready — Noordwind Trading BV Loaded
                </p>
                <p className="text-xs mt-1 max-w-md">
                  Click <strong>Launch Audit Team</strong> above to watch Team Leader, Confirmation
                  Bot, 10 Workers, 10 Independent Reviewers, Coordinator, Risk Identifier, Double
                  Checker, and Final Reviewer debate and verify every euro in real time.
                </p>
              </div>
            ) : (
              filteredMessages.map((msg) => {
                const badge = badgeForKind(msg.kind);
                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl border p-3 transition ${
                      msg.kind === 'review_reject' || msg.kind === 'escalation'
                        ? 'border-rose-500/40 bg-rose-950/20'
                        : msg.kind === 'disagreement'
                          ? 'border-amber-500/40 bg-amber-950/20'
                          : 'border-slate-800 bg-slate-950/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                      <div className="flex items-center gap-1.5">
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="text-cyan-300 font-semibold">{msg.from_bot}</span>
                        {msg.to_bot && (
                          <>
                            <ArrowRight className="w-3 h-3 text-slate-500" />
                            <span className="text-slate-300">{msg.to_bot}</span>
                          </>
                        )}
                      </div>
                      <span className="text-slate-500">
                        {new Date(msg.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-slate-100">{msg.headline}</p>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">{msg.body}</p>
                    {msg.evidence_refs && msg.evidence_refs.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {msg.evidence_refs.map((ref) => (
                          <button
                            key={ref}
                            type="button"
                            onClick={() => onOpenEvidence(ref)}
                            className="inline-flex items-center gap-1 rounded bg-slate-800 hover:bg-cyan-900/60 border border-slate-700 hover:border-cyan-500/50 px-2 py-0.5 text-[11px] font-mono text-cyan-300 transition"
                          >
                            {ref}
                            <ExternalLink className="w-2.5 h-2.5" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Live Gemini Runtime API Call Log */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-900/60 flex flex-col h-[480px]">
          <div className="p-3.5 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-200">
                Gemini Runtime Call Log
              </h3>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                run?.mode === 'live_gemini'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
              }`}
            >
              {run ? (run.mode === 'live_gemini' ? 'LIVE GEMINI API' : 'RECORDED FALLBACK') : 'STANDBY'}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2 font-mono text-[11px]">
            {!run || run.gemini_logs.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 px-4">
                <Cpu className="w-7 h-7 mb-2 text-slate-600" />
                <p className="text-xs">
                  Every schema-validated Gemini API call (model, input/output tokens, latency, retry
                  status, estimated cost) streams here live.
                </p>
              </div>
            ) : (
              run.gemini_logs
                .slice()
                .reverse()
                .map((log) => (
                  <div
                    key={log.id}
                    className={`rounded-lg border p-2.5 ${
                      log.status === 'failed'
                        ? 'border-rose-500/50 bg-rose-950/30'
                        : 'border-slate-800 bg-slate-950/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-cyan-300 font-semibold truncate">
                        {log.id} · {log.bot_role}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] ${
                          log.status === 'failed'
                            ? 'bg-rose-500/20 text-rose-300'
                            : log.retried
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {log.status.toUpperCase()} {log.schema_valid ? '✓JSON' : '✗SCHEMA'}
                      </span>
                    </div>
                    <div className="mt-1 text-slate-400 truncate">{log.purpose}</div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                      <span>model: {log.model}</span>
                      <span>
                        {log.input_tokens}in / {log.output_tokens}out
                      </span>
                      <span className="text-emerald-300">
                        ${log.estimated_cost_usd.toFixed(5)}
                      </span>
                      <span>{log.latency_ms}ms</span>
                    </div>
                    {log.error && (
                      <div className="mt-1.5 text-rose-300 flex items-start gap-1">
                        <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{log.error}</span>
                      </div>
                    )}
                  </div>
                ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
