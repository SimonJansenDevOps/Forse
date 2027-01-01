import React from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Eye,
  GitBranch,
  Layers,
  Scale,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { BotAssignment, BotLiveState, BotRoleId, RunState } from '@shared/schemas';

interface Props {
  run: RunState | null;
  assignments: BotAssignment[];
  selectedBot: BotRoleId | null;
  onSelectBot: (role: BotRoleId) => void;
}

const WORKER_ORDER: Array<{ role: BotRoleId; short: string }> = [
  { role: 'planning_risk', short: 'Planning' },
  { role: 'completeness', short: 'Complete' },
  { role: 'business_process_understanding', short: 'Process Map' },
  { role: 'process_audit', short: 'P2P Audit' },
  { role: 'je_anomaly', short: 'JE & Cut-Off' },
  { role: 'consolidation', short: 'Consolid.' },
  { role: 'cash_flow', short: 'Cash Flow' },
  { role: 'ma_contract', short: 'M&A SPA' },
  { role: 'internal_control', short: 'Controls' },
  { role: 'diagram_builder', short: 'Diagrams' },
];

function statusStyle(status?: BotLiveState['status']) {
  switch (status) {
    case 'working':
      return 'border-cyan-400 bg-cyan-950/70 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.28)] ring-1 ring-cyan-400/40';
    case 'debating':
      return 'border-amber-400 bg-amber-950/70 text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.3)] ring-1 ring-amber-400/40';
    case 'reviewing':
      return 'border-violet-400 bg-violet-950/70 text-violet-100 shadow-[0_0_16px_rgba(167,139,250,0.28)]';
    case 'blocked':
      return 'border-rose-500 bg-rose-950/80 text-rose-100 shadow-[0_0_18px_rgba(244,63,94,0.35)] animate-pulse';
    case 'done':
      return 'border-emerald-500/70 bg-emerald-950/40 text-emerald-100';
    case 'error':
      return 'border-rose-500 bg-rose-950/70 text-rose-200';
    default:
      return 'border-slate-700/80 bg-slate-900/80 text-slate-300';
  }
}

function statusDot(status?: BotLiveState['status']) {
  switch (status) {
    case 'working':
      return 'bg-cyan-400 animate-ping';
    case 'debating':
      return 'bg-amber-400 animate-pulse';
    case 'reviewing':
      return 'bg-violet-400 animate-pulse';
    case 'blocked':
      return 'bg-rose-500 animate-ping';
    case 'done':
      return 'bg-emerald-400';
    case 'error':
      return 'bg-rose-500';
    default:
      return 'bg-slate-600';
  }
}

