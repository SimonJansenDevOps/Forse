import fs from 'node:fs';
import path from 'node:path';

export type SterreveldTypologyId =
  | 'trading_wholesale_retail'
  | 'manufacturing_industrial'
  | 'services'
  | 'construction_project'
  | 'agriculture'
  | 'financial'
  | 'transport_logistics'
  | 'hospitality'
  | 'it_software'
  | 'holding_group'
  | 'public_nonprofit'
  | 'mixed_other';

export const STERREVELD_TYPOLOGIES: Array<{ id: SterreveldTypologyId; label: string; coreModel: string }> = [
  { id: 'trading_wholesale_retail', label: 'Trading / Wholesale / Retail', coreModel: 'Buy-hold-sell goods flow; inventory & AP/AR cut-off central' },
  { id: 'manufacturing_industrial', label: 'Manufacturing / Industrial', coreModel: 'Raw materials → BOM/recipe production → WIP → finished goods' },
  { id: 'services', label: 'Services (Professional / Advisory)', coreModel: 'Time/milestone billing, WIP/accrued revenue, payroll dominance' },
  { id: 'construction_project', label: 'Construction / Project', coreModel: 'Long-term contracts, % completion, subcontractor invoicing' },
  { id: 'agriculture', label: 'Agriculture / Biological', coreModel: 'Seasonal harvest, biological valuation, yield/spillage' },
  { id: 'financial', label: 'Financial Services / Lending', coreModel: 'Interest margin, loan book, credit-loss provisions, regulatory capital' },
  { id: 'transport_logistics', label: 'Transport / Logistics', coreModel: 'Fleet/leases, freight billing, fuel/maintenance, route cut-off' },
  { id: 'hospitality', label: 'Hospitality / Food & Beverage', coreModel: 'High cash/POS volume, perishable inventory, tips/payroll' },
  { id: 'it_software', label: 'IT / Software / SaaS', coreModel: 'Subscriptions, deferred revenue, capitalized R&D / intangibles' },
  { id: 'holding_group', label: 'Holding / Group Entity', coreModel: 'Intercompany, investments, consolidation, management fees, loans' },
  { id: 'public_nonprofit', label: 'Public / Non-Profit', coreModel: 'Grants, restricted funds, procurement tenders, compliance' },
  { id: 'mixed_other', label: 'Mixed / Other', coreModel: 'Hybrid business model requiring explicit explanation & custom risk scoping' },
];

export type RiskLevel = 'Critical' | 'Elevated' | 'Standard' | 'Not expected';

export interface IdealApplicationControl {
  id: string;
  objective: string;
  rule_tolerance: string;
  enforcement: 'block' | 'warning';
  frequency: string;
  evidence_log: string;
  assertion: string;
  status: 'active' | 'deprecated';
  deprecation_reason?: string;
}

export interface IdealMonitoringControl {
  id: string;
  owner: string;
  frequency: string;
  kpi_threshold: string;
  evidence_of_review: string;
  escalation: string;
}

export interface IdealSodRow {
  function_name: string;
  forbidden_combinations: string[];
  risk: string;
  min_headcount: number;
  compensating_controls: string;
}

export interface IdealCycleSpec {
  id: string;
  name: string;
  presence: 'always' | 'conditional';
  detection_signal: string;
  objective: string;
  assertions: string[];
  flow_steps: Array<{ step: number; actor: string; system: string; document: string; action: string }>;
  sod_matrix: IdealSodRow[];
  application_controls: IdealApplicationControl[];
  monitoring_controls: IdealMonitoringControl[];
  measures: {
    preventative: string[];
    detective: string[];
    corrective: string[];
  };
  evidence_style: string;
  fraud_schemes: string[];
  red_flag_analytics: string[];
  bot_mandate_notes: string;
  typology_variations: string;
}

export interface IdealSystemVersionRecord {
  version: string;
  status: 'draft' | 'published' | 'archived';
  published_at: string;
  published_by: string;
  change_reason: string;
  cycles: IdealCycleSpec[];
  diff_vs_previous?: {
    from_version: string;
    added_controls: string[];
    changed_controls: string[];
    deprecated_controls: string[];
  };
}

export interface TypologyRiskCell {
  level: RiskLevel;
  common_risks: string[];
}

export interface IdealSystemChangelogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  version: string;
  reason: string;
}

interface PersistedIdealSystemDb {
  active_version: string;
  versions: IdealSystemVersionRecord[];
  draft: IdealCycleSpec[] | null;
  risk_profiles: Record<SterreveldTypologyId, Record<string, TypologyRiskCell>>;
  changelog: IdealSystemChangelogEntry[];
}

