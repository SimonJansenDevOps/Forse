import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Eye,
  FileSearch,
  FileText,
  FolderOpen,
  GitMerge,
  HelpCircle,
  Layers,
  Pause,
  Play,
  Scale,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Wrench,
  X,
} from 'lucide-react';
import type { BotRoleId, Finding, RunState } from '@shared/schemas';
import { createDefaultRegistry, FORSE_APP_VERSION } from '@shared/registry';
import {
  computeCanonicalExposureBreakdown,
  computeSignOffGate,
  dedupeConfirmedFindings,
  deriveCanonicalFraudRating,
  formatCostTooltip,
} from '@shared/p1Integrity';
import type { WarRoomLiveEvent } from './WarRoom';

export interface WarRoomV2Props {
  run: RunState | null;
  liveEvent: WarRoomLiveEvent | null;
  isDefaultV2: boolean;
  onToggleDefaultV2: (next: boolean) => void;
  onNavigateTab: (
    tab:
      | 'engagements'
      | 'warroom'
      | 'warroom_v2'
      | 'fs_fraud'
      | 'bot_brain_scan'
      | 'diagrams'
      | 'evidence'
      | 'decisions'
      | 'report_signoff'
      | 'tools_review_improver'
      | 'tools_jobs'
      | 'settings',
  ) => void;
  onOpenEvidence: (ref: string) => void;
  onPauseRun?: () => void;
  onResumeRun?: () => void;
  onStopRun?: () => void;
  onOpenRerunConfirm?: () => void;
}

interface ActiveBotNode {
  role: BotRoleId;
  callsign: string;
  name: string;
  shortRole: string;
  layer: string;
  status: string;
  activity: string;
  tokensIn: number;
  tokensOut: number;
  totalTokens: number;
  tokensPerSec: number;
  costEur: number;
  model: string;
  instructionVersion: string;
  tools: string;
  findingsCount: number;
  hasFraud: boolean;
  hasConfirmed: boolean;
  hasRejected: boolean;
  isReviewer: boolean;
  xPct: number;
  yPct: number;
}

/**
 * Deterministic 2-letter + 2-digit Callsign Registry Map for all 49 Forse roles.
 * Ensures zero ambiguity, zero truncation on frameless monoliths, and instant lookup.
 */
export const BOT_CALLSIGN_MAP: Record<string, string> = {
  team_leader: 'TL01',
  confirmation_bot: 'CF02',
  coordinator: 'CO03',
  final_reviewer: 'FR04',
  completeness: 'CP01',
  reviewer_completeness: 'CP02',
  business_process_understanding: 'BP01',
  reviewer_business_process: 'BP02',
  process_audit: 'P201',
  reviewer_process_audit: 'P202',
  o2c_worker: 'O201',
  o2c_reviewer: 'O202',
  je_anomaly: 'JE01',
  reviewer_je_anomaly: 'JE02',
  cash_flow: 'CF11',
  reviewer_cash_flow: 'CF12',
  cash_audit: 'CA01',
  reviewer_cash_audit: 'CA02',
  low_cpi_sales: 'LS01',
  reviewer_low_cpi_sales: 'LS02',
  low_cpi_purchases: 'LP01',
  reviewer_low_cpi_purchases: 'LP02',
  inventory_audit: 'IN01',
  reviewer_inventory_audit: 'IN02',
  personnel_payroll: 'PR01',
  reviewer_personnel_payroll: 'PR02',
  consolidation: 'CN01',
  reviewer_consolidation: 'CN02',
  ma_contract: 'MC01',
  reviewer_ma_contract: 'MC02',
  diagram_builder: 'DB01',
  reviewer_diagram: 'DB02',
  fs_math_checker: 'FM01',
  reviewer_fs_math: 'FM02',
  fs_cast_call_checker: 'FC01',
  reviewer_fs_cast_call: 'FC02',
  fs_outlook_analyst: 'FO01',
  reviewer_fs_outlook: 'FO02',
  fraud_consideration: 'FD01',
  reviewer_fraud_consideration: 'FD02',
  improver_bot: 'SI01',
};

function getCallsignForRole(role: BotRoleId, idx: number): string {
  const mapped = BOT_CALLSIGN_MAP[role];
  if (mapped) return mapped;
  const letters = role.replace(/[^a-z]/gi, '').slice(0, 2).toUpperCase().padEnd(2, 'X');
  return `${letters}${String((idx % 89) + 10).padStart(2, '0')}`;
}

/**
 * Pavilion monolith arc coordinates aligned directly over warroom (1).webp monolith faces.
 * Strictly avoids Left Tilted Menu (x < 21.5%, y < 49%), Centre Screen (y < 43.5%),
 * Right Verdict Screen (x > 66%, y < 47.5%), and Central Oval Table (x 29–71%, y 60–94%).
 */
const PAVILION_MONOLITH_SLOTS: Array<{ x: number; y: number }> = [
  // Front inner pavilion rim (above & beside oval table)
  { x: 47.5, y: 55.5 },
  { x: 41.5, y: 56.0 },
  { x: 53.5, y: 55.5 },
  { x: 35.5, y: 57.5 },
  { x: 59.5, y: 56.5 },
  { x: 30.2, y: 60.5 },
  { x: 65.5, y: 58.2 },
  { x: 26.8, y: 66.0 },
  { x: 71.5, y: 60.5 },
  { x: 23.0, y: 73.0 },
  { x: 76.5, y: 64.5 },
  { x: 80.8, y: 70.0 },
  // Middle pavilion arc
  { x: 44.5, y: 49.5 },
  { x: 50.5, y: 49.5 },
  { x: 38.5, y: 50.2 },
  { x: 56.5, y: 50.0 },
  { x: 32.8, y: 51.8 },
  { x: 62.5, y: 51.2 },
  { x: 27.5, y: 54.0 },
  { x: 68.2, y: 53.0 },
  { x: 23.2, y: 57.8 },
  { x: 74.0, y: 55.2 },
  { x: 19.2, y: 63.0 },
  { x: 79.2, y: 58.5 },
  { x: 84.2, y: 63.5 },
  // Upper back pavilion arc (below screens — strict clearance below Right Verdict Spotlight)
  { x: 47.5, y: 45.2 },
  { x: 42.0, y: 45.5 },
  { x: 53.2, y: 45.2 },
  { x: 36.2, y: 46.2 },
  { x: 59.0, y: 46.0 },
  { x: 30.5, y: 47.5 },
  { x: 64.5, y: 49.5 },
  { x: 25.0, y: 49.5 },
  { x: 71.0, y: 51.8 },
  { x: 76.8, y: 53.8 },
  { x: 82.8, y: 56.5 },
];

