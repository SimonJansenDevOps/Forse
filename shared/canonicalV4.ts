/**
 * FORSE CANONICAL v4 — Single Source of Truth (Simon signed off 2027-01-02)
 * Source: FORSE-CYCLES-CANONICAL-v4.md & forse-conditional-bots-tier1-tier2-v4.zip
 *
 * - 20 Canonical Cycles (3 always-applicable + 9 minimum-expected + 8 conditional)
 * - 12 Canonical Starreveld Typologies
 * - 12×20 Inherent Risk Matrix (Critical / Elevated / Standard / Not expected)
 * - 50 Typology Risk Focus Risks (R01–R50) with why / signal / required response
 * - Canonical Finding IDs: dependency_tags[], typology_id, cycle_id, control_ids[] (CTRL-<CYCLE>-<nn>), ideal_sod_refs[] (SOD-<CYCLE>-NP<nn>)
 */

import type { BotRoleId, WorkerRole } from './schemas.js';

// ============================================================================
// 1. 20 Canonical Cycles (Catalogue Order — §1)
// ============================================================================

export type CanonicalCycleCode =
  | 'O2C'
  | 'P2P'
  | 'CASH'
  | 'INVST'
  | 'PPE'
  | 'INTANG'
  | 'PAY'
  | 'OPEX'
  | 'INV'
  | 'RJ'
  | 'NRJ'
  | 'CLOSE'
  | 'FIN'
  | 'TAX'
  | 'EQ'
  | 'PROV'
  | 'LEASE'
  | 'RP'
  | 'CTR'
  | 'MFG';

export type CycleScopingGroup = 'always_applicable' | 'minimum_expected' | 'conditional';

export interface CanonicalCycleSpec {
  index: number;
  code: CanonicalCycleCode;
  name: string;
  scopingGroup: CycleScopingGroup;
  requiresPresenceTest: boolean;
  fsElementDescription: string;
  boundaryNote: string;
  workerRole: WorkerRole;
  reviewerRole: BotRoleId;
  instructionFile: string;
  reviewerInstructionFile: string;
}

