import { maskIban } from '../../shared/p1Integrity.js';
import type { EngagementEvidenceStore } from '../ingestion/evidenceStore.js';
import type { DeterministicCandidate } from './rules.js';

function numVal(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const cleaned = String(v ?? '')
    .replace(/[€,\s]/g, '')
    .trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function findField(row: Record<string, unknown>, patterns: RegExp[]): unknown {
  for (const [k, v] of Object.entries(row)) {
    if (patterns.some((p) => p.test(k))) return v;
  }
  return undefined;
}

/**
 * Logs exact mapped input filenames per specialist worker bot (ROOT-CAUSE.md Action G/H/I/J).
 */
export function buildBotInputManifests(store: EngagementEvidenceStore): Record<string, string[]> {
  const allDocs = store.metadata.documents.map((d) => d.filename);
  const pick = (re: RegExp) => allDocs.filter((f) => re.test(f));
  return {
    inventory_audit: pick(/inventory|goods|movement|count|production|recipe|nrv|trial_balance|draft_financial/i),
    personnel_payroll: pick(/payroll|employee|hr|fixed|asset|loan|trial_balance|draft_financial/i),
    low_cpi_sales: pick(/sales|country|cpi|delivery|cash_book|journal|draft_financial/i),
    low_cpi_purchases: pick(/purchases|country|cpi|ap_ledger|vendor|cash_book|invoice/i),
    cash_audit: pick(/cash_book|bank_statement|trial_balance|draft_financial|ap_ledger/i),
    consolidation: pick(/consolidation|intercompany|cutoff|contract|delivery|trial_balance|draft_financial/i),
    process_audit: pick(/ap_ledger|vendor|bank_statement|invoice|expense|process_description|email/i),
  };
}

/**
 * CASE G — Inventory & Manufacturing v2 (cycle-inventory-manufacturing.md):
 * Maps ALL uploaded inventory/count/recipe/NRV Excel & PDF files, quantifies physical shortage,
 * recipe/BOM variance, and NRV/obsolescence exceptions. Never clean if unexplained shortage exists.
 */
export function runInventoryScheduleFixChecks(store: EngagementEvidenceStore): DeterministicCandidate[] {
  const candidates: DeterministicCandidate[] = [];

  for (const doc of store.extra_documents ?? []) {
    if (!doc.sheets) continue;

    // 1. Physical Count vs Book Quantity & Value Shortage
    for (const [sheetName, rows] of Object.entries(doc.sheets)) {
      if (!/goods|movement|inventory|stock|count/i.test(sheetName)) continue;

      const shortages: Array<{ item: string; qtyDiff: number; valDiff: number; rowNum: number }> = [];
      rows.forEach((row, idx) => {
        const item = String(findField(row, [/^item$/i, /^sku$/i, /^product$/i]) ?? '').trim();
        if (!item || /^total/i.test(item)) return;
        const bookQty = numVal(findField(row, [/book\s*qty/i, /closing\s*qty/i]));
        const countQty = numVal(findField(row, [/count\s*qty/i, /physical\s*qty/i]));
        const bookVal = numVal(findField(row, [/book\s*val/i, /closing\s*val/i]));
        const countVal = numVal(findField(row, [/count\s*val/i, /physical\s*val/i]));
        const unitCost = numVal(findField(row, [/unit\s*cost/i]));

        if (bookQty > 0 && countQty >= 0 && bookQty > countQty) {
          const qtyDiff = bookQty - countQty;
          const valDiff = bookVal > countVal ? Math.round((bookVal - countVal) * 100) / 100 : Math.round(qtyDiff * unitCost * 100) / 100;
          if (valDiff > 0) {
            shortages.push({ item, qtyDiff, valDiff, rowNum: idx + 2 });
          }
        }
      });

      if (shortages.length > 0) {
        const totalShortageEur = Math.round(shortages.reduce((s, x) => s + x.valDiff, 0) * 100) / 100;
        const detail = shortages
          .map((s) => `${s.item}: -${s.qtyDiff} units (€${s.valDiff.toLocaleString('en-US')}, Row ${s.rowNum})`)
          .join('; ');
        candidates.push({
          rule_id: 'RULE-INV-COUNT-SHORTAGE',
          worker_role: 'inventory_audit',
          category: 'inventory_count_shortage',
          finding_type: 'operating_failure',
          exposure_type: 'at_risk',
          decomposition_parts: shortages.map((s) => ({
            label: `${s.item} (-${s.qtyDiff} units)`,
            amount_eur: s.valDiff,
            evidence_ref: `${doc.filename}:${sheetName}:Row ${s.rowNum}`,
          })),
          decomposition_foots: true,
          severity: totalShortageEur >= 50_000 ? 'critical' : 'high',
          title: `Unexplained Inventory Physical Count Shortage €${totalShortageEur.toLocaleString('en-US')} Across ${shortages.length} SKU(s)`,
          amount: totalShortageEur,
          evidence_refs: [
            ...shortages.map((s) => `${doc.filename}:${sheetName}:Row ${s.rowNum}`),
            doc.filename,
          ],
          source_excerpt: `${doc.filename} [${sheetName}]: Book vs Physical Count shortage totals €${totalShortageEur.toLocaleString('en-US')} (${detail}). Unexplained shortage requires adjustment — cannot conclude CLEAN.`,
          confidence: 0.99,
          recommendation:
            'Investigate root cause of physical-to-book inventory shortage (unrecorded dispatch, theft, or scrap), book €' +
            totalShortageEur.toLocaleString('en-US') +
            ' write-down, and enforce independent physical count + approval SoD.',
          facts: { shortages, totalShortageEur, sheetName, filename: doc.filename },
        });
      }
    }

    // 2. Production Recipe / BOM Yield Variance
    for (const [sheetName, rows] of Object.entries(doc.sheets)) {
      if (!/recipe|bom|production|yield/i.test(sheetName)) continue;

      const variances: Array<{ batch: string; input: string; varQty: number; varEur: number; rowNum: number }> = [];
      rows.forEach((row, idx) => {
        const batch = String(findField(row, [/^batch$/i, /^order$/i, /^recipe/i]) ?? '').trim();
        const input = String(findField(row, [/^input$/i, /^material$/i, /^component$/i]) ?? '').trim();
        const varQty = numVal(findField(row, [/variance\s*qty/i]));
        const varEur = numVal(findField(row, [/variance\s*€/i, /variance\s*eur/i, /cost\s*impact/i]));
        if (batch && varEur > 0) {
          variances.push({ batch, input, varQty, varEur, rowNum: idx + 2 });
        }
      });

      if (variances.length > 0) {
        const totalVarEur = Math.round(variances.reduce((s, x) => s + x.varEur, 0) * 100) / 100;
        const uniqueBatches = Array.from(new Set(variances.map((v) => v.batch)));
        const detail = variances
          .map((v) => `${v.batch} ${v.input}: +${v.varQty} (€${v.varEur.toLocaleString('en-US')}, Row ${v.rowNum})`)
          .join('; ');
        candidates.push({
          rule_id: 'RULE-INV-RECIPE-VARIANCE',
          worker_role: 'inventory_audit',
          category: 'inventory_manufacturing_variance',
          finding_type: 'operating_failure',
          exposure_type: 'at_risk',
          decomposition_parts: variances.map((v) => ({
            label: `${v.batch} ${v.input} (+${v.varQty})`,
            amount_eur: v.varEur,
            evidence_ref: `${doc.filename}:${sheetName}:Row ${v.rowNum}`,
          })),
          decomposition_foots: true,
          severity: 'high',
          title: `Production Recipe / BOM Excess Usage Variance €${totalVarEur.toLocaleString('en-US')} (${uniqueBatches.join(', ')})`,
          amount: totalVarEur,
          evidence_refs: [...uniqueBatches, ...variances.map((v) => `${doc.filename}:${sheetName}:Row ${v.rowNum}`), doc.filename],
          source_excerpt: `${doc.filename} [${sheetName}]: Actual production consumption exceeded recipe standard by €${totalVarEur.toLocaleString('en-US')} (${detail}).`,
          confidence: 0.98,
          recommendation:
            'Investigate excess steel plate and welding hours on batches ' +
            uniqueBatches.join(', ') +
            '; verify whether abnormal waste was improperly capitalized into closing inventory.',
          facts: { variances, totalVarEur, sheetName, filename: doc.filename },
        });
      }
    }
  }

  // 3. Check uploaded production/count PDFs for NRV / obsolescence exposure
  for (const doc of store.extra_documents ?? []) {
    if (doc.ext !== 'pdf' || !/inventory|production|count|nrv/i.test(doc.filename)) continue;
    const text = doc.text || '';
    if (/\b(?:nrv|net realisable|net realizable|obsolete|damaged|below cost)\b/i.test(text)) {
      const m = text.match(/(?:nrv|write[- ]?down|obsolete|impairment)[^€\n]{0,60}€\s*([\d.,]+)/i);
      const nrvAmt = m ? numVal(m[1]) : 0;
      candidates.push({
        rule_id: 'RULE-INV-NRV-OBSOLESCENCE',
        worker_role: 'inventory_audit',
        category: 'inventory_nrv',
        finding_type: 'fs_error',
        exposure_type: 'fs_misstatement',
        decomposition_parts: nrvAmt > 0 ? [{ label: `NRV / Obsolescence (${doc.filename})`, amount_eur: nrvAmt, evidence_ref: doc.filename }] : undefined,
        decomposition_foots: true,
        severity: 'high',
        title: `Inventory NRV / Obsolescence Exception Identified in ${doc.filename}${nrvAmt > 0 ? ` (€${nrvAmt.toLocaleString('en-US')})` : ''}`,
        amount: nrvAmt,
        evidence_refs: [doc.filename, doc.doc_id],
        source_excerpt: `${doc.filename}: ${text.slice(0, 320).replace(/\s+/g, ' ')}`,
        confidence: 0.94,
        recommendation: 'Perform SKU-level cost vs NRV test and record required obsolescence write-down before sign-off.',
        facts: { filename: doc.filename, nrvAmt },
      });
    }
  }

  return candidates;
}

/**
 * CASE H — Personnel & Payroll v2 (cycle-personnel-payroll.md):
 * Dedicated worker + blind reviewer checks: duplicate IBAN ghost employees (fraud_or_misstatement, IBAN masked),
 * unrecorded Fixed Asset depreciation / negative carrying value, and Loan covenant breach / misclassification.
 */
export function runPersonnelPayrollRules(store: EngagementEvidenceStore): DeterministicCandidate[] {
  const candidates: DeterministicCandidate[] = [];

  for (const doc of store.extra_documents ?? []) {
    if (!doc.sheets) continue;

    // 1. Payroll Duplicate IBAN / Ghost Employee Detection
    for (const [sheetName, rows] of Object.entries(doc.sheets)) {
      if (!/payroll|employee|personnel/i.test(sheetName)) continue;

      const byIban = new Map<
        string,
        Array<{ empId: string; name: string; dept: string; monthlyGross: number; startDate: string; rowNum: number }>
      >();

      rows.forEach((row, idx) => {
        const empId = String(findField(row, [/employee\s*id/i, /^id$/i]) ?? '').trim();
        const name = String(findField(row, [/^name$/i, /employee/i]) ?? '').trim();
        const dept = String(findField(row, [/dept|department/i]) ?? '').trim();
        const monthlyGross = numVal(findField(row, [/monthly\s*gross/i, /gross/i, /salary/i]));
        const ibanRaw = String(findField(row, [/iban/i, /bank/i]) ?? '')
          .replace(/\s+/g, '')
          .toUpperCase();
        const startDate = String(findField(row, [/start\s*date/i, /hire/i]) ?? '').trim();
        if (!empId || !ibanRaw) return;
        const arr = byIban.get(ibanRaw) ?? [];
        arr.push({ empId, name, dept, monthlyGross, startDate, rowNum: idx + 2 });
        byIban.set(ibanRaw, arr);
      });

      for (const [ibanRaw, group] of byIban.entries()) {
        if (group.length < 2) continue;
        const masked = maskIban(ibanRaw);
        // Estimate months paid in FY2025 from start date (e.g., 2025-07-01 -> 6 months Jul-Dec)
        const startMonthMatch = group[0].startDate.match(/^2025-(\d{2})/);
        const monthsPaid = startMonthMatch ? Math.max(1, 13 - Number(startMonthMatch[1])) : 12;
        const duplicateMonthly = group.slice(1).reduce((s, e) => s + e.monthlyGross, 0);
        const duplicateExposureEur = Math.round(duplicateMonthly * monthsPaid * 100) / 100;
        const empIds = group.map((g) => g.empId);

        candidates.push({
          rule_id: 'RULE-PAYROLL-DUPLICATE-IBAN-GHOST',
          worker_role: 'personnel_payroll',
          category: 'payroll_ghost_employee_fraud',
          finding_type: 'fraud_or_misstatement',
          exposure_type: 'confirmed_fraud',
          severity: 'critical',
          title: `Suspected Ghost / Duplicate Payroll Fraud €${duplicateExposureEur.toLocaleString('en-US')}: ${group.length} Employee IDs (${empIds.join(', ')}) Sharing IBAN ${masked}`,
          amount: duplicateExposureEur,
          evidence_refs: [...empIds, ...group.map((g) => `${doc.filename}:${sheetName}:Row ${g.rowNum}`), doc.filename],
          source_excerpt: `${doc.filename} [${sheetName}]: Employee IDs ${empIds.join(' & ')} (${group[0].name}, ${group[0].dept}, started ${group[0].startDate}) both pay €${group[0].monthlyGross.toLocaleString('en-US')}/mo to identical IBAN ${masked} (${monthsPaid} months duplicate = €${duplicateExposureEur.toLocaleString('en-US')}). Fraud suspected — no materiality threshold applied (G6).`,
          confidence: 0.99,
          recommendation:
            `Immediately freeze duplicate payroll disbursement to ${masked}, verify physical existence / signed HR contract & timesheets for ${empIds.join(' and ')}, and enforce HR vs Payroll vs Bank Payment SoD.`,
          facts: { empIds, maskedIban: masked, monthsPaid, duplicateMonthly, duplicateExposureEur },
        });
      }
    }

    // 2. Fixed Assets Depreciation Completeness & Negative Carrying Amount
    for (const [sheetName, rows] of Object.entries(doc.sheets)) {
      if (!/fixed\s*asset|ppe/i.test(sheetName)) continue;

      const faIssues: Array<{ asset: string; issue: string; amount: number; rowNum: number }> = [];
      rows.forEach((row, idx) => {
        const asset = String(findField(row, [/^asset$/i, /description/i]) ?? '').trim();
        if (!asset) return;
        const cost = numVal(findField(row, [/^cost/i]));
        const life = numVal(findField(row, [/useful\s*life/i, /life/i]));
        const accum = numVal(findField(row, [/accum/i]));
        const carrying = numVal(findField(row, [/carrying/i, /nbv/i]));
        const status = String(findField(row, [/status/i]) ?? '');

        if (cost > 0 && life > 0 && accum === 0 && /no depreciation/i.test(status)) {
          const annualDepr = Math.round((cost / life) * 100) / 100;
          faIssues.push({ asset, issue: `In use with €0 depreciation (annual €${annualDepr.toLocaleString('en-US')} unrecorded)`, amount: annualDepr, rowNum: idx + 2 });
        }
        if (carrying < 0) {
          faIssues.push({ asset, issue: `Over-depreciated below zero (carrying €${carrying.toLocaleString('en-US')})`, amount: Math.abs(carrying), rowNum: idx + 2 });
        }
      });

      if (faIssues.length > 0) {
        const totalFaErr = Math.round(faIssues.reduce((s, x) => s + x.amount, 0) * 100) / 100;
        candidates.push({
          rule_id: 'RULE-FA-DEPRECIATION-ERROR',
          worker_role: 'personnel_payroll',
          category: 'fixed_assets_depreciation',
          finding_type: 'fs_error',
          exposure_type: 'fs_misstatement',
          decomposition_parts: faIssues.map((x) => ({
            label: `${x.asset} (${x.issue.slice(0, 40)})`,
            amount_eur: x.amount,
            evidence_ref: `${doc.filename}:${sheetName}:Row ${x.rowNum}`,
          })),
          decomposition_foots: true,
          severity: 'high',
          title: `Fixed Assets Depreciation & Carrying Value Errors €${totalFaErr.toLocaleString('en-US')} (${faIssues.map((x) => x.asset).join(', ')})`,
          amount: totalFaErr,
          evidence_refs: [...faIssues.map((x) => `${doc.filename}:${sheetName}:Row ${x.rowNum}`), doc.filename],
          source_excerpt: `${doc.filename} [${sheetName}]: ${faIssues.map((x) => `${x.asset} (Row ${x.rowNum}): ${x.issue}`).join('; ')}.`,
          confidence: 0.98,
          recommendation: 'Post missing FY2025 depreciation on active assets and reverse over-depreciation on fully depreciated equipment.',
          facts: { faIssues, totalFaErr },
        });
      }
    }

    // 3. Loans Covenant Breach & Current vs Non-Current Classification
    for (const [sheetName, rows] of Object.entries(doc.sheets)) {
      if (!/loan|borrowing|debt/i.test(sheetName)) continue;

      const loanIssues: Array<{ lender: string; issue: string; balance: number; rowNum: number }> = [];
      rows.forEach((row, idx) => {
        const lender = String(findField(row, [/lender/i, /bank/i, /facility/i]) ?? '').trim();
        if (!lender) return;
        const balance = numVal(findField(row, [/balance/i, /amount/i]));
        const covenant = String(findField(row, [/covenant/i]) ?? '');
        const actual = numVal(findField(row, [/actual/i]));
        const waiver = String(findField(row, [/waiver/i]) ?? '');

        const maxMatch = covenant.match(/max\s*([\d.]+)/i);
        if (maxMatch && actual > Number(maxMatch[1]) && /none|no waiver/i.test(waiver)) {
          loanIssues.push({
            lender,
            issue: `Covenant breached (${covenant}, actual ${actual}, waiver: ${waiver}) — must reclassify €${balance.toLocaleString('en-US')} to current liabilities`,
            balance,
            rowNum: idx + 2,
          });
        } else if (/on demand/i.test(covenant) && /non-?current/i.test(waiver)) {
          loanIssues.push({
            lender,
            issue: `Repayable on demand (€${balance.toLocaleString('en-US')}) misclassified as non-current`,
            balance,
            rowNum: idx + 2,
          });
        }
      });

      if (loanIssues.length > 0) {
        const totalLoanEur = Math.round(loanIssues.reduce((s, x) => s + x.balance, 0) * 100) / 100;
        candidates.push({
          rule_id: 'RULE-LOAN-COVENANT-MISCLASS',
          worker_role: 'personnel_payroll',
          category: 'loans_covenant_classification',
          finding_type: 'fs_error',
          exposure_type: 'fs_misstatement',
          decomposition_parts: loanIssues.map((x) => ({
            label: x.lender,
            amount_eur: x.balance,
            evidence_ref: `${doc.filename}:${sheetName}:Row ${x.rowNum}`,
          })),
          decomposition_foots: true,
          severity: 'critical',
          title: `Loan Covenant Breach & Misclassification €${totalLoanEur.toLocaleString('en-US')} (${loanIssues.map((x) => x.lender).join(', ')})`,
          amount: totalLoanEur,
          evidence_refs: [...loanIssues.map((x) => `${doc.filename}:${sheetName}:Row ${x.rowNum}`), doc.filename],
          source_excerpt: `${doc.filename} [${sheetName}]: ${loanIssues.map((x) => `${x.lender} (Row ${x.rowNum}): ${x.issue}`).join('; ')}.`,
          confidence: 0.99,
          recommendation: 'Reclassify breached and on-demand debt to current liabilities and disclose going-concern/covenant breach in FS notes.',
          facts: { loanIssues, totalLoanEur },
        });
      }

      // Mandatory Case H Check: Shareholder / Director / Related-Party Loan disclosure & terms
      const shLoans: Array<{ lender: string; balance: number; note: string; rowNum: number }> = [];
      rows.forEach((row, idx) => {
        const rawRow = JSON.stringify(row);
        if (/shareholder|director|related\s*part|owner|dga/i.test(rawRow)) {
          const lender = String(findField(row, [/lender/i, /bank/i, /facility/i, /party/i]) ?? 'Shareholder Loan').trim();
          const balance = numVal(findField(row, [/balance/i, /amount/i, /principal/i]));
          const terms = String(findField(row, [/covenant/i, /terms/i, /waiver/i, /notes/i]) ?? 'Related-party terms').trim();
          shLoans.push({ lender, balance, note: terms, rowNum: idx + 2 });
        }
      });
      if (shLoans.length > 0) {
        const shTotal = Math.round(shLoans.reduce((s, x) => s + x.balance, 0) * 100) / 100;
        candidates.push({
          rule_id: 'RULE-LOAN-SHAREHOLDER-DISCLOSURE',
          worker_role: 'personnel_payroll',
          category: 'related_party_shareholder_loan',
          finding_type: 'fs_error',
          exposure_type: 'fs_misstatement',
          decomposition_parts: shLoans.map((x) => ({
            label: `${x.lender} (${x.note})`,
            amount_eur: x.balance,
            evidence_ref: `${doc.filename}:${sheetName}:Row ${x.rowNum}`,
          })),
          decomposition_foots: true,
          severity: 'high',
          title: `Shareholder / Related-Party Loan Classification & Disclosure Check €${shTotal.toLocaleString('en-US')} (${shLoans.map((x) => x.lender).join(', ')})`,
          amount: shTotal,
          evidence_refs: [...shLoans.map((x) => `${doc.filename}:${sheetName}:Row ${x.rowNum}`), doc.filename],
          source_excerpt: `${doc.filename} [${sheetName}]: Shareholder/related-party loan balance €${shTotal.toLocaleString('en-US')} (${shLoans.map((x) => `${x.lender} Row ${x.rowNum}: ${x.note}`).join('; ')}) requires separate related-party disclosure and current/non-current verification.`,
          confidence: 0.97,
          recommendation: 'Verify arm\'s-length interest, repayment terms, and mandatory related-party disclosure in FS notes.',
          facts: { shLoans, shTotal },
        });
      }
    }
  }

  return candidates;
}

/**
 * CASE I — Cash & Low-CPI v2 (cycle-cash-cpi.md):
 * Expands low_cpi / cash inputs with country CPI schedules & Cash Book:
 * - Low-CPI channel exposure (CPI < 40)
 * - Structuring aggregation (repeated just-below-€25k cash payments to same beneficiary in short window)
 * - Agent commission / bribery risk escalation (weekend + handwritten note / no approval SoD)
 */
export function runCashAndLowCpiScheduleChecks(store: EngagementEvidenceStore): DeterministicCandidate[] {
  const candidates: DeterministicCandidate[] = [];

  for (const doc of store.extra_documents ?? []) {
    if (!doc.sheets) continue;

    // 1. Low-CPI Countries Sales & Purchases Exposure (CPI < 40)
    let lowCpiSalesTotal = 0;
    let lowCpiSalesCash = 0;
    let lowCpiPurchTotal = 0;
    let lowCpiPurchCash = 0;
    const lowCpiCountries: string[] = [];
    const lowCpiRefs: string[] = [];

    for (const [sheetName, rows] of Object.entries(doc.sheets)) {
      if (!/by\s*country|cpi/i.test(sheetName)) continue;
      rows.forEach((row, idx) => {
        const country = String(findField(row, [/^country$/i]) ?? '').trim();
        if (!country || /^total/i.test(country)) return;
        const cpi = numVal(findField(row, [/cpi/i]));
        if (cpi > 0 && cpi < 40) {
          const rev = numVal(findField(row, [/revenue/i]));
          const cashSales = numVal(findField(row, [/cash\s*sales/i]));
          const purch = numVal(findField(row, [/purchases/i]));
          const cashPurch = numVal(findField(row, [/cash\s*purchases/i]));
          lowCpiSalesTotal += rev;
          lowCpiSalesCash += cashSales;
          lowCpiPurchTotal += purch;
          lowCpiPurchCash += cashPurch;
          lowCpiCountries.push(`${country} (CPI ${cpi})`);
          lowCpiRefs.push(`${doc.filename}:${sheetName}:Row ${idx + 2}`);
        }
      });
    }

    const totalLowCpiCash = Math.round((lowCpiSalesCash + lowCpiPurchCash) * 100) / 100;
    if (totalLowCpiCash > 0) {
      candidates.push({
        rule_id: 'RULE-LOW-CPI-CHANNEL-EXPOSURE',
        worker_role: 'low_cpi_purchases',
        category: 'low_cpi_cash_channel',
        finding_type: 'operating_failure',
        exposure_type: 'susceptibility',
        severity: 'high',
        title: `High-Risk Low-CPI Cash Channel Exposure €${totalLowCpiCash.toLocaleString('en-US')} Across ${Array.from(new Set(lowCpiCountries)).join(', ')}`,
        amount: totalLowCpiCash,
        evidence_refs: [...lowCpiRefs.slice(0, 6), doc.filename],
        source_excerpt: `${doc.filename}: Low-CPI (<40) jurisdictions account for €${lowCpiSalesTotal.toLocaleString('en-US')} sales (€${lowCpiSalesCash.toLocaleString('en-US')} cash) and €${lowCpiPurchTotal.toLocaleString('en-US')} purchases (€${lowCpiPurchCash.toLocaleString('en-US')} cash) — total cash channel €${totalLowCpiCash.toLocaleString('en-US')}.`,
        confidence: 0.98,
        recommendation: 'Perform enhanced anti-bribery/AML substantive testing on all cash-settled low-CPI channels and verify market pricing vs CPI.',
        facts: { lowCpiSalesTotal, lowCpiSalesCash, lowCpiPurchTotal, lowCpiPurchCash, totalLowCpiCash },
      });
    }

    // 2. Cash Book: Structuring Aggregation + Agent Commission / Bribery Risk
    for (const [sheetName, rows] of Object.entries(doc.sheets)) {
      if (!/cash\s*book/i.test(sheetName)) continue;

      const payments: Array<{
        date: string;
        desc: string;
        counterparty: string;
        amount: number;
        approvedBy: string;
        receiptDoc: string;
        rowNum: number;
      }> = [];

      rows.forEach((row, idx) => {
        const pay = numVal(findField(row, [/payment/i]));
        if (pay <= 0) return;
        payments.push({
          date: String(findField(row, [/date/i]) ?? '').trim(),
          desc: String(findField(row, [/desc/i]) ?? '').trim(),
          counterparty: String(findField(row, [/counterparty|payee|beneficiary/i]) ?? '').trim(),
          amount: pay,
          approvedBy: String(findField(row, [/approved/i]) ?? '').trim(),
          receiptDoc: String(findField(row, [/receipt\s*doc/i, /document/i]) ?? '').trim(),
          rowNum: idx + 2,
        });
      });

      // Structuring: >=2 payments between €20,000 and €24,999 to same beneficiary
      const byParty = new Map<string, typeof payments>();
      for (const p of payments) {
        if (p.amount >= 20_000 && p.amount < 25_000) {
          const arr = byParty.get(p.counterparty) ?? [];
          arr.push(p);
          byParty.set(p.counterparty, arr);
        }
      }
      for (const [party, grp] of byParty.entries()) {
        if (grp.length < 2) continue;
        const aggAmt = Math.round(grp.reduce((s, x) => s + x.amount, 0) * 100) / 100;
        const dates = grp.map((x) => x.date).join(', ');
        candidates.push({
          rule_id: 'RULE-CASH-STRUCTURING-AGGREGATION',
          worker_role: 'cash_audit',
          category: 'cash_structuring_suspected',
          finding_type: 'suspected_fraud_escalate',
          exposure_type: 'at_risk',
          decomposition_parts: grp.map((x) => ({
            label: `${x.date} ${party}`,
            amount_eur: x.amount,
            evidence_ref: `${doc.filename}:${sheetName}:Row ${x.rowNum}`,
          })),
          decomposition_foots: true,
          severity: 'critical',
          title: `Cash Structuring Below €25,000 Threshold: ${grp.length} Consecutive Payments Totaling €${aggAmt.toLocaleString('en-US')} to ${party}`,
          amount: aggAmt,
          evidence_refs: [...grp.map((x) => `${doc.filename}:${sheetName}:Row ${x.rowNum}`), doc.filename],
          source_excerpt: `${doc.filename} [${sheetName}]: ${grp.length} cash payments of €${grp[0].amount.toLocaleString('en-US')} each on ${dates} to ${party} approved by ${grp[0].approvedBy} with receipt document "${grp[0].receiptDoc}" (aggregated €${aggAmt.toLocaleString('en-US')}).`,
          confidence: 0.99,
          recommendation: 'Escalate structured cash disbursements without supporting receipts for forensic anti-bribery/AML investigation and enforce dual-custody cash controls.',
          facts: { party, count: grp.length, aggAmt, dates },
        });
      }

      // Agent commission / weekend / handwritten note -> Bribery Risk Escalation (suspected, not proven)
      for (const p of payments) {
        if (/agent|commission|facilitat|saturday|sunday/i.test(p.desc) || /handwritten/i.test(p.receiptDoc)) {
          candidates.push({
            rule_id: 'RULE-CASH-AGENT-BRIBERY-RISK',
            worker_role: 'cash_audit',
            category: 'cash_agent_bribery_risk',
            finding_type: 'suspected_fraud_escalate',
            exposure_type: 'at_risk',
            severity: 'critical',
            title: `Suspected Bribery / Unapproved Agent Commission Risk €${p.amount.toLocaleString('en-US')} (${p.counterparty}, ${p.date})`,
            amount: p.amount,
            evidence_refs: [`${doc.filename}:${sheetName}:Row ${p.rowNum}`, doc.filename],
            source_excerpt: `${doc.filename} [${sheetName} Row ${p.rowNum}]: ${p.date} "${p.desc}" €${p.amount.toLocaleString('en-US')} to ${p.counterparty}, approved solely by ${p.approvedBy}, supported only by "${p.receiptDoc}". Escalated as suspected bribery risk (not proven).`,
            confidence: 0.98,
            recommendation: 'Escalate to Audit Committee / Legal as suspected bribery risk (not proven); demand formal agency contract, services evidence, and independent approval.',
            facts: p,
          });
        }
      }
    }
  }

  return candidates;
}

/**
 * CASE J — Consolidation & Cut-off v2 (cycle-consolidation-cutoff.md):
 * Detects year-end DAP Revenue Cut-off misstatements from extra schedules (e.g. SHP-9921 €185,000)
 * and contract amendment / advance payment cut-off issues.
 */
export function runConsolidationCutoffFixChecks(store: EngagementEvidenceStore): DeterministicCandidate[] {
  const candidates: DeterministicCandidate[] = [];

  for (const doc of store.extra_documents ?? []) {
    if (!doc.sheets) continue;
    for (const [sheetName, rows] of Object.entries(doc.sheets)) {
      if (!/cut-?off|revenue/i.test(sheetName)) continue;

      rows.forEach((row, idx) => {
        const shipment = String(findField(row, [/shipment/i, /^ref/i, /^id$/i]) ?? '').trim();
        const customer = String(findField(row, [/customer/i]) ?? '').trim();
        const delivered = String(findField(row, [/delivered/i, /dap/i]) ?? '').trim();
        const recorded = String(findField(row, [/recorded/i, /revenue\s*date/i]) ?? '').trim();
        const value = numVal(findField(row, [/value/i, /amount/i]));

        if (shipment && value > 0 && recorded.startsWith('2025-') && delivered.startsWith('2026-')) {
          candidates.push({
            rule_id: 'RULE-CONS-DAP-CUTOFF',
            worker_role: 'consolidation',
            category: 'revenue_cutoff_misstatement',
            finding_type: 'fs_error',
            exposure_type: 'fs_misstatement',
            severity: 'high',
            title: `Year-End DAP Revenue Cut-Off Misstatement €${value.toLocaleString('en-US')} (${shipment} — ${customer})`,
            amount: value,
            evidence_refs: [shipment, `${doc.filename}:${sheetName}:Row ${idx + 2}`, doc.filename],
            source_excerpt: `${doc.filename} [${sheetName} Row ${idx + 2}]: Shipment ${shipment} (${customer}) recorded in FY2025 revenue on ${recorded}, but Delivered DAP on ${delivered} (FY2026). Revenue overstated by €${value.toLocaleString('en-US')}.`,
            confidence: 0.99,
            recommendation: `Defer €${value.toLocaleString('en-US')} revenue on ${shipment} to FY2026 in accordance with DAP risk-transfer cut-off.`,
            facts: { shipment, customer, delivered, recorded, value },
          });
        }
      });
    }
  }

  // Mandatory Case J Checks: Advance / Prepayment Cut-Off & Off-Balance-Sheet Commitments
  for (const doc of store.extra_documents ?? []) {
    const text = doc.text || '';
    if (!text) continue;
    const advMatch = text.match(/(?:advance|prepayment|upfront\s*payment|milestone\s*advance)[^€\n]{0,80}€\s*([\d.,]+(?:\s*[mk])?)/i);
    if (advMatch) {
      let advAmt = numVal(advMatch[1]);
      if (/\d\s*m$/i.test(advMatch[1])) advAmt = Math.round(numVal(advMatch[1].replace(/m$/i, '')) * 1_000_000);
      if (advAmt > 0) {
        candidates.push({
          rule_id: 'RULE-CTR-ADVANCE-CUTOFF',
          worker_role: 'consolidation',
          category: 'contract_advance_cutoff',
          finding_type: 'fs_error',
          exposure_type: 'at_risk',
          decomposition_parts: [{ label: `Advance / Prepayment (${doc.filename})`, amount_eur: advAmt, evidence_ref: doc.filename }],
          decomposition_foots: true,
          severity: 'high',
          title: `Contract Advance / Prepayment Cut-Off & Recoverability Check €${advAmt.toLocaleString('en-US')} (${doc.filename})`,
          amount: advAmt,
          evidence_refs: [doc.filename, doc.doc_id],
          source_excerpt: `${doc.filename}: Identified material advance/prepayment clause of €${advAmt.toLocaleString('en-US')} — verify deferral vs revenue/expense recognition and counterparty recoverability.`,
          confidence: 0.95,
          recommendation: 'Verify advance/prepayment cut-off classification, delivery milestone status, and recoverability before FS sign-off.',
          facts: { filename: doc.filename, advAmt },
        });
      }
    }

    const commMatch = text.match(/(?:commitment|guarantee|purchase\s*obligation|contingent\s*liability|off[- ]?balance)[^€\n]{0,80}€\s*([\d.,]+(?:\s*[mk])?)/i);
    if (commMatch) {
      let commAmt = numVal(commMatch[1]);
      if (/\d\s*m$/i.test(commMatch[1])) commAmt = Math.round(numVal(commMatch[1].replace(/m$/i, '')) * 1_000_000);
      if (commAmt > 0) {
        candidates.push({
          rule_id: 'RULE-CTR-COMMITMENT-DISCLOSURE',
          worker_role: 'consolidation',
          category: 'off_balance_commitment',
          finding_type: 'fs_error',
          exposure_type: 'commitment',
          decomposition_parts: [{ label: `Off-balance commitment (${doc.filename})`, amount_eur: commAmt, evidence_ref: doc.filename }],
          decomposition_foots: true,
          severity: 'high',
          title: `Off-Balance-Sheet Commitment / Guarantee Disclosure Check €${commAmt.toLocaleString('en-US')} (${doc.filename})`,
          amount: commAmt,
          evidence_refs: [doc.filename, doc.doc_id],
          source_excerpt: `${doc.filename}: Material contractual commitment/guarantee of €${commAmt.toLocaleString('en-US')} detected — reported in separate Commitment exposure field (never summed into fraud or misstatement).`,
          confidence: 0.95,
          recommendation: 'Confirm full off-balance-sheet commitment / guarantee disclosure in FS notes per RJ / IFRS.',
          facts: { filename: doc.filename, commAmt },
        });
      }
    }
  }

  return candidates;
}
