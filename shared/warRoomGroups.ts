import type { BotAssignment, BotRoleId, Finding, Review, RunState } from './schemas.js';
import { createDefaultRegistry } from './registry.js';
import { dedupeConfirmedFindings } from './p1Integrity.js';

export type WarRoomTier = 'top' | 'middle' | 'bottom';
export type MonolithAngle = 'left' | 'centre' | 'right';
export type GroupStatusLabel = 'IDLE' | 'RUNNING' | 'DONE' | 'CONFIRMED' | 'REJECTED' | 'BLOCKED' | 'FRAUD';

export interface WarRoomGroupSpec {
  index: number; // 1..18
  id: string;
  name: string;
  shortName: string; // max 2 lines on monolith face
  callsign: string; // max 2 letters + 2 digits
  tier: WarRoomTier;
  col: number; // 1..6
  angle: MonolithAngle;
  xPct: number; // exact centre X % relative to backdrop
  yPct: number; // exact centre Y % relative to backdrop
  heightPct: number; // ~13% top, ~15% middle, ~17% bottom
  monolithImage: string; // /monoliths/monolith-01.png .. 18.png
  faceSkewDeg: number; // face tilt matching monolith angle
  faceRotateYDeg: number;
  roles: BotRoleId[];
  dependencyTags: string[];
}

/**
 * Deterministic 2-letter + 2-digit Callsign Registry Map for all 49 Forse roles.
 */
export const INDIVIDUAL_BOT_CALLSIGNS: Record<string, string> = {
  team_leader: 'TL01',
  confirmation_bot: 'CF02',
  coordinator: 'CO03',
  final_reviewer: 'FR04',
  improver_bot: 'SI01',
  risk_identifier: 'DC01',
  double_checker: 'DC02',
  planning_risk: 'PL01',
  reviewer_planning_risk: 'PL02',
  completeness: 'CP01',
  reviewer_completeness: 'CP02',
  extra_doc_evaluator: 'ED01',
  reviewer_extra_doc_evaluator: 'ED02',
  business_process_understanding: 'BP01',
  reviewer_business_process_understanding: 'BP02',
  diagram_builder: 'DB01',
  reviewer_diagram_builder: 'DB02',
  ma_contract: 'MC01',
  reviewer_ma_contract: 'MC02',
  process_audit: 'P201',
  reviewer_process_audit: 'P202',
  low_cpi_purchases: 'LP01',
  reviewer_low_cpi_purchases: 'LP02',
  personnel_payroll: 'PR01',
  reviewer_personnel_payroll: 'PR02',
  o2c_worker: 'O201',
  o2c_reviewer: 'O202',
  low_cpi_sales: 'LS01',
  reviewer_low_cpi_sales: 'LS02',
  inventory_audit: 'IN01',
  reviewer_inventory_audit: 'IN02',
  je_anomaly: 'JE01',
  reviewer_je_anomaly: 'JE02',
  cash_audit: 'CA01',
  reviewer_cash_audit: 'CA02',
  cash_flow: 'CF11',
  reviewer_cash_flow: 'CF12',
  consolidation: 'CN01',
  reviewer_consolidation: 'CN02',
  internal_control: 'IC01',
  reviewer_internal_control: 'IC02',
  fs_math_checker: 'FM01',
  reviewer_fs_math_checker: 'FM02',
  fs_cast_call_checker: 'FC01',
  reviewer_fs_cast_call_checker: 'FC02',
  fs_outlook_analyst: 'FO01',
  reviewer_fs_outlook_analyst: 'FO02',
  fraud_consideration: 'FD01',
  reviewer_fraud_consideration: 'FD02',
};

export function getIndividualBotCallsign(role: BotRoleId): string {
  return INDIVIDUAL_BOT_CALLSIGNS[role] ?? role.replace(/[^a-z]/gi, '').slice(0, 2).toUpperCase().padEnd(2, 'X') + '99';
}

/**
 * Exact 18 displayed bot groups in Simon's exact display order, coordinates (§5),
 * monolith assets (monolith-01..18.png), and 100% coverage of all 49 real registry bots.
 */
