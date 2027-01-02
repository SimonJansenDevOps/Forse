import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, ChevronRight, Cpu, ShieldAlert, X, XCircle } from 'lucide-react';
import type { DrillDownBotStatus, IndividualBotRuntimeDetail, WarRoomGroupRuntimeState } from '@shared/warRoomGroups';

function fmtTok(n: number | null): string {
  if (n === null) return '—';
  return n.toLocaleString('en-US');
}

function fmtCost(n: number | null): string {
  if (n === null) return '—';
  return `€${n.toFixed(4)}`;
}

const DRILL_STATUS_STYLE: Record<DrillDownBotStatus, string> = {
  BUSY: 'bg-amber-500 text-slate-950 font-black',
  COMPLETE: 'bg-emerald-700 text-emerald-100 font-bold',
  'STILL TO START': 'bg-sky-700 text-sky-100 font-bold',
  IDLE: 'bg-slate-800 text-slate-300 font-semibold',
};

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

  // Cap amplitude safely inside [2..22] of viewBox 0..24 so fraud spikes never spill outside monolith face
  const amp =
    state === 'flat'
      ? 0
      : state === 'alert'
        ? 9.2
        : state === 'running'
          ? Math.min(9.2, Math.max(5.5, 5.5 + Math.log10(Math.max(1, tokensPerSec)) * 2.0))
          : 5.0;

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
    <svg viewBox="0 0 72 24" className={`${className} overflow-hidden`} aria-hidden="true">
      <path
        d={path}
        fill="none"
        stroke={stroke}
        strokeWidth={2}
        strokeOpacity={state === 'flat' ? 0.5 : 0.98}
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
 * Solid Opaque Hover Block — shared identically between Live War Room v2 and Classic War Room.
 * Shows callsign, group name, exact bot count, truthful status counts, and top bots.
 */
export const GroupHoverCard: React.FC<{
  group: WarRoomGroupRuntimeState;
  style?: React.CSSProperties;
}> = ({ group, style }) => {
  const previewBots = group.bots.slice(0, 6);
  const remaining = group.bots.length - previewBots.length;

  return (
    <div
      role="tooltip"
      data-testid={`group-hover-${group.spec.callsign}`}
      style={{ backgroundColor: '#050c1f', opacity: 1, ...style }}
      className="fixed z-[90] w-[340px] max-w-[92vw] rounded-xl border-2 border-amber-400 p-3 shadow-[0_18px_48px_rgba(0,0,0,0.98)] text-[11px] text-slate-100 pointer-events-none"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-700 pb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="rounded bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] font-black text-slate-950 shrink-0">
            {group.spec.callsign}
          </span>
          <span className="font-extrabold text-amber-200 truncate">{group.spec.name}</span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-200 shrink-0">
            {group.bots.length} {group.bots.length === 1 ? 'bot' : 'bots'}
          </span>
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

      {/* Truthful status counts summing to group bot count */}
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[9px]">
        <span className="rounded bg-amber-500/20 border border-amber-500/40 px-1.5 py-0.5 text-amber-200">
          BUSY: {group.busyCount}
        </span>
        <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-emerald-200">
          COMPLETE: {group.completeCount}
        </span>
        <span className="rounded bg-sky-500/20 border border-sky-500/40 px-1.5 py-0.5 text-sky-200">
          STILL TO START: {group.stillToStartCount}
        </span>
        <span className="rounded bg-slate-800 border border-slate-700 px-1.5 py-0.5 text-slate-300">
          IDLE: {group.idleCount}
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
        {previewBots.map((b) => (
          <div
            key={b.role}
            className="rounded bg-[#0a1530] border border-slate-700/80 px-2 py-1 flex items-center justify-between gap-2 text-[10px]"
          >
            <div className="min-w-0">
              <div className="font-bold text-white truncate">
                <span className="font-mono text-amber-300 mr-1">{b.callsign}</span>
                {b.name}
              </div>
            </div>
            <span className={`rounded px-1.5 py-0.5 font-mono text-[8.5px] shrink-0 ${DRILL_STATUS_STYLE[b.drillDownStatus]}`}>
              {b.drillDownStatus}
            </span>
          </div>
        ))}
        {remaining > 0 && (
          <div className="font-mono text-[9.5px] text-amber-300/90 text-center pt-0.5">
            + {remaining} more bot{remaining === 1 ? '' : 's'} — click to view all {group.bots.length}
          </div>
        )}
      </div>

      <div className="mt-2 pt-1.5 border-t border-slate-800 flex items-center justify-between font-mono text-[9.5px] text-cyan-300">
        <span>Esc dismisses</span>
        <span className="font-bold">Click to drill down (L1 → L2) →</span>
      </div>
    </div>
  );
};