export const CANONICAL_20_CYCLES: CanonicalCycleSpec[] = [
  // --- Minimum-expected (9) + Always-applicable (3) = 12 Minimum ---
  {
    index: 1,
    code: 'O2C',
    name: 'Order-to-Cash',
    scopingGroup: 'minimum_expected',
    requiresPresenceTest: true,
    fsElementDescription: 'Revenue / trade receivables / customer invoices / delivery notes',
    boundaryNote: 'O2C owns transaction execution under customer contracts (O2R alias retired → O2C).',
    workerRole: 'o2c_worker',
    reviewerRole: 'o2c_reviewer',
    instructionFile: 'bot-instructions/o2c.md',
    reviewerInstructionFile: 'instructions-pilot/bot-o2c-reviewer.md',
  },
  {
    index: 2,
    code: 'P2P',
    name: 'Purchase-to-Pay',
    scopingGroup: 'minimum_expected',
    requiresPresenceTest: true,
    fsElementDescription: 'Cost of sales / purchases / expenditure / trade payables / vendor master',
    boundaryNote: 'P2P owns PO-backed procurement and supplier payment execution.',
    workerRole: 'process_audit',
    reviewerRole: 'reviewer_process_audit',
    instructionFile: 'bot-instructions/process-audit.md',
    reviewerInstructionFile: 'instructions-pilot/bot-p2p-reviewer.md',
  },
  {
    index: 3,
    code: 'CASH',
    name: 'Cash & Bank',
    scopingGroup: 'minimum_expected',
    requiresPresenceTest: true,
    fsElementDescription: 'Cash and cash equivalents / bank accounts / bank statements',
    boundaryNote: 'Cash & Bank owns bank/cash balances, reconciliations, and payment integrity.',
    workerRole: 'cash_audit',
    reviewerRole: 'reviewer_cash_audit',
    instructionFile: 'bot-instructions/cash.md',
    reviewerInstructionFile: 'bot-instructions/reviewer.md',
  },
  {
    index: 4,
    code: 'INVST',
    name: 'Investment',
    scopingGroup: 'minimum_expected',
    requiresPresenceTest: true,
    fsElementDescription: 'Financial fixed assets / participations / securities / loans granted',
    boundaryNote: 'Investment owns loans granted and participations; FIN owns borrowings.',
    workerRole: 'investment_audit',
    reviewerRole: 'reviewer_investment_audit',
    instructionFile: 'bot-instructions/investment.md',
    reviewerInstructionFile: 'bot-instructions/investment-reviewer.md',
  },
  {
    index: 5,
    code: 'PPE',
    name: 'Fixed Assets',
    scopingGroup: 'minimum_expected',
    requiresPresenceTest: true,
    fsElementDescription: 'Tangible fixed assets / property, plant & equipment / depreciation',
    boundaryNote: 'PPE owns tangible fixed assets existence, valuation, and depreciation.',
    workerRole: 'fixed_assets_audit',
    reviewerRole: 'reviewer_fixed_assets_audit',
    instructionFile: 'bot-instructions/fixed-assets.md',
    reviewerInstructionFile: 'bot-instructions/fixed-assets-reviewer.md',
  },
  {
    index: 6,
    code: 'INTANG',
    name: 'Intangible Assets',
    scopingGroup: 'minimum_expected',
    requiresPresenceTest: true,
    fsElementDescription: 'Goodwill / capitalised R&D / software / patents / licences / amortisation',
    boundaryNote: 'INTANG owns recognition, amortisation, and impairment of intangible assets.',
    workerRole: 'intangible_assets_audit',
    reviewerRole: 'reviewer_intangible_assets_audit',
    instructionFile: 'bot-instructions/intangible-assets.md',
    reviewerInstructionFile: 'bot-instructions/intangible-assets-reviewer.md',
  },
  {
    index: 7,
    code: 'PAY',
    name: 'Personnel / Payroll',
    scopingGroup: 'minimum_expected',
    requiresPresenceTest: true,
    fsElementDescription: 'Wages, salaries, social security, pension, employee masterfile',
    boundaryNote: 'PAY owns payroll, employee masterfile, and personnel expense claims.',
    workerRole: 'personnel_payroll',
    reviewerRole: 'reviewer_personnel_payroll',
    instructionFile: 'instructions-pilot/cycle-pay.md',
    reviewerInstructionFile: 'instructions-pilot/cycle-pay.md',
  },
  {
    index: 8,
    code: 'OPEX',
    name: 'Other Expenses',
    scopingGroup: 'minimum_expected',
    requiresPresenceTest: true,
    fsElementDescription: 'Operating / overhead / non-PO expenses (utilities, rent, marketing, advisory)',
    boundaryNote: 'OPEX excludes personnel claims (PAY) and PO spend (P2P).',
    workerRole: 'other_expenses_audit',
    reviewerRole: 'reviewer_other_expenses_audit',
    instructionFile: 'bot-instructions/other-expenses.md',
    reviewerInstructionFile: 'bot-instructions/other-expenses-reviewer.md',
  },
  {
    index: 9,
    code: 'INV',
    name: 'Inventory',
    scopingGroup: 'minimum_expected',
    requiresPresenceTest: true,
    fsElementDescription: 'Inventories / stock / raw materials / finished goods / NRV',
    boundaryNote: 'INV owns stock existence, valuation, and NRV; MFG owns WIP/costing/yield.',
    workerRole: 'inventory_audit',
    reviewerRole: 'reviewer_inventory_audit',
    instructionFile: 'bot-instructions/inventory-manufacturing.md',
    reviewerInstructionFile: 'instructions-pilot/cycle-inv.md',
  },
  {
    index: 10,
    code: 'RJ',
    name: 'Routine Journals',
    scopingGroup: 'always_applicable',
    requiresPresenceTest: false,
    fsElementDescription: 'Always applicable whenever financial data exists (no presence test)',
    boundaryNote: 'RJ owns recurring/automated journal testing.',
    workerRole: 'je_anomaly',
    reviewerRole: 'reviewer_je_anomaly',
    instructionFile: 'bot-instructions/je.md',
    reviewerInstructionFile: 'bot-instructions/reviewer.md',
  },
  {
    index: 11,
    code: 'NRJ',
    name: 'Non-Routine Journals',
    scopingGroup: 'always_applicable',
    requiresPresenceTest: false,
    fsElementDescription: 'Always applicable whenever financial data exists (no presence test)',
    boundaryNote: 'NRJ owns manual, top-side, period-end, and unusual journal testing.',
    workerRole: 'je_anomaly',
    reviewerRole: 'reviewer_je_anomaly',
    instructionFile: 'bot-instructions/je.md',
    reviewerInstructionFile: 'bot-instructions/reviewer.md',
  },
  {
    index: 12,
    code: 'CLOSE',
    name: 'Close & Reporting',
    scopingGroup: 'always_applicable',
    requiresPresenceTest: false,
    fsElementDescription: 'Always applicable whenever financial data exists (no presence test)',
    boundaryNote: 'CLOSE owns close integrity, cut-off, subsequent events, and reporting consistency (FS Math/Cast own cast/call).',
    workerRole: 'close_reporting_audit',
    reviewerRole: 'reviewer_close_reporting_audit',
    instructionFile: 'bot-instructions/close-reporting.md',
    reviewerInstructionFile: 'bot-instructions/close-reporting-reviewer.md',
  },
  // --- Conditional (8) ---
  {
    index: 13,
    code: 'FIN',
    name: 'Loans & Financing',
    scopingGroup: 'conditional',
    requiresPresenceTest: true,
    fsElementDescription: 'Bank loans, credit facilities, debentures, interest expense, covenants',
    boundaryNote: 'FIN owns borrowings and debt covenants; INVST owns loans granted.',
    workerRole: 'loans_audit',
    reviewerRole: 'reviewer_loans_audit',
    instructionFile: 'bot-instructions/loans.md',
    reviewerInstructionFile: 'bot-instructions/loans-reviewer.md',
  },
  {
    index: 14,
    code: 'TAX',
    name: 'Tax',
    scopingGroup: 'conditional',
    requiresPresenceTest: true,
    fsElementDescription: 'Corporate income tax, deferred tax, VAT/BTW, tax reconciliations',
    boundaryNote: 'TAX owns current/deferred tax and VAT/BTW compliance.',
    workerRole: 'tax_audit',
    reviewerRole: 'reviewer_tax_audit',
    instructionFile: 'bot-instructions/tax.md',
    reviewerInstructionFile: 'bot-instructions/tax-reviewer.md',
  },
  {
    index: 15,
    code: 'EQ',
    name: 'Equity',
    scopingGroup: 'conditional',
    requiresPresenceTest: true,
    fsElementDescription: 'Share capital, share premium, reserves, retained earnings, dividends',
    boundaryNote: 'EQ owns equity roll-forward, reserves, and distribution legality.',
    workerRole: 'equity_audit',
    reviewerRole: 'reviewer_equity_audit',
    instructionFile: 'bot-instructions/equity.md',
    reviewerInstructionFile: 'bot-instructions/equity-reviewer.md',
  },
  {
    index: 16,
    code: 'PROV',
    name: 'Provisions & Estimates',
    scopingGroup: 'conditional',
    requiresPresenceTest: true,
    fsElementDescription: 'Provisions, warranties, legal claims, restructuring, contingencies',
    boundaryNote: 'PROV owns estimation methods, completeness, and retrospective review.',
    workerRole: 'provisions_audit',
    reviewerRole: 'reviewer_provisions_audit',
    instructionFile: 'bot-instructions/provisions.md',
    reviewerInstructionFile: 'bot-instructions/provisions-reviewer.md',
  },
  {
    index: 17,
    code: 'LEASE',
    name: 'Leases',
    scopingGroup: 'conditional',
    requiresPresenceTest: true,
    fsElementDescription: 'Lease contracts, right-of-use assets, lease liabilities, IFRS 16 / RJ 292',
    boundaryNote: 'LEASE owns lease classification, ROU/liability schedules, and disclosures.',
    workerRole: 'leases_audit',
    reviewerRole: 'reviewer_leases_audit',
    instructionFile: 'bot-instructions/leases.md',
    reviewerInstructionFile: 'bot-instructions/leases-reviewer.md',
  },
  {
    index: 18,
    code: 'RP',
    name: 'Related Parties / Intercompany & Consolidation',
    scopingGroup: 'conditional',
    requiresPresenceTest: true,
    fsElementDescription: 'Related party transactions, director loans, intercompany balances, group consolidation',
    boundaryNote: 'RP owns related-party identification, arm\'s-length terms, and IC eliminations.',
    workerRole: 'related_parties_audit',
    reviewerRole: 'reviewer_related_parties_audit',
    instructionFile: 'bot-instructions/related-parties.md',
    reviewerInstructionFile: 'bot-instructions/related-parties-reviewer.md',
  },
  {
    index: 19,
    code: 'CTR',
    name: 'Contracts / M&A',
    scopingGroup: 'conditional',
    requiresPresenceTest: true,
    fsElementDescription: 'Long-term contracts, M&A agreements, variations, guarantees, retentions',
    boundaryNote: 'CTR owns contract terms and M&A accounting; O2C/P2P own execution under those terms.',
    workerRole: 'ma_contract',
    reviewerRole: 'reviewer_ma_contract',
    instructionFile: 'bot-instructions/contract.md',
    reviewerInstructionFile: 'bot-instructions/reviewer.md',
  },
  {
    index: 20,
    code: 'MFG',
    name: 'Manufacturing / Production',
    scopingGroup: 'conditional',
    requiresPresenceTest: true,
    fsElementDescription: 'BOM/recipes, WIP, production orders, yield/scrap, overhead absorption',
    boundaryNote: 'MFG owns WIP/costing/yield; INV owns stock existence/valuation/NRV.',
    workerRole: 'inventory_audit',
    reviewerRole: 'reviewer_inventory_audit',
    instructionFile: 'bot-instructions/inventory-manufacturing.md',
    reviewerInstructionFile: 'instructions-pilot/cycle-inv.md',
  },
];

