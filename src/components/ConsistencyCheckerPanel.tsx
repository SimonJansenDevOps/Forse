import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw, ShieldCheck } from 'lucide-react';

interface ConsistencyLogItem {
  id: string;
  run_id: string;
  timestamp: string;
  rule: string;
  action: 'auto_corrected' | 'flagged_identity_mismatch' | 'escalated_human_gate';
  field_path: string;
  before: unknown;
  after: unknown;
  reason: string;
  failure_record_id: string | null;
  rolled_back: boolean;
  rolled_back_at: string | null;
  rolled_back_by: string | null;
}

interface FailureSummary {
  records: Array<{
    id: string;
    bot: string;
    signal: string;
    severity: string;
    classification: string;
    lifecycle_status: string;
    occurrences: number;
  }>;
  metrics: Array<{
    bot: string;
    bot_version: string;
    total_failures: number;
    failure_rate: number;
    regression_pass_rate: number;
  }>;
}

export const ConsistencyCheckerPanel: React.FC<{ activeRunId?: string | null }> = ({ activeRunId }) => {
  const [auditLog, setAuditLog] = useState<ConsistencyLogItem[]>([]);
  const [failures, setFailures] = useState<FailureSummary>({ records: [], metrics: [] });
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const load = async () => {
    const res = await fetch('/api/improver/consistency');
    if (res.ok) {
      const data = await res.json();
      setAuditLog(data.audit_log ?? []);
      setFailures(data.failures ?? { records: [], metrics: [] });
    }
  };

  useEffect(() => {
    void load();
  }, [activeRunId]);

  const runScan = async () => {
    if (!activeRunId) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/improver/consistency/scan/${encodeURIComponent(activeRunId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (res.ok) {
        setAuditLog(data.audit_log ?? []);
        setFailures(data.failures ?? { records: [], metrics: [] });
        const ac = data.result?.auto_corrections?.length ?? 0;
        const esc = data.result?.escalated_disputes?.length ?? 0;
        setBanner(
          `Consistency scan complete for ${activeRunId}: ${ac} provable auto-correction(s), ${esc} escalated dispute(s).`,
        );
      } else {
        setBanner(data.error || 'Consistency scan failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRollback = async (item: ConsistencyLogItem) => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/improver/consistency/${encodeURIComponent(item.id)}/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ run_id: item.run_id, actor: 'Simon' }),
      });
      const data = await res.json();
      if (res.ok) {
        setAuditLog(data.audit_log ?? []);
        setBanner(`Rolled back ${item.id} (${item.field_path}) to "${String(item.before)}".`);
      } else {
        setBanner(data.error || 'Rollback failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="consistency-checker-panel"
      className="rounded-xl border border-emerald-500/35 bg-slate-950/80 p-3.5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase text-emerald-300 font-bold">
            <ShieldCheck className="w-4 h-4" /> Self-Improver Consistency Checker &amp; Audit Log
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Auto-corrects ONLY provable deterministic mismatches (verdict label, decomposition footing, token sum, counts) with 1-click rollback. Judgement/classification/exposure disputes ALWAYS escalate unchanged to Human Review Gate.
          </p>
        </div>
        <button
          type="button"
          disabled={busy || !activeRunId}
          onClick={() => void runScan()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-950/60 hover:bg-emerald-900/60 px-3 py-1.5 font-mono text-[11px] font-bold text-emerald-200 disabled:opacity-40 cursor-pointer"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          {activeRunId ? `Scan Active Run (${activeRunId.slice(-8)})` : 'Open a run to scan'}
        </button>
      </div>

      {banner && (
        <div className="rounded-lg border border-cyan-500/35 bg-cyan-950/40 px-3 py-1.5 text-[11px] text-cyan-200 font-mono">
          {banner}
        </div>
      )}

      {/* Audit Log Table */}
      <div className="space-y-1.5">
        <div className="font-mono text-[10px] uppercase text-slate-400 font-bold">
          Consistency Audit Log ({auditLog.length}) · Failure Records ({failures.records.length})
        </div>
        {auditLog.length === 0 ? (
          <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-2.5 text-[11px] text-slate-400">
            No consistency mismatches recorded yet. Provable auto-corrections and escalated judgement disputes will appear here with 1-click rollback.
          </div>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {auditLog.slice(0, 15).map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-slate-800 bg-slate-900/75 p-2.5 text-[11px] flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                        item.action === 'escalated_human_gate'
                          ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                          : item.action === 'flagged_identity_mismatch'
                            ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                            : item.rolled_back
                              ? 'bg-slate-800 text-slate-400 line-through'
                              : 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
                      }`}
                    >
                      {item.rolled_back ? 'ROLLED BACK' : item.action.toUpperCase()}
                    </span>
                    <span className="text-cyan-300 font-bold">{item.rule}</span>
                    <span className="text-slate-400">{item.run_id}</span>
                  </div>
                  <div className="text-slate-300">
                    <span className="font-mono text-slate-400">{item.field_path}:</span>{' '}
                    <span className="text-rose-300">{String(item.before)}</span> →{' '}
                    <span className="text-emerald-300 font-bold">{String(item.after)}</span>
                  </div>
                  <div className="text-[10px] text-slate-400">{item.reason}</div>
                </div>
                {item.action === 'auto_corrected' && !item.rolled_back && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRollback(item)}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/50 bg-amber-950/40 hover:bg-amber-900/50 px-2.5 py-1 font-mono text-[10px] font-bold text-amber-200 shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> 1-Click Rollback
                  </button>
                )}
                {item.action === 'escalated_human_gate' && (
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-300 shrink-0">
                    <AlertTriangle className="w-3 h-3" /> Human Gate Only
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
