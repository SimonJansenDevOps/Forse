import type {
  Brief,
  CompletenessCheckItem,
  DocumentRegisterEntry,
  EngagementMetadata,
  RightsAndLogsAnalysis,
} from '../../shared/schemas.js';
import type {
  ParsedDirectorsReport,
  ParsedFinancialStatements,
} from './fsParser.js';

export interface ParsedTrialBalanceLine {
  id: string;
  account_code: string;
  account_name: string;
  category: string;
  debit: number;
  credit: number;
  prior_year_balance: number;
}

export interface ParsedVendor {
  id: string;
  name: string;
  iban: string;
  created_date: string;
  created_by: string;
  approved_by: string;
  payment_terms: string;
  status: string;
}

export interface ParsedVendorChange {
  id: string;
  changed_at: string;
  vendor_id: string;
  vendor_name: string;
  field: string;
  old_value: string;
  new_value: string;
  entered_by: string;
  approved_by: string;
  reason: string;
  verification: string;
}

export interface ParsedApTransaction {
  id: string;
  date: string;
  vendor_id: string;
  vendor_name: string;
  invoice_no: string;
  amount: number;
  po_id: string | null;
  grn_id: string | null;
  entered_by: string;
  first_approval: string;
  final_approval: string;
  final_approval_date: string;
  payment_date: string;
  releaser: string;
  status: string;
}

export interface ParsedJournalEntry {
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
  approved_by: string;
  description: string;
  reference: string;
}

export interface ParsedBankLine {
  id: string;
  date: string;
  description: string;
  ap_ref: string | null;
  payee_iban: string | null;
  debit: number;
  credit: number;
  balance: number;
  is_expense_reimbursement: boolean;
  claimant_name: string | null;
}

export interface ParsedSupplierInvoice {
  id: string;
  supplier: string;
  invoice_no: string;
  date: string;
  po_ref: string | null;
  grn_ref: string | null;
  amount: number;
  iban: string | null;
}

export interface ParsedExpenseClaim {
  id: string;
  claimant: string;
  role: string;
  period: string;
  amount: number;
  iban: string;
  approved_by: string;
  reimbursement_date: string;
  raw_text: string;
}

export interface ParsedDeliveryNote {
  id: string;
  customer: string;
  invoice_no: string;
  invoice_date: string;
  delivery_date: string;
  incoterms: string;
  amount: number;
  je_ref: string;
}

export interface ParsedIntercompany {
  id: string;
  entity_a: string;
  entity_b: string;
  entity_a_balance: number;
  entity_b_balance: number;
  tolerance: number;
}

export interface ParsedCashFlow {
  net_income: number;
  operating_cash_flow: number;
  prior_operating_cash_flow: number;
  net_debt: number;
  prior_net_debt: number;
  ebitda: number;
  covenant_max_net_debt_to_ebitda: number;
}

export interface ParsedEmail {
  id: string;
  filename: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  body: string;
}

export interface ParsedContractClause {
  id: string;
  page: number;
  section: string;
  title: string;
  text: string;
  iban_mentioned: string | null;
  monetary_exposure_eur: number;
}

export interface ParsedExtraDocument {
  doc_id: string;
  filename: string;
  ext: string;
  sha256: string;
  text: string;
  rows_summary: string;
  uploaded_by: string;
  uploaded_at: string;
  sheets?: Record<string, Array<Record<string, unknown>>>;
}

export interface EngagementEvidenceStore {
  metadata: EngagementMetadata;
  brief: Brief;
  trial_balance: ParsedTrialBalanceLine[];
  intercompany: ParsedIntercompany[];
  cash_flow: ParsedCashFlow;
  journal_entries: ParsedJournalEntry[];
  ap_transactions: ParsedApTransaction[];
  vendors: ParsedVendor[];
  vendor_change_log: ParsedVendorChange[];
  bank_statement: ParsedBankLine[];
  supplier_invoices: ParsedSupplierInvoice[];
  expense_claims: ParsedExpenseClaim[];
  delivery_notes: ParsedDeliveryNote[];
  contract_clauses: ParsedContractClause[];
  process_description_text: string;
  emails: ParsedEmail[];
  draft_fs: ParsedFinancialStatements | null;
  directors_report: ParsedDirectorsReport | null;
  auditors_report_text: string;
  rights_analysis: RightsAndLogsAnalysis | null;
  extra_documents: ParsedExtraDocument[];
  raw_doc_texts: Record<string, string>;
}

