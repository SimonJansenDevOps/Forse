import type {
  AlternativeOption,
  CrossCuttingRisk,
  DiagramGraph,
  Finding,
  WorkerRole,
} from '../../shared/schemas.js';
import type { DeterministicCandidate } from './rules.js';

/**
 * Recorded fallback responses for when live Gemini API is unavailable or when
 * running in explicit Recorded Fallback demo mode.
 * Clearly marked as `recorded_fallback` in telemetry logs; NEVER used silently in live mode.
 */

export function recordedLeaderDecisionRound1(): {
  decisions: Array<{
    id: string;
    topic: string;
    missing_info_context: string;
    leader_decision: string;
    alternatives: AlternativeOption[];
    rationale: string;
  }>;
} {
  return {
    decisions: [
      {
        id: 'DEC-01',
        topic: 'Scope & Testing Strategy Given Missing 2025 Deputy DoA Addendum',
        missing_info_context:
          'Signed 2025 CFO Delegation-of-Authority (DoA) temporary deputy approval addendum is missing from data room.',
        leader_decision:
          'Enforce baseline written policy strictly (AP Clerks €0 limit; >€25k requires CFO r.smit) across 100% of 80 AP transactions, flagging any non-CFO >€25k approval as an approval bypass.',
        alternatives: [
          {
            option: 'Option A: Enforce baseline written CTL-P2P-03 strictly across all 80 AP items',
            pros: 'Zero risk of missing unauthorized bypasses or management override; deterministic rule testing.',
            cons: 'Could flag legitimate interim deputy approvals if a signed addendum surfaces later.',
            selected: true,
          },
          {
            option: 'Option B: Defer P2P approval testing until client supplies signed DoA addendum',
            pros: 'Avoids provisional exceptions.',
            cons: 'Blocks fraud-path audit and delays statutory timeline; hides active cash leakage.',
            selected: false,
          },
          {
            option: 'Option C: Sample 15 AP transactions >€25k only',
            pros: 'Lower audit effort.',
            cons: 'Misses non-PO/GRN bypasses and split-threshold patterns.',
            selected: false,
          },
        ],
        rationale:
          'Given rising consulting expenses (+121% YoY) and negative operating cash flow, full-population deterministic testing against the written control baseline (Option A) protects audit quality.',
      },
      {
        id: 'DEC-02',
        topic: 'Intercompany Audit Procedure Pending Logistics GmbH Confirmation Letter',
        missing_info_context:
          'Signed counterparty confirmation from Noordwind Logistics GmbH for IC-001 (€485,000) is still pending.',
        leader_decision:
          'Perform direct ledger-to-ledger reconciliation between Trading BV (#1450) and Logistics GmbH (#2450) elimination schedules against €5,000 tolerance immediately.',
        alternatives: [
          {
            option: 'Option A: Reconcile group consolidation elimination schedules directly against €5,000 tolerance',
            pros: 'Immediately quantifies any unmatched intercompany variance from primary books.',
            cons: 'Requires subsequent invoice inspection to attribute root cause.',
            selected: true,
          },
          {
            option: 'Option B: Accept Trading BV carrying value pending GmbH letter',
            pros: 'Fastest sign-off.',
            cons: 'Violates ISA 600 group consolidation rigor and risks material misstatement.',
            selected: false,
          },
        ],
        rationale:
          'Direct consolidation schedule tie-out detects mismatches immediately without waiting on external correspondence.',
      },
    ],
  };
}

export function recordedConfirmationVerdict(
  decisionId: string,
  round: number,
  forceDoubleSplit: boolean,
): { verdict: 'agree' | 'disagree'; reasons: string } {
  if (decisionId === 'DEC-01' && round === 1) {
    return {
      verdict: 'disagree',
      reasons:
        'Disagree on Round 1: Enforcing baseline CTL-P2P-03 is sound, but Team Leader omitted explicit vendor-master SoD (same creator/approver) and 7-day bank-change hold testing in the P2P mandate, AND did not require year-end O2C shipment-to-JE cut-off cross-checking.',
    };
  }
  if (decisionId === 'DEC-01' && round === 2 && forceDoubleSplit) {
    return {
      verdict: 'disagree',
      reasons:
        'Split Twice (Round 2): Even with expanded P2P scope, Confirmation Bot still disagrees on proceeding without an explicit human partner ruling on whether provisional non-CFO approvals should be classified as fraud vs control exception before issuing final Management Letter.',
    };
  }
  if (decisionId === 'DEC-01' && round === 2) {
    return {
      verdict: 'agree',
      reasons:
        'Agree on Round 2: Revised Team Leader procedure now explicitly incorporates vendor-master SoD, 7-day IBAN-change hold testing, full 200-line JE weekend/round-sum scans, and DAP shipment cut-off matching.',
    };
  }
  return {
    verdict: 'agree',
    reasons:
      'Agree: Direct consolidation schedule reconciliation against €5,000 tolerance is well-supported, alternatives are thoroughly documented, and risk of unverified carrying balances is eliminated.',
  };
}

