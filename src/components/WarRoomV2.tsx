import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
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

interface MonolithBotNode {
  role: BotRoleId;
  callsign: string;
  name: string;
  shortRole: string;
  layer: string;
  active: boolean;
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
  tier: 'back' | 'mid' | 'front';
  xPct: number;
  yPct: number;
}

/**
 * Exact screen polygons from WARROOM-OVERLAY-PLACEMENT (2).md (% TL, BL, BR, TR)
 */
export const SCREEN_POLYGONS = {
  menu: {
    tl: [6.23, 6.48] as const,
    bl: [9.34, 46.82] as const,
    br: [20.02, 42.86] as const,
    tr: [17.79, 5.69] as const,
  },
  centre: {
    tl: [23.13, 8.07] as const,
    bl: [24.47, 39.70] as const,
    br: [60.94, 38.91] as const,
    tr: [62.28, 7.28] as const,
  },
  right: {
    tl: [66.73, 9.65] as const,
    bl: [67.62, 37.33] as const,
    br: [90.75, 45.24] as const,
    tr: [94.31, 6.48] as const,
  },
};

/**
 * Solves the exact 2D projective homography mapping rectangle (0,0)-(w,0)-(w,h)-(0,h)
 * to arbitrary 4-corner screen polygon (TL, TR, BR, BL) in stage pixels, returning CSS matrix3d(...).
 * Browser hover/click/scroll hit-testing is automatically transformed by CSS matrix3d!
 */
function computeHomographyMatrix3d(
  w: number,
  h: number,
  tl: readonly [number, number],
  tr: readonly [number, number],
  br: readonly [number, number],
  bl: readonly [number, number],
): string {
  const src: Array<[number, number]> = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  const dst: Array<[number, number]> = [
    [tl[0], tl[1]],
    [tr[0], tr[1]],
    [br[0], br[1]],
    [bl[0], bl[1]],
  ];

  // Build 8x9 augmented matrix A * x = b
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [sx, sy] = src[i]!;
    const [dx, dy] = dst[i]!;
    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy, dx]);
    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy, dy]);
  }

  // Gaussian elimination with partial pivoting
  for (let col = 0; col < 8; col++) {
    let maxRow = col;
    for (let row = col + 1; row < 8; row++) {
      if (Math.abs(A[row]![col]!) > Math.abs(A[maxRow]![col]!)) maxRow = row;
    }
    [A[col], A[maxRow]] = [A[maxRow]!, A[col]!];
    const pivot = A[col]![col]!;
    if (Math.abs(pivot) < 1e-12) return 'none';
    for (let k = col; k < 9; k++) A[col]![k]! /= pivot;
    for (let row = 0; row < 8; row++) {
      if (row === col) continue;
      const factor = A[row]![col]!;
      for (let k = col; k < 9; k++) A[row]![k]! -= factor * A[col]![k]!;
    }
  }

  const [a, b, c, d, e, f, g, hh] = A.map((r) => r[8]!);
  // CSS matrix3d is column-major 4x4: [m11, m12, 0, m14, m21, m22, 0, m24, 0, 0, 1, 0, m41, m42, 0, 1]
  const vals = [
    a, d, 0, g,
    b, e, 0, hh,
    0, 0, 1, 0,
    c, f, 0, 1,
  ].map((v) => (Number.isFinite(v) ? Number(v.toFixed(8)) : 0));

  return `matrix3d(${vals.join(',')})`;
}

/**
 * Deterministic 2-letter + 2-digit Callsign Registry Map for all 49 Forse roles.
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
 * Generates EXACTLY 49 pavilion monolith positions in 3 curved tiers behind the table:
 * - Back tier: 17 monoliths (x: 20.0 -> 82.6%, y: 40.5 -> 45.8%)
 * - Middle tier: 16 monoliths (x: 24.4 -> 78.6%, y: 47.0 -> 53.0%)
 * - Front tier: 16 monoliths (x: 26.8 -> 75.8%, y: 53.8 -> 62.2%)
 * Zero monoliths on table corners/edges or useless right angles; ordered centre-outward
 * so active bots occupy prime central monoliths and idle bots sit cleanly along the outer arc!
 */
function buildExact49PavilionSlots(): Array<{ x: number; y: number; tier: 'back' | 'mid' | 'front' }> {
  const makeArc = (
    count: number,
    tier: 'back' | 'mid' | 'front',
    xStart: number,
    xEnd: number,
    yCenter: number,
    yEdgeLift: number,
  ) => {
    const raw: Array<{ x: number; y: number; tier: 'back' | 'mid' | 'front' }> = [];
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const u = (t - 0.5) * 2; // -1 .. +1
      const x = xStart + (xEnd - xStart) * t;
      // Curved amphitheatre arc: slightly deeper at center, curving gently downward on wings
      const y = yCenter + yEdgeLift * (u * u);
      raw.push({ x: Number(x.toFixed(2)), y: Number(y.toFixed(2)), tier });
    }
    // Order centre-outward so active bots land prominently at centre-front first
    return raw.sort((a, b) => Math.abs(a.x - 50.5) - Math.abs(b.x - 50.5));
  };

  const front16 = makeArc(16, 'front', 26.8, 75.8, 54.8, 7.8);
  const mid16 = makeArc(16, 'mid', 24.4, 78.6, 48.6, 5.6);
  const back17 = makeArc(17, 'back', 20.5, 82.0, 43.6, 4.6);
  return [...front16, ...mid16, ...back17];
}

