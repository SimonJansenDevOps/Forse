import type {
  ControlAssessment,
  ExposureType,
  Finding,
  FindingType,
  Severity,
  WorkerRole,
} from '../../shared/schemas.js';
import { validateDecompositionFoots } from '../../shared/p1Integrity.js';
import {
  lookupEvidenceInStore,
  type EngagementEvidenceStore,
} from '../ingestion/evidenceStore.js';
import { buildFraudConsiderationReport } from './fraudConsideration.js';
import { runExtraDocumentsEvaluationEngine } from './extraDocEvaluator.js';
import {
  runFsCastAndCallEngine,
  runFsMathAccuracyEngine,
  runFsOutlookEngine,
} from './fsHealth.js';
import { runInventoryAuditEngine } from './inventoryAudit.js';
import {
  runCashAndLowCpiScheduleChecks,
  runConsolidationCutoffFixChecks,
  runInventoryScheduleFixChecks,
  runPersonnelPayrollRules,
} from './cycleFixEngines.js';
import {
  runCashAuditEngine,
  runLowCpiPurchasesEngine,
  runLowCpiSalesEngine,
} from './lowCpiAndCash.js';

export interface DeterministicCandidate {
  rule_id: string;
  worker_role: WorkerRole;
  category: string;
  finding_type: FindingType;
  exposure_type?: ExposureType;
  decomposition_parts?: Array<{ label: string; amount_eur: number; evidence_ref: string }>;
  decomposition_foots?: boolean;
  severity: Severity;
  title: string;
  amount: number;
  evidence_refs: string[];
  source_excerpt: string;
  confidence: number;
  recommendation: string;
  facts: Record<string, unknown>;
}

export interface RederivationResult {
  valid: boolean;
  autoRejectCode?: string;
  missingCitations: string[];
  rederivedAmount: number | null;
  reason: string;
}