export function recordedLeaderRevision(): {
  revised_decision: string;
  rationale: string;
} {
  return {
    revised_decision:
      'Enforce baseline CTL-P2P-03 strictly across all 80 AP transactions AND expand Process Audit & JE Anomaly mandates to test vendor-master SoD, 7-day IBAN change holds, weekend/round-sum manual JEs, and DAP shipment cut-off matching.',
    rationale:
      'Incorporated Confirmation Bot challenge: expanding deterministic P2P + O2C + R2R scope eliminates blind spots around ghost vendors, approval overrides, and year-end revenue cut-off manipulation.',
  };
}

export function recordedWorkerEnrichment(
  workerRole: WorkerRole,
  candidates: DeterministicCandidate[],
): {
  summary: string;
  findings: Array<{
    rule_id: string;
    title: string;
    recommendation: string;
    confidence: number;
  }>;
  handoff_assumptions: string[];
  handoff_risks: string[];
} {
  return {
    summary: `${workerRole} completed deterministic analysis over scoped Noordwind Trading BV source records and surfaced ${candidates.length} evidence-backed item(s).`,
    findings: candidates.map((c) => ({
      rule_id: c.rule_id,
      title: c.title,
      recommendation: c.recommendation,
      confidence: c.confidence,
    })),
    handoff_assumptions: [
      'Deterministic rule outputs govern all monetary amounts and thresholds.',
      'Worker context strictly scoped to assigned job inputs without cross-worker visibility.',
    ],
    handoff_risks:
      candidates.length > 0
        ? [`${candidates.length} item(s) flagged for independent source re-derivation by Reviewer.`]
        : ['No deterministic exceptions detected within scoped dataset.'],
  };
}

export function recordedReviewerDecision(
  finding: Finding,
  rederivedValid: boolean,
  rederivedReason: string,
): {
  verdict: 'confirm' | 'reject' | 'insufficient';
  reasons: string;
} {
  if (!rederivedValid) {
    return {
      verdict: 'reject',
      reasons: `${rederivedReason} Independent reviewer refuses to accept uncorroborated or uncited claims.`,
    };
  }
  return {
    verdict: 'confirm',
    reasons: `Independent source check verified [${finding.evidence_refs.join(', ')}] and re-derived €${finding.amount.toLocaleString('en-US')} under ${finding.rule_id}. Finding confirmed without relying on worker narrative.`,
  };
}

export function recordedDiagramLabels(diagrams: DiagramGraph[]): {
  label_updates: Array<{ diagram_id: string; node_id: string; label: string }>;
} {
  const updates: Array<{ diagram_id: string; node_id: string; label: string }> = [];
  for (const d of diagrams) {
    for (const n of d.nodes) {
      updates.push({ diagram_id: d.id, node_id: n.id, label: n.label });
    }
  }
  return { label_updates: updates };
}

export function recordedCoordinatorSummary(confirmedCount: number, rejectedCount: number): {
  summary: string;
  gaps_detected: string[];
} {
  return {
    summary: `All 10 audit jobs reached verified completion. Merged ${confirmedCount} reviewer-confirmed findings (blocked ${rejectedCount} rejected/uncited finding(s)) with zero unauthorized edits and intact state machine transitions.`,
    gaps_detected: [],
  };
}

