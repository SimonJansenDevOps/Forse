import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ClipboardCheck,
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
  Sparkles,
  Square,
  Wrench,
  X,
} from 'lucide-react';
import type { Finding, RunState } from '@shared/schemas';
import { FORSE_APP_VERSION } from '@shared/registry';
import {
  computeCanonicalExposureBreakdown,
  computeCanonicalRunCounts,
  computeSignOffGate,
  dedupeConfirmedFindings,
  deriveCanonicalVerdictAndRating,
  extractPinnedRunIdentity,
  formatCostTooltip,
} from '@shared/p1Integrity';
import {
  buildWarRoom18GroupStates,
  getEffectiveSpriteFaceRect,
  type WarRoomGroupRuntimeState,
} from '@shared/warRoomGroups';
import { GroupDrillDownModal, GroupHeartbeatSvg, GroupHoverCard } from './BotGroupOverlays';
import type { WarRoomLiveEvent } from './WarRoom';

export interface WarRoomV2Props {
  run: RunState | null;
  liveEvent: WarRoomLiveEvent | null;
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

/**
 * Exact measured inner-frame screen polygons for warroombackdrop-final.webp (% TL, BL, BR, TR)
 * with even ~0.5% gold-frame inset — zero wedge gaps, zero empty bands!
 */
export const SCREEN_POLYGONS = {
  menu: {
    tl: [6.80, 5.80] as const,
    bl: [9.50, 48.20] as const,
    br: [23.00, 44.00] as const,
    tr: [22.20, 8.00] as const,
  },
  centre: {
    tl: [27.60, 9.00] as const,
    bl: [28.60, 41.80] as const,
    br: [61.20, 41.20] as const,
    tr: [61.70, 9.60] as const,
  },
  right: {
    tl: [67.70, 9.20] as const,
    bl: [67.50, 41.40] as const,
    br: [91.30, 46.20] as const,
    tr: [93.20, 6.20] as const,
  },
};

/**
 * Exact 8 Light Beams from §6 in path order (Start -> Curve points -> End).
 * Beam 6 end (57.2, 90.6) === Beam 7 start (57.2, 90.6) shared junction point.
 */
export const WAR_ROOM_8_BEAMS: Array<{
  id: string;
  label: string;
  points: Array<readonly [number, number]>;
}> = [
  {
    id: 'beam-1',
    label: 'Beam 1',
    points: [
      [25.2, 83.3],
      [27.7, 75.0],
      [35.6, 66.5],
      [45.5, 61.3],
      [51.9, 59.3],
    ],
  },
  {
    id: 'beam-2',
    label: 'Beam 2',
    points: [
      [71.0, 66.1],
      [74.5, 70.0],
      [77.5, 76.0],
      [78.4, 83.5],
    ],
  },
  {
    id: 'beam-3',
    label: 'Beam 3',
    points: [
      [16.6, 81.8],
      [22.2, 68.9],
      [36.2, 58.7],
      [62.4, 55.6],
      [79.5, 65.6],
      [83.2, 76.6],
      [83.2, 83.5],
    ],
  },
  {
    id: 'beam-4',
    label: 'Beam 4',
    points: [
      [4.8, 85.3],
      [10.2, 71.6],
      [24.3, 57.2],
      [47.0, 50.2],
      [67.0, 51.2],
      [79.6, 56.6],
      [87.1, 63.9],
      [91.0, 69.6],
      [94.5, 76.4],
    ],
  },
  {
    id: 'beam-5',
    label: 'Beam 5',
    points: [
      [0.7, 68.9],
      [6.0, 62.9],
      [15.9, 55.6],
      [21.9, 52.7],
    ],
  },
  {
    id: 'beam-6',
    label: 'Beam 6',
    points: [
      [35.5, 92.4],
      [41.8, 97.1],
      [49.7, 97.7],
      [57.2, 90.6],
    ],
  },
  {
    id: 'beam-7',
    label: 'Beam 7',
    // Meets Beam 6 at exact shared junction (57.2, 90.6) and curves smoothly along orange table-right rim to (68.8, 74.2)
    points: [
      [57.2, 90.6],
      [63.8, 83.6],
      [68.8, 74.2],
    ],
  },
  {
    id: 'beam-8',
    label: 'Beam 8',
    points: [
      [88.4, 56.2],
      [93.3, 60.3],
      [96.8, 64.2],
      [99.9, 69.0],
    ],
  },
];

/**
 * Converts an ordered sequence of points into a smooth Catmull-Rom cubic Bézier SVG path
 * passing exactly through Start -> every Curve point -> End.
 */
export function catmullRomToSvgPath(pts: Array<readonly [number, number]>, tension = 0.5): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0]![0]} ${pts[0]![1]}`;
  if (pts.length === 2) return `M ${pts[0]![0]} ${pts[0]![1]} L ${pts[1]![0]} ${pts[1]![1]}`;

  let d = `M ${pts[0]![0]} ${pts[0]![1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!;

    const cp1x = p1[0] + ((p2[0] - p0[0]) / 6) * tension * 2;
    const cp1y = p1[1] + ((p2[1] - p0[1]) / 6) * tension * 2;
    const cp2x = p2[0] - ((p3[0] - p1[0]) / 6) * tension * 2;
    const cp2y = p2[1] - ((p3[1] - p1[1]) / 6) * tension * 2;

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
  }
  return d;
}