export const CANONICAL_CYCLE_BY_CODE: Record<CanonicalCycleCode, CanonicalCycleSpec> =
  Object.fromEntries(CANONICAL_20_CYCLES.map((c) => [c.code, c])) as Record<CanonicalCycleCode, CanonicalCycleSpec>;

/** Normalise retired aliases (e.g. O2R -> O2C). */
export function normalizeCycleCode(raw: string): CanonicalCycleCode | null {
  const up = raw.trim().toUpperCase();
  if (up === 'O2R') return 'O2C';
  if (up in CANONICAL_CYCLE_BY_CODE) return up as CanonicalCycleCode;
  return null;
}

// ============================================================================
// 2. 12 Canonical Starreveld Typologies (§2 & §5)
// ============================================================================

export type CanonicalTypologyId =
  | 'wholesale'
  | 'retail'
  | 'intermediary'
  | 'mass-homog'
  | 'mass-hetero'
  | 'job-order'
  | 'agri'
  | 'serv-goods'
  | 'serv-capacity'
  | 'knowledge'
  | 'financial'
  | 'household';

export interface CanonicalTypologySpec {
  id: CanonicalTypologyId;
  shortLabel: string;
  label: string;
  coreModel: string;
  legacyId: string;
}

export const CANONICAL_12_TYPOLOGIES: CanonicalTypologySpec[] = [
  { id: 'wholesale', shortLabel: 'Wholesale', label: 'Wholesale trading', coreModel: 'Buy-hold-sell B2B goods flow; cut-off, rebates, and stock ageing central', legacyId: 'trading_wholesale_retail' },
  { id: 'retail', shortLabel: 'Retail', label: 'Retail trading', coreModel: 'High-volume B2C / POS / e-commerce sales; cash skimming, shrinkage, returns', legacyId: 'trading_wholesale_retail' },
  { id: 'intermediary', shortLabel: 'Intermediary', label: 'Intermediary / commission', coreModel: 'Agent/broker earning commission on third-party volume; client money segregation', legacyId: 'holding_group' },
  { id: 'mass-homog', shortLabel: 'Mass homog.', label: 'Homogeneous mass production', coreModel: 'Continuous process manufacturing; yield loss, overhead absorption, environmental obligations', legacyId: 'manufacturing_industrial' },
  { id: 'mass-hetero', shortLabel: 'Mass hetero.', label: 'Heterogeneous / series production', coreModel: 'Batch/series production with BOM/routings; WIP parking, obsolete components, scrap', legacyId: 'manufacturing_industrial' },
  { id: 'job-order', shortLabel: 'Job-order', label: 'Job-order / project production', coreModel: 'Bespoke long-term projects; % completion, loss-making jobs, variations, subcontractors', legacyId: 'construction_project' },
  { id: 'agri', shortLabel: 'Agricultural', label: 'Agricultural / extractive', coreModel: 'Biological assets, seasonal harvest, unrecorded cash produce sales, subsidies', legacyId: 'agriculture' },
  { id: 'serv-goods', shortLabel: 'Serv.+goods', label: 'Services with goods movement', coreModel: 'Logistics, transport, warehousing; operational-to-invoice tie, customer custody, fuel', legacyId: 'transport_logistics' },
  { id: 'serv-capacity', shortLabel: 'Serv. capacity', label: 'Services with fixed capacity', coreModel: 'Hospitality, healthcare, venues; occupancy/booking tie, deferred income, capacity impairment', legacyId: 'hospitality' },
  { id: 'knowledge', shortLabel: 'Knowledge', label: 'Knowledge / professional services', coreModel: 'Time/milestone billing, WIP recoverability, fixed-fee progress, partner remuneration', legacyId: 'services' },
  { id: 'financial', shortLabel: 'Financial', label: 'Financial institutions', coreModel: 'Loan books, illiquid marks, credit-loss/technical provisions, regulatory capital, client money', legacyId: 'financial' },
  { id: 'household', shortLabel: 'Non-profit', label: 'Non-profit / public / households', coreModel: 'Earmarked subsidies/grants, donations completeness, structural deficit, board procurement conflicts', legacyId: 'public_nonprofit' },
];

export function mapLegacyTypologyToCanonical(raw?: string | null): CanonicalTypologyId {
  if (!raw) return 'wholesale';
  const low = raw.toLowerCase().trim();
  const exact = CANONICAL_12_TYPOLOGIES.find((t) => t.id === low || t.label.toLowerCase() === low);
  if (exact) return exact.id;
  if (low.includes('retail')) return 'retail';
  if (low.includes('wholesale') || low.includes('trading')) return 'wholesale';
  if (low.includes('intermediary') || low.includes('commission') || low.includes('holding')) return 'intermediary';
  if (low.includes('hetero') || low.includes('series')) return 'mass-hetero';
  if (low.includes('homog') || low.includes('manufactur') || low.includes('industrial')) return 'mass-homog';
  if (low.includes('job') || low.includes('project') || low.includes('construction')) return 'job-order';
  if (low.includes('agri') || low.includes('extract') || low.includes('biolog')) return 'agri';
  if (low.includes('transport') || low.includes('logistic') || low.includes('goods')) return 'serv-goods';
  if (low.includes('capacity') || low.includes('hospitality') || low.includes('hotel')) return 'serv-capacity';
  if (low.includes('knowledge') || low.includes('professional') || low.includes('service') || low.includes('software')) return 'knowledge';
  if (low.includes('financial') || low.includes('bank') || low.includes('insur')) return 'financial';
  if (low.includes('non-profit') || low.includes('nonprofit') || low.includes('public') || low.includes('household')) return 'household';
  return 'wholesale';
}

// ============================================================================
// 3. Exact 12×20 Inherent Risk Matrix (§5 table: C / E / S / —)
// ============================================================================

export type CanonicalCellCode = 'C' | 'E' | 'S' | '—';
export type CanonicalCellLevel = 'Critical' | 'Elevated' | 'Standard' | 'Not expected';

export function cellCodeToLevel(code: CanonicalCellCode): CanonicalCellLevel {
  if (code === 'C') return 'Critical';
  if (code === 'E') return 'Elevated';
  if (code === 'S') return 'Standard';
  return 'Not expected';
}

const MATRIX_CYCLE_ORDER: CanonicalCycleCode[] = [
  'O2C', 'P2P', 'CASH', 'INVST', 'PPE', 'INTANG', 'PAY', 'OPEX', 'INV', 'RJ',
  'NRJ', 'CLOSE', 'FIN', 'TAX', 'EQ', 'PROV', 'LEASE', 'RP', 'CTR', 'MFG',
];