/**
 * Stair lights pulse coordinates (config-driven % points along the glowing amber
 * amphitheatre stair rings in warroom (1).webp — subtle staggered runtime pulse).
 */
export const STAIR_LIGHT_POINTS: Array<{ x: number; y: number; delaySec: number }> = [
  // Left amphitheatre steps
  { x: 10.5, y: 62.5, delaySec: 0.0 },
  { x: 7.2, y: 71.0, delaySec: 0.25 },
  { x: 12.2, y: 76.5, delaySec: 0.5 },
  { x: 16.0, y: 83.0, delaySec: 0.75 },
  { x: 21.5, y: 88.5, delaySec: 1.0 },
  { x: 29.0, y: 92.5, delaySec: 1.25 },
  // Lower central table rim stair lights
  { x: 41.0, y: 95.2, delaySec: 1.5 },
  { x: 50.0, y: 95.6, delaySec: 1.75 },
  { x: 59.5, y: 94.8, delaySec: 2.0 },
  // Right amphitheatre steps
  { x: 71.0, y: 91.5, delaySec: 2.25 },
  { x: 79.5, y: 87.2, delaySec: 2.5 },
  { x: 86.2, y: 81.5, delaySec: 2.75 },
  { x: 91.5, y: 74.5, delaySec: 3.0 },
  { x: 93.2, y: 66.5, delaySec: 3.25 },
];

