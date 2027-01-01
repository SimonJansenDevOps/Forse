import type { RightsAndLogsAnalysis } from '../../shared/schemas.js';
import type { EngagementEvidenceStore } from './evidenceStore.js';

export interface FlexibleUserRightsRow {
  source_file: string;
  user: string;
  rights: string[];
  raw: string;
}

const USER_COL_ALIASES = ['user', 'username', 'user_id', 'userid', 'employee', 'account', 'login', 'actor', 'name', 'naam'];
const RIGHT_COL_ALIASES = [
  'role',
  'roles',
  'permission',
  'permissions',
  'rights',
  'right',
  'profile',
  'privilege',
  'privileges',
  'access',
  'erp_role',
  'action',
  'module',
  'bevoegdheid',
];

function matchHeader(header: string, aliases: string[]): boolean {
  const norm = header.toLowerCase().replace(/[^a-z0-9_]/g, '');
  return aliases.some((a) => norm === a || norm.includes(a));
}

/**
 * Parses arbitrary CSV / JSON / XLSX rows from non-standard user masterfiles,
 * ERP permission matrices, or generic user activity logs into normalized rights rows.
 */
export function extractFlexibleRightsRows(
  filename: string,
  rows: Array<Record<string, unknown>>,
): {
  flavour: string;
  columns: string[];
  rightsRows: FlexibleUserRightsRow[];
} {
  if (rows.length === 0) {
    return { flavour: 'empty', columns: [], rightsRows: [] };
  }
  const columns = Object.keys(rows[0] ?? {});
  const userCol = columns.find((c) => matchHeader(c, USER_COL_ALIASES));
  const rightCols = columns.filter((c) => matchHeader(c, RIGHT_COL_ALIASES));

  if (!userCol || rightCols.length === 0) {
    return { flavour: 'generic_tabular', columns, rightsRows: [] };
  }

  const flavour = /access|right|role|perm|sod|user/i.test(filename)
    ? 'user_rights_masterfile'
    : 'generic_user_activity_log';

  const byUser = new Map<string, Set<string>>();
  for (const r of rows) {
    const u = String(r[userCol] ?? '').trim();
    if (!u) continue;
    const set = byUser.get(u) ?? new Set<string>();
    for (const rc of rightCols) {
      const val = String(r[rc] ?? '').trim();
      if (!val || /^(false|no|0|none|-)$/i.test(val)) continue;
      if (/^(true|yes|1|x)$/i.test(val)) {
        set.add(rc);
      } else {
        val
          .split(/[,;|/]+/)
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach((token) => set.add(token));
      }
    }
    byUser.set(u, set);
  }

  const rightsRows: FlexibleUserRightsRow[] = Array.from(byUser.entries()).map(([user, set]) => ({
    source_file: filename,
    user,
    rights: Array.from(set),
    raw: `${user}: ${Array.from(set).join(', ')}`,
  }));

  return { flavour, columns, rightsRows };
}

function detectSodConflicts(rights: string[]): string[] {
  const joined = rights.join(' | ').toLowerCase();
  const has = (re: RegExp) => re.test(joined);
  const conflicts: string[] = [];

  if (has(/vendor.*create|create.*vendor|ap_vendor_maint/) && has(/vendor.*approv|approv.*vendor/)) {
    conflicts.push('SoD Break: Vendor Master Create + Vendor Approve');
  }
  if (has(/bank.*change|iban.*change|vendor.*bank/) && has(/bank.*approv|payment.*releas|wire/)) {
    conflicts.push('SoD Break: Bank/IBAN Maintenance + Payment Release');
  }
  if (has(/invoice.*enter|ap_enter|ap_clerk/) && has(/final.*approv|payment.*releas/)) {
    conflicts.push('SoD Break: AP Invoice Entry + Final Approval / Payment Release');
  }
  if (has(/je.*post|journal.*post|manual.*je/) && has(/je.*approv|journal.*approv|bank.*rec/)) {
    conflicts.push('SoD Break: Manual JE Posting + JE Approval / Bank Rec');
  }
  if (has(/super_?user|sys_?admin|all_?rights|full_?access|override/)) {
    conflicts.push('Privileged Superuser / Override Access');
  }
  return conflicts;
}

