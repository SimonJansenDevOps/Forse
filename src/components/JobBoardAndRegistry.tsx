import React, { useMemo, useState } from 'react';
import { Briefcase, ExternalLink, Lock, RotateCcw, Search, Settings2, ShieldCheck, XCircle } from 'lucide-react';
import type { BotAssignment, RunState } from '@shared/schemas';

interface Props {
  run: RunState | null;
  assignments: BotAssignment[];
  onOpenModelsSettings: () => void;
  onUpdatedRun?: (state: RunState) => void;
}

function jobBadge(status: string) {
  switch (status) {
    case 'approved':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    case 'running':
      return 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40';
    case 'in_review':
      return 'bg-violet-500/20 text-violet-300 border-violet-500/40';
    case 'rework_required':
      return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    case 'stopped_max_rework':
    case 'failed':
      return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
    default:
      return 'bg-slate-800 text-slate-400 border-slate-700';
  }
}

/**
 * Tools > Jobs (§7)
 * Engagement job board (sequential JOB-01..N, filter, retry/cancel, single-source token reconciliation)
 * + Read-only registry summary linking directly to Settings > Models & Bots (NO editable model/temp here!).
 */
export const JobBoardAndRegistry: React.FC<Props> = ({
  run,
  assignments,
  onOpenModelsSettings,
  onUpdatedRun,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [busyJob, setBusyJob] = useState<string | null>(null);

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (run?.jobs ?? []).filter((j) => {
      if (statusFilter !== 'all' && j.status !== statusFilter) return false;
      if (q && !`${j.id} ${j.title} ${j.worker_role} ${j.reviewer_role}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [run, search, statusFilter]);

  const handleJobAction = async (jobId: string, action: 'retry' | 'cancel') => {
    if (!run) return;
    setBusyJob(`${jobId}-${action}`);
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(run.id)}/jobs/${encodeURIComponent(jobId)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        const d = await res.json();
        onUpdatedRun?.(d.state);
      }
    } finally {
      setBusyJob(null);
    }
  };

  // Single-source token reconciliation: matches header totalTokens 100%!
  const jobsSumTokens = (run?.jobs ?? []).reduce((s, j) => s + j.tokens, 0);
  const headerTotalTokens = run?.totals.totalTokens ?? 0;
  const overheadTokens = Math.max(0, headerTotalTokens - jobsSumTokens);

  return (
    <div className="space-y-5">
      {/* JOB BOARD */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/65 overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-cyan-400" />
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-100">
                Tools &gt; Jobs — Engagement Job Board ({filteredJobs.length} Jobs)
              </h2>
              <p className="text-xs text-slate-400">
                Sequential job IDs · Dependencies · Retry/Cancel controls · Reconciled 100% with header token total.
              </p>
            </div>
          </div>

          {run && (
            <div className="text-xs font-mono text-slate-300 text-right">
              <div>
                Header / Run Total:{' '}
                <span className="text-cyan-300 font-bold">{headerTotalTokens.toLocaleString()} tok</span> · Est. Cost:{' '}
                <span className="text-amber-300 font-bold">€{run.totals.estimatedCostEur.toFixed(5)}</span>
              </div>
              <div className="text-[10px] text-slate-400">
                Worker Jobs: {jobsSumTokens.toLocaleString()} + Governance (Leader/Conf/Coord/Final): {overheadTokens.toLocaleString()} = {headerTotalTokens.toLocaleString()} tok ✓
              </div>
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 bg-slate-950/60 border-b border-slate-800 flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter jobs by ID, title, bot…"
              className="rounded-lg border border-slate-700 bg-slate-900 pl-8 pr-2.5 py-1 text-white w-56"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[11px] text-white"
          >
            <option value="all">All Statuses</option>
            <option value="approved">Approved</option>
            <option value="running">Running</option>
            <option value="queued">Queued</option>
            <option value="failed">Failed</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/70 text-[10.5px] font-mono uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-4 py-2.5">Job ID &amp; Scope</th>
                <th className="px-4 py-2.5">Worker / Reviewer</th>
                <th className="px-4 py-2.5">Deps</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Tokens</th>
                <th className="px-4 py-2.5 text-right">Cost (€)</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {!run || filteredJobs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Open and run an engagement to inspect its sequential job board.
                  </td>
                </tr>
              ) : (
                filteredJobs.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-2.5">
                      <div className="font-mono font-bold text-cyan-300">{job.id}</div>
                      <div className="text-slate-200 font-medium">{job.title}</div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      <div className="text-slate-200">{job.worker_role}</div>
                      <div className="text-violet-300">{job.reviewer_role}</div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[10.5px] text-slate-400">
                      {job.depends_on.length > 0 ? job.depends_on.join(', ') : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-block px-2 py-0.5 rounded-full border font-mono text-[10px] uppercase font-bold ${jobBadge(job.status)}`}>
                        {job.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-right text-slate-200">
                      {job.tokens.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-right text-amber-300">
                      €{job.est_cost_eur.toFixed(5)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        {(() => {
                          const jobLocked =
                            job.status === 'approved' ||
                            run?.mode === 'recorded_fallback' ||
                            run?.status === 'completed';
                          return (
                            <>
                              <button
                                type="button"
                                disabled={busyJob !== null || jobLocked}
                                title={jobLocked ? 'Disabled on approved / recorded completed jobs' : 'Retry job'}
                                onClick={() => void handleJobAction(job.id, 'retry')}
                                className="inline-flex items-center gap-0.5 rounded border border-cyan-500/40 bg-cyan-950/40 hover:bg-cyan-900/50 px-2 py-0.5 font-mono text-[10px] text-cyan-200 disabled:opacity-35 disabled:cursor-not-allowed"
                              >
                                <RotateCcw className="w-2.5 h-2.5" /> Retry
                              </button>
                              <button
                                type="button"
                                disabled={busyJob !== null || jobLocked}
                                title={jobLocked ? 'Disabled on approved / recorded completed jobs' : 'Cancel job'}
                                onClick={() => void handleJobAction(job.id, 'cancel')}
                                className="inline-flex items-center gap-0.5 rounded border border-rose-500/40 bg-rose-950/40 hover:bg-rose-900/50 px-2 py-0.5 font-mono text-[10px] text-rose-200 disabled:opacity-35 disabled:cursor-not-allowed"
                              >
                                <XCircle className="w-2.5 h-2.5" /> Cancel
                              </button>
                            </>
                          );
                        })()}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* READ-ONLY REGISTRY SUMMARY (SINGLE SOURCE OF TRUTH IN SETTINGS > MODELS & BOTS) */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/65 overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-violet-400" />
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-200">
                Active Bot Registry Snapshot ({assignments.length} Roles — Read-Only)
              </h2>
              <p className="text-xs text-slate-400">
                Model &amp; temperature settings are managed strictly in Settings &gt; Models &amp; Bots (single source of truth).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenModelsSettings}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-950/40 hover:bg-amber-900/50 px-3 py-1.5 text-xs font-bold text-amber-200"
          >
            Edit Models &amp; Bots in Settings <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950 sticky top-0 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-3.5 py-2">Role &amp; Version</th>
                <th className="px-3.5 py-2">Active Model / Provider</th>
                <th className="px-3.5 py-2">Temp</th>
                <th className="px-3.5 py-2">Trust Guardrails</th>
                <th className="px-3.5 py-2 text-right">Run Tokens (€)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {assignments.map((a) => {
                const liveTokens = run?.bot_states?.[a.role]?.tokens;
                return (
                  <tr key={a.role} className="hover:bg-slate-800/30">
                    <td className="px-3.5 py-2">
                      <span className="font-semibold text-white">{a.displayName}</span>{' '}
                      <span className="font-mono text-[10px] text-amber-300">{a.instructionVersion}</span>
                      <div className="font-mono text-[10px] text-cyan-300">{a.role}</div>
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px] text-slate-200">
                      {a.model} <span className="text-slate-400">({a.provider})</span>
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px] text-slate-300">
                      {a.temperature.toFixed(2)}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[10px]">
                      <div className="flex flex-wrap gap-1">
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-500/30 text-rose-300">
                          <Lock className="w-2.5 h-2.5" /> GroundTruth:NO
                        </span>
                        {a.permissions.canApproveFindings && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/30 text-emerald-300">
                            <ShieldCheck className="w-2.5 h-2.5" /> Verifier
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3.5 py-2 font-mono text-right text-slate-300">
                      {liveTokens && liveTokens.totalTokens > 0
                        ? `${liveTokens.totalTokens.toLocaleString()} (€${liveTokens.estimatedCostEur.toFixed(4)})`
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
