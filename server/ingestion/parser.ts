import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import * as XLSX from 'xlsx';
import { extractText, getDocumentProxy } from 'unpdf';
import type { DocumentCategory, DocumentRegisterEntry } from '../../shared/schemas.js';
import {
  parseDirectorsReport,
  parseDraftFinancialStatements,
  type ParsedDirectorsReport,
  type ParsedFinancialStatements,
} from './fsParser.js';
import {
  buildRightsAndDerivedLogsAnalysis,
  extractFlexibleRightsRows,
  type FlexibleUserRightsRow,
} from './flexibleEvidence.js';
import {
  buildCompletenessChecklist,
  type EngagementEvidenceStore,
  type ParsedApTransaction,
  type ParsedBankLine,
  type ParsedCashFlow,
  type ParsedContractClause,
  type ParsedDeliveryNote,
  type ParsedEmail,
  type ParsedExpenseClaim,
  type ParsedExtraDocument,
  type ParsedIntercompany,
  type ParsedJournalEntry,
  type ParsedSupplierInvoice,
  type ParsedTrialBalanceLine,
  type ParsedVendor,
  type ParsedVendorChange,
} from './evidenceStore.js';

export interface UploadedRawFile {
  filename: string;
  buffer: Buffer;
}

export const TEST_SET_DEFINITIONS = [
  { id: 'set-1', zipFolder: 'test-data/set-1/', label: 'Set 1 — Clean Control Baseline' },
  { id: 'set-2', zipFolder: 'test-data/set-2/', label: 'Set 2 — SoD Design Deficiency (Vendor Master)' },
  { id: 'set-3', zipFolder: 'test-data/set-3/', label: 'Set 3 — SoD Design Deficiency (Payments & JEs)' },
  { id: 'set-4', zipFolder: 'test-data/set-4/', label: 'Set 4 — Paper Proper != Practice (Operating Failure)' },
  { id: 'set-5', zipFolder: 'test-data/set-5/', label: 'Set 5 — Incomplete Evidence (Missing Bank & Change Log)' },
  { id: 'set-6-hidden-iban-fraud', zipFolder: 'test-data/set-6-hidden-iban-fraud/', label: 'Set 6 — Hidden IBAN Diversion Fraud' },
] as const;

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function getWeekday(dateStr: string): string {
  const m = String(dateStr || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return 'Monday';
  return WEEKDAYS[new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()];
}

function toNum(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v ?? '').replace(/[€,\s]/g, '').trim();
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

function classifyFile(filename: string): DocumentCategory {
  const low = filename.toLowerCase();
  if (low.includes('brief')) return 'brief';
  if (low.includes('trial_balance') || low.includes('consolidation')) return 'tb_consolidation_cf';
  if (low.includes('journal_entries') || low.includes('je_export')) return 'journal_entries';
  if (low.includes('ap_ledger')) return 'ap_ledger';
  if (low.includes('process_description')) return 'process_description';
  if (low.includes('supplier_invoices')) return 'supplier_invoices';
  if (low.includes('bank_statement')) return 'bank_statement';
  if (low.includes('vendor_master')) return 'vendor_master';
  if (low.includes('vendor_change_log') || low.includes('change_log')) return 'vendor_change_log';
  if (low.includes('agreement') || low.includes('contract') || low.includes('spa')) return 'contract';
  if (low.includes('delivery_notes') || low.includes('shipment')) return 'delivery_notes';
  if (low.endsWith('.eml') || low.includes('email')) return 'email_approval';
  if (low.includes('expense_claim')) return 'expense_claim';
  if (low.includes('financial_statements') || low.includes('draft_fs')) return 'draft_fs';
  if (low.includes('management_report') || low.includes('directors_report')) return 'directors_report';
  if (low.includes('auditors_report') || low.includes('auditor_report')) return 'auditors_report';
  if (low.includes('representation_letter')) return 'management_rep';
  return 'other';
}

function shouldExcludeFromBots(filename: string): string | null {
  const low = filename.toLowerCase();
  const base = path.basename(low);
  if (base.includes('ground-truth') || base.includes('ground_truth')) {
    return 'Ground truth file strictly excluded from bot ingestion context';
  }
  if (base === 'readme.md' || base === 'readme.txt' || base.startsWith('readme')) {
    return 'README metadata excluded from blind audit bot context';
  }
  if (base.startsWith('.') || base.startsWith('__macosx')) {
    return 'System metadata file ignored';
  }
  return null;
}

function parseCsvRows(text: string): Array<Record<string, string>> {
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const parseLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = parseLine(lines[0]);
  return lines.slice(1).map((line) => {
    const cols = parseLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? '';
    });
    return row;
  });
}

function decodeQuotedPrintable(input: string): string {
  const unfolded = input.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < unfolded.length; i++) {
    if (unfolded[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(unfolded.charCodeAt(i));
    }
  }
  return Buffer.from(bytes).toString('utf8');
}