/**
 * Level 1 (Group Bot List) → Level 2 (Bot Detail) Drill-Down Panel.
 * Shared identically between Live War Room v2 and Classic War Room.
 * Live-updates rows while open without closing/reopening; Escape steps back or closes.
 */
export const GroupDrillDownModal: React.FC<{
  group: WarRoomGroupRuntimeState;
  isRecordedRun: boolean;
  onClose: () => void;
  onOpenEvidence: (ref: string) => void;
}> = ({ group, isRecordedRun, onClose, onOpenEvidence }) => {
  const [selectedBotRole, setSelectedBotRole] = useState<string | null>(null);

  // Reset to Level 1 if user switches groups
  useEffect(() => {
    setSelectedBotRole(null);
  }, [group.spec.id]);

  // Escape closes Level 2 -> Level 1, or Level 1 -> War Room
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedBotRole) setSelectedBotRole(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, selectedBotRole]);

  const selectedBot: IndividualBotRuntimeDetail | null = selectedBotRole
    ? group.bots.find((b) => b.role === selectedBotRole) ?? null
    : null;

  const botFindings = selectedBot
    ? group.findings.filter((f) => f.worker_role === selectedBot.role)
    : [];
  const botReviews = selectedBot
    ? group.reviews.filter((r) => r.reviewer_role === selectedBot.role)
    : [];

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
        className="w-full max-w-[580px] h-full max-h-[94vh] rounded-2xl border-2 border-amber-400 shadow-2xl flex flex-col overflow-hidden text-xs text-slate-100"
      >
        {/* Header with Breadcrumb */}
        <div className="p-4 border-b border-slate-800 space-y-2 bg-[#08122b]">
          {/* Breadcrumb row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400">
              <button
                type="button"
                onClick={onClose}
                className="hover:text-amber-200 underline decoration-slate-600 cursor-pointer"
              >
                War Room
              </button>
              <ChevronRight className="w-3 h-3" />
              <button
                type="button"
                onClick={() => setSelectedBotRole(null)}
                className={`cursor-pointer ${selectedBot ? 'hover:text-amber-200 underline decoration-slate-600' : 'text-amber-200 font-bold'}`}
              >
                {group.spec.callsign} {group.spec.name}
              </button>
              {selectedBot && (
                <>
                  <ChevronRight className="w-3 h-3" />
                  <span className="text-cyan-300 font-bold truncate max-w-[180px]">{selectedBot.name}</span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close group drill-down"
              className="rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 px-2.5 py-1 text-slate-200 font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" /> Close (Esc)
            </button>
          </div>

          {/* Group Title + Truthful Status Counts */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-amber-400 px-2 py-0.5 font-mono text-xs font-black text-slate-950">
              {group.spec.callsign}
            </span>
            <h2 className="text-base font-extrabold text-amber-200">{group.spec.name}</h2>
            <span className="rounded bg-slate-800 border border-slate-600 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
              {group.bots.length} {group.bots.length === 1 ? 'bot' : 'bots'}
            </span>
            {isRecordedRun && (
              <span className="rounded bg-amber-950 border border-amber-500/60 px-1.5 py-0.5 font-mono text-[9.5px] text-amber-200">
                RECORDED
              </span>
            )}
          </div>

          <div
            data-testid={`drilldown-status-counts-${group.spec.callsign}`}
            className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]"
          >
            <span className="rounded bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-amber-200">
              BUSY: <strong>{group.busyCount}</strong>
            </span>
            <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-emerald-200">
              COMPLETE: <strong>{group.completeCount}</strong>
            </span>
            <span className="rounded bg-sky-500/20 border border-sky-500/40 px-2 py-0.5 text-sky-200">
              STILL TO START: <strong>{group.stillToStartCount}</strong>
            </span>
            <span className="rounded bg-slate-800 border border-slate-700 px-2 py-0.5 text-slate-300">
              IDLE: <strong>{group.idleCount}</strong>
            </span>
          </div>
        </div>

        {/* Scrollable Body: Level 1 (Group Bot List) OR Level 2 (Bot Detail) */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {!selectedBot ? (
            /* ================= LEVEL 1: EVERY BOT IN GROUP ================= */
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-mono text-[10.5px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5" /> Level 1 — All Bots in Group ({group.bots.length})
                  </h3>
                  <span className="font-mono text-[9.5px] text-slate-400">Click any row for Level 2 detail</span>
                </div>

                {group.bots.map((b) => {
                  const hbState: WarRoomGroupRuntimeState['heartbeatState'] =
                    b.drillDownStatus === 'BUSY'
                      ? 'running'
                      : b.drillDownStatus === 'IDLE' || b.drillDownStatus === 'STILL TO START'
                        ? 'flat'
                        : b.status === 'FRAUD' || b.status === 'BLOCKED' || b.status === 'REJECTED'
                          ? 'alert'
                          : 'calm';
                  return (
                    <button
                      key={b.role}
                      type="button"
                      data-testid={`drilldown-bot-${b.role}`}
                      onClick={() => setSelectedBotRole(b.role)}
                      className="w-full text-left rounded-xl border border-slate-700/80 hover:border-amber-400 bg-[#08132d] hover:bg-[#0d1c42] p-3 transition flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[10px] bg-amber-400/20 text-amber-200 border border-amber-400/40 px-1.5 py-0.5 rounded font-bold">
                            {b.callsign}
                          </span>
                          <span className="font-extrabold text-white truncate">{b.name}</span>
                          <span className="rounded bg-slate-900 border border-slate-700 px-1.5 py-0.5 font-mono text-[8.5px] uppercase text-cyan-300">
                            {b.roleKind}
                          </span>
                        </div>
                        <div className="font-mono text-[9.5px] text-slate-400 flex flex-wrap items-center gap-2">
                          <span>Tokens: <strong className="text-slate-200">{fmtTok(b.totalTokens)}</strong></span>
                          <span>Confirmed: <strong className="text-emerald-300">{b.confirmedCount}</strong></span>
                          <span>Blocked: <strong className="text-rose-300">{b.blockedCount}</strong></span>
                          {b.pairedWith && <span className="text-cyan-300">Paired ↔ {b.pairedWith}</span>}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <div className="w-12 h-4">
                          <GroupHeartbeatSvg
                            state={hbState}
                            status={b.status}
                            tokensPerSec={b.totalTokens ? Math.round(b.totalTokens / 10) : 0}
                            animate={b.drillDownStatus === 'BUSY'}
                            className="w-full h-full"
                          />
                        </div>
                        <span
                          data-testid={`drilldown-bot-status-${b.role}`}
                          className={`rounded px-2 py-0.5 font-mono text-[9.5px] ${DRILL_STATUS_STYLE[b.drillDownStatus]}`}
                        >
                          {b.drillDownStatus}
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Group-Level Findings Summary */}
              {group.findings.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <h3 className="font-mono text-[10.5px] font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5" /> Group Findings ({group.findings.length})
                  </h3>
                  {group.findings.slice(0, 6).map((f) => (
                    <div key={f.id} className="rounded-lg border border-slate-800 bg-slate-950/90 p-2.5 text-[11px]">
                      <div className="font-bold text-white">{f.id}: {f.title}</div>
                      <div className="font-mono text-[9.5px] text-amber-300 mt-0.5">
                        {f.cycle_id ?? 'P2P'} · {f.control_ids?.join(', ') || f.rule_id}
                        {f.amount > 0 ? ` · €${f.amount.toLocaleString('en-US')}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            /* ================= LEVEL 2: INDIVIDUAL BOT DETAIL ================= */
            <div data-testid={`drilldown-level2-${selectedBot.role}`} className="space-y-4">
              <button
                type="button"
                onClick={() => setSelectedBotRole(null)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/10 hover:bg-amber-500/20 px-3 py-1.5 text-amber-200 font-bold cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to {group.spec.name} ({group.bots.length})
              </button>

              <div className="rounded-xl border border-slate-700 bg-[#08132d] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs bg-amber-400 text-slate-950 px-1.5 py-0.5 rounded font-black">
                        {selectedBot.callsign}
                      </span>
                      <h3 className="text-sm font-extrabold text-white">{selectedBot.name}</h3>
                    </div>
                    <div className="font-mono text-[10px] text-slate-400 mt-1">
                      Role: {selectedBot.role} · Kind: {selectedBot.roleKind} · Inst: {selectedBot.instructionVersion} · Model: {selectedBot.model} ({selectedBot.provider})
                    </div>
                  </div>
                  <span className={`rounded px-2 py-0.5 font-mono text-[10px] ${DRILL_STATUS_STYLE[selectedBot.drillDownStatus]}`}>
                    {selectedBot.drillDownStatus}
                  </span>
                </div>

                <p className="text-xs text-slate-200 leading-relaxed">{selectedBot.mandate}</p>

                <div className="grid grid-cols-4 gap-2 font-mono text-[10px]">
                  <div className="rounded bg-slate-950 p-2 border border-slate-800">
                    <div className="text-slate-400 text-[8.5px]">TOKENS</div>
                    <div className="text-white font-bold">{fmtTok(selectedBot.totalTokens)}</div>
                  </div>
                  <div className="rounded bg-slate-950 p-2 border border-slate-800">
                    <div className="text-slate-400 text-[8.5px]">EST. COST</div>
                    <div className="text-amber-300 font-bold">{fmtCost(selectedBot.costEur)}</div>
                  </div>
                  <div className="rounded bg-slate-950 p-2 border border-slate-800">
                    <div className="text-slate-400 text-[8.5px]">JOBS / ITEMS</div>
                    <div className="text-cyan-300 font-bold">{selectedBot.jobsHandled} / {selectedBot.findingsHandled}</div>
                  </div>
                  <div className="rounded bg-slate-950 p-2 border border-slate-800">
                    <div className="text-slate-400 text-[8.5px]">CONF / REJ / BLK</div>
                    <div className="font-bold">
                      <span className="text-emerald-300">{selectedBot.confirmedCount}</span>/
                      <span className="text-orange-300">{selectedBot.rejectedCount}</span>/
                      <span className="text-rose-300">{selectedBot.blockedCount}</span>
                    </div>
                  </div>
                </div>

                <div className="font-mono text-[10px] text-slate-300 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800">
                  <span>{selectedBot.healthSummary}</span>
                  {selectedBot.pairedWith && (
                    <span className="text-cyan-300">
                      {selectedBot.isSharedReviewer ? `Shared reviewer ↔ ${selectedBot.pairedWith}` : `Paired ↔ ${selectedBot.pairedWith}`}
                    </span>
                  )}
                </div>

                {selectedBot.evidenceRefs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {selectedBot.evidenceRefs.map((ref) => (
                      <button
                        key={ref}
                        type="button"
                        onClick={() => onOpenEvidence(ref)}
                        className="rounded bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/50 px-2 py-0.5 font-mono text-[10px] text-cyan-200 cursor-pointer"
                      >
                        {ref} ↗
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Bot-specific Findings */}
              {botFindings.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-mono text-[10.5px] font-extrabold uppercase text-emerald-300">
                    Findings Produced ({botFindings.length})
                  </h4>
                  {botFindings.map((f) => {
                    const rev = group.reviews.find((r) => r.finding_id === f.id);
                    const isBlocked = rev?.verdict === 'reject' && rev.auto_rejected;
                    return (
                      <div key={f.id} className="rounded-xl border border-slate-700 bg-slate-950/90 p-3 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-bold text-white">{f.id}: {f.title}</div>
                          <span className="rounded px-1.5 py-0.5 font-mono text-[9px] font-bold bg-slate-800 text-emerald-200 shrink-0 inline-flex items-center gap-1">
                            {isBlocked ? <><XCircle className="w-3 h-3 text-rose-400" /> BLOCKED</> : <><CheckCircle2 className="w-3 h-3 text-emerald-400" /> {rev?.verdict?.toUpperCase() ?? f.severity.toUpperCase()}</>}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300">{f.source_excerpt}</p>
                        <div className="font-mono text-[9.5px] text-amber-300">
                          Cycle: {f.cycle_id ?? '—'} · Typology: {f.typology_id ?? '—'} · Controls: {f.control_ids?.join(', ') || '—'}
                          {f.ideal_sod_refs && f.ideal_sod_refs.length > 0 ? ` · SoD: ${f.ideal_sod_refs.join(', ')}` : ''}
                        </div>
                        {f.evidence_refs.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {f.evidence_refs.map((ref) => (
                              <button
                                key={ref}
                                type="button"
                                onClick={() => onOpenEvidence(ref)}
                                className="rounded bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/50 px-1.5 py-0.5 font-mono text-[9.5px] text-cyan-200 cursor-pointer"
                              >
                                {ref} ↗
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Reviewer Verdicts */}
              {botReviews.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-mono text-[10.5px] font-extrabold uppercase text-cyan-300">
                    Independent Blind Reviewer Verdicts ({botReviews.length})
                  </h4>
                  {botReviews.map((r) => (
                    <div key={r.id} className="rounded-xl border border-slate-700 bg-slate-950/90 p-3 space-y-1">
                      <div className="flex items-center justify-between font-mono text-[10px]">
                        <span className="font-bold text-white">Finding {r.finding_id}</span>
                        <span className={r.verdict === 'confirm' ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                          {r.auto_rejected ? 'AUTO-REJECTED (UNCITED)' : r.verdict.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300">{r.reasons}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
