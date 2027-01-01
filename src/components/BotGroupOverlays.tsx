import React, { useEffect } from 'react';
import { CheckCircle2, Cpu, ShieldAlert, X, XCircle } from 'lucide-react';
import type { WarRoomGroupRuntimeState } from '@shared/warRoomGroups';

function fmtTok(n: number | null): string {
  if (n === null) return '—';
  return n.toLocaleString('en-US');
}

export const GroupHeartbeatSvg: React.FC<{
  state: WarRoomGroupRuntimeState['heartbeatState'];
  status: WarRoomGroupRuntimeState['status'];
  tokensPerSec: number;
  animate: boolean;
  className?: string;
}> = ({ state, status, tokensPerSec, animate, className = 'w-full h-4' }) => {
  const stroke =
    status === 'FRAUD'
      ? '#fb7185'
      : status === 'BLOCKED' || status === 'REJECTED'
        ? '#f97316'
        : state === 'running'
          ? '#fbbf24'
          : state === 'calm'
            ? '#34d399'
            : '#64748b';

  const amp =
    state === 'flat'
      ? 0
      : state === 'alert'
        ? 10.5
        : state === 'running'
          ? Math.min(10, Math.max(5.5, 5.5 + Math.log10(Math.max(1, tokensPerSec)) * 2.2))
          : 5.2;

  const yHi = (12 - amp).toFixed(1);
  const yLo = (12 + amp * 0.85).toFixed(1);
  const yMidHi = (12 - amp * 0.5).toFixed(1);
  const yMidLo = (12 + amp * 0.4).toFixed(1);

  const path =
    state === 'flat'
      ? 'M0,12 L72,12'
      : status === 'FRAUD'
        ? `M0,12 L10,12 L14,${yHi} L18,${yLo} L22,${yHi} L26,${yLo} L30,12 L44,12 L48,${yHi} L52,${yLo} L56,12 L72,12`
        : status === 'BLOCKED' || status === 'REJECTED'
          ? `M0,12 L14,12 L18,${yLo} L22,${yHi} L26,12 L44,12 L48,${yLo} L52,${yHi} L56,12 L72,12`
          : `M0,12 L12,12 L16,${yMidHi} L20,${yHi} L24,${yLo} L28,${yMidLo} L32,12 L48,12 L52,${yMidHi} L56,${yHi} L60,${yLo} L64,12 L72,12`;

  const dur = state === 'running' ? '1.1s' : state === 'alert' ? '1.0s' : '2.6s';

  return (
    <svg viewBox="0 0 72 24" className={`${className} overflow-visible`} aria-hidden="true">
      <path
        d={path}
        fill="none"
        stroke={stroke}
        strokeWidth={state === 'flat' ? 1.0 : 1.9}
        strokeOpacity={state === 'flat' ? 0.45 : 0.96}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={animate && state !== 'flat' ? '72' : undefined}
      >
        {animate && state !== 'flat' && (
          <animate attributeName="stroke-dashoffset" from="72" to="-72" dur={dur} repeatCount="indefinite" />
        )}
      </path>
    </svg>
  );
};

/**
 * §8 Solid Opaque Hover Block — shared identically between Live War Room v2 and Classic War Room.
 * Never transparent; never clipped by viewport; shows every individual bot in the category.
 */