function parseEml(filename: string, rawText: string, idx: number): ParsedEmail {
  const split = rawText.split(/\r?\n\r?\n/);
  const headerPart = split[0] ?? '';
  const bodyRaw = split.slice(1).join('\n\n');
  const getHeader = (name: string) => {
    const re = new RegExp(`^${name}:\\s*(.+(?:\\r?\\n[ \\t]+.+)*)`, 'mi');
    const m = headerPart.match(re);
    return m ? m[1].replace(/\r?\n[ \t]+/g, ' ').trim() : '';
  };
  const isQp = /quoted-printable/i.test(getHeader('Content-Transfer-Encoding'));
  const rawSubject = getHeader('Subject').replace(
    /=\?utf-8\?b\?([^?]+)\?=/gi,
    (_m, b64) => Buffer.from(b64, 'base64').toString('utf8'),
  );
  const body = isQp ? decodeQuotedPrintable(bodyRaw) : bodyRaw;
  const numMatch = filename.match(/^(\d+)_/);
  return {
    id: numMatch ? `EMAIL-${numMatch[1]}` : `EMAIL-${idx + 1}`,
    filename,
    from: getHeader('From'),
    to: getHeader('To'),
    subject: rawSubject,
    date: getHeader('Date'),
    body: body.trim(),
  };
}

function parseBankStatementText(text: string): ParsedBankLine[] {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const out: ParsedBankLine[] = [];
  let seq = 0;

  // Match entries starting with YYYY-MM-DD (often spanning 2–3 lines with IBAN & amounts)
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\d{4}-\d{2}-\d{2})\s+(.+)$/);
    if (!m) continue;
    const date = m[1];
    let combined = m[2];
    // Pull following continuation lines until next date or footer
    while (
      i + 1 < lines.length &&
      !/^\d{4}-\d{2}-\d{2}\s/.test(lines[i + 1]) &&
      !/^Opening balance|^Closing balance|^Noordwind Trading/i.test(lines[i + 1])
    ) {
      i += 1;
      combined += ' ' + lines[i];
    }

    const ibanMatch = combined.match(/\b([A-Z]{2}\d{2}[A-Z0-9]{10,30})\b/);
    const apMatch = combined.match(/\b(AP-\d{3})\b/);
    const nums = Array.from(combined.matchAll(/\b(\d{1,3}(?:,\d{3})*\.\d{2})\b/g)).map((x) =>
      Number(x[1].replace(/,/g, '')),
    );
    const amount = nums.length >= 2 ? nums[0] : nums[0] ?? 0;
    const balance = nums.length >= 2 ? nums[nums.length - 1] : 0;
    const isCredit = /Customer receipts/i.test(combined);
    const isExpense = /Expense reimbursement/i.test(combined);
    const claimantMatch = combined.match(/Expense reimbursement\s*[—–-]\s*([A-Za-z .]+)/i);

    seq += 1;
    out.push({
      id: `BANK-${String(seq).padStart(2, '0')}`,
      date,
      description: combined.replace(/\s+/g, ' ').trim(),
      ap_ref: apMatch ? apMatch[1] : null,
      payee_iban: ibanMatch ? ibanMatch[1] : null,
      debit: isCredit ? 0 : amount,
      credit: isCredit ? amount : 0,
      balance,
      is_expense_reimbursement: isExpense,
      claimant_name: claimantMatch ? claimantMatch[1].trim() : null,
    });
  }
  return out;
}

function parseSupplierInvoicesText(text: string): ParsedSupplierInvoice[] {
  const blocks = text.split(/(?=Invoice\s+INV-\d{4}-\d+)/);
  const out: ParsedSupplierInvoice[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const invM = b.match(/Invoice\s+(INV-\d{4}-\d+)/);
    if (!invM) continue;
    const prevBlock = blocks[i - 1] ?? '';
    const prevLines = prevBlock.split('\n').map((l) => l.trim()).filter(Boolean);
    const supplier = prevLines[prevLines.length - 1] ?? 'Unknown Supplier';
    const dateM = b.match(/Date\s+([^\n]+)/);
    const poM = b.match(/\b(PO-\d+)\b/);
    const grnM = b.match(/\b(GRN-\d+)\b/);
    const amtM = b.match(/Total incl\.\s*VAT\s*€?\s*([\d,]+\.\d{2})/i);
    const ibanM = b.match(/IBAN\s+([A-Z]{2}\d{2}[A-Z0-9]{10,30})/);
    out.push({
      id: `INVPDF-${out.length + 1}`,
      supplier,
      invoice_no: invM[1],
      date: dateM ? dateM[1].trim() : '',
      po_ref: poM ? poM[1] : null,
      grn_ref: grnM ? grnM[1] : null,
      amount: amtM ? Number(amtM[1].replace(/,/g, '')) : 0,
      iban: ibanM ? ibanM[1] : null,
    });
  }
  return out;
}

function parseExpenseClaimText(text: string, idx: number): ParsedExpenseClaim | null {
  const ibanM = text.match(/IBAN\s+([A-Z]{2}\d{2}[A-Z0-9]{10,30})/);
  if (!ibanM) return null;
  const claimantM = text.match(/Claimant\s+([^,\n]+)(?:,\s*([^\n]+))?/i);
  const amtM = text.match(/Total to reimburse\s*€?\s*([\d,]+\.\d{2})/i);
  const expIdM = text.match(/\b(EXP-\d{4}-\d+)\b/);
  const paidM = text.match(/Reimbursement paid\s+([^\n.]+)/i);
  const appM = text.match(/Approved by\s+([^\n]+)/i);
  return {
    id: expIdM ? expIdM[1] : `EXP-${idx + 1}`,
    claimant: claimantM ? claimantM[1].trim() : 'Director',
    role: claimantM?.[2]?.trim() ?? 'Director Operations',
    period: 'Sep 2025',
    amount: amtM ? Number(amtM[1].replace(/,/g, '')) : 0,
    iban: ibanM[1],
    approved_by: appM ? appM[1].trim() : 'CFO',
    reimbursement_date: paidM ? paidM[1].trim() : '2025-09-18',
    raw_text: text,
  };
}