const RAW_MATRIX_ROWS: Record<CanonicalTypologyId, CanonicalCellCode[]> = {
  wholesale:      ['C', 'E', 'E', 'S', 'S', 'S', 'E', 'E', 'C', 'E', 'C', 'E', 'S', 'E', 'S', 'C', 'S', 'S', '—', '—'],
  retail:         ['C', 'E', 'C', 'S', 'E', 'S', 'C', 'E', 'C', 'S', 'E', 'E', 'S', 'E', 'S', 'E', 'E', 'S', '—', '—'],
  intermediary:   ['C', 'S', 'C', 'S', 'S', 'S', 'E', 'E', 'S', 'S', 'E', 'C', 'S', 'E', 'S', 'S', 'S', 'C', '—', '—'],
  'mass-homog':   ['C', 'E', 'E', 'S', 'C', 'S', 'E', 'E', 'C', 'S', 'E', 'E', 'E', 'E', 'S', 'C', 'S', 'S', '—', 'C'],
  'mass-hetero':  ['E', 'E', 'E', 'S', 'E', 'S', 'E', 'E', 'C', 'S', 'E', 'E', 'S', 'E', 'S', 'C', 'S', 'S', '—', 'C'],
  'job-order':    ['C', 'E', 'E', 'S', 'S', 'S', 'C', 'E', 'C', 'S', 'E', 'E', 'E', 'E', 'S', 'C', 'S', 'E', 'E', '—'],
  agri:           ['C', 'E', 'C', 'S', 'E', 'S', 'E', 'E', 'C', 'S', 'S', 'E', 'S', 'E', 'S', 'C', 'S', 'S', '—', '—'],
  'serv-goods':   ['C', 'E', 'C', 'S', 'E', 'S', 'E', 'E', 'S', 'S', 'E', 'E', 'S', 'E', 'S', 'C', 'S', 'S', '—', '—'],
  'serv-capacity':['C', 'S', 'E', 'S', 'E', 'S', 'E', 'E', 'S', 'S', 'E', 'C', 'E', 'E', 'S', 'C', 'E', 'S', '—', '—'],
  knowledge:      ['C', 'S', 'E', 'S', 'S', 'S', 'E', 'E', 'S', 'S', 'E', 'E', 'S', 'E', 'E', 'C', 'S', 'E', '—', '—'],
  financial:      ['S', 'S', 'E', 'C', 'S', 'S', 'E', 'E', 'S', 'S', 'C', 'C', 'C', 'E', 'C', 'C', 'S', 'S', '—', '—'],
  household:      ['C', 'E', 'E', 'S', 'S', 'S', 'E', 'E', 'S', 'S', 'E', 'C', 'E', 'S', 'E', 'C', 'S', 'E', '—', '—'],
};

export const CANONICAL_12X20_MATRIX: Record<CanonicalTypologyId, Record<CanonicalCycleCode, CanonicalCellCode>> =
  Object.fromEntries(
    Object.entries(RAW_MATRIX_ROWS).map(([typ, row]) => [
      typ,
      Object.fromEntries(MATRIX_CYCLE_ORDER.map((cyc, idx) => [cyc, row[idx]])),
    ]),
  ) as Record<CanonicalTypologyId, Record<CanonicalCycleCode, CanonicalCellCode>>;

// ============================================================================
// 4. All 50 Canonical Typology Risk Focus Risks (R01–R50 — §5 & §5a)
// ============================================================================

export type RiskFocusLevel = 'mandatory' | 'default' | 'optional';

export interface CanonicalRiskItem {
  id: string; // R01..R50
  typology_id: CanonicalTypologyId;
  typology_label: string;
  title: string;
  focus_level: RiskFocusLevel;
  fraud_candidate: boolean;
  owner_cycles: CanonicalCycleCode[];
  why: string;
  signal: string;
  required_response: string;
}