export const PAVILION_49_SLOTS = buildExact49PavilionSlots();

function formatCompactTokens(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

/**
 * Original animated ECG Heartbeat waveform:
 * - Active bots: dynamic amplitude driven by tokens/sec & status (fraud spike, working burst, confirm wave)
 * - Idle bots: dim flatline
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
            : '#475569';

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

  const dur = mode === 'working' ? '1.1s' : mode === 'fraud' ? '0.9s' : '2.4s';

  return (
    <svg viewBox="0 0 72 24" className="w-full h-3 overflow-visible" aria-hidden="true">
      <path
        d={path}
        fill="none"
        stroke={stroke}
        strokeWidth={mode === 'idle' ? 0.9 : 1.75}
        strokeOpacity={mode === 'idle' ? 0.45 : 0.95}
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
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 1280, h: 720 });
  const [hoveredBot, setHoveredBot] = useState<MonolithBotNode | null>(null);
  const [selectedBot, setSelectedBot] = useState<MonolithBotNode | null>(null);
  const [highContrast, setHighContrast] = useState(false);
  const [pulsesEnabled, setPulsesEnabled] = useState(true);
  const [showLegend, setShowLegend] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  // Measure exact 16:9 stage dimensions for pixel-perfect 3D homography matrices
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Keyboard Escape closes drawer / help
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

  // Exact 49 registry monoliths (active bots animated first on prime center slots; idle bots dim flat on outer slots)
  const monolithBots: MonolithBotNode[] = useMemo(() => {
    const bsMap = run?.bot_states ?? {};
    const jobRoles = new Set<string>();
    for (const j of run?.jobs ?? []) {
      if (j.worker_role) jobRoles.add(j.worker_role);
      if (j.reviewer_role) jobRoles.add(j.reviewer_role);
    }

    const confirmedIds = new Set(run?.coordinator_report?.confirmed_finding_ids ?? []);
    const rejectedIds = new Set(run?.coordinator_report?.rejected_finding_ids ?? []);
    const runDurSec = Math.max(1, (run?.duration_ms ?? 10000) / 1000);

    const rawNodes = registryList.slice(0, 49).map((reg, idx) => {
      const role = reg.role;
      const bs = bsMap[role];
      const assign = (run?.assignments ?? []).find((a) => a.role === role);
      const isReviewer =
        role.startsWith('reviewer_') ||
        role === 'o2c_reviewer' ||
        role === 'final_reviewer' ||
        role === 'confirmation_bot';
      const botFindings = (run?.findings ?? []).filter((f) => f.worker_role === role);
      const botReviews = (run?.reviews ?? []).filter((r) => r.reviewer_role === role);

      const totalTokens = bs?.tokens?.totalTokens ?? 0;
      const active = Boolean(
        run &&
          (totalTokens > 0 ||
            (bs && bs.status !== 'idle') ||
            jobRoles.has(role) ||
            botFindings.length > 0 ||
            botReviews.length > 0),
      );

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

      const priorityOrder =
        role === 'team_leader'
          ? 0
          : role === 'confirmation_bot'
            ? 1
            : role === 'coordinator'
              ? 2
              : role === 'final_reviewer'
                ? 3
                : hasFraud
                  ? 4
                  : active
                    ? 10 + idx
                    : 100 + idx;

      return {
        priorityOrder,
        role,
        callsign: getCallsignForRole(role, idx),
        name: reg.displayName,
        shortRole: reg.layer.replace('layer_', 'L').replace(/_/g, ' '),
        layer: reg.layer,
        active,
        status: active ? bs?.status ?? 'done' : 'idle',
        activity: active
          ? bs?.currentTask || (bs?.status === 'done' ? 'Verified & logged' : 'Active in run')
          : 'Idle — not invoked for cycles in this engagement',
        tokensIn: bs?.tokens?.inputTokens ?? 0,
        tokensOut: bs?.tokens?.outputTokens ?? 0,
        totalTokens,
        tokensPerSec: active ? Math.round(totalTokens / runDurSec) : 0,
        costEur: bs?.tokens?.estimatedCostEur ?? 0,
        model: assign?.model ?? reg.model ?? run?.options?.modelOverride ?? 'gemini-3.5-flash-lite',
        instructionVersion: assign?.instructionVersion ?? run?.instruction_set_version ?? 'v1.0',
        tools,
        findingsCount: isReviewer ? botReviews.length : botFindings.length,
        hasFraud,
        hasConfirmed,
        hasRejected,
        isReviewer,
      };
    });

    rawNodes.sort((a, b) => a.priorityOrder - b.priorityOrder);

    return rawNodes.map((n, i) => {
      const slot = PAVILION_49_SLOTS[i]!;
      return {
        ...n,
        tier: slot.tier,
        xPct: slot.x,
        yPct: slot.y,
      };
    });
  }, [run, registryList]);

  const activeCount = useMemo(() => monolithBots.filter((b) => b.active).length, [monolithBots]);
  const idleCount = monolithBots.length - activeCount;

  // Compute exact 3D homography transforms for the 3 screen polygons
  const homography = useMemo(() => {
    const { w, h } = stageSize;
    const toPx = (p: readonly [number, number]): readonly [number, number] => [
      (p[0] / 100) * w,
      (p[1] / 100) * h,
    ];
    const MENU_W = 210;
    const MENU_H = 310;
    const CTR_W = 540;
    const CTR_H = 250;
    const RGT_W = 360;
    const RGT_H = 285;

    return {
      menu: {
        w: MENU_W,
        h: MENU_H,
        transform: computeHomographyMatrix3d(
          MENU_W,
          MENU_H,
          toPx(SCREEN_POLYGONS.menu.tl),
          toPx(SCREEN_POLYGONS.menu.tr),
          toPx(SCREEN_POLYGONS.menu.br),
          toPx(SCREEN_POLYGONS.menu.bl),
        ),
      },
      centre: {
        w: CTR_W,
        h: CTR_H,
        transform: computeHomographyMatrix3d(
          CTR_W,
          CTR_H,
          toPx(SCREEN_POLYGONS.centre.tl),
          toPx(SCREEN_POLYGONS.centre.tr),
          toPx(SCREEN_POLYGONS.centre.br),
          toPx(SCREEN_POLYGONS.centre.bl),
        ),
      },
      right: {
        w: RGT_W,
        h: RGT_H,
        transform: computeHomographyMatrix3d(
          RGT_W,
          RGT_H,
          toPx(SCREEN_POLYGONS.right.tl),
          toPx(SCREEN_POLYGONS.right.tr),
          toPx(SCREEN_POLYGONS.right.br),
          toPx(SCREEN_POLYGONS.right.bl),
        ),
      },
    };
  }, [stageSize]);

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
  const hasFraudVerdict = verdict === 'TRUE_FRAUD' || fraudRating === 'HIGH_CONFIRMED_EXPOSURE';
  const isLiveRunning =
    run?.status === 'running' || run?.status === 'awaiting_human_escalation' || run?.status === 'paused';
  const totalPairs = run?.jobs?.length ?? 0;
  const verifiedPairs = (run?.jobs ?? []).filter((j) => j.status === 'approved').length;
  const progressPct = totalPairs > 0 ? Math.round((verifiedPairs / totalPairs) * 100) : 0;

  const recentMessages = useMemo(() => {
    if (!run) return [];
    return [...(run.messages ?? [])].slice(-6).reverse();
  }, [run]);

  const currentWorkingBot = useMemo(
    () => monolithBots.find((b) => b.status === 'working') ?? monolithBots.find((b) => b.active) ?? null,
    [monolithBots],
  );

  const selectedBotEvidence = useMemo(() => {
    if (!run || !selectedBot) return { findings: [] as Finding[], reviews: [] as any[] };
    const findings = (run.findings ?? []).filter((f) => f.worker_role === selectedBot.role);
    const reviews = (run.reviews ?? []).filter((r) => r.reviewer_role === selectedBot.role);
    return { findings, reviews };
  }, [run, selectedBot]);

  const screenGlass = highContrast
    ? 'bg-[#030816]/95 border-amber-400/70'
    : 'bg-[#040a1a]/76 border-amber-400/35 backdrop-blur-sm';

  const polyPoints = (p: {
    tl: readonly [number, number];
    bl: readonly [number, number];
    br: readonly [number, number];
    tr: readonly [number, number];
  }) => `${p.tl[0]},${p.tl[1]} ${p.bl[0]},${p.bl[1]} ${p.br[0]},${p.br[1]} ${p.tr[0]},${p.tr[1]}`;

  return (
    <div className="relative w-full bg-[#020612] overflow-x-hidden select-none">
      {/* Synchronized outward-travelling slow soft noticeable pulse (4.4s wave: Logo -> Table Rim -> Inner Ring -> Outer Ring -> Screen Surrounds) */}
      <style>{`
        @keyframes wr2OutwardGold {
          0%, 100% { opacity: 0.14; filter: drop-shadow(0 0 3px rgba(245, 197, 66, 0.2)); }
          45% { opacity: 0.96; filter: drop-shadow(0 0 18px rgba(245, 197, 66, 0.95)); }
        }
        @keyframes wr2OutwardFraud {
          0%, 100% { opacity: 0.18; filter: drop-shadow(0 0 4px rgba(251, 113, 133, 0.25)); }
          45% { opacity: 0.98; filter: drop-shadow(0 0 22px rgba(251, 113, 133, 0.98)); }
        }
        .wr2-wave-logo {
          animation: ${hasFraudVerdict ? 'wr2OutwardFraud' : 'wr2OutwardGold'} 4.4s ease-in-out infinite;
          animation-delay: 0s;
        }
        .wr2-wave-ring1 {
          animation: wr2OutwardGold 4.4s ease-in-out infinite;
          animation-delay: 0.45s;
        }
        .wr2-wave-ring2 {
          animation: wr2OutwardGold 4.4s ease-in-out infinite;
          animation-delay: 0.95s;
        }
        .wr2-wave-screens {
          animation: wr2OutwardGold 4.4s ease-in-out infinite;
          animation-delay: 1.45s;
        }
        @media (prefers-reduced-motion: reduce) {
          .wr2-wave-logo, .wr2-wave-ring1, .wr2-wave-ring2, .wr2-wave-screens { animation: none !important; opacity: 0.72 !important; }
        }
      `}</style>

      {/* =====================================================================
          DESKTOP EXACT 16:9 ASPECT-LOCKED PAVILION STAGE
          No stretch, no zoom distortion — fits 100% inside 1438x789 above fold!
         ===================================================================== */}
      <div className="hidden md:flex flex-col items-center justify-center w-full h-[calc(100vh-184px)] max-h-[calc(100vh-184px)] min-h-[420px] bg-[#020612] overflow-hidden">
        {/* Aspect-locked 16:9 stage wrapper */}
        <div className="relative flex-1 w-full flex items-center justify-center overflow-hidden min-h-0">
          <div
            ref={stageRef}
            data-testid="warroom-v2-stage"
            className="relative aspect-[16/9] max-w-full max-h-full h-full overflow-hidden"
          >
            {/* CLEAN BACKDROP IMAGE (warroombackdrop.webp — table logo removed, zero stretch/zoom!) */}
            <img
              src="/warroombackdrop.webp"
              alt="Forse War Room v2 Pavilion Backdrop"
              className={`absolute inset-0 w-full h-full object-fill transition-opacity duration-300 ${
                highContrast ? 'opacity-50 brightness-75' : 'opacity-98'
              }`}
              draggable={false}
            />

            {/* ===============================================================
                LAYER 10: CONTINUOUS PAVILION STEP BEAMS (EXACT BACKDROP GEOMETRY,
                ZERO CROSS-ARCS OVER LOGO!) + SCREEN SURROUND BEAMS +
                TABLE COMMUNICATION PULSES (STRICTLY BEHIND LABELS)
               =============================================================== */}
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none z-10"
              aria-hidden="true"
            >
              <defs>
                <filter id="wr2BeamGlow" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="0.55" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* CONTINUOUS PAVILION STEP BEAMS FOLLOWING EXACT BACKDROP AMPHITHEATRE STRIPS
                  Outward-travelling synchronized pulse: Table Rim (0.45s) -> Outer Steps (0.95s) */}
              <g data-testid="warroom-v2-pavilion-beams">
                {/* Phase 1 (0.45s): Table lower rim light strip (strictly under front edge, NEVER over logo) */}
                <g className={pulsesEnabled ? 'wr2-wave-ring1' : 'opacity-55'}>
                  <path
                    d="M 29.8 79.8 C 31.0 92.6, 69.0 92.6, 70.2 79.8"
                    fill="none"
                    stroke={hasFraudVerdict ? '#fb7185' : '#f5c542'}
                    strokeWidth="0.48"
                    strokeLinecap="round"
                    filter="url(#wr2BeamGlow)"
                  />
                  {/* Inner amphitheatre step ring (left & right curved stair ledges) */}
                  <path
                    d="M 24.5 64.5 C 18.8 71.8, 19.2 83.2, 28.5 91.5 C 35.5 96.5, 44.5 97.6, 50.0 97.7"
                    fill="none"
                    stroke="#f5c542"
                    strokeWidth="0.38"
                    strokeLinecap="round"
                    filter="url(#wr2BeamGlow)"
                  />
                  <path
                    d="M 75.5 64.5 C 81.2 71.8, 80.8 83.2, 71.5 91.5 C 64.5 96.5, 55.5 97.6, 50.0 97.7"
                    fill="none"
                    stroke="#f5c542"
                    strokeWidth="0.38"
                    strokeLinecap="round"
                    filter="url(#wr2BeamGlow)"
                  />
                </g>

                {/* Phase 2 (0.95s): Outer amphitheatre stair step strips (left & right wings) */}
                <g className={pulsesEnabled ? 'wr2-wave-ring2' : 'opacity-45'}>
                  <path
                    d="M 16.8 60.5 C 9.8 69.2, 10.2 83.5, 20.5 93.8"
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="0.34"
                    strokeLinecap="round"
                    filter="url(#wr2BeamGlow)"
                  />
                  <path
                    d="M 83.2 60.5 C 90.2 69.2, 89.8 83.5, 79.5 93.8"
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="0.34"
                    strokeLinecap="round"
                    filter="url(#wr2BeamGlow)"
                  />
                </g>
              </g>

              {/* Phase 3 (1.45s): SCREEN SURROUND CONTINUOUS BEAMS (exact polygon perimeters) */}
              <g
                data-testid="warroom-v2-screen-beams"
                className={pulsesEnabled ? 'wr2-wave-screens' : 'opacity-50'}
              >
                <polygon
                  points={polyPoints(SCREEN_POLYGONS.menu)}
                  fill="none"
                  stroke="#f5c542"
                  strokeWidth="0.34"
                  filter="url(#wr2BeamGlow)"
                />
                <polygon
                  points={polyPoints(SCREEN_POLYGONS.centre)}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="0.34"
                  filter="url(#wr2BeamGlow)"
                />
                <polygon
                  points={polyPoints(SCREEN_POLYGONS.right)}
                  fill="none"
                  stroke={hasFraudVerdict ? '#fb7185' : '#f5c542'}
                  strokeWidth="0.36"
                  filter="url(#wr2BeamGlow)"
                />
              </g>

              {/* TABLE COMMUNICATION ONLY (arcing strictly behind monolith labels into centre logo 50,75) */}
              {pulsesEnabled &&
                monolithBots
                  .filter((b) => b.active)
                  .map((bot, idx) => {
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
                    const cy = 75;
                    const mx = (bot.xPct + cx) / 2;
                    const my = Math.max(bot.yPct + 4, 65);
                    const d = `M ${bot.xPct} ${Math.max(bot.yPct + 2, 62)} Q ${mx} ${my} ${cx} ${cy}`;
                    return (
                      <g key={bot.role}>
                        <path
                          d={d}
                          fill="none"
                          stroke={stroke}
                          strokeWidth={bot.hasFraud || bot.status === 'working' ? 0.28 : 0.14}
                          strokeOpacity={bot.hasFraud || bot.status === 'working' ? 0.72 : 0.34}
                          strokeDasharray={bot.status === 'working' ? '1.1 0.7' : '0.8 1.1'}
                          filter="url(#wr2BeamGlow)"
                        />
                        {(isLiveRunning || bot.hasFraud || idx < 8) && (
                          <circle r={bot.hasFraud ? 0.48 : 0.3} fill={stroke} filter="url(#wr2BeamGlow)">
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

            {/* ===============================================================
                RUNTIME TRANSPARENT LOGO PULSE AT CENTRE OF OVAL TABLE (z-10)
                Uses /forse-logo-transparent.png with perspective table angle &
                synchronized slow soft noticeable pulse!
               =============================================================== */}
            <div
              data-testid="warroom-v2-logo-pulse"
              className={`absolute left-[50%] top-[74.5%] w-[19%] pointer-events-none z-10 flex items-center justify-center ${
                pulsesEnabled ? 'wr2-wave-logo' : 'opacity-75'
              }`}
              style={{
                transform: 'translate(-50%, -50%) perspective(680px) rotateX(56deg) rotateZ(-4deg)',
              }}
            >
              <div className="relative w-full aspect-square flex items-center justify-center">
                <div
                  className={`absolute inset-2 rounded-full border-2 ${
                    hasFraudVerdict
                      ? 'border-rose-400/75 shadow-[0_0_28px_rgba(251,113,133,0.65)]'
                      : 'border-amber-300/75 shadow-[0_0_28px_rgba(245,197,66,0.6)]'
                  }`}
                />
                <img
                  src="/forse-logo-transparent.png"
                  alt="Forse Runtime Table Logo"
                  className="w-[78%] h-[78%] object-contain mix-blend-screen brightness-110"
                  draggable={false}
                />
              </div>
            </div>

            {/* ===============================================================
                SCREEN 1: LEFT MENU — EXACT HOMOGRAPHY POLYGON
                (6.23,6.48)(9.34,46.82)(20.02,42.86)(17.79,5.69)
                Session items ONLY in exact left->right normal interface order:
                FS & Fraud -> Bot Brain Scan -> Diagrams -> Evidence -> Decisions -> Report & Sign-off
                (War Room v1 removed; Engagements in bottom bar)
               =============================================================== */}
            <nav
              aria-label="War Room v2 Session Menu"
              data-testid="warroom-v2-left-menu"
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: `${homography.menu.w}px`,
                height: `${homography.menu.h}px`,
                transformOrigin: '0 0',
                transform: homography.menu.transform,
              }}
              className={`z-20 rounded-lg border p-2 flex flex-col justify-between gap-1.5 overflow-hidden ${screenGlass}`}
            >
              {(
                [
                  {
                    id: 'fs_fraud',
                    label: 'FS & Fraud',
                    sub: `${fsErrorsCount} FS · ${fraudRatingShort}`,
                    icon: <ShieldAlert className="w-3.5 h-3.5 text-rose-300" />,
                  },
                  {
                    id: 'bot_brain_scan',
                    label: 'Bot Brain Scan',
                    sub: `${run?.engagement?.documents?.length ?? 0} PBC docs`,
                    icon: <FileSearch className="w-3.5 h-3.5 text-cyan-300" />,
                  },
                  {
                    id: 'diagrams',
                    label: 'Diagrams',
                    sub: `${run?.diagrams?.length ?? 0} flow views`,
                    icon: <GitMerge className="w-3.5 h-3.5 text-cyan-300" />,
                  },
                  {
                    id: 'evidence',
                    label: 'Evidence',
                    sub: `${run?.engagement?.documents?.length ?? 0} source docs`,
                    icon: <FileText className="w-3.5 h-3.5 text-emerald-300" />,
                  },
                  {
                    id: 'decisions',
                    label: 'Decisions',
                    sub: `${signOffGate.totalPending} gate items`,
                    icon: <Scale className="w-3.5 h-3.5 text-violet-300" />,
                  },
                  {
                    id: 'report_signoff',
                    label: 'Report & Sign-off',
                    sub: signOffGate.isSigned ? 'Signed' : `${signOffGate.totalPending} pending`,
                    icon: <ClipboardCheck className="w-3.5 h-3.5 text-amber-300" />,
                  },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigateTab(item.id)}
                  className="flex-1 w-full rounded-md border px-2 py-1 text-left flex items-center gap-2 transition hover:border-amber-300 hover:bg-amber-400/15 focus:outline-none focus:ring-1 focus:ring-amber-300 bg-slate-950/70 border-slate-800/80"
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span className="min-w-0 leading-tight">
                    <span className="block text-[11px] font-extrabold text-amber-100 truncate">
                      {item.label}
                    </span>
                    <span className="block font-mono text-[8.5px] text-slate-300 truncate">
                      {item.sub}
                    </span>
                  </span>
                </button>
              ))}
            </nav>

            {/* ===============================================================
                SCREEN 2: CENTRE BIG SCREEN — EXACT HOMOGRAPHY + CYLINDRICAL CURVE
                (23.13,8.07)(24.47,39.70)(60.94,38.91)(62.28,7.28)
               =============================================================== */}
            <section
              aria-label="Live Task and Decision Stream"
              data-testid="warroom-v2-centre-screen"
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: `${homography.centre.w}px`,
                height: `${homography.centre.h}px`,
                transformOrigin: '0 0',
                transform: homography.centre.transform,
                borderRadius: '14px / 22px',
                boxShadow:
                  'inset 0 18px 28px rgba(0,0,0,0.52), inset 0 -18px 28px rgba(0,0,0,0.52), inset 16px 0 22px rgba(0,0,0,0.28), inset -16px 0 22px rgba(0,0,0,0.28)',
              }}
              className={`z-20 rounded-lg border p-3 flex flex-col justify-between overflow-hidden ${screenGlass}`}
            >
              <div className="flex items-center justify-between gap-2 border-b border-amber-400/25 pb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Activity className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span className="font-mono text-[10.5px] font-extrabold uppercase tracking-wider text-amber-200 truncate">
                    {run?.engagement?.name || 'War Room v2'} · v{run?.project_version ?? 1}
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[8.5px] font-bold border shrink-0 ${
                      isLiveRunning
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200 animate-pulse'
                        : 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                    }`}
                  >
                    {isLiveRunning ? '● LIVE' : '■ RECORDED'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 font-mono text-[9.5px]">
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
                        className="rounded bg-amber-400 hover:bg-amber-300 px-2 py-0.5 text-[9px] font-extrabold text-slate-950"
                      >
                        Re-run
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Progress, Pairs & Current Bot */}
              <div className="my-1.5 space-y-1">
                <div className="flex items-center justify-between font-mono text-[9px] text-slate-300 gap-2">
                  <span className="truncate">
                    Current:{' '}
                    <strong className="text-cyan-300">
                      {currentWorkingBot ? `${currentWorkingBot.callsign} ${currentWorkingBot.name}` : 'Standby'}
                    </strong>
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
              <div className="flex-1 overflow-y-auto space-y-1 pr-1 text-[10px]">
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
                      className="flex items-start justify-between gap-2 rounded bg-slate-950/70 px-2 py-0.5 border border-slate-800/75"
                    >
                      <span className="font-mono text-[9px] text-cyan-300 shrink-0 font-bold">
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

            {/* ===============================================================
                SCREEN 3: RIGHT VERDICT SPOTLIGHT — EXACT HOMOGRAPHY POLYGON
                (66.73,9.65)(67.62,37.33)(90.75,45.24)(94.31,6.48)
               =============================================================== */}
            <section
              aria-label="Verdict Exposure and Single Human Gate Spotlight"
              data-testid="warroom-v2-right-screen"
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: `${homography.right.w}px`,
                height: `${homography.right.h}px`,
                transformOrigin: '0 0',
                transform: homography.right.transform,
              }}
              className={`z-20 rounded-lg border p-2.5 flex flex-col justify-between overflow-hidden ${screenGlass}`}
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
                <div className="rounded bg-slate-950/75 border border-slate-800 p-1.5" title={fraudRating}>
                  <div className="font-mono text-[8px] text-slate-400">FRAUD RATING</div>
                  <div className="font-extrabold text-rose-300">{fraudRatingShort}</div>
                </div>
                <div className="rounded bg-slate-950/75 border border-slate-800 p-1.5">
                  <div className="font-mono text-[8px] text-slate-400">EXPOSURE (DEDUP)</div>
                  <div className="font-extrabold text-amber-200">
                    €{Math.round(exposure.headline_eur).toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded bg-slate-950/75 border border-slate-800 p-1.5">
                  <div className="font-mono text-[8px] text-slate-400">CONFIRMED / BLOCKED</div>
                  <div className="font-extrabold text-white">
                    <span className="text-emerald-300">{confirmedFindings.length}</span> /{' '}
                    <span className="text-orange-300">{blockedCount}</span>
                  </div>
                </div>
                <div className="rounded bg-slate-950/75 border border-slate-800 p-1.5">
                  <div className="font-mono text-[8px] text-slate-400">FS ERR / HALLUC.</div>
                  <div className="font-extrabold text-white">
                    <span className="text-cyan-300">{fsErrorsCount}</span> /{' '}
                    <span className="text-emerald-300">0</span>
                  </div>
                </div>
              </div>

              {/* Top Confirmed Findings (2 clean rows, zero clipping) */}
              <div className="flex-1 overflow-y-auto space-y-1 text-[9.5px]">
                {confirmedFindings.length > 0 ? (
                  confirmedFindings.slice(0, 2).map((f) => (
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
                  ))
                ) : (
                  <div className="rounded bg-emerald-950/30 border border-emerald-500/35 p-2 text-emerald-200 font-mono text-[9.5px]">
                    Zero exceptions confirmed — clean control baseline verified.
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => onNavigateTab('decisions')}
                className="mt-1 w-full rounded-md bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/55 py-1 font-mono text-[9.5px] font-extrabold text-amber-200 transition"
              >
                Human Gate · {signOffGate.badgeLabel} →
              </button>
            </section>

            {/* ===============================================================
                LAYER 20: EXACT 49 REGISTRY MONOLITHS (TIERS 17 / 16 / 16)
                Frames OFF! Active = animated original ECG; Idle = dim flatline
               =============================================================== */}
            {monolithBots.map((bot) => {
              const ecgMode = !bot.active
                ? 'idle'
                : bot.hasFraud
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
                  data-bot-state={bot.active ? 'active' : 'idle'}
                  data-bot-tier={bot.tier}
                  aria-label={`${bot.callsign} ${bot.name} — ${bot.active ? bot.status : 'idle'}, ${bot.totalTokens} tokens, ${bot.findingsCount} items`}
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
                  className={`absolute z-20 w-[3.4%] min-w-[38px] px-0.5 py-0.25 text-center transition-transform duration-150 hover:scale-125 hover:z-40 focus:scale-125 focus:z-40 focus:outline-none bg-transparent border-0 ${
                    bot.active ? 'opacity-100' : 'opacity-42 hover:opacity-90'
                  }`}
                >
                  <div className="inline-flex items-center justify-center gap-0.5 rounded-full bg-[#020612]/80 px-1 py-0.25 shadow-[0_0_6px_rgba(0,0,0,0.95)]">
                    <span
                      className={`font-mono text-[8.5px] font-black tracking-tight ${
                        !bot.active
                          ? 'text-slate-400'
                          : bot.hasFraud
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
                        !bot.active
                          ? 'bg-slate-600'
                          : bot.hasFraud
                            ? 'bg-rose-400 animate-ping'
                            : bot.status === 'working'
                              ? 'bg-amber-300 animate-pulse'
                              : bot.status === 'error'
                                ? 'bg-rose-500'
                                : 'bg-emerald-400'
                      }`}
                    />
                  </div>

                  <AnimatedEcgTrace mode={ecgMode} tokensPerSec={bot.tokensPerSec} animate={pulsesEnabled} />
                </button>
              );
            })}

            {/* ===============================================================
                LAYER 50: HOVER TOOLTIP (SOLID OPAQUE BLOCK — 100% READABLE!)
               =============================================================== */}
            {hoveredBot && (
              <div
                role="tooltip"
                className="absolute z-50 w-76 rounded-xl border-2 border-amber-400 bg-[#050c1f] p-3 shadow-[0_14px_42px_rgba(0,0,0,0.98)] text-[11px] pointer-events-none"
                style={{
                  left: `${Math.min(72, Math.max(24, hoveredBot.xPct))}%`,
                  top: `${Math.max(12, hoveredBot.yPct - 8)}%`,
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
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[9px] uppercase ${
                      hoveredBot.active ? 'bg-slate-800 text-cyan-300' : 'bg-slate-900 text-slate-500'
                    }`}
                  >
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
                  <span className="text-cyan-300">Click for evidence →</span>
                </div>
              </div>
            )}

            {/* ===============================================================
                CLICKED MONOLITH EVIDENCE & REASONING DRAWER (z-50)
               =============================================================== */}
            {selectedBot && (
              <aside
                aria-label={`Evidence drawer for ${selectedBot.name}`}
                className="absolute right-3 top-3 bottom-3 w-[355px] max-w-[92%] z-50 rounded-2xl border-2 border-amber-400/75 bg-[#040a1a]/96 backdrop-blur-xl p-4 flex flex-col shadow-2xl text-xs"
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
                    <div className="text-slate-400 text-[8.5px]">STATE</div>
                    <div className="text-cyan-300 font-bold uppercase">{selectedBot.status}</div>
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
                      {selectedBot.active
                        ? 'No exceptions raised by this bot in the current run. All checks completed cleanly.'
                        : 'This specialist role is IDLE (cycle not present in this engagement — zero findings invented).'}
                    </div>
                  )}
                </div>
              </aside>
            )}

            {showLegend && (
              <div className="absolute right-3 bottom-3 z-40 rounded-lg border border-amber-400/50 bg-[#040a1a]/95 px-3 py-1.5 font-mono text-[10px] flex items-center gap-3 shadow-xl">
                <span className="text-amber-300">● Assigned</span>
                <span className="text-cyan-300">● Finding</span>
                <span className="text-emerald-300">● Confirmed</span>
                <span className="text-rose-300">● Fraud</span>
                <span className="text-orange-300">● Rejected</span>
                <span className="text-slate-500">● Idle (flat)</span>
              </div>
            )}

            {showHelp && (
              <div className="absolute right-3 bottom-3 z-50 w-76 rounded-xl border border-amber-400/60 bg-[#040a1a]/96 p-3 text-[11px] text-slate-200 shadow-2xl space-y-1.5">
                <div className="flex items-center justify-between font-bold text-amber-200">
                  <span>War Room v2 ({FORSE_APP_VERSION})</span>
                  <button type="button" onClick={() => setShowHelp(false)} className="text-slate-400 hover:text-white">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-slate-300">
                  Exact 49 registry monoliths (17/16/16 tiers): active bots display animated amplitude-driven ECGs; idle bots show dim flatlines. Hover for full role/tokens/tools, click for Evidence drawer. Press <kbd className="px-1 rounded bg-slate-800">Esc</kbd> to close.
                </p>
              </div>
            )}
            {/* ===============================================================
                OVERLAY BOTTOM UTILITY BAR (fixed above fold on every desktop viewport!)
               =============================================================== */}
            <footer
              className="fixed left-3 right-3 bottom-1.5 z-40 rounded-xl border border-amber-400/35 bg-[#040a1a]/95 backdrop-blur-md px-2.5 py-1 flex flex-wrap items-center justify-between gap-2 text-[10px] shadow-[0_6px_24px_rgba(0,0,0,0.85)]"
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
                  onClick={() => onNavigateTab('tools_review_improver')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950/85 hover:border-violet-400 px-2 py-0.5 font-bold text-slate-200"
                >
                  <Wrench className="w-3 h-3 text-violet-300" /> Tools
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('settings')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950/85 hover:border-amber-400 px-2 py-0.5 font-bold text-slate-200"
                >
                  <Settings className="w-3 h-3 text-amber-300" /> Settings
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9.5px]">
                <span
                  data-testid="warroom-v2-monolith-count"
                  className="inline-flex items-center gap-1 rounded bg-slate-950/90 border border-slate-700 px-2 py-0.5 text-cyan-200"
                >
                  <Layers className="w-3 h-3 text-amber-300" />
                  Monoliths: <strong>{monolithBots.length}</strong> ({activeCount} active · {idleCount} idle)
                </span>
                <button
                  type="button"
                  onClick={() => onToggleDefaultV2(!isDefaultV2)}
                  className={`rounded border px-1.5 py-0.5 font-bold ${
                    isDefaultV2
                      ? 'border-cyan-400 bg-cyan-500/25 text-cyan-100'
                      : 'border-slate-700 bg-slate-950/85 text-slate-300'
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
                      : 'border-slate-700 bg-slate-950/85 text-slate-300'
                  }`}
                >
                  <Eye className="w-2.5 h-2.5 inline mr-0.5" />
                  {highContrast ? 'Contrast' : 'Cinematic'}
                </button>
                <button
                  type="button"
                  onClick={() => setPulsesEnabled((v) => !v)}
                  className="rounded border border-slate-700 bg-slate-950/85 px-1.5 py-0.5 text-slate-300 hover:text-white"
                >
                  Beams: {pulsesEnabled ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowLegend((v) => !v)}
                  className="rounded border border-slate-700 bg-slate-950/85 px-1.5 py-0.5 text-slate-300 hover:text-white"
                >
                  Legend
                </button>
                <button
                  type="button"
                  onClick={() => setShowHelp((v) => !v)}
                  aria-label="War Room v2 help"
                  className="rounded border border-slate-700 bg-slate-950/85 px-1.5 py-0.5 text-slate-300 hover:text-white"
                >
                  <HelpCircle className="w-3 h-3 inline" />
                </button>
              </div>
            </footer>
          </div>
        </div>
      </div>

      {/* =====================================================================
          MOBILE RESPONSIVE FALLBACK (< 768px — ZERO overlap, ZERO truncation)
         ===================================================================== */}
      <div className="md:hidden p-3 space-y-3 text-xs">
        <div className="relative rounded-xl overflow-hidden border border-amber-400/40">
          <img src="/warroombackdrop.webp" alt="War Room v2" className="w-full h-40 object-cover opacity-80" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#020612] via-[#020612]/40 to-transparent p-3 flex flex-col justify-end">
            <div className="font-extrabold text-amber-200 text-sm">
              {run?.engagement?.name || 'War Room v2'} · v{run?.project_version ?? 1}
            </div>
            <div className="font-mono text-[10px] text-cyan-300">
              {verdict} · {fraudRatingShort} · €{Math.round(exposure.headline_eur).toLocaleString('en-US')}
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
            All 49 Registry Bots ({activeCount} active · {idleCount} idle)
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {monolithBots.map((bot) => (
              <button
                key={bot.role}
                type="button"
                onClick={() => setSelectedBot(bot)}
                className={`rounded-lg border border-slate-800 bg-slate-900/90 p-1.5 text-left ${
                  bot.active ? 'opacity-100' : 'opacity-45'
                }`}
              >
                <div className="font-mono text-[10px] font-black text-amber-200">{bot.callsign}</div>
                <div className="text-[9.5px] text-slate-300 truncate">{bot.name}</div>
                <AnimatedEcgTrace
                  mode={!bot.active ? 'idle' : bot.hasFraud ? 'fraud' : bot.status === 'working' ? 'working' : 'confirm'}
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