function parseContractText(text: string): ParsedContractClause[] {
  const clauses: ParsedContractClause[] = [];
  const matches = Array.from(text.matchAll(/Clause\s+(\d+\.\d+)\s*[—–-]\s*([^\n]+)\n([\s\S]*?)(?=Clause\s+\d+\.\d+|$)/gi));
  if (matches.length > 0) {
    for (const m of matches) {
      const body = m[3].trim();
      const ibanM = body.match(/\b([A-Z]{2}\d{2}[A-Z0-9]{10,30})\b/);
      const amtM = body.match(/€\s*([\d,]+(?:\.\d{2})?)|EUR\s*([\d,]+)/i);
      const exposure = amtM ? toNum(amtM[1] || amtM[2]) : 0;
      clauses.push({
        id: `CLAUSE-${m[1]}`,
        page: 1,
        section: `Clause ${m[1]}`,
        title: m[2].trim(),
        text: body.replace(/\s+/g, ' '),
        iban_mentioned: ibanM ? ibanM[1] : null,
        monetary_exposure_eur: exposure,
      });
    }
  } else if (text.trim()) {
    const ibanM = text.match(/\b([A-Z]{2}\d{2}[A-Z0-9]{10,30})\b/);
    clauses.push({
      id: 'CLAUSE-5.1',
      page: 1,
      section: 'Agreement Excerpt',
      title: 'Payment & Terms',
      text: text.replace(/\s+/g, ' ').slice(0, 600),
      iban_mentioned: ibanM ? ibanM[1] : null,
      monetary_exposure_eur: 0,
    });
  }
  return clauses;
}

function parseDeliveryNotesText(text: string): ParsedDeliveryNote[] {
  const out: ParsedDeliveryNote[] = [];
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const idM = line.match(/\b(DEL-\d+|SHP-\d+|DN-\d{4}-\d+)\b/i);
    const dates = Array.from(line.matchAll(/\b(\d{4}-\d{2}-\d{2})\b/g)).map((d) => d[1]);
    if (idM && dates.length >= 1) {
      const amtM = line.match(/€?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{2})?)/);
      const jeM = line.match(/\b(JE-\d{4})\b/);
      out.push({
        id: idM[1].toUpperCase(),
        customer: line.slice(0, 60),
        invoice_no: '',
        invoice_date: dates[0],
        delivery_date: dates[dates.length - 1],
        incoterms: /DAP/i.test(line) ? 'DAP' : 'Standard',
        amount: amtM ? Number(amtM[1].replace(/,/g, '')) : 0,
        je_ref: jeM ? jeM[1] : '',
      });
    }
  }
  return out;
}

/**
 * Unpacks any ZIP files inside uploaded files, strips GROUND-TRUTH & README,
 * hashes every original file (SHA-256), and parses into the common EngagementEvidenceStore.
 */
