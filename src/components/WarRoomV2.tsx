import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Eye,
  FileSearch,
  FileText,
  FolderOpen,
  GitMerge,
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
  name: string;
  shortRole: string;
  layer: string;
  status: string;
  activity: string;
  tokensIn: number;
  tokensOut: number;
  totalTokens: number;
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
  arcRow: 'front' | 'mid' | 'back';
}

/**
 * Coordinates aligned to warroom.webp (2048x1152 clean plate) monolith arcs
 * respecting WARROOM-OVERLAY-PLACEMENT.md:
 * - Left 5 menu panels occupy x 6–21%, y 14–50%
 * - Centre big screen occupies x 23–63%, y 15–37%
 * - Right verdict screen occupies x 67–94%, y 14–47%
 * - Oval table occupies x 27–73%, y 54–89%
 * - Monoliths form 3 curved arcs (front -> mid -> back) around the table!
 */
const MONOLITH_ARC_SLOTS: Array<{ x: number; y: number; row: 'front' | 'mid' | 'back' }> = [
  // Front prime arc (11 slots right around the table rim — highest visibility)
  { x: 48, y: 49, row: 'front' },
  { x: 40, y: 49.5, row: 'front' },
  { x: 56, y: 49.5, row: 'front' },
  { x: 32.5, y: 51, row: 'front' },
  { x: 63.5, y: 51, row: 'front' },
  { x: 25.5, y: 54, row: 'front' },
  { x: 70.5, y: 53.5, row: 'front' },
  { x: 77, y: 56.5, row: 'front' },
  { x: 83, y: 60.5, row: 'front' },
  { x: 22.5, y: 59, row: 'front' },
  { x: 88, y: 64.5, row: 'front' },
  // Middle arc (12 slots)
  { x: 44, y: 43, row: 'mid' },
  { x: 52, y: 43, row: 'mid' },
  { x: 36.5, y: 43.5, row: 'mid' },
  { x: 59.5, y: 43.5, row: 'mid' },
  { x: 29.5, y: 45, row: 'mid' },
  { x: 66.5, y: 45.5, row: 'mid' },
  { x: 23.5, y: 47.5, row: 'mid' },
  { x: 73, y: 48, row: 'mid' },
  { x: 79.5, y: 51, row: 'mid' },
  { x: 85.5, y: 54, row: 'mid' },
  { x: 91, y: 57, row: 'mid' },
  { x: 19, y: 53.5, row: 'mid' },
  // Back arc (12 slots)
  { x: 48, y: 38.5, row: 'back' },
  { x: 41, y: 38.5, row: 'back' },
  { x: 55, y: 38.5, row: 'back' },
  { x: 34, y: 39.5, row: 'back' },
  { x: 62, y: 39.5, row: 'back' },
  { x: 27.5, y: 40.5, row: 'back' },
  { x: 68.5, y: 41, row: 'back' },
  { x: 22, y: 42.5, row: 'back' },
  { x: 75, y: 43.5, row: 'back' },
  { x: 81.5, y: 46, row: 'back' },
  { x: 87.5, y: 48.5, row: 'back' },
  { x: 93, y: 51, row: 'back' },
];

