import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Layers,
  Play,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { RunState } from '@shared/schemas';

interface GateItem {
  id: string;
  category: 'proposal' | 'typology' | 'cycle' | 'blocked_finding' | 'fraud_or_finding' | 'signoff';
  title: string;
  provisional_value: string;
  initial_value: string | null;
  reason: string;
  evidence_refs: string[];
  dependency_tags: string[];
  decision: 'pending' | 'approved' | 'rejected' | 'edited';
  edited_value?: string;
  rationale?: string;
  is_new_since_parent?: boolean;
}

interface GateState {
  run_id: string;
  applied_at: string | null;
  applied_by: string | null;
  material_override_triggered: boolean;
  material_override_reason: string | null;
  items: GateItem[];
  last_apply_summary: {
    approved_count: number;
    rejected_or_edited_count: number;
    rerun_triggered: boolean;
    new_run_id: string | null;
    new_version: number | null;
    rerun_worker_roles: string[];
    reused_worker_roles: string[];
    tokens_saved: number;
    tokens_saved_pct: number;
  } | null;
}

interface Props {
  run: RunState;
  onUpdatedRun?: (state: RunState) => void;
}

const CAT_LABELS: Record<GateItem['category'], string> = {
  proposal: 'Proposal',
  typology: 'Typology',
  cycle: 'Cycles',
  blocked_finding: 'Blocked',
  fraud_or_finding: 'Finding / Fraud',
  signoff: 'Sign-Off',
};

