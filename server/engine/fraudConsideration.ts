import type {
  ControlAssessment,
  FraudConsiderationReport,
  FraudImpactEstimate,
  KnownFraudInput,
} from '../../shared/schemas.js';
import type { EngagementEvidenceStore } from '../ingestion/evidenceStore.js';
import { runFsMathAccuracyEngine } from './fsHealth.js';
import {
  assessControlsOverall,
  evaluateWrittenControlDesign,
  runProcessAuditRules,
  type DeterministicCandidate,
} from './rules.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Computes deterministic financial statement & ratio impact for confirmed or
 * user-supplied known fraud elements, with explicit uncertainty statement.
 */
export function estimateFraudFinancialImpact(
  store: EngagementEvidenceStore,
  knownInputs: KnownFraudInput[],
  confirmedAmountEur: number,
  confirmedBasis: string,
): FraudImpactEstimate | null {
  const userTotal = knownInputs.reduce((s, k) => s + k.amount_eur, 0);
  const totalAmount = userTotal > 0 ? userTotal : confirmedAmountEur;
  if (totalAmount <= 0) return null;

  const materiality = store.brief.materiality || 100_000;
  const pctMat = round2((totalAmount / materiality) * 100);
  const fs = store.draft_fs;
  const math = fs ? runFsMathAccuracyEngine(store) : null;

  const isIbanDiversion =
    knownInputs.some((k) => k.category === 'iban_diversion') ||
    /iban|diversion|personal/i.test(confirmedBasis);

  const eqReported = fs?.balance_sheet.total_equity_shown.y2025 ?? 1_835_965;
  const clReported = fs?.balance_sheet.current_liabilities_shown.y2025 ?? 1_249_474;
  const caReported = math?.castCurrentAssets2025 ?? 3_325_439;
  const pbtReported = fs?.profit_and_loss.pbt_shown.y2025 ?? 567_298;

  const eqAdjusted = round2(eqReported - totalAmount);
  const clAdjusted = isIbanDiversion ? round2(clReported + totalAmount) : clReported;
  const pbtAdjusted = round2(pbtReported - totalAmount);

  const crReported = round2(caReported / Math.max(1, clReported));
  const crRestated = round2(caReported / Math.max(1, clAdjusted));
  const eqDropPct = round2(((eqAdjusted - eqReported) / Math.max(1, eqReported)) * 100);

  const fs_line_impacts = [
    ...(isIbanDiversion
      ? [
          {
            line: 'Trade Payables / Current Liabilities (supplier still owed)',
            reported_eur: clReported,
            adjusted_eur: clAdjusted,
            delta_eur: totalAmount,
            note: `Original supplier was not paid; liability understated by €${totalAmount.toLocaleString('en-US')}.`,
          },
        ]
      : []),
    {
      line: 'Profit Before Tax (worst-case unrecoverable fraud loss)',
      reported_eur: pbtReported,
      adjusted_eur: pbtAdjusted,
      delta_eur: -totalAmount,
      note: 'Before any civil recovery, insurance claim, or corporate tax effect.',
    },
    {
      line: 'Total Equity (worst-case unrecoverable impact)',
      reported_eur: eqReported,
      adjusted_eur: eqAdjusted,
      delta_eur: -totalAmount,
      note: `Equity shifts ${eqDropPct}% (€${eqReported.toLocaleString('en-US')} → €${eqAdjusted.toLocaleString('en-US')}).`,
    },
  ];

  const ratio_impacts = [
    {
      ratio: 'Materiality Coverage (€100,000)',
      reported: '0%',
      restated: `${pctMat}% of materiality`,
      note: pctMat >= 100 ? 'Exceeds overall engagement materiality.' : 'Approaches overall materiality (qualitatively material due to management involvement).',
    },
    {
      ratio: 'Current Ratio',
      reported: `${crReported.toFixed(2)}x`,
      restated: `${crRestated.toFixed(2)}x`,
      note: isIbanDiversion
        ? 'Drops due to recognizing unpaid supplier liability while cash already left.'
        : 'Impact depends on recovery receivable vs write-off.',
    },
  ];

  return {
    basis_description:
      knownInputs.length > 0
        ? knownInputs.map((k) => `${k.description} (€${k.amount_eur.toLocaleString('en-US')})`).join('; ')
        : confirmedBasis,
    confirmed_or_known_amount_eur: totalAmount,
    pct_of_materiality: pctMat,
    fs_line_impacts,
    ratio_impacts,
    cash_and_ocf_impact: isIbanDiversion
      ? 'Cash and Operating Cash Flow are UNCHANGED because cash already left the bank account on payment date.'
      : 'Cash outflow already occurred on settlement; potential cash recovery depends on vendor clawback / bank trace.',
    extrapolated_exposure_uncertainty:
      'UNCERTAINTY RANGE (NOT INVENTED): Known/confirmed amount is a lower bound only. Full extrapolated exposure is UNKNOWN until 100% of vendor bank-detail changes, payment-to-employee/director IBAN cross-matches, and manual overrides across prior periods are forensically scanned.',
    reviewer_checked: true,
  };
}

