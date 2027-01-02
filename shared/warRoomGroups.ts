import type { BotAssignment, BotRoleId, Finding, Review, RunState } from './schemas.js';
import { createDefaultRegistry } from './registry.js';
import { dedupeConfirmedFindings } from './p1Integrity.js';

export type WarRoomTier = 'top' | 'middle' | 'bottom';
export type MonolithAngle = 'left' | 'centre' | 'right';
export type GroupStatusLabel = 'IDLE' | 'RUNNING' | 'DONE' | 'CONFIRMED' | 'REJECTED' | 'BLOCKED' | 'FRAUD';
export type DrillDownBotStatus = 'BUSY' | 'COMPLETE' | 'STILL TO START' | 'IDLE';

export interface SpriteFaceRect {
  x0: number; // % from sprite left edge
  x1: number; // % from sprite left edge
  y0: number; // % from sprite top edge
  y1: number; // % from sprite top edge
}

/**
 * Pixel-measured dark front-face rectangles for every sheet sprite used in the 18 monoliths
 * (excludes 3D side bevel and outer gold rim; mirrored horizontally when spec.mirror === true).
 */
export const SPRITE_FACE_RECTS: Record<string, SpriteFaceRect> = {
  'sheet-03.png': { x0: 12.9, x1: 92.5, y0: 6.0, y1: 93.0 },
  'sheet-04.png': { x0: 9.1, x1: 88.9, y0: 6.0, y1: 93.0 },
  'sheet-09.png': { x0: 13.0, x1: 94.6, y0: 6.0, y1: 93.0 },
  'sheet-10.png': { x0: 8.0, x1: 89.0, y0: 6.0, y1: 93.0 },
  'sheet-12.png': { x0: 10.0, x1: 87.8, y0: 6.0, y1: 93.0 },
  'sheet-13.png': { x0: 9.9, x1: 91.2, y0: 6.0, y1: 93.0 },
  'sheet-14.png': { x0: 14.0, x1: 94.6, y0: 6.0, y1: 93.0 },
  'sheet-17.png': { x0: 6.6, x1: 91.2, y0: 6.0, y1: 93.0 },
  'sheet-18.png': { x0: 8.9, x1: 87.8, y0: 6.0, y1: 93.0 },
};

export function getEffectiveSpriteFaceRect(monolithImage: string, mirror: boolean): SpriteFaceRect {
  const filename = monolithImage.split('/').pop() ?? 'sheet-03.png';
  const base = SPRITE_FACE_RECTS[filename] ?? { x0: 10.0, x1: 90.0, y0: 6.0, y1: 93.0 };
  if (!mirror) return base;
  return {
    x0: Number((100 - base.x1).toFixed(1)),
    x1: Number((100 - base.x0).toFixed(1)),
    y0: base.y0,
    y1: base.y1,
  };
}

export interface WarRoomGroupSpec {
  index: number; // 1..18
  id: string;
  name: string;
  shortName: string; // max 2 lines on monolith face
  callsign: string; // 2 letters + 2 digits, unique
  tier: WarRoomTier;
  col: number; // 1..6
  angle: MonolithAngle;
  sheetSpriteLabel: string;
  xPct: number; // exact centre X % relative to backdrop
  yPct: number; // exact centre Y % relative to backdrop
  widthPct: number; // exact width % of backdrop width
  heightPct: number; // exact height % of backdrop height
  mirror: boolean; // flip sprite horizontally (never flip text)
  rotateDeg: number;
  zOrder: number;
  monolithImage: string; // /monoliths/sheet-01.png .. 18.png
  labelCenterX: number; // Simon Placer reference value
  labelCenterY: number; // % down monolith box
  labelWidthPct: number; // % of face width
  labelTextScalePct: number;
  heartbeatCenterX: number; // Simon Placer reference value
  heartbeatCenterY: number; // % down monolith box
  heartbeatWidthPct: number; // % of face width
  heartbeatHeightScalePct: number;
  faceSkewDeg: number;
  faceRotateYDeg: number;
  roles: BotRoleId[];
  dependencyTags: string[];
}

/**
 * Deterministic 2-letter + 2-digit Callsign Registry Map for all 71 Forse roles.
 */