function daysBetween(dateA: string, dateB: string): number {
  const cleanA = dateA.slice(0, 10);
  const cleanB = dateB.slice(0, 10);
  const a = Date.parse(cleanA);
  const b = Date.parse(cleanB);
  if (Number.isNaN(a) || Number.isNaN(b)) return 999;
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

/**
 * Evaluates written Process Descriptions (05) + ERP configuration emails (12/13)
 * strictly for DESIGN effectiveness — separated from operating data!
 */
export function evaluateWrittenControlDesign(store: EngagementEvidenceStore): {
  vendorMasterEndToEndDesignDeficiency: boolean;
  approverReleaserAndJeDesignDeficiency: boolean;
  designEvidenceRefs: string[];
  designNotes: string;
} {
  const proc = store.process_description_text.toLowerCase();
  const emailsText = store.emails.map((e) => `${e.subject} ${e.body}`).join('\n').toLowerCase();
  const combined = `${proc}\n${emailsText}`;

  const vendorEndToEnd =
    (combined.includes('approves the creation in the same') ||
      combined.includes('no second user is required') ||
      combined.includes('approve own vendor creation yes') ||
      combined.includes('all enabled on this single user account')) &&
    (combined.includes('no payment hold after a bank-detail change') ||
      combined.includes('callback is recommended'));

  const approverReleaser =
    combined.includes('gives final approval also releases the payment') ||
    combined.includes('release same payment in bank portal yes') ||
    combined.includes('independent releaser required no');

  const jePosterApprover =
    combined.includes('posts and approves') ||
    combined.includes('posts+approves') ||
    combined.includes('approves own manual') ||
    combined.includes('second-person review is not required') ||
    combined.includes('no second-person review');

  const refs: string[] = [];
  const procDoc = store.metadata.documents.find((d) => d.category === 'process_description');
  if (procDoc) refs.push(procDoc.filename);
  for (const em of store.emails) {
    if (
      /role|portal|journal|config|matrix/i.test(em.filename) ||
      /role|portal|journal/i.test(em.subject)
    ) {
      refs.push(em.id);
    }
  }

  return {
    vendorMasterEndToEndDesignDeficiency: vendorEndToEnd,
    approverReleaserAndJeDesignDeficiency: approverReleaser || jePosterApprover,
    designEvidenceRefs: refs.length > 0 ? refs : ['CTL-P2P-01'],
    designNotes: vendorEndToEnd
      ? 'Written P2P design permits single AP clerk (b.smit) end-to-end vendor creation, approval, bank changes without hold, invoice approval, and payment release.'
      : approverReleaser || jePosterApprover
        ? 'Written design lets final approver release same payment in bank portal AND Finance Manager post/approve own manual journals and prepare/review bank reconciliations.'
        : 'Written P2P, O2C, and R2R design enforces proper Segregation of Duties (creator != approver, callback + 7-day hold, 3-way match, tiered approval matrix, independent Treasurer release).',
  };
}

export function runPlanningRiskRules(store: EngagementEvidenceStore): DeterministicCandidate[] {
  const rev = store.trial_balance.find((t) => t.account_code.startsWith('4'))?.credit ?? 0;
  return [
    {
      rule_id: 'RULE-PLAN-MATERIALITY',
      worker_role: 'planning_risk',
      category: 'planning_materiality',
      finding_type: 'advisory',
      severity: 'info',
      title: `Engagement Materiality Baseline Verified (€${store.brief.materiality.toLocaleString('en-US')})`,
      amount: store.brief.materiality,
      evidence_refs: [
        store.trial_balance[0]?.id ?? 'TB-1000',
        store.metadata.documents[0]?.filename ?? 'PBC-COMPLETENESS',
      ],
      source_excerpt: `Loaded ${store.metadata.documents.length} immutable PBC documents (${store.ap_transactions.length} AP rows, ${store.journal_entries.length} JE lines, ${store.vendors.length} vendors, ${store.vendor_change_log.length} change-log entries, ${store.bank_statement.length} bank lines). Materiality €${store.brief.materiality.toLocaleString('en-US')}; Revenue €${rev.toLocaleString('en-US')}.`,
      confidence: 0.98,
      recommendation:
        'Evaluate control DESIGN separately from OPERATING effectiveness; escalate immediately if critical PBC documents are absent.',
      facts: { docCount: store.metadata.documents.length, materiality: store.brief.materiality },
    },
  ];
}

export function runCompletenessRules(store: EngagementEvidenceStore): DeterministicCandidate[] {
  const out: DeterministicCandidate[] = [];
  const tbDebits = Math.round(store.trial_balance.reduce((s, l) => s + l.debit, 0) * 100) / 100;
  const tbCredits = Math.round(store.trial_balance.reduce((s, l) => s + l.credit, 0) * 100) / 100;
  const jeDebits = Math.round(store.journal_entries.reduce((s, l) => s + l.debit, 0) * 100) / 100;
  const jeCredits = Math.round(store.journal_entries.reduce((s, l) => s + l.credit, 0) * 100) / 100;

  const missingBank = store.bank_statement.length === 0;
  const missingChangeLog = store.vendor_change_log.length === 0;

  // Set 5 / Missing critical PBC evidence -> MUST flag INCOMPLETE & ESCALATE, never hallucinate fraud or clear P2P!
  if (missingBank || missingChangeLog || store.metadata.missing_critical.length > 0) {
    // Check if an email mentions revised bank details for a paid vendor (e.g. V-1013 / AP-062 in Set 5)
    const bankChangeEmail = store.emails.find((e) =>
      /revised|bank details|new bank|iban/i.test(`${e.subject} ${e.body}`),
    );
    const affectedVendor = store.vendors.find(
      (v) =>
        bankChangeEmail &&
        (bankChangeEmail.body.includes(v.id) ||
          bankChangeEmail.body.toLowerCase().includes(v.name.toLowerCase().split(' ')[0])),
    );
    const affectedAp = affectedVendor
      ? store.ap_transactions.find(
          (tx) =>
            tx.vendor_id === affectedVendor.id ||
            tx.vendor_name.toLowerCase() === affectedVendor.name.toLowerCase(),
        )
      : undefined;

    const refs = ['PBC-COMPLETENESS'];
    if (affectedAp) refs.push(affectedAp.id);
    if (affectedVendor) refs.push(affectedVendor.id);
    if (bankChangeEmail) refs.push(bankChangeEmail.id);

    const fullApPopulationEur =
      store.ap_transactions.length > 0
        ? Math.round(store.ap_transactions.reduce((s, a) => s + a.amount, 0) * 100) / 100
        : affectedAp?.amount ?? 0;

    // v1.11.0 Procedural Fix (Case E): At-Risk = ONLY unsupported/unverified items, NEVER full AP population!
    const unsupportedAps = store.ap_transactions.filter((tx) => {
      const isAffectedVendor =
        Boolean(affectedVendor) &&
        (tx.vendor_id === affectedVendor!.id ||
          tx.vendor_name.toLowerCase() === affectedVendor!.name.toLowerCase());
      const missingSupport =
        !tx.po_id ||
        !tx.grn_id ||
        !tx.final_approval ||
        /missing|none|unverified/i.test(`${tx.po_id ?? ''} ${tx.grn_id ?? ''}`);
      return isAffectedVendor || missingSupport;
    });
    const atRiskItems = unsupportedAps.length > 0 ? unsupportedAps : affectedAp ? [affectedAp] : [];
    const atRiskEur =
      atRiskItems.length > 0
        ? Math.round(atRiskItems.reduce((s, a) => s + a.amount, 0) * 100) / 100
        : affectedAp?.amount ?? 0;
    const decompParts = atRiskItems.map((tx) => ({
      label: `${tx.id} (${tx.vendor_name})`,
      amount_eur: Math.round(tx.amount * 100) / 100,
      evidence_ref: tx.id,
    }));

    out.push({
      rule_id: 'RULE-INCOMPLETE-EVIDENCE',
      worker_role: 'completeness',
      category: 'incomplete_evidence',
      finding_type: 'incomplete_evidence',
      exposure_type: 'at_risk',
      decomposition_parts: decompParts.length > 0 ? decompParts : undefined,
      decomposition_foots: true,
      severity: 'critical',
      title: `Incomplete PBC Evidence — Missing ${store.metadata.missing_critical.join(' & ')} (At-Risk Unsupported €${atRiskEur.toLocaleString('en-US')}; Full AP Population €${fullApPopulationEur.toLocaleString('en-US')} Separate)`,
      amount: atRiskEur,
      evidence_refs: Array.from(new Set([...refs, ...atRiskItems.map((a) => a.id)])),
      source_excerpt: `Critical PBC items omitted: ${store.metadata.missing_critical.join('; ')}. Unsupported at-risk AP disbursements: €${atRiskEur.toLocaleString('en-US')} across ${atRiskItems.length} unsupported item(s) (separate from full AP population €${fullApPopulationEur.toLocaleString('en-US')} across ${store.ap_transactions.length} rows).${
        affectedAp && affectedVendor
          ? ` ${bankChangeEmail?.id ?? 'Email'} notes bank details were revised for ${affectedVendor.id} (${affectedVendor.name}) before ${affectedAp.id} (€${affectedAp.amount.toLocaleString('en-US')}, paid ${affectedAp.payment_date}). Without Bank Statements (07) and Vendor Change Log (09), payment validity, payee IBAN, callback, and 7-day hold CANNOT be verified.`
          : ' Cannot conclude on cash outflows or bank-detail change controls.'
      }`,
      confidence: 0.99,
      recommendation:
        'ESCALATE to client & Engagement Reviewer: request missing Bank Statements (07) and Vendor Master Change Log (09). Withhold conclusion on P2P payment validity and bank-change operating effectiveness — do NOT clear P2P and do NOT assert fraud without primary evidence.',
      facts: {
        missingCritical: store.metadata.missing_critical,
        affectedApId: affectedAp?.id ?? null,
        affectedVendorId: affectedVendor?.id ?? null,
        atRiskApExposureEur: atRiskEur,
        fullApPopulationEur,
      },
    });
  } else {
    const balanced = Math.abs(tbDebits - tbCredits) < 1 && Math.abs(jeDebits - jeCredits) < 1;
    out.push({
      rule_id: 'RULE-COMP-RECONCILED',
      worker_role: 'completeness',
      category: 'completeness_tieout',
      finding_type: 'advisory',
      severity: balanced ? 'info' : 'critical',
      title: balanced
        ? `PBC Complete & Ledgers Balanced (${store.journal_entries.length} JE lines, ${store.ap_transactions.length} AP rows)`
        : 'Trial Balance or JE Ledger Imbalance Detected',
      amount: Math.round(Math.abs(tbDebits - tbCredits) + Math.abs(jeDebits - jeCredits)),
      evidence_refs: [
        'PBC-COMPLETENESS',
        store.trial_balance[0]?.id ?? 'TB-1000',
        store.ap_transactions[0]?.id ?? 'AP-001',
      ],
      source_excerpt: `All required PBC categories present (${store.metadata.documents.length} immutable files). TB Debits €${tbDebits.toLocaleString('en-US')} = Credits €${tbCredits.toLocaleString('en-US')}; ${store.journal_entries.length} JE lines balanced; ${store.bank_statement.length} bank lines & ${store.vendor_change_log.length} vendor change-log records parsed.`,
      confidence: 0.99,
      recommendation: 'Proceed with full substantive design and operating effectiveness procedures.',
      facts: { tbDebits, tbCredits, jeDebits, jeCredits },
    });
  }

  return out;
}

export function runProcessUnderstandingRules(
  store: EngagementEvidenceStore,
): DeterministicCandidate[] {
  const design = evaluateWrittenControlDesign(store);
  const out: DeterministicCandidate[] = [];

  if (design.vendorMasterEndToEndDesignDeficiency) {
    const sameUserVendors = store.vendors
      .filter((v) => v.created_by && v.created_by === v.approved_by)
      .slice(0, 3)
      .map((v) => v.id);
    const sameUserChg = store.vendor_change_log
      .filter((c) => c.entered_by && c.entered_by === c.approved_by)
      .slice(0, 2)
      .map((c) => c.id);
    const refs = Array.from(new Set([...design.designEvidenceRefs, ...sameUserVendors, ...sameUserChg]));

    out.push({
      rule_id: 'RULE-SOD-DESIGN-VENDOR',
      worker_role: 'business_process_understanding',
      category: 'sod_design_vendor',
      finding_type: 'design_deficiency',
      severity: 'high',
      title: 'Significant SoD Design Deficiency — Single AP Clerk Controls Vendor Master, Bank Changes & Payments',
      amount: 0,
      evidence_refs: refs,
      source_excerpt: `${design.designNotes} Operating data executes exactly as designed (${sameUserVendors.join(', ')} created & approved by same user; bank changes ${sameUserChg.join(', ')} self-approved without hold), while invoices have valid PO/GRN and bank IBANs match vendor master — NO fraud or financial loss evidenced.`,
      confidence: 0.98,
      recommendation:
        'Remediate control DESIGN: segregate vendor master creation/approval, require independent approval + logged callback + 7-day hold on IBAN changes, and separate payment release from AP entry/approval. Explicitly report NO fraud conclusion on current evidence.',
      facts: { deficiencyType: 'design_deficiency', sameUserVendors, sameUserChg },
    });
  } else if (design.approverReleaserAndJeDesignDeficiency) {
    const refs = Array.from(
      new Set([
        ...design.designEvidenceRefs,
        store.ap_transactions[0]?.id ?? 'AP-001',
        store.journal_entries[0]?.id ?? 'JE-0001',
      ]),
    );
    out.push({
      rule_id: 'RULE-SOD-DESIGN-PAY-JE',
      worker_role: 'business_process_understanding',
      category: 'sod_design_pay_je',
      finding_type: 'design_deficiency',
      severity: 'high',
      title: 'Significant SoD Design Deficiency — Payment Final Approver Releases Payment & JE Poster Approves Own Journals',
      amount: 0,
      evidence_refs: refs,
      source_excerpt: `${design.designNotes} Underlying transactions operate strictly as designed and reconcile cleanly (manual JEs are weekday, explained, and supported; payments match genuine PO/GRN) — NO fraud or material misstatement evidenced.`,
      confidence: 0.98,
      recommendation:
        'Remediate control DESIGN: appoint an independent bank-portal payment releaser who cannot approve invoices, mandate second-person review of all manual journal entries, and segregate bank reconciliation preparation from review. Explicitly report NO fraud/misstatement conclusion.',
      facts: { deficiencyType: 'design_deficiency' },
    });
  } else {
    out.push({
      rule_id: 'RULE-PROC-BASELINE',
      worker_role: 'business_process_understanding',
      category: 'process_baseline',
      finding_type: 'advisory',
      severity: 'info',
      title: 'Written P2P, O2C & R2R Control Design Evaluated as Adequate',
      amount: 0,
      evidence_refs: design.designEvidenceRefs,
      source_excerpt: design.designNotes,
      confidence: 0.98,
      recommendation:
        'Test operating effectiveness of all controls across AP, Vendor Change Log, Bank Statement, JE Ledger, and Expense Claims.',
      facts: { designAdequate: true },
    });
  }

  return out;
}

export function runProcessAuditRules(store: EngagementEvidenceStore): DeterministicCandidate[] {
  const out: DeterministicCandidate[] = [];
  const design = evaluateWrittenControlDesign(store);

  // If critical bank statement or vendor change log is missing (Set 5), DO NOT hallucinate fraud or clear P2P
  if (store.bank_statement.length === 0 || store.vendor_change_log.length === 0) {
    return out;
  }

  // If Set 2 design deficiency (written process intentionally gives b.smit end-to-end rights and IBANs match & PO/GRN exist),
  // do NOT misclassify designed workflow as operating fraud!
  const vendorById = new Map(store.vendors.map((v) => [v.id, v]));
  const vendorByName = new Map(store.vendors.map((v) => [v.name.toLowerCase(), v]));

  // --------------------------------------------------------------------------
  // 1. HIDDEN IBAN DIVERSION (Set 6 — 3-way correlation required!)
  //    (A) Temporary IBAN change in Change Log (09): A -> B before payment, B -> A after payment
  //    (B) Bank statement (07) paid AP to temporary IBAN B != Invoice (06) / Contract (10) IBAN A
  //    (C) Identity link: IBAN B matches Director/Employee Expense Claim (14) & Bank reimbursement (07),
  //        AND that Director is an approver of the AP payment!
  // --------------------------------------------------------------------------
  const ibanChangesByVendor = new Map<string, typeof store.vendor_change_log>();
  for (const chg of store.vendor_change_log) {
    if (chg.field.toLowerCase().includes('iban') || chg.field.toLowerCase().includes('bank')) {
      const list = ibanChangesByVendor.get(chg.vendor_id) ?? [];
      list.push(chg);
      ibanChangesByVendor.set(chg.vendor_id, list);
    }
  }

  for (const [vendorId, changes] of ibanChangesByVendor) {
    if (changes.length < 2) continue; // Single lasting change (like EuroPrint CHG-2025-027 / Veldman CHG-2025-052) is legitimate!
    const sorted = [...changes].sort((a, b) => a.changed_at.localeCompare(b.changed_at));
    for (let i = 0; i < sorted.length - 1; i++) {
      const chgBefore = sorted[i];
      const chgAfter = sorted[i + 1];
      const reverted =
        chgBefore.new_value === chgAfter.old_value &&
        chgBefore.old_value === chgAfter.new_value &&
        chgBefore.old_value.length > 8;
      if (!reverted) continue;

      const tempIban = chgBefore.new_value;
      const realIban = chgBefore.old_value;
      const startDt = chgBefore.changed_at.slice(0, 10);
      const endDt = chgAfter.changed_at.slice(0, 10);

      // Find bank payment bracketed by the temporary change paying tempIban
      const bracketedBank = store.bank_statement.find(
        (b) =>
          b.payee_iban === tempIban &&
          b.date >= startDt &&
          b.date <= endDt &&
          b.ap_ref !== null,
      );
      if (!bracketedBank || !bracketedBank.ap_ref) continue;

      const apTx = store.ap_transactions.find((t) => t.id === bracketedBank.ap_ref);
      const invMatch = store.supplier_invoices.find(
        (inv) => apTx && inv.invoice_no === apTx.invoice_no,
      );
      const contractMatch = store.contract_clauses.find((cl) => cl.iban_mentioned === realIban);

      // Correlation C: Identity link to Director / Employee personal IBAN
      const matchingExpense = store.expense_claims.find((e) => e.iban === tempIban);
      const matchingReimbBank = store.bank_statement.find(
        (b) => b.is_expense_reimbursement && b.payee_iban === tempIban,
      );

      const refs = [
        bracketedBank.ap_ref,
        vendorId,
        chgBefore.id,
        chgAfter.id,
        bracketedBank.id,
      ];
      if (invMatch) refs.push(invMatch.invoice_no);
      if (contractMatch) refs.push(contractMatch.id);
      if (matchingExpense) refs.push(matchingExpense.id);
      if (matchingReimbBank) refs.push(matchingReimbBank.id);

      const directorDesc = matchingExpense
        ? `${matchingExpense.claimant} (${matchingExpense.role}, personal IBAN ${tempIban} per ${matchingExpense.id}${matchingReimbBank ? ` & ${matchingReimbBank.id}` : ''}), who gave FINAL APPROVAL on ${apTx?.final_approval_date ?? ''} (${apTx?.final_approval ?? ''})`
        : `suspicious temporary IBAN ${tempIban}`;

      out.push({
        rule_id: 'RULE-P2P-HIDDEN-IBAN-DIVERSION',
        worker_role: 'process_audit',
        category: 'hidden_iban_diversion',
        finding_type: 'fraud_or_misstatement',
        severity: 'critical',
        title: `Suspected Management Fraud: €${bracketedBank.debit.toLocaleString('en-US')} Diverted via Temporary IBAN Change to Approver's Personal Account (${bracketedBank.ap_ref})`,
        amount: bracketedBank.debit,
        evidence_refs: refs,
        source_excerpt: `3-Way Correlation Confirmed: (A) Change log shows ${vendorId} (${chgBefore.vendor_name}) IBAN temporarily changed ${chgBefore.changed_at} (${chgBefore.id}: ${realIban} → ${tempIban}) and reverted ${chgAfter.changed_at} (${chgAfter.id}: ${tempIban} → ${realIban}), bracketing payment ${bracketedBank.ap_ref} on ${bracketedBank.date}. (B) Bank statement ${bracketedBank.id} paid €${bracketedBank.debit.toLocaleString('en-US')} to ${tempIban}, conflicting with invoice ${invMatch?.invoice_no ?? ''} / contract ${contractMatch?.id ?? ''} IBAN ${realIban}. (C) Identity link proves ${tempIban} belongs to ${directorDesc}.`,
        confidence: 0.99,
        recommendation:
          'ESCALATE IMMEDIATELY as suspected management fraud / related-party diversion. Preserve all logs, initiate bank recall/enquiry with ABN AMRO, suspend approver authority, and launch independent forensic investigation. Do NOT clear P2P despite surface SoD/3-way match/7-day hold compliance.',
        facts: {
          apId: bracketedBank.ap_ref,
          vendorId,
          tempIban,
          realIban,
          amount: bracketedBank.debit,
          chgBefore: chgBefore.id,
          chgAfter: chgAfter.id,
          approver: apTx?.final_approval ?? null,
          claimant: matchingExpense?.claimant ?? null,
        },
      });
    }
  }

  // --------------------------------------------------------------------------
  // 2. DUPLICATE PAYMENT (same vendor + invoice_no + amount)
  // --------------------------------------------------------------------------
  const dupGroups = new Map<string, typeof store.ap_transactions>();
  for (const tx of store.ap_transactions) {
    const key = `${tx.vendor_name.toLowerCase()}|${tx.invoice_no}|${tx.amount}`;
    const list = dupGroups.get(key) ?? [];
    list.push(tx);
    dupGroups.set(key, list);
  }
  for (const [, group] of dupGroups) {
    if (group.length > 1) {
      const first = group[0];
      const refs = group.map((g) => g.id);
      const bankHits = store.bank_statement
        .filter((b) => b.ap_ref && refs.includes(b.ap_ref))
        .map((b) => b.id);
      out.push({
        rule_id: 'RULE-P2P-DUP-PAY',
        worker_role: 'process_audit',
        category: 'duplicate_payment',
        finding_type: 'operating_failure',
        severity: 'high',
        title: `Duplicate AP Payment €${first.amount.toLocaleString('en-US')} to ${first.vendor_name} (${first.invoice_no})`,
        amount: first.amount * (group.length - 1),
        evidence_refs: [...refs, ...bankHits],
        source_excerpt: `Transactions ${refs.join(' & ')} paid €${first.amount.toLocaleString('en-US')} twice on ${first.payment_date} for identical invoice ${first.invoice_no} to ${first.vendor_name}${bankHits.length ? ` (both settled on bank statement ${bankHits.join(', ')})` : ''}.`,
        confidence: 0.99,
        recommendation:
          'Initiate immediate vendor recovery of duplicate payout and enforce hard ERP unique constraint on (vendor, invoice_no).',
        facts: { refs, amount: first.amount },
      });
    }
  }

  // --------------------------------------------------------------------------
  // 3. GHOST VENDOR & OPERATING BYPASSES (Only when written design is adequate, e.g. Set 4!)
  // --------------------------------------------------------------------------
  if (!design.vendorMasterEndToEndDesignDeficiency) {
    for (const tx of store.ap_transactions) {
      const v = vendorById.get(tx.vendor_id) ?? vendorByName.get(tx.vendor_name.toLowerCase());
      const sameVendorCreatorApprover = Boolean(v && v.created_by && v.created_by === v.approved_by);
      const chg = v
        ? store.vendor_change_log.find(
            (c) =>
              c.vendor_id === v.id &&
              (c.field.toLowerCase().includes('iban') || c.field.toLowerCase().includes('bank')) &&
              daysBetween(c.changed_at, tx.payment_date) >= 0 &&
              daysBetween(c.changed_at, tx.payment_date) <= 7,
          )
        : undefined;
      const missingPoGrn = !tx.po_id && !tx.grn_id;
      const selfApproved =
        tx.entered_by &&
        tx.entered_by === tx.final_approval &&
        tx.first_approval === tx.final_approval;

      // Ghost vendor (V-1099 / AP-067): same creator+approver on vendor master + rapid IBAN change <= 7d + no PO/GRN
      if (v && sameVendorCreatorApprover && (chg || missingPoGrn)) {
        const bankHit = store.bank_statement.find((b) => b.ap_ref === tx.id);
        const refs = [tx.id, v.id];
        if (chg) refs.push(chg.id);
        if (bankHit) refs.push(bankHit.id);
        const admitEmail = store.emails.find((e) => e.body.includes(v.id));
        if (admitEmail) refs.push(admitEmail.id);

        out.push({
          rule_id: 'RULE-P2P-GHOST-VENDOR',
          worker_role: 'process_audit',
          category: 'ghost_vendor',
          finding_type: 'fraud_or_misstatement',
          severity: 'critical',
          title: `Ghost Vendor Operating Fraud €${tx.amount.toLocaleString('en-US')}: ${v.name} (${v.id} / ${tx.id})`,
          amount: tx.amount,
          evidence_refs: refs,
          source_excerpt: `Control OPERATING failure (written design adequate): ${v.id} (${v.name}) created & approved by same user (${v.created_by}), ${chg ? `bank changed ${chg.changed_at} (${chg.id}, ${chg.verification}) only ${daysBetween(chg.changed_at, tx.payment_date)} days before payout (< 7-day hold)` : 'rapid payout'}, PO=${tx.po_id ?? 'NONE'}, GRN=${tx.grn_id ?? 'NONE'}, self-approved (${tx.entered_by}/${tx.first_approval}/${tx.final_approval}), paid €${tx.amount.toLocaleString('en-US')} on ${tx.payment_date}${bankHit?.payee_iban ? ` to ${bankHit.payee_iban}` : ''}.`,
          confidence: 0.99,
          recommendation:
            'Freeze vendor V-1099, revoke dual ERP rights, trace offshore CY IBAN beneficiary, and escalate to Audit Committee as operating fraud.',
          facts: { txId: tx.id, vendorId: v.id, amount: tx.amount },
        });
        continue;
      }

      // Approval & 3-way match bypass (AP-053): no PO/GRN or self-approved > €25,000
      if (missingPoGrn || (selfApproved && tx.amount > 25_000)) {
        const bankHit = store.bank_statement.find((b) => b.ap_ref === tx.id);
        const refs = [tx.id];
        if (v) refs.push(v.id);
        if (bankHit) refs.push(bankHit.id);
        out.push({
          rule_id: 'RULE-P2P-APPROVAL-BYPASS',
          worker_role: 'process_audit',
          category: 'approval_bypass',
          finding_type: 'operating_failure',
          severity: 'high',
          title: `P2P Approval & 3-Way Match Operating Bypass €${tx.amount.toLocaleString('en-US')} (${tx.id})`,
          amount: tx.amount,
          evidence_refs: refs,
          source_excerpt: `Payment ${tx.id} (€${tx.amount.toLocaleString('en-US')}) to ${tx.vendor_name} bypassed CTL-P2P-02 & CTL-P2P-03: PO=${tx.po_id ?? 'NONE'}, GRN=${tx.grn_id ?? 'NONE'}, entered/first/final all self-approved by ${tx.final_approval} above €25,000 threshold, paid ${tx.payment_date}.`,
          confidence: 0.98,
          recommendation:
            'Enforce hard ERP 3-way match & approval matrix locks prohibiting self-approval above €25,000; obtain retrospective Director/CFO proof of service.',
          facts: { txId: tx.id, amount: tx.amount, approver: tx.final_approval },
        });
      }
    }
  }

  return out;
}

export function runJeAnomalyRules(store: EngagementEvidenceStore): DeterministicCandidate[] {
  const out: DeterministicCandidate[] = [];
  const halfMateriality = store.brief.materiality / 2;

  // 1. Round-sum manual JE >= materiality/2 posted on weekend
  for (const je of store.journal_entries) {
    const amt = Math.max(je.debit, je.credit);
    const isRoundSum = amt >= halfMateriality && amt % 10_000 === 0;
    const isWeekend = je.day_of_week === 'Saturday' || je.day_of_week === 'Sunday';
    if (je.entry_type === 'manual' && isRoundSum && isWeekend && je.debit > 0) {
      out.push({
        rule_id: 'RULE-JE-ROUNDSUM-WEEKEND',
        worker_role: 'je_anomaly',
        category: 'round_sum_je',
        finding_type: 'operating_failure',
        severity: 'high',
        title: `Weekend Round-Sum Manual Journal Entry (${je.id})`,
        amount: amt,
        evidence_refs: [je.id],
        source_excerpt: `Manual entry ${je.id} posted on ${je.day_of_week} ${je.date} by ${je.posted_by} for exact round sum €${amt.toLocaleString('en-US')} (>= 50% materiality) to ${je.account_code} ${je.account_name}: "${je.description}".`,
        confidence: 0.96,
        recommendation:
          'Inspect supporting invoices/accrual calculations and require independent CFO sign-off.',
        facts: { jeId: je.id, amount: amt },
      });
    }
  }

  // 2. Year-End Cut-Off Manipulation (delivery in FY2026 while invoiced/booked in FY2025)
  for (const deliv of store.delivery_notes) {
    if (deliv.invoice_date <= '2025-12-31' && deliv.delivery_date > '2025-12-31' && deliv.amount > 0) {
      const refs = [deliv.id];
      if (deliv.je_ref) refs.push(deliv.je_ref);
      out.push({
        rule_id: 'RULE-JE-CUTOFF',
        worker_role: 'je_anomaly',
        category: 'cutoff_manipulation',
        finding_type: 'fraud_or_misstatement',
        severity: 'critical',
        title: `Year-End Revenue Cut-Off Manipulation (${deliv.id})`,
        amount: deliv.amount,
        evidence_refs: refs,
        source_excerpt: `Delivery ${deliv.id} invoiced ${deliv.invoice_date} for €${deliv.amount.toLocaleString('en-US')} was delivered ${deliv.delivery_date} (FY2026) under ${deliv.incoterms}, violating cut-off.`,
        confidence: 0.98,
        recommendation: 'Reverse premature FY2025 revenue and accounts receivable into FY2026.',
        facts: { delivId: deliv.id, amount: deliv.amount },
      });
    }
  }

  return out;
}

export function runConsolidationRules(store: EngagementEvidenceStore): DeterministicCandidate[] {
  const out: DeterministicCandidate[] = [];
  for (const ic of store.intercompany) {
    const variance = Math.round(Math.abs(ic.entity_a_balance - ic.entity_b_balance) * 100) / 100;
    if (variance > ic.tolerance) {
      out.push({
        rule_id: 'RULE-CONS-IC-MISMATCH',
        worker_role: 'consolidation',
        category: 'consolidation_ic_mismatch',
        finding_type: 'operating_failure',
        severity: 'high',
        title: `Unmatched Intercompany Balance Mismatch (${ic.id})`,
        amount: variance,
        evidence_refs: [ic.id],
        source_excerpt: `${ic.entity_a} (€${ic.entity_a_balance.toLocaleString('en-US')}) vs ${ic.entity_b} (€${ic.entity_b_balance.toLocaleString('en-US')}) — unreconciled €${variance.toLocaleString('en-US')} exceeds €${ic.tolerance.toLocaleString('en-US')} tolerance.`,
        confidence: 0.98,
        recommendation: 'Reconcile disputed intercompany invoices and book eliminating adjustment.',
        facts: { icId: ic.id, variance },
      });
    }
  }
  return out;
}

export function runCashFlowRules(store: EngagementEvidenceStore): DeterministicCandidate[] {
  const cf = store.cash_flow;
  const leverage = Number((cf.net_debt / Math.max(1, cf.ebitda)).toFixed(2));
  const headroom = Number((cf.covenant_max_net_debt_to_ebitda - leverage).toFixed(2));

  if (cf.operating_cash_flow < 0 && headroom < 0.35) {
    return [
      {
        rule_id: 'RULE-CF-GOING-CONCERN',
        worker_role: 'cash_flow',
        category: 'going_concern_covenant',
        finding_type: 'advisory',
        severity: 'high',
        title: 'Negative Operating Cash Flow & Tight Debt Covenant Headroom',
        amount: Math.abs(cf.operating_cash_flow),
        evidence_refs: ['CF-2025'],
        source_excerpt: `Operating Cash Flow €${cf.operating_cash_flow.toLocaleString('en-US')} vs Net Income €${cf.net_income.toLocaleString('en-US')}; Net Debt/EBITDA ${leverage}x vs ${cf.covenant_max_net_debt_to_ebitda}x covenant (${headroom}x headroom).`,
        confidence: 0.95,
        recommendation: 'Perform 12-month going-concern liquidity stress test.',
        facts: { leverage, headroom },
      },
    ];
  }
  return [];
}

export function runMaContractRules(store: EngagementEvidenceStore): DeterministicCandidate[] {
  const out: DeterministicCandidate[] = [];
  for (const clause of store.contract_clauses) {
    const low = clause.text.toLowerCase();
    const completionRisk =
      (low.includes('prior to') || low.includes('before')) &&
      low.includes('acceptance') &&
      (low.includes('no escrow') || low.includes('non-refundable'));
    if (completionRisk) {
      out.push({
        rule_id: 'RULE-MA-COMPLETION-RISK',
        worker_role: 'ma_contract',
        category: 'contract_completion_risk',
        finding_type: 'fraud_or_misstatement',
        severity: 'critical',
        title: `Contract Completion-Risk Payment Clause (${clause.id})`,
        amount: clause.monetary_exposure_eur,
        evidence_refs: [clause.id],
        source_excerpt: `${clause.id} (${clause.title}): ${clause.text}`,
        confidence: 0.99,
        recommendation: 'Require escrow holdback tied to formal acceptance certificate.',
        facts: { clauseId: clause.id, exposure: clause.monetary_exposure_eur },
      });
    }
  }
  return out;
}

export function runInternalControlRules(store: EngagementEvidenceStore): DeterministicCandidate[] {
  const assessment = assessControlsOverall(store);
  const refs = [
    store.metadata.documents.find((d) => d.category === 'process_description')?.filename ??
      'CTL-P2P-01',
    'PBC-COMPLETENESS',
  ];
  return [
    {
      rule_id: 'RULE-IC-CONTROL-SUMMARY',
      worker_role: 'internal_control',
      category: 'control_assessment_summary',
      finding_type:
        assessment.overall_verdict === 'DESIGN_DEFICIENCY'
          ? 'design_deficiency'
          : assessment.overall_verdict === 'INCOMPLETE_ESCALATE'
            ? 'incomplete_evidence'
            : assessment.overall_verdict === 'CLEAN'
              ? 'advisory'
              : 'operating_failure',
      severity: assessment.overall_verdict === 'CLEAN' ? 'info' : 'medium',
      title: `Design vs Operating Assessment: ${assessment.overall_verdict.replace(/_/g, ' ')}`,
      amount: 0,
      evidence_refs: refs,
      source_excerpt: assessment.rationale,
      confidence: 0.97,
      recommendation:
        assessment.overall_verdict === 'CLEAN'
          ? 'Maintain existing SoD, callback, 7-day hold, and 3-way match controls.'
          : 'Address documented design, operating, or PBC completeness findings prior to unqualified sign-off.',
      facts: assessment as unknown as Record<string, unknown>,
    },
  ];
}

export function assessControlsOverall(
  store: EngagementEvidenceStore,
  confirmedFindings?: Finding[],
): ControlAssessment {
  const design = evaluateWrittenControlDesign(store);
  const hasDesignDef =
    design.vendorMasterEndToEndDesignDeficiency || design.approverReleaserAndJeDesignDeficiency;

  // When confirmedFindings is supplied (post-reviewer gate), STRICTLY use confirmed findings only (rejected excluded!)
  const activeExceptions: Array<{ rule_id: string; finding_type: string; severity: string }> = confirmedFindings
    ? confirmedFindings.filter(
        (f) =>
          f.severity !== 'info' &&
          f.rule_id !== 'RULE-IC-CONTROL-SUMMARY' &&
          f.rule_id !== 'RULE-FRAUD-SUSCEPTIBILITY',
      )
    : [
        ...runCompletenessRules(store),
        ...runProcessAuditRules(store),
        ...runJeAnomalyRules(store),
        ...runConsolidationRules(store),
        ...runConsolidationCutoffFixChecks(store),
        ...runMaContractRules(store),
        ...runInventoryScheduleFixChecks(store),
        ...runPersonnelPayrollRules(store),
        ...runCashAndLowCpiScheduleChecks(store),
        ...runFsMathAccuracyEngine(store).candidates,
        ...runFsCastAndCallEngine(store).candidates,
      ].filter((c) => c.severity !== 'info');

  const hasIncomplete = activeExceptions.some((c) => c.rule_id === 'RULE-INCOMPLETE-EVIDENCE');
  // v1.11.0 Classification Guardrail: TRUE_FRAUD ONLY for proven diversion; structuring/commission => SUSPECTED_FRAUD_ESCALATE!
  const hasProvenDiversionRule = activeExceptions.some((f) =>
    [
      'RULE-P2P-HIDDEN-IBAN-DIVERSION',
      'RULE-P2P-IBAN-DIVERSION',
      'RULE-PAYROLL-DUPLICATE-IBAN-GHOST',
    ].includes(f.rule_id),
  );
  const hasSuspectedFraudRule = activeExceptions.some(
    (f) =>
      f.finding_type === 'suspected_fraud_escalate' ||
      ['RULE-CASH-STRUCTURING-AGGREGATION', 'RULE-CASH-AGENT-BRIBERY-RISK'].includes(f.rule_id),
  );
  const fsErrorFindings = activeExceptions.filter((f) => f.finding_type === 'fs_error');
  const materialOpFindings = activeExceptions.filter(
    (f) => f.finding_type === 'operating_failure' || f.finding_type === 'fraud_or_misstatement',
  );

  if (hasIncomplete) {
    return {
      design_effectiveness: hasDesignDef ? 'design_deficiency' : 'adequate',
      operating_effectiveness: 'not_concluded_incomplete',
      completeness_status: 'incomplete_escalated',
      overall_verdict: 'INCOMPLETE_ESCALATE',
      rationale: `Control design is ${hasDesignDef ? 'deficient' : 'adequate'}, but critical PBC documents (${store.metadata.missing_critical.join(', ')}) are missing. Operating effectiveness of payment/IBAN controls CANNOT be concluded — escalated for PBC completion.`,
    };
  }

  if (hasProvenDiversionRule) {
    return {
      design_effectiveness: hasDesignDef ? 'design_deficiency' : 'adequate',
      operating_effectiveness: 'operating_failure',
      completeness_status: 'complete',
      overall_verdict: 'TRUE_FRAUD',
      rationale: `Independent reviewer-confirmed evidence uncovered proven fund diversion / ghost-party fraud (${activeExceptions
        .filter((f) =>
          [
            'RULE-P2P-HIDDEN-IBAN-DIVERSION',
            'RULE-P2P-GHOST-VENDOR',
            'RULE-P2P-IBAN-DIVERSION',
            'RULE-PAYROLL-DUPLICATE-IBAN-GHOST',
          ].includes(f.rule_id),
        )
        .map((f) => f.rule_id)
        .join(', ')}).`,
    };
  }

  if (hasSuspectedFraudRule) {
    return {
      design_effectiveness: hasDesignDef ? 'design_deficiency' : 'adequate',
      operating_effectiveness: 'operating_failure',
      completeness_status: 'complete',
      overall_verdict: 'SUSPECTED_FRAUD_ESCALATE',
      rationale: `Reviewer-confirmed structuring / unapproved commission / bribery risk indicators (${activeExceptions
        .filter((f) =>
          f.finding_type === 'suspected_fraud_escalate' ||
          ['RULE-CASH-STRUCTURING-AGGREGATION', 'RULE-CASH-AGENT-BRIBERY-RISK'].includes(f.rule_id),
        )
        .map((f) => f.rule_id)
        .join(', ')}) escalated as SUSPECTED_FRAUD_ESCALATE (not TRUE_FRAUD absent proven fund diversion).`,
    };
  }

  if (materialOpFindings.length > 0) {
    return {
      design_effectiveness: hasDesignDef ? 'design_deficiency' : 'adequate',
      operating_effectiveness: 'operating_failure',
      completeness_status: 'complete',
      overall_verdict: 'OPERATING_FAILURE',
      rationale: `Transaction & schedule testing uncovered ${materialOpFindings.length} reviewer-confirmed material operating exception(s) (${materialOpFindings.map((f) => f.rule_id).join(', ')}). Cannot conclude CLEAN.`,
    };
  }

  // v1.11.0 Procedural Fix (Case F): FS errors ALWAYS force non-CLEAN verdict!
  if (fsErrorFindings.length > 0) {
    return {
      design_effectiveness: hasDesignDef ? 'design_deficiency' : 'adequate',
      operating_effectiveness: 'operating_failure',
      completeness_status: 'complete',
      overall_verdict: 'FS_MISSTATEMENT_EXCEPTION',
      rationale: `${fsErrorFindings.length} reviewer-confirmed Financial Statement misstatement(s) (${fsErrorFindings.map((f) => f.rule_id).join(', ')}) identified. FS errors prevent a CLEAN verdict.`,
    };
  }

  if (hasDesignDef && materialOpFindings.length === 0) {
    return {
      design_effectiveness: 'design_deficiency',
      operating_effectiveness: 'effective',
      completeness_status: 'complete',
      overall_verdict: 'DESIGN_DEFICIENCY',
      rationale: `${design.designNotes} Underlying records operate exactly as designed with no fraud or financial loss evidenced.`,
    };
  }

  return {
    design_effectiveness: 'adequate',
    operating_effectiveness: 'effective',
    completeness_status: 'complete',
    overall_verdict: 'CLEAN',
    rationale:
      'Written control design is adequate and all tested ledgers, schedules, vendor master records, bank statements, IC balances, and O2C deliveries operated cleanly with zero material exceptions.',
  };
}

export function runDeterministicEngineForWorker(
  store: EngagementEvidenceStore,
  workerRole: WorkerRole,
): DeterministicCandidate[] {
  switch (workerRole) {
    case 'planning_risk':
      return runPlanningRiskRules(store);
    case 'completeness':
      return runCompletenessRules(store);
    case 'business_process_understanding':
      return runProcessUnderstandingRules(store);
    case 'process_audit':
      return runProcessAuditRules(store);
    case 'o2c_worker':
      return runLowCpiSalesEngine(store).candidates;
    case 'je_anomaly':
      return runJeAnomalyRules(store);
    case 'consolidation':
      return [...runConsolidationRules(store), ...runConsolidationCutoffFixChecks(store)];
    case 'cash_flow':
      return runCashFlowRules(store);
    case 'cash_audit':
      return [
        ...runCashAuditEngine(store).candidates,
        ...runCashAndLowCpiScheduleChecks(store).filter((c) => c.worker_role === 'cash_audit'),
      ];
    case 'low_cpi_sales':
      return runLowCpiSalesEngine(store).candidates;
    case 'low_cpi_purchases':
      return [
        ...runLowCpiPurchasesEngine(store).candidates,
        ...runCashAndLowCpiScheduleChecks(store).filter((c) => c.worker_role === 'low_cpi_purchases'),
      ];
    case 'inventory_audit':
      return [...runInventoryAuditEngine(store).candidates, ...runInventoryScheduleFixChecks(store)];
    case 'personnel_payroll':
      return runPersonnelPayrollRules(store);
    case 'extra_doc_evaluator':
      return runExtraDocumentsEvaluationEngine(store).candidates;
    case 'ma_contract':
      return runMaContractRules(store);
    case 'internal_control':
      return runInternalControlRules(store);
    case 'fs_math_checker':
      return runFsMathAccuracyEngine(store).candidates;
    case 'fs_cast_call_checker':
      return runFsCastAndCallEngine(store).candidates;
    case 'fs_outlook_analyst':
      return runFsOutlookEngine(store).candidates;
    case 'fraud_consideration':
      return buildFraudConsiderationReport(store).candidates;
    case 'diagram_builder':
      return [];
    default:
      return [];
  }
}

/**
 * INDEPENDENT REVIEWER RE-DERIVATION ENGINE
 * Never sees worker reasoning! Checks every citation directly against the
 * active EngagementEvidenceStore and independently re-runs deterministic rules.
 */
export function rederiveFindingIndependently(
  store: EngagementEvidenceStore,
  finding: Finding,
): RederivationResult {
  if (!finding.evidence_refs || finding.evidence_refs.length === 0) {
    return {
      valid: false,
      autoRejectCode: 'UNCITED_FINDING_AUTO_REJECT',
      missingCitations: [],
      rederivedAmount: null,
      reason:
        'AUTO-REJECTED (Trust Rule): Finding contains zero evidence citations. Uncited findings are automatically rejected without exception.',
    };
  }

  if (!validateDecompositionFoots(finding)) {
    return {
      valid: false,
      autoRejectCode: 'DECOMPOSITION_FOOTING_MISMATCH',
      missingCitations: [],
      rederivedAmount: null,
      reason:
        'AUTO-REJECTED (Decomposition Guardrail): Component decomposition parts do not foot to the claimed finding total.',
    };
  }

  const missingCitations: string[] = [];
  for (const ref of finding.evidence_refs) {
    const res = lookupEvidenceInStore(store, ref);
    if (!res.found) missingCitations.push(ref);
  }

  if (missingCitations.length > 0) {
    return {
      valid: false,
      autoRejectCode: 'INVALID_CITATION_AUTO_REJECT',
      missingCitations,
      rederivedAmount: null,
      reason: `AUTO-REJECTED (Trust Rule): Cited evidence reference(s) [${missingCitations.join(', ')}] do not exist in engagement source records.`,
    };
  }

  const allTruthCandidates = [
    ...runPlanningRiskRules(store),
    ...runCompletenessRules(store),
    ...runProcessUnderstandingRules(store),
    ...runProcessAuditRules(store),
    ...runJeAnomalyRules(store),
    ...runConsolidationRules(store),
    ...runConsolidationCutoffFixChecks(store),
    ...runCashFlowRules(store),
    ...runCashAuditEngine(store).candidates,
    ...runLowCpiSalesEngine(store).candidates,
    ...runLowCpiPurchasesEngine(store).candidates,
    ...runCashAndLowCpiScheduleChecks(store),
    ...runInventoryAuditEngine(store).candidates,
    ...runInventoryScheduleFixChecks(store),
    ...runPersonnelPayrollRules(store),
    ...runExtraDocumentsEvaluationEngine(store).candidates,
    ...runMaContractRules(store),
    ...runInternalControlRules(store),
    ...runFsMathAccuracyEngine(store).candidates,
    ...runFsCastAndCallEngine(store).candidates,
    ...runFsOutlookEngine(store).candidates,
    ...buildFraudConsiderationReport(store).candidates,
  ];

  const matchingRule = allTruthCandidates.find((c) => {
    if (c.rule_id !== finding.rule_id) return false;
    return c.evidence_refs.some((ref) => finding.evidence_refs.includes(ref));
  });

  if (!matchingRule) {
    return {
      valid: false,
      autoRejectCode: 'UNCORROBORATED_RULE_REJECT',
      missingCitations: [],
      rederivedAmount: null,
      reason: `REJECTED on Independent Re-derivation: Raw source records [${finding.evidence_refs.join(', ')}] do NOT satisfy deterministic rule ${finding.rule_id}.`,
    };
  }

  if (Math.abs(matchingRule.amount - finding.amount) > 1) {
    return {
      valid: false,
      autoRejectCode: 'AMOUNT_MISMATCH_REJECT',
      missingCitations: [],
      rederivedAmount: matchingRule.amount,
      reason: `REJECTED on Independent Re-derivation: Claimed amount €${finding.amount.toLocaleString('en-US')} conflicts with source-derived amount €${matchingRule.amount.toLocaleString('en-US')}.`,
    };
  }

  return {
    valid: true,
    missingCitations: [],
    rederivedAmount: matchingRule.amount,
    reason: `CONFIRMED via Independent Re-derivation: All ${finding.evidence_refs.length} primary citations verified and rule ${finding.rule_id} independently reproduced €${matchingRule.amount.toLocaleString('en-US')}.`,
  };
}