export const GroupHoverCard: React.FC<{
  group: WarRoomGroupRuntimeState;
  style?: React.CSSProperties;
}> = ({ group, style }) => {
  return (
    <div
      role="tooltip"
      data-testid={`group-hover-${group.spec.callsign}`}
      style={{ backgroundColor: '#050c1f', opacity: 1, ...style }}
      className="fixed z-[90] w-[330px] max-w-[92vw] rounded-xl border-2 border-amber-400 p-3 shadow-[0_18px_48px_rgba(0,0,0,0.98)] text-[11px] text-slate-100 pointer-events-none"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-700 pb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="rounded bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] font-black text-slate-950 shrink-0">
            {group.spec.callsign}
          </span>
          <span className="font-extrabold text-amber-200 truncate">{group.spec.name}</span>
        </div>
        <span
          className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold shrink-0 ${
            group.status === 'FRAUD'
              ? 'bg-rose-600 text-white'
              : group.status === 'BLOCKED' || group.status === 'REJECTED'
                ? 'bg-orange-600 text-white'
                : group.status === 'CONFIRMED' || group.status === 'DONE'
                  ? 'bg-emerald-700 text-emerald-100'
                  : group.status === 'RUNNING'
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300'
          }`}
        >
          {group.status}
        </span>
      </div>

      <div className="mt-1.5 flex items-center justify-between font-mono text-[9.5px] text-slate-300">
        <span>Heartbeat: {group.heartbeatLabel}</span>
        <span>
          {group.totalTokens !== null ? `${fmtTok(group.totalTokens)} tok` : '—'} ·{' '}
          {group.toolCalls !== null ? `${group.toolCalls} calls` : '—'}
        </span>
      </div>

      <div className="mt-2 space-y-1">
        <div className="font-mono text-[9px] font-bold uppercase text-amber-300">
          Registry Bots in Group ({group.bots.length})
        </div>
        {group.bots.map((b) => (
          <div
            key={b.role}
            className="rounded bg-[#0a1530] border border-slate-700/80 px-2 py-1 flex items-center justify-between gap-2 text-[10px]"
          >
            <div className="min-w-0">
              <div className="font-bold text-white truncate">
                <span className="font-mono text-amber-300 mr-1">{b.callsign}</span>
                {b.name}
              </div>
              {b.pairedWith && (
                <div className="font-mono text-[8.5px] text-cyan-300 truncate">
                  {b.isSharedReviewer ? `Shared reviewer ↔ ${b.pairedWith}` : `Paired ↔ ${b.pairedWith}`}
                </div>
              )}
            </div>
            <div className="text-right font-mono text-[9px] shrink-0">
              <div className={b.active ? 'text-emerald-300 font-bold' : 'text-slate-400'}>{b.status}</div>
              <div className="text-slate-300">
                {fmtTok(b.totalTokens)}t · {b.toolCalls !== null ? `${b.toolCalls}c` : '—'}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-2 pt-1.5 border-t border-slate-800 flex items-center justify-between font-mono text-[9.5px] text-cyan-300">
        <span>Deps: {group.spec.dependencyTags.join(', ')}</span>
        <span className="font-bold">Click to drill down →</span>
      </div>
    </div>
  );
};

/**
 * §9 Click Drill-Down Panel — shared identically between Live War Room v2 and Classic War Room.
 * Shows every individual bot in the category, health, tokens, tool calls, pairing,
 * findings with citations & blind reviewer verdicts, and blocked claims. Escape closes & restores focus.
 */
export const GroupDrillDownModal: React.FC<{
  group: WarRoomGroupRuntimeState;
  isRecordedRun: boolean;
  onClose: () => void;
  onOpenEvidence: (ref: string) => void;
}> = ({ group, isRecordedRun, onClose, onOpenEvidence }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/75 flex items-center justify-end p-3"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${group.spec.name} drill-down`}
        data-testid={`group-drilldown-${group.spec.callsign}`}
        onClick={(e) => e.stopPropagation()}
        style={{ backgroundColor: '#050c1f' }}
        className="w-full max-w-[540px] h-full max-h-[94vh] rounded-2xl border-2 border-amber-400 shadow-2xl flex flex-col overflow-hidden text-xs text-slate-100"
      >
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-start justify-between gap-3 bg-[#08122b]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-amber-400 px-2 py-0.5 font-mono text-xs font-black text-slate-950">
                {group.spec.callsign}
              </span>
              <h2 className="text-base font-extrabold text-amber-200">{group.spec.name}</h2>
              <span className="rounded bg-slate-800 border border-slate-600 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                {group.status}
              </span>
              {isRecordedRun && (
                <span className="rounded bg-amber-950 border border-amber-500/60 px-1.5 py-0.5 font-mono text-[9.5px] text-amber-200">
                  RECORDED
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-300 mt-1">{group.verdictContribution}</p>
            <div className="flex flex-wrap gap-1.5 mt-1.5 font-mono text-[9.5px]">
              {group.spec.dependencyTags.map((t) => (
                <span key={t} className="rounded bg-slate-900 border border-slate-700 px-1.5 py-0.5 text-cyan-300">
                  dep:{t}
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close group drill-down"
            className="rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 px-2.5 py-1.5 text-slate-200 font-bold inline-flex items-center gap-1 shrink-0"
          >
            <X className="w-4 h-4" /> Close (Esc)
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Individual Registry Bots */}
          <div className="space-y-2">
            <h3 className="font-mono text-[10.5px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5" /> Individual Registry Bots ({group.bots.length})
            </h3>
            {group.bots.map((b) => (
              <div
                key={b.role}
                data-testid={`drilldown-bot-${b.role}`}
                className="rounded-xl border border-slate-700/80 bg-[#08132d] p-3 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-white flex items-center gap-1.5">
                      <span className="font-mono text-[10.5px] bg-amber-400/20 text-amber-200 border border-amber-400/40 px-1.5 py-0.5 rounded">
                        {b.callsign}
                      </span>
                      <span>{b.name}</span>
                    </div>
                    <div className="font-mono text-[9.5px] text-slate-400 mt-0.5">
                      Role: {b.role} · {b.layer} · Inst: {b.instructionVersion} · Model: {b.model} ({b.provider})
                    </div>
                  </div>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${
                      b.active ? 'bg-emerald-900/70 text-emerald-200' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {b.status}
                  </span>
                </div>

                <p className="text-[11px] text-slate-300">{b.mandate}</p>

                <div className="grid grid-cols-4 gap-1.5 font-mono text-[9.5px]">
                  <div className="rounded bg-slate-950 p-1.5 border border-slate-800">
                    <div className="text-slate-400 text-[8px]">TOKENS</div>
                    <div className="text-white font-bold">{fmtTok(b.totalTokens)}</div>
                  </div>
                  <div className="rounded bg-slate-950 p-1.5 border border-slate-800">
                    <div className="text-slate-400 text-[8px]">TOOL CALLS</div>
                    <div className="text-cyan-300 font-bold">{b.toolCalls !== null ? b.toolCalls : '—'}</div>
                  </div>
                  <div className="rounded bg-slate-950 p-1.5 border border-slate-800">
                    <div className="text-slate-400 text-[8px]">JOBS / ITEMS</div>
                    <div className="text-amber-200 font-bold">
                      {b.jobsHandled} / {b.findingsHandled}
                    </div>
                  </div>
                  <div className="rounded bg-slate-950 p-1.5 border border-slate-800">
                    <div className="text-slate-400 text-[8px]">CONF / REJ / BLK</div>
                    <div className="font-bold">
                      <span className="text-emerald-300">{b.confirmedCount}</span>/
                      <span className="text-orange-300">{b.rejectedCount}</span>/
                      <span className="text-rose-300">{b.blockedCount}</span>
                    </div>
                  </div>
                </div>

                <div className="font-mono text-[9.5px] text-slate-300 flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span>Health: {b.healthSummary}</span>
                  {b.pairedWith && (
                    <span className="text-cyan-300">
                      {b.isSharedReviewer ? `Shared reviewer ↔ ${b.pairedWith}` : `Paired ↔ ${b.pairedWith}`}
                    </span>
                  )}
                </div>

                {b.evidenceRefs.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {b.evidenceRefs.map((ref) => (
                      <button
                        key={ref}
                        type="button"
                        onClick={() => onOpenEvidence(ref)}
                        className="rounded bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/50 px-1.5 py-0.5 font-mono text-[9.5px] text-cyan-200"
                      >
                        {ref} ↗
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Group Findings & Blind Reviewer Verdicts */}
          <div className="space-y-2">
            <h3 className="font-mono text-[10.5px] font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5" /> Findings &amp; Blind Reviewer Verdicts ({group.findings.length})
            </h3>
            {group.findings.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-slate-400">
                No exceptions raised in this group for the current run.
              </div>
            ) : (
              group.findings.map((f) => {
                const rev = group.reviews.find((r) => r.finding_id === f.id);
                const isBlocked = rev?.verdict === 'reject' && rev.auto_rejected;
                return (
                  <div
                    key={f.id}
                    className={`rounded-xl border p-3 space-y-1.5 ${
                      isBlocked
                        ? 'border-rose-500/60 bg-rose-950/30'
                        : rev?.verdict === 'confirm'
                          ? 'border-emerald-500/40 bg-slate-950/90'
                          : 'border-slate-800 bg-slate-950/90'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-white">
                        {f.id}: {f.title}
                      </div>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold shrink-0 inline-flex items-center gap-1 ${
                          isBlocked
                            ? 'bg-rose-600 text-white'
                            : rev?.verdict === 'confirm'
                              ? 'bg-emerald-700 text-emerald-100'
                              : rev?.verdict === 'reject'
                                ? 'bg-orange-600 text-white'
                                : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {isBlocked ? (
                          <>
                            <XCircle className="w-3 h-3" /> BLOCKED (UNCITED)
                          </>
                        ) : rev?.verdict === 'confirm' ? (
                          <>
                            <CheckCircle2 className="w-3 h-3" /> CONFIRMED
                          </>
                        ) : (
                          rev?.verdict?.toUpperCase() ?? f.severity.toUpperCase()
                        )}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300">{f.source_excerpt}</p>
                    {f.amount > 0 && (
                      <div className="font-mono text-[10px] text-amber-300">
                        Amount: €{f.amount.toLocaleString('en-US')} · Rule: {f.rule_id}
                      </div>
                    )}
                    {rev && (
                      <div className="font-mono text-[9.5px] text-slate-400">
                        Reviewer ({rev.reviewer_role}): {rev.reasons}
                      </div>
                    )}
                    {f.evidence_refs.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {f.evidence_refs.map((ref) => (
                          <button
                            key={ref}
                            type="button"
                            onClick={() => onOpenEvidence(ref)}
                            className="rounded bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/50 px-1.5 py-0.5 font-mono text-[9.5px] text-cyan-200"
                          >
                            {ref} ↗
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
      </aside>
    </div>
  );
};
