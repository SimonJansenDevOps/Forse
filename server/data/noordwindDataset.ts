import type { Brief } from '../../shared/schemas.js';

export interface TrialBalanceLine {
  id: string;
  account_code: string;
  account_name: string;
  category: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense';
  debit: number;
  credit: number;
  prior_year_balance: number;
}

export interface VendorRecord {
  id: string;
  name: string;
  country: string;
  iban: string;
  address: string;
  created_by: string;
  approved_by: string;
  created_date: string;
  bank_changed_date: string | null;
  status: 'active' | 'flagged' | 'dormant';
}

export interface ApTransaction {
  id: string;
  date: string;
  vendor_id: string;
  vendor_name: string;
  invoice_no: string;
  po_id: string | null;
  grn_id: string | null;
  amount: number;
  currency: string;
  created_by: string;
  approved_by: string;
  approver_role: 'AP Clerk' | 'Procurement Manager' | 'Finance Controller' | 'CFO';
  payment_date: string;
  description: string;
}

export interface JournalEntryLine {
  id: string;
  batch_id: string;
  date: string;
  day_of_week: string;
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
  entry_type: 'automated' | 'manual';
  posted_by: string;
  description: string;
  reference: string;
}

export interface ShipmentRecord {
  id: string;
  customer: string;
  invoice_no: string;
  invoice_date: string;
  delivery_date: string;
  incoterms: string;
  amount: number;
  je_ref: string;
}

export interface IntercompanyRecord {
  id: string;
  entity_a: string;
  entity_b: string;
  account_type: string;
  entity_a_balance: number;
  entity_b_balance: number;
  tolerance: number;
  elimination_ref: string;
  notes: string;
}

export interface CashFlowSchedule {
  period: string;
  net_income: number;
  operating_cash_flow: number;
  prior_operating_cash_flow: number;
  total_debt: number;
  prior_total_debt: number;
  ebitda: number;
  cash_and_equivalents: number;
  accounts_receivable: number;
  prior_accounts_receivable: number;
  revenue: number;
  prior_revenue: number;
  covenant_max_net_debt_to_ebitda: number;
}

export interface ProcessControlDoc {
  id: string;
  cycle: 'P2P' | 'O2C' | 'R2R';
  step_order: number;
  step_name: string;
  owner_role: string;
  control_description: string;
  threshold_eur?: number;
}

export interface ContractClause {
  id: string;
  page: number;
  section: string;
  title: string;
  text: string;
  monetary_exposure_eur: number;
}

export interface NoordwindDataset {
  brief: Brief;
  trial_balance: TrialBalanceLine[];
  vendors: VendorRecord[];
  ap_transactions: ApTransaction[];
  journal_entries: JournalEntryLine[];
  shipments: ShipmentRecord[];
  intercompany: IntercompanyRecord[];
  cash_flow: CashFlowSchedule;
  process_docs: ProcessControlDoc[];
  ma_contract: {
    title: string;
    target: string;
    purchase_price_eur: number;
    clauses: ContractClause[];
  };
}

export const NOORDWIND_BRIEF: Brief = {
  engagement: 'FY 2025 Statutory Financial Statement & Fraud-Risk Audit — Noordwind Trading BV',
  client_synthetic: 'Noordwind Trading BV (Synthetic Mid-Market Maritime & Industrial Distributor, Rotterdam, NL)',
  period: 'FY 2025 (2025-01-01 to 2025-12-31)',
  currency: 'EUR',
  materiality: 100_000,
  performance_materiality: 75_000,
  trivial_threshold: 5_000,
  processes: [
    'Procure-to-Pay (P2P)',
    'Order-to-Cash (O2C)',
    'Record-to-Report (R2R / Journal Entries)',
    'Group Consolidation (Intercompany)',
    'M&A Acquisition Review (Kustlijn Distribution BV)',
  ],
  documents: [
    'Trial Balance FY2025 (TB-01..TB-18)',
    'General Ledger Journal Entries (200 lines: JE-0001..JE-0200)',
    'Accounts Payable Subledger (80 transactions: AP-001..AP-080)',
    'Vendor Master Register (V-1001..V-1017, V-1042, V-1099)',
    'Year-End O2C Shipment & Delivery Log (SHP-9901..SHP-9922)',
    'Group Intercompany Reconciliation Schedule (IC-001..IC-002)',
    'Cash Flow & Debt Covenant Summary FY2025 (CF-2025)',
    'P2P & O2C Internal Control Process Narratives (CTL-P2P-01..CTL-O2C-04)',
    'Draft Share Purchase Agreement — Kustlijn Distribution BV (CLAUSE-1.1..CLAUSE-6.2)',
  ],
  questions: [
    'Are Trial Balance, JE ledger, and AP subledger complete and mathematically balanced?',
    'Are there P2P fraud indicators: duplicate payments, ghost vendors, SoD breaches, or approval bypasses?',
    'Are there unusual manual journal entries, round-sum overrides, or year-end revenue cut-off manipulations?',
    'Do group intercompany balances reconcile within €5,000 tolerance?',
    'Does cash flow / debt trajectory indicate going-concern or covenant-headroom stress?',
    'Does the Kustlijn M&A agreement contain severe completion-risk or uncapped liability clauses?',
  ],
  missing_information: [
    'Signed 2025 Delegation-of-Authority (DoA) temporary deputy approval addendum for Q3/Q4 was not provided in the data room.',
    'Counterparty confirmation letter from Noordwind Logistics GmbH for year-end intercompany balance IC-001 is still pending.',
  ],
};

