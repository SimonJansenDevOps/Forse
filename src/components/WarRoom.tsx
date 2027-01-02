import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertOctagon, CheckCircle2, ExternalLink, Pause, Play, Square, X } from 'lucide-react';
import type { BotRoleId, Finding, Review, RunState } from '@shared/schemas';
import {
  computeCanonicalExposureBreakdown,
  dedupeConfirmedFindings,
  deriveCanonicalFraudRating,
} from '@shared/p1Integrity';
import {
  buildWarRoom18GroupStates,
  type WarRoomGroupRuntimeState,
} from '@shared/warRoomGroups';
import { GroupDrillDownModal, GroupHeartbeatSvg, GroupHoverCard } from './BotGroupOverlays';
import { TestOnlyBlock, type TestElementsVisibilityConfig } from './TestOnlyBlock';

export interface WarRoomLiveEvent {
  seq: number;
  type: string;
  payload: any;
}

interface Props {
  run: RunState | null;
  liveEvent: WarRoomLiveEvent | null;
  testConfig?: TestElementsVisibilityConfig;
  onOpenEvidence: (ref: string) => void;
  onOpenImprover: () => void;
  onOpenFsFraud: () => void;
  onOpenVerdictInspector: () => void;
  onPauseRun: () => Promise<void>;
  onResumeRun: () => Promise<void>;
  onStopRun: () => Promise<void>;
  onResolveEscalation: (payload: {
    decided_by: string;
    choice: string;
    notes: string;
  }) => Promise<void>;
}

type SeatId =
  | 'leader'
  | 'confirmation'
  | 'improver'
  | 'je_worker'
  | 'process_worker'
  | 'cashflow_worker'
  | 'fs_health'
  | 'fraud_bot'
  | 'reviewer_1'
  | 'reviewer_2'
  | 'coordinator'
  | 'final_reviewer';

type EcgMode = 'idle' | 'thinking' | 'fraud' | 'confirmed' | 'disagree';

interface SeatDef {
  id: SeatId;
  name: string;
  tag: string;
  color: string;
  glow: string;
  bg: string;
  x: number;
  y: number;
  roles: BotRoleId[];
  defaultActivity: string;
}

const SEATS: SeatDef[] = [
  {
    id: 'leader',
    name: 'Team Leader',
    tag: 'PLANNER',
    color: '#f5c542',
    glow: 'rgba(245, 197, 66, 0.55)',
    bg: 'rgba(245, 197, 66, 0.14)',
    x: 0.50,
    y: 0.115,
    roles: ['team_leader'],
    defaultActivity: 'Standing by at head of table',
  },
  {
    id: 'improver',
    name: 'Self-Improver',
    tag: 'IMPROVER',
    color: '#ec4899',
    glow: 'rgba(236, 72, 153, 0.52)',
    bg: 'rgba(236, 72, 153, 0.14)',
    x: 0.275,
    y: 0.13,
    roles: ['improver_bot'],
    defaultActivity: 'Watching reviewer & human feedback (6-set regression gate)',
  },
  {
    id: 'final_reviewer',
    name: 'Final Reviewer',
    tag: 'FINAL GATE',
    color: '#2dd4bf',
    glow: 'rgba(45, 212, 191, 0.55)',
    bg: 'rgba(45, 212, 191, 0.14)',
    x: 0.725,
    y: 0.13,
    roles: ['final_reviewer'],
    defaultActivity: 'Awaiting consolidated audit pack',
  },
  {
    id: 'confirmation',
    name: 'Confirmation Bot',
    tag: 'CHALLENGER',
    color: '#f59e0b',
    glow: 'rgba(245, 158, 11, 0.6)',
    bg: 'rgba(245, 158, 11, 0.16)',
    x: 0.50,
    y: 0.88,
    roles: ['confirmation_bot'],
    defaultActivity: 'Watching Team Leader decisions',
  },
  {
    id: 'je_worker',
    name: 'JE Worker',
    tag: 'WORKER',
    color: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.55)',
    bg: 'rgba(56, 189, 248, 0.14)',
    x: 0.125,
    y: 0.27,
    roles: ['je_anomaly', 'completeness', 'planning_risk', 'low_cpi_sales'],
    defaultActivity: 'Queued for 200 JE lines, Low-CPI Sales & PBC completeness',
  },
  {
    id: 'process_worker',
    name: 'Process Worker',
    tag: 'WORKER',
    color: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.55)',
    bg: 'rgba(56, 189, 248, 0.14)',
    x: 0.095,
    y: 0.51,
    roles: [
      'process_audit',
      'business_process_understanding',
      'internal_control',
      'low_cpi_purchases',
      'personnel_payroll',
      'extra_doc_evaluator',
      'diagram_builder',
    ],
    defaultActivity: 'Queued for AP, Low-CPI Purchases, Vendor Change Log & Bank correlation',
  },
  {
    id: 'cashflow_worker',
    name: 'Cash & CF Worker',
    tag: 'WORKER',
    color: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.55)',
    bg: 'rgba(56, 189, 248, 0.14)',
    x: 0.125,
    y: 0.74,
    roles: ['cash_flow', 'cash_audit', 'inventory_audit', 'consolidation', 'ma_contract'],
    defaultActivity: 'Queued for Cash Audit, Inventory/Mfg, Cash Flow, IC-001 & Contracts',
  },
  {
    id: 'reviewer_1',
    name: 'Reviewer 1',
    tag: 'CHECKER',
    color: '#10b981',
    glow: 'rgba(16, 185, 129, 0.55)',
    bg: 'rgba(16, 185, 129, 0.14)',
    x: 0.875,
    y: 0.27,
    roles: [
      'reviewer_je_anomaly',
      'reviewer_completeness',
      'reviewer_planning_risk',
      'reviewer_low_cpi_sales',
      'reviewer_cash_flow',
      'reviewer_cash_audit',
      'reviewer_inventory_audit',
      'reviewer_personnel_payroll',
      'reviewer_consolidation',
      'reviewer_ma_contract',
    ],
    defaultActivity: 'Isolated context · awaiting JE/Sales/Cash/IC claims',
  },
  {
    id: 'reviewer_2',
    name: 'Reviewer 2',
    tag: 'CHECKER',
    color: '#10b981',
    glow: 'rgba(16, 185, 129, 0.55)',
    bg: 'rgba(16, 185, 129, 0.14)',
    x: 0.905,
    y: 0.51,
    roles: [
      'reviewer_process_audit',
      'reviewer_business_process_understanding',
      'reviewer_internal_control',
      'reviewer_low_cpi_purchases',
      'reviewer_extra_doc_evaluator',
      'reviewer_diagram_builder',
    ],
    defaultActivity: 'Isolated context · awaiting P2P claims',
  },
  {
    id: 'coordinator',
    name: 'Coordinator',
    tag: 'INTEGRATOR',
    color: '#a855f7',
    glow: 'rgba(168, 85, 247, 0.55)',
    bg: 'rgba(168, 85, 247, 0.16)',
    x: 0.875,
    y: 0.74,
    roles: ['coordinator', 'risk_identifier', 'double_checker'],
    defaultActivity: 'Monitoring whole-picture state machine',
  },
  {
    id: 'fs_health',
    name: 'FS Health Bots',
    tag: 'FS + REV',
    color: '#06b6d4',
    glow: 'rgba(6, 182, 212, 0.55)',
    bg: 'rgba(6, 182, 212, 0.16)',
    x: 0.275,
    y: 0.875,
    roles: [
      'fs_math_checker',
      'fs_cast_call_checker',
      'fs_outlook_analyst',
      'reviewer_fs_math_checker',
      'reviewer_fs_cast_call_checker',
      'reviewer_fs_outlook_analyst',
    ],
    defaultActivity: 'Math cast, Cast & Call, Directors Report & 16 ratios (+ 3 paired Reviewers)',
  },
  {
    id: 'fraud_bot',
    name: 'Fraud Consideration',
    tag: 'FRAUD+REV',
    color: '#fb7185',
    glow: 'rgba(251, 113, 133, 0.55)',
    bg: 'rgba(251, 113, 133, 0.16)',
    x: 0.725,
    y: 0.875,
    roles: ['fraud_consideration', 'reviewer_fraud_consideration'],
    defaultActivity: 'Susceptibility, risk areas & financial impact tracing (+ independent Reviewer)',
  },
];

const ROLE_TO_SEAT: Record<string, SeatId> = {};
for (const s of SEATS) {
  for (const r of s.roles) ROLE_TO_SEAT[r] = s.id;
}

const BASE_LINKS: Array<[SeatId | 'table', SeatId | 'table']> = [
  ['leader', 'confirmation'],
  ['leader', 'je_worker'],
  ['leader', 'process_worker'],
  ['leader', 'cashflow_worker'],
  ['je_worker', 'table'],
  ['process_worker', 'table'],
  ['cashflow_worker', 'table'],
  ['je_worker', 'reviewer_1'],
  ['process_worker', 'reviewer_2'],
  ['cashflow_worker', 'reviewer_1'],
  ['reviewer_1', 'table'],
  ['reviewer_2', 'table'],
  ['reviewer_1', 'coordinator'],
  ['reviewer_2', 'coordinator'],
  ['coordinator', 'final_reviewer'],
  ['final_reviewer', 'leader'],
  ['improver', 'leader'],
  ['improver', 'confirmation'],
  ['leader', 'fs_health'],
  ['leader', 'fraud_bot'],
  ['fs_health', 'table'],
  ['fraud_bot', 'table'],
  ['fs_health', 'coordinator'],
  ['fraud_bot', 'coordinator'],
];

interface TrafficPulse {
  from: SeatId | 'table';
  to: SeatId | 'table';
  color: string;
  t: number;
  speed: number;
  curveSign: number;
}

interface ActiveFlightCard {
  id: string;
  findingId: string;
  from: SeatId;
  to: SeatId;
  code: string;
  title: string;
  sub: string;
  isFraud: boolean;
  verdict: 'pending' | 'confirmed' | 'rejected';
  stampLabel: string;
  createdAt: number;
  verdictAt: number | null;
  midOffset: number;
}

function sampleEcg(mode: EcgMode, phase: number): number {
  if (mode === 'idle') return Math.sin(phase * 0.4) * 0.04;
  const p = phase % 1;
  if (mode === 'confirmed') {
    return Math.sin(phase * Math.PI * 2) * 0.48 + Math.sin(phase * Math.PI * 4) * 0.14;
  }
  let y = 0;
  if (p > 0.1 && p < 0.2) y = Math.sin(((p - 0.1) / 0.1) * Math.PI) * 0.18;
  else if (p >= 0.26 && p < 0.3) y = -0.25;
  else if (p >= 0.3 && p < 0.35) y = mode === 'fraud' ? 0.98 : mode === 'disagree' ? 0.88 : 0.72;
  else if (p >= 0.35 && p < 0.4) y = mode === 'fraud' ? -0.62 : -0.35;
  else if (p >= 0.48 && p < 0.64) y = Math.sin(((p - 0.48) / 0.16) * Math.PI) * 0.26;
  if (mode === 'disagree' && p >= 0.68 && p < 0.76) {
    y += Math.sin(((p - 0.68) / 0.08) * Math.PI) * 0.62;
  }
  return y;
}