export const BotHierarchyCanvas: React.FC<Props> = ({
  run,
  assignments,
  selectedBot,
  onSelectBot,
}) => {
  const getLive = (role: BotRoleId): BotLiveState | undefined => run?.bot_states?.[role];
  const getCfg = (role: BotRoleId): BotAssignment | undefined =>
    assignments.find((a) => a.role === role);

  const renderCard = (
    role: BotRoleId,
    label: string,
    icon: React.ReactNode,
    mandate: string,
    compact = false,
  ) => {
    const live = getLive(role);
    const cfg = getCfg(role);
    const isSelected = selectedBot === role;
    return (
      <button
        key={role}
        type="button"
        onClick={() => onSelectBot(role)}
        className={`text-left rounded-xl border transition-all duration-200 ${
          compact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'
        } ${statusStyle(live?.status)} ${
          isSelected ? 'ring-2 ring-white/80 scale-[1.01]' : 'hover:border-slate-400'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="shrink-0 opacity-90">{icon}</span>
            <span className={`font-semibold truncate ${compact ? 'text-xs' : 'text-sm'}`}>
              {label}
            </span>
          </div>
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span
              className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${statusDot(live?.status)}`}
            />
            <span
              className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                live?.status === 'done'
                  ? 'bg-emerald-400'
                  : live?.status === 'working'
                    ? 'bg-cyan-400'
                    : live?.status === 'debating'
                      ? 'bg-amber-400'
                      : live?.status === 'reviewing'
                        ? 'bg-violet-400'
                        : live?.status === 'blocked'
                          ? 'bg-rose-500'
                          : 'bg-slate-600'
              }`}
            />
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between text-[10px] font-mono opacity-80">
          <span>{mandate}</span>
          <span>
            {live && live.tokens.totalTokens > 0
              ? `${live.tokens.totalTokens.toLocaleString()} tok`
              : cfg?.model.replace('gemini-', 'g-')}
          </span>
        </div>
        {!compact && live?.currentTask && (
          <p className="mt-1 text-[11px] opacity-85 line-clamp-1">{live.currentTask}</p>
        )}
      </button>
    );
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-800/80">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-cyan-400" />
          <h2 className="text-sm font-bold tracking-wide uppercase text-slate-200">
            7-Layer Audit Bot Hierarchy (Live State Machine)
          </h2>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-cyan-400" /> Working
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-amber-400" /> Debating
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-violet-400" /> Reviewing
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-400" /> Verified
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-rose-500" /> Escalated
          </span>
        </div>
      </div>

      {/* Layers 1 & 2: Team Leader <-> Confirmation Bot */}
      <div className="grid grid-cols-1 md:grid-cols-11 gap-2 items-center">
        <div className="md:col-span-5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 mb-1">
            Layer 1 — Planner
          </div>
          {renderCard(
            'team_leader',
            'Team Leader Bot',
            <Bot className="w-4 h-4 text-cyan-400" />,
            'BAND: Planner',
          )}
        </div>
        <div className="md:col-span-1 flex flex-col items-center justify-center text-amber-400">
          <Scale className="w-4 h-4" />
          <span className="text-[9px] font-mono uppercase">Check</span>
        </div>
        <div className="md:col-span-5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 mb-1">
            Layer 2 — Decision Checker (Split x2 → Human)
          </div>
          {renderCard(
            'confirmation_bot',
            'Confirmation Bot',
            <AlertTriangle className="w-4 h-4 text-amber-400" />,
            'Agree / Disagree Only',
          )}
        </div>
      </div>

      {/* Layers 3 & 4: 10 Parallel Workers paired 1-to-1 with 10 Independent Reviewers */}
      <div>
        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-500 mb-1.5">
          <span>Layer 3 — 10 Independent Workers (Job-Scoped) → Layer 4 — Paired Independent Reviewers</span>
          <span className="text-violet-300">Zero Worker Reasoning Shared</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {WORKER_ORDER.map((w) => {
            const revRole = `reviewer_${w.role}` as BotRoleId;
            const revLive = getLive(revRole);
            return (
              <div
                key={w.role}
                className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-1.5 space-y-1"
              >
                {renderCard(
                  w.role,
                  w.short,
                  <Activity className="w-3.5 h-3.5 text-cyan-400" />,
                  'Builder',
                  true,
                )}
                <button
                  type="button"
                  onClick={() => onSelectBot(revRole)}
                  className={`w-full flex items-center justify-between rounded-lg border px-2 py-1 text-[10px] font-mono transition ${statusStyle(revLive?.status)} ${
                    selectedBot === revRole ? 'ring-2 ring-white/80' : ''
                  }`}
                >
                  <span className="flex items-center gap-1 truncate">
                    <Eye className="w-3 h-3 text-violet-300 shrink-0" />
                    Rev
                  </span>
                  <span>
                    {revLive?.status === 'done'
                      ? 'OK'
                      : revLive?.status === 'reviewing'
                        ? 'CHECK'
                        : 'WAIT'}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Layers 5, 6, 7 + Human Sign-Off */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-2 pt-1">
        <div>
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 mb-1">
            Layer 5 — Integrator
          </div>
          {renderCard(
            'coordinator',
            'Coordinator Bot',
            <GitBranch className="w-4 h-4 text-sky-400" />,
            'Confirmed-Only Merge',
          )}
        </div>
        <div>
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 mb-1">
            Layer 6A — Cross-Cycle
          </div>
          {renderCard(
            'risk_identifier',
            'Risk Identifier',
            <ShieldAlert className="w-4 h-4 text-rose-400" />,
            'Systemic Risk',
          )}
        </div>
        <div>
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 mb-1">
            Layer 6B — High-Risk
          </div>
          {renderCard(
            'double_checker',
            'Double Checker',
            <ShieldCheck className="w-4 h-4 text-violet-400" />,
            'Primary Re-Verify',
          )}
        </div>
        <div>
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 mb-1">
            Layer 7 → Human Gate
          </div>
          {renderCard(
            'final_reviewer',
            'Final Reviewer',
            run?.human_signoff?.signed ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <UserCheck className="w-4 h-4 text-emerald-300" />
            ),
            run?.human_signoff?.signed ? 'Human Signed' : 'Pre-Sign-Off',
          )}
        </div>
      </div>
    </div>
  );
};