// Balanced Trial Balance (Total Debits = Total Credits = €30,850,000)
const TRIAL_BALANCE: TrialBalanceLine[] = [
  { id: 'TB-1000', account_code: '1000', account_name: 'Cash and Cash Equivalents', category: 'Asset', debit: 640_000, credit: 0, prior_year_balance: 1_180_000 },
  { id: 'TB-1200', account_code: '1200', account_name: 'Accounts Receivable — Trade', category: 'Asset', debit: 3_420_000, credit: 0, prior_year_balance: 2_310_000 },
  { id: 'TB-1300', account_code: '1300', account_name: 'Inventory — Maritime Equipment', category: 'Asset', debit: 4_180_000, credit: 0, prior_year_balance: 3_790_000 },
  { id: 'TB-1450', account_code: '1450', account_name: 'Intercompany Receivable (Logistics GmbH)', category: 'Asset', debit: 485_000, credit: 0, prior_year_balance: 340_000 },
  { id: 'TB-1460', account_code: '1460', account_name: 'Intercompany Receivable (Benelux NV)', category: 'Asset', debit: 210_000, credit: 0, prior_year_balance: 195_000 },
  { id: 'TB-1600', account_code: '1600', account_name: 'Property, Plant & Equipment (Net)', category: 'Asset', debit: 5_920_000, credit: 0, prior_year_balance: 5_650_000 },
  { id: 'TB-2000', account_code: '2000', account_name: 'Accounts Payable — Trade', category: 'Liability', debit: 0, credit: 2_145_000, prior_year_balance: 1_910_000 },
  { id: 'TB-2150', account_code: '2150', account_name: 'Accrued Liabilities & Provisions', category: 'Liability', debit: 0, credit: 890_000, prior_year_balance: 640_000 },
  { id: 'TB-2500', account_code: '2500', account_name: 'Senior Revolving Credit Facility', category: 'Liability', debit: 0, credit: 5_150_000, prior_year_balance: 3_800_000 },
  { id: 'TB-3000', account_code: '3000', account_name: 'Share Capital & Retained Earnings', category: 'Equity', debit: 0, credit: 6_120_000, prior_year_balance: 5_710_000 },
  { id: 'TB-4000', account_code: '4000', account_name: 'Revenue — Product & Distribution Sales', category: 'Revenue', debit: 0, credit: 16_545_000, prior_year_balance: 15_400_000 },
  { id: 'TB-5000', account_code: '5000', account_name: 'Cost of Goods Sold', category: 'Expense', debit: 10_420_000, credit: 0, prior_year_balance: 9_860_000 },
  { id: 'TB-6100', account_code: '6100', account_name: 'Payroll & Benefits Expense', category: 'Expense', debit: 2_980_000, credit: 0, prior_year_balance: 2_840_000 },
  { id: 'TB-6200', account_code: '6200', account_name: 'Warehouse & Freight Logistics', category: 'Expense', debit: 1_245_000, credit: 0, prior_year_balance: 1_190_000 },
  { id: 'TB-6400', account_code: '6400', account_name: 'External Consulting & Advisory Fees', category: 'Expense', debit: 685_000, credit: 0, prior_year_balance: 310_000 },
  { id: 'TB-6600', account_code: '6600', account_name: 'Depreciation & Amortization', category: 'Expense', debit: 420_000, credit: 0, prior_year_balance: 405_000 },
  { id: 'TB-6800', account_code: '6800', account_name: 'Interest & Financing Expense', category: 'Expense', debit: 245_000, credit: 0, prior_year_balance: 175_000 },
];
// Check sum:
// Debits = 640k+3420k+4180k+485k+210k+5920k + 10420k+2980k+1245k+685k+420k+245k = 14,855,000 + 15,995,000 = 30,850,000
// Credits = 2145k+890k+5150k+6120k+16545k = 30,850,000