/**
 * 4-point projective homography solver mapping (0,0)-(w,h) to arbitrary screen quad (TL, TR, BR, BL)
 * returning CSS matrix3d(...) with native transformed hover/click hit-testing.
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

  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [sx, sy] = src[i]!;
    const [dx, dy] = dst[i]!;
    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy, dx]);
    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy, dy]);
  }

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
  const vals = [a, d, 0, g, b, e, 0, hh, 0, 0, 1, 0, c, f, 0, 1].map((v) =>
    Number.isFinite(v) ? Number(v.toFixed(8)) : 0,
  );
  return `matrix3d(${vals.join(',')})`;
}

function fmtCompactTok(n: number | null): string {
  if (n === null) return '—';
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

export const WarRoomV2: React.FC<WarRoomV2Props> = ({
  run,
  liveEvent,
  onNavigateTab,
  onOpenEvidence,
  onPauseRun,
  onResumeRun,
  onStopRun,
  onOpenRerunConfirm,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const lastFocusedRef = useRef<HTMLButtonElement | null>(null);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 1140, h: 641 });
  const [hovered, setHovered] = useState<{ group: WarRoomGroupRuntimeState; x: number; y: number } | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [highContrast, setHighContrast] = useState(false);
  const [beamMode, setBeamMode] = useState<'pulse' | 'steady' | 'off'>('pulse');
  const [showHelp, setShowHelp] = useState(false);

  const pulsesEnabled = beamMode !== 'off';
  const animatePulse = beamMode === 'pulse';

  // Exact 16:9 letterboxed stage sizing inside available War Room area (ZERO stretch/crop at ANY aspect ratio!)
  useEffect(() => {
    const wrap = wrapperRef.current;
    if (!wrap) return;
    const update = () => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const fitW = Math.floor(Math.min(rect.width, rect.height * (16 / 9)));
        const fitH = Math.floor(fitW * (9 / 16));
        setStageSize({ w: fitW, h: fitH });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(wrap);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  // Build canonical 18 groups covering all 49 real registry bots (shared with Old/Classic War Room!)
  const groups = useMemo(() => buildWarRoom18GroupStates(run), [run]);
  const selectedGroup = useMemo(
    () => (selectedGroupId ? groups.find((g) => g.spec.id === selectedGroupId) ?? null : null),
    [groups, selectedGroupId],
  );
  const totalReachableBots = useMemo(() => groups.reduce((s, g) => s + g.bots.length, 0), [groups]);
  const activeGroupsCount = useMemo(() => groups.filter((g) => g.active).length, [groups]);

  // Exact 3D homography transforms for Menu, Centre, Right screens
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

  // Canonical single-source-of-truth metrics (matches Engagements, Classic War Room & Report identically)
  const confirmedFindings: Finding[] = useMemo(() => {
    if (!run) return [];
    const confIds = new Set(run.coordinator_report?.confirmed_finding_ids ?? []);
    return dedupeConfirmedFindings((run.findings ?? []).filter((f) => confIds.has(f.id) && f.severity !== 'info'));
  }, [run]);

  const canonicalCounts = useMemo(() => computeCanonicalRunCounts(run), [run]);
  const blockedCount = canonicalCounts.blocked;
  const exposure = useMemo(() => computeCanonicalExposureBreakdown(confirmedFindings), [confirmedFindings]);
  const derivedVerdictObj = useMemo(() => deriveCanonicalVerdictAndRating(run), [run]);
  const fraudRating = derivedVerdictObj.fraud_rating;
  const fraudRatingShort = useMemo(() => {
    if (fraudRating === 'HIGH_CONFIRMED_EXPOSURE') return 'HIGH CONFIRMED';
    if (fraudRating === 'HIGH_SUSPECTED_ESCALATE') return 'SUSPECTED ESC.';
    if (fraudRating === 'ELEVATED_FS_MISSTATEMENT') return 'ELEVATED FS';
    if (fraudRating === 'HIGH_OPPORTUNITY') return 'HIGH OPP.';
    if (fraudRating === 'MEDIUM_UNKNOWN') return 'MEDIUM';
    return fraudRating.replace(/_/g, ' ');
  }, [fraudRating]);
  const signOffGate = useMemo(() => computeSignOffGate(run), [run]);
  const pinnedIdentity = useMemo(() => extractPinnedRunIdentity(run), [run]);

  const fsErrorsCount = confirmedFindings.filter((f) => f.finding_type === 'fs_error').length;
  const hallucinationsAccepted = run?.score_report?.hallucinations_accepted ?? 0;
  const verdict = run ? derivedVerdictObj.verdict : 'NO RUN';
  void pinnedIdentity;
  const isLiveRunning =
    run?.status === 'running' || run?.status === 'awaiting_human_escalation' || run?.status === 'paused';
  const isRecordedRun = Boolean(run && !isLiveRunning);
  const totalJobs = run?.jobs?.length ?? 0;
  const approvedJobs = (run?.jobs ?? []).filter((j) => j.status === 'approved').length;
  const progressPct = totalJobs > 0 ? Math.round((approvedJobs / totalJobs) * 100) : 0;

  // Sanitise historical final-pack log line so it NEVER contradicts current derived fraud rating (§7)
  const recentMessages = useMemo(() => {
    if (!run) return [];
    return [...(run.messages ?? [])]
      .slice(-4)
      .reverse()
      .map((m) => {
        const hasStaleRating = /Fraud:\s*(LOW|MEDIUM|HIGH)/i.test(m.headline);
        if (hasStaleRating) {
          return {
            ...m,
            headline: `[Derived] Final Pack Ready — Verdict: ${verdict} | FS Errors: ${fsErrorsCount} | Fraud: ${fraudRatingShort}`,
          };
        }
        return m;
      });
  }, [run, verdict, fsErrorsCount, fraudRatingShort]);

  const screenGlass = highContrast
    ? 'bg-[#030816]/95 border-amber-400/70'
    : 'bg-[#040a1a]/78 border-amber-400/35 backdrop-blur-sm';

  const polyPoints = (p: {
    tl: readonly [number, number];
    bl: readonly [number, number];
    br: readonly [number, number];
    tr: readonly [number, number];
  }) => `${p.tl[0]},${p.tl[1]} ${p.bl[0]},${p.bl[1]} ${p.br[0]},${p.br[1]} ${p.tr[0]},${p.tr[1]}`;

  const computeClampedHoverPos = (el: HTMLElement): { x: number; y: number } => {
    const r = el.getBoundingClientRect();
    const cardW = 336;
    const cardH = 310;
    const x = Math.min(window.innerWidth - cardW - 12, Math.max(12, r.left + r.width / 2 - cardW / 2));
    const preferTop = r.top - cardH - 12;
    const y = preferTop >= 12 ? preferTop : Math.min(window.innerHeight - cardH - 12, r.bottom + 12);
    return { x, y };
  };

  const handleCloseDrillDown = () => {
    setSelectedGroupId(null);
    setTimeout(() => lastFocusedRef.current?.focus(), 0);
  };

  return (
    <div className="relative w-full bg-[#020612] overflow-x-hidden select-none">
      {/* Table Logo 3.2s In-Phase Pulse over Simon's exact transform: translate(-50%,-50%) rotate(0deg) scaleY(0.45) */}
      <style>{`
        @keyframes wr2LogoBreath {
          0%, 100% {
            opacity: 0.36;
            transform: translate(-50%, -50%) rotate(0deg) scaleY(0.45) scale(1.00);
            filter: brightness(0.78) drop-shadow(0 0 6px rgba(255, 160, 32, 0.35));
          }
          50% {
            opacity: 1.00;
            transform: translate(-50%, -50%) rotate(0deg) scaleY(0.45) scale(1.035);
            filter: brightness(1.48) drop-shadow(0 0 28px rgba(255, 212, 96, 1.0));
          }
        }
        .wr2-logo-breath {
          animation: wr2LogoBreath 3.2s ease-in-out infinite;
          transform-origin: center center;
        }
        .wr2-logo-steady {
          opacity: 0.85;
          transform: translate(-50%, -50%) rotate(0deg) scaleY(0.45) scale(1.01);
          filter: brightness(1.15) drop-shadow(0 0 14px rgba(255, 190, 64, 0.75));
        }
      `}</style>

      {/* =====================================================================
          DESKTOP EXACT 16:9 CONTAINED / LETTERBOXED STAGE (ZERO DISTORTION!)
         ===================================================================== */}
      <div className="hidden md:flex flex-col items-center justify-center w-full h-[calc(100vh-146px)] max-h-[calc(100vh-146px)] min-h-[380px] bg-[#020612] overflow-hidden pb-9">
        <div
          ref={wrapperRef}
          className="relative flex-1 w-full h-full flex items-center justify-center overflow-hidden min-h-0"
        >
          <div
            ref={stageRef}
            data-testid="warroom-v2-stage"
            style={{ width: `${stageSize.w}px`, height: `${stageSize.h}px` }}
            className="relative overflow-hidden shrink-0"
          >
            {/* LAYER 1: APPROVED CLEAN BACKDROP (warroombackdrop-final.webp — undistorted) */}
            <img
              src="/warroombackdrop-final.webp"
              alt="Forse War Room Backdrop"
              className={`absolute inset-0 w-full h-full object-fill transition-opacity duration-300 ${
                highContrast ? 'opacity-55 brightness-75' : 'opacity-100'
              }`}
              draggable={false}
            />

            {/* LAYER 2: 8 EXACT LIGHT BEAMS (§6) + SCREEN SURROUND BEAMS + TABLE-ONLY COMMUNICATION */}
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none z-10"
              aria-hidden="true"
            >
              <defs>
                <filter id="wr2OrangeGlow" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="0.65" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* 8 EXACT CATMULL-ROM SPLINE BEAMS — matched to screen-frame/logo pulse (soft warm gold #ffc44d, 0.26->0.98, 3.2s ease-in-out, slightly thicker than frames, ZERO white-hot core) */}
              {pulsesEnabled && (
                <g data-testid="warroom-v2-8-beams">
                  {WAR_ROOM_8_BEAMS.map((beam) => {
                    const d = catmullRomToSvgPath(beam.points, 0.5);
                    return (
                      <g key={beam.id} data-testid={beam.id}>
                        <path
                          d={d}
                          fill="none"
                          stroke="#ffc44d"
                          strokeWidth="0.52"
                          strokeOpacity="0.72"
                          strokeLinecap="round"
                          filter="url(#wr2OrangeGlow)"
                        >
                          {animatePulse && (
                            <>
                              <animate
                                attributeName="stroke-opacity"
                                values="0.26;0.98;0.26"
                                dur="3.2s"
                                keySplines="0.42 0 0.58 1; 0.42 0 0.58 1"
                                calcMode="spline"
                                repeatCount="indefinite"
                              />
                              <animate
                                attributeName="stroke-width"
                                values="0.34;0.72;0.34"
                                dur="3.2s"
                                keySplines="0.42 0 0.58 1; 0.42 0 0.58 1"
                                calcMode="spline"
                                repeatCount="indefinite"
                              />
                            </>
                          )}
                        </path>
                      </g>
                    );
                  })}
                </g>
              )}

              {/* SCREEN SURROUND LIGHT BEAMS (pulsing in exact same 3.2s phase!) */}
              {pulsesEnabled && (
                <g data-testid="warroom-v2-screen-beams">
                  {[SCREEN_POLYGONS.menu, SCREEN_POLYGONS.centre, SCREEN_POLYGONS.right].map((poly, idx) => (
                    <polygon
                      key={`scr-beam-${idx}`}
                      points={polyPoints(poly)}
                      fill="none"
                      stroke="#ffc44d"
                      strokeWidth="0.36"
                      strokeOpacity="0.72"
                      filter="url(#wr2OrangeGlow)"
                    >
                      {animatePulse && (
                        <>
                          <animate
                            attributeName="stroke-opacity"
                            values="0.26;0.98;0.26"
                            dur="3.2s"
                            keySplines="0.42 0 0.58 1; 0.42 0 0.58 1"
                            calcMode="spline"
                            repeatCount="indefinite"
                          />
                          <animate
                            attributeName="stroke-width"
                            values="0.24;0.54;0.24"
                            dur="3.2s"
                            keySplines="0.42 0 0.58 1; 0.42 0 0.58 1"
                            calcMode="spline"
                            repeatCount="indefinite"
                          />
                        </>
                      )}
                    </polygon>
                  ))}
                </g>
              )}

              {/* TABLE-ONLY COMMUNICATION ANIMATION (strictly on oval table surface, behind labels) */}
              {pulsesEnabled && (
                <g data-testid="warroom-v2-table-traffic">
                  {[
                    { d: 'M 33 74 Q 41 72 50 76', color: '#38bdf8', dur: '2.6s' },
                    { d: 'M 67 74 Q 59 72 50 76', color: '#34d399', dur: '2.9s' },
                    { d: 'M 37 82 Q 44 79 50 76', color: '#f5c542', dur: '2.4s' },
                    { d: 'M 63 82 Q 56 79 50 76', color: '#fb7185', dur: '3.1s' },
                    { d: 'M 42 69 Q 46 72 50 76', color: '#34d399', dur: '2.7s' },
                    { d: 'M 58 69 Q 54 72 50 76', color: '#f5c542', dur: '2.5s' },
                  ].map((tr, i) => (
                    <g key={`tr-${i}`}>
                      <path
                        d={tr.d}
                        fill="none"
                        stroke={tr.color}
                        strokeWidth="0.20"
                        strokeOpacity="0.45"
                        strokeDasharray="0.9 1.0"
                      />
                      <circle r="0.38" fill={tr.color} filter="url(#wr2OrangeGlow)">
                        <animateMotion dur={tr.dur} repeatCount="indefinite" path={tr.d} />
                      </circle>
                    </g>
                  ))}
                </g>
              )}
            </svg>

            {/* TABLE LOGO OVERLAY (Simon's exact values: centre 50.0%, 75.5%; width 23.5%; rendered height 19.3% after scaleY(0.45); rotate 0.0°) */}
            <div
              data-testid="warroom-v2-logo-pulse"
              style={{
                left: '50.0%',
                top: '75.5%',
                width: '23.5%',
                height: '42.8889%',
              }}
              className={`absolute pointer-events-none z-10 flex items-center justify-center ${
                animatePulse ? 'wr2-logo-breath' : 'wr2-logo-steady'
              }`}
            >
              <img
                src="/forse-logo-transparent.png"
                alt="Forse Runtime Table Logo"
                className="w-full h-full object-fill mix-blend-screen"
                draggable={false}
              />
            </div>

            {/* LAYER 5: THREE REAR SCREENS (EXACT §7 POLYGONS + 3D HOMOGRAPHY) */}
            {/* LEFT MENU SCREEN — Session items ONLY, matching normal interface left->right order */}
            <nav
              aria-label="War Room Session Menu"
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
                    sub: `${signOffGate.totalPending} pending`,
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

            {/* CENTRE BIG SCREEN — Live Task & Decision Stream (cylindrical curve) */}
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
                    {run?.engagement?.name || 'War Room'} · v{run?.project_version ?? 1}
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
                  <span className="text-slate-200" title={formatCostTooltip(run?.options?.modelOverride)}>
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

              <div className="my-1.5 space-y-1">
                <div className="flex items-center justify-between font-mono text-[9px] text-slate-300 gap-2">
                  <span className="truncate">
                    Step: <strong className="text-cyan-300">{run?.current_layer?.replace(/_/g, ' ') || 'Standby'}</strong>
                    {run?.typology_assessment?.typology_label ? ` · ${run.typology_assessment.typology_label}` : ''}
                  </span>
                  <span className="shrink-0 text-amber-200 font-bold">
                    {approvedJobs}/{totalJobs} jobs/pairs ({progressPct}%)
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 via-cyan-400 to-emerald-400 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-1 pr-1 pb-5 text-[10px]">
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
                      <span className="font-mono text-[9px] text-cyan-300 shrink-0 font-bold">{m.from_bot}</span>
                      <span className="text-slate-200 truncate flex-1">{m.headline}</span>
                    </div>
                  ))
                ) : (
                  <div className="text-slate-400 font-mono text-[10px] py-3 text-center">
                    Open or run an engagement to stream live Team Leader, Confirmation &amp; Specialist telemetry.
                  </div>
                )}
              </div>
            </section>

            {/* RIGHT SCREEN — Verdict Spotlight (Single Source of Truth!) */}
            <section
              aria-label="Verdict Exposure and Human Gate Spotlight"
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
                  <div className="font-mono text-[8px] text-slate-400">FINDINGS / BLOCKED</div>
                  <div className="font-extrabold text-white">
                    <span className="text-emerald-300">{canonicalCounts.confirmed}</span> /{' '}
                    <span className="text-orange-300">{canonicalCounts.blocked}</span>
                  </div>
                </div>
                <div className="rounded bg-slate-950/75 border border-slate-800 p-1.5">
                  <div className="font-mono text-[8px] text-slate-400">FS ERR / HALLUC.</div>
                  <div className="font-extrabold text-white">
                    <span className="text-cyan-300">{fsErrorsCount}</span> /{' '}
                    <span className="text-emerald-300">{hallucinationsAccepted}</span>
                  </div>
                </div>
              </div>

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

            {/* LAYER 3 & 4: EXACT 18 SIMON-PLACED MONOLITHS (exact sheet sprites, mirror, width%, height%, z, per-slab label & heartbeat centres/widths/scales) */}
            {groups.map((g) => {
              const { spec } = g;
              const zIndex = 20 + spec.zOrder;
              const shadowOpacity = spec.tier === 'bottom' ? 0.85 : spec.tier === 'middle' ? 0.65 : 0.48;
              const faceRect = getEffectiveSpriteFaceRect(spec.monolithImage, spec.mirror);
              const faceW = faceRect.x1 - faceRect.x0;
              const faceCenterX = Number(((faceRect.x0 + faceRect.x1) / 2).toFixed(2));
              const labelW = Number(Math.min(faceW - 6, Math.max(faceW * 0.78, (spec.labelWidthPct / 100) * faceW * 1.15)).toFixed(2));
              const hbW = Number(Math.min(faceW - 8, Math.max(faceW * 0.68, (spec.heartbeatWidthPct / 100) * faceW * 1.12)).toFixed(2));
              const slabWpx = Math.max(32, stageSize.w * (spec.widthPct / 100));
              const callsignPx = Math.min(9.5, Math.max(6.4, slabWpx * 0.165)).toFixed(1);
              const shortNamePx = Math.min(7.6, Math.max(5.4, slabWpx * 0.132)).toFixed(1);
              const statusPx = Math.min(6.8, Math.max(4.9, slabWpx * 0.115)).toFixed(1);
              const tokPx = Math.min(6.2, Math.max(4.7, slabWpx * 0.105)).toFixed(1);
              const hbHeightPx = Math.round(Math.min(15, Math.max(9, slabWpx * 0.27)) * (spec.heartbeatHeightScalePct / 100));
              const clampedLabelY = Math.min(40, Math.max(faceRect.y0 + 13, spec.labelCenterY));
              const clampedHbY = Math.min(faceRect.y1 - 15, Math.max(54, spec.heartbeatCenterY));
              return (
                <button
                  key={spec.id}
                  type="button"
                  data-testid={`monolith-group-${spec.index}`}
                  data-callsign={spec.callsign}
                  data-sprite={spec.sheetSpriteLabel}
                  data-mirror={spec.mirror ? 'yes' : 'no'}
                  data-tier={spec.tier}
                  data-status={g.status}
                  data-face-center-x={faceCenterX}
                  aria-label={`${spec.callsign} ${spec.name} — ${g.status}, ${g.bots.length} registry bots`}
                  onMouseEnter={(e) => setHovered({ group: g, ...computeClampedHoverPos(e.currentTarget) })}
                  onMouseLeave={() => setHovered((cur) => (cur?.group.spec.id === spec.id ? null : cur))}
                  onFocus={(e) => setHovered({ group: g, ...computeClampedHoverPos(e.currentTarget) })}
                  onBlur={() => setHovered((cur) => (cur?.group.spec.id === spec.id ? null : cur))}
                  onClick={(e) => {
                    lastFocusedRef.current = e.currentTarget;
                    setHovered(null);
                    setSelectedGroupId(spec.id);
                  }}
                  style={{
                    left: `${spec.xPct}%`,
                    top: `${spec.yPct}%`,
                    width: `${spec.widthPct}%`,
                    height: `${spec.heightPct}%`,
                    zIndex,
                    transform: `translate(-50%, -50%) rotate(${spec.rotateDeg}deg)`,
                    filter: g.active ? undefined : 'brightness(0.66) saturate(0.72)',
                  }}
                  className={`absolute bg-transparent border-0 p-0 cursor-pointer focus:outline-none group ${
                    g.active ? 'opacity-100' : 'opacity-76 hover:opacity-100'
                  }`}
                >
                  {/* Soft contact shadow / warm reflected floor glow under base (NOT a foot/plinth) */}
                  <div
                    aria-hidden="true"
                    style={{
                      opacity: shadowOpacity,
                      background:
                        'radial-gradient(ellipse at center, rgba(0,0,0,0.92) 0%, rgba(255,165,45,0.22) 55%, rgba(0,0,0,0) 78%)',
                    }}
                    className="absolute -bottom-[5%] left-[6%] right-[6%] h-[12%] rounded-full pointer-events-none blur-[2px]"
                  />

                  {/* Extracted Sheet Sprite PNG — mirrored horizontally ONLY when spec.mirror is true (never mirrors text!) */}
                  <img
                    src={spec.monolithImage}
                    alt={`${spec.name} monolith (${spec.sheetSpriteLabel})`}
                    style={spec.mirror ? { transform: 'scaleX(-1)' } : undefined}
                    className="relative w-full h-full object-fill block pointer-events-none select-none"
                    draggable={false}
                  />

                  {/* PER-SPRITE FRONT-FACE ANCHORED LABEL BLOCK (dead-centre inside visible black front face, slab-scaled font) */}
                  <div
                    data-testid={`monolith-label-${spec.callsign}`}
                    style={{
                      left: `${faceCenterX}%`,
                      top: `${clampedLabelY}%`,
                      width: `${labelW}%`,
                      transform: `translate(-50%, -50%) scale(${spec.labelTextScalePct / 100})`,
                    }}
                    className="absolute flex flex-col items-center justify-center text-center pointer-events-none overflow-hidden px-0.5"
                  >
                    <span
                      style={{ fontSize: `${callsignPx}px` }}
                      className={`font-mono font-black tracking-wide leading-none ${
                        g.status === 'FRAUD'
                          ? 'text-rose-300'
                          : g.status === 'IDLE'
                            ? 'text-slate-400'
                            : 'text-amber-300'
                      }`}
                    >
                      {spec.callsign}
                    </span>
                    <span
                      style={{ fontSize: `${shortNamePx}px` }}
                      className="font-bold text-slate-100 leading-[1.06] whitespace-pre-line line-clamp-2 mt-0.5 w-full"
                    >
                      {spec.shortName}
                    </span>
                  </div>

                  {/* PER-SPRITE FRONT-FACE ANCHORED HEARTBEAT + STATUS + TOKENS BLOCK */}
                  <div
                    data-testid={`monolith-hb-${spec.callsign}`}
                    style={{
                      left: `${faceCenterX}%`,
                      top: `${clampedHbY}%`,
                      width: `${hbW}%`,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className="absolute flex flex-col items-center justify-center text-center pointer-events-none overflow-hidden px-0.5"
                  >
                    <div className="w-full" style={{ height: `${hbHeightPx}px` }}>
                      <GroupHeartbeatSvg
                        state={g.heartbeatState}
                        status={g.status}
                        tokensPerSec={g.tokensPerSec}
                        animate={animatePulse}
                        className="w-full h-full"
                      />
                    </div>
                    <span
                      style={{ fontSize: `${statusPx}px` }}
                      className={`font-mono font-extrabold tracking-tighter leading-none mt-0.5 truncate max-w-full ${
                        g.status === 'FRAUD'
                          ? 'text-rose-400'
                          : g.status === 'BLOCKED' || g.status === 'REJECTED'
                            ? 'text-orange-300'
                            : g.status === 'CONFIRMED' || g.status === 'DONE'
                              ? 'text-emerald-300'
                              : g.status === 'RUNNING'
                                ? 'text-amber-300'
                                : 'text-slate-400'
                      }`}
                    >
                      {g.status}
                    </span>
                    <span
                      style={{ fontSize: `${tokPx}px` }}
                      className="font-mono text-cyan-200/90 leading-none truncate w-full mt-0.5"
                    >
                      {fmtCompactTok(g.totalTokens)}
                      {g.toolCalls !== null ? `·${g.toolCalls}c` : ''}
                    </span>
                  </div>
                </button>
              );
            })}

            {showHelp && (
              <div className="absolute right-3 bottom-12 z-50 w-80 rounded-xl border-2 border-amber-400 bg-[#050c1f] p-3 text-[11px] text-slate-200 shadow-2xl space-y-1.5">
                <div className="flex items-center justify-between font-bold text-amber-200">
                  <span>Live War Room ({FORSE_APP_VERSION})</span>
                  <button type="button" onClick={() => setShowHelp(false)} className="text-slate-400 hover:text-white">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-slate-300">
                  18 grouped monoliths map all {totalReachableBots} real registry bots. Hover or Tab-focus any monolith for full bot list; click to open Evidence &amp; Health drill-down. Press{' '}
                  <kbd className="px-1 rounded bg-slate-800">Esc</kbd> to close.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* BOTTOM UTILITY BAR (Engagements, Tools, Settings, Counts, Contrast, Pulse, Help) */}
        <footer className="fixed left-3 right-3 bottom-1.5 z-40 rounded-xl border border-amber-400/35 bg-[#040a1a]/95 backdrop-blur-md px-2.5 py-1 flex flex-wrap items-center justify-between gap-2 text-[10px] shadow-[0_6px_24px_rgba(0,0,0,0.85)]">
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
              data-testid="warroom-v2-group-count"
              className="inline-flex items-center gap-1 rounded bg-slate-950/90 border border-slate-700 px-2 py-0.5 text-cyan-200"
            >
              <Layers className="w-3 h-3 text-amber-300" />
              Groups: <strong>{groups.length}</strong> ({activeGroupsCount} active) · Registry bots:{' '}
              <strong>{totalReachableBots}</strong>
            </span>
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
              onClick={() =>
                setBeamMode((m) => (m === 'pulse' ? 'steady' : m === 'steady' ? 'off' : 'pulse'))
              }
              className="rounded border border-slate-700 bg-slate-950/85 px-1.5 py-0.5 text-slate-300 hover:text-white"
            >
              Beams: {beamMode === 'pulse' ? 'ON (Pulse)' : beamMode === 'steady' ? 'Steady' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => setShowHelp((v) => !v)}
              aria-label="War Room help"
              className="rounded border border-slate-700 bg-slate-950/85 px-1.5 py-0.5 text-slate-300 hover:text-white"
            >
              <HelpCircle className="w-3 h-3 inline" />
            </button>
          </div>
        </footer>
      </div>

      {/* =====================================================================
          MOBILE / NARROW RESPONSIVE FALLBACK (< 768px — ZERO horizontal overflow)
         ===================================================================== */}
      <div className="md:hidden p-3 space-y-3 text-xs">
        <div className="relative rounded-xl overflow-hidden border border-amber-400/40">
          <img
            src="/warroombackdrop-final.webp"
            alt="War Room Backdrop"
            className="w-full aspect-[16/9] object-contain bg-[#020612]"
          />
          <div className="p-2.5 bg-[#050c1f] border-t border-slate-800 flex items-center justify-between">
            <div>
              <div className="font-extrabold text-amber-200">
                {run?.engagement?.name || 'War Room'} · v{run?.project_version ?? 1}
              </div>
              <div className="font-mono text-[10px] text-cyan-300">
                {verdict} · {fraudRatingShort} · €{Math.round(exposure.headline_eur).toLocaleString('en-US')}
              </div>
            </div>
            <span className="font-mono text-[9.5px] text-amber-300">
              {approvedJobs}/{totalJobs} jobs/pairs
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'fs_fraud', label: 'FS & Fraud' },
              { id: 'bot_brain_scan', label: 'Brain Scan' },
              { id: 'diagrams', label: 'Diagrams' },
              { id: 'evidence', label: 'Evidence' },
              { id: 'decisions', label: `Decisions (${signOffGate.totalPending})` },
              { id: 'report_signoff', label: 'Report' },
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
            18 Bot Groups ({activeGroupsCount} active · {totalReachableBots} registry bots)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {groups.map((g) => (
              <button
                key={g.spec.id}
                type="button"
                onClick={() => setSelectedGroupId(g.spec.id)}
                className={`rounded-lg border border-slate-800 bg-slate-900/90 p-2 text-left ${
                  g.active ? 'opacity-100' : 'opacity-55'
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span className="font-black text-amber-200">{g.spec.callsign}</span>
                  <span className="text-[9px] text-slate-300">{g.status}</span>
                </div>
                <div className="text-[10.5px] font-bold text-white truncate">{g.spec.name}</div>
                <GroupHeartbeatSvg
                  state={g.heartbeatState}
                  status={g.status}
                  tokensPerSec={g.tokensPerSec}
                  animate={pulsesEnabled}
                  className="w-full h-3.5 my-0.5"
                />
                <div className="font-mono text-[9px] text-cyan-300">
                  {fmtCompactTok(g.totalTokens)} tok · {g.bots.length} bot(s)
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* LAYER 8: SOLID OPAQUE HOVER OVERLAY + CLICK DRILL-DOWN MODAL */}
      {hovered && !selectedGroup && (
        <GroupHoverCard group={hovered.group} style={{ left: hovered.x, top: hovered.y }} />
      )}
      {selectedGroup && (
        <GroupDrillDownModal
          group={selectedGroup}
          isRecordedRun={isRecordedRun}
          onClose={handleCloseDrillDown}
          onOpenEvidence={(ref) => {
            setSelectedGroupId(null);
            onOpenEvidence(ref);
          }}
        />
      )}
    </div>
  );
};