function makeCycle(
  id: string,
  code: string,
  name: string,
  presence: 'always' | 'conditional',
  detection_signal: string,
  objective: string,
  assertions: string[],
  controls: Array<[string, string, string, 'block' | 'warning', string]>,
  fraud_schemes: string[],
  red_flags: string[],
): IdealCycleSpec {
  return {
    id,
    name,
    presence,
    detection_signal,
    objective,
    assertions,
    flow_steps: [
      { step: 1, actor: 'Initiator', system: 'ERP Module', document: 'Source Request', action: `Initiate ${name} transaction with supporting documentation` },
      { step: 2, actor: 'Approver (Independent)', system: 'Workflow Engine', document: 'Approval Log', action: 'Verify authority matrix & supporting evidence before posting' },
      { step: 3, actor: 'Accountant / GL', system: 'General Ledger', document: 'Journal / Subledger', action: 'Post to GL & reconcile subledger to Trial Balance' },
      { step: 4, actor: 'Controller', system: 'Close Checklist', document: 'Reconciliation Sign-Off', action: 'Perform monthly monitoring & investigate exceptions' },
    ],
    sod_matrix: [
      {
        function_name: 'Initiate / Masterfile Create',
        forbidden_combinations: ['Approve / Release', 'Bank Settlement'],
        risk: `Unauthorized ${name} transaction or fictitious counterparty`,
        min_headcount: 2,
        compensating_controls: 'Independent monthly log review & director exception sign-off',
      },
      {
        function_name: 'Record / Post GL',
        forbidden_combinations: ['Custody of Asset / Cash', 'Approve Own Manual JE'],
        risk: 'Concealment of misappropriation or cutoff manipulation',
        min_headcount: 2,
        compensating_controls: 'Automated ERP 3-way match & quarterly independent reconciliation',
      },
    ],
    application_controls: controls.map(([cid, obj, rule, enf, assertion]) => ({
      id: cid,
      objective: obj,
      rule_tolerance: rule,
      enforcement: enf,
      frequency: 'Per transaction',
      evidence_log: `${code} ERP Audit Log / Primary Ledger Row`,
      assertion,
      status: 'active',
    })),
    monitoring_controls: [
      {
        id: `MON-${code}-01`,
        owner: 'Finance Controller',
        frequency: 'Monthly',
        kpi_threshold: '0 unresolved exceptions > €5,000',
        evidence_of_review: 'Signed monthly reconciliation & exception log',
        escalation: 'Escalate unresolved items > 10 business days to CFO / Audit Committee',
      },
    ],
    measures: {
      preventative: ['Role-based access control (RBAC) enforcing SoD', 'Automated ERP field & threshold validation'],
      detective: ['Monthly subledger-to-GL reconciliation', 'Automated exception & change-log analytics'],
      corrective: ['Mandatory root-cause remediation & adjusting journal approval', 'Access revocation upon SoD breach'],
    },
    evidence_style: 'Exact document/page/sheet/row/line + quoted value + expected vs shown',
    fraud_schemes,
    red_flag_analytics: red_flags,
    bot_mandate_notes: `Evaluate ${name} design vs operating effectiveness separately against Ideal System controls ${controls.map((c) => c[0]).join(', ')}.`,
    typology_variations: 'Intensity scales by Sterreveld typology risk profile (Critical / Elevated / Standard / Not expected).',
  };
}