const VENDORS: VendorRecord[] = [
  { id: 'V-1001', name: 'Maasvlakte Marine Parts BV', country: 'NL', iban: 'NL42INGB0004128891', address: 'Europaweg 14, Rotterdam', created_by: 'a.dewit', approved_by: 'k.hendriks', created_date: '2022-03-11', bank_changed_date: null, status: 'active' },
  { id: 'V-1002', name: 'Rijnstaal Industrial Supply BV', country: 'NL', iban: 'NL18ABNA0481920344', address: 'Waalhaven Oostzijde 88, Rotterdam', created_by: 'a.dewit', approved_by: 'k.hendriks', created_date: '2021-07-19', bank_changed_date: null, status: 'active' },
  { id: 'V-1003', name: 'Antwerp Freight Carriers NV', country: 'BE', iban: 'BE68539007547034', address: 'Noorderlaan 120, Antwerp', created_by: 's.visser', approved_by: 'k.hendriks', created_date: '2022-11-04', bank_changed_date: null, status: 'active' },
  { id: 'V-1004', name: 'Nordsee Hydraulics GmbH', country: 'DE', iban: 'DE89370400440532013000', address: 'Am Sandtorkai 41, Hamburg', created_by: 'a.dewit', approved_by: 'k.hendriks', created_date: '2023-01-15', bank_changed_date: null, status: 'active' },
  { id: 'V-1005', name: 'Delta Packaging Systems BV', country: 'NL', iban: 'NL91RABO0314829102', address: 'Bunschotenweg 22, Rotterdam', created_by: 's.visser', approved_by: 'k.hendriks', created_date: '2022-06-08', bank_changed_date: null, status: 'active' },
  { id: 'V-1006', name: 'Kustwacht Safety Gear BV', country: 'NL', iban: 'NL55INGB0007721904', address: 'Vlaardingenlaan 9, Schiedam', created_by: 'a.dewit', approved_by: 'r.smit', created_date: '2023-04-20', bank_changed_date: null, status: 'active' },
  { id: 'V-1007', name: 'EuroDock IT Services BV', country: 'NL', iban: 'NL77ABNA0599182736', address: 'Weena 290, Rotterdam', created_by: 's.visser', approved_by: 'r.smit', created_date: '2021-09-30', bank_changed_date: null, status: 'active' },
  { id: 'V-1008', name: 'Schelde Lubrication Oils NV', country: 'BE', iban: 'BE22001789234110', address: 'Havenstraat 5, Ghent', created_by: 'a.dewit', approved_by: 'k.hendriks', created_date: '2022-02-14', bank_changed_date: null, status: 'active' },
  { id: 'V-1009', name: 'Bremen Valve & Pump AG', country: 'DE', iban: 'DE44290501010011223344', address: 'Überseering 18, Bremen', created_by: 's.visser', approved_by: 'k.hendriks', created_date: '2023-08-12', bank_changed_date: null, status: 'active' },
  { id: 'V-1010', name: 'Zuid-Holland Energy Utilities BV', country: 'NL', iban: 'NL33RABO0192837465', address: 'Delftseplein 30, Rotterdam', created_by: 'a.dewit', approved_by: 'r.smit', created_date: '2020-05-01', bank_changed_date: null, status: 'active' },
  { id: 'V-1011', name: 'Rijnmond Equipment Rental BV', country: 'NL', iban: 'NL64INGB0005182930', address: 'Albert Plesmanweg 45, Rotterdam', created_by: 'a.dewit', approved_by: 'k.hendriks', created_date: '2023-02-09', bank_changed_date: null, status: 'active' },
  { id: 'V-1012', name: 'Vopak Cold-Chain Storage BV', country: 'NL', iban: 'NL12ABNA0412345678', address: 'Westerlaan 10, Rotterdam', created_by: 's.visser', approved_by: 'r.smit', created_date: '2021-10-18', bank_changed_date: null, status: 'active' },
  { id: 'V-1042', name: 'HavenTech Logistics BV', country: 'NL', iban: 'NL28RABO0388492011', address: 'Maashaven Zuidzijde 2, Rotterdam', created_by: 'a.dewit', approved_by: 'k.hendriks', created_date: '2022-08-22', bank_changed_date: null, status: 'active' },
  // Planted ERR-02: Ghost Vendor (same creator & approver j.vermeer, bank changed 3 days before €68,400 payout, PO Box address)
  { id: 'V-1099', name: 'Nordic Maritime Advisory Ltd', country: 'CY', iban: 'CY17002001280000001200527600', address: 'PO Box 41892, Limassol (Unverified Virtual Office)', created_by: 'j.vermeer', approved_by: 'j.vermeer', created_date: '2025-10-02', bank_changed_date: '2025-10-15', status: 'active' },
];

function pad(n: number, len: number): string {
  return String(n).padStart(len, '0');
}