export const CANONICAL_50_RISKS: CanonicalRiskItem[] = [
  { id: 'R01', typology_id: 'wholesale', typology_label: 'Wholesale trading', title: 'Period-end sales push: channel stuffing, returns and rebates landing after year-end', focus_level: 'mandatory', fraud_candidate: true, owner_cycles: ['O2C', 'INV', 'NRJ'], why: 'Volume targets and bonus thresholds reward shipping before period-end; the reversal arrives as January credit notes, returns and rebate settlements.', signal: 'Sales spike in final days; post-period credit notes/returns to period-end customers; margin dip after year-end.', required_response: 'Dispatch-based cut-off on 100% population; post-period credit-note and returns analysis; rebate accrual recomputed from contracts.' },
  { id: 'R02', typology_id: 'wholesale', typology_label: 'Wholesale trading', title: 'Slow-moving and obsolete stock carried at full cost', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['INV', 'PROV'], why: 'Wide assortments age quietly; purchasing for volume discounts builds stock that sales never clears.', signal: 'Ageing buckets growing; turnover falling while stock rises; SKUs with no movement in 12 months.', required_response: 'Ageing and turnover analysis; provision vs actual write-off history; NRV checked against post-period selling prices.' },
  { id: 'R03', typology_id: 'wholesale', typology_label: 'Wholesale trading', title: 'Supplier rebates and bonuses recognised early, or netted against cost incorrectly', focus_level: 'default', fraud_candidate: false, owner_cycles: ['P2P', 'O2C', 'TAX'], why: 'Rebate tiers are complex and often settled long after purchase; optimism pulls income forward.', signal: 'Rebate receivable growing faster than purchases; year-end purchases spike just over a tier threshold.', required_response: 'Recompute from contract terms on eligible purchases only; trace settlement after period-end; challenge tier assumptions.' },
  { id: 'R04', typology_id: 'wholesale', typology_label: 'Wholesale trading', title: 'Customer credit concentration and limits quietly exceeded', focus_level: 'default', fraud_candidate: false, owner_cycles: ['O2C', 'PROV'], why: 'A few large customers dominate; commercial pressure overrides credit limits and insurance caps.', signal: 'Overdue balances concentrated; receivable days beyond stated terms; limits raised near period-end.', required_response: 'Ageing and subsequent-cash test; exposure vs credit limit/insurance per customer; bad-debt provision challenge.' },
  { id: 'R05', typology_id: 'wholesale', typology_label: 'Wholesale trading', title: "Consignment and dropship cut-off: stock and sales recorded that were never the company's", focus_level: 'optional', fraud_candidate: false, owner_cycles: ['INV', 'O2C'], why: 'Goods held for or shipped directly by third parties blur ownership and dispatch timing.', signal: 'Stock at third parties; sales without warehouse movement; consignment stock in count.', required_response: 'Ownership and cut-off per arrangement; third-party confirmations; sales-without-dispatch listing explained.' },
  { id: 'R06', typology_id: 'retail', typology_label: 'Retail trading', title: 'Cash skimming, voids and refunds abused at the till', focus_level: 'mandatory', fraud_candidate: true, owner_cycles: ['O2C', 'CASH', 'PAY'], why: 'High cash volume and many operators make small, repeated extraction hard to see in totals.', signal: 'Void/refund/no-sale rates by operator and store; cash share of sales falling without explanation.', required_response: 'POS exception analytics by operator/store; Z-readings to cash/card/bank; refund authorisation inspection.' },
  { id: 'R07', typology_id: 'retail', typology_label: 'Retail trading', title: 'Shrinkage and stock theft hidden in stock adjustments', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['INV'], why: 'Open shelves and staff access guarantee some shrinkage; excess shrinkage is theft or process failure until proven otherwise.', signal: 'Shrinkage % above norm or diverging between comparable stores; adjustments by custodian.', required_response: 'Shrinkage vs norm per store/category; adjustment log analysis; count evidence quality review.' },
  { id: 'R08', typology_id: 'retail', typology_label: 'Retail trading', title: 'Gift-card, loyalty and returns liabilities understated', focus_level: 'default', fraud_candidate: false, owner_cycles: ['O2C', 'PROV'], why: 'Cards sold are cash now, obligation later; breakage assumptions flatter revenue if set optimistically.', signal: 'Gift-card liability flat while sales grow; breakage income recognised early; returns rate rising.', required_response: 'Liability roll-forward from sales/redemptions; breakage policy vs redemption history; returns provision vs actuals.' },
  { id: 'R09', typology_id: 'retail', typology_label: 'Retail trading', title: 'E-commerce cut-off: paid-not-delivered sales and returns in transit', focus_level: 'default', fraud_candidate: false, owner_cycles: ['O2C', 'INV', 'TAX'], why: 'Payment, dispatch, delivery and return happen on different days; revenue follows cash too easily.', signal: 'Deferred income small vs orders in transit; January returns spike; payment-provider balances unreconciled.', required_response: 'Order-to-delivery cut-off; payment-provider reconciliation; returns provision from post-period data.' },
  { id: 'R10', typology_id: 'retail', typology_label: 'Retail trading', title: 'Store leases and fit-out: onerous stores and impaired assets carried too long', focus_level: 'optional', fraud_candidate: false, owner_cycles: ['LEASE', 'PPE', 'PROV'], why: 'Long leases outlive store profitability; closing costs are deferred by hope.', signal: 'Loss-making stores with long remaining leases; capex continuing in declining locations.', required_response: 'Store-level profitability vs lease term; impairment and onerous-lease assessment challenged.' },
  { id: 'R11', typology_id: 'intermediary', typology_label: 'Intermediary / commission', title: 'Principal vs agent: commission presented gross as revenue (or the reverse)', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['O2C', 'CLOSE'], why: 'Gross presentation inflates scale and growth; the assessment is judgemental and commercially sensitive.', signal: 'Revenue large vs headcount/costs; margin % implausibly low or volatile; contracts ambiguous on risk.', required_response: 'Contract-by-contract principal/agent assessment: stock, credit and pricing risk; presentation vs framework.' },
  { id: 'R12', typology_id: 'intermediary', typology_label: 'Intermediary / commission', title: 'Commission calculated on incomplete or wrong underlying volume', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['O2C', 'RP'], why: "The fee base sits in the principal's systems; errors and side agreements never reach the intermediary's ledger.", signal: 'Commission % of volume drifting from contract rate; manual commission journals; missing principal statements.', required_response: 'Recompute commission from principal transaction data; rate vs contract; side-agreement enquiry and minutes scan.' },
  { id: 'R13', typology_id: 'intermediary', typology_label: 'Intermediary / commission', title: 'Client money commingled with own cash; amounts owed to principals incomplete', focus_level: 'mandatory', fraud_candidate: true, owner_cycles: ['CASH', 'O2C'], why: 'Third-party funds passing through own accounts are tempting working capital and easy to misstate.', signal: 'Client-money balances used for own payments; liabilities to principals aged or unreconciled.', required_response: 'Segregation test per account; client-money reconciliation; liability completeness from transaction volume.' },
  { id: 'R14', typology_id: 'intermediary', typology_label: 'Intermediary / commission', title: 'Fictitious or round-tripped transactions created to earn commission', focus_level: 'default', fraud_candidate: true, owner_cycles: ['O2C', 'CASH', 'RP', 'NRJ'], why: 'When income is a % of volume, manufactured volume pays — especially with related principals.', signal: 'Volume spike near period-end; circular payments; new principal with immediate large volume.', required_response: 'Volume analytics vs principal evidence; related-party scan; cash round-trip tracing on flagged transactions.' },
  { id: 'R15', typology_id: 'mass-homog', typology_label: 'Homogeneous mass production', title: 'Yield loss and process variance hiding theft, waste or unrecorded by-product sales', focus_level: 'mandatory', fraud_candidate: true, owner_cycles: ['MFG', 'INV', 'O2C'], why: 'Continuous processes lose material by design; excess loss blends into the norm unless yield is policed.', signal: 'Yield % drifting from technical norm; energy per unit rising; by-product income falling.', required_response: 'Yield recomputation input vs output vs norm; variance investigation evidence; by-product/waste sales completeness.' },
  { id: 'R16', typology_id: 'mass-homog', typology_label: 'Homogeneous mass production', title: 'Overhead absorption and standard costs inflating inventory value', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['MFG', 'INV', 'PPE'], why: 'Fixed production cost capitalised into stock flatters profit when volumes fall or rates are stale.', signal: 'Stock value rising while sales fall; absorption rate unchanged despite utilisation change.', required_response: 'Costing build-up re-performance; absorption vs actual capacity utilisation; variance treatment review.' },
  { id: 'R17', typology_id: 'mass-homog', typology_label: 'Homogeneous mass production', title: 'Environmental, decommissioning and major-maintenance obligations underprovided', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['PROV', 'PPE', 'MFG'], why: 'Obligations are long-dated and estimate-heavy; underproviding is painless until closure or shutdown.', signal: 'Provision flat while production/permits expand; shutdown costs expensed irregularly.', required_response: 'Provision method vs permits and engineering estimates; retrospective review of prior estimates.' },
  { id: 'R18', typology_id: 'mass-homog', typology_label: 'Homogeneous mass production', title: 'Raw-material and energy purchase commitments turning onerous; hedging misapplied', focus_level: 'default', fraud_candidate: false, owner_cycles: ['P2P', 'PROV', 'FIN'], why: 'Forward buying locks in prices; market falls make contracts loss-making and hedge accounting judgemental.', signal: 'Committed purchases above market; hedge gains/losses parked in equity or stock.', required_response: 'Commitment register vs market prices; onerous-contract test; hedge documentation and effectiveness.' },
  { id: 'R19', typology_id: 'mass-hetero', typology_label: 'Heterogeneous / series production', title: 'Work in progress parked: costs capitalised in series that will never complete profitably', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['MFG', 'INV', 'PROV'], why: 'Open production orders absorb cost indefinitely; closing a loss-making series forces the write-off nobody wants.', signal: 'WIP ageing beyond lead times; production orders open with no movement; margin recognised only at completion.', required_response: 'WIP ageing and order-level margin forecast; loss-making series provided; stale orders challenged.' },
  { id: 'R20', typology_id: 'mass-hetero', typology_label: 'Heterogeneous / series production', title: 'Bills of material and routing changes shifting cost between products and periods', focus_level: 'default', fraud_candidate: false, owner_cycles: ['MFG', 'INV', 'NRJ'], why: 'Master-data changes are invisible in totals but move margin exactly where it is wanted.', signal: 'BOM/routing changes near period-end; product margins moving without price or mix change.', required_response: 'Master-data change log vs approvals; margin bridge by product family; efficiency variance analysis.' },
  { id: 'R21', typology_id: 'mass-hetero', typology_label: 'Heterogeneous / series production', title: 'Obsolete components after model or customer changes', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['INV', 'PROV'], why: 'Series production stocks components per variant; one discontinued model strands its parts.', signal: 'Component ageing by product family; stock for discontinued models; provision % falling.', required_response: 'Ageing vs product lifecycle; provision vs write-off history; post-period usage/sales check.' },
  { id: 'R22', typology_id: 'mass-hetero', typology_label: 'Heterogeneous / series production', title: 'Scrap and rework unrecorded, or scrap sold off-book', focus_level: 'default', fraud_candidate: true, owner_cycles: ['MFG', 'INV', 'O2C'], why: 'Scrap has value and leaves through the back door; recording it admits quality failure.', signal: 'Scrap % below norm while material usage is above BOM; scrap income missing or round-sum.', required_response: 'Material usage vs BOM norm; scrap registration vs sales proceeds; rework hours analysis.' },
  { id: 'R23', typology_id: 'job-order', typology_label: 'Job-order / project production', title: 'Percentage-of-completion optimism: profit taken ahead of physical progress', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['CTR', 'O2C', 'PROV'], why: 'Completion % is an estimate with a profit lever attached; optimism is rewarded every period.', signal: 'Margin recognised early then fading; forecast-to-complete repeatedly rising late in projects.', required_response: 'Progress vs certified/physical evidence; forecast-to-complete challenge; margin fade analysis per project.' },
  { id: 'R24', typology_id: 'job-order', typology_label: 'Job-order / project production', title: 'Loss-making projects unprovided; costs shifted between jobs to hide them', focus_level: 'mandatory', fraud_candidate: true, owner_cycles: ['PROV', 'INV', 'PAY'], why: 'One bad project threatens the result; moving its costs to healthy jobs spreads the pain invisibly.', signal: 'Projects with costs but no revenue, or revenue with no costs; labour hours moved after period-end.', required_response: 'Project margin tender vs forecast vs final; cost-transfer journal scan; immediate loss provision test.' },
  { id: 'R25', typology_id: 'job-order', typology_label: 'Job-order / project production', title: 'Unapproved variations and claims recognised as revenue', focus_level: 'default', fraud_candidate: false, owner_cycles: ['CTR', 'O2C', 'RP'], why: 'Work done on instruction but not yet agreed feels earned; customers dispute it later.', signal: 'Contract balances growing; variations aged unsigned; claims recognised at full value.', required_response: 'Variation register vs signed approval; recoverability evidence; post-period settlement check.' },
  { id: 'R26', typology_id: 'job-order', typology_label: 'Job-order / project production', title: 'Subcontractor and materials cut-off; retentions and guarantees misstated', focus_level: 'default', fraud_candidate: false, owner_cycles: ['CTR', 'P2P', 'O2C', 'FIN'], why: 'Site deliveries and subcontractor progress are hard to cut off; retentions sit forgotten in receivables/payables.', signal: 'GRNI ageing per project; retention balances old; guarantee exposure undisclosed.', required_response: 'Project-level cut-off; retention ageing and release testing; guarantee register vs contracts.' },
  { id: 'R27', typology_id: 'agri', typology_label: 'Agricultural / extractive', title: 'Unrecorded cash and private sales of produce or output', focus_level: 'mandatory', fraud_candidate: true, owner_cycles: ['O2C', 'CASH', 'INV'], why: 'Produce is saleable off-record and buyers pay cash; completeness has no invoice trail.', signal: 'Yield per hectare/animal below regional norm while inputs are normal; cash deposits irregular.', required_response: 'Yield vs norm and vs cooperative/auction settlements; input-to-output reconciliation; bank deposit analysis.' },
  { id: 'R28', typology_id: 'agri', typology_label: 'Agricultural / extractive', title: 'Biological assets, standing crop and livestock: count and valuation manipulated', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['INV', 'PROV'], why: 'Living stock is hard to count and fair value is judgemental; both levers move profit.', signal: 'Livestock numbers vs feed/vet records diverging; valuation per head above market.', required_response: 'Count evidence vs movement records; valuation vs market prices; mortality/birth reconciliation.' },
  { id: 'R29', typology_id: 'agri', typology_label: 'Agricultural / extractive', title: 'Subsidy and quota income recognised before conditions are met; clawback unprovided', focus_level: 'default', fraud_candidate: false, owner_cycles: ['O2C', 'PROV', 'TAX'], why: 'Scheme conditions are detailed and inspections lag payment; income is taken on receipt.', signal: 'Subsidy income vs eligible hectares/units; inspection findings unprovided.', required_response: 'Income vs scheme rates and conditions; correspondence and clawback provision review.' },
  { id: 'R30', typology_id: 'agri', typology_label: 'Agricultural / extractive', title: 'Restoration obligations and seasonal cut-off: harvest in store, settlements pending', focus_level: 'default', fraud_candidate: false, owner_cycles: ['PROV', 'INV', 'O2C'], why: 'Reporting date falls mid-season; stored harvest and cooperative settlements straddle periods.', signal: 'Stock quantities vs storage capacity; settlements after year-end for pre-year-end deliveries.', required_response: 'Quantity reconciliation harvest-storage-sales; settlement cut-off; restoration provision method.' },
  { id: 'R31', typology_id: 'serv-goods', typology_label: 'Services with goods movement', title: 'Services performed not invoiced — or invoiced not performed', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['O2C'], why: 'Trips, storage days and work orders live in operational systems; invoicing depends on that feed being complete.', signal: 'Operational volume vs invoiced volume diverging; revenue per km/pallet-day below tariff.', required_response: 'Operational-to-invoice reconciliation; tariff re-performance; uninvoiced-services ageing.' },
  { id: 'R32', typology_id: 'serv-goods', typology_label: 'Services with goods movement', title: 'Customer goods lost, damaged or misappropriated; liability unprovided', focus_level: 'mandatory', fraud_candidate: true, owner_cycles: ['PROV', 'O2C', 'CASH'], why: 'Third-party goods on premises create custody liability that only surfaces on claim.', signal: 'Warehouse in/out differences; claims history vs provision; customer stock records unreconciled.', required_response: 'Goods in/out reconciliation per customer; claims provision vs history; period-end customer stock agreement.' },
  { id: 'R33', typology_id: 'serv-goods', typology_label: 'Services with goods movement', title: 'Fuel theft, private use and subcontractor overbilling', focus_level: 'default', fraud_candidate: true, owner_cycles: ['OPEX', 'P2P', 'PPE'], why: 'Fuel and subcontracted capacity are consumable, mobile and hard to verify after the fact.', signal: 'Litres per 100 km outliers by vehicle/driver; subcontractor invoices without trip evidence.', required_response: 'Fuel analytics per vehicle; subcontractor invoice-to-trip matching; private-use policy testing.' },
  { id: 'R34', typology_id: 'serv-goods', typology_label: 'Services with goods movement', title: 'Tariffs, surcharges and indexation misapplied; in-transit cut-off', focus_level: 'default', fraud_candidate: false, owner_cycles: ['O2C'], why: 'Fuel surcharges and annual indexation are formulaic — errors compound across every invoice.', signal: 'Effective rate per unit drifting from tariff; surcharge % unchanged while fuel prices move.', required_response: 'Tariff and surcharge re-performance on population; services in transit at period-end cut-off.' },
  { id: 'R35', typology_id: 'serv-capacity', typology_label: 'Services with fixed capacity', title: 'Occupancy and funded volume overstated for tariffs or subsidy', focus_level: 'mandatory', fraud_candidate: true, owner_cycles: ['O2C', 'PROV'], why: 'Income follows beds, places or seats filled; the volume register is both operational record and claim.', signal: 'Occupancy above physical capacity on some days; volume growth without staffing growth.', required_response: 'Capacity register vs revenue/funding claim; occupancy plausibility vs staffing and costs.' },
  { id: 'R36', typology_id: 'serv-capacity', typology_label: 'Services with fixed capacity', title: 'Advance payments and deferred income released before capacity is delivered', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['O2C', 'CLOSE'], why: 'Bookings and funding arrive early; releasing them early rescues a weak period.', signal: 'Deferred income falling while forward bookings rise; releases via manual journal.', required_response: 'Deferred-income roll-forward; release vs delivery dates; manual-journal scan on deferred accounts.' },
  { id: 'R37', typology_id: 'serv-capacity', typology_label: 'Services with fixed capacity', title: 'Cash and card sales bypassing the booking/capacity system', focus_level: 'default', fraud_candidate: true, owner_cycles: ['O2C', 'CASH'], why: 'Walk-in and incidental sales never enter the capacity register, so completeness has no anchor.', signal: 'Settlement income without bookings; cash share anomalies by location/shift.', required_response: 'Settlements vs bookings reconciliation; exception analytics by location and operator.' },
  { id: 'R38', typology_id: 'serv-capacity', typology_label: 'Services with fixed capacity', title: 'Capacity assets impaired or lease/fixed-cost commitments hidden', focus_level: 'default', fraud_candidate: false, owner_cycles: ['PPE', 'LEASE', 'FIN'], why: 'Fixed capacity means fixed cost; underused locations and long leases are carried on hope.', signal: 'Utilisation falling at locations with long leases; maintenance capex deferred.', required_response: 'Utilisation vs asset carrying value and lease term; impairment/onerous assessment challenged.' },
  { id: 'R39', typology_id: 'knowledge', typology_label: 'Knowledge / professional services', title: 'WIP that will never be billed carried as an asset', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['O2C', 'PROV'], why: 'Hours recorded feel like value; writing them off admits the engagement went wrong.', signal: 'WIP ageing and days rising; write-offs concentrated after year-end; realisation falling.', required_response: 'WIP ageing per engagement/partner; recoverability vs subsequent invoicing; write-off history.' },
  { id: 'R40', typology_id: 'knowledge', typology_label: 'Knowledge / professional services', title: 'Fixed-fee revenue recognised ahead of work performed', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['O2C'], why: 'Progress on intangible work is judgemental; billing milestones are mistaken for earning.', signal: 'Revenue vs hours incurred diverging; engagements profitable early, loss-making late.', required_response: 'Progress vs hours and deliverables; engagement margin fade; deferred income on upfront billing.' },
  { id: 'R41', typology_id: 'knowledge', typology_label: 'Knowledge / professional services', title: 'Time shifted between clients or periods; write-offs hidden', focus_level: 'default', fraud_candidate: true, owner_cycles: ['PAY', 'O2C', 'NRJ'], why: 'Hours are movable after the fact and every move changes client profitability or period result.', signal: 'Time entries edited after period close; hours moved from fixed-fee to hourly clients.', required_response: 'Time-registration change log; lock-after-close test; billable % and realisation by person.' },
  { id: 'R42', typology_id: 'knowledge', typology_label: 'Knowledge / professional services', title: 'Partner/shareholder remuneration and related entities distorting profit', focus_level: 'default', fraud_candidate: false, owner_cycles: ['PAY', 'EQ', 'RP', 'TAX'], why: 'Owners take value as salary, dividend, rent or management fee through related entities; profit is a choice.', signal: 'Management fees/rent to related parties growing; drawings vs distributable profit.', required_response: 'Related-party terms vs market; total owner remuneration analysis; distribution legality.' },
  { id: 'R43', typology_id: 'financial', typology_label: 'Financial institutions', title: 'Illiquid instruments and loan books valued on stale or model marks', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['INVST', 'PROV'], why: 'No market price means the model is the price; small assumption changes move results materially.', signal: 'Manual prices unchanged for months; valuation gains concentrated in illiquid holdings.', required_response: 'Independent price challenge; model assumption sensitivity; stale-price report.' },
  { id: 'R44', typology_id: 'financial', typology_label: 'Financial institutions', title: 'Credit-loss and insurance technical provisions understated', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['PROV', 'INVST'], why: 'Provisioning is the profit lever of financial institutions and the hardest estimate to falsify quickly.', signal: 'Coverage falling while arrears/claims rise; provision releases supporting result.', required_response: 'Coverage vs arrears/default and claims development; retrospective provision review.' },
  { id: 'R45', typology_id: 'financial', typology_label: 'Financial institutions', title: 'Regulatory capital and solvency window-dressed at reporting dates', focus_level: 'mandatory', fraud_candidate: true, owner_cycles: ['FIN', 'EQ', 'NRJ', 'CLOSE'], why: 'Ratios are watched by regulators and markets; reporting-date transactions can flatter them briefly.', signal: 'Transactions reversed shortly after period-end; ratio just above threshold.', required_response: 'Reporting-date transaction scan and reversals; ratio recomputation from locked data.' },
  { id: 'R46', typology_id: 'financial', typology_label: 'Financial institutions', title: 'Client assets/money segregation shortfalls; conduct and mis-selling liabilities', focus_level: 'default', fraud_candidate: true, owner_cycles: ['CASH', 'PROV'], why: 'Client assets are a temptation in stress and conduct claims arrive years after the sale.', signal: 'Segregated account reconciliations aged; complaints rising without provision.', required_response: 'Segregation reconciliation; complaints/claims data vs provision; regulatory correspondence.' },
  { id: 'R47', typology_id: 'household', typology_label: 'Non-profit / public / households', title: 'Earmarked subsidy and donor funds spent outside conditions; clawback unprovided', focus_level: 'mandatory', fraud_candidate: false, owner_cycles: ['O2C', 'PROV', 'CLOSE'], why: 'Restricted money is spent under pressure and conditions are checked afterwards by the funder.', signal: 'Earmarked reserves falling without programme spend; subsidy spent faster than conditions allow.', required_response: 'Fund-by-fund spend vs conditions; clawback exposure and provision; funder correspondence.' },
  { id: 'R48', typology_id: 'household', typology_label: 'Non-profit / public / households', title: 'Donations, collections and membership income skimmed or incomplete', focus_level: 'default', fraud_candidate: true, owner_cycles: ['O2C', 'CASH'], why: 'Voluntary income has no invoice; completeness depends on collection controls that are often informal.', signal: 'Donation income vs campaigns/members diverging; cash collections unbanked or delayed.', required_response: 'Income vs member/campaign records; collection-to-bank reconciliation; dual-count evidence.' },
  { id: 'R49', typology_id: 'household', typology_label: 'Non-profit / public / households', title: 'Reserves masking a structural deficit; continuity assumed, not evidenced', focus_level: 'default', fraud_candidate: false, owner_cycles: ['EQ', 'CLOSE', 'FIN'], why: 'Reserves absorb deficits quietly until they run out; going concern is asserted from habit.', signal: 'Reserves falling year after year; budget deficits repeated; continuity buffer below policy.', required_response: 'Reserve movement vs result and policy norm; forecast and funding certainty challenge.' },
  { id: 'R50', typology_id: 'household', typology_label: 'Non-profit / public / households', title: 'Procurement, grants and board conflicts: spending directed to related parties', focus_level: 'default', fraud_candidate: true, owner_cycles: ['P2P', 'RP', 'PAY'], why: 'Governance is voluntary and conflicts are personal; procurement discipline is weaker than in companies.', signal: 'Suppliers linked to board/staff; grants without assessment records; single-quote awards.', required_response: 'Related-party scan of suppliers/grantees; award procedure inspection; declarations register.' },
];

