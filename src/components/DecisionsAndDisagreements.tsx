import React, { useState } from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import type { RunState } from '@shared/schemas';
import { SingleHumanGatePanel } from './SingleHumanGatePanel';

interface Props {
  run: RunState | null;
  onOpenEvidence: (ref: string) => void;
  onUpdatedRun?: (state: RunState) => void;
}

/**
 * Decisions Tab — Single Human Review Gate (ONE unified approval list only).
 * Duplicate Decisions / Proposals / Typology lists removed so all pending items,
 * bulk actions, rationale enforcement, and final sign-off live in one single source of truth.
 */
export const DecisionsAndDisagreements: React.FC<Props> = ({ run, onUpdatedRun }) => {
  const [escActor, setEscActor] = useState('');
  const [escNotes, setEscNotes] = useState('');
  const [escBusy, setEscBusy] = useState(false);
  const [escErr, setEscErr] = useState<string | null>(null);

  if (!run) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-6 text-center text-xs text-slate-400">
        Open or run an engagement to review the Single Human Review Gate.
      </div>
    );
  }

  const activeEscalation =
    run.status === 'awaiting_human_escalation'
      ? (run.decisions ?? []).find((d) => d.escalation === 'human_required' && !d.human_resolution)
      : null;

  const resolvePreWorkerEscalation = async (choice: string) => {
    setEscErr(null);
    if (!escActor.trim() || !escNotes.trim()) {
      setEscErr('Approver name * and rationale * are required to resolve a pre-worker material override interrupt.');
      return;
    }
    setEscBusy(true);
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(run.id)}/escalate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decided_by: escActor.trim(),
          choice,
          notes: escNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEscErr(data.error || 'Failed to resolve escalation.');
      } else if (data.state) {
        setEscNotes('');
        onUpdatedRun?.(data.state);
      }
    } catch (e) {
      setEscErr(e instanceof Error ? e.message : String(e));
    } finally {
      setEscBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* ACTIVE PRE-WORKER MATERIAL OVERRIDE / SPLIT-TWICE INTERRUPT (shown ONLY while run is halted pre-worker) */}
      {activeEscalation && (
        <div className="rounded-2xl border-2 border-rose-500/60 bg-rose-950/35 p-4 space-y-3 text-xs">
          <div className="flex items-center gap-2 text-rose-200 font-extrabold text-sm">
            <ShieldAlert className="w-4 h-4 text-rose-400" />
            Pre-Worker Interrupt Awaiting Human Ruling — {activeEscalation.id}: {activeEscalation.topic}
          </div>
          <p className="text-slate-200">{activeEscalation.rationale}</p>
          {escErr && (
            <div className="rounded border border-rose-400/60 bg-rose-950/60 px-3 py-1.5 text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {escErr}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={escActor}
              onChange={(e) => setEscActor(e.target.value)}
              placeholder="Human Approver Name *"
              className="rounded-lg border border-rose-400/60 bg-slate-950 px-2.5 py-1.5 text-xs text-white w-44"
            />
            <input
              value={escNotes}
              onChange={(e) => setEscNotes(e.target.value)}
              placeholder="Ruling rationale * (required)"
              className="flex-1 min-w-[220px] rounded-lg border border-rose-400/60 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            />
            {(activeEscalation.alternatives ?? []).map((alt) => (
              <button
                key={alt.option}
                type="button"
                disabled={escBusy}
                onClick={() => void resolvePreWorkerEscalation(alt.option)}
                className="rounded-lg bg-amber-400 hover:bg-amber-300 px-3 py-1.5 text-xs font-extrabold text-slate-950 disabled:opacity-45"
              >
                {alt.option}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ONE UNIFIED APPROVAL LIST ONLY (Single Human Review Gate) */}
      <SingleHumanGatePanel run={run} onUpdatedRun={onUpdatedRun} />
    </div>
  );
};