export interface EvidenceLookup {
  ref: string;
  found: boolean;
  source_type: string;
  summary: string;
  raw?: unknown;
}

export function lookupEvidenceInStore(
  store: EngagementEvidenceStore,
  ref: string,
): EvidenceLookup {
  const clean = ref.trim();

  const ap = store.ap_transactions.find((t) => t.id === clean);
  if (ap) {
    return {
      ref: clean,
      found: true,
      source_type: 'AP Ledger (04)',
      summary: `${ap.id} | ${ap.vendor_name} (${ap.vendor_id}) | Inv ${ap.invoice_no} | €${ap.amount.toLocaleString('en-US')} | PO: ${ap.po_id ?? 'NONE'} | GRN: ${ap.grn_id ?? 'NONE'} | Entered: ${ap.entered_by}, 1st: ${ap.first_approval}, Final: ${ap.final_approval} (${ap.final_approval_date}), Releaser: ${ap.releaser}, Paid: ${ap.payment_date}`,
      raw: ap,
    };
  }

  const je = store.journal_entries.find((j) => j.id === clean);
  if (je) {
    return {
      ref: clean,
      found: true,
      source_type: 'Journal Entries (03)',
      summary: `${je.id} | ${je.date} (${je.day_of_week}) | Acc ${je.account_code} ${je.account_name} | Dr €${je.debit.toLocaleString('en-US')} / Cr €${je.credit.toLocaleString('en-US')} | Posted: ${je.posted_by}, Approved: ${je.approved_by} | ${je.description}`,
      raw: je,
    };
  }

  const v = store.vendors.find((x) => x.id === clean);
  if (v) {
    return {
      ref: clean,
      found: true,
      source_type: 'Vendor Master (08)',
      summary: `${v.id} | ${v.name} | IBAN: ${v.iban} | Created ${v.created_date} by ${v.created_by}, Approved by ${v.approved_by}`,
      raw: v,
    };
  }

  const chg = store.vendor_change_log.find((x) => x.id === clean);
  if (chg) {
    return {
      ref: clean,
      found: true,
      source_type: 'Vendor Change Log (09)',
      summary: `${chg.id} | ${chg.changed_at} | ${chg.vendor_id} ${chg.vendor_name} | ${chg.field}: ${chg.old_value} → ${chg.new_value} | Entered: ${chg.entered_by}, Approved: ${chg.approved_by} | ${chg.verification}`,
      raw: chg,
    };
  }

  const bank = store.bank_statement.find(
    (b) => b.id === clean || b.ap_ref === clean || (clean.startsWith('BANK-') && b.id === clean),
  );
  if (bank) {
    return {
      ref: clean,
      found: true,
      source_type: 'Bank Statement (07)',
      summary: `${bank.id} | ${bank.date} | ${bank.description} | Payee IBAN: ${bank.payee_iban ?? 'N/A'} | Debit €${bank.debit.toLocaleString('en-US')}`,
      raw: bank,
    };
  }

  const inv = store.supplier_invoices.find((i) => i.id === clean || i.invoice_no === clean);
  if (inv) {
    return {
      ref: clean,
      found: true,
      source_type: 'Supplier Invoices (06)',
      summary: `${inv.invoice_no} | ${inv.supplier} | €${inv.amount.toLocaleString('en-US')} | Invoice IBAN: ${inv.iban ?? 'N/A'} | PO: ${inv.po_ref ?? 'NONE'} GRN: ${inv.grn_ref ?? 'NONE'}`,
      raw: inv,
    };
  }

  const exp = store.expense_claims.find((e) => e.id === clean);
  if (exp) {
    return {
      ref: clean,
      found: true,
      source_type: 'Director Expense Claim (14)',
      summary: `${exp.id} | ${exp.claimant} (${exp.role}) | Personal IBAN: ${exp.iban} | €${exp.amount.toLocaleString('en-US')} reimbursed ${exp.reimbursement_date}`,
      raw: exp,
    };
  }

  const ic = store.intercompany.find((x) => x.id === clean);
  if (ic) {
    return {
      ref: clean,
      found: true,
      source_type: 'Intercompany Schedule (02)',
      summary: `${ic.id} | ${ic.entity_a} €${ic.entity_a_balance.toLocaleString('en-US')} vs ${ic.entity_b} €${ic.entity_b_balance.toLocaleString('en-US')} | Variance €${Math.abs(ic.entity_a_balance - ic.entity_b_balance).toLocaleString('en-US')}`,
      raw: ic,
    };
  }

  const clause = store.contract_clauses.find((c) => c.id === clean);
  if (clause) {
    return {
      ref: clean,
      found: true,
      source_type: 'Contract / Agreement (10)',
      summary: `${clause.id} (p.${clause.page}) ${clause.title}: ${clause.text}`,
      raw: clause,
    };
  }

  const deliv = store.delivery_notes.find((d) => d.id === clean);
  if (deliv) {
    return {
      ref: clean,
      found: true,
      source_type: 'Delivery Notes (11)',
      summary: `${deliv.id} | ${deliv.customer} | Inv ${deliv.invoice_date} vs Delivery ${deliv.delivery_date} (${deliv.incoterms}) | €${deliv.amount.toLocaleString('en-US')}`,
      raw: deliv,
    };
  }

  const email = store.emails.find((e) => e.id === clean || e.filename.includes(clean));
  if (email) {
    return {
      ref: clean,
      found: true,
      source_type: `Email (${email.id})`,
      summary: `${email.id} | ${email.date} | From: ${email.from} | Subject: ${email.subject} | ${email.body.slice(0, 220)}`,
      raw: email,
    };
  }

  const tb = store.trial_balance.find((t) => t.id === clean || `TB-${t.account_code}` === clean);
  if (tb) {
    return {
      ref: clean,
      found: true,
      source_type: 'Trial Balance (02)',
      summary: `${tb.id} | ${tb.account_code} ${tb.account_name} | Dr €${tb.debit.toLocaleString('en-US')} / Cr €${tb.credit.toLocaleString('en-US')}`,
      raw: tb,
    };
  }

  const doc = store.metadata.documents.find(
    (d) => d.id === clean || d.filename === clean || d.filename.startsWith(clean),
  );
  if (doc) {
    return {
      ref: clean,
      found: true,
      source_type: `Document (${doc.filename})`,
      summary: `${doc.filename} (${doc.ext.toUpperCase()}, ${doc.pages_or_rows}, SHA-256 ${doc.sha256.slice(0, 12)}…)`,
      raw: { ...doc, excerpt: store.raw_doc_texts[doc.filename]?.slice(0, 600) },
    };
  }

  if (clean.startsWith('CTL-') || clean === 'DOC-05' || clean === '05_Process_Descriptions') {
    const hasProcessDoc = store.process_description_text.length > 0;
    if (hasProcessDoc) {
      return {
        ref: clean,
        found: true,
        source_type: 'Process Descriptions (05)',
        summary: `${clean}: ${store.process_description_text.slice(0, 280)}`,
        raw: { text: store.process_description_text },
      };
    }
  }

  if (clean === 'CF-2025') {
    const cf = store.cash_flow;
    return {
      ref: clean,
      found: true,
      source_type: 'Cash Flow & Covenants (02)',
      summary: `CF-2025 | Net Income €${cf.net_income.toLocaleString('en-US')} | OCF €${cf.operating_cash_flow.toLocaleString('en-US')} | Net Debt €${cf.net_debt.toLocaleString('en-US')} | EBITDA €${cf.ebitda.toLocaleString('en-US')} (${(cf.net_debt / Math.max(1, cf.ebitda)).toFixed(2)}x vs ${cf.covenant_max_net_debt_to_ebitda}x)`,
      raw: cf,
    };
  }

  if (clean === 'PBC-COMPLETENESS') {
    return {
      ref: clean,
      found: true,
      source_type: 'Document Register & Completeness Checklist',
      summary: `Uploaded ${store.metadata.documents.length} docs; Missing critical PBC items: ${store.metadata.missing_critical.join(', ') || 'None'}`,
      raw: store.metadata.completeness,
    };
  }

  // Clickable Draft Financial Statements refs (FS-P1-GEN, FS-P1-POL-INV, FS-P2-CA, FS-P2-BS, FS-P3-PL, FS-P3-CF, FS-P5-N7.x)
  if (clean.startsWith('FS-') && store.draft_fs) {
    const fsDoc = store.draft_fs;
    const noteMatch = clean.match(/N(7\.\d{1,2})/);
    if (noteMatch && fsDoc.notes[noteMatch[1]]) {
      const n = fsDoc.notes[noteMatch[1]];
      return {
        ref: clean,
        found: true,
        source_type: `Draft FS (${fsDoc.filename}, Page ${n.page})`,
        summary: `Page ${n.page}, Note ${n.note_id} (${n.title}): ${n.text}`,
        raw: { filename: fsDoc.filename, page: n.page, text: n.text },
      };
    }
    const pageMatch = clean.match(/^FS-P(\d+)/);
    const pgNum = pageMatch ? Math.min(fsDoc.pages.length, Math.max(1, Number(pageMatch[1]))) : 1;
    const pgText = fsDoc.pages[pgNum - 1] ?? '';
    return {
      ref: clean,
      found: true,
      source_type: `Draft FS (${fsDoc.filename}, Page ${pgNum})`,
      summary: `Page ${pgNum} (${fsDoc.filename}): ${pgText.slice(0, 420)}`,
      raw: { filename: fsDoc.filename, page: pgNum, text: pgText },
    };
  }

  // Clickable Directors / Management Report refs (MGMT-P1-REV, MGMT-P1-NP, MGMT-P1-CR, MGMT-P1-FRAUD)
  if (clean.startsWith('MGMT-') && store.directors_report) {
    const dr = store.directors_report;
    const pgText = dr.pages[0] ?? '';
    return {
      ref: clean,
      found: true,
      source_type: `Directors' / Management Report (${dr.filename}, Page 1)`,
      summary: `Page 1 (${dr.filename}): ${pgText.slice(0, 420)}`,
      raw: { filename: dr.filename, page: 1, text: pgText },
    };
  }

  if (clean.startsWith('AUD-') && store.auditors_report_text) {
    return {
      ref: clean,
      found: true,
      source_type: `Draft Auditor's Report`,
      summary: store.auditors_report_text.slice(0, 420),
      raw: { text: store.auditors_report_text },
    };
  }

  const extraDoc = (store.extra_documents ?? []).find(
    (d) =>
      d.doc_id.toUpperCase() === clean.toUpperCase() ||
      d.filename.toLowerCase() === clean.toLowerCase() ||
      clean.toLowerCase().startsWith(`${d.filename.toLowerCase()}:`),
  );
  if (extraDoc) {
    return {
      ref: clean,
      found: true,
      source_type: `Extra Uploaded Evidence (${extraDoc.filename})`,
      summary: `${extraDoc.doc_id} | ${clean} (${extraDoc.rows_summary}) | ${extraDoc.text.slice(0, 360)}`,
      raw: extraDoc,
    };
  }

  // Also resolve structured row IDs inside extra Excel/CSV sheets (e.g., E-199, E-200, PR-221, SHP-9921)
  for (const d of store.extra_documents ?? []) {
    if (!d.sheets) continue;
    for (const [sheetName, rows] of Object.entries(d.sheets)) {
      const hitIdx = rows.findIndex((r) =>
        Object.values(r).some((v) => String(v ?? '').trim().toUpperCase() === clean.toUpperCase()),
      );
      if (hitIdx >= 0) {
        return {
          ref: clean,
          found: true,
          source_type: `${d.filename} [${sheetName} Row ${hitIdx + 2}]`,
          summary: `${d.filename} | Sheet "${sheetName}" Row ${hitIdx + 2} | ${JSON.stringify(rows[hitIdx])}`,
          raw: rows[hitIdx],
        };
      }
    }
  }

  return {
    ref: clean,
    found: false,
    source_type: 'UNKNOWN',
    summary: `Citation "${clean}" does not exist in active engagement source records.`,
  };
}