export function recordedCrossCuttingRisks(confirmedFindings: Finding[]): {
  risks: CrossCuttingRisk[];
} {
  const findIds = (rules: string[]) =>
    confirmedFindings.filter((f) => rules.includes(f.rule_id)).map((f) => f.id);
  const sumAmt = (rules: string[]) =>
    confirmedFindings.filter((f) => rules.includes(f.rule_id)).reduce((s, f) => s + f.amount, 0);

  return {
    risks: [
      {
        id: 'RISK-01',
        title: 'Coordinated P2P Fraud & Cash Leakage Cluster',
        severity: 'critical',
        linked_finding_ids: findIds([
          'RULE-P2P-GHOST-VENDOR',
          'RULE-P2P-APPROVAL-BYPASS',
          'RULE-P2P-DUP-PAY',
          'RULE-IC-CONTROL-DEFICIENCY',
        ]),
        affected_cycles: ['Procure-to-Pay (P2P)', 'Internal Controls'],
        total_exposure_eur: sumAmt([
          'RULE-P2P-GHOST-VENDOR',
          'RULE-P2P-APPROVAL-BYPASS',
          'RULE-P2P-DUP-PAY',
        ]),
        narrative:
          'Systemic breakdown in P2P Segregation of Duties (j.vermeer) and payment gates (t.bakker) enabled €129,850 in ghost-vendor (€48,500), unapproved (€38,500), and duplicate (€42,850) cash outflows.',
        recommended_action:
          'Freeze vendor V-1099, initiate forensic AP audit, revoke dual ERP privileges, and pursue €42,850 duplicate payment recovery.',
      },
      {
        id: 'RISK-02',
        title: 'Management Override & Debt Covenant Window-Dressing',
        severity: 'critical',
        linked_finding_ids: findIds([
          'RULE-JE-CUTOFF',
          'RULE-JE-ROUNDSUM-WEEKEND',
          'RULE-CONS-IC-MISMATCH',
          'RULE-CF-GOING-CONCERN',
        ]),
        affected_cycles: ['Order-to-Cash (O2C)', 'Record-to-Report (R2R)', 'Consolidation', 'Cash Flow'],
        total_exposure_eur: sumAmt([
          'RULE-JE-CUTOFF',
          'RULE-JE-ROUNDSUM-WEEKEND',
          'RULE-CONS-IC-MISMATCH',
        ]),
        narrative:
          'User m.dekker posted both a €120,000 Saturday round-sum accrual and a €185,000 premature year-end revenue entry (delivered Jan 4, 2026) while Net Debt/EBITDA sits at 3.32x vs a 3.50x covenant ceiling. Reversing €185k revenue and €92.5k IC mismatch threatens immediate covenant breach.',
        recommended_action:
          'Propose mandatory audit adjustments for JE-0194 and IC-001, escalate to Audit Committee under ISA 240 (Fraud), and run going-concern covenant stress tests.',
      },
      {
        id: 'RISK-03',
        title: 'Unprotected M&A Liquidity Cliff (Kustlijn SPA Clause 4.2)',
        severity: 'critical',
        linked_finding_ids: findIds(['RULE-MA-COMPLETION-RISK', 'RULE-CF-GOING-CONCERN']),
        affected_cycles: ['M&A Acquisition', 'Cash Flow / Going Concern'],
        total_exposure_eur: sumAmt(['RULE-MA-COMPLETION-RISK']),
        narrative:
          'Committing €1,250,000 non-refundable cash 10 business days before physical inventory acceptance — while cash is only €640,000 and OCF is -€310,000 — exposes Noordwind to severe insolvency and counterparty loss.',
        recommended_action:
          'Halt SPA execution until Clause 4.2 is amended to escrow-backed closing contingent on signed acceptance and lender consent.',
      },
    ],
  };
}

export function recordedFinalPack(confirmedFindings: Finding[]): {
  overall_opinion_readiness: 'adverse_risk_identified' | 'qualified_with_exceptions' | 'clean';
  executive_summary: string;
  key_audit_matters: string[];
  unresolved_items: string[];
  recommended_next_steps: string[];
} {
  const materialExposure = confirmedFindings
    .filter((f) => f.severity === 'critical' || f.severity === 'high')
    .reduce((s, f) => s + f.amount, 0);

  return {
    overall_opinion_readiness: 'adverse_risk_identified',
    executive_summary: `Forse completed an independent 7-layer multi-bot audit of Noordwind Trading BV (FY 2025). Every number was deterministically verified and independently re-derived from raw records with 0 uncited findings accepted. Confirmed critical/high exposures total €${materialExposure.toLocaleString('en-US')}, spanning P2P fraud (ghost vendor V-1099, approval bypass AP-053, duplicate payment AP-034/035), manual GL/cut-off overrides (JE-0148, JE-0194/SHP-9921), €92,500 intercompany mismatch (IC-001), severe going-concern covenant pressure (CF-2025), and an unprotected €1,250,000 M&A pre-acceptance payment clause (CLAUSE-4.2).`,
    key_audit_matters: [
      'Ghost Vendor V-1099 (€48,500) with SoD breach, no PO/GRN & 3-day IBAN swap (AP-067)',
      'Premature FY2025 Revenue Cut-Off Override (€185,000) on Jan 2026 DAP shipment (JE-0194 / SHP-9921)',
      'Weekend Round-Sum Manual Consulting Entry (€120,000, JE-0148)',
      'P2P Approval Bypass (€38,500, AP-053) & Duplicate Invoice Payout (€42,850, AP-034/AP-035)',
      'Unreconciled €92,500 Consolidation Intercompany Mismatch (IC-001)',
      'M&A SPA Clause 4.2 Unprotected €1,250,000 Pre-Acceptance Payment',
      'Negative Operating Cash Flow (-€310,000) & Narrow 0.18x Bank Covenant Headroom',
    ],
    unresolved_items: [
      'Missing signed 2025 Deputy Delegation-of-Authority addendum (documented via Alternatives Protocol)',
      'Pending external intercompany confirmation letter from Noordwind Logistics GmbH',
    ],
    recommended_next_steps: [
      'Human Engagement Partner sign-off and immediate Audit Committee briefing under ISA 240.',
      'Book proposed €185,000 revenue cut-off reversal and €92,500 intercompany adjustment.',
      'Suspend Kustlijn SPA execution pending Clause 4.2 escrow renegotiation.',
      'Launch forensic trace on V-1099 CY IBAN payout and enforce ERP SoD controls.',
    ],
  };
}