// ============================================================================
// 5. Audit Methodology Settings & Snapshot (D14 / D15)
// ============================================================================

export interface AuditMethodologyChangeLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: 'update_risk_level' | 'add_firm_risk' | 'engagement_override' | 'reset_defaults';
  target_id: string;
  previous_value: string;
  new_value: string;
  reason: string;
}

export interface AuditMethodologyState {
  version: string;
  updated_at: string;
  risk_levels: Record<string, RiskFocusLevel>; // R01..R50 (+ firm custom risks)
  firm_custom_risks: CanonicalRiskItem[];
  changelog: AuditMethodologyChangeLogEntry[];
}

export interface EngagementMethodologyOverride {
  risk_id: string;
  disposition: 'applicable' | 'not_applicable' | 'applicable_immaterial';
  reason: string;
  actor: string;
  timestamp: string;
}

export interface EngagementMethodologySnapshot {
  pinned_at: string;
  methodology_version: string;
  typology_id: CanonicalTypologyId;
  risk_levels: Record<string, RiskFocusLevel>;
  overrides: EngagementMethodologyOverride[];
}

export function buildDefaultAuditMethodology(): AuditMethodologyState {
  const risk_levels: Record<string, RiskFocusLevel> = {};
  for (const r of CANONICAL_50_RISKS) {
    risk_levels[r.id] = r.focus_level;
  }
  return {
    version: 'v4.0-canonical',
    updated_at: new Date().toISOString(),
    risk_levels,
    firm_custom_risks: [],
    changelog: [
      {
        id: 'METH-INIT',
        timestamp: '2027-01-02T00:00:00.000Z',
        actor: 'System (Canonical v4)',
        action: 'reset_defaults',
        target_id: 'R01..R50',
        previous_value: 'none',
        new_value: 'Canonical v4 defaults (20 cycles, 12×20 matrix, R01–R50)',
        reason: 'Shipped Canonical v4 defaults signed off by Simon.',
      },
    ],
  };
}