export const INDIVIDUAL_BOT_CALLSIGNS: Record<string, string> = {
  team_leader: 'TL01',
  confirmation_bot: 'CF01',
  coordinator: 'CO01',
  final_reviewer: 'FR01',
  improver_bot: 'SI01',
  risk_identifier: 'RI01',
  double_checker: 'DC01',
  planning_risk: 'PL01',
  reviewer_planning_risk: 'PL02',
  completeness: 'CP01',
  reviewer_completeness: 'CP02',
  extra_doc_evaluator: 'EE01',
  reviewer_extra_doc_evaluator: 'EE02',
  business_process_understanding: 'BP01',
  reviewer_business_process_understanding: 'BP02',
  diagram_builder: 'DG01',
  reviewer_diagram_builder: 'DG02',
  ma_contract: 'CT01',
  reviewer_ma_contract: 'CT02',
  process_audit: 'P201',
  reviewer_process_audit: 'P202',
  low_cpi_purchases: 'LP01',
  reviewer_low_cpi_purchases: 'LP02',
  personnel_payroll: 'PY01',
  reviewer_personnel_payroll: 'PY02',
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
  // Canonical v4 Tier 1 + Tier 2 workers & blind reviewers (22 new roles -> 71 total)
  fixed_assets_audit: 'FA01',
  reviewer_fixed_assets_audit: 'FA02',
  loans_audit: 'LN01',
  reviewer_loans_audit: 'LN02',
  tax_audit: 'TX01',
  reviewer_tax_audit: 'TX02',
  equity_audit: 'EQ01',
  reviewer_equity_audit: 'EQ02',
  provisions_audit: 'PV01',
  reviewer_provisions_audit: 'PV02',
  leases_audit: 'LE01',
  reviewer_leases_audit: 'LE02',
  related_parties_audit: 'RT01',
  reviewer_related_parties_audit: 'RT02',
  investment_audit: 'IV01',
  reviewer_investment_audit: 'IV02',
  intangible_assets_audit: 'IA01',
  reviewer_intangible_assets_audit: 'IA02',
  other_expenses_audit: 'OE01',
  reviewer_other_expenses_audit: 'OE02',
  close_reporting_audit: 'CL01',
  reviewer_close_reporting_audit: 'CL02',
};

export function getIndividualBotCallsign(role: BotRoleId): string {
  return INDIVIDUAL_BOT_CALLSIGNS[role] ?? role.replace(/[^a-z]/gi, '').slice(0, 2).toUpperCase().padEnd(2, 'X') + '99';
}

/**
 * Exact 18 displayed bot groups in Simon's exact Placer coordinates (v1.10.0),
 * with ONLY BP01 Business Process moved to (86.0%, 47.0%) clear of the right screen.
 * Exact 71-bot registry coverage; reviewers separated into RW01 (16) and RO01 (16) for visible independence.
 */