export function buildCompletenessChecklist(
  docs: DocumentRegisterEntry[],
): { checklist: CompletenessCheckItem[]; missingCritical: string[] } {
  const specs: Array<{
    category: DocumentRegisterEntry['category'];
    label: string;
    required: boolean;
    critical: boolean;
    impact: string;
  }> = [
    { category: 'brief', label: 'Engagement Brief (01)', required: true, critical: false, impact: 'Defines materiality and audit scope.' },
    { category: 'tb_consolidation_cf', label: 'Trial Balance / Consolidation / Cash Flow (02)', required: true, critical: true, impact: 'Required to tie-out balances, IC-001, and covenants.' },
    { category: 'journal_entries', label: 'Journal Entries Export (03)', required: true, critical: true, impact: 'Required to test manual JEs, weekend entries, and cut-off.' },
    { category: 'ap_ledger', label: 'AP Ledger Transactions (04)', required: true, critical: true, impact: 'Required for P2P testing, duplicates, and approval matrix.' },
    { category: 'process_description', label: 'P2P & O2C Process Descriptions (05)', required: true, critical: true, impact: 'Required to evaluate control DESIGN vs OPERATING effectiveness.' },
    { category: 'supplier_invoices', label: 'Selected Supplier Invoices (06)', required: true, critical: false, impact: 'Verifies supplier-stated IBANs and invoice terms.' },
    { category: 'bank_statement', label: 'Bank Statements (07)', required: true, critical: true, impact: 'Cannot verify actual cash outflow or payee IBAN without bank statement!' },
    { category: 'vendor_master', label: 'Vendor Master Register (08)', required: true, critical: true, impact: 'Required to verify vendor creator/approver SoD and master IBANs.' },
    { category: 'vendor_change_log', label: 'Vendor Master Change Log (09)', required: true, critical: true, impact: 'Cannot verify IBAN-change entry/approval, callback, or 7-day hold without change log!' },
    { category: 'contract', label: 'Supplier / M&A Contracts (10)', required: true, critical: false, impact: 'Verifies contractual IBAN and completion/liability terms.' },
    { category: 'delivery_notes', label: 'O2C Delivery Notes (11)', required: true, critical: false, impact: 'Verifies year-end DAP revenue recognition cut-off.' },
    { category: 'email_approval', label: 'Approval & Bank-Change Emails (12-13)', required: true, critical: false, impact: 'Corroborates ERP configuration and bank change notifications.' },
    { category: 'draft_fs', label: 'Draft Financial Statements PDF (15/16)', required: false, critical: false, impact: 'Required for FS Health Checker (casts, notes, policies, ratios).' },
    { category: 'directors_report', label: 'Management / Directors Report PDF (16/17)', required: false, critical: false, impact: 'Required to cross-check Directors Report figures & narrative vs FS.' },
  ];

  const checklist: CompletenessCheckItem[] = [];
  const missingCritical: string[] = [];

  for (const spec of specs) {
    const matched = docs.filter((d) => d.category === spec.category).map((d) => d.filename);
    const status = matched.length > 0 ? 'complete' : 'missing';
    if (status === 'missing' && spec.critical) {
      missingCritical.push(spec.label);
    }
    checklist.push({
      category: spec.category,
      label: spec.label,
      required: spec.required,
      status,
      matched_docs: matched,
      impact_note: status === 'complete' ? 'Verified in document register.' : spec.impact,
    });
  }

  return { checklist, missingCritical };
}