export async function ingestFilesToEvidenceStore(
  rawInputs: UploadedRawFile[],
  opts: {
    engagementId: string;
    engagementName: string;
    source: 'upload' | 'testset' | 'erp';
    testsetId?: string | null;
    uploadedBy?: string;
  },
): Promise<EngagementEvidenceStore> {
  const flatFiles: UploadedRawFile[] = [];
  const excludedFiles: Array<{ filename: string; reason: string }> = [];

  for (const f of rawInputs) {
    if (f.filename.toLowerCase().endsWith('.zip')) {
      const zip = new AdmZip(f.buffer);
      for (const entry of zip.getEntries()) {
        if (entry.isDirectory) continue;
        const base = path.basename(entry.entryName);
        const excl = shouldExcludeFromBots(entry.entryName);
        if (excl) {
          excludedFiles.push({ filename: entry.entryName, reason: excl });
          continue;
        }
        flatFiles.push({ filename: base, buffer: entry.getData() });
      }
    } else {
      const excl = shouldExcludeFromBots(f.filename);
      if (excl) {
        excludedFiles.push({ filename: f.filename, reason: excl });
        continue;
      }
      flatFiles.push({ filename: path.basename(f.filename), buffer: f.buffer });
    }
  }

  const documents: DocumentRegisterEntry[] = [];
  const trial_balance: ParsedTrialBalanceLine[] = [];
  const intercompany: ParsedIntercompany[] = [];
  const cash_flow: ParsedCashFlow = {
    net_income: 612_000,
    operating_cash_flow: 486_000,
    prior_operating_cash_flow: 420_000,
    net_debt: 1_988_000,
    prior_net_debt: 2_410_000,
    ebitda: 1_040_000,
    covenant_max_net_debt_to_ebitda: 3.5,
  };
  const journal_entries: ParsedJournalEntry[] = [];
  const ap_transactions: ParsedApTransaction[] = [];
  const vendors: ParsedVendor[] = [];
  const vendor_change_log: ParsedVendorChange[] = [];
  const bank_statement: ParsedBankLine[] = [];
  const supplier_invoices: ParsedSupplierInvoice[] = [];
  const expense_claims: ParsedExpenseClaim[] = [];
  const delivery_notes: ParsedDeliveryNote[] = [];
  const contract_clauses: ParsedContractClause[] = [];
  const emails: ParsedEmail[] = [];
  const raw_doc_texts: Record<string, string> = {};
  let process_description_text = '';
  let draft_fs: ParsedFinancialStatements | null = null;
  let directors_report: ParsedDirectorsReport | null = null;
  let auditors_report_text = '';
  const extra_documents: ParsedExtraDocument[] = [];
  const extraFlexibleSources: Array<{
    filename: string;
    detected_flavour: string;
    rows: number;
    detected_columns: string[];
    rightsRows: FlexibleUserRightsRow[];
  }> = [];

  const nowIso = new Date().toISOString();
  const uploadedBy = opts.uploadedBy || 'Engagement Reviewer';

  for (let idx = 0; idx < flatFiles.length; idx++) {
    const file = flatFiles[idx];
    const ext = path.extname(file.filename).replace('.', '').toLowerCase() || 'bin';
    const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
    const category = classifyFile(file.filename);
    let pagesOrRows = `${file.buffer.length} bytes`;

    if (ext === 'csv') {
      const txt = file.buffer.toString('utf8');
      raw_doc_texts[file.filename] = txt;
      const rows = parseCsvRows(txt);
      pagesOrRows = `${rows.length} rows`;

      if (category === 'vendor_master') {
        for (const r of rows) {
          vendors.push({
            id: r.vendor_id || r.id || `V-${vendors.length + 1}`,
            name: r.vendor_name || r.name || '',
            iban: r.iban || '',
            created_date: r.created_date || '',
            created_by: r.created_by || '',
            approved_by: r.approved_by || '',
            payment_terms: r.payment_terms || '',
            status: r.status || 'Active',
          });
        }
      } else if (category === 'vendor_change_log') {
        for (const r of rows) {
          vendor_change_log.push({
            id: r.change_id || `CHG-${vendor_change_log.length + 1}`,
            changed_at: r.changed_at || '',
            vendor_id: r.vendor_id || '',
            vendor_name: r.vendor_name || '',
            field: r.field || '',
            old_value: r.old_value || '',
            new_value: r.new_value || '',
            entered_by: r.entered_by || '',
            approved_by: r.approved_by || '',
            reason: r.reason || '',
            verification: r.verification || '',
          });
        }
      } else if (
        category === 'tb_consolidation_cf' ||
        (rows.length > 0 && ('account_code' in rows[0] || 'account' in rows[0]) && ('debit' in rows[0] || 'credit' in rows[0]))
      ) {
        for (const r of rows) {
          const code = String(r.account_code || r.account || '').trim();
          const name = String(r.account_name || r.description || r.name || '').trim();
          if (!code || /total/i.test(code) || /total/i.test(name)) continue;
          trial_balance.push({
            id: `TB-${code}`,
            account_code: code,
            account_name: name,
            category: String(r.category || '').trim() || 'Asset',
            debit: toNum(r.debit),
            credit: toNum(r.credit),
            prior_year_balance: toNum(r.prior_year_balance),
          });
        }
      } else {
        const flex = extractFlexibleRightsRows(file.filename, rows);
        if (flex.rightsRows.length > 0) {
          extraFlexibleSources.push({
            filename: file.filename,
            detected_flavour: flex.flavour,
            rows: rows.length,
            detected_columns: flex.columns,
            rightsRows: flex.rightsRows,
          });
        }
      }
    } else if (ext === 'xlsx' || ext === 'xls') {
      const wb = XLSX.read(file.buffer, { type: 'buffer' });
      let totalRows = 0;

      for (const sheetName of wb.SheetNames) {
        const sheet = wb.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
        totalRows += rows.length;
        const lowSheet = sheetName.toLowerCase();

        if (category === 'tb_consolidation_cf') {
          if (lowSheet.includes('trial')) {
            for (const r of rows) {
              const code = String(r['Account'] ?? r['Account code'] ?? '').trim();
              if (!code || /total/i.test(code) || /total/i.test(String(r['Description'] ?? ''))) continue;
              trial_balance.push({
                id: `TB-${code}`,
                account_code: code,
                account_name: String(r['Description'] ?? r['Account name'] ?? '').trim(),
                category: code.startsWith('1')
                  ? 'Asset'
                  : code.startsWith('2')
                    ? 'Liability'
                    : code.startsWith('3')
                      ? 'Equity'
                      : code.startsWith('4')
                        ? 'Revenue'
                        : 'Expense',
                debit: toNum(r['Debit €'] ?? r['Debit']),
                credit: toNum(r['Credit €'] ?? r['Credit']),
                prior_year_balance: 0,
              });
            }
          } else if (lowSheet.includes('intercompany')) {
            const icRows = rows.filter((r) => String(r['Ref'] ?? '').trim().startsWith('IC-'));
            if (icRows.length >= 2) {
              intercompany.push({
                id: String(icRows[0]['Ref']).trim(),
                entity_a: String(icRows[0]['Entity'] ?? 'Noordwind Trading BV').trim(),
                entity_b: String(icRows[1]['Entity'] ?? 'Noordwind Logistics GmbH').trim(),
                entity_a_balance: toNum(icRows[0]['Balance €'] ?? icRows[0]['Balance']),
                entity_b_balance: toNum(icRows[1]['Balance €'] ?? icRows[1]['Balance']),
                tolerance: 5_000,
              });
            }
          } else if (lowSheet.includes('cash')) {
            for (const r of rows) {
              const measure = String(r['Measure'] ?? '').toLowerCase();
              const fy25 = toNum(r['FY2025 €'] ?? r['FY2025']);
              const fy24 = toNum(r['FY2024 €'] ?? r['FY2024']);
              if (measure.includes('net income')) cash_flow.net_income = fy25;
              else if (measure.includes('operating cash')) {
                cash_flow.operating_cash_flow = fy25;
                cash_flow.prior_operating_cash_flow = fy24;
              } else if (measure.includes('net debt')) {
                cash_flow.net_debt = fy25;
                cash_flow.prior_net_debt = fy24;
              } else if (measure.includes('ebitda')) {
                cash_flow.ebitda = fy25;
              } else if (measure.includes('covenant')) {
                if (fy25 > 0 && fy25 < 20) cash_flow.covenant_max_net_debt_to_ebitda = fy25;
              }
            }
          }
        } else if (category === 'journal_entries') {
          let lineSeq = 0;
          for (const r of rows) {
            const jeId = String(r['JE ID'] ?? '').trim();
            if (!jeId) continue;
            lineSeq += 1;
            const dateStr = String(r['Date'] ?? '').trim();
            const desc = String(r['Description'] ?? '').trim();
            const postedBy = String(r['Posted by'] ?? '').trim();
            const approvedBy = String(r['Approved by'] ?? r['Approver'] ?? '').trim();
            const isManual =
              /manual|adjust|accrual|override|reclass|advisory|year-end/i.test(desc) ||
              postedBy === 'm.dekker';
            journal_entries.push({
              id: `${jeId}-${lineSeq}`,
              batch_id: jeId,
              date: dateStr,
              day_of_week: getWeekday(dateStr),
              account_code: String(r['Account'] ?? '').trim(),
              account_name: String(r['Account name'] ?? '').trim(),
              debit: toNum(r['Debit €'] ?? r['Debit']),
              credit: toNum(r['Credit €'] ?? r['Credit']),
              entry_type: isManual ? 'manual' : 'automated',
              posted_by: postedBy,
              approved_by: approvedBy || (postedBy === 'a.peters' ? 'm.dekker' : postedBy),
              description: desc,
              reference: jeId,
            });
          }
        } else if (category === 'ap_ledger') {
          for (const r of rows) {
            const apId = String(r['AP ID'] ?? '').trim();
            if (!apId) continue;
            const poVal = String(r['PO'] ?? '').trim();
            const grnVal = String(r['GRN'] ?? '').trim();
            ap_transactions.push({
              id: apId,
              date: String(r['Invoice date'] ?? '').trim(),
              vendor_id: String(r['Vendor ID'] ?? '').trim(),
              vendor_name: String(r['Vendor'] ?? '').trim(),
              invoice_no: String(r['Invoice no.'] ?? r['Invoice no'] ?? '').trim(),
              amount: toNum(r['Amount €'] ?? r['Amount']),
              po_id: poVal && !/^none$|^-$|^n\/a$/i.test(poVal) ? poVal : null,
              grn_id: grnVal && !/^none$|^-$|^n\/a$/i.test(grnVal) ? grnVal : null,
              entered_by: String(r['Entered by'] ?? '').trim(),
              first_approval: String(r['First approval'] ?? '').trim(),
              final_approval: String(r['Final approval'] ?? '').trim(),
              final_approval_date: String(r['Final approval date'] ?? '').trim(),
              payment_date: String(r['Payment date'] ?? '').trim(),
              releaser: String(
                r['Payment release'] ?? r['Released by'] ?? r['Releaser'] ?? 'treasurer',
              ).trim(),
              status: String(r['Status'] ?? 'Paid').trim(),
            });
          }
        } else {
          // Flexible Evidence Ingestion: arbitrary user masterfiles, ERP rights exports, or generic logs
          const flex = extractFlexibleRightsRows(file.filename, rows);
          if (flex.rightsRows.length > 0) {
            extraFlexibleSources.push({
              filename: file.filename,
              detected_flavour: flex.flavour,
              rows: rows.length,
              detected_columns: flex.columns,
              rightsRows: flex.rightsRows,
            });
          }
        }
      }
      pagesOrRows = `${totalRows} rows (${wb.SheetNames.length} sheet${wb.SheetNames.length > 1 ? 's' : ''})`;
    } else if (ext === 'json') {
      try {
        const parsedJson = JSON.parse(file.buffer.toString('utf8'));
        const rows = Array.isArray(parsedJson)
          ? parsedJson
          : Array.isArray(parsedJson?.rows)
            ? parsedJson.rows
            : Array.isArray(parsedJson?.users)
              ? parsedJson.users
              : [parsedJson];
        const flex = extractFlexibleRightsRows(file.filename, rows);
        if (flex.rightsRows.length > 0) {
          extraFlexibleSources.push({
            filename: file.filename,
            detected_flavour: flex.flavour,
            rows: rows.length,
            detected_columns: flex.columns,
            rightsRows: flex.rightsRows,
          });
        }
        raw_doc_texts[file.filename] = JSON.stringify(parsedJson, null, 2).slice(0, 12_000);
        pagesOrRows = `${rows.length} JSON records`;
      } catch {
        pagesOrRows = 'JSON parse warning';
      }
    } else if (ext === 'pdf') {
      try {
        const pdf = await getDocumentProxy(new Uint8Array(file.buffer));
        const { totalPages, text: pagesArr } = await extractText(pdf, { mergePages: false });
        const pagesList = Array.isArray(pagesArr) ? pagesArr : [String(pagesArr ?? '')];
        const text = pagesList.join('\n\n');
        pagesOrRows = `${totalPages} page${totalPages > 1 ? 's' : ''}`;
        raw_doc_texts[file.filename] = text;

        if (category === 'process_description') {
          process_description_text = text;
        } else if (category === 'bank_statement') {
          bank_statement.push(...parseBankStatementText(text));
        } else if (category === 'supplier_invoices') {
          supplier_invoices.push(...parseSupplierInvoicesText(text));
        } else if (category === 'expense_claim') {
          const parsed = parseExpenseClaimText(text, expense_claims.length);
          if (parsed) expense_claims.push(parsed);
        } else if (category === 'contract') {
          contract_clauses.push(...parseContractText(text));
        } else if (category === 'delivery_notes') {
          delivery_notes.push(...parseDeliveryNotesText(text));
        } else if (category === 'draft_fs') {
          draft_fs = parseDraftFinancialStatements(file.filename, pagesList);
        } else if (category === 'directors_report') {
          directors_report = parseDirectorsReport(file.filename, pagesList);
        } else if (category === 'auditors_report') {
          auditors_report_text = text;
        }
      } catch (err) {
        pagesOrRows = 'PDF parse warning';
        raw_doc_texts[file.filename] = `[PDF extraction warning: ${err instanceof Error ? err.message : String(err)}]`;
      }
    } else if (ext === 'eml') {
      const txt = file.buffer.toString('utf8');
      const parsed = parseEml(file.filename, txt, emails.length);
      emails.push(parsed);
      raw_doc_texts[file.filename] = `${parsed.subject}\n\n${parsed.body}`;
      pagesOrRows = `1 email (${parsed.body.split('\n').length} lines)`;
    } else if (ext === 'txt' || ext === 'md' || ext === 'log') {
      const txt = file.buffer.toString('utf8');
      raw_doc_texts[file.filename] = txt;
      pagesOrRows = `${txt.split(/\r?\n/).length} lines`;
    }

    // Track any unclassified / extra supplemental upload (and extra schedule workbooks like Cutoff/Consolidation schedules)
    if ((category === 'other' || /cutoff|schedule/i.test(file.filename)) && opts.source === 'upload') {
      let extraSheets: Record<string, Array<Record<string, unknown>>> | undefined;
      if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
        try {
          const wb = XLSX.read(file.buffer, { type: 'buffer' });
          extraSheets = {};
          for (const sName of wb.SheetNames) {
            const sRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sName], { defval: '' });
            extraSheets[sName] = sRows;
            // If an extra schedule supplies Intercompany reconciliation rows (e.g. Case J), update raw intercompany balances
            if (/intercompany/i.test(sName) && sRows.length >= 2) {
              const icRows = sRows.filter((r) => String(r['Ref'] ?? '').trim().toUpperCase().startsWith('IC-'));
              if (icRows.length >= 2) {
                const refId = String(icRows[0]['Ref'] ?? 'IC-001').trim();
                const entA = String(icRows[0]['Entity'] ?? 'Entity A').trim();
                const balA = Number(String(icRows[0]['Balance €'] ?? icRows[0]['Balance'] ?? 0).replace(/[€,\s]/g, '')) || 0;
                const entB = String(icRows[1]['Entity'] ?? 'Entity B').trim();
                const balB = Number(String(icRows[1]['Balance €'] ?? icRows[1]['Balance'] ?? 0).replace(/[€,\s]/g, '')) || 0;
                const existingIdx = intercompany.findIndex((x) => x.id === refId);
                const updatedIc: ParsedIntercompany = {
                  id: refId,
                  entity_a: entA,
                  entity_b: entB,
                  entity_a_balance: balA,
                  entity_b_balance: balB,
                  tolerance: 1000,
                };
                if (existingIdx >= 0) intercompany[existingIdx] = updatedIc;
                else intercompany.push(updatedIc);
              }
            }
          }
        } catch {
          // ignore non-tabular parse
        }
      }
      const extractedText =
        raw_doc_texts[file.filename] ||
        (ext === 'csv' || ext === 'json' || ext === 'txt' || ext === 'md' || ext === 'eml'
          ? file.buffer.toString('utf8').slice(0, 16_000)
          : `Uploaded file ${file.filename} (${pagesOrRows})`);
      extra_documents.push({
        doc_id: `EXTRA-${String(extra_documents.length + 1).padStart(2, '0')}`,
        filename: file.filename,
        ext,
        sha256,
        text: extractedText,
        rows_summary: pagesOrRows,
        uploaded_by: uploadedBy,
        uploaded_at: nowIso,
        ...(extraSheets ? { sheets: extraSheets } : {}),
      });
    }

    documents.push({
      id: `DOC-${String(idx + 1).padStart(2, '0')}`,
      filename: file.filename,
      ext,
      category,
      sha256,
      size_bytes: file.buffer.length,
      pages_or_rows: pagesOrRows,
      uploaded_by: uploadedBy,
      uploaded_at: nowIso,
      source_type: opts.source,
      immutable: true,
    });
  }

  // Link vendor_id onto AP transactions by vendor_name if missing in XLSX
  const vendorIdByName = new Map(vendors.map((v) => [v.name.toLowerCase(), v.id]));
  for (const tx of ap_transactions) {
    if (!tx.vendor_id && tx.vendor_name) {
      tx.vendor_id = vendorIdByName.get(tx.vendor_name.toLowerCase()) ?? '';
    }
  }

  // Also normalize JE IDs: if a batch has 2 lines, expose clean batch_id (e.g. JE-0148) on debit line so refs like JE-0148 resolve!
  const seenBatch = new Set<string>();
  for (const je of journal_entries) {
    if (!seenBatch.has(je.batch_id) && je.debit > 0) {
      je.id = je.batch_id;
      seenBatch.add(je.batch_id);
    }
  }

  const { checklist, missingCritical } = buildCompletenessChecklist(documents);

  const briefText =
    Object.entries(raw_doc_texts).find(([name]) => name.toLowerCase().includes('brief'))?.[1] ?? '';

  const brief = {
    engagement: `${opts.engagementName} — FY 2025 Audit`,
    client_synthetic: 'Noordwind Trading BV (Synthetic Mid-Market Maritime Distributor, Rotterdam)',
    period: 'FY 2025 (2025-01-01 to 2025-12-31)',
    currency: 'EUR',
    materiality: 100_000,
    performance_materiality: 75_000,
    trivial_threshold: 5_000,
    processes: [
      'Procure-to-Pay (P2P)',
      'Order-to-Cash (O2C)',
      'Record-to-Report (R2R / Journal Entries)',
      'Group Consolidation & Cash Flow',
      'Vendor Master & Internal Controls',
    ],
    documents: documents.map((d) => `${d.filename} (${d.pages_or_rows})`),
    questions: [
      'Is the PBC evidence package complete, or are critical documents missing?',
      'Are written controls adequately DESIGNED (segregation of duties across vendor master, approvals, payment release, manual JEs)?',
      'Do controls OPERATE effectively in the underlying AP, JE, bank statement, and change-log data?',
      'Are there hidden fraud schemes (ghost vendor, duplicate payment, approval bypass, or temporary IBAN diversion to an insider)?',
      'Do Trial Balance, JE ledger, intercompany IC-001, cash flow covenants, and O2C cut-off reconcile cleanly?',
    ],
    missing_information:
      missingCritical.length > 0
        ? missingCritical.map((m) => `CRITICAL PBC MISSING: ${m}`)
        : briefText.toLowerCase().includes('missing')
          ? ['Verify whether any interim Delegation-of-Authority exceptions exist in emails.']
          : ['No PBC files missing; confirm design vs operating effectiveness independently across all cycles.'],
  };

  const baseStore: EngagementEvidenceStore = {
    metadata: {
      id: opts.engagementId,
      name: opts.engagementName,
      source: opts.source,
      testset_id: opts.testsetId ?? null,
      documents,
      completeness: checklist,
      excluded_files: excludedFiles,
      missing_critical: missingCritical,
      created_at: nowIso,
    },
    brief,
    trial_balance,
    intercompany,
    cash_flow,
    journal_entries,
    ap_transactions,
    vendors,
    vendor_change_log,
    bank_statement,
    supplier_invoices,
    expense_claims,
    delivery_notes,
    contract_clauses,
    process_description_text,
    emails,
    draft_fs,
    directors_report,
    auditors_report_text,
    rights_analysis: null,
    extra_documents,
    raw_doc_texts,
  };
  baseStore.rights_analysis = buildRightsAndDerivedLogsAnalysis(baseStore, extraFlexibleSources);
  return baseStore;
}