export const WAR_ROOM_18_GROUPS: WarRoomGroupSpec[] = [
  // TOP TIER (height 10.0% of backdrop — clears centre & right screen bottom edges completely)
  {
    index: 1,
    id: 'team_leader',
    name: 'Team Leader',
    shortName: 'Team\nLeader',
    callsign: 'TL01',
    tier: 'top',
    col: 1,
    angle: 'left',
    xPct: 29.5,
    yPct: 45.6,
    heightPct: 10.0,
    monolithImage: '/monoliths/monolith-angle-col1.png',
    faceSkewDeg: -10,
    faceRotateYDeg: 18,
    roles: ['team_leader'],
    dependencyTags: ['typology', 'materiality'],
  },
  {
    index: 2,
    id: 'decision',
    name: 'Decision',
    shortName: 'Decision',
    callsign: 'DC01',
    tier: 'top',
    col: 2,
    angle: 'left',
    xPct: 37.6,
    yPct: 44.4,
    heightPct: 10.0,
    monolithImage: '/monoliths/monolith-angle-col2.png',
    faceSkewDeg: -6,
    faceRotateYDeg: 12,
    roles: ['risk_identifier', 'double_checker'],
    dependencyTags: ['fraud', 'materiality'],
  },
  {
    index: 3,
    id: 'planning_typology',
    name: 'Planning / Typology',
    shortName: 'Planning /\nTypology',
    callsign: 'PL01',
    tier: 'top',
    col: 3,
    angle: 'centre',
    xPct: 45.8,
    yPct: 43.8,
    heightPct: 10.0,
    monolithImage: '/monoliths/monolith-angle-col3.png',
    faceSkewDeg: -1,
    faceRotateYDeg: 3,
    roles: ['planning_risk', 'reviewer_planning_risk'],
    dependencyTags: ['typology', 'materiality'],
  },
  {
    index: 4,
    id: 'completeness_evidence',
    name: 'Completeness / Evidence',
    shortName: 'Complete /\nEvidence',
    callsign: 'CP01',
    tier: 'top',
    col: 4,
    angle: 'centre',
    xPct: 54.2,
    yPct: 43.8,
    heightPct: 10.0,
    monolithImage: '/monoliths/monolith-angle-col4.png',
    faceSkewDeg: 1,
    faceRotateYDeg: -3,
    roles: ['completeness', 'reviewer_completeness', 'extra_doc_evaluator', 'reviewer_extra_doc_evaluator'],
    dependencyTags: ['typology', 'cycle:p2p'],
  },
  {
    index: 5,
    id: 'process_understanding',
    name: 'Process Understanding',
    shortName: 'Process\nUnderst.',
    callsign: 'BP01',
    tier: 'top',
    col: 5,
    angle: 'right',
    xPct: 62.4,
    yPct: 44.4,
    heightPct: 10.0,
    monolithImage: '/monoliths/monolith-angle-col5.png',
    faceSkewDeg: 6,
    faceRotateYDeg: -12,
    roles: [
      'business_process_understanding',
      'reviewer_business_process_understanding',
      'diagram_builder',
      'reviewer_diagram_builder',
      'ma_contract',
      'reviewer_ma_contract',
    ],
    dependencyTags: ['typology', 'cycle:contracts'],
  },
  {
    index: 6,
    id: 'purchase_to_pay',
    name: 'Purchase-to-Pay',
    shortName: 'Purchase\nto Pay',
    callsign: 'P201',
    tier: 'top',
    col: 6,
    angle: 'right',
    xPct: 70.5,
    yPct: 47.0,
    heightPct: 10.0,
    monolithImage: '/monoliths/monolith-angle-col6.png',
    faceSkewDeg: 10,
    faceRotateYDeg: -18,
    roles: [
      'process_audit',
      'reviewer_process_audit',
      'low_cpi_purchases',
      'reviewer_low_cpi_purchases',
      'personnel_payroll',
      'reviewer_personnel_payroll',
    ],
    dependencyTags: ['cycle:p2p', 'cycle:payroll', 'fraud'],
  },

  // MIDDLE TIER (height 11.2% of backdrop — clears top tier status lines and front tier tops)
  {
    index: 7,
    id: 'o2c_low_cpi',
    name: 'Order-to-Cash / Low-CPI',
    shortName: 'O2C /\nLow-CPI',
    callsign: 'O201',
    tier: 'middle',
    col: 1,
    angle: 'left',
    xPct: 24.8,
    yPct: 57.2,
    heightPct: 11.2,
    monolithImage: '/monoliths/monolith-angle-col1.png',
    faceSkewDeg: -10,
    faceRotateYDeg: 18,
    roles: ['o2c_worker', 'o2c_reviewer', 'low_cpi_sales', 'reviewer_low_cpi_sales'],
    dependencyTags: ['cycle:o2c', 'fraud'],
  },
  {
    index: 8,
    id: 'inventory_manufacturing',
    name: 'Inventory / Manufacturing',
    shortName: 'Inventory /\nMfg.',
    callsign: 'IN01',
    tier: 'middle',
    col: 2,
    angle: 'left',
    xPct: 34.6,
    yPct: 55.2,
    heightPct: 11.2,
    monolithImage: '/monoliths/monolith-angle-col2.png',
    faceSkewDeg: -6,
    faceRotateYDeg: 12,
    roles: ['inventory_audit', 'reviewer_inventory_audit'],
    dependencyTags: ['cycle:inventory', 'typology'],
  },
  {
    index: 9,
    id: 'journal_entries',
    name: 'Journal Entries',
    shortName: 'Journal\nEntries',
    callsign: 'JE01',
    tier: 'middle',
    col: 3,
    angle: 'centre',
    xPct: 44.8,
    yPct: 54.4,
    heightPct: 11.2,
    monolithImage: '/monoliths/monolith-angle-col3.png',
    faceSkewDeg: -1,
    faceRotateYDeg: 3,
    roles: ['je_anomaly', 'reviewer_je_anomaly'],
    dependencyTags: ['cycle:je', 'materiality'],
  },
  {
    index: 10,
    id: 'cash_bank',
    name: 'Cash / Bank',
    shortName: 'Cash /\nBank',
    callsign: 'CA01',
    tier: 'middle',
    col: 4,
    angle: 'centre',
    xPct: 55.2,
    yPct: 54.4,
    heightPct: 11.2,
    monolithImage: '/monoliths/monolith-angle-col4.png',
    faceSkewDeg: 1,
    faceRotateYDeg: -3,
    roles: ['cash_audit', 'reviewer_cash_audit', 'cash_flow', 'reviewer_cash_flow'],
    dependencyTags: ['cycle:cash', 'fraud'],
  },
  {
    index: 11,
    id: 'consolidation_intercompany',
    name: 'Consolidation / Intercompany',
    shortName: 'Consol. /\nIC',
    callsign: 'CN01',
    tier: 'middle',
    col: 5,
    angle: 'right',
    xPct: 65.4,
    yPct: 55.2,
    heightPct: 11.2,
    monolithImage: '/monoliths/monolith-angle-col5.png',
    faceSkewDeg: 6,
    faceRotateYDeg: -12,
    roles: ['consolidation', 'reviewer_consolidation'],
    dependencyTags: ['cycle:consolidation', 'materiality'],
  },
  {
    index: 12,
    id: 'internal_control',
    name: 'Internal Control',
    shortName: 'Internal\nControl',
    callsign: 'IC01',
    tier: 'middle',
    col: 6,
    angle: 'right',
    xPct: 75.2,
    yPct: 57.6,
    heightPct: 11.2,
    monolithImage: '/monoliths/monolith-angle-col6.png',
    faceSkewDeg: 10,
    faceRotateYDeg: -18,
    roles: ['internal_control', 'reviewer_internal_control'],
    dependencyTags: ['cycle:p2p', 'typology'],
  },

  // FRONT / BOTTOM TIER (height 12.2% of backdrop — seated on front rim, clears middle faces & table logo)
  {
    index: 13,
    id: 'fs_health',
    name: 'FS Health',
    shortName: 'FS\nHealth',
    callsign: 'FS01',
    tier: 'bottom',
    col: 1,
    angle: 'left',
    xPct: 22.0,
    yPct: 69.4,
    heightPct: 12.2,
    monolithImage: '/monoliths/monolith-angle-col1.png',
    faceSkewDeg: -10,
    faceRotateYDeg: 18,
    roles: [
      'fs_math_checker',
      'reviewer_fs_math_checker',
      'fs_cast_call_checker',
      'reviewer_fs_cast_call_checker',
      'fs_outlook_analyst',
      'reviewer_fs_outlook_analyst',
    ],
    dependencyTags: ['cycle:fs', 'materiality'],
  },
  {
    index: 14,
    id: 'fraud_consideration',
    name: 'Fraud Consideration',
    shortName: 'Fraud\nConsid.',
    callsign: 'FD01',
    tier: 'bottom',
    col: 2,
    angle: 'left',
    xPct: 32.8,
    yPct: 67.0,
    heightPct: 12.2,
    monolithImage: '/monoliths/monolith-angle-col2.png',
    faceSkewDeg: -6,
    faceRotateYDeg: 12,
    roles: ['fraud_consideration', 'reviewer_fraud_consideration'],
    dependencyTags: ['fraud', 'materiality'],
  },
  {
    index: 15,
    id: 'confirmation',
    name: 'Confirmation',
    shortName: 'Confirm-\nation',
    callsign: 'CF02',
    tier: 'bottom',
    col: 3,
    angle: 'centre',
    xPct: 44.0,
    yPct: 66.0,
    heightPct: 12.2,
    monolithImage: '/monoliths/monolith-angle-col3.png',
    faceSkewDeg: -1,
    faceRotateYDeg: 3,
    roles: ['confirmation_bot'],
    dependencyTags: ['typology', 'materiality'],
  },
  {
    index: 16,
    id: 'coordinator',
    name: 'Coordinator',
    shortName: 'Coordi-\nnator',
    callsign: 'CO03',
    tier: 'bottom',
    col: 4,
    angle: 'centre',
    xPct: 56.0,
    yPct: 66.0,
    heightPct: 12.2,
    monolithImage: '/monoliths/monolith-angle-col4.png',
    faceSkewDeg: 1,
    faceRotateYDeg: -3,
    roles: ['coordinator'],
    dependencyTags: ['cycle:p2p', 'cycle:fs'],
  },
  {
    index: 17,
    id: 'final_reviewer',
    name: 'Final Reviewer',
    shortName: 'Final\nReviewer',
    callsign: 'FR04',
    tier: 'bottom',
    col: 5,
    angle: 'right',
    xPct: 67.2,
    yPct: 67.0,
    heightPct: 12.2,
    monolithImage: '/monoliths/monolith-angle-col5.png',
    faceSkewDeg: 6,
    faceRotateYDeg: -12,
    roles: ['final_reviewer'],
    dependencyTags: ['fraud', 'materiality'],
  },
  {
    index: 18,
    id: 'self_improver',
    name: 'Self-Improver',
    shortName: 'Self-\nImprover',
    callsign: 'SI01',
    tier: 'bottom',
    col: 6,
    angle: 'right',
    xPct: 78.0,
    yPct: 69.6,
    heightPct: 12.2,
    monolithImage: '/monoliths/monolith-angle-col6.png',
    faceSkewDeg: 10,
    faceRotateYDeg: -18,
    roles: ['improver_bot'],
    dependencyTags: ['typology'],
  },
];