export const WarRoom: React.FC<Props> = ({
  run,
  liveEvent,
  testConfig,
  onOpenEvidence,
  onOpenImprover,
  onOpenFsFraud,
  onOpenVerdictInspector,
  onPauseRun,
  onResumeRun,
  onStopRun,
  onResolveEscalation,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const decisionFeedRef = useRef<HTMLDivElement | null>(null);
  const ecgCanvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});
  const ecgBuffersRef = useRef<Record<string, Float32Array>>({});
  const ecgPhasesRef = useRef<Record<string, number>>({});
  const pulsesRef = useRef<TrafficPulse[]>([]);
  const stageSizeRef = useRef({ w: 1200, h: 580 });
  const seatSpikeUntilRef = useRef<Record<string, { mode: EcgMode; until: number }>>({});

  const [hoveredSeat, setHoveredSeat] = useState<{ id: SeatId; x: number; y: number } | null>(null);
  const [selectedSeatId, setSelectedSeatId] = useState<SeatId | null>(null);
  const [hoveredGroup, setHoveredGroup] = useState<{ group: WarRoomGroupRuntimeState; x: number; y: number } | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const lastFocusedGroupRef = useRef<HTMLButtonElement | null>(null);
  const classicGroups = useMemo(() => buildWarRoom18GroupStates(run), [run]);
  const selectedClassicGroup = useMemo(
    () => (selectedGroupId ? classicGroups.find((g) => g.spec.id === selectedGroupId) ?? null : null),
    [classicGroups, selectedGroupId],
  );
  const classicTotalBots = useMemo(() => classicGroups.reduce((s, g) => s + g.bots.length, 0), [classicGroups]);
  const classicIsRecorded = Boolean(
    run && run.status !== 'running' && run.status !== 'awaiting_human_escalation' && run.status !== 'paused',
  );
  const [flightCards, setFlightCards] = useState<ActiveFlightCard[]>([]);
  const [expandedDecId, setExpandedDecId] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(0);

  // Neutral escalation form (NO RA claim!)
  const [escBy, setEscBy] = useState('Simon');
  const [escChoice, setEscChoice] = useState(
    'Approve Expanded Scope (Design vs Operating + 3-Way IBAN Correlation) and Resume Bots',
  );
  const [escNotes, setEscNotes] = useState('Proceed with full deterministic verification.');
  const [submittingEsc, setSubmittingEsc] = useState(false);

  for (const s of SEATS) {
    if (!ecgBuffersRef.current[s.id]) {
      ecgBuffersRef.current[s.id] = new Float32Array(110).fill(0);
      ecgPhasesRef.current[s.id] = Math.random() * 8;
    }
  }

  const lastRunIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (run?.id && run.id !== lastRunIdRef.current) {
      lastRunIdRef.current = run.id;
      pulsesRef.current = [];
      seatSpikeUntilRef.current = {};
      setFlightCards([]);
    }
  }, [run?.id]);

  const spawnPulse = (
    from: SeatId | 'table',
    to: SeatId | 'table',
    color: string,
    count = 2,
    durationMs = 1050,
  ) => {
    for (let i = 0; i < count; i++) {
      pulsesRef.current.push({
        from,
        to,
        color,
        t: -i * 0.2,
        speed: 1000 / durationMs,
        curveSign: (i % 2 === 0 ? 1 : -1) * (from === 'table' || to === 'table' ? 0.11 : 0.17),
      });
    }
  };

  useEffect(() => {
    if (!liveEvent) return;
    const { type, payload } = liveEvent;
    const now = performance.now();

    if (type === 'finding_submitted' && payload?.finding) {
      const f: Finding = payload.finding;
      const fromSeat: SeatId = ROLE_TO_SEAT[f.worker_role] ?? 'process_worker';
      const toSeat: SeatId =
        fromSeat === 'fs_health'
          ? 'coordinator'
          : fromSeat === 'fraud_bot'
            ? 'coordinator'
            : fromSeat === 'process_worker'
              ? 'reviewer_2'
              : 'reviewer_1';
      const isFraud = f.severity === 'critical' || f.severity === 'high' || !f.deterministic_backed;

      if (f.severity === 'critical' || f.severity === 'high') {
        seatSpikeUntilRef.current[fromSeat] = { mode: 'fraud', until: now + 3200 };
        spawnPulse(fromSeat, 'table', '#f43f5e', 3, 850);
      }
      spawnPulse(fromSeat, toSeat, f.deterministic_backed ? '#38bdf8' : '#f43f5e', 2, 1150);

      if (!f.deterministic_backed || f.severity === 'critical' || f.severity === 'high') {
        const card: ActiveFlightCard = {
          id: `${f.id}-${Date.now()}`,
          findingId: f.id,
          from: fromSeat,
          to: toSeat,
          code: f.evidence_refs.length > 0 ? f.evidence_refs.slice(0, 2).join(' / ') : '0 CITATIONS',
          title:
            f.rule_id === 'RULE-P2P-GHOST-VENDOR'
              ? `GHOST VENDOR €${f.amount.toLocaleString('en-US')}`
              : f.rule_id === 'RULE-P2P-HIDDEN-IBAN-DIVERSION'
                ? `HIDDEN IBAN DIVERSION €${f.amount.toLocaleString('en-US')}`
                : f.title.length > 38
                  ? `${f.title.slice(0, 37)}…`
                  : f.title,
          sub:
            f.evidence_refs.length > 0
              ? `${f.amount > 0 ? `€${f.amount.toLocaleString('en-US')} · ` : ''}${f.rule_id}`
              : 'Evidence: NONE (auto-reject gate)',
          isFraud,
          verdict: 'pending',
          stampLabel: '',
          createdAt: now,
          verdictAt: null,
          midOffset: ((f.id.charCodeAt(f.id.length - 1) % 5) - 2) * 18,
        };
        setFlightCards((prev) => [...prev.slice(-4), card]);
      }
    } else if (type === 'review_verdict' && payload?.review && payload?.finding) {
      const r: Review = payload.review;
      const f: Finding = payload.finding;
      const fromSeat: SeatId = ROLE_TO_SEAT[f.worker_role] ?? 'process_worker';
      const toSeat: SeatId = ROLE_TO_SEAT[r.reviewer_role] ?? 'reviewer_2';
      const isConfirm = r.verdict === 'confirm';

      seatSpikeUntilRef.current[toSeat] = {
        mode: isConfirm ? 'confirmed' : 'fraud',
        until: now + 2600,
      };
      if (isConfirm) {
        spawnPulse(toSeat, 'table', '#10b981', 2, 900);
        spawnPulse(toSeat, 'coordinator', '#10b981', 1, 1000);
      } else {
        spawnPulse(toSeat, fromSeat, '#f43f5e', 3, 950);
        spawnPulse(toSeat, 'improver', '#ec4899', 1, 1100);
      }

      setFlightCards((prev) => {
        const exists = prev.some((c) => c.findingId === f.id);
        if (exists) {
          return prev.map((c) =>
            c.findingId === f.id
              ? {
                  ...c,
                  verdict: isConfirm ? 'confirmed' : 'rejected',
                  stampLabel: isConfirm ? 'CONFIRMED' : 'REJECTED',
                  verdictAt: now,
                }
              : c,
          );
        }
        return prev;
      });
    } else if (type === 'message' && payload) {
      const kind = payload.kind as string;
      if (kind === 'decision') {
        if (payload.from_bot === 'team_leader') {
          spawnPulse('leader', 'confirmation', '#f5c542', 2, 900);
          spawnPulse('leader', 'table', '#f5c542', 1, 950);
        } else if (payload.from_bot === 'confirmation_bot') {
          seatSpikeUntilRef.current.confirmation = { mode: 'confirmed', until: now + 2200 };
          spawnPulse('confirmation', 'leader', '#10b981', 2, 900);
        }
      } else if (kind === 'disagreement' || kind === 'escalation') {
        seatSpikeUntilRef.current.leader = { mode: 'disagree', until: now + 2800 };
        seatSpikeUntilRef.current.confirmation = { mode: 'disagree', until: now + 2800 };
        spawnPulse('confirmation', 'leader', '#f59e0b', 3, 850);
        spawnPulse('leader', 'confirmation', '#f59e0b', 3, 850);
      } else if (kind === 'job_order') {
        spawnPulse('leader', 'je_worker', '#f5c542', 3, 900);
        spawnPulse('leader', 'process_worker', '#f5c542', 3, 1000);
        spawnPulse('leader', 'cashflow_worker', '#f5c542', 3, 1100);
        spawnPulse('leader', 'fs_health', '#06b6d4', 2, 1150);
        spawnPulse('leader', 'fraud_bot', '#fb7185', 2, 1150);
      } else if (kind === 'coordinator' || kind === 'risk' || kind === 'double_check') {
        spawnPulse('reviewer_1', 'coordinator', '#10b981', 2, 900);
        spawnPulse('reviewer_2', 'coordinator', '#10b981', 2, 900);
        spawnPulse('coordinator', 'final_reviewer', '#a855f7', 2, 950);
      } else if (kind === 'final_review') {
        seatSpikeUntilRef.current.final_reviewer = { mode: 'confirmed', until: now + 3500 };
        spawnPulse('final_reviewer', 'leader', '#10b981', 2, 950);
      }
    }
  }, [liveEvent]);

  useEffect(() => {
    if (decisionFeedRef.current) {
      decisionFeedRef.current.scrollTo({
        left: decisionFeedRef.current.scrollWidth,
        behavior: 'smooth',
      });
    }
  }, [run?.decisions.length, run?.messages.length]);

  // Single-source-of-truth seat telemetry directly from run.bot_states (derived from gemini_logs)
  const seatData = useMemo(() => {
    const map: Record<
      SeatId,
      {
        mode: EcgMode;
        statusLabel: string;
        statusColor: string;
        activity: string;
        tokensIn: number;
        tokensOut: number;
        costEur: number;
        count: number;
        model: string;
        version: string;
        findings: Finding[];
        reviews: Review[];
        evidenceRefs: string[];
        verdictSummary: string;
        verdictKind: 'ok' | 'warn' | 'rej';
      }
    > = {} as any;

    const now = performance.now();
    const isDebating =
      run?.status === 'awaiting_human_escalation' ||
      run?.bot_states?.confirmation_bot?.status === 'debating';

    for (const seat of SEATS) {
      let tokensIn = 0;
      let tokensOut = 0;
      let costEur = 0;
      let activeTask = '';
      let rawStatus = 'idle';

      for (const r of seat.roles) {
        const bs = run?.bot_states?.[r];
        if (bs) {
          tokensIn += bs.tokens.inputTokens;
          tokensOut += bs.tokens.outputTokens;
          costEur += bs.tokens.estimatedCostEur;
          if (bs.currentTask) activeTask = bs.currentTask;
          if (bs.status === 'blocked' || bs.status === 'debating') rawStatus = bs.status;
          else if (
            (bs.status === 'working' || bs.status === 'reviewing') &&
            rawStatus !== 'blocked' &&
            rawStatus !== 'debating'
          ) {
            rawStatus = bs.status;
          } else if (bs.status === 'done' && rawStatus === 'idle') {
            rawStatus = 'done';
          }
        }
      }

      const seatFindings = (run?.findings ?? []).filter((f) =>
        seat.roles.includes(f.worker_role as BotRoleId),
      );
      const seatReviews = (run?.reviews ?? []).filter((rv) => seat.roles.includes(rv.reviewer_role));
      const cfg = run?.assignments?.find((a) => a.role === seat.roles[0]);
      const model = cfg?.model ?? 'gemini-3.5-flash-lite';
      const version = cfg?.instructionVersion ?? 'v1.0';

      let mode: EcgMode = 'idle';
      const spike = seatSpikeUntilRef.current[seat.id];
      if (isDebating && (seat.id === 'leader' || seat.id === 'confirmation')) {
        mode = 'disagree';
      } else if (spike && spike.until > now) {
        mode = spike.mode;
      } else if (rawStatus === 'working' || rawStatus === 'reviewing') {
        mode = 'thinking';
      } else if (rawStatus === 'debating' || rawStatus === 'blocked') {
        mode = 'disagree';
      } else if (rawStatus === 'done') {
        if (
          (seat.id === 'process_worker' &&
            seatFindings.some(
              (f) =>
                f.rule_id === 'RULE-P2P-GHOST-VENDOR' ||
                f.rule_id === 'RULE-P2P-HIDDEN-IBAN-DIVERSION',
            )) ||
          (seat.id === 'fs_health' && (run?.fs_health_report?.fs_errors_count ?? 0) > 0) ||
          (seat.id === 'fraud_bot' &&
            deriveCanonicalFraudRating(run) === 'HIGH_CONFIRMED_EXPOSURE')
        ) {
          mode = 'fraud';
        } else if (
          [
            'reviewer_1',
            'reviewer_2',
            'final_reviewer',
            'coordinator',
            'confirmation',
            'fs_health',
            'fraud_bot',
          ].includes(seat.id)
        ) {
          mode = 'confirmed';
        }
      }

      const statusMeta: Record<EcgMode, { label: string; color: string }> = {
        idle: {
          label: rawStatus === 'done' ? 'DONE' : 'IDLE',
          color: rawStatus === 'done' ? '#34d399' : '#64748b',
        },
        thinking: { label: 'THINKING', color: '#38bdf8' },
        fraud: { label: 'FRAUD SPIKE', color: '#fb7185' },
        confirmed: { label: 'CONFIRMED', color: '#34d399' },
        disagree: { label: 'DISAGREE!', color: '#fbbf24' },
      };

      const count =
        seat.id === 'leader' || seat.id === 'confirmation'
          ? (run?.decisions.length ?? 0)
          : seat.id === 'reviewer_1' || seat.id === 'reviewer_2'
            ? seatReviews.length
            : seat.id === 'coordinator'
              ? (run?.coordinator_report?.confirmed_finding_ids.length ?? 0)
              : seat.id === 'final_reviewer'
                ? run?.final_pack
                  ? 1
                  : 0
                : seat.id === 'improver'
                  ? (run?.reviews.filter((r) => r.verdict !== 'confirm').length ?? 0)
                  : seatFindings.length;

      const evRefs = Array.from(
        new Set([
          ...seatFindings.flatMap((f) => f.evidence_refs),
          ...seatReviews.flatMap((r) => r.evidence_refs),
        ]),
      );

      let verdictSummary = 'Awaiting execution…';
      let verdictKind: 'ok' | 'warn' | 'rej' = 'ok';
      if (seat.id === 'improver') {
        verdictSummary =
          'Monitors Reviewer rejections & Human Review Gate comments. Proposes single-bot diffs gated by Immutable Guardrails + Confirmation Bot + 6-Set Champion/Challenger Regression. Click below to open Self-Improver.';
        verdictKind = 'ok';
      } else if (seat.id === 'leader' || seat.id === 'confirmation') {
        const dec01 = run?.decisions?.[0];
        if (dec01) {
          verdictSummary = `${dec01.id} (Round ${dec01.round}): Confirmation ${dec01.confirmation_verdict.toUpperCase()} — ${dec01.confirmation_reasons}`;
          verdictKind = dec01.confirmation_verdict === 'disagree' ? 'warn' : 'ok';
        }
      } else if (seat.id === 'reviewer_1' || seat.id === 'reviewer_2') {
        const conf = seatReviews.filter((r) => r.verdict === 'confirm').length;
        const rej = seatReviews.filter((r) => r.verdict !== 'confirm').length;
        verdictSummary =
          seatReviews.length > 0
            ? `Independently re-derived ${seatReviews.length} finding(s): ${conf} CONFIRMED, ${rej} REJECTED (zero worker reasoning shared).`
            : 'Isolated independent context ready.';
        verdictKind = rej > 0 ? 'rej' : 'ok';
      } else if (seat.id === 'fs_health') {
        const fsRep = run?.fs_health_report;
        verdictSummary = fsRep
          ? `FS Verdict: ${fsRep.fs_verdict.replace(/_/g, ' ')} · ${fsRep.fs_errors_count} FS error(s) found · ${fsRep.ratios.length} financial ratios computed & verified independently by 3 paired Reviewers.`
          : 'Queued for Math Accuracy, Cast & Call, Directors Report consistency & 16-ratio Outlook.';
        verdictKind = (fsRep?.fs_errors_count ?? 0) > 0 ? 'rej' : 'ok';
      } else if (seat.id === 'fraud_bot') {
        const fr = run?.fraud_consideration_report;
        const canonicalRating = deriveCanonicalFraudRating(run);
        verdictSummary = fr || run
          ? `Susceptibility: ${canonicalRating.replace(/_/g, ' ')} · Classification: ${(fr?.classification ?? run?.control_assessment?.overall_verdict ?? 'PENDING').replace(/_/g, ' ')}.`
          : 'Queued for all-info Fraud Susceptibility & Financial Impact analysis.';
        verdictKind =
          canonicalRating === 'HIGH_CONFIRMED_EXPOSURE'
            ? 'rej'
            : canonicalRating === 'HIGH_OPPORTUNITY' ||
                canonicalRating === 'MEDIUM_UNKNOWN' ||
                canonicalRating === 'ELEVATED_OPERATING_RISK'
              ? 'warn'
              : 'ok';
      } else if (seat.id === 'coordinator') {
        verdictSummary =
          run?.coordinator_report?.summary ??
          'Monitoring state machine across all 10 jobs; merges only reviewer-confirmed findings.';
      } else if (seat.id === 'final_reviewer') {
        verdictSummary =
          run?.final_pack?.executive_summary ??
          'Will audit consolidated pack against engagement brief before Human Sign-Off.';
      } else {
        const linkedRevs = (run?.reviews ?? []).filter((rv) =>
          seatFindings.some((f) => f.id === rv.finding_id),
        );
        const conf = linkedRevs.filter((r) => r.verdict === 'confirm').length;
        const rej = linkedRevs.filter((r) => r.verdict !== 'confirm').length;
        verdictSummary =
          linkedRevs.length > 0
            ? `Reviewer verdicts: ${conf} CONFIRMED${rej > 0 ? `, ${rej} AUTO-REJECTED` : ''}.`
            : 'Waiting for Team Leader job orders.';
        verdictKind = rej > 0 ? 'warn' : 'ok';
      }

      map[seat.id] = {
        mode,
        statusLabel: statusMeta[mode].label,
        statusColor: statusMeta[mode].color,
        activity: activeTask || seat.defaultActivity,
        tokensIn,
        tokensOut,
        costEur,
        count,
        model,
        version,
        findings: seatFindings,
        reviews: seatReviews,
        evidenceRefs: evRefs,
        verdictSummary,
        verdictKind,
      };
    }

    return map;
  }, [run, nowTick]);

  const seatDataRef = useRef(seatData);
  seatDataRef.current = seatData;
  const debatingRef = useRef(false);
  debatingRef.current =
    run?.status === 'awaiting_human_escalation' ||
    run?.bot_states?.confirmation_bot?.status === 'debating' ||
    (seatSpikeUntilRef.current.confirmation?.mode === 'disagree' &&
      seatSpikeUntilRef.current.confirmation.until > performance.now());

  // 60fps Traffic Canvas + 10 ECG Heartbeats
  useEffect(() => {
    const updateSize = () => {
      const stage = stageRef.current;
      const canvas = canvasRef.current;
      if (!stage || !canvas) return;
      const rect = stage.getBoundingClientRect();
      stageSizeRef.current = { w: rect.width, h: rect.height };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    updateSize();
    window.addEventListener('resize', updateSize);

    let rafId = 0;
    let last = performance.now();
    let tickAccum = 0;
    let busyPulseAccum = 0;

    const getPt = (id: SeatId | 'table') => {
      const { w, h } = stageSizeRef.current;
      if (id === 'table') return { x: w * 0.5, y: h * 0.49 };
      const s = SEATS.find((item) => item.id === id);
      return s ? { x: s.x * w, y: s.y * h } : { x: w * 0.5, y: h * 0.49 };
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      tickAccum += dt;
      busyPulseAccum += dt;

      // ITEM 7: Continuous bouncing bot <-> table pulses while any bot is busy!
      if (busyPulseAccum >= 0.42) {
        busyPulseAccum = 0;
        const activeSeats = seatDataRef.current;
        for (const seat of SEATS) {
          const info = activeSeats[seat.id];
          if (!info) continue;
          if (info.mode === 'thinking' || info.mode === 'disagree') {
            const col = info.mode === 'disagree' ? '#f59e0b' : seat.color;
            pulsesRef.current.push({
              from: seat.id,
              to: 'table',
              color: col,
              t: 0,
              speed: 1.25,
              curveSign: 0.12,
            });
            pulsesRef.current.push({
              from: 'table',
              to: seat.id,
              color: col,
              t: -0.32,
              speed: 1.25,
              curveSign: -0.12,
            });
          }
        }
        // Cap pulse array to keep silky 60fps
        if (pulsesRef.current.length > 90) {
          pulsesRef.current.splice(0, pulsesRef.current.length - 90);
        }
      }

      if (tickAccum > 0.033) {
        tickAccum = 0;
        setFlightCards((prev) => {
          if (prev.length === 0) return prev;
          const kept = prev.filter((c) => {
            if (c.verdictAt) return now - c.verdictAt < 1800;
            return now - c.createdAt < 6500;
          });
          return kept.length === prev.length ? prev : kept;
        });
        setNowTick((t) => (t + 1) % 10000);
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const { w, h } = stageSizeRef.current;
      if (ctx) {
        ctx.clearRect(0, 0, w, h);

        for (const [aId, bId] of BASE_LINKS) {
          const a = getPt(aId);
          const b = getPt(bId);
          const isDebateLine = aId === 'leader' && bId === 'confirmation';
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          if (isDebateLine && debatingRef.current) {
            const flash = 0.45 + 0.55 * Math.abs(Math.sin(now * 0.012));
            ctx.strokeStyle = `rgba(245, 158, 11, ${flash})`;
            ctx.lineWidth = 3;
            ctx.setLineDash([8, 6]);
            ctx.lineDashOffset = -(now * 0.08);
          } else {
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
            ctx.lineWidth = 1.2;
            ctx.setLineDash([]);
          }
          ctx.stroke();
        }
        ctx.setLineDash([]);

        const list = pulsesRef.current;
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i];
          p.t += dt * p.speed;
          if (p.t > 1.05) {
            list.splice(i, 1);
            continue;
          }
          if (p.t < 0) continue;

          const a = getPt(p.from);
          const b = getPt(p.to);
          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5;
          const cx = mx - (b.y - a.y) * p.curveSign;
          const cy = my + (b.x - a.x) * p.curveSign;

          const tEnd = Math.min(1, p.t);
          const tStart = Math.max(0, tEnd - 0.16);
          ctx.beginPath();
          for (let s = 0; s <= 10; s++) {
            const u = tStart + (tEnd - tStart) * (s / 10);
            const px = (1 - u) * (1 - u) * a.x + 2 * (1 - u) * u * cx + u * u * b.x;
            const py = (1 - u) * (1 - u) * a.y + 2 * (1 - u) * u * cy + u * u * b.y;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 12;
          ctx.stroke();

          const hx = (1 - tEnd) * (1 - tEnd) * a.x + 2 * (1 - tEnd) * tEnd * cx + tEnd * tEnd * b.x;
          const hy = (1 - tEnd) * (1 - tEnd) * a.y + 2 * (1 - tEnd) * tEnd * cy + tEnd * tEnd * b.y;
          ctx.beginPath();
          ctx.arc(hx, hy, 4, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }

      const currentSeats = seatDataRef.current;
      for (const seat of SEATS) {
        const ecgEl = ecgCanvasRefs.current[seat.id];
        if (!ecgEl) continue;
        const ecgCtx = ecgEl.getContext('2d');
        if (!ecgCtx) continue;

        const mode = currentSeats[seat.id]?.mode ?? 'idle';
        const speed =
          mode === 'fraud'
            ? 2.4
            : mode === 'disagree'
              ? 2.1
              : mode === 'thinking'
                ? 1.85
                : mode === 'confirmed'
                  ? 1.35
                  : 0.45;
        ecgPhasesRef.current[seat.id] += dt * speed;
        const buf = ecgBuffersRef.current[seat.id];
        for (let i = 0; i < buf.length - 1; i++) buf[i] = buf[i + 1];
        buf[buf.length - 1] = sampleEcg(mode, ecgPhasesRef.current[seat.id]);

        const ew = ecgEl.width;
        const eh = ecgEl.height;
        ecgCtx.clearRect(0, 0, ew, eh);

        ecgCtx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
        ecgCtx.lineWidth = 1;
        ecgCtx.beginPath();
        ecgCtx.moveTo(0, eh * 0.56);
        ecgCtx.lineTo(ew, eh * 0.56);
        ecgCtx.stroke();

        const strokeCol =
          mode === 'fraud'
            ? '#f43f5e'
            : mode === 'disagree'
              ? '#f59e0b'
              : mode === 'confirmed'
                ? '#10b981'
                : seat.color;

        ecgCtx.beginPath();
        for (let i = 0; i < buf.length; i++) {
          const x = (i / (buf.length - 1)) * ew;
          const y = eh * 0.56 - buf[i] * (eh * 0.42);
          if (i === 0) ecgCtx.moveTo(x, y);
          else ecgCtx.lineTo(x, y);
        }
        ecgCtx.strokeStyle = strokeCol;
        ecgCtx.lineWidth = mode === 'idle' ? 1.7 : 2.3;
        ecgCtx.shadowColor = strokeCol;
        ecgCtx.shadowBlur = mode === 'idle' ? 4 : 8;
        ecgCtx.stroke();
        ecgCtx.shadowBlur = 0;

        const lastY = eh * 0.56 - buf[buf.length - 1] * (eh * 0.42);
        ecgCtx.beginPath();
        ecgCtx.arc(ew - 2, lastY, mode === 'idle' ? 2.4 : 3.2, 0, Math.PI * 2);
        ecgCtx.fillStyle = mode === 'idle' ? seat.color : '#ffffff';
        ecgCtx.fill();
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  // Dynamic Central Oval Evidence Table driven STRICTLY by loaded run verdict, confirmed findings & separated exposure
  const confirmedIdsSet = new Set(run?.coordinator_report?.confirmed_finding_ids ?? []);
  const confirmedOnlyFindings = dedupeConfirmedFindings(
    (run?.findings ?? []).filter((f) => (confirmedIdsSet.size > 0 ? confirmedIdsSet.has(f.id) : true)),
  );
  const nonInfoConfirmed = confirmedOnlyFindings.filter(
    (f) => f.severity !== 'info' && f.rule_id !== 'RULE-IC-CONTROL-SUMMARY' && f.rule_id !== 'RULE-FRAUD-SUSCEPTIBILITY',
  );
  const exposureBreakdown = computeCanonicalExposureBreakdown(confirmedOnlyFindings);
  const liveVerdict = run?.control_assessment?.overall_verdict ?? (run?.status === 'running' ? 'RUNNING' : 'CLEAN');

  const ghostFinding = confirmedOnlyFindings.find((f) => f.rule_id === 'RULE-P2P-GHOST-VENDOR');
  const hiddenIbanFinding = confirmedOnlyFindings.find(
    (f) => f.rule_id === 'RULE-P2P-HIDDEN-IBAN-DIVERSION',
  );
  const incompleteFinding = confirmedOnlyFindings.find((f) => f.rule_id === 'RULE-INCOMPLETE-EVIDENCE');
  const sodDesignFinding = confirmedOnlyFindings.find(
    (f) => f.rule_id === 'RULE-SOD-DESIGN-VENDOR' || f.rule_id === 'RULE-SOD-DESIGN-PAY-JE',
  );
  const blockedHallucinations =
    run?.reviews.filter((r) => r.verdict === 'reject' && r.auto_rejected).length ?? 0;

  const tableMode: 'ghost' | 'hidden_iban' | 'incomplete' | 'sod_design' | 'live_findings' | 'clean' =
    hiddenIbanFinding
      ? 'hidden_iban'
      : incompleteFinding || liveVerdict === 'INCOMPLETE_ESCALATE'
        ? 'incomplete'
        : sodDesignFinding && nonInfoConfirmed.length <= 1
          ? 'sod_design'
          : ghostFinding
            ? 'ghost'
            : nonInfoConfirmed.length > 0 || (liveVerdict !== 'CLEAN' && liveVerdict !== 'RUNNING')
              ? 'live_findings'
              : 'clean';

  const tableAlertHot =
    tableMode === 'ghost' ||
    tableMode === 'hidden_iban' ||
    tableMode === 'incomplete' ||
    (tableMode === 'live_findings' && (liveVerdict === 'TRUE_FRAUD' || liveVerdict === 'OPERATING_FAILURE'));

  const tableHeadline =
    tableMode === 'hidden_iban'
      ? { label: 'TRUE FRAUD · HIDDEN IBAN', amount: `€${exposureBreakdown.fraud_eur.toLocaleString('en-US')}`, ref: 'AP-058' }
      : tableMode === 'incomplete'
        ? { label: 'INCOMPLETE PBC — ESCALATED', amount: '07 + 09 MISSING', ref: 'PBC-COMPLETENESS' }
        : tableMode === 'sod_design'
          ? { label: 'SoD DESIGN DEFICIENCY', amount: 'NO FRAUD', ref: '05_Process_Descriptions_P2P_O2C.pdf' }
          : tableMode === 'ghost'
            ? { label: `${liveVerdict.replace(/_/g, ' ')} · GHOST VENDOR`, amount: exposureBreakdown.breakdown_label, ref: 'AP-067' }
            : tableMode === 'live_findings'
              ? {
                  label: `${liveVerdict.replace(/_/g, ' ')} · ${nonInfoConfirmed.length} EXCEPTION${nonInfoConfirmed.length === 1 ? '' : 'S'}`,
                  amount: exposureBreakdown.breakdown_label,
                  ref: nonInfoConfirmed[0]?.evidence_refs?.[0] ?? 'PBC-COMPLETENESS',
                }
              : { label: 'VERDICT: CLEAN', amount: '0 EXCEPTIONS', ref: 'PBC-COMPLETENESS' };

  const tableSteps =
    tableMode === 'hidden_iban'
      ? [
          { title: '06 Oct IBAN Swap', sub: 'CHG-2025-083 · V-1010', ref: 'CHG-2025-083', bypass: 'TEMP SWAP', isPaid: false },
          { title: '14 Oct Dir Approval', sub: 'd.verhoeven final ok', ref: 'AP-058', bypass: 'INSIDER OK', isPaid: false },
          { title: '16 Oct Paid €86,750', sub: 'NL•• •••• •••• ••4321', ref: 'EXP-2025-091', bypass: 'PERSONAL IBAN', isPaid: true },
          { title: '21 Oct Reverted', sub: 'CHG-2025-091 restored', ref: 'CHG-2025-091', bypass: 'COVER-UP', isPaid: false },
        ]
      : tableMode === 'incomplete'
        ? [
            { title: 'PBC Register Check', sub: '07 Bank & 09 Log Missing', ref: 'PBC-COMPLETENESS', bypass: 'PBC GAP', isPaid: false },
            { title: 'Unverified Scope', sub: 'Cannot test IBAN/Cash', ref: 'EMAIL-13', bypass: 'UNVERIFIED', isPaid: false },
            { title: 'Escalated to Human', sub: 'Withhold P2P clearance', ref: 'PBC-COMPLETENESS', bypass: 'ESCALATE', isPaid: true },
          ]
        : tableMode === 'sod_design'
          ? [
              { title: 'Written Process (05)', sub: 'Single-user ERP rights', ref: '05_Process_Descriptions_P2P_O2C.pdf', bypass: 'DESIGN FLAW', isPaid: false },
              { title: 'IT Role Config Email', sub: 'EMAIL-12 confirms setup', ref: 'EMAIL-12', bypass: 'NO SoD', isPaid: false },
              { title: 'Operates As Designed', sub: 'PO/GRN & IBANs match', ref: 'AP-001', bypass: null, isPaid: false },
              { title: 'No Loss Evidenced', sub: 'Design remediation only', ref: 'PBC-COMPLETENESS', bypass: null, isPaid: false },
            ]
          : tableMode === 'live_findings'
            ? nonInfoConfirmed.slice(0, 4).map((f) => ({
                title: f.rule_id.replace(/^RULE-/, '').slice(0, 22),
                sub: f.amount > 0 ? `€${f.amount.toLocaleString('en-US')} · ${f.evidence_refs?.[0] ?? ''}` : (f.evidence_refs?.[0] ?? f.finding_type),
                ref: f.evidence_refs?.[0] ?? 'PBC-COMPLETENESS',
                bypass: f.severity === 'critical' ? 'CRITICAL' : f.severity === 'high' ? 'EXCEPTION' : null,
                isPaid: f.finding_type === 'fraud_or_misstatement',
              }))
            : tableMode === 'clean'
              ? [
                  { title: 'SoD Design Proper', sub: 'Creator != Approver', ref: '05_Process_Descriptions_P2P_O2C.pdf', bypass: null, isPaid: false },
                  { title: 'Ledgers Reconciled', sub: 'TB/JE/AP/Bank clean', ref: 'AP-001', bypass: null, isPaid: false },
                  { title: 'Verdict: CLEAN', sub: '0 confirmed exceptions', ref: 'PBC-COMPLETENESS', bypass: null, isPaid: false },
                ]
              : [
                  { title: 'Vendor Created', sub: 'V-1099 · j.vermeer', ref: 'V-1099', bypass: null, isPaid: false },
                  { title: 'Same User Approves', sub: 'j.vermeer = j.vermeer', ref: 'V-1099', bypass: 'SoD BYPASS', isPaid: false },
                  { title: 'No PO / GRN', sub: 'PO: NONE · GRN: NONE', ref: 'AP-067', bypass: '3-WAY SKIP', isPaid: false },
                  { title: 'Bank Changed 3d', sub: 'CHG-2025-118 CY IBAN', ref: 'CHG-2025-118', bypass: 'IBAN SWAP 3d', isPaid: false },
                  { title: 'Paid €48,500', sub: 'AP-067 · Wire Out', ref: 'AP-067', bypass: null, isPaid: true },
                ];

  // Bottom Decision Log cards (non-truncating on click!)
  const decisionCards = useMemo(() => {
    const items: Array<{
      id: string;
      badge: string;
      badgeStyle: string;
      cardStyle: string;
      title: string;
      body: string;
      time: string;
    }> = [];

    for (const d of run?.decisions ?? []) {
      items.push({
        id: `${d.id}-leader`,
        badge: `LEADER ${d.id}`,
        badgeStyle: 'bg-amber-400/20 text-amber-300',
        cardStyle: 'border-slate-700/70 bg-slate-900/85',
        title: d.topic,
        body: d.leader_decision,
        time: new Date(d.timestamp).toLocaleTimeString(),
      });
      if (d.escalation === 'leader_revised') {
        items.push({
          id: `${d.id}-rev`,
          badge: 'CONFIRM: DISAGREE → R2 AGREE',
          badgeStyle: 'bg-amber-500/25 text-amber-300',
          cardStyle: 'border-amber-500/60 bg-amber-950/35',
          title: `Challenged R1 → Revised R${d.round}`,
          body: d.confirmation_reasons,
          time: new Date(d.timestamp).toLocaleTimeString(),
        });
      } else if (d.escalation === 'human_required' || d.escalation === 'human_resolved') {
        items.push({
          id: `${d.id}-esc`,
          badge: d.escalation === 'human_required' ? 'SPLIT x2 · HUMAN GATE' : 'HUMAN RESOLVED',
          badgeStyle: 'bg-rose-500/25 text-rose-200',
          cardStyle: 'border-rose-500/60 bg-rose-950/40',
          title: d.human_resolution
            ? `Resolved by ${d.human_resolution.decided_by}`
            : 'Bots Halted — Awaiting Human Decision',
          body: d.human_resolution ? d.human_resolution.choice : d.confirmation_reasons,
          time: new Date(d.timestamp).toLocaleTimeString(),
        });
      }
    }

    for (const m of run?.messages ?? []) {
      if (m.kind === 'review_reject' || m.kind === 'final_review' || m.kind === 'human') {
        items.push({
          id: m.id,
          badge:
            m.kind === 'review_reject'
              ? 'REVIEWER REJECT'
              : m.kind === 'human'
                ? 'HUMAN GATE'
                : 'FINAL PACK',
          badgeStyle:
            m.kind === 'review_reject'
              ? 'bg-rose-500/25 text-rose-200'
              : 'bg-emerald-500/25 text-emerald-200',
          cardStyle:
            m.kind === 'review_reject'
              ? 'border-rose-500/55 bg-rose-950/35'
              : 'border-emerald-500/55 bg-emerald-950/35',
          title: m.headline,
          body: m.body,
          time: new Date(m.timestamp).toLocaleTimeString(),
        });
      }
    }
    return items;
  }, [run?.decisions, run?.messages]);

  const latestMsg = run?.messages?.[run.messages.length - 1];
  const phaseText =
    run?.status === 'paused'
      ? 'SESSION PAUSED BY USER — Queued bot calls holding cleanly (Click Resume or Stop)'
      : run?.status === 'stopped'
        ? `SESSION STOPPED BY USER · Partial tokens (${run.totals.totalTokens.toLocaleString()}) & verified findings preserved`
        : run?.status === 'awaiting_human_escalation'
          ? 'HUMAN ESCALATION: Leader & Confirmation split twice — all bots halted'
          : run?.status === 'completed'
            ? `ENGAGEMENT SEALED by ${run.human_signoff?.auditor_name} · Verdict: ${run.control_assessment?.overall_verdict ?? 'VERIFIED'}`
            : run?.status === 'awaiting_human_signoff'
              ? `VERDICT: ${run.control_assessment?.overall_verdict.replace(/_/g, ' ') ?? 'VERIFIED'} · Hallucinations Accepted: ${run.score_report?.hallucinations_accepted ?? 0} · Ready for Human Review & Sign-Off`
              : latestMsg?.headline ?? 'War Room Ready — Select an engagement or upload files to run';

  const phaseDotColor =
    run?.status === 'stopped' ||
    run?.status === 'awaiting_human_escalation' ||
    latestMsg?.kind === 'review_reject'
      ? '#f43f5e'
      : run?.status === 'paused' || latestMsg?.kind === 'disagreement'
        ? '#f59e0b'
        : run?.status === 'completed' || run?.status === 'awaiting_human_signoff'
          ? '#10b981'
          : '#f5c542';

  const pendingEscalation = run?.decisions.find((d) => d.escalation === 'human_required');
  const selectedSeatDef = selectedSeatId ? SEATS.find((s) => s.id === selectedSeatId) : null;
  const selectedSeatInfo = selectedSeatId ? seatData[selectedSeatId] : null;
  const hoveredSeatDef = hoveredSeat ? SEATS.find((s) => s.id === hoveredSeat.id) : null;
  const hoveredSeatInfo = hoveredSeat ? seatData[hoveredSeat.id] : null;

  const handleEscSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingEsc(true);
    try {
      await onResolveEscalation({ decided_by: escBy, choice: escChoice, notes: escNotes });
    } finally {
      setSubmittingEsc(false);
    }
  };

  const nowMs = performance.now();

  return (
    <div className="flex flex-col flex-1 h-[calc(100vh-100px)] 2xl:h-[calc(100vh-64px)] min-h-[600px] overflow-hidden warroom-grid relative">
      {/* P2.3 LIVE 429 RATE-LIMIT RETRY BANNER */}
      {run?.rate_limit_notice && (
        <div className="shrink-0 z-20 px-4 py-1.5 bg-amber-950/90 border-b border-amber-400/60 text-center font-mono text-[11px] font-bold text-amber-200 animate-pulse">
          ⏳ {run.rate_limit_notice}
        </div>
      )}

      {/* §9 / P1.3 / P1.9 FAULT-INJECTION WARNING BANNER — HAZARD TEST-ONLY BLOCK */}
      {run?.fault_injection_enabled && (
        <div className="shrink-0 z-20 px-4 py-1">
          <TestOnlyBlock config={testConfig} elementKey="fault_injection_banner" label="Fault Injection Active">
            <div className="font-mono text-[10.5px] font-bold text-amber-200">
              ⚠ FAULT INJECTION ENABLED (injected in this recorded run) · Current toggle is managed in Settings &gt; Developer / Admin
            </div>
          </TestOnlyBlock>
        </div>
      )}

      {/* DEDICATED NON-OVERLAPPING TOP STATUS BAR (Live RUNNING Stream, Traffic & ECG Legend, Inspect, Pause/Stop) */}
      <div className="shrink-0 z-10 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 bg-[#060f22]/85 border-b border-amber-400/15 backdrop-blur-sm">
        <div className="flex flex-wrap items-center gap-2 text-[9.5px] font-mono text-slate-300 shrink-0" title="War Room live stream, ECG heartbeat amplitude (tokens/sec), and traffic pulse legend">
          {run?.status === 'running' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/60 px-2 py-0.5 text-emerald-200 font-bold animate-pulse">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              LIVE STREAM · RUNNING ·{' '}
              {Math.max(
                1,
                Math.round(
                  (run.totals?.totalTokens ?? 0) /
                    Math.max(1, (Date.now() - Date.parse(run.started_at || new Date().toISOString())) / 1000),
                ),
              )}{' '}
              tok/s
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400" />Assigned</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-sky-400" />Finding</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-400" />Confirmed</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" />Rejected/Fraud</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" />Disagree</span>
          <span className="hidden xl:inline-flex items-center gap-1 text-slate-400 border-l border-slate-700 pl-2">
            ECG: flat=idle · amplitude=tok/s · spike=fraud/confirm
          </span>
        </div>

        <div className="flex-1 min-w-0 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={onOpenVerdictInspector}
            className="inline-flex items-center gap-2 text-[11px] text-slate-100 hover:text-amber-200 transition max-w-full"
            title="Inspect report details and citations (read)"
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: phaseDotColor, boxShadow: `0 0 10px ${phaseDotColor}` }}
            />
            <span className="truncate font-medium">{phaseText}</span>
            <span className="hidden sm:inline-block font-mono text-[9.5px] px-1.5 py-0.5 rounded bg-cyan-400/15 border border-cyan-400/40 text-cyan-200 shrink-0">
              Inspect
            </span>
            <span className="hidden sm:inline-block font-mono text-[9.5px] px-1.5 py-0.5 rounded bg-amber-400/15 border border-amber-400/40 text-amber-300 shrink-0">
              Intervene →
            </span>
          </button>
        </div>

        {/* WAR ROOM SESSION PAUSE / RESUME / STOP CONTROLS */}
        {(run?.status === 'running' ||
          run?.status === 'paused' ||
          run?.status === 'awaiting_human_escalation') && (
          <div className="flex items-center gap-1.5 shrink-0">
            {run.status === 'running' && (
              <button
                type="button"
                onClick={() => void onPauseRun()}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/60 bg-amber-500/20 hover:bg-amber-500/35 px-2.5 py-1 text-[10.5px] font-extrabold text-amber-200 transition"
                title="Pause current War Room audit session"
              >
                <Pause className="w-3 h-3" /> Pause
              </button>
            )}
            {run.status === 'paused' && (
              <button
                type="button"
                onClick={() => void onResumeRun()}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/70 bg-emerald-500/25 hover:bg-emerald-500/40 px-2.5 py-1 text-[10.5px] font-extrabold text-emerald-200 transition"
                title="Resume paused War Room audit session"
              >
                <Play className="w-3 h-3" /> Resume
              </button>
            )}
            <button
              type="button"
              onClick={() => void onStopRun()}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/65 bg-rose-500/20 hover:bg-rose-500/35 px-2.5 py-1 text-[10.5px] font-extrabold text-rose-200 transition"
              title="Stop current War Room audit session immediately"
            >
              <Square className="w-3 h-3 fill-current" /> Stop
            </button>
          </div>
        )}
      </div>

      {/* MAIN LIVING WAR ROOM STAGE */}
      <div
        ref={stageRef}
        onClick={() => {
          setSelectedSeatId(null);
          setExpandedDecId(null);
        }}
        className="relative flex-1 min-h-0 overflow-hidden"
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none z-[2]"
        />

        {/* CENTRAL OVAL EVIDENCE TABLE */}
        <section
          className={`absolute left-1/2 top-[49%] -translate-x-1/2 -translate-y-1/2 w-[min(56vw,710px)] h-[min(42vh,300px)] rounded-full z-[4] flex flex-col items-center justify-center px-8 py-4 transition-all duration-300 ${
            tableAlertHot
              ? 'border-2 border-rose-500/75 shadow-[0_0_0_8px_rgba(35,8,20,0.65),0_0_0_9px_rgba(244,63,94,0.25),0_0_60px_rgba(244,63,94,0.25),inset_0_0_50px_rgba(244,63,94,0.12)]'
              : 'border-2 border-amber-400/35 shadow-[0_0_0_8px_rgba(7,16,36,0.65),0_0_0_9px_rgba(245,197,66,0.14),0_25px_70px_rgba(0,0,0,0.75),inset_0_0_48px_rgba(56,189,248,0.08)]'
          }`}
          style={{
            background:
              'radial-gradient(ellipse at 50% 42%, rgba(20,39,78,0.92) 0%, rgba(8,18,40,0.96) 68%, rgba(5,11,26,0.99) 100%)',
          }}
        >
          <div className="pointer-events-none absolute inset-2.5 rounded-full border border-dashed border-amber-400/15" />

          <div className="flex flex-wrap items-center justify-center gap-2 mb-2.5">
            <span className="font-mono text-[9px] font-bold tracking-[0.15em] uppercase text-amber-300/85">
              Central Evidence Table
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenEvidence(tableHeadline.ref);
              }}
              className={`font-mono flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-extrabold tracking-wider border transition ${
                tableMode === 'clean'
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                  : tableMode === 'sod_design' || tableMode === 'incomplete'
                    ? 'bg-amber-500/20 border-amber-400/65 text-amber-200'
                    : tableAlertHot
                      ? 'bg-rose-500/30 border-rose-400 text-rose-100 shadow-[0_0_20px_rgba(244,63,94,0.5)]'
                      : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
              }`}
            >
              <span>{tableHeadline.label}</span>
              <span className="opacity-90">{tableHeadline.amount}</span>
            </button>
          </div>

          <div className="flex items-center justify-center gap-1.5 w-full my-1">
            {tableSteps.map((step, idx) => (
              <React.Fragment key={step.title}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenEvidence(step.ref);
                  }}
                  className={`relative flex-1 min-w-[78px] px-2 py-2 rounded-xl border text-center transition-all duration-300 ${
                    step.bypass && tableAlertHot
                      ? 'border-rose-400 bg-rose-950/85 shadow-[0_0_16px_rgba(244,63,94,0.45)] -translate-y-0.5'
                      : step.bypass
                        ? 'border-amber-500/50 bg-amber-950/35'
                        : step.isPaid && tableAlertHot
                          ? 'border-rose-500 bg-gradient-to-br from-rose-900/90 to-rose-950/90 shadow-[0_0_18px_rgba(244,63,94,0.5)]'
                          : 'border-slate-700/60 bg-slate-900/85 hover:border-amber-400/50'
                  }`}
                >
                  {step.bypass && (
                    <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono text-[7.5px] font-extrabold tracking-wider whitespace-nowrap shadow-[0_0_8px_rgba(244,63,94,0.75)]">
                      {step.bypass}
                    </span>
                  )}
                  <div className="text-[10px] font-bold text-slate-100 leading-tight">
                    {step.title}
                  </div>
                  <div className="font-mono text-[8.5px] text-slate-400 mt-0.5 leading-tight">
                    {step.sub}
                  </div>
                </button>
                {idx < tableSteps.length - 1 && (
                  <span
                    className={`text-xs font-bold shrink-0 ${
                      tableAlertHot ? 'text-rose-400' : 'text-slate-600'
                    }`}
                  >
                    →
                  </span>
                )}
              </React.Fragment>
            ))}
          </div>

          {/* ITEM 7: CENTER WAR-ROOM LIVE PROGRESS BAR (Computed strictly from verified pairs — e.g. 19/20 = 95%) */}
          {(() => {
            const totalJobs = run?.jobs?.length ?? 0;
            const doneJobs =
              run?.jobs?.filter((j) => j.status === 'approved' || j.status === 'stopped_max_rework')
                .length ?? 0;
            const activeJob = run?.jobs?.find((j) => j.status === 'running' || j.status === 'in_review');
            const pct =
              totalJobs > 0
                ? Math.round((doneJobs / totalJobs) * 100)
                : 0;
            const barColor =
              run?.status === 'failed'
                ? 'from-rose-500 to-rose-400'
                : pct === 100
                  ? tableAlertHot
                    ? 'from-rose-500 via-amber-400 to-emerald-400'
                    : 'from-emerald-500 to-teal-400'
                  : 'from-amber-400 via-sky-400 to-cyan-300';
            return (
              <div className="w-[82%] max-w-[490px] mt-1.5 mb-1">
                <div className="flex items-center justify-between font-mono text-[8.5px] text-slate-300 mb-0.5">
                  <span className="truncate">
                    {activeJob
                      ? `ACTIVE: ${activeJob.id} ${activeJob.title}`
                      : pct === 100
                        ? `COMPLETE · 18 groups · ${classicTotalBots} bots · ${doneJobs}/${totalJobs} jobs/pairs`
                        : `PHASE: ${run?.current_layer?.replace(/_/g, ' ').toUpperCase() ?? 'READY'} · 18 groups · ${classicTotalBots} bots`}
                  </span>
                  <span className="font-bold text-amber-300 shrink-0 ml-2">
                    {doneJobs}/{totalJobs} jobs/pairs · {pct}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-900/90 border border-slate-700/70 overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${barColor} transition-all duration-500`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })()}

          {/* Dynamic Confirmed Findings / Benchmark Ticker */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 mt-2 font-mono">
            {run?.control_assessment && (
              <span className="px-2 py-0.5 rounded-md text-[9.5px] font-bold border border-amber-400/50 bg-amber-950/40 text-amber-200">
                Design: {run.control_assessment.design_effectiveness.replace(/_/g, ' ')}
              </span>
            )}
            {run?.control_assessment && (
              <span className="px-2 py-0.5 rounded-md text-[9.5px] font-bold border border-cyan-400/50 bg-cyan-950/40 text-cyan-200">
                Operating: {run.control_assessment.operating_effectiveness.replace(/_/g, ' ')}
              </span>
            )}
            {(run?.score_report?.details ?? []).map((d) => (
              <button
                key={d.error_id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (d.expected_evidence[0]) onOpenEvidence(d.expected_evidence[0]);
                }}
                className={`px-2 py-0.5 rounded-md text-[9.5px] font-bold border transition ${
                  d.caught
                    ? 'border-emerald-400/60 bg-emerald-950/60 text-emerald-300'
                    : 'border-slate-700/60 bg-slate-950/70 text-slate-400'
                }`}
              >
                {d.caught ? '✓ ' : ''}
                {d.error_id}
              </button>
            ))}
            {run && (() => {
              const confIds = new Set(run.coordinator_report?.confirmed_finding_ids ?? []);
              const confirmedFsErrs = dedupeConfirmedFindings(
                (run.findings ?? []).filter((f) => confIds.has(f.id) && f.severity !== 'info' && f.finding_type === 'fs_error'),
              ).length;
              const canonicalFsErrs = Math.max(run.fs_health_report?.fs_errors_count ?? 0, confirmedFsErrs);
              return (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenFsFraud();
                  }}
                  className={`px-2 py-0.5 rounded-md text-[9.5px] font-bold border transition ${
                    canonicalFsErrs > 0
                      ? 'border-rose-400/60 bg-rose-950/60 text-rose-200'
                      : 'border-emerald-400/60 bg-emerald-950/60 text-emerald-300'
                  }`}
                >
                  FS: {canonicalFsErrs > 0 ? `${canonicalFsErrs} Errors` : 'Clean ✓'}
                </button>
              );
            })()}
            {run && (
              (() => {
                const canonicalFraud = deriveCanonicalFraudRating(run);
                return (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenFsFraud();
                    }}
                    className={`px-2 py-0.5 rounded-md text-[9.5px] font-bold border transition ${
                      canonicalFraud === 'HIGH_CONFIRMED_EXPOSURE'
                        ? 'border-rose-400/60 bg-rose-950/60 text-rose-200'
                        : canonicalFraud === 'LOW'
                          ? 'border-emerald-400/60 bg-emerald-950/60 text-emerald-300'
                          : 'border-amber-400/60 bg-amber-950/60 text-amber-200'
                    }`}
                  >
                    Fraud: {canonicalFraud.replace(/_/g, ' ')}
                  </button>
                );
              })()
            )}
            <span className="px-2 py-0.5 rounded-md text-[9.5px] font-bold border border-cyan-400/50 bg-cyan-950/50 text-cyan-200">
              {blockedHallucinations > 0
                ? `✓ ${blockedHallucinations} Uncited Blocked · 0 Hallucinations`
                : '0 Hallucinations Accepted'}
            </span>
          </div>
        </section>

        {/* §10 CLASSIC WAR ROOM PARITY: EXACT 18 GROUPED BOT BOXES (SAME ORDER, CALLSIGNS, HOVER & DRILL-DOWN AS LIVE WAR ROOM) */}
        {(() => {
          // 18 seats arranged cleanly around the classic oval table: 6 top, 3 left, 3 right, 6 bottom
          const CLASSIC_18_RING: Array<{ x: number; y: number }> = [
            { x: 10, y: 11 }, { x: 26, y: 9 }, { x: 42, y: 8 }, { x: 58, y: 8 }, { x: 74, y: 9 }, { x: 90, y: 11 },
            { x: 8, y: 31 }, { x: 8, y: 50 }, { x: 8, y: 69 },
            { x: 92, y: 31 }, { x: 92, y: 50 }, { x: 92, y: 69 },
            { x: 10, y: 89 }, { x: 26, y: 91 }, { x: 42, y: 92 }, { x: 58, y: 92 }, { x: 74, y: 91 }, { x: 90, y: 89 },
          ];
          const calcHover = (el: HTMLElement) => {
            const r = el.getBoundingClientRect();
            const cardW = 336;
            const cardH = 310;
            const x = Math.min(window.innerWidth - cardW - 12, Math.max(12, r.left + r.width / 2 - cardW / 2));
            const preferTop = r.top - cardH - 12;
            const y = preferTop >= 12 ? preferTop : Math.min(window.innerHeight - cardH - 12, r.bottom + 12);
            return { x, y };
          };
          return classicGroups.map((g, idx) => {
            const pos = CLASSIC_18_RING[idx]!;
            const borderColor =
              g.status === 'FRAUD'
                ? '#e5484d'
                : g.status === 'BLOCKED' || g.status === 'REJECTED'
                  ? '#f97316'
                  : g.status === 'RUNNING'
                    ? '#c9a227'
                    : g.active
                      ? '#30a46c'
                      : 'rgba(201,162,39,0.28)';
            return (
              <button
                key={g.spec.id}
                type="button"
                data-testid={`classic-group-${g.spec.index}`}
                data-callsign={g.spec.callsign}
                data-status={g.status}
                aria-label={`${g.spec.callsign} ${g.spec.name} — ${g.status}, ${g.bots.length} bots`}
                style={{
                  left: `${pos.x}%`,
                  top: `${pos.y}%`,
                  borderColor,
                  backgroundColor: 'rgba(13, 27, 48, 0.86)',
                }}
                onMouseEnter={(e) => setHoveredGroup({ group: g, ...calcHover(e.currentTarget) })}
                onMouseLeave={() => setHoveredGroup((cur) => (cur?.group.spec.id === g.spec.id ? null : cur))}
                onFocus={(e) => setHoveredGroup({ group: g, ...calcHover(e.currentTarget) })}
                onBlur={() => setHoveredGroup((cur) => (cur?.group.spec.id === g.spec.id ? null : cur))}
                onClick={(e) => {
                  e.stopPropagation();
                  lastFocusedGroupRef.current = e.currentTarget;
                  setHoveredGroup(null);
                  setSelectedGroupId(g.spec.id);
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 w-[144px] px-2.5 py-1.5 rounded-[12px] border-[1.5px] backdrop-blur-md shadow-[0_10px_28px_rgba(2,6,18,0.45)] cursor-pointer z-[8] text-left transition-transform duration-150 hover:scale-105 hover:z-[15] focus:outline-none focus:ring-2 focus:ring-[#c9a227] ${
                  g.active ? 'opacity-100' : 'opacity-65'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <span className="font-mono text-[10px] font-black text-[#c9a227] shrink-0">
                    {g.spec.callsign}
                  </span>
                  <span className="text-[10px] font-bold text-[#e8eef7] truncate flex-1">
                    {g.spec.name}
                  </span>
                  <span className="font-mono text-[9px] text-[#93a4bb] shrink-0">
                    {g.bots.length}b
                  </span>
                </div>
                <div className="w-full h-[20px] rounded-[8px] bg-[#07111f]/95 border border-[#c9a227]/20 px-1 flex items-center">
                  <GroupHeartbeatSvg
                    state={g.heartbeatState}
                    status={g.status}
                    tokensPerSec={g.tokensPerSec}
                    animate={true}
                    className="w-full h-4"
                  />
                </div>
                <div className="flex items-center justify-between mt-0.5 font-mono text-[9px]">
                  <span
                    className={`font-bold uppercase ${
                      g.status === 'FRAUD'
                        ? 'text-[#e5484d]'
                        : g.status === 'BLOCKED' || g.status === 'REJECTED'
                          ? 'text-orange-300'
                          : g.status === 'RUNNING'
                            ? 'text-[#c9a227]'
                            : g.active
                              ? 'text-[#30a46c]'
                              : 'text-[#93a4bb]'
                    }`}
                  >
                    {g.status}
                  </span>
                  <span className="text-[#93a4bb]">
                    {g.totalTokens !== null ? `${g.totalTokens.toLocaleString()}t` : '—'}
                  </span>
                </div>
              </button>
            );
          });
        })()}

        {hoveredGroup && !selectedClassicGroup && (
          <GroupHoverCard group={hoveredGroup.group} style={{ left: hoveredGroup.x, top: hoveredGroup.y }} />
        )}
        {selectedClassicGroup && (
          <GroupDrillDownModal
            group={selectedClassicGroup}
            isRecordedRun={classicIsRecorded}
            onClose={() => {
              setSelectedGroupId(null);
              setTimeout(() => lastFocusedGroupRef.current?.focus(), 0);
            }}
            onOpenEvidence={(ref) => {
              setSelectedGroupId(null);
              onOpenEvidence(ref);
            }}
          />
        )}

        {/* SLIDING FINDING CARDS ACROSS THE OVAL TABLE */}
        <div className="absolute inset-0 pointer-events-none z-[12]">
          {flightCards.map((card) => {
            const fromDef = SEATS.find((s) => s.id === card.from)!;
            const toDef = SEATS.find((s) => s.id === card.to)!;
            const travelMs = 1200;
            const elapsed = Math.max(0, nowMs - card.createdAt);
            const rawU = Math.min(1, elapsed / travelMs);
            const e = rawU < 0.5 ? 4 * rawU * rawU * rawU : 1 - Math.pow(-2 * rawU + 2, 3) / 2;

            const endX = toDef.x - (toDef.x - 0.5) * 0.35;
            const endY = toDef.y + (0.49 - toDef.y) * 0.22;
            const midX = 0.5;
            const midY = 0.49 + card.midOffset / 600;
            const xPct =
              ((1 - e) * (1 - e) * fromDef.x + 2 * (1 - e) * e * midX + e * e * endX) * 100;
            const yPct =
              ((1 - e) * (1 - e) * fromDef.y + 2 * (1 - e) * e * midY + e * e * endY) * 100;

            let opacity = Math.min(1, rawU * 4);
            if (card.verdictAt) {
              const after = nowMs - card.verdictAt;
              if (after > 1400) opacity = Math.max(0, (1800 - after) / 400);
            }

            return (
              <div
                key={card.id}
                style={{ left: `${xPct}%`, top: `${yPct}%`, opacity }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 w-[232px] px-3 py-2 rounded-xl bg-[#071024]/95 border-[1.5px] backdrop-blur-md shadow-2xl ${
                  card.isFraud ? 'border-rose-500/85' : 'border-sky-400/70'
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[9px] font-extrabold tracking-wider">
                  <span className={card.isFraud ? 'text-rose-300' : 'text-sky-300'}>{card.code}</span>
                  <span className="text-slate-400">
                    {card.from === 'process_worker' ? 'P2P → REV 2' : 'WORK → REV 1'}
                  </span>
                </div>
                <div className="text-[11.5px] font-extrabold text-white mt-0.5 leading-snug">
                  {card.title}
                </div>
                <div className="font-mono text-[9.5px] text-slate-400 mt-0.5">{card.sub}</div>

                {card.verdict !== 'pending' && (
                  <div
                    className={`stamp-landed absolute top-1/2 left-1/2 px-3 py-1 rounded-md font-mono text-[13px] font-black tracking-[0.14em] uppercase border-2 ${
                      card.verdict === 'confirmed'
                        ? 'text-emerald-300 border-emerald-400 bg-emerald-950/95 shadow-[0_0_22px_rgba(16,185,129,0.7)]'
                        : 'text-rose-300 border-rose-500 bg-rose-950/95 shadow-[0_0_22px_rgba(244,63,94,0.75)]'
                    }`}
                  >
                    {card.stampLabel}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* HUMAN ESCALATION MODAL WHEN LEADER & CONFIRMATION SPLIT TWICE */}
        {run?.status === 'awaiting_human_escalation' && pendingEscalation && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 z-30 flex items-center justify-center bg-[#020612]/75 backdrop-blur-sm p-4"
          >
            <form
              onSubmit={handleEscSubmit}
              className="w-full max-w-lg rounded-2xl border-2 border-rose-500/80 bg-gradient-to-b from-[#1a0a16] to-[#071024] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.85)] space-y-3.5"
            >
              <div className="flex items-start gap-3">
                <AlertOctagon className="w-7 h-7 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <span className="px-2 py-0.5 rounded bg-rose-500 text-white font-mono text-[10px] font-bold uppercase">
                    Split Twice — All Bots Halted
                  </span>
                  <h3 className="text-base font-extrabold text-white mt-1">
                    Human Escalation Required: {pendingEscalation.topic}
                  </h3>
                  <p className="text-xs text-rose-200/90 mt-1">
                    {pendingEscalation.confirmation_reasons}
                  </p>
                </div>
              </div>
              <div className="space-y-2 text-xs">
                <input
                  value={escBy}
                  onChange={(e) => setEscBy(e.target.value)}
                  required
                  placeholder="Your name"
                  className="w-full rounded-lg border border-rose-500/40 bg-slate-950/90 px-3 py-2 text-white focus:border-amber-400 focus:outline-none"
                />
                <select
                  value={escChoice}
                  onChange={(e) => setEscChoice(e.target.value)}
                  className="w-full rounded-lg border border-rose-500/40 bg-slate-950/90 px-3 py-2 text-white focus:border-amber-400 focus:outline-none"
                >
                  <option value="Approve Expanded Scope (Design vs Operating + 3-Way IBAN Correlation) and Resume Bots">
                    Approve Leader Revised Scope + Full Correlation (Resume Bots)
                  </option>
                  <option value="Adopt Confirmation Bot Stricter Escalation Criteria & Resume Bots">
                    Adopt Confirmation Bot Stricter Criteria (Resume Bots)
                  </option>
                </select>
                <input
                  value={escNotes}
                  onChange={(e) => setEscNotes(e.target.value)}
                  placeholder="Reviewer rationale..."
                  className="w-full rounded-lg border border-rose-500/40 bg-slate-950/90 px-3 py-2 text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submittingEsc}
                  className="inline-flex items-center gap-2 rounded-xl bg-rose-500 hover:bg-rose-400 px-4 py-2 text-xs font-extrabold text-white transition"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submittingEsc ? 'Resuming Bots…' : 'Submit Human Ruling & Resume Audit Team'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* BOTTOM DECISION LOG STRIP (Generous height — zero vertical line clipping) */}
      <footer className="relative z-[16] flex items-stretch gap-3 px-4 py-2.5 bg-gradient-to-t from-[#040915]/96 to-[#071024]/90 border-t border-amber-400/20 backdrop-blur-md min-h-[124px] shrink-0">
        <div className="flex flex-col justify-center pr-3 border-r border-slate-700/40 min-w-[144px]">
          <span className="text-[11px] font-extrabold tracking-[0.1em] uppercase text-amber-300">
            Decision Log
          </span>
          <span className="text-[10px] text-slate-400 mt-1 leading-tight">
            Click any card to expand full reason
          </span>
        </div>

        <div
          ref={decisionFeedRef}
          className="flex-1 flex items-center gap-2.5 overflow-x-auto py-1"
        >
          {decisionCards.length === 0 ? (
            <div className="text-xs text-slate-500 font-mono">
              Waiting for Team Leader &amp; Confirmation Bot governance log…
            </div>
          ) : (
            decisionCards.map((c) => {
              const isOpen = expandedDecId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedDecId(isOpen ? null : c.id);
                  }}
                  className={`text-left decision-slide-in flex-none px-3 py-2 rounded-xl border flex flex-col justify-start gap-1 transition-all ${
                    isOpen ? 'w-[410px] min-h-[96px]' : 'w-[305px] h-[96px]'
                  } ${c.cardStyle}`}
                >
                  <div className="flex items-center justify-between gap-2 font-mono w-full">
                    <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded uppercase ${c.badgeStyle}`}>
                      {c.badge}
                    </span>
                    <span className="text-[9.5px] text-slate-400">{c.time}</span>
                  </div>
                  <div className="text-[11px] font-bold text-white leading-tight truncate w-full">
                    {c.title}
                  </div>
                  <div
                    className={`text-[10px] text-slate-300 leading-snug ${
                      isOpen ? '' : 'line-clamp-2'
                    }`}
                  >
                    {c.body}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </footer>

      {/* HOVER TOOLTIP */}
      {hoveredSeat && hoveredSeatDef && hoveredSeatInfo && (
        <div
          style={{
            left: Math.min(window.innerWidth - 300, Math.max(10, hoveredSeat.x + 16)),
            top: Math.min(window.innerHeight - 240, Math.max(10, hoveredSeat.y + 16)),
          }}
          className="fixed z-50 w-[288px] p-3.5 rounded-2xl bg-[#050c1c]/96 border border-amber-400/45 shadow-[0_18px_46px_rgba(0,0,0,0.82)] backdrop-blur-md pointer-events-none"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[13px] font-extrabold text-white">
              {hoveredSeatDef.name}{' '}
              <span className="font-mono text-[10px] text-amber-300">{hoveredSeatInfo.version}</span>
            </span>
            <span
              className="font-mono text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full border"
              style={{
                color: hoveredSeatInfo.statusColor,
                borderColor: hoveredSeatInfo.statusColor,
              }}
            >
              {hoveredSeatInfo.statusLabel}
            </span>
          </div>
          <div className="text-[11px] text-sky-200 bg-sky-950/50 border border-sky-400/25 rounded-lg px-2.5 py-1.5 mb-2.5 leading-snug">
            {hoveredSeatInfo.activity}
          </div>
          <div className="grid grid-cols-2 gap-1.5 font-mono">
            <div className="bg-slate-900/75 rounded-lg px-2 py-1.5">
              <div className="text-[8.5px] uppercase text-slate-400">Tokens (In / Out)</div>
              <div className="text-[11px] font-bold text-white mt-0.5">
                {hoveredSeatInfo.tokensIn.toLocaleString()} /{' '}
                {hoveredSeatInfo.tokensOut.toLocaleString()}
              </div>
            </div>
            <div className="bg-slate-900/75 rounded-lg px-2 py-1.5">
              <div className="text-[8.5px] uppercase text-slate-400">Project Cost (€)</div>
              <div className="text-[11px] font-bold text-amber-300 mt-0.5">
                €{hoveredSeatInfo.costEur.toFixed(4)}
              </div>
            </div>
            <div className="bg-slate-900/75 rounded-lg px-2 py-1.5">
              <div className="text-[8.5px] uppercase text-slate-400">Findings / Verdicts</div>
              <div className="text-[11px] font-bold text-white mt-0.5">
                {hoveredSeatInfo.count} logged
              </div>
            </div>
            <div className="bg-slate-900/75 rounded-lg px-2 py-1.5">
              <div className="text-[8.5px] uppercase text-slate-400">Model</div>
              <div className="text-[10.5px] font-bold text-emerald-300 mt-0.5 truncate">
                {hoveredSeatInfo.model}
              </div>
            </div>
          </div>
          <div className="mt-2 text-right text-[9.5px] text-amber-300">
            Click bot to inspect evidence, version &amp; verdict →
          </div>
        </div>
      )}

      {/* CLICK GLASS SIDE PANEL */}
      <aside
        onClick={(e) => e.stopPropagation()}
        className={`fixed top-[64px] right-0 bottom-[112px] w-[min(410px,92vw)] bg-[#070f22]/96 border-l border-amber-400/35 backdrop-blur-xl shadow-[-20px_0_60px_rgba(0,0,0,0.75)] z-30 flex flex-col transition-transform duration-300 ${
          selectedSeatDef ? 'translate-x-0' : 'translate-x-[105%]'
        }`}
      >
        {selectedSeatDef && selectedSeatInfo && (
          <>
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-800 bg-slate-900/70">
              <div>
                <h2 className="text-[15px] font-extrabold text-white">
                  {selectedSeatDef.name}{' '}
                  <span className="font-mono text-xs text-amber-300">
                    {selectedSeatInfo.version}
                  </span>
                </h2>
                <div className="font-mono text-[10.5px] text-amber-300 mt-0.5">
                  {selectedSeatDef.tag} · {selectedSeatInfo.model} ·{' '}
                  {(selectedSeatInfo.tokensIn + selectedSeatInfo.tokensOut).toLocaleString()} tok
                  (€{selectedSeatInfo.costEur.toFixed(4)})
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSeatId(null)}
                className="w-7 h-7 rounded-lg border border-slate-700 bg-slate-900 hover:border-amber-400 flex items-center justify-center text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div>
                <div className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-300 mb-1.5">
                  Current Live Activity
                </div>
                <div className="rounded-xl border border-sky-500/30 bg-sky-950/35 p-3 font-mono text-[11.5px] text-sky-200">
                  {selectedSeatInfo.activity}
                </div>
              </div>

              <div>
                <div className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-300 mb-1.5">
                  Reviewer / Gate Verdict
                </div>
                <div
                  className={`rounded-xl border p-3 text-xs leading-relaxed ${
                    selectedSeatInfo.verdictKind === 'rej'
                      ? 'border-rose-500/50 bg-rose-950/40 text-rose-100'
                      : selectedSeatInfo.verdictKind === 'warn'
                        ? 'border-amber-500/50 bg-amber-950/35 text-amber-100'
                        : 'border-emerald-500/45 bg-emerald-950/35 text-emerald-100'
                  }`}
                >
                  {selectedSeatInfo.verdictSummary}
                </div>
              </div>

              {selectedSeatDef.id === 'improver' && (
                <button
                  type="button"
                  onClick={onOpenImprover}
                  className="w-full rounded-xl bg-amber-400 hover:bg-amber-300 py-2 text-xs font-extrabold text-slate-950"
                >
                  Open Self-Improver &amp; 6-Set Regression Scoreboard →
                </button>
              )}

              {(selectedSeatDef.id === 'fs_health' || selectedSeatDef.id === 'fraud_bot') && (
                <button
                  type="button"
                  onClick={onOpenFsFraud}
                  className="w-full rounded-xl bg-cyan-400 hover:bg-cyan-300 py-2 text-xs font-extrabold text-slate-950"
                >
                  Open Full FS Health Checker &amp; Fraud Consideration Report →
                </button>
              )}

              {selectedSeatInfo.findings.length > 0 && (
                <div>
                  <div className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-300 mb-1.5">
                    Findings &amp; Reasoning ({selectedSeatInfo.findings.length})
                  </div>
                  <div className="space-y-2">
                    {selectedSeatInfo.findings.map((f) => {
                      const rev = run?.reviews.find((r) => r.finding_id === f.id);
                      return (
                        <div
                          key={f.id}
                          className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between font-mono text-[10px]">
                            <span className="text-sky-300 font-bold">
                              {f.id} · {f.rule_id}
                            </span>
                            <span
                              className={
                                rev?.verdict === 'confirm'
                                  ? 'text-emerald-300 font-bold'
                                  : rev?.verdict === 'reject'
                                    ? 'text-rose-400 font-bold'
                                    : 'text-slate-400'
                              }
                            >
                              {rev ? rev.verdict.toUpperCase() : 'PENDING'}
                            </span>
                          </div>
                          <div className="font-bold text-white">{f.title}</div>
                          <p className="text-slate-300 text-[11px] leading-snug">
                            {f.source_excerpt}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <div className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-300 mb-1.5">
                  Evidence References ({selectedSeatInfo.evidenceRefs.length})
                </div>
                {selectedSeatInfo.evidenceRefs.length === 0 ? (
                  <p className="text-xs text-slate-500">No source row citations logged yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedSeatInfo.evidenceRefs.map((ref) => (
                      <button
                        key={ref}
                        type="button"
                        onClick={() => onOpenEvidence(ref)}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-slate-950 hover:bg-sky-950/60 px-2.5 py-1 font-mono text-[11px] font-bold text-sky-300 transition"
                      >
                        {ref}
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </aside>
    </div>
  );
};