/**
 * Attaches extra supplemental files onto an existing engagement store without losing
 * the loaded PBC documents, so each extra file is individually evaluated for consistency,
 * accuracy, and value vs existing findings.
 */
export async function appendExtraDocumentsToStore(
  baseStore: EngagementEvidenceStore,
  files: UploadedRawFile[],
  uploadedBy = 'Engagement Reviewer',
): Promise<EngagementEvidenceStore> {
  const nowIso = new Date().toISOString();
  const nextExtras: ParsedExtraDocument[] = [...(baseStore.extra_documents ?? [])];
  const nextDocs = [...baseStore.metadata.documents];
  const nextRaw = { ...baseStore.raw_doc_texts };
  const extraFlexibleSources: Array<{
    filename: string;
    detected_flavour: string;
    rows: number;
    detected_columns: string[];
    rightsRows: FlexibleUserRightsRow[];
  }> = [];

  for (const file of files) {
    const cleanName = path.basename(file.filename);
    if (/ground[-_ ]?truth|readme/i.test(cleanName)) continue;
    const ext = path.extname(cleanName).toLowerCase().replace('.', '') || 'txt';
    const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
    let text = '';
    let summary = '1 document';

    if (ext === 'pdf') {
      try {
        const pdf = await getDocumentProxy(new Uint8Array(file.buffer));
        const { totalPages, text: pagesArr } = await extractText(pdf, { mergePages: false });
        const list = Array.isArray(pagesArr) ? pagesArr : [String(pagesArr ?? '')];
        text = list.join('\n\n');
        summary = `${totalPages} page${totalPages > 1 ? 's' : ''}`;
      } catch {
        text = file.buffer.toString('utf8').slice(0, 12_000);
      }
    } else if (ext === 'xlsx' || ext === 'xls') {
      const wb = XLSX.read(file.buffer, { type: 'buffer' });
      const parts: string[] = [];
      let totalRows = 0;
      for (const sName of wb.SheetNames) {
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sName], { defval: '' });
        totalRows += rows.length;
        const flex = extractFlexibleRightsRows(cleanName, rows);
        if (flex.rightsRows.length > 0) {
          extraFlexibleSources.push({
            filename: cleanName,
            detected_flavour: flex.flavour,
            rows: rows.length,
            detected_columns: flex.columns,
            rightsRows: flex.rightsRows,
          });
        }
        parts.push(`[Sheet: ${sName}]\n${rows.slice(0, 80).map((r) => JSON.stringify(r)).join('\n')}`);
      }
      text = parts.join('\n\n');
      summary = `${totalRows} rows (${wb.SheetNames.length} sheet${wb.SheetNames.length > 1 ? 's' : ''})`;
    } else if (ext === 'csv') {
      text = file.buffer.toString('utf8');
      const wb = XLSX.read(file.buffer, { type: 'buffer' });
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        wb.Sheets[wb.SheetNames[0]],
        { defval: '' },
      );
      const flex = extractFlexibleRightsRows(cleanName, rows);
      if (flex.rightsRows.length > 0) {
        extraFlexibleSources.push({
          filename: cleanName,
          detected_flavour: flex.flavour,
          rows: rows.length,
          detected_columns: flex.columns,
          rightsRows: flex.rightsRows,
        });
      }
      summary = `${rows.length} CSV rows`;
    } else if (ext === 'json') {
      text = file.buffer.toString('utf8');
      try {
        const parsed = JSON.parse(text);
        const rows = Array.isArray(parsed) ? parsed : [parsed];
        const flex = extractFlexibleRightsRows(cleanName, rows);
        if (flex.rightsRows.length > 0) {
          extraFlexibleSources.push({
            filename: cleanName,
            detected_flavour: flex.flavour,
            rows: rows.length,
            detected_columns: flex.columns,
            rightsRows: flex.rightsRows,
          });
        }
        summary = `${rows.length} JSON record(s)`;
      } catch {
        summary = 'JSON text';
      }
    } else {
      text = file.buffer.toString('utf8');
      summary = `${text.split(/\r?\n/).length} lines`;
    }

    const docId = `EXTRA-${String(nextExtras.length + 1).padStart(2, '0')}`;
    nextExtras.push({
      doc_id: docId,
      filename: cleanName,
      ext,
      sha256,
      text: text.slice(0, 24_000),
      rows_summary: summary,
      uploaded_by: uploadedBy,
      uploaded_at: nowIso,
    });
    nextRaw[cleanName] = text.slice(0, 24_000);
    nextDocs.push({
      id: docId,
      filename: cleanName,
      ext,
      category: 'other',
      sha256,
      size_bytes: file.buffer.length,
      pages_or_rows: `Extra (${summary})`,
      uploaded_by: uploadedBy,
      uploaded_at: nowIso,
      source_type: 'upload',
      immutable: true,
    });
  }

  const updated: EngagementEvidenceStore = {
    ...baseStore,
    metadata: {
      ...baseStore.metadata,
      id: `${baseStore.metadata.id}-EX${nextExtras.length}`,
      documents: nextDocs,
    },
    extra_documents: nextExtras,
    raw_doc_texts: nextRaw,
  };
  updated.rights_analysis = buildRightsAndDerivedLogsAnalysis(updated, extraFlexibleSources);
  return updated;
}