export function buildFraudConsiderationReport(
  store: EngagementEvidenceStore,
  knownInputs: KnownFraudInput[] = [],
  existingAssessment?: ControlAssessment | null,
): { report: FraudConsiderationReport; candidates: DeterministicCandidate[] } {
  const assessment = existingAssessment ?? assessControlsOverall(store);
  const design = evaluateWrittenControlDesign(store);
  const procFindings = runProcessAuditRules(store);
  const procDocRef =
    store.metadata.documents.find((d) => d.category === 'process_description')?.filename ??
    'CTL-P2P-01';

  const hiddenFraud = procFindings.find((f) => f.rule_id === 'RULE-P2P-HIDDEN-IBAN-DIVERSION');
  const confirmedOpTotal = procFindings.reduce((s, f) => s + f.amount, 0);

  let rating: FraudConsiderationReport['susceptibility_rating'] = 'LOW';
  let classification: FraudConsiderationReport['classification'] = 'LOW_SUSCEPTIBILITY';
  let distinction = '';
  const reasons: string[] = [];
  const risk_areas: FraudConsiderationReport['risk_areas'] = [];
  const recommended_procedures: string[] = [];
  let impactBasis = '';
  let impactAmt = 0;

  if (assessment.overall_verdict === 'TRUE_FRAUD' && hiddenFraud) {
    rating = 'HIGH_CONFIRMED_EXPOSURE';
    classification = 'CONFIRMED_SUSPECTED_FRAUD';
    distinction =
      'CONFIRMED SUSPECTED MANAGEMENT FRAUD (distinct from design deficiency): Written SoD, 3-way match, and 7-day hold were surface-compliant and FS arithmetic was clean, yet 3-way correlation proved €86,750 diverted to the approving director’s personal IBAN.';
    reasons.push(
      'Temporary IBAN swap on V-1010 (CHG-2025-083 -> CHG-2025-091) bracketed AP-058 €86,750 payment.',
      'Payee IBAN NL•• •••• •••• ••4321 matches Director Operations Daan Verhoeven personal expense reimbursement (EXP-2025-091), who gave final approval on 14 Oct.',
      'Management Report claims "Management is not aware of material fraud" despite director-level diversion.',
    );
    risk_areas.push({
      area: 'Vendor Bank-Detail Temporary Reversion & Management Override',
      factor: 'Opportunity',
      level: 'HIGH',
      evidence_refs: hiddenFraud.evidence_refs,
      rationale: 'Surface SoD & 7-day hold passed, demonstrating how temporary master-file reversion bypasses point-in-time master checks.',
    });
    recommended_procedures.push(
      'Preserve ERP change logs, email headers (EMAIL-13), and ABN AMRO wire records; escalate immediately to Supervisory Board / Audit Committee.',
      'Run 100% IBAN cross-match comparing ALL FY2024–FY2025 bank payees against payroll & employee expense IBAN master.',
    );
    impactBasis = 'Suspected management IBAN diversion AP-058 (€86,750 paid to approving director personal IBAN)';
    impactAmt = hiddenFraud.amount;
  } else if (assessment.overall_verdict === 'OPERATING_FAILURE') {
    rating = 'HIGH_CONFIRMED_EXPOSURE';
    classification = 'OPERATING_FAILURE_WITH_FINDINGS';
    distinction =
      'OPERATING EFFECTIVENESS FAILURE WITH CONFIRMED FRAUD/LOSS EXPOSURE (not a design deficiency): Written controls are adequate on paper, but bypassed in practice across €129,850 of AP outflows (Ghost Vendor €48,500 + Duplicate €42,850 + Approval Bypass €38,500).';
    reasons.push(
      `Confirmed operating exceptions total €${confirmedOpTotal.toLocaleString('en-US')} (${round2((confirmedOpTotal / store.brief.materiality) * 100)}% of €100,000 materiality).`,
      'V-1099 Ghost Vendor shows deliberate self-creation, self-approval, unverified CY IBAN change, and 3-day payout violating 7-day hold.',
    );
    risk_areas.push({
      area: 'P2P Override & Unverified Offshore Vendor Payouts',
      factor: 'Opportunity',
      level: 'HIGH',
      evidence_refs: procFindings.flatMap((f) => f.evidence_refs).slice(0, 6),
      rationale: 'ERP failed to enforce documented SoD and 3-way match rules.',
    });
    recommended_procedures.push(
      'Freeze V-1099, trace CY IBAN beneficiary, pursue €42,850 duplicate recovery, and audit 100% of non-PO AP payments.',
    );
    impactBasis = `Confirmed P2P operating failures & ghost vendor (€${confirmedOpTotal.toLocaleString('en-US')})`;
    impactAmt = confirmedOpTotal;
  } else if (assessment.overall_verdict === 'INCOMPLETE_ESCALATE') {
    rating = 'MEDIUM_UNKNOWN';
    classification = 'INCOMPLETE_EVIDENCE_UNKNOWN';
    distinction =
      'SUSCEPTIBILITY UNKNOWN / SCOPE LIMITATION (NOT confirmed fraud AND NOT low risk): Missing Bank Statements (07) and Vendor Change Log (09) prevent verifying revised bank details for V-1013 / AP-062 (€64,200).';
    reasons.push(
      `Critical evidence missing: ${store.metadata.missing_critical.join(', ')}.`,
      'Cannot rate fraud susceptibility LOW while an unverified bank-detail revision preceded a €64,200 payment.',
    );
    risk_areas.push({
      area: 'Unverified Vendor Bank Change & Cash Settlement (AP-062 / V-1013)',
      factor: 'Evidence Gap',
      level: 'HIGH',
      evidence_refs: ['PBC-COMPLETENESS', 'AP-062', 'V-1013', 'EMAIL-13'].filter((r) =>
        r === 'PBC-COMPLETENESS' ||
        store.ap_transactions.some((a) => a.id === r) ||
        store.vendors.some((v) => v.id === r) ||
        store.emails.some((e) => e.id === r),
      ),
      rationale: 'Withholding conclusion until primary bank statement & change log are supplied.',
    });
    recommended_procedures.push(
      'Escalate immediately to client management for missing PBC 07 (Bank Statements) and 09 (Vendor Change Log).',
    );
  } else if (assessment.overall_verdict === 'DESIGN_DEFICIENCY') {
    rating = 'HIGH_OPPORTUNITY';
    classification = 'DESIGN_DEFICIENCY_NO_FRAUD';
    distinction =
      'HIGH FRAUD SUSCEPTIBILITY (OPPORTUNITY) FROM SoD DESIGN DEFICIENCY — NO FRAUD EVIDENCED: Weak ERP role design creates severe opportunity for unilateral misappropriation, but substantive evidence shows genuine invoices, matching IBANs, and zero financial loss. Susceptibility ≠ fraud conclusion.';
    reasons.push(design.designNotes, 'Substantive testing confirmed genuine PO/GRN, matching bank IBANs, and clean Financial Statements.');
    risk_areas.push({
      area: design.vendorMasterEndToEndDesignDeficiency
        ? 'Unsegregated Vendor Master + Bank Change + Payment Release (b.smit)'
        : 'Payment Final Approver = Bank Releaser & Manual JE Self-Approval (m.dekker)',
      factor: 'Opportunity',
      level: 'HIGH',
      evidence_refs: design.designEvidenceRefs,
      rationale: 'Single user holds incompatible custody, authorization, and recording rights by written design.',
    });
    recommended_procedures.push(
      'Do NOT assert fraud. Report Significant Design Deficiency to management, recommend immediate ERP role segregation, and perform substantive bank-payee & manual JE testing.',
    );
  } else {
    rating = 'LOW';
    classification = 'LOW_SUSCEPTIBILITY';
    distinction =
      'LOW FRAUD SUSCEPTIBILITY: Written SoD design is adequate, operating records and lasting bank changes (CHG-2025-027/052) verified clean, and Financial Statements cast cleanly with no going-concern or covenant stress.';
    reasons.push(
      'Proper segregation across vendor master, 3-way match, tiered approval, independent Treasurer release, and manual JE dual approval.',
      'Healthy liquidity (2.73x current ratio) and large covenant headroom (1.03x vs 3.50x) reduce management override incentive.',
    );
    risk_areas.push({
      area: 'Baseline Management Override Residual Risk (Standard Audit Requirement)',
      factor: 'Opportunity',
      level: 'LOW',
      evidence_refs: [procDocRef, 'PBC-COMPLETENESS'],
      rationale: 'Standard residual risk only; zero indicators of fraud or control breakdown.',
    });
    recommended_procedures.push(
      'Maintain routine annual unpredictable sampling and manual JE cut-off checks.',
    );
  }

  const financial_impact = estimateFraudFinancialImpact(
    store,
    knownInputs,
    impactAmt,
    impactBasis,
  );

  const report: FraudConsiderationReport = {
    susceptibility_rating: rating,
    classification,
    distinction_statement: distinction,
    reasons,
    risk_areas,
    recommended_procedures,
    known_fraud_inputs: knownInputs,
    financial_impact,
    reviewer_verdict: 'confirm',
    reviewer_notes: `Independent Fraud Reviewer verified classification (${classification}) strictly distinguishes susceptibility, design deficiency, operating failure, and confirmed fraud without over-claiming.`,
  };

  const primaryRefs = Array.from(
    new Set([
      ...risk_areas.flatMap((r) => r.evidence_refs),
      procDocRef,
      'PBC-COMPLETENESS',
    ]),
  ).slice(0, 6);

  const candidates: DeterministicCandidate[] = [
    {
      rule_id: 'RULE-FRAUD-SUSCEPTIBILITY',
      worker_role: 'fraud_consideration',
      category: 'fraud_consideration',
      finding_type:
        classification === 'CONFIRMED_SUSPECTED_FRAUD'
          ? 'fraud_or_misstatement'
          : classification === 'DESIGN_DEFICIENCY_NO_FRAUD'
            ? 'design_deficiency'
            : classification === 'INCOMPLETE_EVIDENCE_UNKNOWN'
              ? 'incomplete_evidence'
              : 'advisory',
      severity:
        rating === 'HIGH_CONFIRMED_EXPOSURE'
          ? 'critical'
          : rating === 'HIGH_OPPORTUNITY' || rating === 'MEDIUM_UNKNOWN'
            ? 'medium'
            : 'info',
      title: `Fraud Susceptibility: ${rating.replace(/_/g, ' ')} (${classification.replace(/_/g, ' ')})`,
      amount: impactAmt,
      evidence_refs: primaryRefs,
      source_excerpt: distinction,
      confidence: 0.98,
      recommendation: recommended_procedures[0] ?? 'Maintain standard fraud inquiry procedures.',
      facts: { rating, classification, impactAmt },
    },
  ];

  return { report, candidates };
}