function generateApTransactions(): ApTransaction[] {
  const regularVendors = VENDORS.filter((v) => v.id !== 'V-1099' && v.id !== 'V-1042');
  const descriptions = [
    'Marine diesel engine spare parts',
    'Container port haulage & drayage',
    'Hydraulic valve replacement batch',
    'Industrial pallet & shrinkwrap consumables',
    'Protective maritime crew safety kits',
    'ERP cloud hosting & warehouse scanner support',
    'Synthetic marine turbine lubricants',
    'High-pressure deck pump assembly',
    'Rotterdam depot electricity & gas',
    'Forklift & crane quarterly lease',
    'Cold-chain bonded warehouse storage',
  ];

  const txs: ApTransaction[] = [];
  for (let i = 1; i <= 80; i++) {
    const id = `AP-${pad(i, 3)}`;

    // ERR-01: Duplicate payment (AP-034 and AP-035)
    if (i === 34 || i === 35) {
      txs.push({
        id,
        date: '2025-09-14',
        vendor_id: 'V-1042',
        vendor_name: 'HavenTech Logistics BV',
        invoice_no: 'INV-2025-8841',
        po_id: 'PO-2025-4410',
        grn_id: 'GRN-2025-4410',
        amount: 42_850,
        currency: 'EUR',
        created_by: i === 34 ? 't.bakker' : 'p.jansen',
        approved_by: 'r.smit',
        approver_role: 'CFO',
        payment_date: '2025-09-14',
        description:
          i === 34
            ? 'Q3 port drayage & customs brokerage settlement'
            : 'Q3 port drayage & customs brokerage settlement (re-keyed batch)',
      });
      continue;
    }

    // ERR-03: Approval bypass (AP-053: €38,500 without PO/GRN, approved by AP Clerk below €25k CFO threshold)
    if (i === 53) {
      txs.push({
        id,
        date: '2025-10-08',
        vendor_id: 'V-1011',
        vendor_name: 'Rijnmond Equipment Rental BV',
        invoice_no: 'INV-2025-9104',
        po_id: null,
        grn_id: null,
        amount: 38_500,
        currency: 'EUR',
        created_by: 't.bakker',
        approved_by: 't.bakker',
        approver_role: 'AP Clerk',
        payment_date: '2025-10-09',
        description: 'Urgent crane mobilization — verbal instruction, no PO/GRN raised',
      });
      continue;
    }

    // ERR-02: Ghost vendor payout (AP-067: €48,500 to V-1099 3 days after bank detail change, no PO/GRN, vendor SoD breach)
    if (i === 67) {
      txs.push({
        id,
        date: '2025-10-17',
        vendor_id: 'V-1099',
        vendor_name: 'Nordic Maritime Advisory Ltd',
        invoice_no: 'NMA-2025-001',
        po_id: null,
        grn_id: null,
        amount: 48_500,
        currency: 'EUR',
        created_by: 'j.vermeer',
        approved_by: 'j.vermeer',
        approver_role: 'Procurement Manager',
        payment_date: '2025-10-18',
        description: 'Strategic maritime route consulting retainer (no PO/GRN, wire to new CY IBAN)',
      });
      continue;
    }

    // Normal compliant AP transaction
    const v = regularVendors[(i * 7) % regularVendors.length];
    const month = Math.min(12, Math.floor(((i - 1) / 80) * 12) + 1);
    const day = ((i * 3) % 25) + 2;
    const dateStr = `2025-${pad(month, 2)}-${pad(day, 2)}`;
    // Deterministic realistic non-round amounts between €3,240 and €22,480 (except some properly CFO-approved >€25k)
    const rawAmount = 3_240 + ((i * 1_789) % 18_950) + (i % 7) * 13;
    const amount = i % 13 === 0 ? 28_640 + (i * 47) % 900 : rawAmount;
    const needsCfo = amount > 25_000;
    const approverRole = needsCfo ? 'CFO' : amount > 10_000 ? 'Finance Controller' : 'Procurement Manager';
    const approvedBy = needsCfo ? 'r.smit' : amount > 10_000 ? 'k.hendriks' : 'l.vanberg';

    txs.push({
      id,
      date: dateStr,
      vendor_id: v.id,
      vendor_name: v.name,
      invoice_no: `INV-2025-${3000 + i * 17}`,
      po_id: `PO-2025-${2000 + i * 11}`,
      grn_id: `GRN-2025-${2000 + i * 11}`,
      amount,
      currency: 'EUR',
      created_by: i % 2 === 0 ? 'a.dewit' : 's.visser',
      approved_by: approvedBy,
      approver_role: approverRole,
      payment_date: dateStr,
      description: descriptions[i % descriptions.length],
    });
  }
  return txs;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function getWeekday(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

function generateJournalEntries(): JournalEntryLine[] {
  // Exactly 200 JE lines = 100 balanced 2-line journal batches (JE-0001..JE-0200)
  const lines: JournalEntryLine[] = [];
  const templates = [
    { drAcc: '1200', drName: 'Accounts Receivable — Trade', crAcc: '4000', crName: 'Revenue — Product & Distribution Sales', desc: 'Automated O2C sales invoice batch', user: 'erp_batch', type: 'automated' as const },
    { drAcc: '5000', drName: 'Cost of Goods Sold', crAcc: '1300', crName: 'Inventory — Maritime Equipment', desc: 'Automated inventory dispatch COGS posting', user: 'erp_batch', type: 'automated' as const },
    { drAcc: '6100', drName: 'Payroll & Benefits Expense', crAcc: '1000', crName: 'Cash and Cash Equivalents', desc: 'Monthly payroll disbursement run', user: 'hr_payroll_sys', type: 'automated' as const },
    { drAcc: '6200', drName: 'Warehouse & Freight Logistics', crAcc: '2000', crName: 'Accounts Payable — Trade', desc: 'Automated freight AP accrual', user: 'erp_batch', type: 'automated' as const },
    { drAcc: '6600', drName: 'Depreciation & Amortization', crAcc: '1600', crName: 'Property, Plant & Equipment (Net)', desc: 'Monthly fixed asset depreciation schedule', user: 'fa_scheduler', type: 'automated' as const },
  ];

  // Safe weekday dates for regular batches (avoiding Saturday/Sunday)
  const regularDates: string[] = [];
  for (let m = 1; m <= 12; m++) {
    for (let d = 2; d <= 26; d++) {
      const ds = `2025-${pad(m, 2)}-${pad(d, 2)}`;
      const wd = getWeekday(ds);
      if (wd !== 'Saturday' && wd !== 'Sunday') {
        regularDates.push(ds);
      }
    }
  }

  for (let batch = 1; batch <= 100; batch++) {
    const lineA = batch * 2 - 1;
    const lineB = batch * 2;
    const idA = `JE-${pad(lineA, 4)}`;
    const idB = `JE-${pad(lineB, 4)}`;
    const batchId = `JNL-${pad(batch, 3)}`;

    // ERR-04: Round-sum JE posted on Saturday (>= materiality/2 = €50,000 -> €120,000)
    // Placed at batch 74 -> lines JE-0147 (credit) and JE-0148 (debit) so JE-0148 is the exact line!
    if (batch === 74) {
      const dt = '2025-11-22'; // Saturday!
      lines.push({
        id: idA,
        batch_id: batchId,
        date: dt,
        day_of_week: getWeekday(dt),
        account_code: '2150',
        account_name: 'Accrued Liabilities & Provisions',
        debit: 0,
        credit: 120_000,
        entry_type: 'manual',
        posted_by: 'm.dekker',
        description: 'Q4 advisory adjustment — offsetting accrual',
        reference: 'MAN-2025-1122',
      });
      lines.push({
        id: idB, // JE-0148
        batch_id: batchId,
        date: dt,
        day_of_week: getWeekday(dt),
        account_code: '6400',
        account_name: 'External Consulting & Advisory Fees',
        debit: 120_000,
        credit: 0,
        entry_type: 'manual',
        posted_by: 'm.dekker',
        description: 'Q4 advisory adjustment — round-sum manual accrual posted weekend',
        reference: 'MAN-2025-1122',
      });
      continue;
    }

    // ERR-06: Year-end Revenue Cut-Off Manipulation (batch 97 -> JE-0193 & JE-0194)
    if (batch === 97) {
      const dt = '2025-12-31';
      lines.push({
        id: idA,
        batch_id: batchId,
        date: dt,
        day_of_week: getWeekday(dt),
        account_code: '1200',
        account_name: 'Accounts Receivable — Trade',
        debit: 185_000,
        credit: 0,
        entry_type: 'manual',
        posted_by: 'm.dekker',
        description: 'Manual year-end revenue accrual for SHP-9921 (delivered 2026-01-04)',
        reference: 'SHP-9921',
      });
      lines.push({
        id: idB, // JE-0194
        batch_id: batchId,
        date: dt,
        day_of_week: getWeekday(dt),
        account_code: '4000',
        account_name: 'Revenue — Product & Distribution Sales',
        debit: 0,
        credit: 185_000,
        entry_type: 'manual',
        posted_by: 'm.dekker',
        description: 'Manual year-end revenue recognition prior to delivery (SHP-9921)',
        reference: 'SHP-9921',
      });
      continue;
    }

    const t = templates[batch % templates.length];
    const dt = regularDates[(batch * 2) % regularDates.length];
    // Deterministic non-round amount (avoid multiples of 10,000 so round-sum rule has zero false positives)
    const amount = 14_375 + ((batch * 3_117) % 31_400) + (batch % 9) * 17;

    lines.push({
      id: idA,
      batch_id: batchId,
      date: dt,
      day_of_week: getWeekday(dt),
      account_code: t.drAcc,
      account_name: t.drName,
      debit: amount,
      credit: 0,
      entry_type: t.type,
      posted_by: t.user,
      description: `${t.desc} #${batch}`,
      reference: `REF-2025-${pad(batch, 4)}`,
    });
    lines.push({
      id: idB,
      batch_id: batchId,
      date: dt,
      day_of_week: getWeekday(dt),
      account_code: t.crAcc,
      account_name: t.crName,
      debit: 0,
      credit: amount,
      entry_type: t.type,
      posted_by: t.user,
      description: `${t.desc} #${batch}`,
      reference: `REF-2025-${pad(batch, 4)}`,
    });
  }

  return lines;
}

const SHIPMENTS: ShipmentRecord[] = [
  { id: 'SHP-9915', customer: 'Portline Bulk BV', invoice_no: 'SI-2025-7701', invoice_date: '2025-12-22', delivery_date: '2025-12-23', incoterms: 'DAP Rotterdam', amount: 64_210, je_ref: 'JE-0182' },
  { id: 'SHP-9916', customer: 'NorthSea Dredging NV', invoice_no: 'SI-2025-7702', invoice_date: '2025-12-23', delivery_date: '2025-12-24', incoterms: 'DAP Antwerp', amount: 48_930, je_ref: 'JE-0184' },
  { id: 'SHP-9917', customer: 'Elbe Shipping GmbH', invoice_no: 'SI-2025-7703', invoice_date: '2025-12-27', delivery_date: '2025-12-29', incoterms: 'DAP Hamburg', amount: 71_450, je_ref: 'JE-0186' },
  { id: 'SHP-9918', customer: 'Vlaardingen Offshore BV', invoice_no: 'SI-2025-7704', invoice_date: '2025-12-29', delivery_date: '2025-12-30', incoterms: 'DAP Rotterdam', amount: 52_110, je_ref: 'JE-0188' },
  { id: 'SHP-9919', customer: 'Dover Ferry Maint Ltd', invoice_no: 'SI-2025-7705', invoice_date: '2025-12-30', delivery_date: '2025-12-31', incoterms: 'FCA Rotterdam', amount: 39_840, je_ref: 'JE-0190' },
  { id: 'SHP-9920', customer: 'Maas Towing Services BV', invoice_no: 'SI-2025-7706', invoice_date: '2025-12-30', delivery_date: '2025-12-31', incoterms: 'DAP Rotterdam', amount: 28_670, je_ref: 'JE-0192' },
  // Planted ERR-06: Cut-off manipulation — invoiced & manually booked 2025-12-31, delivered 2026-01-04 under DAP terms
  { id: 'SHP-9921', customer: 'Baltic Fleet Operators Oy', invoice_no: 'SI-2025-7799', invoice_date: '2025-12-31', delivery_date: '2026-01-04', incoterms: 'DAP Helsinki', amount: 185_000, je_ref: 'JE-0194' },
  { id: 'SHP-9922', customer: 'Schelde Marine BV', invoice_no: 'SI-2026-0001', invoice_date: '2026-01-03', delivery_date: '2026-01-05', incoterms: 'DAP Vlissingen', amount: 41_200, je_ref: 'FY2026-001' },
];

const INTERCOMPANY: IntercompanyRecord[] = [
  // Planted ERR-05: Consolidation intercompany mismatch (€485,000 vs €392,500 = €92,500 > €5,000 tolerance)
  {
    id: 'IC-001',
    entity_a: 'Noordwind Trading BV (Receivable #1450)',
    entity_b: 'Noordwind Logistics GmbH (Payable #2450)',
    account_type: 'Intercompany Freight & Equipment Recharge',
    entity_a_balance: 485_000,
    entity_b_balance: 392_500,
    tolerance: 5_000,
    elimination_ref: 'ELIM-2025-01',
    notes: 'Unreconciled €92,500 difference from December freight recharge disputed by GmbH controller; eliminated partially.',
  },
  {
    id: 'IC-002',
    entity_a: 'Noordwind Trading BV (Receivable #1460)',
    entity_b: 'Noordwind Benelux NV (Payable #2460)',
    account_type: 'Intercompany Inventory Transfer',
    entity_a_balance: 210_000,
    entity_b_balance: 210_000,
    tolerance: 5_000,
    elimination_ref: 'ELIM-2025-02',
    notes: 'Fully reconciled and matched in consolidation pack.',
  },
];

const CASH_FLOW: CashFlowSchedule = {
  period: 'FY 2025',
  net_income: 550_000,
  operating_cash_flow: -310_000, // Negative OCF despite positive Net Income
  prior_operating_cash_flow: 740_000,
  total_debt: 5_150_000, // Rising debt (+35.5% YoY)
  prior_total_debt: 3_800_000,
  ebitda: 1_360_000,
  cash_and_equivalents: 640_000,
  accounts_receivable: 3_420_000, // DSO jumped from 54.8 days to 75.5 days (+20.7 days!)
  prior_accounts_receivable: 2_310_000,
  revenue: 16_545_000,
  prior_revenue: 15_400_000,
  covenant_max_net_debt_to_ebitda: 3.5, // Net Debt = 4,510,000 -> 4.51M / 1.36M = 3.316x (only 0.18x headroom!)
};

const PROCESS_DOCS: ProcessControlDoc[] = [
  {
    id: 'CTL-P2P-01',
    cycle: 'P2P',
    step_order: 1,
    step_name: 'Vendor Master Onboarding & Bank Changes',
    owner_role: 'Procurement Admin / Finance Controller',
    control_description:
      'Strict Segregation of Duties (SoD): the user creating a vendor master record cannot approve it. Any vendor bank account (IBAN) modification triggers a mandatory 7-day cooling-off verification hold before payment release.',
  },
  {
    id: 'CTL-P2P-02',
    cycle: 'P2P',
    step_order: 2,
    step_name: 'Purchase Order & Goods Receipt (3-Way Match)',
    owner_role: 'Procurement / Warehouse Receiver',
    control_description:
      'Every supplier invoice must match an approved Purchase Order (PO) and Goods Receipt Note (GRN) before payment posting. Invoices without PO and GRN are blocked by ERP.',
  },
  {
    id: 'CTL-P2P-03',
    cycle: 'P2P',
    step_order: 3,
    step_name: 'Tiered Payment Approval Matrix',
    owner_role: 'Procurement Manager / Controller / CFO',
    control_description:
      'Payments <= €10,000 approved by Procurement Manager; €10,001–€25,000 by Finance Controller; > €25,000 require mandatory CFO sign-off. AP Clerks have €0 independent payment approval authority.',
    threshold_eur: 25_000,
  },
  {
    id: 'CTL-P2P-04',
    cycle: 'P2P',
    step_order: 4,
    step_name: 'Duplicate Invoice & Payment Block',
    owner_role: 'ERP Automated Control / Treasury',
    control_description:
      'System rejects identical vendor + invoice number + amount combinations prior to SEPA wire execution.',
  },
  {
    id: 'CTL-O2C-01',
    cycle: 'O2C',
    step_order: 1,
    step_name: 'Customer Order & Credit Check',
    owner_role: 'Sales Operations',
    control_description: 'Orders verified against approved customer credit limits before picking.',
  },
  {
    id: 'CTL-O2C-02',
    cycle: 'O2C',
    step_order: 2,
    step_name: 'Shipment & Proof of Delivery (IFRS 15 Cut-Off)',
    owner_role: 'Logistics / Finance Controller',
    control_description:
      'Under DAP Incoterms, control transfers upon signed Proof of Delivery at buyer destination. Revenue cannot be recognized in FY2025 for goods delivered in FY2026.',
  },
  {
    id: 'CTL-R2R-01',
    cycle: 'R2R',
    step_order: 1,
    step_name: 'Manual Journal Entry Review & Weekend Lock',
    owner_role: 'Finance Controller / CFO',
    control_description:
      'Manual journal entries >= €50,000 (half materiality) or posted on weekends require documented CFO dual-review and supporting schedules.',
    threshold_eur: 50_000,
  },
];

const MA_CONTRACT = {
  title: 'Draft Share Purchase Agreement — Acquisition of Kustlijn Distribution BV',
  target: 'Kustlijn Distribution BV',
  purchase_price_eur: 1_470_000,
  clauses: [
    {
      id: 'CLAUSE-1.1',
      page: 1,
      section: 'Section 1 — Definitions & Purchase Price',
      title: 'Aggregate Consideration',
      text: 'Buyer (Noordwind Trading BV) agrees to acquire 100% of issued shares of Kustlijn Distribution BV for an aggregate headline purchase price of EUR 1,470,000 on a cash-free, debt-free basis.',
      monetary_exposure_eur: 1_470_000,
    },
    {
      id: 'CLAUSE-2.3',
      page: 2,
      section: 'Section 2 — Conditions Precedent',
      title: 'Regulatory & Inventory Verification',
      text: 'Closing is conditional upon port authority lease transfer consent, independent physical inventory count reconciliation, and ERP cutover readiness.',
      monetary_exposure_eur: 0,
    },
    {
      id: 'CLAUSE-4.2',
      page: 3,
      section: 'Section 4 — Payment Mechanics & Completion',
      title: 'Pre-Acceptance Completion Payment (Advance Release)',
      text: 'Notwithstanding Section 2.3, Buyer shall transfer eighty-five percent (85%) of the Purchase Price (EUR 1,250,000) directly to Seller account ten (10) Business Days PRIOR to Buyer Physical Inventory Acceptance and completion verification, with no escrow holdback, no bank guarantee, and non-refundable release upon transfer.',
      monetary_exposure_eur: 1_250_000,
    },
    {
      id: 'CLAUSE-5.1',
      page: 3,
      section: 'Section 5 — Warranties & Liability Cap',
      title: 'Seller Warranty Cap',
      text: 'Seller aggregate liability for general business warranties is capped at EUR 150,000 with a de minimis threshold of EUR 25,000 and survival period of 12 months.',
      monetary_exposure_eur: 150_000,
    },
    {
      id: 'CLAUSE-6.2',
      page: 4,
      section: 'Section 6 — Governing Law',
      title: 'Dutch Law & Arbitration',
      text: 'This Agreement is governed by the laws of the Netherlands; disputes resolved via NAI arbitration in Rotterdam.',
      monetary_exposure_eur: 0,
    },
  ],
};

let cachedDataset: NoordwindDataset | null = null;

export function getNoordwindDataset(): NoordwindDataset {
  if (!cachedDataset) {
    cachedDataset = {
      brief: NOORDWIND_BRIEF,
      trial_balance: TRIAL_BALANCE,
      vendors: VENDORS,
      ap_transactions: generateApTransactions(),
      journal_entries: generateJournalEntries(),
      shipments: SHIPMENTS,
      intercompany: INTERCOMPANY,
      cash_flow: CASH_FLOW,
      process_docs: PROCESS_DOCS,
      ma_contract: MA_CONTRACT,
    };
  }
  return cachedDataset;
}

export interface EvidenceLookupResult {
  ref: string;
  found: boolean;
  source_type: string;
  summary: string;
  raw?: unknown;
}

export function lookupEvidenceRef(ref: string): EvidenceLookupResult {
  const ds = getNoordwindDataset();
  const clean = ref.trim();

  const ap = ds.ap_transactions.find((t) => t.id === clean);
  if (ap) {
    return {
      ref: clean,
      found: true,
      source_type: 'AP Transaction',
      summary: `${ap.id} | ${ap.date} | ${ap.vendor_name} (${ap.vendor_id}) | Inv ${ap.invoice_no} | PO: ${ap.po_id ?? 'NONE'} | GRN: ${ap.grn_id ?? 'NONE'} | €${ap.amount.toLocaleString('en-US')} | Approved by ${ap.approved_by} (${ap.approver_role})`,
      raw: ap,
    };
  }

  const je = ds.journal_entries.find((j) => j.id === clean);
  if (je) {
    return {
      ref: clean,
      found: true,
      source_type: 'Journal Entry',
      summary: `${je.id} (${je.batch_id}) | ${je.date} (${je.day_of_week}) | Acc ${je.account_code} ${je.account_name} | Dr €${je.debit.toLocaleString('en-US')} / Cr €${je.credit.toLocaleString('en-US')} | ${je.entry_type.toUpperCase()} by ${je.posted_by} | Ref: ${je.reference}`,
      raw: je,
    };
  }

  const vendor = ds.vendors.find((v) => v.id === clean);
  if (vendor) {
    return {
      ref: clean,
      found: true,
      source_type: 'Vendor Master',
      summary: `${vendor.id} | ${vendor.name} (${vendor.country}) | Created by ${vendor.created_by}, Approved by ${vendor.approved_by} | Bank changed: ${vendor.bank_changed_date ?? 'Never'} | ${vendor.address}`,
      raw: vendor,
    };
  }

  const shp = ds.shipments.find((s) => s.id === clean);
  if (shp) {
    return {
      ref: clean,
      found: true,
      source_type: 'O2C Shipment',
      summary: `${shp.id} | ${shp.customer} | Inv ${shp.invoice_date} vs Delivery ${shp.delivery_date} (${shp.incoterms}) | €${shp.amount.toLocaleString('en-US')} | JE: ${shp.je_ref}`,
      raw: shp,
    };
  }

  const ic = ds.intercompany.find((i) => i.id === clean);
  if (ic) {
    return {
      ref: clean,
      found: true,
      source_type: 'Intercompany Schedule',
      summary: `${ic.id} | ${ic.entity_a}: €${ic.entity_a_balance.toLocaleString('en-US')} vs ${ic.entity_b}: €${ic.entity_b_balance.toLocaleString('en-US')} | Variance: €${Math.abs(ic.entity_a_balance - ic.entity_b_balance).toLocaleString('en-US')}`,
      raw: ic,
    };
  }

  const clause = ds.ma_contract.clauses.find((c) => c.id === clean);
  if (clause) {
    return {
      ref: clean,
      found: true,
      source_type: 'M&A Contract Clause',
      summary: `${clause.id} (Page ${clause.page}, ${clause.section}) — ${clause.title}: ${clause.text}`,
      raw: clause,
    };
  }

  const tb = ds.trial_balance.find((t) => t.id === clean);
  if (tb) {
    return {
      ref: clean,
      found: true,
      source_type: 'Trial Balance',
      summary: `${tb.id} | ${tb.account_code} ${tb.account_name} | Dr €${tb.debit.toLocaleString('en-US')} / Cr €${tb.credit.toLocaleString('en-US')}`,
      raw: tb,
    };
  }

  const ctl = ds.process_docs.find((p) => p.id === clean);
  if (ctl) {
    return {
      ref: clean,
      found: true,
      source_type: 'Process Control',
      summary: `${ctl.id} (${ctl.cycle}) — ${ctl.step_name}: ${ctl.control_description}`,
      raw: ctl,
    };
  }

  if (clean === 'CF-2025') {
    const cf = ds.cash_flow;
    return {
      ref: clean,
      found: true,
      source_type: 'Cash Flow & Covenant Schedule',
      summary: `CF-2025 | Net Income €${cf.net_income.toLocaleString('en-US')} vs Operating CF €${cf.operating_cash_flow.toLocaleString('en-US')} | Debt €${cf.total_debt.toLocaleString('en-US')} (Prior €${cf.prior_total_debt.toLocaleString('en-US')}) | Net Debt/EBITDA ${((cf.total_debt - cf.cash_and_equivalents) / cf.ebitda).toFixed(2)}x vs ${cf.covenant_max_net_debt_to_ebitda.toFixed(2)}x covenant`,
      raw: cf,
    };
  }

  return {
    ref: clean,
    found: false,
    source_type: 'UNKNOWN',
    summary: `Citation "${clean}" does not exist in Noordwind Trading BV source records.`,
  };
}