export function buildShippedIdealCycles(): IdealCycleSpec[] {
  return [
    makeCycle(
      'order_to_receipt', 'O2R', 'Order to Receipt (O2C)', 'always',
      'Revenue / Trade Receivables TB accounts or Delivery Notes',
      'Ensure revenue is genuine, complete, accurately valued, and recorded in the correct period (Incoterms DAP/FOB).',
      ['Occurrence', 'Completeness', 'Cut-Off', 'Valuation', 'Accuracy'],
      [
        ['CTL-O2R-01', 'Credit limit & order approval', 'Block orders exceeding approved credit limit without Finance Manager override', 'block', 'Valuation'],
        ['CTL-O2R-02', 'Delivery-triggered invoicing & DAP cut-off', 'Invoice & recognize revenue only on verified Proof of Delivery date (0 days early)', 'block', 'Cut-Off'],
        ['CTL-O2R-03', 'Independent credit note approval', 'Credit notes > €2,500 require independent manager approval', 'block', 'Occurrence'],
      ],
      ['Premature year-end revenue recognition (channel stuffing)', 'Fictitious sales reversed via January credit notes'],
      ['Sales booked in Dec with Jan DAP delivery', 'Spike in credit notes in Q1', 'DSO deterioration > 15 days YoY'],
    ),
    makeCycle(
      'purchase_to_pay', 'P2P', 'Purchase to Pay (P2P)', 'always',
      'Trade Payables TB / AP Subledger / Vendor Master',
      'Ensure purchases are valid business expenses, 3-way matched, approved per matrix, and paid strictly to verified supplier IBANs.',
      ['Occurrence', 'Accuracy', 'Completeness', 'Rights & Obligations'],
      [
        ['CTL-P2P-01', 'Vendor master SoD (Creator != Approver)', 'System blocks same user creating and approving vendor or IBAN change', 'block', 'Occurrence'],
        ['CTL-P2P-02', '3-Way Match (PO + GRN + Invoice)', 'Block payment posting without matching PO & GRN (tolerance 2% / €500)', 'block', 'Accuracy'],
        ['CTL-P2P-03', 'Tiered Approval Matrix', '≤€25k Finance Manager; >€25k Director Ops; >€100k CFO; no self-approval', 'block', 'Occurrence'],
        ['CTL-P2P-04', 'IBAN Change Callback & 7-Day Hold', 'Mandatory independent callback + 7-day payment hold after any vendor IBAN change', 'block', 'Occurrence'],
        ['CTL-P2P-05', 'Duplicate Invoice Payment Block', 'Block identical vendor + invoice number + amount combinations', 'block', 'Accuracy'],
      ],
      ['Ghost vendor creation & self-approval', 'Temporary IBAN swap-and-revert to employee/director personal account', 'Duplicate invoice payment', 'Split invoicing just below €25k threshold'],
      ['Vendor paid within 7 days of IBAN change', 'Supplier IBAN matches employee expense claim IBAN', 'Multiple invoices just under €25,000', 'Non-PO/non-GRN wire transfers'],
    ),
    makeCycle(
      'cash_bank', 'CSH', 'Cash & Bank', 'always',
      'Bank / Cash TB accounts, Bank Statements (07), FS Note 7.5',
      'Ensure cash balances exist, are complete, accurately reconciled to bank statements, and payments are authorized with dual release.',
      ['Existence', 'Completeness', 'Valuation', 'Rights & Obligations'],
      [
        ['CTL-CSH-01', 'Dual Bank Payment Release', 'Payment batch creator cannot release bank wire in banking portal', 'block', 'Existence'],
        ['CTL-CSH-02', 'Monthly Bank-to-GL Reconciliation', 'Reconcile 100% of bank accounts to GL within 5 business days of month-end (€0 tolerance)', 'warning', 'Completeness'],
      ],
      ['Skimming / lapping of receipts', 'Unauthorized wire to personal or offshore IBAN'],
      ['Unmatched bank disbursements', 'Bank payee IBAN differs from vendor master / contract', 'Missing bank statement pages'],
    ),
    makeCycle(
      'investment', 'INVST', 'Investment & Treasury', 'conditional',
      'Financial fixed assets / securities / investment accounts in TB/FS',
      'Ensure investments are board-authorized, accurately valued, and impairment-tested.',
      ['Existence', 'Valuation', 'Presentation'],
      [
        ['CTL-INVST-01', 'Board Authorization for Investments', 'All investments > €50,000 require signed board resolution', 'block', 'Occurrence'],
        ['CTL-INVST-02', 'Annual Impairment & Fair Value Review', 'Document fair value / recoverable amount vs carrying value annually', 'warning', 'Valuation'],
      ],
      ['Unapproved related-party investments', 'Failure to record impairment on distressed subsidiaries'],
      ['Stale carrying values despite subsidiary losses', 'Missing board minutes for acquisitions'],
    ),
    makeCycle(
      'fixed_assets', 'FA', 'Fixed Assets (PPE)', 'conditional',
      'Fixed Asset / Tangible PPE TB accounts (2000) or FS Note 7.1',
      'Ensure PPE additions, disposals, and depreciation are authorized, accurate, and reconciled to physical assets.',
      ['Existence', 'Valuation', 'Completeness', 'Rights & Obligations'],
      [
        ['CTL-FA-01', 'CAPEX Authorization & Capitalization Threshold', 'Capitalize only items > €2,500 with approved CAPEX form', 'block', 'Valuation'],
        ['CTL-FA-02', 'Automated Depreciation & Rollforward Tie', 'Subledger depreciation and net book value tie 100% to GL & FS Note 7.1', 'warning', 'Accuracy'],
      ],
      ['Capitalizing routine opex to inflate EBITDA', 'Ghost assets not written off after disposal'],
      ['Sudden drop in depreciation rate', 'Repairs & maintenance capitalized at year-end'],
    ),
    makeCycle(
      'intangible_assets', 'INT', 'Intangible Assets & R&D', 'conditional',
      'Intangible / Goodwill / Capitalized R&D TB or FS accounts',
      'Ensure capitalized development costs and goodwill meet recognition criteria and annual impairment tests.',
      ['Existence', 'Valuation', 'Presentation'],
      [
        ['CTL-INT-01', 'IAS 38 / RJ 210 Capitalization Gate', 'Require technical feasibility & commercial viability memo before capitalizing R&D', 'block', 'Valuation'],
        ['CTL-INT-02', 'Annual Goodwill Impairment Model', 'Independent review of WACC & cash-flow assumptions annually', 'warning', 'Valuation'],
      ],
      ['Improper capitalization of research / operating salaries', 'Delayed goodwill write-down'],
      ['Rising capitalized R&D while revenue declines', 'Optimistic terminal growth rates'],
    ),
    makeCycle(
      'personnel_payroll', 'PAY', 'Personnel / Payroll', 'conditional',
      'Payroll / Salary / Employee TB accounts or HR/Payslip registers',
      'Ensure payroll disbursements go only to bona fide active employees at authorized rates with accurate tax withholdings.',
      ['Occurrence', 'Accuracy', 'Completeness', 'Cut-Off'],
      [
        ['CTL-PAY-01', 'HR vs Payroll Masterfile SoD', 'HR adds/terminates employees; Payroll calculates & cannot alter bank details', 'block', 'Occurrence'],
        ['CTL-PAY-02', 'Variance Review Prior to Payroll Release', 'Investigate month-over-month net payroll variance > 5% before bank release', 'warning', 'Accuracy'],
      ],
      ['Ghost employees on payroll', 'Unauthorized salary/bonus changes', 'Duplicate bank accounts across employees'],
      ['Shared IBAN between employee and vendor', 'Payments to terminated staff', 'Off-cycle manual bonus runs'],
    ),
    makeCycle(
      'other_expenses', 'OPEX', 'Other Operating Expenses & Claims', 'always',
      'Operating Expenses TB (6000-6900) or Expense Claims (14)',
      'Ensure operating expenses and employee/director claims are valid business costs, properly supported, and accurately accrued.',
      ['Occurrence', 'Completeness', 'Cut-Off', 'Classification'],
      [
        ['CTL-OPEX-01', 'Receipt & Independent Approval on Claims', 'All expense claims require original receipt + line-manager approval (no self-approval)', 'block', 'Occurrence'],
        ['CTL-OPEX-02', 'Year-End Accrual Cut-Off Review', 'Review January invoices > €5,000 for prior-year service periods', 'warning', 'Cut-Off'],
      ],
      ['Personal expenses disguised as business costs', 'Director claim IBAN reused for supplier diversion'],
      ['Round-sum consulting expenses without deliverables', 'Self-approved executive expense claims'],
    ),
    makeCycle(
      'inventory', 'INV', 'Inventory & Goods Movement', 'conditional',
      'Inventory TB (1500), FS Note 7.2, or Stock Movement CSVs',
      'Ensure full goods movement (Qty & Value) reconciles to Opening/Purchases/Closing specifications, valuation policy is consistent (FIFO/WAC), and NRV/obsolescence is adequate.',
      ['Existence', 'Completeness', 'Valuation', 'Cut-Off'],
      [
        ['CTL-INV-01', 'Opening / Purchases / Closing Spec Tie-Out', 'Opening, Purchases (GRN), and Closing stock totals must reconcile 100% to Stock List & FS Note 7.2', 'block', 'Completeness'],
        ['CTL-INV-02', 'Valuation Policy Consistency (FIFO/WAC) & NRV', 'Valuation method in §2 Policy must match Note 7.2; slow/obsolete stock provided to NRV', 'warning', 'Valuation'],
        ['CTL-INV-03', 'Negative Stock & Cut-Off Block', 'ERP prevents negative inventory postings and enforces GRN/dispatch period cut-off', 'block', 'Cut-Off'],
      ],
      ['Overstated closing stock to inflate gross margin', 'Unrecorded shrinkage/theft', 'Policy mismatch masking valuation shift'],
      ['Unreconciled Opening/Purchases/Closing stock gap', 'Negative SKU balances', 'DIO spike with flat obsolescence reserve'],
    ),
    makeCycle(
      'routine_journals', 'RJE', 'Routine / Automated Journals', 'always',
      'Automated subledger-to-GL Journal Entries (03)',
      'Ensure automated interface postings from AP, AR, Payroll, and Inventory transfer completely and accurately to GL.',
      ['Completeness', 'Accuracy'],
      [
        ['CTL-RJE-01', 'Subledger-to-GL Batch Control Totals', 'System rejects unbalanced batches (Debits must equal Credits to €0.00)', 'block', 'Accuracy'],
      ],
      ['Suppression of automated subledger error suspense accounts'],
      ['Growing suspense / clearing account balances at period end'],
    ),
    makeCycle(
      'non_routine_journals', 'NRJE', 'Non-Routine / Manual Journals', 'always',
      'Manual Journal Entries in JE Export (03)',
      'Prevent management override of controls via unauthorized, unsupported, or backdated manual journal entries.',
      ['Occurrence', 'Accuracy', 'Cut-Off', 'Classification'],
      [
        ['CTL-NRJE-01', 'Manual JE Poster != Approver SoD', 'ERP enforces independent approval on all manual journals before GL posting', 'block', 'Occurrence'],
        ['CTL-NRJE-02', 'Top-Side / Weekend / Round-Sum Review', 'Flag all weekend, holiday, or round-sum manual JEs > €10,000 for controller review', 'warning', 'Occurrence'],
      ],
      ['Management override via late manual revenue or expense reclass JEs'],
      ['Manual entries to revenue (8xxx) at year-end', 'Round-sum weekend postings', 'Self-approved manual JEs'],
    ),
    makeCycle(
      'loans_financing', 'LOAN', 'Loans & Financing', 'conditional',
      'Bank Loan / Borrowing TB (4200) or FS Note 7.7 / Covenants',
      'Ensure borrowings, interest expense, repayments, and bank covenant ratios are complete, accurate, and properly classified current vs non-current.',
      ['Completeness', 'Valuation', 'Classification', 'Presentation'],
      [
        ['CTL-LOAN-01', 'Bank Confirmation & Amortization Schedule Tie', 'Reconcile principal, accrued interest, and current maturity to lender statement', 'warning', 'Valuation'],
        ['CTL-LOAN-02', 'Quarterly Covenant Headroom Monitoring', 'Track Net Debt/EBITDA and Interest Cover against facility limits', 'warning', 'Presentation'],
      ],
      ['Omitting debt covenants breach to avoid reclassification to current liabilities'],
      ['Net Debt/EBITDA approaching or breaching covenant ceiling', 'Unexplained interest rate spikes'],
    ),
    makeCycle(
      'tax', 'TAX', 'Taxation (CIT & VAT)', 'conditional',
      'Tax TB accounts, FS P&L Income Tax, or VAT filings',
      'Ensure corporate income tax, deferred tax, and VAT returns reconcile to statutory filings and financial statements.',
      ['Completeness', 'Accuracy', 'Valuation'],
      [
        ['CTL-TAX-01', 'Effective Tax Rate & VAT Return Reconciliation', 'Reconcile statutory tax rate to effective rate and VAT returns to GL turnover', 'warning', 'Accuracy'],
      ],
      ['Understating VAT or corporate tax liabilities'],
      ['Unexplained gap between statutory and effective tax rate', 'Late tax filings / penalties'],
    ),
    makeCycle(
      'equity', 'EQ', 'Equity & Reserves', 'conditional',
      'Share Capital / Retained Earnings TB (5000/5100) or FS Equity Statement',
      'Ensure share issues, dividends, and retained earnings rollforwards match legal deeds and shareholder resolutions.',
      ['Existence', 'Accuracy', 'Presentation'],
      [
        ['CTL-EQ-01', 'Equity Rollforward & Dividend Resolution Tie', 'Opening Equity + Net Profit − Approved Dividends = Closing Equity (€0 variance)', 'block', 'Accuracy'],
      ],
      ['Unauthorized dividend distributions violating solvency tests'],
      ['Direct postings to retained earnings bypassing P&L'],
    ),
    makeCycle(
      'provisions', 'PROV', 'Provisions & Contingencies', 'conditional',
      'Provision / Warranty / Legal Claim TB accounts or Legal Letters',
      'Ensure present obligations are recognized completely and valued reliably without cookie-jar reserve manipulation.',
      ['Completeness', 'Valuation', 'Existence'],
      [
        ['CTL-PROV-01', 'Legal & Warranty Estimate Documentation', 'Support every provision movement with signed legal/management estimate memo', 'warning', 'Valuation'],
      ],
      ['Cookie-jar reserve releases to smooth earnings', 'Omission of known litigation liabilities'],
      ['Large unsubstantiated provision releases in Q4'],
    ),
    makeCycle(
      'leases', 'LSE', 'Leases (IFRS 16 / Operating)', 'conditional',
      'Lease / ROU Asset TB accounts or Lease Contracts',
      'Ensure lease commitments, right-of-use assets, and lease liabilities are complete and accurately discounted.',
      ['Completeness', 'Valuation', 'Presentation'],
      [
        ['CTL-LSE-01', 'Complete Lease Register & Discount Rate Review', 'Reconcile all recurring rental payments to lease register annually', 'warning', 'Completeness'],
      ],
      ['Off-balance-sheet lease omission'],
      ['Recurring rent expenses not present in lease disclosure'],
    ),
    makeCycle(
      'related_parties_consolidation', 'RPC', 'Related Parties / Intercompany & Consolidation', 'conditional',
      'Intercompany TB (1450/4100), IC-001, Group Entities, or Director Transactions',
      'Ensure intercompany balances eliminate within tolerance and related-party transactions are arm’s-length and disclosed.',
      ['Completeness', 'Accuracy', 'Presentation'],
      [
        ['CTL-RPC-01', 'Intercompany Reconciliation & Elimination', 'Intercompany balances must agree within €5,000 tolerance prior to consolidation', 'block', 'Accuracy'],
        ['CTL-RPC-02', 'Related-Party Register & Director Cross-Check', 'Cross-check director/shareholder bank accounts against supplier masterfile', 'warning', 'Occurrence'],
      ],
      ['Undisclosed related-party diversion', 'Uneliminated intercompany profit inflation'],
      ['IC mismatch > €5,000', 'Director IBAN appearing in vendor payments'],
    ),
    makeCycle(
      'contracts_ma', 'CTR', 'Contracts & M&A Agreements', 'conditional',
      'Supplier Framework Agreements (10) or M&A Contracts',
      'Ensure key contractual clauses (official IBANs, liability caps, completion obligations) are honored and disclosed.',
      ['Rights & Obligations', 'Presentation', 'Valuation'],
      [
        ['CTL-CTR-01', 'Contract Clause & Official IBAN Verification', 'Match payment IBANs and pricing terms against signed master agreements', 'warning', 'Occurrence'],
      ],
      ['Paying uncontracted bank accounts', 'Undisclosed uncapped completion liabilities'],
      ['Bank wire IBAN contradicts signed framework agreement clause'],
    ),
    makeCycle(
      'manufacturing_production', 'MFG', 'Manufacturing & Production', 'conditional',
      'Manufacturing typology, BOM/Recipe CSVs, WIP accounts, or Production Memos',
      'Ensure BOM/recipe mixes agree at total level (including acceptable spillage per recipe), WIP ageing is accurate, and idle overhead is expensed.',
      ['Valuation', 'Accuracy', 'Completeness'],
      [
        ['CTL-MFG-01', 'Recipe Mix & Acceptable Spillage Reconciliation', 'Total input less acceptable spillage per recipe must agree to actual output at total level', 'warning', 'Accuracy'],
        ['CTL-MFG-02', 'Standard Cost Variance & Overhead Absorption Review', 'Expense abnormal scrap and idle capacity overhead per IAS 2 / RJ 220', 'warning', 'Valuation'],
      ],
      ['Capitalizing idle factory overhead into inventory', 'Hiding raw material theft as normal production scrap'],
      ['Actual scrap % exceeds recipe acceptable spillage', 'Stale WIP batches > 90 days', 'Large unfavorable usage variances'],
    ),
  ];
}