export const SingleHumanGatePanel: React.FC<Props> = ({ run, onUpdatedRun }) => {
  const [gate, setGate] = useState<GateState | null>(run.single_human_gate ?? null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [staged, setStaged] = useState<
    Record<string, { action: 'approve' | 'reject' | 'edit'; edited_value?: string; rationale?: string }>
  >({});
  const [actor, setActor] = useState('');
  const [bulkRationale, setBulkRationale] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [resultBanner, setResultBanner] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/runs/${encodeURIComponent(run.id)}/human-gate`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.gate) {
          setGate(d.gate);
          setSelectedIds(new Set());
          setStaged({});
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [run.id]);

  const items = gate?.items ?? [];
  const filteredItems = useMemo(
    () => (categoryFilter === 'all' ? items : items.filter((i) => i.category === categoryFilter)),
    [items, categoryFilter],
  );

  const stagedList = Object.entries(staged);
  const stagedRejectOrEdit = stagedList.filter(([, v]) => v.action === 'reject' || v.action === 'edit');

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllPending = () => {
    setSelectedIds(new Set(filteredItems.filter((i) => i.decision === 'pending').map((i) => i.id)));
  };

  const bulkStage = (action: 'approve' | 'reject') => {
    if (selectedIds.size === 0) return;
    setErr(null);
    setStaged((prev) => {
      const next = { ...prev };
      for (const id of selectedIds) {
        next[id] = {
          action,
          rationale: action === 'reject' ? bulkRationale.trim() : prev[id]?.rationale,
        };
      }
      return next;
    });
  };

  const handleApplyOnce = async () => {
    setErr(null);
    setResultBanner(null);
    if (!actor.trim()) {
      setErr('Enter your Human Approver Name before applying staged decisions.');
      return;
    }
    if (stagedList.length === 0) {
      setErr('Stage at least one decision (or click Select All Pending -> Approve Selected).');
      return;
    }
    for (const [id, d] of stagedList) {
      if ((d.action === 'reject' || d.action === 'edit') && !String(d.rationale || '').trim()) {
        setErr(`Rationale is required for rejected/edited item ${id}.`);
        return;
      }
    }

    setBusy(true);
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(run.id)}/human-gate/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actor: actor.trim(),
          decisions: stagedList.map(([item_id, d]) => ({
            item_id,
            action: d.action,
            edited_value: d.edited_value,
            rationale: d.rationale,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || 'Failed to apply gate decisions.');
      } else {
        setGate(data.gate);
        setStaged({});
        setSelectedIds(new Set());
        if (data.rerun_triggered) {
          const meta = data.selective_rerun_meta;
          setResultBanner(
            `Selective rerun created v${data.new_version} (${data.new_run_id}): re-ran ${meta.rerun_worker_roles.length} dependent bot(s), reused ${meta.reused_worker_roles.length} unaffected bot(s), saved ~${meta.tokens_saved.toLocaleString('en-US')} tokens (${meta.tokens_saved_pct}%). New version shows ONLY new/changed items.`,
          );
        } else {
          setResultBanner(
            `Applied ${stagedList.length} approval(s) in one batch — zero rerun required${data.state?.human_signoff?.signed ? ' · Engagement SIGNED OFF' : ''}.`,
          );
        }
        if (data.state) onUpdatedRun?.(data.state);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!gate) return null;

  return (
    <div className="rounded-2xl border-2 border-amber-400/50 bg-gradient-to-br from-slate-900/95 via-slate-900/90 to-slate-950 p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-sm font-extrabold text-amber-200 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-300" />
            Single Human Review Gate — One Unified Approval List (v{run.project_version ?? 1})
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Run executed uninterrupted using provisional values &amp; dependency tags. Stage bulk Approve / Reject / Edit decisions and click <strong>Apply Staged Decisions Once</strong> (all approved → sign-off; any reject/edit → selective rerun of dependents only).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={actor}
            onChange={(e) => setActor(e.target.value)}
            placeholder="Human Approver Name *"
            className="rounded-lg border border-amber-400/60 bg-slate-950 px-2.5 py-1.5 text-xs text-white w-44"
          />
          <button
            type="button"
            disabled={busy || stagedList.length === 0}
            onClick={() => void handleApplyOnce()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 disabled:opacity-45"
          >
            <Play className="w-3.5 h-3.5" />
            {busy
              ? 'Applying…'
              : stagedRejectOrEdit.length > 0
                ? `Apply Once & Rerun Dependents (${stagedRejectOrEdit.length} rejected/edited)`
                : `Apply Staged Decisions Once (${stagedList.length})`}
          </button>
        </div>
      </div>

      {run.selective_rerun_meta && (
        <div className="rounded-lg border border-cyan-500/40 bg-cyan-950/30 px-3 py-2 text-cyan-200 flex flex-wrap items-center gap-2">
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>
            Selective Rerun from <code>{run.selective_rerun_meta.parent_run_id}</code> · Re-ran{' '}
            <strong>{run.selective_rerun_meta.rerun_worker_roles.length}</strong> dependent bot(s) · Reused{' '}
            <strong>{run.selective_rerun_meta.reused_worker_roles.length}</strong> unaffected · Saved{' '}
            <strong>{run.selective_rerun_meta.tokens_saved.toLocaleString('en-US')} tokens ({run.selective_rerun_meta.tokens_saved_pct}%)</strong> · Showing ONLY new/changed items below.
          </span>
        </div>
      )}

      {err && (
        <div className="rounded-lg border border-rose-500/50 bg-rose-950/40 px-3 py-2 text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {err}
        </div>
      )}
      {resultBanner && (
        <div className="rounded-lg border border-emerald-500/50 bg-emerald-950/35 px-3 py-2 text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {resultBanner}
        </div>
      )}

      {/* FILTER CHIPS + BULK BAR */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'proposal', 'typology', 'cycle', 'blocked_finding', 'fraud_or_finding', 'signoff'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-lg px-2 py-1 text-[10.5px] font-bold border ${
                categoryFilter === cat
                  ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                  : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
              }`}
            >
              {cat === 'all' ? `All (${items.length})` : `${CAT_LABELS[cat]} (${items.filter((i) => i.category === cat).length})`}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={selectAllPending}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[10.5px] font-bold text-slate-200 hover:border-amber-400"
          >
            <CheckSquare className="w-3 h-3" /> Select All Pending
          </button>
          <button
            type="button"
            disabled={selectedIds.size === 0}
            onClick={() => bulkStage('approve')}
            className="rounded border border-emerald-500/50 bg-emerald-950/40 px-2 py-1 text-[10.5px] font-bold text-emerald-200 disabled:opacity-40"
          >
            Stage Approve ({selectedIds.size})
          </button>
          <input
            value={bulkRationale}
            onChange={(e) => setBulkRationale(e.target.value)}
            placeholder="Bulk reject rationale…"
            className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[10.5px] text-white w-36"
          />
          <button
            type="button"
            disabled={selectedIds.size === 0}
            onClick={() => bulkStage('reject')}
            className="rounded border border-rose-500/50 bg-rose-950/40 px-2 py-1 text-[10.5px] font-bold text-rose-200 disabled:opacity-40"
          >
            Stage Reject ({selectedIds.size})
          </button>
        </div>
      </div>

      {/* UNIFIED ITEMS TABLE */}
      <div className="overflow-x-auto max-h-[380px] rounded-xl border border-slate-800">
        <table className="w-full text-left text-[11px]">
          <thead className="bg-slate-950 sticky top-0 text-[10px] font-mono uppercase text-slate-400 border-b border-slate-800">
            <tr>
              <th className="p-2 w-8">☐</th>
              <th className="p-2">Category</th>
              <th className="p-2">Item &amp; Provisional Value</th>
              <th className="p-2">Deps</th>
              <th className="p-2">Staged Action &amp; Rationale</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {filteredItems.map((item) => {
              const st = staged[item.id];
              return (
                <tr key={item.id} className="hover:bg-slate-900/60 align-top">
                  <td className="p-2">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(item.id)}
                      onChange={() => toggleSelect(item.id)}
                      className="accent-amber-400"
                    />
                  </td>
                  <td className="p-2 font-mono text-[10px]">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-cyan-300 font-bold">
                      {CAT_LABELS[item.category]}
                    </span>
                    <div className="text-[9.5px] text-slate-500 mt-1">{item.decision.toUpperCase()}</div>
                  </td>
                  <td className="p-2">
                    <div className="font-bold text-white">{item.title}</div>
                    <div className="font-mono text-[10.5px] text-amber-200 mt-0.5">
                      Provisional: {item.provisional_value}
                      {item.initial_value ? ` (Initial: ${item.initial_value})` : ''}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5 line-clamp-2">{item.reason}</div>
                  </td>
                  <td className="p-2 font-mono text-[9.5px] text-slate-400">
                    {item.dependency_tags.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {item.dependency_tags.slice(0, 3).map((t) => (
                          <span key={t} className="rounded bg-slate-800/90 px-1 py-0.5 text-slate-300">
                            <Layers className="w-2.5 h-2.5 inline mr-0.5" />
                            {t}
                          </span>
                        ))}
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="p-2 space-y-1.5 min-w-[230px]">
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setStaged((p) => ({ ...p, [item.id]: { ...p[item.id], action: 'approve' } }))}
                        className={`rounded px-2 py-0.5 text-[10px] font-bold border ${
                          st?.action === 'approve'
                            ? 'border-emerald-400 bg-emerald-500/30 text-emerald-100'
                            : 'border-slate-700 bg-slate-900 text-slate-300'
                        }`}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => setStaged((p) => ({ ...p, [item.id]: { ...p[item.id], action: 'reject' } }))}
                        className={`rounded px-2 py-0.5 text-[10px] font-bold border ${
                          st?.action === 'reject'
                            ? 'border-rose-400 bg-rose-500/30 text-rose-100'
                            : 'border-slate-700 bg-slate-900 text-slate-300'
                        }`}
                      >
                        <XCircle className="w-3 h-3 inline mr-0.5" /> Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => setStaged((p) => ({ ...p, [item.id]: { ...p[item.id], action: 'edit' } }))}
                        className={`rounded px-2 py-0.5 text-[10px] font-bold border ${
                          st?.action === 'edit'
                            ? 'border-amber-400 bg-amber-500/30 text-amber-100'
                            : 'border-slate-700 bg-slate-900 text-slate-300'
                        }`}
                      >
                        Edit
                      </button>
                    </div>
                    {(st?.action === 'reject' || st?.action === 'edit') && (
                      <div className="space-y-1">
                        {st.action === 'edit' && (
                          <input
                            value={st.edited_value ?? ''}
                            onChange={(e) =>
                              setStaged((p) => ({ ...p, [item.id]: { ...p[item.id], edited_value: e.target.value } }))
                            }
                            placeholder="New value…"
                            className="w-full rounded border border-amber-400/50 bg-slate-950 px-2 py-0.5 text-[10.5px] text-white"
                          />
                        )}
                        <input
                          value={st.rationale ?? ''}
                          onChange={(e) =>
                            setStaged((p) => ({ ...p, [item.id]: { ...p[item.id], rationale: e.target.value } }))
                          }
                          placeholder="Rationale (required)…"
                          className="w-full rounded border border-rose-400/50 bg-slate-950 px-2 py-0.5 text-[10.5px] text-white"
                        />
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
