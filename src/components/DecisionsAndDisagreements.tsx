import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Scale,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { RunState } from '@shared/schemas';
import { SingleHumanGatePanel } from './SingleHumanGatePanel';

interface Props {
  run: RunState | null;
  onOpenEvidence: (ref: string) => void;
  onUpdatedRun?: (state: RunState) => void;
}

function numericIdOrder(id: string): number {
  const m = id.match(/(\d+)/);
  return m ? Number(m[1]) : 9999;
}

export const DecisionsAndDisagreements: React.FC<Props> = ({ run, onOpenEvidence, onUpdatedRun }) => {
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'escalated' | 'acknowledged'>('all');
  const [actorName, setActorName] = useState('');
  const [rationaleMap, setRationaleMap] = useState<Record<string, string>>({});
  const [editValMap, setEditValMap] = useState<Record<string, string>>({});
  const [typOverride, setTypOverride] = useState('');
  const [typRationale, setTypRationale] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const findingsById = useMemo(() => new Map((run?.findings ?? []).map((f) => [f.id, f])), [run]);

  const filteredDecisions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (run?.decisions ?? []).filter((d) => {
      const act = d.human_action?.status ?? 'pending';
      if (filterStatus !== 'all' && act !== filterStatus) return false;
      if (q && !`${d.id} ${d.topic} ${d.leader_decision} ${d.confirmation_reasons}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [run, search, filterStatus]);

  // Sort reviewer challenges numerically by finding ID (FND-001, FND-002...)
  const rejectedReviews = useMemo(
    () =>
      (run?.reviews ?? [])
        .filter((r) => r.verdict !== 'confirm')
        .sort((a, b) => numericIdOrder(a.finding_id) - numericIdOrder(b.finding_id)),
    [run],
  );

  const handleDecisionAction = async (
    decisionId: string,
    status: 'approved' | 'rejected' | 'escalated' | 'acknowledged',
  ) => {
    if (!run) return;
    setErrorMsg(null);
    const owner = actorName.trim();
    const notes = (rationaleMap[decisionId] ?? '').trim();
    if (!owner) {
      setErrorMsg('Enter your Owner name before recording a decision.');
      return;
    }
    if ((status === 'rejected' || status === 'escalated') && !notes) {
      setErrorMsg(`Rationale is required when marking ${decisionId} as ${status}.`);
      return;
    }
    setBusyId(`${decisionId}-${status}`);
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(run.id)}/decisions/${encodeURIComponent(decisionId)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, owner, notes }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not record decision');
        return;
      }
      onUpdatedRun?.(data.state);
    } finally {
      setBusyId(null);
    }
  };

  const handleFieldProposalAction = async (
    field: string,
    decision: 'approve_proposal' | 'keep_initial' | 'edit_value',
  ) => {
    if (!run) return;
    setErrorMsg(null);
    const owner = actorName.trim();
    const rationale = (rationaleMap[`field:${field}`] ?? '').trim();
    if (!owner) {
      setErrorMsg('Enter your Owner name before approving or editing a Team Leader proposal.');
      return;
    }
    if ((decision === 'keep_initial' || decision === 'edit_value') && !rationale) {
      setErrorMsg(`Rationale is required to ${decision === 'keep_initial' ? 'keep initial value' : 'edit proposal'} for ${field}.`);
      return;
    }
    setBusyId(`field-${field}-${decision}`);
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(run.id)}/field-proposals/${encodeURIComponent(field)}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          edited_value: editValMap[field],
          owner,
          rationale,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to update field proposal');
        return;
      }
      onUpdatedRun?.(data.state);
    } finally {
      setBusyId(null);
    }
  };

  const handleTypologyOverride = async () => {
    if (!run) return;
    setErrorMsg(null);
    if (!actorName.trim() || !typOverride.trim() || !typRationale.trim()) {
      setErrorMsg('Owner name, override typology, and rationale are all required.');
      return;
    }
    setBusyId('typology-override');
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(run.id)}/typology/override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          typology: typOverride.trim(),
          owner: actorName.trim(),
          rationale: typRationale.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Override failed');
        return;
      }
      setTypRationale('');
      onUpdatedRun?.(data.state);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* P6 SINGLE HUMAN REVIEW GATE (Unified Approval List + Bulk Apply + Selective Rerun) */}
      {run && <SingleHumanGatePanel run={run} onUpdatedRun={onUpdatedRun} />}

      {/* ACTIONABLE ENGAGEMENT DECISIONS */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-amber-400" />
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-100">
                Engagement Decisions Action List (Leader · Confirmation · Escalations)
              </h2>
              <p className="text-xs text-slate-400">
                Scoped to current engagement session only · Approve, Reject, Escalate, or Acknowledge with owner &amp; timestamp persisted across reloads.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              value={actorName}
              onChange={(e) => setActorName(e.target.value)}
              placeholder="Owner name (required)"
              className="rounded-lg border border-amber-400/50 bg-slate-950 px-2.5 py-1 text-white w-40"
            />
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search decisions…"
                className="rounded-lg border border-slate-700 bg-slate-950 pl-7 pr-2.5 py-1 text-white w-44"
              />
            </div>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="escalated">Escalated</option>
              <option value="acknowledged">Acknowledged</option>
            </select>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-500/60 bg-rose-950/40 px-3 py-2 text-xs text-rose-200 font-semibold">
            {errorMsg}
          </div>
        )}

        {/* §1.4 TEAM LEADER OPTIONAL-FIELD PROPOSALS (NO SILENT ADOPTION) */}
        {(run?.leader_field_proposals?.length ?? 0) > 0 && (
          <div className="rounded-xl border border-amber-400/40 bg-amber-950/15 p-3.5 space-y-2.5">
            <div className="text-xs font-extrabold text-amber-200 uppercase font-mono">
              Team Leader Optional-Field Proposals (§1.4 — Human Approval Required; Zero Silent Adoption)
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
              {run!.leader_field_proposals!.map((prop) => (
                <div key={prop.field} className="rounded-lg border border-slate-800 bg-slate-950/85 p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white">{prop.label}</span>
                    <span className="rounded px-1.5 py-0.5 font-mono text-[9.5px] uppercase bg-amber-400/20 text-amber-200">
                      {prop.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 font-mono text-[10.5px]">
                    <div className="rounded bg-slate-900 p-1.5">
                      <div className="text-slate-400 text-[9px]">INITIAL (HUMAN)</div>
                      <div className="text-slate-200">{prop.initial_value ?? 'Not set'}</div>
                    </div>
                    <div className="rounded bg-slate-900 p-1.5">
                      <div className="text-amber-300 text-[9px]">PROPOSED (LEADER)</div>
                      <div className="text-amber-200">{prop.proposed_value}</div>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-400">{prop.reason}</div>
                  {prop.status === 'awaiting_approval' && (
                    <div className="space-y-1.5 pt-1 border-t border-slate-800">
                      <div className="flex gap-1.5">
                        <input
                          value={editValMap[prop.field] ?? ''}
                          onChange={(e) => setEditValMap((m) => ({ ...m, [prop.field]: e.target.value }))}
                          placeholder="Custom value (if editing)"
                          className="flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
                        />
                        <input
                          value={rationaleMap[`field:${prop.field}`] ?? ''}
                          onChange={(e) => setRationaleMap((m) => ({ ...m, [`field:${prop.field}`]: e.target.value }))}
                          placeholder="Rationale (required for Keep/Edit)"
                          className="flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleFieldProposalAction(prop.field, 'approve_proposal')}
                          className="rounded border border-emerald-500/50 bg-emerald-950/40 px-2 py-0.5 text-[10.5px] font-bold text-emerald-200"
                        >
                          Approve proposal
                        </button>
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleFieldProposalAction(prop.field, 'keep_initial')}
                          className="rounded border border-slate-600 bg-slate-900 px-2 py-0.5 text-[10.5px] font-bold text-slate-200"
                        >
                          Keep initial
                        </button>
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleFieldProposalAction(prop.field, 'edit_value')}
                          className="rounded border border-cyan-500/50 bg-cyan-950/40 px-2 py-0.5 text-[10.5px] font-bold text-cyan-200"
                        >
                          Edit value
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* §6.1 STERREVELD TYPOLOGY OVERRIDE */}
        {run?.typology_assessment && (
          <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/15 p-3.5 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-[10px] uppercase text-cyan-300 font-bold">Sterreveld Typology: </span>
                <strong className="text-white">
                  {run.typology_assessment.human_override?.typology ?? run.typology_assessment.typology_label}
                </strong>{' '}
                <span className="text-slate-400">({Math.round(run.typology_assessment.confidence * 100)}% confidence)</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  value={typOverride}
                  onChange={(e) => setTypOverride(e.target.value)}
                  placeholder="Override typology…"
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white w-40"
                />
                <input
                  value={typRationale}
                  onChange={(e) => setTypRationale(e.target.value)}
                  placeholder="Rationale (required)"
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white w-48"
                />
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void handleTypologyOverride()}
                  className="rounded border border-cyan-400/60 bg-cyan-950/40 px-2.5 py-1 text-[11px] font-bold text-cyan-200"
                >
                  Override Typology
                </button>
              </div>
            </div>
          </div>
        )}

        {!run || filteredDecisions.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            No matching engagement decisions found. Run this engagement to generate Team Leader &amp; Confirmation Bot decisions.
          </p>
        ) : (
          <div className="space-y-4">
            {filteredDecisions.map((dec) => {
              const act = dec.human_action;
              return (
                <div
                  key={dec.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-500/40 font-mono text-xs font-bold text-cyan-200">
                        {dec.id} · Round {dec.round}
                      </span>
                      <h3 className="text-sm font-bold text-white">{dec.topic}</h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-mono font-bold border ${
                          dec.confirmation_verdict === 'agree'
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        }`}
                      >
                        Confirmation: {dec.confirmation_verdict.toUpperCase()}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-mono font-bold uppercase border ${
                          act?.status === 'approved'
                            ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/50'
                            : act?.status === 'escalated' || act?.status === 'rejected'
                              ? 'bg-rose-500/25 text-rose-200 border-rose-400/50'
                              : act?.status === 'acknowledged'
                                ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/50'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        Human: {act?.status ?? 'PENDING'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                      <div className="text-[10px] font-mono uppercase text-cyan-400 mb-1">
                        Team Leader Decision &amp; Rationale
                      </div>
                      <p className="text-slate-100 font-medium">{dec.leader_decision}</p>
                      <p className="text-slate-400 mt-1.5">{dec.rationale}</p>
                    </div>
                    <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                      <div className="text-[10px] font-mono uppercase text-amber-400 mb-1">
                        Confirmation Bot Verdict &amp; Reasons
                      </div>
                      <p className="text-slate-200">{dec.confirmation_reasons}</p>
                      {act && (
                        <div className="mt-2 pt-2 border-t border-slate-700 text-emerald-300 font-mono text-[10.5px]">
                          Recorded: <strong>{act.status.toUpperCase()}</strong> by <strong>{act.owner}</strong> ·{' '}
                          {new Date(act.timestamp).toLocaleString()}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* ACTION BUTTONS + RATIONALE INPUT (§8) */}
                  <div className="space-y-2 pt-2 border-t border-slate-800/80">
                    <input
                      value={rationaleMap[dec.id] ?? ''}
                      onChange={(e) => setRationaleMap((m) => ({ ...m, [dec.id]: e.target.value }))}
                      placeholder="Rationale (REQUIRED for Reject / Escalate; optional for Approve / Acknowledge)"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-white"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10.5px] font-mono text-slate-400">
                        Record human governance decision (persists across reload):
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                      {(['approved', 'acknowledged', 'escalated', 'rejected'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleDecisionAction(dec.id, st)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold capitalize transition disabled:opacity-50 ${
                            st === 'approved'
                              ? 'border-emerald-500/50 bg-emerald-950/40 hover:bg-emerald-900/50 text-emerald-200'
                              : st === 'acknowledged'
                                ? 'border-cyan-500/50 bg-cyan-950/40 hover:bg-cyan-900/50 text-cyan-200'
                                : st === 'escalated'
                                  ? 'border-amber-500/50 bg-amber-950/40 hover:bg-amber-900/50 text-amber-200'
                                  : 'border-rose-500/50 bg-rose-950/40 hover:bg-rose-900/50 text-rose-200'
                          }`}
                        >
                          {st === 'approved'
                            ? 'Approve'
                            : st === 'acknowledged'
                              ? 'Acknowledge'
                              : st === 'escalated'
                                ? 'Escalate'
                                : 'Reject'}
                        </button>
                      ))}
                    </div>
                  </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* REVIEWER CHALLENGES & BLOCKED ITEMS (NUMERICALLY ORDERED, ZERO DUPLICATION WITH REPORT) */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-400" />
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-200">
              Independent Reviewer Challenges &amp; Blocked Claims ({rejectedReviews.length})
            </h2>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            Ordered numerically · Confirmed items &amp; final verdict live in Report &amp; Sign-off
          </span>
        </div>

        {rejectedReviews.length === 0 ? (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-3 text-xs text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            Zero reviewer challenges or blocked claims in this engagement run.
          </div>
        ) : (
          <div className="space-y-2.5">
            {rejectedReviews.map((rev) => {
              const f = findingsById.get(rev.finding_id);
              return (
                <div
                  key={rev.id}
                  className="rounded-xl border border-rose-500/50 bg-rose-950/20 p-3.5 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2 font-mono text-[10.5px] text-slate-400">
                      <span className="text-cyan-300 font-bold">{rev.finding_id}</span>
                      <span>{f?.worker_role}</span>
                    </div>
                    <div className="font-bold text-white mt-1">{f?.title}</div>
                    <p className="text-slate-300 mt-1 text-[11px]">{f?.source_excerpt}</p>
                    {f && f.evidence_refs.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {f.evidence_refs.map((ref) => (
                          <button
                            key={ref}
                            type="button"
                            onClick={() => onOpenEvidence(ref)}
                            className="inline-flex items-center gap-0.5 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300"
                          >
                            {ref} <ExternalLink className="w-2.5 h-2.5" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="rounded-lg border border-rose-500/40 bg-slate-950/80 p-3">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-rose-300">
                      <XCircle className="w-4 h-4" />
                      {rev.reviewer_role} → {rev.auto_rejected ? 'AUTO-REJECTED' : 'REJECTED'} ({rev.auto_reject_code ?? rev.verdict})
                    </div>
                    <p className="text-rose-100 mt-1 text-[11px]">{rev.reasons}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* DYNAMIC 17-CYCLE SCOPE SUMMARY (PRESENT VS SKIPPED) */}
      {(run?.detected_cycles?.length ?? 0) > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-mono uppercase text-amber-300 font-bold">
            <AlertTriangle className="w-4 h-4" /> Dynamic 17-Cycle Detection Summary ({run!.detected_cycles.filter((c) => c.present).length} Present · {run!.detected_cycles.filter((c) => !c.present).length} Skipped)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
            {run!.detected_cycles.map((c) => (
              <div
                key={c.cycle_id}
                className={`rounded-lg border p-2.5 ${
                  c.present
                    ? 'border-emerald-500/35 bg-emerald-950/15'
                    : 'border-slate-800 bg-slate-950/60 opacity-80'
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span className="font-bold text-white">{c.label}</span>
                  <span className={c.present ? 'text-emerald-300 font-bold' : 'text-slate-400'}>
                    {c.present ? 'PRESENT' : 'SKIPPED'}
                  </span>
                </div>
                <p className="text-[10.5px] text-slate-400 mt-1">
                  {c.present ? c.evidence_basis.slice(0, 2).join('; ') : c.skip_reason}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