export function buildShippedRiskProfiles(cycles: IdealCycleSpec[]): Record<SterreveldTypologyId, Record<string, TypologyRiskCell>> {
  const matrix = {} as Record<SterreveldTypologyId, Record<string, TypologyRiskCell>>;
  for (const t of STERREVELD_TYPOLOGIES) {
    matrix[t.id] = {};
    for (const c of cycles) {
      let level: RiskLevel = c.presence === 'always' ? 'Standard' : 'Not expected';
      if (t.id === 'trading_wholesale_retail') {
        if (['purchase_to_pay', 'order_to_receipt', 'inventory', 'cash_bank'].includes(c.id)) level = 'Critical';
        else if (['non_routine_journals', 'fixed_assets', 'loans_financing', 'related_parties_consolidation', 'contracts_ma'].includes(c.id)) level = 'Elevated';
      } else if (t.id === 'manufacturing_industrial') {
        if (['inventory', 'manufacturing_production', 'purchase_to_pay', 'fixed_assets'].includes(c.id)) level = 'Critical';
        else if (['order_to_receipt', 'cash_bank', 'non_routine_journals', 'personnel_payroll', 'loans_financing'].includes(c.id)) level = 'Elevated';
      } else if (t.id === 'services' || t.id === 'it_software') {
        if (['order_to_receipt', 'personnel_payroll', 'cash_bank', 'non_routine_journals'].includes(c.id)) level = 'Critical';
        else if (['intangible_assets', 'purchase_to_pay', 'contracts_ma'].includes(c.id)) level = 'Elevated';
        if (c.id === 'inventory' || c.id === 'manufacturing_production') level = 'Not expected';
      } else if (t.id === 'holding_group') {
        if (['investment', 'related_parties_consolidation', 'loans_financing', 'equity', 'non_routine_journals'].includes(c.id)) level = 'Critical';
        if (c.id === 'inventory' || c.id === 'manufacturing_production') level = 'Not expected';
      } else if (t.id === 'construction_project') {
        if (['order_to_receipt', 'purchase_to_pay', 'contracts_ma', 'provisions'].includes(c.id)) level = 'Critical';
        else if (['personnel_payroll', 'inventory', 'loans_financing'].includes(c.id)) level = 'Elevated';
      } else if (t.id === 'transport_logistics') {
        if (['fixed_assets', 'leases', 'order_to_receipt', 'purchase_to_pay'].includes(c.id)) level = 'Critical';
        else if (['personnel_payroll', 'cash_bank', 'loans_financing'].includes(c.id)) level = 'Elevated';
      } else if (t.id === 'hospitality') {
        if (['cash_bank', 'inventory', 'personnel_payroll', 'purchase_to_pay'].includes(c.id)) level = 'Critical';
      } else {
        if (['purchase_to_pay', 'order_to_receipt', 'cash_bank', 'non_routine_journals'].includes(c.id)) level = 'Elevated';
      }

      matrix[t.id][c.id] = {
        level,
        common_risks: c.fraud_schemes.slice(0, 2),
      };
    }
  }
  return matrix;
}