export const WAR_ROOM_18_GROUPS: WarRoomGroupSpec[] = [
  {
    index: 1,
    id: 'team_leader',
    name: 'Team Leader',
    shortName: 'Team\nLeader',
    callsign: 'TL01',
    tier: 'middle',
    col: 5,
    angle: 'right',
    sheetSpriteLabel: '18 R-OUTER',
    xPct: 67.0,
    yPct: 54.5,
    widthPct: 4.6,
    heightPct: 13.7,
    mirror: false,
    rotateDeg: 0.0,
    zOrder: 1,
    monolithImage: '/monoliths/sheet-18.png',
    labelCenterX: 64.5,
    labelCenterY: 26.5,
    labelWidthPct: 43.0,
    labelTextScalePct: 100,
    heartbeatCenterX: 67.5,
    heartbeatCenterY: 60.5,
    heartbeatWidthPct: 55.0,
    heartbeatHeightScalePct: 80,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: ['team_leader'],
    dependencyTags: ['typology', 'materiality'],
  },
  {
    index: 2,
    id: 'detail_process_workers',
    name: 'Detail Process Workers',
    shortName: 'Detail\nWorkers',
    callsign: 'DP01',
    tier: 'middle',
    col: 3,
    angle: 'centre',
    sheetSpriteLabel: '10 C-LEFT',
    xPct: 49.0,
    yPct: 52.5,
    widthPct: 4.7,
    heightPct: 13.0,
    mirror: false,
    rotateDeg: 0.0,
    zOrder: 2,
    monolithImage: '/monoliths/sheet-10.png',
    labelCenterX: 67.5,
    labelCenterY: 24.0,
    labelWidthPct: 65.0,
    labelTextScalePct: 100,
    heartbeatCenterX: 67.0,
    heartbeatCenterY: 64.5,
    heartbeatWidthPct: 62.5,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: [
      'je_anomaly',
      'cash_audit',
      'inventory_audit',
      'o2c_worker',
      'personnel_payroll',
      'fixed_assets_audit',
      'loans_audit',
      'tax_audit',
      'equity_audit',
      'provisions_audit',
      'leases_audit',
      'related_parties_audit',
      'investment_audit',
      'intangible_assets_audit',
      'other_expenses_audit',
      'close_reporting_audit',
    ],
    dependencyTags: ['cycle:o2c', 'cycle:cash', 'cycle:inv', 'cycle:pay', 'cycle:close'],
  },
  {
    index: 3,
    id: 'risks_and_planning',
    name: 'Risks and Planning',
    shortName: 'Risks &\nPlanning',
    callsign: 'RP01',
    tier: 'top',
    col: 1,
    angle: 'left',
    sheetSpriteLabel: '09 L-INNER',
    xPct: 24.0,
    yPct: 48.0,
    widthPct: 4.3,
    heightPct: 14.0,
    mirror: false,
    rotateDeg: 0.0,
    zOrder: 17,
    monolithImage: '/monoliths/sheet-09.png',
    labelCenterX: 63.5,
    labelCenterY: 19.5,
    labelWidthPct: 59.5,
    labelTextScalePct: 100,
    heartbeatCenterX: 66.0,
    heartbeatCenterY: 66.5,
    heartbeatWidthPct: 64.0,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: ['planning_risk', 'risk_identifier'],
    dependencyTags: ['typology', 'materiality', 'fraud'],
  },
  {
    index: 4,
    id: 'completeness',
    name: 'Completeness',
    shortName: 'Complete-\nness',
    callsign: 'CP01',
    tier: 'middle',
    col: 4,
    angle: 'centre',
    sheetSpriteLabel: '10 C-LEFT',
    xPct: 57.5,
    yPct: 53.5,
    widthPct: 4.4,
    heightPct: 12.0,
    mirror: false,
    rotateDeg: 0.0,
    zOrder: 4,
    monolithImage: '/monoliths/sheet-10.png',
    labelCenterX: 68.0,
    labelCenterY: 21.5,
    labelWidthPct: 58.0,
    labelTextScalePct: 100,
    heartbeatCenterX: 65.5,
    heartbeatCenterY: 68.0,
    heartbeatWidthPct: 55.0,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: ['completeness', 'double_checker'],
    dependencyTags: ['typology', 'cycle:p2p'],
  },
  {
    index: 5,
    id: 'business_process',
    name: 'Business Process',
    shortName: 'Business\nProcess',
    callsign: 'BP01',
    tier: 'top',
    col: 6,
    angle: 'right',
    sheetSpriteLabel: '12 R-INNER',
    // MOVE-ONE (Simon): moved right from 71.5, 45.5 -> 86.0, 47.0 overlapped right screen by 49px; shifted minimally right to 94.2, 47.0 (0px overlap with right screen, CO01, EE01, and backdrop edge)
    xPct: 94.2,
    yPct: 47.0,
    widthPct: 4.4,
    heightPct: 13.5,
    mirror: false,
    rotateDeg: 0.0,
    zOrder: 5,
    monolithImage: '/monoliths/sheet-12.png',
    labelCenterX: 65.5,
    labelCenterY: 21.5,
    labelWidthPct: 56.5,
    labelTextScalePct: 100,
    heartbeatCenterX: 63.0,
    heartbeatCenterY: 61.5,
    heartbeatWidthPct: 56.5,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: ['business_process_understanding', 'process_audit'],
    dependencyTags: ['typology', 'cycle:p2p', 'fraud'],
  },
  {
    index: 6,
    id: 'contracts',
    name: 'Contracts',
    shortName: 'Contracts',
    callsign: 'CT01',
    tier: 'top',
    col: 3,
    angle: 'left',
    sheetSpriteLabel: '03 L-INNER',
    xPct: 45.0,
    yPct: 48.0,
    widthPct: 4.1,
    heightPct: 13.0,
    mirror: false,
    rotateDeg: 0.0,
    zOrder: 6,
    monolithImage: '/monoliths/sheet-03.png',
    labelCenterX: 68.0,
    labelCenterY: 22.5,
    labelWidthPct: 62.5,
    labelTextScalePct: 100,
    heartbeatCenterX: 65.5,
    heartbeatCenterY: 68.0,
    heartbeatWidthPct: 60.0,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: ['ma_contract'],
    dependencyTags: ['cycle:ctr'],
  },
  {
    index: 7,
    id: 'cpi',
    name: 'CPI',
    shortName: 'CPI',
    callsign: 'CI01',
    tier: 'top',
    col: 2,
    angle: 'left',
    sheetSpriteLabel: '09 L-INNER',
    xPct: 37.5,
    yPct: 49.0,
    widthPct: 4.3,
    heightPct: 14.0,
    mirror: false,
    rotateDeg: 0.0,
    zOrder: 7,
    monolithImage: '/monoliths/sheet-09.png',
    labelCenterX: 64.5,
    labelCenterY: 21.0,
    labelWidthPct: 59.0,
    labelTextScalePct: 100,
    heartbeatCenterX: 65.5,
    heartbeatCenterY: 61.0,
    heartbeatWidthPct: 58.5,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: ['low_cpi_sales', 'low_cpi_purchases'],
    dependencyTags: ['cycle:o2c', 'cycle:p2p', 'fraud'],
  },
  {
    index: 8,
    id: 'diagrams',
    name: 'Diagrams',
    shortName: 'Diagrams',
    callsign: 'DG01',
    tier: 'middle',
    col: 2,
    angle: 'left',
    sheetSpriteLabel: '09 L-INNER',
    xPct: 42.0,
    yPct: 55.5,
    widthPct: 4.0,
    heightPct: 13.0,
    mirror: false,
    rotateDeg: 0.0,
    zOrder: 8,
    monolithImage: '/monoliths/sheet-09.png',
    labelCenterX: 63.5,
    labelCenterY: 19.5,
    labelWidthPct: 56.5,
    labelTextScalePct: 100,
    heartbeatCenterX: 62.5,
    heartbeatCenterY: 67.0,
    heartbeatWidthPct: 60.5,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: ['diagram_builder'],
    dependencyTags: ['typology'],
  },
  {
    index: 9,
    id: 'reviewers_workers',
    name: 'Reviewers Workers',
    shortName: 'Reviewers\nWorkers',
    callsign: 'RW01',
    tier: 'top',
    col: 4,
    angle: 'centre',
    sheetSpriteLabel: '04 C-LEFT',
    xPct: 53.0,
    yPct: 45.5,
    widthPct: 4.9,
    heightPct: 14.0,
    mirror: false,
    rotateDeg: 0.0,
    zOrder: 9,
    monolithImage: '/monoliths/sheet-04.png',
    labelCenterX: 64.0,
    labelCenterY: 22.0,
    labelWidthPct: 54.0,
    labelTextScalePct: 100,
    heartbeatCenterX: 65.0,
    heartbeatCenterY: 70.0,
    heartbeatWidthPct: 62.0,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: [
      'reviewer_je_anomaly',
      'reviewer_cash_audit',
      'reviewer_inventory_audit',
      'o2c_reviewer',
      'reviewer_personnel_payroll',
      'reviewer_fixed_assets_audit',
      'reviewer_loans_audit',
      'reviewer_tax_audit',
      'reviewer_equity_audit',
      'reviewer_provisions_audit',
      'reviewer_leases_audit',
      'reviewer_related_parties_audit',
      'reviewer_investment_audit',
      'reviewer_intangible_assets_audit',
      'reviewer_other_expenses_audit',
      'reviewer_close_reporting_audit',
    ],
    dependencyTags: ['blind-reviewer', 'independence'],
  },
  {
    index: 10,
    id: 'extra_evidence',
    name: 'Extra Evidence',
    shortName: 'Extra\nEvidence',
    callsign: 'EE01',
    tier: 'middle',
    col: 6,
    angle: 'right',
    sheetSpriteLabel: '12 R-INNER',
    xPct: 74.5,
    yPct: 59.5,
    widthPct: 4.6,
    heightPct: 14.0,
    mirror: false,
    rotateDeg: 0.0,
    zOrder: 10,
    monolithImage: '/monoliths/sheet-12.png',
    labelCenterX: 66.0,
    labelCenterY: 20.0,
    labelWidthPct: 58.5,
    labelTextScalePct: 100,
    heartbeatCenterX: 66.0,
    heartbeatCenterY: 67.5,
    heartbeatWidthPct: 59.5,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: ['extra_doc_evaluator'],
    dependencyTags: ['evidence'],
  },
  {
    index: 11,
    id: 'reviewers_other',
    name: 'Reviewers Other',
    shortName: 'Reviewers\nOther',
    callsign: 'RO01',
    tier: 'top',
    col: 5,
    angle: 'centre',
    sheetSpriteLabel: '10 C-LEFT',
    xPct: 62.5,
    yPct: 43.5,
    widthPct: 4.5,
    heightPct: 12.5,
    mirror: false,
    rotateDeg: 0.0,
    zOrder: 11,
    monolithImage: '/monoliths/sheet-10.png',
    labelCenterX: 68.5,
    labelCenterY: 21.5,
    labelWidthPct: 58.0,
    labelTextScalePct: 100,
    heartbeatCenterX: 63.5,
    heartbeatCenterY: 64.5,
    heartbeatWidthPct: 59.0,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: [
      'reviewer_planning_risk',
      'reviewer_completeness',
      'reviewer_business_process_understanding',
      'reviewer_process_audit',
      'reviewer_consolidation',
      'reviewer_cash_flow',
      'reviewer_low_cpi_sales',
      'reviewer_low_cpi_purchases',
      'reviewer_extra_doc_evaluator',
      'reviewer_ma_contract',
      'reviewer_internal_control',
      'reviewer_diagram_builder',
      'reviewer_fs_math_checker',
      'reviewer_fs_cast_call_checker',
      'reviewer_fs_outlook_analyst',
      'reviewer_fraud_consideration',
    ],
    dependencyTags: ['blind-reviewer', 'independence'],
  },
  {
    index: 12,
    id: 'internal_controls',
    name: 'Internal Controls',
    shortName: 'Internal\nControls',
    callsign: 'IC01',
    tier: 'top',
    col: 2,
    angle: 'left',
    sheetSpriteLabel: '14 L-MID',
    xPct: 31.0,
    yPct: 46.5,
    widthPct: 3.7,
    heightPct: 13.0,
    mirror: false,
    rotateDeg: 0.0,
    zOrder: 12,
    monolithImage: '/monoliths/sheet-14.png',
    labelCenterX: 59.5,
    labelCenterY: 23.0,
    labelWidthPct: 65.5,
    labelTextScalePct: 100,
    heartbeatCenterX: 60.5,
    heartbeatCenterY: 66.5,
    heartbeatWidthPct: 59.0,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: ['internal_control'],
    dependencyTags: ['cycle:p2p', 'typology'],
  },
  {
    index: 13,
    id: 'fs_health',
    name: 'FS Health',
    shortName: 'FS\nHealth',
    callsign: 'FS01',
    tier: 'bottom',
    col: 2,
    angle: 'left',
    sheetSpriteLabel: '03 L-INNER',
    xPct: 27.5,
    yPct: 60.5,
    widthPct: 4.7,
    heightPct: 15.0,
    mirror: false,
    rotateDeg: 0.0,
    zOrder: 13,
    monolithImage: '/monoliths/sheet-03.png',
    labelCenterX: 62.5,
    labelCenterY: 18.5,
    labelWidthPct: 59.0,
    labelTextScalePct: 100,
    heartbeatCenterX: 61.5,
    heartbeatCenterY: 54.5,
    heartbeatWidthPct: 59.5,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: [
      'consolidation',
      'cash_flow',
      'fs_math_checker',
      'fs_cast_call_checker',
      'fs_outlook_analyst',
    ],
    dependencyTags: ['cycle:close', 'materiality'],
  },
  {
    index: 14,
    id: 'fraud',
    name: 'Fraud',
    shortName: 'Fraud',
    callsign: 'FD01',
    tier: 'bottom',
    col: 3,
    angle: 'left',
    sheetSpriteLabel: '03 L-INNER',
    xPct: 34.0,
    yPct: 59.0,
    widthPct: 4.5,
    heightPct: 14.5,
    mirror: false,
    rotateDeg: 0.0,
    zOrder: 14,
    monolithImage: '/monoliths/sheet-03.png',
    labelCenterX: 63.0,
    labelCenterY: 20.5,
    labelWidthPct: 60.5,
    labelTextScalePct: 100,
    heartbeatCenterX: 65.0,
    heartbeatCenterY: 67.5,
    heartbeatWidthPct: 59.0,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: ['fraud_consideration'],
    dependencyTags: ['fraud', 'materiality'],
  },
  {
    index: 15,
    id: 'confirmation',
    name: 'Confirmation',
    shortName: 'Confirm-\nation',
    callsign: 'CF01',
    tier: 'bottom',
    col: 1,
    angle: 'left',
    sheetSpriteLabel: '17 R-MID',
    xPct: 21.5,
    yPct: 59.5,
    widthPct: 4.8,
    heightPct: 16.0,
    mirror: true,
    rotateDeg: 0.0,
    zOrder: 15,
    monolithImage: '/monoliths/sheet-17.png',
    labelCenterX: 39.5,
    labelCenterY: 21.0,
    labelWidthPct: 63.0,
    labelTextScalePct: 100,
    heartbeatCenterX: 34.5,
    heartbeatCenterY: 70.5,
    heartbeatWidthPct: 58.5,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: ['confirmation_bot'],
    dependencyTags: ['typology', 'materiality'],
  },
  {
    index: 16,
    id: 'coordinator',
    name: 'Coordinator',
    shortName: 'Coordi-\nnator',
    callsign: 'CO01',
    tier: 'bottom',
    col: 6,
    angle: 'right',
    sheetSpriteLabel: '13 L-OUTER',
    xPct: 79.5,
    yPct: 66.0,
    widthPct: 4.1,
    heightPct: 16.0,
    mirror: true,
    rotateDeg: 0.0,
    zOrder: 18,
    monolithImage: '/monoliths/sheet-13.png',
    labelCenterX: 39.0,
    labelCenterY: 24.0,
    labelWidthPct: 65.0,
    labelTextScalePct: 100,
    heartbeatCenterX: 37.0,
    heartbeatCenterY: 66.0,
    heartbeatWidthPct: 65.0,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: ['coordinator'],
    dependencyTags: ['cycle:p2p', 'cycle:close'],
  },
  {
    index: 17,
    id: 'final_reviewer',
    name: 'Final Reviewer',
    shortName: 'Final\nReviewer',
    callsign: 'FR01',
    tier: 'bottom',
    col: 1,
    angle: 'left',
    sheetSpriteLabel: '17 R-MID',
    xPct: 17.0,
    yPct: 67.5,
    widthPct: 4.8,
    heightPct: 16.0,
    mirror: true,
    rotateDeg: 0.0,
    zOrder: 19,
    monolithImage: '/monoliths/sheet-17.png',
    labelCenterX: 38.5,
    labelCenterY: 23.5,
    labelWidthPct: 64.5,
    labelTextScalePct: 100,
    heartbeatCenterX: 36.5,
    heartbeatCenterY: 70.5,
    heartbeatWidthPct: 60.5,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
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
    col: 1,
    angle: 'left',
    sheetSpriteLabel: '03 L-INNER',
    xPct: 11.5,
    yPct: 56.5,
    widthPct: 5.0,
    heightPct: 16.0,
    mirror: false,
    rotateDeg: 0.0,
    zOrder: 20,
    monolithImage: '/monoliths/sheet-03.png',
    labelCenterX: 62.0,
    labelCenterY: 16.0,
    labelWidthPct: 65.0,
    labelTextScalePct: 100,
    heartbeatCenterX: 66.0,
    heartbeatCenterY: 67.5,
    heartbeatWidthPct: 64.0,
    heartbeatHeightScalePct: 100,
    faceSkewDeg: 0,
    faceRotateYDeg: 0,
    roles: ['improver_bot'],
    dependencyTags: ['typology'],
  },
];