export interface IndividualBotRuntimeDetail {
  role: BotRoleId;
  callsign: string;
  name: string;
  layer: string;
  mandate: string;
  instructionVersion: string;
  model: string;
  provider: string;
  status: GroupStatusLabel;
  rawStatus: string;
  active: boolean;
  idleReason: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  totalTokens: number | null;
  costEur: number | null;
  toolCalls: number | null;
  jobsHandled: number;
  findingsHandled: number;
  confirmedCount: number;
  rejectedCount: number;
  blockedCount: number;
  pairedWith: string | null;
  isSharedReviewer: boolean;
  lastEventTime: string | null;
  evidenceRefs: string[];
  healthSummary: string;
}

export interface WarRoomGroupRuntimeState {
  spec: WarRoomGroupSpec;
  status: GroupStatusLabel;
  heartbeatState: 'flat' | 'running' | 'calm' | 'alert';
  heartbeatLabel: string;
  active: boolean;
  totalTokens: number | null;
  tokensPerSec: number;
  toolCalls: number | null;
  costEur: number | null;
  confirmedCount: number;
  rejectedCount: number;
  blockedCount: number;
  hasFraud: boolean;
  verdictContribution: string;
  bots: IndividualBotRuntimeDetail[];
  findings: Finding[];
  reviews: Review[];
}