export class IdealSystemManager {
  private readonly filePath: string;
  private db: PersistedIdealSystemDb;
  private logSeq = 0;

  constructor(customPath?: string) {
    this.filePath = customPath ?? path.resolve(process.cwd(), 'data', 'ideal-system.json');
    this.db = this.load();
    this.logSeq = this.db.changelog.length;
  }

  private load(): PersistedIdealSystemDb {
    if (fs.existsSync(this.filePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as PersistedIdealSystemDb;
        if (parsed.versions && parsed.versions.length > 0) return parsed;
      } catch {
        // fall through to seed
      }
    }
    const cycles = buildShippedIdealCycles();
    const now = new Date().toISOString();
    const seeded: PersistedIdealSystemDb = {
      active_version: 'v1',
      versions: [
        {
          version: 'v1',
          status: 'published',
          published_at: now,
          published_by: 'System Seed (Forse Cycles Goby Standard — 19 Cycles)',
          change_reason: 'Initial shipped Ideal System library (19 cycles, SoD matrices, application & monitoring controls)',
          cycles,
        },
      ],
      draft: null,
      risk_profiles: buildShippedRiskProfiles(cycles),
      changelog: [
        {
          id: 'ISLOG-0001',
          timestamp: now,
          actor: 'System Seed',
          action: 'PUBLISHED_INITIAL',
          version: 'v1',
          reason: 'Seeded 19-cycle Ideal System and 12×19 Sterreveld Typology Risk Profiles matrix.',
        },
      ],
    };
    this.flush(seeded);
    return seeded;
  }