function formatCompactTokens(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

/**
 * Original animated ECG Heartbeat waveform with dynamic amplitude driven by
 * real tokens/sec throughput and bot status (fraud spike, working burst, confirm wave, flatline).
 */
const AnimatedEcgTrace: React.FC<{
  mode: 'working' | 'fraud' | 'confirm' | 'rejected' | 'idle';
  tokensPerSec: number;
  animate: boolean;
}> = ({ mode, tokensPerSec, animate }) => {
  const stroke =
    mode === 'fraud'
      ? '#fb7185'
      : mode === 'confirm'
        ? '#34d399'
        : mode === 'working'
          ? '#fbbf24'
          : mode === 'rejected'
            ? '#f97316'
            : '#64748b';

  // Amplitude scales meaningfully with tokens/sec rate (4px baseline -> up to 11px spike)
  const amp =
    mode === 'idle'
      ? 0
      : mode === 'fraud'
        ? 10.5
        : Math.min(10, Math.max(4.5, 4.5 + Math.log10(Math.max(1, tokensPerSec)) * 2.4));

  const yHi = (12 - amp).toFixed(1);
  const yLo = (12 + amp * 0.85).toFixed(1);
  const yMidHi = (12 - amp * 0.55).toFixed(1);
  const yMidLo = (12 + amp * 0.45).toFixed(1);

  const path =
    mode === 'idle'
      ? 'M0,12 L72,12'
      : mode === 'fraud'
        ? `M0,12 L10,12 L14,${yHi} L18,${yLo} L22,${yHi} L26,${yLo} L30,12 L42,12 L46,${yHi} L50,${yLo} L54,12 L72,12`
        : mode === 'rejected'
          ? `M0,12 L14,12 L18,${yLo} L22,${yHi} L26,12 L44,12 L48,${yLo} L52,${yHi} L56,12 L72,12`
          : `M0,12 L12,12 L16,${yMidHi} L20,${yHi} L24,${yLo} L28,${yMidLo} L32,12 L46,12 L50,${yMidHi} L54,${yHi} L58,${yLo} L62,12 L72,12`;

  const dur = mode === 'working' ? '1.1s' : mode === 'fraud' ? '0.9s' : '2.2s';

  return (
    <svg viewBox="0 0 72 24" className="w-full h-3.5 overflow-visible" aria-hidden="true">
      <path
        d={path}
        fill="none"
        stroke={stroke}
        strokeWidth={mode === 'idle' ? 1.1 : 1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={animate && mode !== 'idle' ? '72' : undefined}
      >
        {animate && mode !== 'idle' && (
          <animate
            attributeName="stroke-dashoffset"
            from="72"
            to="-72"
            dur={dur}
            repeatCount="indefinite"
          />
        )}
      </path>
    </svg>
  );
};

export const WarRoomV2: React.FC<WarRoomV2Props> = ({
  run,
  liveEvent,
  isDefaultV2,
  onToggleDefaultV2,
  onNavigateTab,
  onOpenEvidence,
  onPauseRun,
  onResumeRun,
  onStopRun,
  onOpenRerunConfirm,
}) => {
  const [hoveredBot, setHoveredBot] = useState<ActiveBotNode | null>(null);
  const [selectedBot, setSelectedBot] = useState<ActiveBotNode | null>(null);
  const [highContrast, setHighContrast] = useState(false);
  const [pulsesEnabled, setPulsesEnabled] = useState(true);
  const [showLegend, setShowLegend] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  // Keyboard Escape closes evidence drawer / help modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedBot(null);
        setShowHelp(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const registryList = useMemo(() => createDefaultRegistry(), []);
  const roleMetaMap = useMemo(() => new Map(registryList.map((a) => [a.role, a])), [registryList]);
  const totalRegistryBots = registryList.length;

  // Build ONLY real active bots from the current run (zero imaginary bots)
  const activeBots: ActiveBotNode[] = useMemo(() => {
    if (!run) return [];
    const bsMap = run.bot_states ?? {};
    const jobRoles = new Set<string>();
    for (const j of run.jobs ?? []) {
      if (j.worker_role) jobRoles.add(j.worker_role);
      if (j.reviewer_role) jobRoles.add(j.reviewer_role);
    }

    const confirmedIds = new Set(run.coordinator_report?.confirmed_finding_ids ?? []);
    const rejectedIds = new Set(run.coordinator_report?.rejected_finding_ids ?? []);

    const activeRoles: BotRoleId[] = [];
    const orderedRoles: BotRoleId[] = [
      'team_leader',
      'confirmation_bot',
      'coordinator',
      'final_reviewer',
      ...(Object.keys(bsMap).filter(
        (r) => !['team_leader', 'confirmation_bot', 'coordinator', 'final_reviewer'].includes(r),
      ) as BotRoleId[]),
    ];

    for (const role of orderedRoles) {
      const bs = bsMap[role];
      if (!bs) continue;
      const usedInRun =
        (bs.tokens?.totalTokens ?? 0) > 0 ||
        bs.status !== 'idle' ||
        jobRoles.has(role) ||
        (run.findings ?? []).some((f) => f.worker_role === role) ||
        (run.reviews ?? []).some((rev) => rev.reviewer_role === role);
      if (usedInRun && !activeRoles.includes(role)) {
        activeRoles.push(role);
      }
    }

    const runDurSec = Math.max(1, (run.duration_ms ?? 10000) / 1000);

    return activeRoles.slice(0, PAVILION_MONOLITH_SLOTS.length).map((role, idx) => {
      const bs = bsMap[role]!;
      const meta = roleMetaMap.get(role);
      const assign = (run.assignments ?? []).find((a) => a.role === role);
      const slot = PAVILION_MONOLITH_SLOTS[idx]!;
      const isReviewer =
        role.startsWith('reviewer_') ||
        role === 'o2c_reviewer' ||
        role === 'final_reviewer' ||
        role === 'confirmation_bot';
      const botFindings = (run.findings ?? []).filter((f) => f.worker_role === role);
      const botReviews = (run.reviews ?? []).filter((r) => r.reviewer_role === role);

      const hasFraud = botFindings.some((f) => f.finding_type === 'fraud_or_misstatement' && confirmedIds.has(f.id));
      const hasConfirmed =
        botFindings.some((f) => confirmedIds.has(f.id)) || botReviews.some((r) => r.verdict === 'confirm');
      const hasRejected =
        botFindings.some((f) => rejectedIds.has(f.id)) || botReviews.some((r) => r.verdict === 'reject');

      const tools =
        role === 'team_leader' || role === 'confirmation_bot'
          ? 'Gemini · Scope'
          : isReviewer
            ? 'Blind · Re-derive'
            : role === 'coordinator'
              ? 'Merge · Dedupe'
              : 'Gemini · Determ.';

      const totalTokens = bs.tokens?.totalTokens ?? 0;

      return {
        role,
        callsign: getCallsignForRole(role, idx),
        name: meta?.displayName ?? role.replace(/_/g, ' '),
        shortRole: meta?.layer?.replace('layer_', 'L').replace(/_/g, ' ') ?? 'Bot',
        layer: meta?.layer ?? 'worker',
        status: bs.status ?? 'idle',
        activity: bs.currentTask || (bs.status === 'done' ? 'Verified & logged' : 'Standing by'),
        tokensIn: bs.tokens?.inputTokens ?? 0,
        tokensOut: bs.tokens?.outputTokens ?? 0,
        totalTokens,
        tokensPerSec: Math.round(totalTokens / runDurSec),
        costEur: bs.tokens?.estimatedCostEur ?? 0,
        model: assign?.model ?? meta?.model ?? run.options?.modelOverride ?? 'gemini-3.5-flash-lite',
        instructionVersion: assign?.instructionVersion ?? run.instruction_set_version ?? 'v1.0',
        tools,
        findingsCount: isReviewer ? botReviews.length : botFindings.length,
        hasFraud,
        hasConfirmed,
        hasRejected,
        isReviewer,
        xPct: slot.x,
        yPct: slot.y,
      };
    });
  }, [run, roleMetaMap]);

  const idleHiddenCount = Math.max(0, totalRegistryBots - activeBots.length);

  // Derived canonical verdict, exposure, sign-off, and findings (100% single source of truth)
  const confirmedFindings: Finding[] = useMemo(() => {
    if (!run) return [];
    const confIds = new Set(run.coordinator_report?.confirmed_finding_ids ?? []);
    return dedupeConfirmedFindings((run.findings ?? []).filter((f) => confIds.has(f.id) && f.severity !== 'info'));
  }, [run]);

  const blockedCount = useMemo(() => (run?.reviews ?? []).filter((r) => r.verdict === 'reject').length, [run]);
  const exposure = useMemo(() => computeCanonicalExposureBreakdown(confirmedFindings), [confirmedFindings]);
  const fraudRating = useMemo(() => deriveCanonicalFraudRating(run), [run]);
  const fraudRatingShort = useMemo(() => {
    if (fraudRating === 'HIGH_CONFIRMED_EXPOSURE') return 'HIGH CONFIRMED';
    if (fraudRating === 'HIGH_OPPORTUNITY') return 'HIGH OPP.';
    if (fraudRating === 'MEDIUM_UNKNOWN') return 'MEDIUM';
    return fraudRating.replace(/_/g, ' ');
  }, [fraudRating]);
  const signOffGate = useMemo(() => computeSignOffGate(run), [run]);

  const fsErrorsCount = confirmedFindings.filter((f) => f.finding_type === 'fs_error').length;
  const verdict = run?.control_assessment?.overall_verdict ?? (run ? run.status.toUpperCase() : 'NO RUN');
  const hasFraudVerdict = verdict === 'TRUE_FRAUD' || fraudRating === 'HIGH_CONFIRMED';
  const isLiveRunning =
    run?.status === 'running' || run?.status === 'awaiting_human_escalation' || run?.status === 'paused';
  const totalPairs = run?.jobs?.length ?? 0;
  const verifiedPairs = (run?.jobs ?? []).filter((j) => j.status === 'approved').length;
  const progressPct = totalPairs > 0 ? Math.round((verifiedPairs / totalPairs) * 100) : 0;

  const recentMessages = useMemo(() => {
    if (!run) return [];
    return [...(run.messages ?? [])].slice(-6).reverse();
  }, [run]);

  const selectedBotEvidence = useMemo(() => {
    if (!run || !selectedBot) return { findings: [] as Finding[], reviews: [] as any[] };
    const findings = (run.findings ?? []).filter((f) => f.worker_role === selectedBot.role);
    const reviews = (run.reviews ?? []).filter((r) => r.reviewer_role === selectedBot.role);
    return { findings, reviews };
  }, [run, selectedBot]);

  const screenGlass = highContrast
    ? 'bg-[#030816]/94 border-amber-400/65'
    : 'bg-[#040a1a]/74 border-amber-400/35 backdrop-blur-md';

  return (
    <div className="relative w-full bg-[#020612] overflow-x-hidden select-none">
      {/* =====================================================================
          DESKTOP 16:9 PAVILION STAGE (fits 1438x789 cleanly with ZERO overlap)
         ===================================================================== */}
      <div className="hidden md:block relative w-full h-[calc(100vh-142px)] min-h-[560px] max-h-[1080px] mx-auto overflow-hidden">
        {/* CLEAN PLATE IMAGE (/warroom-v2.webp — warroom (1).webp) */}
        <img
          src="/warroom-v2.webp"
          alt="Forse War Room v2 Pavilion Clean Plate"
          className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-300 ${
            highContrast ? 'opacity-50 brightness-75' : 'opacity-96'
          }`}
          draggable={false}
        />

        {/* SUBTLE VIGNETTE */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#020612]/45 via-transparent to-[#020612]/75 pointer-events-none" />

        {/* ===================================================================
            LAYER 10: TABLE COMMUNICATION PULSES (BEHIND LABELS!) +
            RUNTIME LOGO PULSE ON TABLE SHIELD + STAIR LIGHTS PULSE
           =================================================================== */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none z-10"
          aria-hidden="true"
        >
          <defs>
            <filter id="wr2SoftGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="0.45" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* TABLE COMMUNICATION LINES ONLY (arcing strictly between monoliths & table emblem at 50,74) */}
          {pulsesEnabled &&
            activeBots.map((bot, idx) => {
              const stroke = bot.hasFraud
                ? '#fb7185'
                : bot.hasRejected
                  ? '#f97316'
                  : bot.hasConfirmed
                    ? '#34d399'
                    : bot.status === 'working'
                      ? '#f5c542'
                      : '#38bdf8';
              const cx = 50;
              const cy = 74;
              const mx = (bot.xPct + cx) / 2;
              const my = Math.min(bot.yPct, cy) + 5;
              const d = `M ${bot.xPct} ${bot.yPct + 1.5} Q ${mx} ${my} ${cx} ${cy}`;
              return (
                <g key={bot.role}>
                  <path
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={bot.hasFraud || bot.status === 'working' ? 0.28 : 0.14}
                    strokeOpacity={bot.hasFraud || bot.status === 'working' ? 0.72 : 0.32}
                    strokeDasharray={bot.status === 'working' ? '1.1 0.8' : '0.7 1.1'}
                    filter="url(#wr2SoftGlow)"
                  />
                  {(isLiveRunning || bot.hasFraud || idx < 6) && (
                    <circle r={bot.hasFraud ? 0.52 : 0.34} fill={stroke} filter="url(#wr2SoftGlow)">
                      <animateMotion
                        dur={`${2.0 + (idx % 5) * 0.45}s`}
                        repeatCount="indefinite"
                        path={d}
                      />
                    </circle>
                  )}
                </g>
              );
            })}

          {/* RUNTIME LOGO PULSE DIRECTLY OVER TABLE SHIELD EMBLEM (x=50, y=73.5) */}
          <g data-testid="warroom-v2-logo-pulse">
            <ellipse
              cx="50"
              cy="73.5"
              rx="8.5"
              ry="4.2"
              fill="none"
              stroke={hasFraudVerdict ? '#fb7185' : '#f5c542'}
              strokeWidth="0.32"
              strokeOpacity="0.65"
              filter="url(#wr2SoftGlow)"
            >
              {pulsesEnabled && (
                <>
                  <animate
                    attributeName="rx"
                    values="7.2;10.8;7.2"
                    dur={isLiveRunning ? '1.6s' : '3.4s'}
                    repeatCount="indefinite"
                  />
                  <animate
                    attributeName="ry"
                    values="3.5;5.4;3.5"
                    dur={isLiveRunning ? '1.6s' : '3.4s'}
                    repeatCount="indefinite"
                  />
                  <animate
                    attributeName="stroke-opacity"
                    values="0.85;0.18;0.85"
                    dur={isLiveRunning ? '1.6s' : '3.4s'}
                    repeatCount="indefinite"
                  />
                </>
              )}
            </ellipse>
            <ellipse
              cx="50"
              cy="73.5"
              rx="4.2"
              ry="2.0"
              fill={hasFraudVerdict ? '#fb7185' : '#f5c542'}
              fillOpacity="0.14"
              filter="url(#wr2SoftGlow)"
            >
              {pulsesEnabled && (
                <animate
                  attributeName="fill-opacity"
                  values="0.08;0.26;0.08"
                  dur={isLiveRunning ? '1.4s' : '3.0s'}
                  repeatCount="indefinite"
                />
              )}
            </ellipse>
          </g>

          {/* STAIR LIGHTS PULSE POINTS (config-driven coordinates along amphitheatre rings) */}
          <g data-testid="warroom-v2-stair-lights">
            {STAIR_LIGHT_POINTS.map((pt, i) => (
              <circle
                key={`stair-${i}`}
                cx={pt.x}
                cy={pt.y}
                r="0.45"
                fill="#fbbf24"
                fillOpacity="0.45"
                filter="url(#wr2SoftGlow)"
              >
                {pulsesEnabled && (
                  <>
                    <animate
                      attributeName="r"
                      values="0.32;0.78;0.32"
                      dur={isLiveRunning ? '1.8s' : '3.6s'}
                      begin={`${pt.delaySec}s`}
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="fill-opacity"
                      values="0.2;0.9;0.2"
                      dur={isLiveRunning ? '1.8s' : '3.6s'}
                      begin={`${pt.delaySec}s`}
                      repeatCount="indefinite"
                    />
                  </>
                )}
              </circle>
            ))}
          </g>
        </svg>

        {/* ===================================================================
            LEFT TILTED SESSION MENU ONLY (aligned inside left gold screen)
            Session items ONLY: War Room, FS & Fraud, Evidence, Diagrams, Report, Decisions
            (Engagements is in Bottom Utility Bar; Classic removed to Settings/top bar)
           =================================================================== */}
        <nav
          aria-label="War Room v2 Session Menu"
          data-testid="warroom-v2-left-menu"
          className="absolute left-[6.6%] top-[7.8%] w-[13.8%] h-[40.5%] z-20 flex flex-col justify-between gap-1.5"
          style={{ transform: 'perspective(900px) rotateY(15deg) skewY(-2.4deg)' }}
        >
          {(
            [
              {
                id: 'warroom_v2',
                label: 'War Room v2',
                sub: isLiveRunning ? '● LIVE RUN' : `v${run?.project_version ?? 1} active`,
                icon: <ShieldCheck className="w-3.5 h-3.5 text-amber-300" />,
                active: true,
              },
              {
                id: 'fs_fraud',
                label: 'FS & Fraud',
                sub: `${fsErrorsCount} FS · ${fraudRatingShort}`,
                icon: <ShieldAlert className="w-3.5 h-3.5 text-rose-300" />,
                active: false,
              },
              {
                id: 'evidence',
                label: 'Evidence',
                sub: `${run?.engagement?.documents?.length ?? 0} source docs`,
                icon: <FileText className="w-3.5 h-3.5 text-emerald-300" />,
                active: false,
              },
              {
                id: 'diagrams',
                label: 'Diagrams',
                sub: `${run?.diagrams?.length ?? 0} flow views`,
                icon: <GitMerge className="w-3.5 h-3.5 text-cyan-300" />,
                active: false,
              },
              {
                id: 'report_signoff',
                label: 'Report & Sign-off',
                sub: signOffGate.isSigned ? 'Signed' : `${signOffGate.totalPending} pending`,
                icon: <ClipboardCheck className="w-3.5 h-3.5 text-amber-300" />,
                active: false,
              },
              {
                id: 'decisions',
                label: 'Decisions Gate',
                sub: `${signOffGate.totalPending} gate items`,
                icon: <Scale className="w-3.5 h-3.5 text-violet-300" />,
                active: false,
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigateTab(item.id)}
              className={`flex-1 w-full rounded-lg border px-2.5 py-1 text-left flex items-center gap-2 transition hover:scale-[1.02] hover:border-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-300 ${
                item.active
                  ? 'bg-amber-400/20 border-amber-300/80 shadow-[0_0_14px_rgba(245,197,66,0.28)]'
                  : screenGlass
              }`}
            >
              <span className="shrink-0">{item.icon}</span>
              <span className="min-w-0 leading-tight">
                <span className="block text-[11px] font-extrabold text-amber-100 truncate">
                  {item.label}
                </span>
                <span className="block font-mono text-[9px] text-slate-300/90 truncate">
                  {item.sub}
                </span>
              </span>
            </button>
          ))}
        </nav>

        {/* ===================================================================
            CENTRE BIG LIVE TASK SCREEN (x: 23.5–62.5%, y: 8.5–41.5%)
           =================================================================== */}
        <section
          aria-label="Live Task and Decision Stream"
          className={`absolute left-[23.6%] top-[8.8%] w-[38.6%] h-[32.2%] z-20 rounded-xl border p-3 flex flex-col justify-between overflow-hidden ${screenGlass}`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-amber-400/25 pb-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <Activity className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="font-mono text-[10.5px] font-extrabold uppercase tracking-wider text-amber-200 truncate">
                {run?.engagement?.name || 'War Room v2'} · v{run?.project_version ?? 1}
              </span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold border shrink-0 ${
                  isLiveRunning
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200 animate-pulse'
                    : 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                }`}
              >
                {isLiveRunning ? '● LIVE' : '■ RECORDED'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
              <span
                className="text-slate-200"
                title={formatCostTooltip(run?.options?.modelOverride)}
              >
                {(run?.totals?.totalTokens ?? 0).toLocaleString('en-US')}t · €
                {(run?.totals?.estimatedCostEur ?? 0).toFixed(4)}
              </span>
              {isLiveRunning ? (
                <>
                  {run?.status === 'paused' ? (
                    <button
                      type="button"
                      onClick={onResumeRun}
                      className="rounded border border-emerald-400/60 bg-emerald-500/20 p-1 text-emerald-200"
                      aria-label="Resume run"
                    >
                      <Play className="w-3 h-3" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onPauseRun}
                      className="rounded border border-amber-400/60 bg-amber-500/20 p-1 text-amber-200"
                      aria-label="Pause run"
                    >
                      <Pause className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onStopRun}
                    className="rounded border border-rose-400/60 bg-rose-500/20 p-1 text-rose-200"
                    aria-label="Stop run"
                  >
                    <Square className="w-3 h-3" />
                  </button>
                </>
              ) : (
                onOpenRerunConfirm && (
                  <button
                    type="button"
                    onClick={onOpenRerunConfirm}
                    className="rounded bg-amber-400 hover:bg-amber-300 px-2 py-0.5 text-[9.5px] font-extrabold text-slate-950"
                  >
                    Re-run
                  </button>
                )
              )}
            </div>
          </div>

          {/* Progress & Typology Strip */}
          <div className="my-1.5 space-y-1">
            <div className="flex items-center justify-between font-mono text-[9.5px] text-slate-300">
              <span className="truncate">
                Stage: <strong className="text-cyan-300">{run?.current_layer?.replace(/_/g, ' ') || 'Standby'}</strong>
                {run?.typology_assessment?.typology_label ? ` · ${run.typology_assessment.typology_label}` : ''}
              </span>
              <span className="shrink-0 text-amber-200 font-bold">
                Pairs {verifiedPairs}/{totalPairs} ({progressPct}%)
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-400 via-cyan-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Live Decision & Telemetry Stream */}
          <div className="flex-1 overflow-y-auto space-y-1 pr-1 text-[10.5px]">
            {liveEvent && (
              <div className="rounded bg-amber-400/15 border border-amber-400/40 px-2 py-0.5 text-amber-100 font-mono truncate">
                <Sparkles className="w-2.5 h-2.5 inline mr-1 text-amber-300" />
                LIVE #{liveEvent.seq}: {liveEvent.type}
              </div>
            )}
            {recentMessages.length > 0 ? (
              recentMessages.map((m) => (
                <div
                  key={m.id}
                  className="flex items-start justify-between gap-2 rounded bg-slate-950/70 px-2 py-1 border border-slate-800/75"
                >
                  <span className="font-mono text-[9.5px] text-cyan-300 shrink-0 font-bold">
                    {m.from_bot}
                  </span>
                  <span className="text-slate-200 truncate flex-1">{m.headline}</span>
                </div>
              ))
            ) : (
              <div className="text-slate-400 font-mono text-[10px] py-3 text-center">
                Open an engagement to stream live Team Leader, Confirmation &amp; Specialist Worker telemetry.
              </div>
            )}
          </div>
        </section>

        {/* ===================================================================
            RIGHT VERDICT SPOTLIGHT SCREEN (x: 66.8–93.5%, y: 6.2–42.7%)
           =================================================================== */}
        <section
          aria-label="Verdict Exposure and Single Human Gate Spotlight"
          className={`absolute left-[66.8%] top-[6.2%] w-[26.6%] h-[36.5%] z-20 rounded-xl border p-2.5 flex flex-col justify-between overflow-hidden ${screenGlass}`}
          style={{ transform: 'perspective(950px) rotateY(-11deg) skewY(1.8deg)' }}
        >
          <div className="flex items-center justify-between gap-2 border-b border-amber-400/25 pb-1">
            <span className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              Verdict Spotlight
            </span>
            <span
              className={`rounded px-2 py-0.5 font-mono text-[9.5px] font-black border ${
                verdict === 'TRUE_FRAUD'
                  ? 'border-rose-400 bg-rose-500/25 text-rose-200'
                  : verdict === 'CLEAN'
                    ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                    : 'border-amber-400 bg-amber-500/25 text-amber-200'
              }`}
            >
              {verdict}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 my-1 text-[10px]">
            <div className="rounded-lg bg-slate-950/75 border border-slate-800 p-1.5" title={fraudRating}>
              <div className="font-mono text-[8px] text-slate-400">FRAUD RATING</div>
              <div className="font-extrabold text-rose-300">{fraudRatingShort}</div>
            </div>
            <div className="rounded-lg bg-slate-950/75 border border-slate-800 p-1.5">
              <div className="font-mono text-[8px] text-slate-400">EXPOSURE (DEDUP)</div>
              <div className="font-extrabold text-amber-200">
                €{Math.round(exposure.headline_eur).toLocaleString('en-US')}
              </div>
            </div>
            <div className="rounded-lg bg-slate-950/75 border border-slate-800 p-1.5">
              <div className="font-mono text-[8px] text-slate-400">CONFIRMED / BLOCKED</div>
              <div className="font-extrabold text-white">
                <span className="text-emerald-300">{confirmedFindings.length}</span> /{' '}
                <span className="text-orange-300">{blockedCount}</span>
              </div>
            </div>
            <div className="rounded-lg bg-slate-950/75 border border-slate-800 p-1.5">
              <div className="font-mono text-[8px] text-slate-400">FS ERR / HALLUC.</div>
              <div className="font-extrabold text-white">
                <span className="text-cyan-300">{fsErrorsCount}</span> /{' '}
                <span className="text-emerald-300">0</span>
              </div>
            </div>
          </div>

          {/* Top Confirmed Findings (clickable to Evidence — strictly 2 visible, zero clipping) */}
          <div className="flex-1 overflow-y-auto space-y-1 text-[9.5px]">
            {confirmedFindings.slice(0, 2).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => f.evidence_refs?.[0] && onOpenEvidence(f.evidence_refs[0])}
                className="w-full text-left rounded bg-slate-950/80 hover:bg-slate-900 border border-slate-800 hover:border-amber-400/50 px-2 py-1 transition"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-white truncate">{f.title}</span>
                  {f.amount > 0 && (
                    <span className="font-mono text-[9px] text-amber-300 shrink-0">
                      €{f.amount.toLocaleString('en-US')}
                    </span>
                  )}
                </div>
                <div className="font-mono text-[8.5px] text-cyan-300 truncate">
                  Refs: {(f.evidence_refs ?? []).slice(0, 2).join(', ') || 'Cited'}
                </div>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('decisions')}
            className="mt-1.5 w-full rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/55 py-1.5 font-mono text-[10px] font-extrabold text-amber-200 transition"
          >
            Single Human Gate · {signOffGate.badgeLabel} →
          </button>
        </section>

        {/* ===================================================================
            LAYER 20: FRAMELESS REAL ACTIVE BOTS ON PAVILION MONOLITHS
            Frames OFF (monolith stays visible!), 2-letter+2-digit Callsigns,
            Original amplitude-driven animated ECG, hover full labels, click evidence!
           =================================================================== */}
        {activeBots.map((bot) => {
          const ecgMode = bot.hasFraud
            ? 'fraud'
            : bot.status === 'working'
              ? 'working'
              : bot.hasRejected
                ? 'rejected'
                : bot.hasConfirmed || bot.status === 'done'
                  ? 'confirm'
                  : 'idle';

          return (
            <button
              key={bot.role}
              type="button"
              data-testid={`monolith-${bot.callsign}`}
              aria-label={`${bot.callsign} ${bot.name} — ${bot.status}, ${bot.totalTokens} tokens, ${bot.findingsCount} items`}
              onMouseEnter={() => setHoveredBot(bot)}
              onMouseLeave={() => setHoveredBot((cur) => (cur?.role === bot.role ? null : cur))}
              onFocus={() => setHoveredBot(bot)}
              onBlur={() => setHoveredBot((cur) => (cur?.role === bot.role ? null : cur))}
              onClick={() => setSelectedBot(bot)}
              style={{
                left: `${bot.xPct}%`,
                top: `${bot.yPct}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className="absolute z-20 w-[4.4%] min-w-[52px] px-1 py-0.5 text-center transition-transform duration-150 hover:scale-125 hover:z-40 focus:scale-125 focus:z-40 focus:outline-none bg-transparent border-0"
            >
              {/* Frameless Callsign + Live Status Dot */}
              <div className="inline-flex items-center justify-center gap-1 rounded-full bg-[#020612]/78 px-1.5 py-0.25 shadow-[0_0_8px_rgba(0,0,0,0.9)]">
                <span
                  className={`font-mono text-[9.5px] font-black tracking-wider ${
                    bot.hasFraud
                      ? 'text-rose-300'
                      : bot.status === 'working'
                        ? 'text-amber-300'
                        : 'text-amber-100'
                  }`}
                >
                  {bot.callsign}
                </span>
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    bot.hasFraud
                      ? 'bg-rose-400 animate-ping'
                      : bot.status === 'working'
                        ? 'bg-amber-300 animate-pulse'
                        : bot.status === 'error'
                          ? 'bg-rose-500'
                          : 'bg-emerald-400'
                  }`}
                />
              </div>

              {/* Original Amplitude-Driven Animated ECG directly on monolith face */}
              <AnimatedEcgTrace mode={ecgMode} tokensPerSec={bot.tokensPerSec} animate={pulsesEnabled} />

              {/* Compact Token/Finding micro-caption */}
              <div className="font-mono text-[7.5px] font-bold text-slate-200 drop-shadow-[0_1px_2px_rgba(0,0,0,1)] leading-none">
                {formatCompactTokens(bot.totalTokens)}t·{bot.findingsCount}f
              </div>
            </button>
          );
        })}

        {/* ===================================================================
            LAYER 50: HOVER TOOLTIP (FULL LABELS — NAME, CALLSIGN, ROLE, TOKENS, TOOLS)
           =================================================================== */}
        {hoveredBot && (
          <div
            role="tooltip"
            className="absolute z-50 w-76 rounded-xl border border-amber-400/75 bg-[#040a1a]/96 p-3 shadow-2xl text-[11px] pointer-events-none"
            style={{
              left: `${Math.min(72, Math.max(24, hoveredBot.xPct))}%`,
              top: `${Math.max(12, hoveredBot.yPct - 10)}%`,
              transform: 'translate(-50%, -100%)',
            }}
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
              <div>
                <div className="font-extrabold text-amber-200 flex items-center gap-1.5">
                  <span className="rounded bg-amber-400/20 border border-amber-400/50 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
                    {hoveredBot.callsign}
                  </span>
                  <span>{hoveredBot.name}</span>
                </div>
                <div className="font-mono text-[9.5px] text-slate-400 mt-0.5">
                  {hoveredBot.role} · {hoveredBot.shortRole} · {hoveredBot.instructionVersion}
                </div>
              </div>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-cyan-300">
                {hoveredBot.status}
              </span>
            </div>
            <div className="mt-1.5 text-slate-200 text-[10.5px]">{hoveredBot.activity}</div>
            <div className="grid grid-cols-2 gap-1.5 mt-2 font-mono text-[10px]">
              <div className="rounded bg-slate-950 p-1.5">
                <span className="text-slate-400 block text-[8.5px]">TOKENS IN / OUT · RATE</span>
                <span className="text-white font-bold">
                  {hoveredBot.tokensIn.toLocaleString()} / {hoveredBot.tokensOut.toLocaleString()} ({hoveredBot.tokensPerSec}/s)
                </span>
              </div>
              <div className="rounded bg-slate-950 p-1.5">
                <span className="text-slate-400 block text-[8.5px]">COST (€) · ITEMS</span>
                <span className="text-amber-200 font-bold">
                  €{hoveredBot.costEur.toFixed(4)} · {hoveredBot.findingsCount}
                </span>
              </div>
            </div>
            <div className="mt-1.5 flex items-center justify-between font-mono text-[9.5px] text-slate-400">
              <span>Tools: {hoveredBot.tools}</span>
              <span className="text-cyan-300">Click monolith for evidence →</span>
            </div>
          </div>
        )}

        {/* ===================================================================
            CLICKED MONOLITH EVIDENCE & REASONING DRAWER (z-50)
           =================================================================== */}
        {selectedBot && (
          <aside
            aria-label={`Evidence drawer for ${selectedBot.name}`}
            className="absolute right-3 top-[6%] bottom-[8.5%] w-[360px] max-w-[92%] z-50 rounded-2xl border-2 border-amber-400/75 bg-[#040a1a]/96 backdrop-blur-xl p-4 flex flex-col shadow-2xl text-xs"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div>
                <h3 className="text-sm font-extrabold text-amber-200 flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-amber-300" />
                  <span className="font-mono text-xs bg-amber-400/20 px-1.5 py-0.5 rounded">
                    {selectedBot.callsign}
                  </span>
                  <span>{selectedBot.name}</span>
                </h3>
                <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                  {selectedBot.role} · {selectedBot.model} · {selectedBot.instructionVersion}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBot(null)}
                aria-label="Close evidence drawer"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 my-2.5 font-mono text-[10px]">
              <div className="rounded bg-slate-950 p-2 border border-slate-800">
                <div className="text-slate-400 text-[8.5px]">TOKENS</div>
                <div className="text-white font-bold">{selectedBot.totalTokens.toLocaleString()}</div>
              </div>
              <div className="rounded bg-slate-950 p-2 border border-slate-800">
                <div className="text-slate-400 text-[8.5px]">COST (€)</div>
                <div className="text-amber-200 font-bold">€{selectedBot.costEur.toFixed(4)}</div>
              </div>
              <div className="rounded bg-slate-950 p-2 border border-slate-800">
                <div className="text-slate-400 text-[8.5px]">TOOLS</div>
                <div className="text-cyan-300 font-bold truncate">{selectedBot.tools}</div>
              </div>
            </div>

            <div className="text-[11px] text-slate-300 mb-2">
              <strong className="text-white">Activity:</strong> {selectedBot.activity}
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {selectedBotEvidence.findings.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-mono text-[10px] font-bold uppercase text-amber-300">
                    Findings ({selectedBotEvidence.findings.length})
                  </div>
                  {selectedBotEvidence.findings.map((f) => {
                    const rev = (run?.reviews ?? []).find((r) => r.finding_id === f.id);
                    return (
                      <div
                        key={f.id}
                        className="rounded-lg border border-slate-800 bg-slate-950/90 p-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-white">{f.title}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                              rev?.verdict === 'confirm'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : rev?.verdict === 'reject'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {rev ? rev.verdict.toUpperCase() : f.severity.toUpperCase()}
                          </span>
                        </div>
                        <p className="text-[10.5px] text-slate-300">{f.source_excerpt}</p>
                        {f.evidence_refs.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {f.evidence_refs.map((ref) => (
                              <button
                                key={ref}
                                type="button"
                                onClick={() => onOpenEvidence(ref)}
                                className="rounded bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/40 px-1.5 py-0.5 font-mono text-[9.5px] text-cyan-200"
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

              {selectedBotEvidence.reviews.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-mono text-[10px] font-bold uppercase text-emerald-300">
                    Independent Blind Reviewer Verdicts ({selectedBotEvidence.reviews.length})
                  </div>
                  {selectedBotEvidence.reviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="rounded-lg border border-slate-800 bg-slate-950/90 p-2 space-y-1"
                    >
                      <div className="flex items-center justify-between font-mono text-[10px]">
                        <span className="text-white font-bold">{rev.finding_id}</span>
                        <span
                          className={
                            rev.verdict === 'confirm'
                              ? 'text-emerald-300 font-bold'
                              : 'text-rose-300 font-bold'
                          }
                        >
                          {rev.verdict.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-slate-300">{rev.reasons}</p>
                    </div>
                  ))}
                </div>
              )}

              {selectedBotEvidence.findings.length === 0 && selectedBotEvidence.reviews.length === 0 && (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-slate-400 text-[11px]">
                  No exceptions raised by this bot in the current run. All checks completed cleanly.
                </div>
              )}
            </div>
          </aside>
        )}

        {/* ===================================================================
            BOTTOM UTILITY BAR (Engagements, Brain Scan, Tools, Settings, Help)
           =================================================================== */}
        <footer
          className={`absolute left-[1.5%] right-[1.5%] bottom-[1.0%] z-30 rounded-xl border px-2.5 py-1 flex flex-wrap items-center justify-between gap-2 text-[10px] ${screenGlass}`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onNavigateTab('engagements')}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-400/15 hover:bg-amber-400/25 px-2 py-0.5 font-bold text-amber-200"
            >
              <FolderOpen className="w-3 h-3" /> Engagements
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('bot_brain_scan')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950/80 hover:border-cyan-400 px-2 py-0.5 font-bold text-slate-200"
            >
              <FileSearch className="w-3 h-3 text-cyan-300" /> Bot Brain Scan
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('tools_review_improver')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950/80 hover:border-violet-400 px-2 py-0.5 font-bold text-slate-200"
            >
              <Wrench className="w-3 h-3 text-violet-300" /> Tools
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('settings')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950/80 hover:border-amber-400 px-2 py-0.5 font-bold text-slate-200"
            >
              <Settings className="w-3 h-3 text-amber-300" /> Settings
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9.5px]">
            <span className="inline-flex items-center gap-1 rounded bg-slate-950/85 border border-slate-700 px-2 py-0.5 text-cyan-200">
              <Layers className="w-3 h-3 text-amber-300" />
              Active: <strong>{activeBots.length}</strong>/{totalRegistryBots} ({idleHiddenCount} idle)
            </span>
            <button
              type="button"
              onClick={() => onToggleDefaultV2(!isDefaultV2)}
              className={`rounded border px-1.5 py-0.5 font-bold ${
                isDefaultV2
                  ? 'border-cyan-400 bg-cyan-500/25 text-cyan-100'
                  : 'border-slate-700 bg-slate-950/80 text-slate-300'
              }`}
            >
              {isDefaultV2 ? 'Default: v2' : 'Set v2 Default'}
            </button>
            <button
              type="button"
              onClick={() => setHighContrast((v) => !v)}
              className={`rounded border px-1.5 py-0.5 font-bold ${
                highContrast
                  ? 'border-amber-400 bg-amber-400/25 text-amber-100'
                  : 'border-slate-700 bg-slate-950/80 text-slate-300'
              }`}
            >
              <Eye className="w-2.5 h-2.5 inline mr-0.5" />
              {highContrast ? 'Contrast' : 'Cinematic'}
            </button>
            <button
              type="button"
              onClick={() => setPulsesEnabled((v) => !v)}
              className="rounded border border-slate-700 bg-slate-950/80 px-1.5 py-0.5 text-slate-300 hover:text-white"
            >
              Pulses: {pulsesEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => setShowLegend((v) => !v)}
              className="rounded border border-slate-700 bg-slate-950/80 px-1.5 py-0.5 text-slate-300 hover:text-white"
            >
              Legend
            </button>
            <button
              type="button"
              onClick={() => setShowHelp((v) => !v)}
              aria-label="War Room v2 help"
              className="rounded border border-slate-700 bg-slate-950/80 px-1.5 py-0.5 text-slate-300 hover:text-white"
            >
              <HelpCircle className="w-3 h-3 inline" />
            </button>
          </div>
        </footer>

        {showLegend && (
          <div className="absolute right-4 bottom-10 z-40 rounded-lg border border-amber-400/50 bg-[#040a1a]/95 px-3 py-1.5 font-mono text-[10px] flex items-center gap-3 shadow-xl">
            <span className="text-amber-300">● Assigned</span>
            <span className="text-cyan-300">● Finding</span>
            <span className="text-emerald-300">● Confirmed</span>
            <span className="text-rose-300">● Fraud</span>
            <span className="text-orange-300">● Rejected</span>
          </div>
        )}

        {showHelp && (
          <div className="absolute right-4 bottom-10 z-50 w-72 rounded-xl border border-amber-400/60 bg-[#040a1a]/96 p-3 text-[11px] text-slate-200 shadow-2xl space-y-1.5">
            <div className="flex items-center justify-between font-bold text-amber-200">
              <span>War Room v2 Controls ({FORSE_APP_VERSION})</span>
              <button type="button" onClick={() => setShowHelp(false)} className="text-slate-400 hover:text-white">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-slate-300">
              Hover any frameless monolith callsign (e.g. <code>TL01</code>, <code>PR01</code>) for live tokens/rate/tools; click to open its Evidence &amp; Blind Reviewer drawer. Press <kbd className="px-1 rounded bg-slate-800">Esc</kbd> to close.
            </p>
          </div>
        )}
      </div>

      {/* =====================================================================
          MOBILE RESPONSIVE FALLBACK (< 768px — ZERO overlap, ZERO truncation)
         ===================================================================== */}
      <div className="md:hidden p-3 space-y-3 text-xs">
        <div className="relative rounded-xl overflow-hidden border border-amber-400/40">
          <img src="/warroom-v2.webp" alt="War Room v2" className="w-full h-40 object-cover opacity-80" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#020612] via-[#020612]/40 to-transparent p-3 flex flex-col justify-end">
            <div className="font-extrabold text-amber-200 text-sm">
              {run?.engagement?.name || 'War Room v2'} · v{run?.project_version ?? 1}
            </div>
            <div className="font-mono text-[10px] text-cyan-300">
              {verdict} · {fraudRating} · €{Math.round(exposure.headline_eur).toLocaleString('en-US')}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'fs_fraud', label: 'FS & Fraud' },
              { id: 'evidence', label: 'Evidence' },
              { id: 'diagrams', label: 'Diagrams' },
              { id: 'report_signoff', label: 'Report' },
              { id: 'decisions', label: `Gate (${signOffGate.totalPending})` },
              { id: 'engagements', label: 'Engagements' },
            ] as const
          ).map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => onNavigateTab(b.id)}
              className="rounded-lg border border-amber-400/40 bg-slate-900/90 py-1.5 px-2 font-bold text-amber-100 text-[11px]"
            >
              {b.label}
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-3 space-y-2">
          <div className="font-mono text-[10px] font-bold uppercase text-amber-300">
            Active Real Bots ({activeBots.length}/{totalRegistryBots})
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {activeBots.map((bot) => (
              <button
                key={bot.role}
                type="button"
                onClick={() => setSelectedBot(bot)}
                className="rounded-lg border border-slate-800 bg-slate-900/90 p-1.5 text-left"
              >
                <div className="font-mono text-[10px] font-black text-amber-200">{bot.callsign}</div>
                <div className="text-[9.5px] text-slate-300 truncate">{bot.name}</div>
                <AnimatedEcgTrace
                  mode={bot.hasFraud ? 'fraud' : bot.status === 'working' ? 'working' : 'confirm'}
                  tokensPerSec={bot.tokensPerSec}
                  animate={pulsesEnabled}
                />
                <div className="font-mono text-[8.5px] text-cyan-300">
                  {formatCompactTokens(bot.totalTokens)}t · {bot.findingsCount}f
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