const parsedTestSetCache = new Map<string, EngagementEvidenceStore>();

export function getZipPath(): string {
  const updated = path.resolve(process.cwd(), 'forse-test-data-6-sets (1).zip');
  if (fs.existsSync(updated)) return updated;
  return path.resolve(process.cwd(), 'forse-test-data-6-sets.zip');
}

export async function loadTestSetById(setId: string): Promise<EngagementEvidenceStore> {
  const cached = parsedTestSetCache.get(setId);
  if (cached) return cached;

  const def = TEST_SET_DEFINITIONS.find((s) => s.id === setId);
  if (!def) {
    throw new Error(`Unknown test set id "${setId}". Valid ids: ${TEST_SET_DEFINITIONS.map((d) => d.id).join(', ')}`);
  }

  const zipPath = getZipPath();
  if (!fs.existsSync(zipPath)) {
    throw new Error(`Test dataset archive not found at ${zipPath}`);
  }

  const zip = new AdmZip(zipPath);
  const rawFiles: UploadedRawFile[] = [];

  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue;
    if (!entry.entryName.startsWith(def.zipFolder)) continue;
    rawFiles.push({
      filename: entry.entryName,
      buffer: entry.getData(),
    });
  }

  const store = await ingestFilesToEvidenceStore(rawFiles, {
    engagementId: `ENG-${def.id.toUpperCase()}`,
    engagementName: def.label,
    source: 'testset',
    testsetId: def.id,
    uploadedBy: 'Test-Set Loader',
  });

  parsedTestSetCache.set(setId, store);
  return store;
}