  private flush(target: PersistedIdealSystemDb = this.db): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(target, null, 2), 'utf-8');
  }

  private log(actor: string, action: string, version: string, reason: string): void {
    this.logSeq += 1;
    this.db.changelog.push({
      id: `ISLOG-${String(this.logSeq).padStart(4, '0')}`,
      timestamp: new Date().toISOString(),
      actor,
      action,
      version,
      reason,
    });
  }

  public getActiveVersionRecord(): IdealSystemVersionRecord {
    return (
      this.db.versions.find((v) => v.version === this.db.active_version) ??
      this.db.versions[this.db.versions.length - 1]
    );
  }

  public getState() {
    const active = this.getActiveVersionRecord();
    return {
      active_version: active.version,
      active_cycles: active.cycles,
      draft_cycles: this.db.draft,
      has_draft: this.db.draft !== null,
      versions: this.db.versions.map((v) => ({
        version: v.version,
        status: v.status,
        published_at: v.published_at,
        published_by: v.published_by,
        change_reason: v.change_reason,
        controls_count: v.cycles.reduce((s, c) => s + c.application_controls.length, 0),
        diff_vs_previous: v.diff_vs_previous,
      })),
      typologies: STERREVELD_TYPOLOGIES,
      risk_profiles: this.db.risk_profiles,
      changelog: this.db.changelog.slice().reverse(),
    };
  }

  public saveDraftControl(opts: {
    cycle_id: string;
    control: IdealApplicationControl;
    actor: string;
  }): IdealCycleSpec[] {
    const base = this.db.draft
      ? (JSON.parse(JSON.stringify(this.db.draft)) as IdealCycleSpec[])
      : (JSON.parse(JSON.stringify(this.getActiveVersionRecord().cycles)) as IdealCycleSpec[]);
    const cycle = base.find((c) => c.id === opts.cycle_id);
    if (!cycle) throw new Error(`Unknown Ideal System cycle: ${opts.cycle_id}`);

    const idx = cycle.application_controls.findIndex((c) => c.id === opts.control.id);
    if (idx >= 0) {
      cycle.application_controls[idx] = opts.control;
    } else {
      cycle.application_controls.push(opts.control);
    }
    this.db.draft = base;
    this.log(opts.actor, 'DRAFT_CONTROL_UPDATED', `${this.db.active_version}-draft`, `Updated control ${opts.control.id} in ${cycle.name}`);
    this.flush();
    return base;
  }

  public publishDraft(actor: string, reason: string): IdealSystemVersionRecord {
    if (!this.db.draft) {
      throw new Error('No draft changes to publish.');
    }
    const prev = this.getActiveVersionRecord();
    const prevNum = Number(prev.version.replace(/^v/i, '')) || this.db.versions.length;
    const nextVer = `v${prevNum + 1}`;

    // Compute exact control diff vs previous published version
    const prevMap = new Map<string, IdealApplicationControl>();
    for (const c of prev.cycles) for (const ctrl of c.application_controls) prevMap.set(ctrl.id, ctrl);

    const added: string[] = [];
    const changed: string[] = [];
    const deprecated: string[] = [];
    for (const c of this.db.draft) {
      for (const ctrl of c.application_controls) {
        const old = prevMap.get(ctrl.id);
        if (!old) added.push(`${ctrl.id} (${c.name})`);
        else if (old.status !== 'deprecated' && ctrl.status === 'deprecated') deprecated.push(`${ctrl.id} (${c.name})`);
        else if (JSON.stringify(old) !== JSON.stringify(ctrl)) changed.push(`${ctrl.id} (${c.name})`);
      }
    }

    for (const v of this.db.versions) {
      if (v.status === 'published') v.status = 'archived';
    }

    const record: IdealSystemVersionRecord = {
      version: nextVer,
      status: 'published',
      published_at: new Date().toISOString(),
      published_by: actor,
      change_reason: reason || `Published ${nextVer}`,
      cycles: this.db.draft,
      diff_vs_previous: {
        from_version: prev.version,
        added_controls: added,
        changed_controls: changed,
        deprecated_controls: deprecated,
      },
    };
    this.db.versions.push(record);
    this.db.active_version = nextVer;
    this.db.draft = null;
    this.log(actor, 'PUBLISHED_VERSION', nextVer, `${reason} (+${added.length} added, ~${changed.length} changed, -${deprecated.length} deprecated)`);
    this.flush();
    return record;
  }

  public rollbackToVersion(targetVersion: string, actor: string, reason: string): IdealSystemVersionRecord {
    const found = this.db.versions.find((v) => v.version === targetVersion);
    if (!found) throw new Error(`Ideal System version ${targetVersion} not found`);
    for (const v of this.db.versions) v.status = v.version === targetVersion ? 'published' : 'archived';
    this.db.active_version = targetVersion;
    this.db.draft = null;
    this.log(actor, 'ROLLBACK', targetVersion, reason || `Rolled back active Ideal System to ${targetVersion}`);
    this.flush();
    return found;
  }

  public updateRiskProfileCell(opts: {
    typology: SterreveldTypologyId;
    cycle_id: string;
    level: RiskLevel;
    common_risks?: string[];
    actor: string;
  }) {
    if (!this.db.risk_profiles[opts.typology]) {
      this.db.risk_profiles[opts.typology] = {};
    }
    const prev = this.db.risk_profiles[opts.typology][opts.cycle_id];
    this.db.risk_profiles[opts.typology][opts.cycle_id] = {
      level: opts.level,
      common_risks: opts.common_risks ?? prev?.common_risks ?? [],
    };
    this.log(
      opts.actor,
      'RISK_PROFILE_UPDATED',
      this.db.active_version,
      `Set ${opts.typology} × ${opts.cycle_id} = ${opts.level}`,
    );
    this.flush();
    return this.db.risk_profiles;
  }

  public resetRiskProfiles(actor: string) {
    this.db.risk_profiles = buildShippedRiskProfiles(this.getActiveVersionRecord().cycles);
    this.log(actor, 'RISK_PROFILES_RESET', this.db.active_version, 'Reset 12×19 Typology Risk Profiles to shipped defaults.');
    this.flush();
    return this.db.risk_profiles;
  }
}