function formatCompactTokens(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

/** Lightweight SVG ECG trace per monolith — zero canvas overhead, smooth 60fps CSS stroke animation */
const MiniEcg: React.FC<{
  mode: 'working' | 'fraud' | 'confirm' | 'rejected' | 'idle';
  animate: boolean;
}> = ({ mode, animate }) => {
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
  const path =
    mode === 'fraud'
      ? 'M0,12 L10,12 L15,12 L19,2 L23,22 L27,3 L31,20 L35,12 L48,12 L52,5 L56,19 L60,12 L72,12'
      : mode === 'working'
        ? 'M0,12 L10,12 L14,5 L18,19 L22,12 L34,12 L38,4 L42,20 L46,12 L58,12 L62,6 L66,18 L72,12'
        : mode === 'confirm'
          ? 'M0,12 L16,12 L21,6 L26,16 L31,12 L48,12 L53,7 L58,15 L63,12 L72,12'
          : mode === 'rejected'
            ? 'M0,12 L18,12 L22,18 L26,6 L30,12 L50,12 L54,17 L58,7 L62,12 L72,12'
            : 'M0,12 L72,12';

  return (
    <svg viewBox="0 0 72 24" className="w-full h-4 overflow-visible" aria-hidden="true">
      <path
        d={path}
        fill="none"
        stroke={stroke}
        strokeWidth={mode === 'idle' ? 1.2 : 1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={animate && mode !== 'idle' ? 'animate-pulse' : ''}
      />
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

  const registryList = useMemo(() => createDefaultRegistry(), []);
  const roleMetaMap = useMemo(
    () => new Map(registryList.map((a) => [a.role, a])),
    [registryList],
  );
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

    return activeRoles.slice(0, MONOLITH_ARC_SLOTS.length).map((role, idx) => {
      const bs = bsMap[role]!;
      const meta = roleMetaMap.get(role);
      const slot = MONOLITH_ARC_SLOTS[idx]!;
      const isReviewer = role.startsWith('reviewer_') || role === 'o2c_reviewer' || role === 'final_reviewer' || role === 'confirmation_bot';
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

      const assign = (run.assignments ?? []).find((a) => a.role === role);
      return {
        role,
        name: meta?.displayName ?? role.replace(/_/g, ' '),
        shortRole: meta?.layer?.replace('layer_', 'L').replace(/_/g, ' ') ?? 'Bot',
        layer: meta?.layer ?? 'worker',
        status: bs.status ?? 'idle',
        activity: bs.currentTask || (bs.status === 'done' ? 'Verified & logged' : 'Standing by'),
        tokensIn: bs.tokens?.inputTokens ?? 0,
        tokensOut: bs.tokens?.outputTokens ?? 0,
        totalTokens: bs.tokens?.totalTokens ?? 0,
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
        arcRow: slot.row,
      };
    });
  }, [run]);

  const idleHiddenCount = Math.max(0, totalRegistryBots - activeBots.length);

  // Derived canonical verdict, exposure, sign-off, and findings (100% single source of truth)
  const confirmedFindings: Finding[] = useMemo(() => {
    if (!run) return [];
    const confIds = new Set(run.coordinator_report?.confirmed_finding_ids ?? []);
    return dedupeConfirmedFindings((run.findings ?? []).filter((f) => confIds.has(f.id) && f.severity !== 'info'));
  }, [run]);

  const blockedCount = useMemo(
    () => (run?.reviews ?? []).filter((r) => r.verdict === 'reject').length,
    [run],
  );
  const exposure = useMemo(() => computeCanonicalExposureBreakdown(confirmedFindings), [confirmedFindings]);
  const fraudRating = useMemo(() => deriveCanonicalFraudRating(run), [run]);
  const signOffGate = useMemo(() => computeSignOffGate(run), [run]);

  const fsErrorsCount = confirmedFindings.filter((f) => f.finding_type === 'fs_error').length;
  const verdict = run?.control_assessment?.overall_verdict ?? (run ? run.status.toUpperCase() : 'NO RUN');
  const isLiveRunning = run?.status === 'running' || run?.status === 'awaiting_human_escalation' || run?.status === 'paused';
  const totalPairs = run?.jobs?.length ?? 0;
  const verifiedPairs = (run?.jobs ?? []).filter((j) => j.status === 'approved').length;
  const progressPct = totalPairs > 0 ? Math.round((verifiedPairs / totalPairs) * 100) : 0;

  const recentMessages = useMemo(() => {
    if (!run) return [];
    return [...(run.messages ?? [])].slice(-6).reverse();
  }, [run]);

  // Findings/reviews for clicked monolith drawer
  const selectedBotEvidence = useMemo(() => {
    if (!run || !selectedBot) return { findings: [] as Finding[], reviews: [] as any[] };
    const findings = (run.findings ?? []).filter((f) => f.worker_role === selectedBot.role);
    const reviews = (run.reviews ?? []).filter((r) => r.reviewer_role === selectedBot.role);
    return { findings, reviews };
  }, [run, selectedBot]);

  const panelBg = highContrast
    ? 'bg-[#030816]/94 border-amber-400/60'
    : 'bg-[#040a1a]/78 border-amber-400/35 backdrop-blur-md';

  return (
    <div className="relative w-full bg-[#020612] overflow-hidden select-none">
      {/* 16:9 RESPONSIVE CLEAN PLATE STAGE */}
      <div className="relative w-full aspect-[16/9] min-h-[680px] max-w-[1920px] mx-auto overflow-hidden">
        {/* CLEAN PLATE IMAGE (/warroom.webp) */}
        <img
          src="/warroom.webp"
          alt="Forse War Room v2 Clean Plate"
          className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-300 ${
            highContrast ? 'opacity-55 brightness-75' : 'opacity-95'
          }`}
          draggable={false}
        />

        {/* SUBTLE RADIAL VIGNETTE FOR READABILITY */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#020612]/70 via-transparent to-[#020612]/80 pointer-events-none" />

        {/* ===================================================================
            LAYER 10: TABLE COMMUNICATION PULSES ONLY (STRICTLY BEHIND LABELS!)
            + CAMERA-ANGLE PERSPECTIVE LOGO RING ON OVAL TABLE
           =================================================================== */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none z-10"
          aria-hidden="true"
        >
          <defs>
            <filter id="wr2Glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="0.45" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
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
              // Central table hub coordinates matching the inlaid shield on warroom.webp (x=50, y=67)
              const cx = 50;
              const cy = 67;
              const mx = (bot.xPct + cx) / 2;
              const my = Math.min(bot.yPct, cy) + 4;
              const d = `M ${bot.xPct} ${bot.yPct + 2} Q ${mx} ${my} ${cx} ${cy}`;
              return (
                <g key={bot.role}>
                  <path
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={bot.hasFraud || bot.status === 'working' ? 0.28 : 0.16}
                    strokeOpacity={bot.hasFraud || bot.status === 'working' ? 0.72 : 0.35}
                    strokeDasharray={bot.status === 'working' ? '1.2 0.8' : '0.8 1.2'}
                    filter="url(#wr2Glow)"
                  />
                  {(isLiveRunning || bot.hasFraud || idx < 6) && (
                    <circle r={bot.hasFraud ? 0.55 : 0.38} fill={stroke} filter="url(#wr2Glow)">
                      <animateMotion
                        dur={`${2.2 + (idx % 5) * 0.45}s`}
                        repeatCount="indefinite"
                        path={d}
                      />
                    </circle>
                  )}
                </g>
              );
            })}
        </svg>

        {/* CAMERA-ANGLE HOLOGRAPHIC TABLE EMBLEM LABEL (BEHIND MONOLITH LABELS, z-10) */}
        <div
          className="absolute left-[36%] top-[69%] w-[28%] text-center pointer-events-none z-10"
          style={{
            transform: 'perspective(650px) rotateX(52deg) rotateZ(-6deg)',
          }}
        >
          <div className="inline-flex flex-col items-center px-3 py-1 rounded-full border border-amber-400/35 bg-[#030917]/55 backdrop-blur-xs">
            <span className="font-mono text-[10px] font-black tracking-[0.28em] text-amber-300/95">
              FORSE · {FORSE_APP_VERSION}
            </span>
            <span className="font-mono text-[8.5px] uppercase tracking-wider text-cyan-200/80">
              {run?.engagement?.name?.slice(0, 32) || 'Select Engagement'} · {verdict}
            </span>
          </div>
        </div>

        {/* ===================================================================
            TOP OVERLAY BAR (x: 2–98%, y: 1.5–9.5%)
           =================================================================== */}
        <div
          className={`absolute left-[2%] right-[2%] top-[1.5%] z-30 rounded-xl border px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] ${panelBg}`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="flex items-center gap-1.5 pr-2.5 border-r border-amber-400/30"
              style={{ transform: 'perspective(400px) rotateY(8deg)' }}
            >
              <ShieldCheck className="w-4 h-4 text-amber-300" />
              <span className="font-extrabold tracking-[0.16em] text-white text-xs">
                FORSE <span className="text-amber-300">WAR ROOM v2</span>
              </span>
              <span className="rounded bg-amber-400/20 border border-amber-400/50 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-200">
                EXP
              </span>
            </div>

            {run ? (
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-bold text-white truncate max-w-[200px]">
                  {run.engagement?.name}
                </span>
                <span className="font-mono text-[10px] text-cyan-300">v{run.project_version ?? 1}</span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] font-bold border ${
                    isLiveRunning
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200 animate-pulse'
                      : 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                  }`}
                >
                  {isLiveRunning ? '● LIVE RUN' : '■ RECORDED RUN'}
                </span>
              </div>
            ) : (
              <span className="font-mono text-[10.5px] text-slate-400">No active run loaded</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {run && (
              <div
                className="font-mono text-[10.5px] text-slate-200 bg-slate-950/80 border border-slate-700/80 rounded-lg px-2 py-0.5"
                title={formatCostTooltip(run.options?.modelOverride)}
              >
                {(run.totals?.totalTokens ?? 0).toLocaleString('en-US')} tok · €
                {(run.totals?.estimatedCostEur ?? 0).toFixed(4)}
              </div>
            )}

            <button
              type="button"
              onClick={() => onNavigateTab('decisions')}
              className={`rounded-lg px-2 py-0.5 font-mono text-[10px] font-extrabold border ${
                signOffGate.isSigned && !signOffGate.isLegacySignedWithPending
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                  : signOffGate.totalPending > 0
                    ? 'border-rose-400/60 bg-rose-500/20 text-rose-200'
                    : 'border-amber-400/60 bg-amber-500/20 text-amber-200'
              }`}
            >
              {signOffGate.badgeLabel}
            </button>

            {/* Live controls */}
            {isLiveRunning && (
              <div className="flex items-center gap-1">
                {run?.status === 'paused' ? (
                  <button
                    type="button"
                    onClick={onResumeRun}
                    className="rounded border border-emerald-400/60 bg-emerald-500/20 px-1.5 py-0.5 text-emerald-200 hover:bg-emerald-500/30"
                    title="Resume run"
                  >
                    <Play className="w-3 h-3" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onPauseRun}
                    className="rounded border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 text-amber-200 hover:bg-amber-500/30"
                    title="Pause run"
                  >
                    <Pause className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onStopRun}
                  className="rounded border border-rose-400/60 bg-rose-500/20 px-1.5 py-0.5 text-rose-200 hover:bg-rose-500/30"
                  title="Stop run"
                >
                  <Square className="w-3 h-3" />
                </button>
              </div>
            )}

            {/* Experiment Toggle + Performance/Readability Controls */}
            <button
              type="button"
              onClick={() => onToggleDefaultV2(!isDefaultV2)}
              title="Toggle whether opening an engagement defaults to War Room v2 or Classic War Room"
              className={`rounded-lg px-2 py-0.5 font-mono text-[10px] font-bold border transition ${
                isDefaultV2
                  ? 'border-cyan-400 bg-cyan-500/25 text-cyan-100'
                  : 'border-slate-700 bg-slate-950/80 text-slate-300 hover:border-amber-400'
              }`}
            >
              {isDefaultV2 ? 'Default: v2 ON' : 'Set v2 Default'}
            </button>
            <button
              type="button"
              onClick={() => setHighContrast((v) => !v)}
              title="Toggle High-Readability glass opacity"
              className={`rounded-lg px-2 py-0.5 font-mono text-[10px] font-bold border ${
                highContrast
                  ? 'border-amber-400 bg-amber-400/25 text-amber-100'
                  : 'border-slate-700 bg-slate-950/80 text-slate-300'
              }`}
            >
              <Eye className="w-3 h-3 inline mr-1" />
              {highContrast ? 'High Contrast' : 'Cinematic'}
            </button>
            <button
              type="button"
              onClick={() => setPulsesEnabled((v) => !v)}
              title="Toggle table communication pulse animations for GPU performance"
              className="rounded-lg px-2 py-0.5 font-mono text-[10px] font-bold border border-slate-700 bg-slate-950/80 text-slate-300 hover:text-white"
            >
              Pulses: {pulsesEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        {/* ===================================================================
            LEFT 5 MENU PANELS (aligned to warroom.webp left gold wall frames)
            Primary 5: War Room (Classic), Engagements, FS & Fraud, Evidence, Report
           =================================================================== */}
        <div
          className="absolute left-[6.8%] top-[14.8%] w-[13.6%] h-[34.2%] z-20 flex flex-col justify-between gap-[1.5%]"
          style={{ transform: 'perspective(850px) rotateY(13deg) skewY(-2deg)' }}
        >
          {(
            [
              { id: 'warroom', label: 'Classic War Room', sub: 'Original v1 view', icon: <ShieldCheck className="w-3.5 h-3.5 text-amber-300" /> },
              { id: 'engagements', label: 'Engagements', sub: 'Sessions & batch', icon: <FolderOpen className="w-3.5 h-3.5 text-cyan-300" /> },
              { id: 'fs_fraud', label: 'FS & Fraud', sub: `${fsErrorsCount} FS err · ${fraudRating}`, icon: <ShieldAlert className="w-3.5 h-3.5 text-rose-300" /> },
              { id: 'evidence', label: 'Evidence', sub: `${run?.engagement?.documents?.length ?? 0} source docs`, icon: <FileText className="w-3.5 h-3.5 text-emerald-300" /> },
              { id: 'report_signoff', label: 'Report & Sign-off', sub: signOffGate.isSigned ? 'Signed' : `${signOffGate.totalPending} pending`, icon: <ClipboardCheck className="w-3.5 h-3.5 text-amber-300" /> },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigateTab(item.id)}
              className={`flex-1 w-full rounded-lg border px-2.5 py-1 text-left flex items-center gap-2 transition hover:scale-[1.02] hover:border-amber-300 ${panelBg}`}
            >
              <span className="shrink-0">{item.icon}</span>
              <span className="min-w-0 leading-tight">
                <span className="block text-[11px] font-extrabold text-amber-100 truncate">
                  {item.label}
                </span>
                <span className="block font-mono text-[9px] text-slate-400 truncate">{item.sub}</span>
              </span>
            </button>
          ))}
        </div>

        {/* ===================================================================
            CENTRE BIG LIVE TASK SCREEN (x: 23.5–62.5%, y: 15.5–36.5%)
           =================================================================== */}
        <div
          className={`absolute left-[23.5%] top-[15.5%] w-[39%] h-[20.8%] z-20 rounded-xl border p-2.5 flex flex-col justify-between overflow-hidden ${panelBg}`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-amber-400/20 pb-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <Activity className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-200 truncate">
                Live Task &amp; Decision Stream · {run?.current_layer?.replace(/_/g, ' ') || 'Standby'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 font-mono text-[10px]">
              <span className="text-cyan-300">
                Pairs: {verifiedPairs}/{totalPairs} ({progressPct}%)
              </span>
              {onOpenRerunConfirm && (
                <button
                  type="button"
                  disabled={isLiveRunning}
                  onClick={onOpenRerunConfirm}
                  className="rounded bg-amber-400/90 hover:bg-amber-300 px-1.5 py-0.5 text-[9.5px] font-extrabold text-slate-950 disabled:opacity-40"
                >
                  Re-run
                </button>
              )}
            </div>
          </div>

          {/* Progress bar */}
          <div className="w-full h-1.5 rounded-full bg-slate-800/90 overflow-hidden my-1">
            <div
              className="h-full bg-gradient-to-r from-amber-400 via-cyan-400 to-emerald-400 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Live task / decision log rows */}
          <div className="flex-1 overflow-y-auto space-y-1 pr-1 text-[10px]">
            {liveEvent && (
              <div className="rounded bg-amber-400/15 border border-amber-400/40 px-2 py-0.5 text-amber-100 font-mono truncate">
                <Sparkles className="w-2.5 h-2.5 inline mr-1 text-amber-300" />
                LIVE EVENT #{liveEvent.seq}: {liveEvent.type}
              </div>
            )}
            {recentMessages.length > 0 ? (
              recentMessages.map((m) => (
                <div
                  key={m.id}
                  className="flex items-start justify-between gap-2 rounded bg-slate-950/65 px-2 py-0.5 border border-slate-800/70"
                >
                  <span className="font-mono text-[9.5px] text-cyan-300 shrink-0 font-bold">
                    {m.from_bot}
                  </span>
                  <span className="text-slate-200 truncate flex-1">{m.headline}</span>
                </div>
              ))
            ) : (
              <div className="text-slate-400 font-mono text-[10px] py-2 text-center">
                Load or launch an engagement run to stream live Team Leader, Confirmation &amp; Worker telemetry.
              </div>
            )}
          </div>
        </div>

        {/* ===================================================================
            RIGHT VERDICT SPOTLIGHT SCREEN (x: 67.5–93.5%, y: 14.5–45.5%)
           =================================================================== */}
        <div
          className={`absolute left-[67.5%] top-[14.8%] w-[26%] h-[30.5%] z-20 rounded-xl border p-3 flex flex-col justify-between overflow-hidden ${panelBg}`}
          style={{ transform: 'perspective(900px) rotateY(-10deg) skewY(1.4deg)' }}
        >
          <div className="flex items-center justify-between gap-2 border-b border-amber-400/25 pb-1.5">
            <span className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              Verdict Spotlight
            </span>
            <span
              className={`rounded px-2 py-0.5 font-mono text-[10px] font-black border ${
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

          <div className="grid grid-cols-2 gap-1.5 my-1.5 text-[10.5px]">
            <div className="rounded-lg bg-slate-950/75 border border-slate-800 p-1.5">
              <div className="font-mono text-[9px] text-slate-400">FRAUD RATING</div>
              <div className="font-extrabold text-rose-300 truncate">{fraudRating}</div>
            </div>
            <div className="rounded-lg bg-slate-950/75 border border-slate-800 p-1.5">
              <div className="font-mono text-[9px] text-slate-400">EXPOSURE (DEDUP)</div>
              <div className="font-extrabold text-amber-200">
                €{Math.round(exposure.headline_eur).toLocaleString('en-US')}
              </div>
            </div>
            <div className="rounded-lg bg-slate-950/75 border border-slate-800 p-1.5">
              <div className="font-mono text-[9px] text-slate-400">CONFIRMED / BLOCKED</div>
              <div className="font-extrabold text-white">
                <span className="text-emerald-300">{confirmedFindings.length}</span> /{' '}
                <span className="text-orange-300">{blockedCount}</span>
              </div>
            </div>
            <div className="rounded-lg bg-slate-950/75 border border-slate-800 p-1.5">
              <div className="font-mono text-[9px] text-slate-400">FS ERRORS / HALLUC.</div>
              <div className="font-extrabold text-white">
                <span className="text-cyan-300">{fsErrorsCount}</span> /{' '}
                <span className="text-emerald-300">0</span>
              </div>
            </div>
          </div>

          {/* Top confirmed finding spotlight */}
          <div className="flex-1 overflow-y-auto space-y-1 text-[10px]">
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
                    <span className="font-mono text-[9.5px] text-amber-300 shrink-0">
                      €{f.amount.toLocaleString('en-US')}
                    </span>
                  )}
                </div>
                <div className="font-mono text-[9px] text-cyan-300 truncate">
                  Refs: {(f.evidence_refs ?? []).slice(0, 3).join(', ') || 'Cited'}
                </div>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('decisions')}
            className="mt-1.5 w-full rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/50 py-1 font-mono text-[10px] font-bold text-amber-200 transition"
          >
            Open Single Human Gate ({signOffGate.totalPending} pending) →
          </button>
        </div>

        {/* ===================================================================
            LAYER 20: REAL ACTIVE BOTS ONLY ON MONOLITH ARCS (NO IMAGINARY BOTS!)
            Each monolith: Name, Role, Status, ECG Heartbeat, Tokens, Findings, Tools
            Hover -> rich tooltip | Click -> Evidence & Reasoning drawer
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
          const borderColor = bot.hasFraud
            ? 'border-rose-400 shadow-[0_0_14px_rgba(251,113,133,0.55)]'
            : bot.status === 'working'
              ? 'border-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.5)]'
              : bot.hasConfirmed
                ? 'border-emerald-400/75'
                : 'border-amber-400/45';

          return (
            <button
              key={bot.role}
              type="button"
              onMouseEnter={() => setHoveredBot(bot)}
              onMouseLeave={() => setHoveredBot((cur) => (cur?.role === bot.role ? null : cur))}
              onClick={() => setSelectedBot(bot)}
              style={{
                left: `${bot.xPct}%`,
                top: `${bot.yPct}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className={`absolute z-20 w-[6.6%] min-w-[82px] rounded-lg border px-1.5 py-1 text-left transition-transform duration-150 hover:scale-110 hover:z-40 ${
                highContrast ? 'bg-[#030816]/95' : 'bg-[#040b1c]/88 backdrop-blur-sm'
              } ${borderColor}`}
            >
              <div className="flex items-center justify-between gap-0.5">
                <span className="text-[9px] font-extrabold text-white truncate leading-tight">
                  {bot.name.replace(/\s+Bot$/i, '').replace(/\s+Worker$/i, '')}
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

              <MiniEcg mode={ecgMode} animate={pulsesEnabled} />

              <div className="flex items-center justify-between font-mono text-[8px] text-slate-300 leading-none mt-0.5">
                <span className="text-amber-200">{formatCompactTokens(bot.totalTokens)}t</span>
                <span className={bot.hasFraud ? 'text-rose-300 font-bold' : 'text-cyan-300'}>
                  {bot.findingsCount}f
                </span>
              </div>
              <div className="font-mono text-[7.5px] text-slate-400 truncate leading-tight mt-0.5">
                {bot.tools}
              </div>
            </button>
          );
        })}

        {/* ===================================================================
            LAYER 50: HOVER TOOLTIP FOR ACTIVE MONOLITH
           =================================================================== */}
        {hoveredBot && (
          <div
            className="absolute z-50 w-72 rounded-xl border border-amber-400/70 bg-[#040a1a]/96 p-3 shadow-2xl text-[11px] pointer-events-none"
            style={{
              left: `${Math.min(72, Math.max(22, hoveredBot.xPct))}%`,
              top: `${Math.max(11, hoveredBot.yPct - 18)}%`,
              transform: 'translate(-50%, -100%)',
            }}
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
              <div>
                <div className="font-extrabold text-amber-200">{hoveredBot.name}</div>
                <div className="font-mono text-[9.5px] text-slate-400">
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
                <span className="text-slate-400 block text-[8.5px]">TOKENS IN / OUT</span>
                <span className="text-white font-bold">
                  {hoveredBot.tokensIn.toLocaleString()} / {hoveredBot.tokensOut.toLocaleString()}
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
              <span>Model: {hoveredBot.model}</span>
              <span className="text-cyan-300">Click for evidence →</span>
            </div>
          </div>
        )}

        {/* ===================================================================
            CLICKED MONOLITH EVIDENCE & REASONING DRAWER (z-50)
           =================================================================== */}
        {selectedBot && (
          <div className="absolute right-3 top-[11%] bottom-[9%] w-[360px] max-w-[92%] z-50 rounded-2xl border-2 border-amber-400/70 bg-[#040a1a]/96 backdrop-blur-xl p-4 flex flex-col shadow-2xl text-xs">
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div>
                <h3 className="text-sm font-extrabold text-amber-200 flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-amber-300" /> {selectedBot.name}
                </h3>
                <div className="font-mono text-[10px] text-slate-400">
                  {selectedBot.role} · {selectedBot.model} · {selectedBot.instructionVersion}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBot(null)}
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
                            rev.verdict === 'confirm' ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'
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
          </div>
        )}

        {/* ===================================================================
            BOTTOM UTILITY BAR (x: 2–98%, y: 92–98.5%)
            Secondary navigation (Diagrams, Decisions, Brain Scan, Tools, Settings)
            + Active/Idle bot registry summary + Traffic Legend
           =================================================================== */}
        <div
          className={`absolute left-[2%] right-[2%] bottom-[1.2%] z-30 rounded-xl border px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] ${panelBg}`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onNavigateTab('decisions')}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-400/15 hover:bg-amber-400/25 px-2 py-0.5 font-bold text-amber-200"
            >
              <Scale className="w-3 h-3" /> Decisions Gate ({signOffGate.totalPending})
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('diagrams')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950/80 hover:border-cyan-400 px-2 py-0.5 font-bold text-slate-200"
            >
              <GitMerge className="w-3 h-3 text-cyan-300" /> Diagrams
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

          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
            <span className="inline-flex items-center gap-1 rounded bg-slate-950/85 border border-slate-700 px-2 py-0.5 text-cyan-200">
              <Layers className="w-3 h-3 text-amber-300" />
              Active Bots: <strong>{activeBots.length}</strong> / {totalRegistryBots} ·{' '}
              <span className="text-slate-400">{idleHiddenCount} idle hidden</span>
            </span>

            <button
              type="button"
              onClick={() => setShowLegend((v) => !v)}
              className="rounded border border-slate-700 bg-slate-950/80 px-2 py-0.5 text-slate-300 hover:text-white"
            >
              {showLegend ? 'Hide Legend' : 'Traffic Legend'}
            </button>

            {showLegend && (
              <div className="flex items-center gap-2 rounded bg-slate-950/90 border border-slate-700 px-2 py-0.5 text-[9.5px]">
                <span className="text-amber-300">● Assigned</span>
                <span className="text-cyan-300">● Finding</span>
                <span className="text-emerald-300">● Confirmed</span>
                <span className="text-rose-300">● Fraud</span>
                <span className="text-orange-300">● Rejected</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