// ============================================================================
// 6. Canonical Finding ID Derivation (5 required canonical fields)
// ============================================================================

export function inferCanonicalCycleFromWorkerOrRule(workerRole?: string, ruleCode?: string): CanonicalCycleCode {
  const r = (workerRole ?? '').toLowerCase();
  const code = (ruleCode ?? '').toUpperCase();
  if (r.includes('investment') || code.includes('INVST')) return 'INVST';
  if (r.includes('intangible') || code.includes('INTANG')) return 'INTANG';
  if (r.includes('fixed_assets') || code.includes('PPE')) return 'PPE';
  if (r.includes('other_expenses') || code.includes('OPEX')) return 'OPEX';
  if (r.includes('close_reporting') || code.includes('CLOSE')) return 'CLOSE';
  if (r.includes('loans') || code.includes('FIN')) return 'FIN';
  if (r.includes('tax') || code.includes('TAX')) return 'TAX';
  if (r.includes('equity') || code.includes('EQ')) return 'EQ';
  if (r.includes('provisions') || code.includes('PROV')) return 'PROV';
  if (r.includes('leases') || code.includes('LEASE')) return 'LEASE';
  if (r.includes('related_parties') || r.includes('consolidation') || code.includes('IC-') || code.includes('RP')) return 'RP';
  if (r.includes('ma_contract') || code.includes('CTR')) return 'CTR';
  if (r.includes('inventory') || code.includes('INV')) return 'INV';
  if (r.includes('payroll') || code.includes('PAY')) return 'PAY';
  if (r.includes('o2c') || r.includes('low_cpi_sales') || code.includes('O2C')) return 'O2C';
  if (r.includes('cash') || code.includes('CASH')) return 'CASH';
  if (r.includes('je_anomaly') || code.includes('JE-')) return 'NRJ';
  if (r.includes('fs_') || code.includes('FS-')) return 'CLOSE';
  return 'P2P';
}