export interface IndividualBotRuntimeDetail {
  role: BotRoleId;
  callsign: string;
  name: string;
  layer: string;
  roleKind: 'worker' | 'reviewer' | 'single';
  mandate: string;
  instructionVersion: string;
  model: string;
  provider: string;
  status: GroupStatusLabel;
  drillDownStatus: DrillDownBotStatus; // Truthful BUSY / COMPLETE / STILL TO START / IDLE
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
  busyCount: number;
  completeCount: number;
  stillToStartCount: number;
  idleCount: number;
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
 * Verifies 100% of registry bots (71) are covered by WAR_ROOM_18_GROUPS with 0 duplicates and 0 unmapped.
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
 * BOTH Live War Room v2 AND Classic War Room).
 * Truthful statuses derived strictly from real run/job events — never timers.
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
  const runIsInProgress = Boolean(run && (run.status === 'running' || run.status === 'paused'));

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
      const hasQueuedJob = roleJobs.some((j) => j.status === 'queued');
      const hasRunningJob = roleJobs.some((j) => j.status === 'running' || j.status === 'in_review');
      const hasCompletedJob = roleJobs.some((j) => j.status === 'approved' || j.status === 'stopped_max_rework' || j.status === 'failed');

      const isBusy =
        rawStatus === 'working' || rawStatus === 'debating' || rawStatus === 'reviewing' || hasRunningJob;
      const isComplete =
        !isBusy &&
        Boolean(
          run &&
            (hasTokenData ||
              hasCompletedJob ||
              rawStatus === 'done' ||
              rawStatus === 'blocked' ||
              roleFindings.length > 0 ||
              roleReviews.length > 0),
        );
      const isStillToStart = !isBusy && !isComplete && runIsInProgress && hasQueuedJob;
      const drillDownStatus: DrillDownBotStatus = isBusy
        ? 'BUSY'
        : isComplete
          ? 'COMPLETE'
          : isStillToStart
            ? 'STILL TO START'
            : 'IDLE';

      const active = isBusy || isComplete;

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
      } else if (isBusy) {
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

      const pairedWorkers = reviewerWorkerPairs.get(role);
      const isSharedReviewer = Boolean(pairedWorkers && pairedWorkers.size > 1);
      let pairedWith: string | null = null;
      if (pairedWorkers && pairedWorkers.size > 0) {
        pairedWith = Array.from(pairedWorkers)
          .map((w) => getIndividualBotCallsign(w as BotRoleId))
          .join(', ');
      } else if (reg?.pairedWorker) {
        pairedWith = getIndividualBotCallsign(reg.pairedWorker);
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
      const instVer = assign?.instructionVersion ?? reg?.instructionVersion ?? run?.instruction_set_version ?? 'v1.0';
      const idleReason = !run
        ? 'No engagement run loaded yet'
        : isStillToStart
          ? 'Queued for this run — awaiting execution'
          : !active
            ? 'Not applicable / not triggered in this engagement'
            : null;

      const healthSummary = !active
        ? `${drillDownStatus} (${idleReason}) · Instruction ${instVer}`
        : rawStatus === 'error'
          ? `Error state · Instruction ${instVer}`
          : blockedCount > 0
            ? `Active · ${blockedCount} uncited/blocked claim(s) stopped · Instruction ${instVer}`
            : `Verified (${status}) · Instruction ${instVer}`;

      const roleKind: IndividualBotRuntimeDetail['roleKind'] =
        reg?.layer === 'layer_4_reviewer'
          ? 'reviewer'
          : reg?.layer === 'layer_3_worker'
            ? 'worker'
            : 'single';

      return {
        role,
        callsign: getIndividualBotCallsign(role),
        name: reg?.displayName ?? role.replace(/_/g, ' '),
        layer: reg?.layer ?? 'layer_3_worker',
        roleKind,
        mandate:
          (reg as any)?.description ??
          (reg as any)?.mandate ??
          `${reg?.displayName ?? role} (${reg?.layer?.replace(/_/g, ' ') ?? 'specialist'})`,
        instructionVersion: instVer,
        model: assign?.model ?? reg?.model ?? run?.options?.modelOverride ?? '—',
        provider: run?.mode === 'live_gemini' ? 'Google Gemini (server)' : run ? 'Recorded' : '—',
        status,
        drillDownStatus,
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

    const busyCount = bots.filter((b) => b.drillDownStatus === 'BUSY').length;
    const completeCount = bots.filter((b) => b.drillDownStatus === 'COMPLETE').length;
    const stillToStartCount = bots.filter((b) => b.drillDownStatus === 'STILL TO START').length;
    const idleCount = bots.filter((b) => b.drillDownStatus === 'IDLE').length;

    const active = bots.some((b) => b.active);
    const anyRunning = busyCount > 0;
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
      busyCount,
      completeCount,
      stillToStartCount,
      idleCount,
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