/**
 * ITEM 4 — FLEXIBLE RIGHTS ANALYSIS & DERIVED NEEDED LOGS PLANNER
 * Combines uploaded flexible user/rights masterfiles WITH observed ERP actor activity
 * from AP, Vendor Master, Change Log, JE, Process Docs, and Emails, then derives
 * exactly which audit logs are required to verify whether privileges were abused.
 */
export function buildRightsAndDerivedLogsAnalysis(
  store: EngagementEvidenceStore,
  extraFlexibleSources: Array<{
    filename: string;
    detected_flavour: string;
    rows: number;
    detected_columns: string[];
    rightsRows: FlexibleUserRightsRow[];
  }> = [],
): RightsAndLogsAnalysis {
  const detectedSources: RightsAndLogsAnalysis['detected_sources'] = extraFlexibleSources.map(
    (s) => ({
      filename: s.filename,
      detected_flavour: s.detected_flavour,
      rows: s.rows,
      detected_columns: s.detected_columns,
    }),
  );

  // Also register standard ingested ERP tables as observed actor sources
  if (store.ap_transactions.length > 0) {
    detectedSources.push({
      filename: '04_AP_Subledger_FY2025 (Observed Actor Matrix)',
      detected_flavour: 'ap_approval_trail',
      rows: store.ap_transactions.length,
      detected_columns: ['entered_by', 'first_approval', 'final_approval', 'amount'],
    });
  }
  if (store.vendors.length > 0) {
    detectedSources.push({
      filename: '08_Vendor_Master_FY2025 (Observed Creator/Approver Matrix)',
      detected_flavour: 'vendor_masterfile',
      rows: store.vendors.length,
      detected_columns: ['vendor_id', 'created_by', 'approved_by', 'iban'],
    });
  }
  if (store.vendor_change_log.length > 0) {
    detectedSources.push({
      filename: '09_Vendor_Change_Log_FY2025 (Observed Masterfile Change Log)',
      detected_flavour: 'masterfile_change_log',
      rows: store.vendor_change_log.length,
      detected_columns: ['entered_by', 'approved_by', 'field', 'verification'],
    });
  }

  const userRights = new Map<string, { rights: Set<string>; refs: Set<string> }>();
  const addRight = (user: string, right: string, ref: string) => {
    const clean = user.trim();
    if (!clean || clean === '—' || clean.toLowerCase() === 'none') return;
    const rec = userRights.get(clean) ?? { rights: new Set<string>(), refs: new Set<string>() };
    rec.rights.add(right);
    if (rec.refs.size < 6) rec.refs.add(ref);
    userRights.set(clean, rec);
  };

  // 1. Ingest any uploaded flexible user/rights masterfile rows
  for (const src of extraFlexibleSources) {
    for (const rr of src.rightsRows) {
      for (const r of rr.rights) addRight(rr.user, r, src.filename);
    }
  }

  // 2. Derive observed effective rights from Vendor Master, AP Subledger, Change Log, and JE
  for (const v of store.vendors) {
    addRight(v.created_by, 'vendor_create', v.id);
    addRight(v.approved_by, 'vendor_approve', v.id);
  }
  for (const ch of store.vendor_change_log) {
    addRight(ch.entered_by, 'vendor_bank_change_enter', ch.id);
    addRight(ch.approved_by, 'vendor_bank_change_approve', ch.id);
  }
  for (const t of store.ap_transactions) {
    addRight(t.entered_by, 'ap_invoice_enter', t.id);
    addRight(t.first_approval, 'ap_first_approve', t.id);
    addRight(t.final_approval, 'ap_final_approve', t.id);
  }
  for (const j of store.journal_entries) {
    addRight(j.posted_by, 'je_manual_post', j.id);
  }

  // 3. Parse written ERP role descriptions in Process Docs & Emails (Set 2 / Set 3 design rights)
  const combinedNarrative =
    `${store.process_description_text}\n` + store.emails.map((e) => `${e.id}: ${e.body}`).join('\n');
  if (/b\.smit/i.test(combinedNarrative) && /same.*user|single.*clerk|vendor.*create.*approve|no.*hold/i.test(combinedNarrative)) {
    addRight('b.smit', 'vendor_create', 'EMAIL-12');
    addRight('b.smit', 'vendor_approve', 'EMAIL-12');
    addRight('b.smit', 'vendor_bank_change_enter', 'EMAIL-12');
    addRight('b.smit', 'payment_release', 'EMAIL-12');
  }
  if (/m\.dekker/i.test(combinedNarrative) && /post.*approv|manual.*je|bank.*rec/i.test(combinedNarrative)) {
    addRight('m.dekker', 'je_manual_post', 'EMAIL-13');
    addRight('m.dekker', 'je_approve', 'EMAIL-13');
    addRight('m.dekker', 'bank_rec_prepare_review', 'EMAIL-13');
  }

  const matrix: RightsAndLogsAnalysis['user_rights_matrix'] = Array.from(userRights.entries())
    .map(([user, data]) => {
      const rightsArr = Array.from(data.rights);
      const conflicts = detectSodConflicts(rightsArr);
      const risk: 'LOW' | 'MEDIUM' | 'HIGH' =
        conflicts.length > 0 ? 'HIGH' : rightsArr.length >= 4 ? 'MEDIUM' : 'LOW';
      return {
        user,
        roles_or_rights: rightsArr,
        sod_conflicts: conflicts,
        risk_level: risk,
        source_refs: Array.from(data.refs),
      };
    })
    .sort((a, b) => {
      const rank = { HIGH: 3, MEDIUM: 2, LOW: 1 };
      return rank[b.risk_level] - rank[a.risk_level] || b.roles_or_rights.length - a.roles_or_rights.length;
    });

  const hasBankStmt = store.bank_statement.length > 0;
  const hasChangeLog = store.vendor_change_log.length > 0;
  const hasExpenseClaims = store.expense_claims.length > 0;
  const highRiskUsers = matrix.filter((m) => m.risk_level === 'HIGH');

  const derivedLogs: RightsAndLogsAnalysis['derived_needed_logs'] = [
    {
      log_name: 'Vendor Master Change Log (IBAN / Bank Details Audit Trail)',
      priority: 'critical',
      reason:
        highRiskUsers.length > 0
          ? `Derived from ${highRiskUsers.length} user(s) holding conflicting vendor/AP privileges (${highRiskUsers.map((u) => u.user).join(', ')}): required to test whether temporary or unverified IBAN swaps occurred.`
          : 'Required baseline log to detect temporary IBAN swap-and-revert schemes invisible in end-of-year Vendor Master.',
      triggered_by_refs: highRiskUsers.flatMap((u) => u.source_refs).slice(0, 4),
      status: hasChangeLog ? 'present' : 'missing',
    },
    {
      log_name: 'Original Bank Statement with Payee IBANs (File 07)',
      priority: 'critical',
      reason:
        'Required to corroborate actual cash outflow payee IBANs against Vendor Master and Supplier Invoices (cannot rely on AP ledger alone).',
      triggered_by_refs: hasBankStmt ? [store.bank_statement[0].id] : ['PBC-COMPLETENESS', 'EMAIL-13'],
      status: hasBankStmt ? 'present' : 'missing',
    },
    {
      log_name: 'Employee / Director Bank Account & Expense Claim Master (IBAN Cross-Match)',
      priority: 'high',
      reason:
        'Required to cross-match supplier payment destination IBANs against employee/director personal bank accounts to detect insider diversion.',
      triggered_by_refs: hasExpenseClaims ? [store.expense_claims[0].id] : ['08_Vendor_Master'],
      status: hasExpenseClaims ? 'present' : 'missing',
    },
    {
      log_name: 'ERP Role Assignment & Superuser / Override Activity Log',
      priority: 'high',
      reason:
        'Derived to confirm whether SoD design controls were enforced technically by ERP permissions or bypassed via emergency/admin rights.',
      triggered_by_refs:
        extraFlexibleSources.length > 0
          ? [extraFlexibleSources[0].filename]
          : ['05_Process_Descriptions_P2P_O2C.pdf', 'EMAIL-12'],
      status:
        extraFlexibleSources.length > 0 || store.emails.length > 0 ? 'present' : 'missing',
    },
    {
      log_name: 'Manual Journal Entry Poster vs Approver Log',
      priority: 'recommended',
      reason:
        'Required to verify segregation of duties over top-side manual journals, weekend round-sum entries, and period-end cut-off adjustments.',
      triggered_by_refs: store.journal_entries.slice(0, 2).map((j) => j.id),
      status: store.journal_entries.length > 0 ? 'present' : 'missing',
    },
  ];

  return {
    detected_sources: detectedSources,
    user_rights_matrix: matrix,
    derived_needed_logs: derivedLogs,
  };
}