export function buildCanonicalFindingFields(params: {
  workerRole?: string;
  ruleCode?: string;
  category?: string;
  title?: string;
  typologyId?: CanonicalTypologyId;
  existingDependencyTags?: string[];
  existingControlIds?: string[];
  existingSodRefs?: string[];
}): {
  dependency_tags: string[];
  typology_id: CanonicalTypologyId;
  cycle_id: CanonicalCycleCode;
  control_ids: string[];
  ideal_sod_refs: string[];
} {
  const cycle_id = inferCanonicalCycleFromWorkerOrRule(params.workerRole, params.ruleCode);
  const typology_id = params.typologyId ?? 'wholesale';
  const isSodOrFraud =
    params.category === 'suspected_fraud' ||
    params.category === 'operating_failure' ||
    params.category === 'sod_design_deficiency' ||
    /sod|bypass|iban|ghost|self[- ]?approv|fraud|segregat/i.test(params.title ?? '');

  const control_ids =
    params.existingControlIds && params.existingControlIds.length > 0
      ? params.existingControlIds.map((c) => (c.startsWith('CTRL-') ? c : `CTRL-${cycle_id}-01`))
      : [`CTRL-${cycle_id}-01`];

  const ideal_sod_refs =
    params.existingSodRefs && params.existingSodRefs.length > 0
      ? params.existingSodRefs
      : isSodOrFraud
        ? [`SOD-${cycle_id}-NP01`]
        : [];

  const depSet = new Set<string>(params.existingDependencyTags ?? []);
  depSet.add(`cycle:${cycle_id.toLowerCase()}`);
  depSet.add(`typology:${typology_id}`);
  if (isSodOrFraud) depSet.add('fraud');

  return {
    dependency_tags: Array.from(depSet),
    typology_id,
    cycle_id,
    control_ids,
    ideal_sod_refs,
  };
}