/**
 * Verifies 100% of registry bots are covered by WAR_ROOM_18_GROUPS.
 */
export function verifyAllRegistryBotsMapped(): {
  totalRegistry: number;
  totalMapped: number;
  unmapped: BotRoleId[];
  duplicates: BotRoleId[];
} {
  const reg = createDefaultRegistry();
  const seen = new Set<BotRoleId>();
  const duplicates: BotRoleId[] = [];
  for (const g of WAR_ROOM_18_GROUPS) {
    for (const r of g.roles) {
      if (seen.has(r)) duplicates.push(r);
      seen.add(r);
    }
  }
  const unmapped = reg.map((b) => b.role).filter((r) => !seen.has(r));
  return { totalRegistry: reg.length, totalMapped: seen.size, unmapped, duplicates };
}

/**
 * Single Source of Truth builder for the 18 display groups (used identically by
 * BOTH Live War Room v2 AND Old/Classic War Room!).
 * Zero invented tokens/statuses; idle bots always shown honestly in IDLE mode.
 */
export function buildWarRoom18GroupStates(run: RunState | null): WarRoomGroupRuntimeState[] {
  const registry = createDefaultRegistry();
  const regByRole = new Map<BotRoleId, BotAssignment>(registry.map((a) => [a.role, a]));
  const bsMap = run?.bot_states ?? {};
  const jobs = run?.jobs ?? [];
  const allFindings = run?.findings ?? [];
  const allReviews = run?.reviews ?? [];
  const messages = run?.messages ?? [];
  const confirmedIds = new Set(run?.coordinator_report?.confirmed_finding_ids ?? []);
  const rejectedIds = new Set(run?.coordinator_report?.rejected_finding_ids ?? []);
  const runDurSec = Math.max(1, (run?.duration_ms ?? 10000) / 1000);

  // Detect shared reviewers across distinct worker roles in run jobs
  const reviewerWorkerPairs = new Map<string, Set<string>>();
  for (const j of jobs) {
    if (j.reviewer_role && j.worker_role) {
      if (!reviewerWorkerPairs.has(j.reviewer_role)) reviewerWorkerPairs.set(j.reviewer_role, new Set());
      reviewerWorkerPairs.get(j.reviewer_role)!.add(j.worker_role);
    }
  }

  return WAR_ROOM_18_GROUPS.map((spec) => {
    const groupRoleSet = new Set<BotRoleId>(spec.roles);
    const groupFindings = dedupeConfirmedFindings(
      allFindings.filter((f) => groupRoleSet.has(f.worker_role as BotRoleId)),
    );
    const groupReviews = allReviews.filter((r) => groupRoleSet.has(r.reviewer_role as BotRoleId));

    const bots: IndividualBotRuntimeDetail[] = spec.roles.map((role) => {
      const reg = regByRole.get(role);
      const assign = (run?.assignments ?? []).find((a) => a.role === role);
      const bs = bsMap[role];
      const roleJobs = jobs.filter((j) => j.worker_role === role || j.reviewer_role === role);
      const roleFindings = allFindings.filter((f) => f.worker_role === role);
      const roleReviews = allReviews.filter((r) => r.reviewer_role === role);
      const roleMsgs = messages.filter((m) => m.from_bot === role || m.to_bot === role);

      const hasTokenData = Boolean(bs?.tokens && (bs.tokens.totalTokens > 0 || bs.tokens.apiCalls > 0));
      const rawStatus = bs?.status ?? 'idle';
      const active = Boolean(
        run &&
          (hasTokenData ||
            rawStatus !== 'idle' ||
            roleJobs.length > 0 ||
            roleFindings.length > 0 ||
            roleReviews.length > 0),
      );

      const confirmedCount =
        roleFindings.filter((f) => confirmedIds.has(f.id) && f.severity !== 'info').length +
        roleReviews.filter((r) => r.verdict === 'confirm').length;
      const rejectedCount =
        roleFindings.filter((f) => rejectedIds.has(f.id)).length +
        roleReviews.filter((r) => r.verdict === 'reject' && !r.auto_rejected).length;
      const blockedCount = roleReviews.filter((r) => r.verdict === 'reject' && r.auto_rejected).length;
      const hasFraud = roleFindings.some(
        (f) => f.finding_type === 'fraud_or_misstatement' && confirmedIds.has(f.id),
      );

      let status: GroupStatusLabel = 'IDLE';
      if (!active) {
        status = 'IDLE';
      } else if (rawStatus === 'working' || rawStatus === 'debating' || rawStatus === 'reviewing') {
        status = 'RUNNING';
      } else if (hasFraud) {
        status = 'FRAUD';
      } else if (rawStatus === 'blocked' || blockedCount > 0) {
        status = 'BLOCKED';
      } else if (rejectedCount > 0 && confirmedCount === 0) {
        status = 'REJECTED';
      } else if (confirmedCount > 0) {
        status = 'CONFIRMED';
      } else {
        status = 'DONE';
      }

      // Honest pairing & shared reviewer detection
      const pairedWorkers = reviewerWorkerPairs.get(role);
      const isSharedReviewer = Boolean(pairedWorkers && pairedWorkers.size > 1);
      let pairedWith: string | null = null;
      if (pairedWorkers && pairedWorkers.size > 0) {
        pairedWith = Array.from(pairedWorkers)
          .map((w) => getIndividualBotCallsign(w as BotRoleId))
          .join(', ');
      } else {
        const jobWithReviewer = roleJobs.find((j) => j.worker_role === role && j.reviewer_role);
        if (jobWithReviewer?.reviewer_role) {
          pairedWith = getIndividualBotCallsign(jobWithReviewer.reviewer_role as BotRoleId);
        }
      }

      const evRefs = Array.from(
        new Set([
          ...roleFindings.flatMap((f) => f.evidence_refs ?? []),
          ...roleReviews.flatMap((r) => r.evidence_refs ?? []),
        ]),
      ).slice(0, 8);

      const lastMsg = roleMsgs.length > 0 ? roleMsgs[roleMsgs.length - 1] : null;
      const instVer = assign?.instructionVersion ?? run?.instruction_set_version ?? 'v1.0';
      const idleReason = !run
        ? 'No engagement run loaded yet'
        : !active
          ? 'Step/cycle not triggered in this engagement'
          : null;

      const healthSummary = !active
        ? `Idle (${idleReason}) · Instruction ${instVer}`
        : rawStatus === 'error'
          ? `Error state · Instruction ${instVer}`
          : blockedCount > 0
            ? `Active · ${blockedCount} uncited/blocked claim(s) stopped · Instruction ${instVer}`
            : `Verified (${status}) · Instruction ${instVer}`;

      return {
        role,
        callsign: getIndividualBotCallsign(role),
        name: reg?.displayName ?? role.replace(/_/g, ' '),
        layer: reg?.layer ?? 'layer_3_worker',
        mandate:
          (reg as any)?.description ??
          (reg as any)?.mandate ??
          `${reg?.displayName ?? role} (${reg?.layer?.replace(/_/g, ' ') ?? 'specialist'})`,
        instructionVersion: instVer,
        model: assign?.model ?? reg?.model ?? run?.options?.modelOverride ?? '—',
        provider: run?.mode === 'live_gemini' ? 'Google Gemini (server)' : run ? 'Recorded' : '—',
        status,
        rawStatus,
        active,
        idleReason,
        tokensIn: hasTokenData ? bs!.tokens.inputTokens : null,
        tokensOut: hasTokenData ? bs!.tokens.outputTokens : null,
        totalTokens: hasTokenData ? bs!.tokens.totalTokens : null,
        costEur: hasTokenData ? bs!.tokens.estimatedCostEur : null,
        toolCalls: hasTokenData ? bs!.tokens.apiCalls : roleJobs.length > 0 ? roleJobs.length : null,
        jobsHandled: roleJobs.length,
        findingsHandled: roleFindings.length + roleReviews.length,
        confirmedCount,
        rejectedCount,
        blockedCount,
        pairedWith,
        isSharedReviewer,
        lastEventTime: lastMsg?.timestamp ?? run?.finished_at ?? null,
        evidenceRefs: evRefs,
        healthSummary,
      };
    });

    const active = bots.some((b) => b.active);
    const anyRunning = bots.some((b) => b.status === 'RUNNING');
    const hasFraud = bots.some((b) => b.status === 'FRAUD');
    const totalBlocked = bots.reduce((s, b) => s + b.blockedCount, 0);
    const totalRejected = bots.reduce((s, b) => s + b.rejectedCount, 0);
    const totalConfirmed = groupFindings.filter((f) => confirmedIds.has(f.id) && f.severity !== 'info').length;

    let status: GroupStatusLabel = 'IDLE';
    if (!active) status = 'IDLE';
    else if (anyRunning) status = 'RUNNING';
    else if (hasFraud) status = 'FRAUD';
    else if (totalBlocked > 0) status = 'BLOCKED';
    else if (totalRejected > 0 && totalConfirmed === 0) status = 'REJECTED';
    else if (totalConfirmed > 0) status = 'CONFIRMED';
    else status = 'DONE';

    const heartbeatState: WarRoomGroupRuntimeState['heartbeatState'] =
      status === 'IDLE'
        ? 'flat'
        : status === 'RUNNING'
          ? 'running'
          : status === 'FRAUD' || status === 'BLOCKED' || status === 'REJECTED'
            ? 'alert'
            : 'calm';

    const heartbeatLabel =
      heartbeatState === 'flat'
        ? 'Flatline (Idle)'
        : heartbeatState === 'running'
          ? 'Active ECG (Running)'
          : heartbeatState === 'alert'
            ? `Alert Spike (${status})`
            : 'Calm Regular Beat (Verified)';

    const tokenNums = bots.map((b) => b.totalTokens).filter((n): n is number => n !== null);
    const totalTokens = tokenNums.length > 0 ? tokenNums.reduce((a, b) => a + b, 0) : null;
    const toolNums = bots.map((b) => b.toolCalls).filter((n): n is number => n !== null);
    const toolCalls = toolNums.length > 0 ? toolNums.reduce((a, b) => a + b, 0) : null;
    const costNums = bots.map((b) => b.costEur).filter((n): n is number => n !== null);
    const costEur = costNums.length > 0 ? costNums.reduce((a, b) => a + b, 0) : null;

    const verdictContribution = !active
      ? 'Not triggered for this engagement (0 findings)'
      : hasFraud
        ? `Confirmed fraud finding(s) contributing to ${run?.control_assessment?.overall_verdict ?? 'FRAUD'}`
        : totalConfirmed > 0
          ? `${totalConfirmed} confirmed exception(s) merged into final pack`
          : totalBlocked > 0
            ? `${totalBlocked} uncited/invalid claim(s) blocked by blind reviewer`
            : 'Completed cleanly with 0 exceptions';

    return {
      spec,
      status,
      heartbeatState,
      heartbeatLabel,
      active,
      totalTokens,
      tokensPerSec: totalTokens ? Math.round(totalTokens / runDurSec) : 0,
      toolCalls,
      costEur,
      confirmedCount: totalConfirmed,
      rejectedCount: totalRejected,
      blockedCount: totalBlocked,
      hasFraud,
      verdictContribution,
      bots,
      findings: groupFindings,
      reviews: groupReviews,
    };
  });
}
