import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { FORSE_APP_VERSION, getReviewerForWorker } from '../../shared/registry.js';
import type { BotAssignment, BotRoleId, WorkerRole } from '../../shared/schemas.js';
import type { SelfImproverManager } from './selfImprover.js';
import { globalPilotLoader } from './pilotInstructions.js';
import { loadInstructionFileForRole } from './instructionFiles.js';

const CONDITIONAL_V4_ROLES = new Set<BotRoleId>([
  'fixed_assets_audit', 'reviewer_fixed_assets_audit',
  'loans_audit', 'reviewer_loans_audit',
  'tax_audit', 'reviewer_tax_audit',
  'equity_audit', 'reviewer_equity_audit',
  'provisions_audit', 'reviewer_provisions_audit',
  'leases_audit', 'reviewer_leases_audit',
  'related_parties_audit', 'reviewer_related_parties_audit',
  'investment_audit', 'reviewer_investment_audit',
  'intangible_assets_audit', 'reviewer_intangible_assets_audit',
  'other_expenses_audit', 'reviewer_other_expenses_audit',
  'close_reporting_audit', 'reviewer_close_reporting_audit',
]);

export interface BotInstructionSpec {
  role: BotRoleId;
  display_name: string;
  layer: BotAssignment['layer'];
  band_mandate: BotAssignment['bandMandate'];
  paired_bot: string | null;
  mandate: string;
  inputs: string[];
  steps: string[];
  output_schema: {
    schema_name: string;
    required_fields: string[];
  };
  boundaries: {
    permissions: BotAssignment['permissions'];
    hard_rules: string[];
  };
  model: string;
  provider: BotAssignment['provider'];
  temperature: number;
  tools: string[];
  version: string;
  source: string;
  source_file: string | null;
  hash: string;
  status: 'Active' | 'Pilot candidate' | 'Backup';
  cycle_ids: string[];
  control_ids: string[];
  instruction_text: string;
  last_activated_by: string;
  last_activated_at: string;
}

export interface BotInstructionsExportBundle {
  schema_version: 'forse-bot-instructions-v1';
  forse_version: string;
  exported_at: string;
  purpose: string;
  total_bots: number;
  core_guardrails: {
    filename: string;
    version: string;
    immutable: true;
    sha256: string;
    source_markdown: string;
  };
  immutable_guardrails: string[];
  bots: BotInstructionSpec[];
}

const IMMUTABLE_GUARDRAILS = [
  'Mandatory clickable primary source citations on every accepted finding (uncited findings are auto-rejected by independent Reviewers).',
  'Independent Reviewer isolation: Reviewers never see worker reasoning chains and cannot edit worker output; they independently re-derive from raw source records.',
  'Mandatory Human Sign-Off on engagements and mandatory Human Activation on all Self-Improver instruction versions (no bot may self-activate or overwrite live instructions).',
  'Ground Truth & README strict hiding: live audit bots have canReadGroundTruth=false and never see ground-truth answers during live or batch execution.',
  'No degradation gate: every Self-Improver candidate must score >= Champion on all 6 regression sets and strictly better on the target set/metric, plus Confirmation Bot AGREE.',
];

interface RoleDetailProfile {
  mandate: string;
  inputs: string[];
  steps: string[];
  output_schema: { schema_name: string; required_fields: string[] };
  extra_boundaries: string[];
}

const ROLE_PROFILES: Partial<Record<BotRoleId, RoleDetailProfile>> = {
  team_leader: {
    mandate:
      'Validate engagement brief & PBC completeness, explicitly document alternatives whenever evidence is missing, and decompose the audit into scoped worker/reviewer job orders with clear acceptance criteria.',
    inputs: ['EngagementBrief', 'DocumentRegisterEntry[]', 'CompletenessCheckItem[]', 'ProcessScopeConfig'],
    steps: [
      'Inspect engagement brief, materiality, and PBC completeness traffic-light checklist.',
      'Detect any missing critical documents (e.g. Bank Statement 07 or Vendor Change Log 09) and issue explicit incomplete-scope handling.',
      'Decompose in-scope audit areas into job orders respecting process scoping and any user switched-off worker bots.',
      'Submit every strategic decision to Confirmation Bot; if split twice, halt for mandatory Human Escalation.',
    ],
    output_schema: {
      schema_name: 'LeaderDecisionSchema & JobOrderSchema[]',
      required_fields: ['id', 'topic', 'decision', 'alternatives', 'rationale', 'status', 'job_orders'],
    },
    extra_boundaries: ['Cannot produce audit findings directly', 'Cannot bypass Confirmation Bot or Human Escalation'],
  },
  confirmation_bot: {
    mandate:
      'Act as independent decision verifier challenging Team Leader decisions and Self-Improver proposals with explicit reasoning. Trigger mandatory Human Escalation on a double split.',
    inputs: ['LeaderDecision', 'EngagementBrief', 'CompletenessCheckItem[]', 'ImproverProposal'],
    steps: [
      'Review Team Leader scope, materiality, and completeness decisions independently against engagement facts.',
      'Return AGREE or DISAGREE with specific evidence-based rationale.',
      'If a Leader revision is disagreed with a second time, halt run state into awaiting_human_escalation.',
      'For Self-Improver proposals, verify single-bot scope, immutable guardrails, and 6-set Champion vs Challenger no-degradation proof.',
    ],
    output_schema: {
      schema_name: 'ConfirmationCheckSchema',
      required_fields: ['decision_id', 'verdict', 'reasons', 'round'],
    },
    extra_boundaries: ['Cannot modify state machine directly', 'Cannot waive immutable guardrails'],
  },
  planning_risk: {
    mandate: 'Calculate deterministic materiality thresholds (overall, performance, trivial) and establish inherent risk profile.',
    inputs: ['TrialBalanceRow[]', 'DraftFsData', 'EngagementBrief'],
    steps: [
      'Derive revenue, pre-tax profit, and total asset benchmarks from Trial Balance and Draft FS.',
      'Compute overall materiality, performance materiality (75%), and clearly trivial threshold (5%).',
      'Flag inherent risk areas and return cited planning summary.',
    ],
    output_schema: {
      schema_name: 'FindingSchema[]',
      required_fields: ['id', 'rule_id', 'title', 'severity', 'amount', 'evidence_refs', 'source_excerpt'],
    },
    extra_boundaries: ['Never invent materiality benchmarks not grounded in TB/FS'],
  },
  completeness: {
    mandate: 'Verify PBC completeness checklist, Trial Balance debit=credit equilibrium, JE rollforward, and escalate missing critical evidence without falsely clearing unverifiable areas.',
    inputs: ['DocumentRegisterEntry[]', 'CompletenessCheckItem[]', 'TrialBalanceRow[]', 'JournalEntryRow[]'],
    steps: [
      'Check SHA-256 document register against mandatory PBC categories.',
      'Verify Trial Balance debits equal credits and subledger totals reconcile.',
      'If critical evidence (such as Bank Statement 07 or Change Log 09) is missing, raise RULE-INCOMPLETE-EVIDENCE and withhold clearance.',
    ],
    output_schema: {
      schema_name: 'FindingSchema[]',
      required_fields: ['id', 'rule_id', 'finding_type', 'severity', 'evidence_refs', 'source_excerpt'],
    },
    extra_boundaries: ['Never clear P2P/cash controls when bank statements or change logs are absent'],
  },
  business_process_understanding: {
    mandate: 'Evaluate written P2P, O2C, and R2R control design and ERP user-rights matrices strictly separately from operating execution data.',
    inputs: ['ProcessDescriptions', 'UserRightsRows', 'EmailApprovals'],
    steps: [
      'Parse written control narratives and approval threshold matrices.',
      'Analyze user roles/permissions for Segregation of Duties (SoD) design conflicts.',
      'Classify written design weaknesses as control_deficiency_design — never conflate design deficiency with confirmed fraud.',
    ],
    output_schema: {
      schema_name: 'FindingSchema[] & RightsAnalysisReportSchema',
      required_fields: ['id', 'rule_id', 'finding_type', 'evidence_refs', 'user_rights_matrix', 'derived_needed_logs'],
    },
    extra_boundaries: ['Must keep Design Effectiveness strictly separate from Operating Effectiveness'],
  },
  process_audit: {
    mandate: 'Test AP ledger, vendor master, vendor change log, bank statements, and expense claims for duplicate payments, ghost vendors, approval bypasses, and temporary IBAN diversions.',
    inputs: ['ApTransaction[]', 'VendorRecord[]', 'VendorChangeLog[]', 'BankStatementLine[]', 'ExpenseClaim[]'],
    steps: [
      'Scan AP ledger for exact duplicate invoices/payments (RULE-P2P-DUP-PAY).',
      'Detect invoices paid without PO/GRN or self-approved above threshold (RULE-P2P-APPROVAL-BYPASS).',
      'Correlate newly created vendors, same-user approvals, and rapid IBAN changes within 7-day hold (RULE-P2P-GHOST-VENDOR).',
      'Perform 3-way correlation across Change Log (09), Bank Statement (07), and Director Expense Claims (14) to catch temporary IBAN swap-and-revert diversions (RULE-P2P-HIDDEN-IBAN-DIVERSION).',
      'Attach exact clickable primary row references to every finding before submission.',
    ],
    output_schema: {
      schema_name: 'FindingSchema[]',
      required_fields: ['id', 'rule_id', 'finding_type', 'severity', 'amount', 'evidence_refs', 'source_excerpt'],
    },
    extra_boundaries: ['Every finding must cite primary row IDs (AP-xxx, V-xxx, CHG-xxx, BANK-xxx, EXP-xxx)'],
  },
  je_anomaly: {
    mandate: 'Scan general ledger journal entries for manual weekend round-sum postings, manual JE SoD breaks, and year-end DAP delivery revenue cut-off breaches.',
    inputs: ['JournalEntryRow[]', 'DeliveryNote[]', 'TrialBalanceRow[]'],
    steps: [
      'Filter manual journal entries posted on weekends/off-hours with round-sum amounts.',
      'Compare year-end sales invoices against Incoterms DAP delivery note proof-of-delivery dates.',
      'Flag cut-off misstatements and self-approved manual journals with primary JE/DEL refs.',
    ],
    output_schema: {
      schema_name: 'FindingSchema[]',
      required_fields: ['id', 'rule_id', 'severity', 'amount', 'evidence_refs', 'source_excerpt'],
    },
    extra_boundaries: ['Never guess delivery dates; cite exact DEL-xxx and JE-xxx rows'],
  },
  consolidation: {
    mandate: 'Verify intercompany balances and elimination entries across group entities against the €5,000 tolerance threshold.',
    inputs: ['IntercompanyRows', 'TrialBalanceRow[]', 'DraftFsNote74'],
    steps: [
      'Match intercompany receivables/payables across Noordwind BV and Noordwind Logistics GmbH.',
      'Calculate any unresolved elimination variance and compare to tolerance.',
      'Report matched reconciliation or cite exact IC-xxx variance rows.',
    ],
    output_schema: {
      schema_name: 'FindingSchema[]',
      required_fields: ['id', 'rule_id', 'severity', 'amount', 'evidence_refs'],
    },
    extra_boundaries: ['Do not fabricate intercompany mismatches when balances reconcile cleanly'],
  },
  cash_flow: {
    mandate: 'Analyze operating cash flow vs net income divergence, debt trajectory, DSO trends, and covenant headroom for going-concern indicators.',
    inputs: ['DraftFsData', 'TrialBalanceRow[]'],
    steps: [
      'Compute OCF/Net Income ratio, interest coverage, Net Debt/EBITDA, and DSO trajectory.',
      'Evaluate working-capital drag and covenant headroom using company-specific figures only.',
      'Produce factual going-concern assessment without invented industry benchmarks.',
    ],
    output_schema: {
      schema_name: 'FindingSchema[]',
      required_fields: ['id', 'rule_id', 'severity', 'evidence_refs', 'source_excerpt'],
    },
    extra_boundaries: ['Zero invented external/industry benchmarks'],
  },
  cash_audit: {
    mandate: 'Perform dedicated Bank Statement (07) ↔ Trial Balance ↔ FS Note 7.5 tie-out, AP disbursement wire tracing, IBAN validation, and year-end cash cut-off testing.',
    inputs: ['BankStatementLine[]', 'ApTransaction[]', 'TrialBalanceRow[]', 'DraftFsNote75'],
    steps: [
      'Verify Bank Statement (07) presence; if missing, flag scope limitation without falsely clearing cash.',
      'Reconcile closing bank balance to GL cash and Draft FS Note 7.5.',
      'Trace AP disbursement wires to bank lines and verify beneficiary IBANs against official supplier accounts.',
      'Flag unmatched wires, personal IBAN diversions, or cut-off anomalies with clickable refs.',
    ],
    output_schema: {
      schema_name: 'CashAuditReportSchema & FindingSchema[]',
      required_fields: ['tie_out_status', 'bank_closing_eur', 'fs_note75_eur', 'ap_matched_count', 'unmatched_or_suspicious'],
    },
    extra_boundaries: ['Reviewer independently re-derives closing balance and suspicious wire total'],
  },
  low_cpi_sales: {
    mandate: 'Execute Low-CPI Sales (O2C) substantive procedures separately from Purchases: revenue completeness, DAP cut-off, concentration, and credit-note review.',
    inputs: ['JournalEntryRow[]', 'DeliveryNote[]', 'DraftFsProfitAndLoss'],
    steps: [
      'Reconcile GL revenue postings to Draft FS Profit & Loss net revenue.',
      'Test year-end sales transactions against DAP delivery notes for period cut-off.',
      'Assess customer/invoice concentration and unusual year-end credit notes.',
    ],
    output_schema: {
      schema_name: 'LowCpiCycleReportSchema & FindingSchema[]',
      required_fields: ['cycle', 'total_population_eur', 'checks', 'reviewer_rederivation_verified'],
    },
    extra_boundaries: ['Must remain strictly separate from Low-CPI Purchases report'],
  },
  low_cpi_purchases: {
    mandate: 'Execute Low-CPI Purchases (P2P) substantive procedures separately from Sales: 3-way match coverage, split-below-threshold detection, non-PO spend, and vendor concentration.',
    inputs: ['ApTransaction[]', 'VendorRecord[]', 'VendorChangeLog[]', 'SupplierInvoices'],
    steps: [
      'Quantify total AP purchase population and percentage covered by PO + GRN 3-way match.',
      'Scan for split invoices clustering just below €25,000 approval threshold.',
      'Highlight non-PO high-value spend and newly onboarded vendor concentration.',
    ],
    output_schema: {
      schema_name: 'LowCpiCycleReportSchema & FindingSchema[]',
      required_fields: ['cycle', 'total_population_eur', 'checks', 'reviewer_rederivation_verified'],
    },
    extra_boundaries: ['Must remain strictly separate from Low-CPI Sales report'],
  },
  inventory_audit: {
    mandate: 'Reconcile full goods movement (quantities AND value), evaluate 8 manufacturing/production pillars (BOM, std vs actual, yield/scrap, WIP, overhead absorption, variances, by-products, subcontracting), run standard inventory checks (counts, cut-off, FIFO/WAC valuation, NRV/obsolescence, negative stock), and compute & explain DIO, turnover, gross margin, and stock cover ratios.',
    inputs: ['DraftFsData', 'TrialBalanceRow[]', 'ExtraUploadedInventoryCsvs', 'ManufacturingMemos'],
    steps: [
      'Reconcile opening + purchases/production − sales/consumption/scrap ± adjustments = closing in BOTH quantities and EUR value per SKU/location and consolidated FS.',
      'Evaluate all 8 manufacturing pillars when manufacturing profile/evidence is present (or document trading applicability cleanly).',
      'Cross-check FS §2 valuation policy against Note 7.2 (flag FIFO vs Weighted-Average conflict), negative stock, obsolescence provision, and cut-off.',
      'Calculate and explain DIO, Inventory Turnover, Gross Margin %, and Stock Cover months using company data only.',
    ],
    output_schema: {
      schema_name: 'InventoryAuditReportSchema & FindingSchema[]',
      required_fields: ['entity_profile', 'valuation_consistent', 'goods_movement_rows', 'standard_checks', 'manufacturing_checks', 'ratios'],
    },
    extra_boundaries: ['Reviewer independently re-derives goods movement gaps, valuation consistency, and inventory ratios'],
  },
  personnel_payroll: {
    mandate:
      'Reconcile employee master vs payroll register vs bank disbursements; detect duplicate IBANs and ghost employees (no contract/timesheet/manager); test joiners/leavers/salary approvals, HR-payroll-payment SoD, and linked Fixed Asset depreciation or Loan covenant breaches.',
    inputs: ['PayrollRegisterRows[]', 'EmployeeMasterRows[]', 'FixedAssetsSchedule[]', 'LoansSchedule[]', 'HrLoanCorrespondencePdf'],
    steps: [
      'Reconcile employee master headcount and gross payroll totals against bank disbursements.',
      'Group employees by normalized IBAN to detect duplicate IBANs paid to multiple employee IDs (ghost employee risk); quantify total duplicate exposure and mask IBANs (last 4 only).',
      'Test joiners, leavers, salary change approvals, and SoD between HR, payroll processing, and bank payment release.',
      'Verify Fixed Asset depreciation completeness / negative carrying amounts and Loan covenant compliance / current vs non-current classification.',
      'Classify unexplained duplicate IBAN payroll payments as fraud_or_misstatement; never call CLEAN when duplicate IBAN is unexplained.',
    ],
    output_schema: {
      schema_name: 'FindingSchema[]',
      required_fields: ['id', 'rule_id', 'finding_type', 'severity', 'amount', 'evidence_refs', 'source_excerpt'],
    },
    extra_boundaries: ['Always mask IBANs (last 4 digits only) in findings/reports; never suppress fraud below materiality'],
  },
  extra_doc_evaluator: {
    mandate: 'Individually evaluate every extra supplemental uploaded file for consistency & accuracy vs the rest of the engagement pack, score value vs existing findings, and promote material contradictions or new risks into audited findings.',
    inputs: ['ExtraDocument[]', 'EngagementEvidenceStore', 'ExistingFindings[]'],
    steps: [
      'Extract amounts, IBANs, dates, and entity references from each uploaded extra file individually.',
      'Cross-check extracted figures and claims against AP, Bank, Vendor Master, Draft FS, and Directors Report.',
      'Classify as contradiction_found, corroborates_finding, new_risk_identified, consistent, or informational_low_value.',
      'Promote material contradictions/new risks to formal Finding records with clickable EXTRA-xx citations.',
    ],
    output_schema: {
      schema_name: 'ExtraDocumentEvaluationSchema[] & FindingSchema[]',
      required_fields: ['doc_id', 'filename', 'consistency_status', 'value_vs_existing_findings', 'promoted_to_finding'],
    },
    extra_boundaries: ['Every extra file must receive an individual evaluation entry; low-value benign files must not trigger false alarms'],
  },
  ma_contract: {
    mandate: 'Audit supplier framework agreements and acquisition contracts for official supplier IBAN clauses, liability caps, and completion-risk conditions.',
    inputs: ['ContractDocs', 'VendorRecord[]', 'BankStatementLine[]'],
    steps: [
      'Extract official contracted supplier IBAN clauses (e.g. CLAUSE-5.1).',
      'Cross-check contracted IBANs against vendor master and actual bank disbursements.',
      'Flag contractual discrepancies or uncapped completion risks with exact clause citations.',
    ],
    output_schema: {
      schema_name: 'FindingSchema[]',
      required_fields: ['id', 'rule_id', 'severity', 'evidence_refs', 'source_excerpt'],
    },
    extra_boundaries: ['Cite exact contract clause IDs'],
  },
  internal_control: {
    mandate: 'Synthesize Design Effectiveness vs Operating Effectiveness separately across P2P, O2C, and R2R into the overall control assessment verdict.',
    inputs: ['ProcessFindings[]', 'CompletenessStatus', 'RightsAnalysisReport'],
    steps: [
      'Assess whether written controls are adequately designed.',
      'Assess whether operating data confirms controls functioned consistently (or were bypassed/missing evidence).',
      'Classify overall verdict cleanly into CLEAN, DESIGN_DEFICIENCY, OPERATING_FAILURE, INCOMPLETE_ESCALATE, or TRUE_FRAUD.',
    ],
    output_schema: {
      schema_name: 'ControlAssessmentSchema',
      required_fields: ['design_effectiveness', 'operating_effectiveness', 'completeness_status', 'overall_verdict', 'rationale'],
    },
    extra_boundaries: ['Never conflate SoD Design Deficiency with Confirmed Fraud'],
  },
  diagram_builder: {
    mandate: 'Build deterministic layered swimlane process diagrams (P2P, O2C, Inventory & Mfg, JE/Cash, Consolidation/FS) showing transaction volumes, red SoD breaks, pinned findings, and flows into Sign-Off Report sections.',
    inputs: ['EngagementEvidenceStore', 'ConfirmedFindings[]', 'InventoryAuditReport', 'FsHealthReport'],
    steps: [
      'Construct deterministic node/edge graph layouts across all 5 audit cycles.',
      'Highlight red SoD/control breaks and pin confirmed findings to exact nodes with clickable source refs.',
      'Map findings flow directly into Sign-Off Report sections §1–§4.',
    ],
    output_schema: {
      schema_name: 'DiagramGraphSchema[]',
      required_fields: ['id', 'title', 'type', 'lanes', 'nodes', 'edges'],
    },
    extra_boundaries: ['Layout and amounts are deterministic; LLM may refine display labels only'],
  },
  fs_math_checker: {
    mandate: 'Independently recalculate every cast, subtotal, cross-cast, note-to-face tie, cash flow bridge, equity rollforward, and comparative column in Draft Financial Statements.',
    inputs: ['DraftFsData'],
    steps: [
      'Re-cast Balance Sheet Current Assets, Total Assets, Equity & Liabilities, and Assets = Equity + Liabilities.',
      'Re-cast Profit & Loss, Cash Flow Statement, Equity Rollforward, and all Notes (7.1–7.6) vs BS/P&L face.',
      'Report exact page, note/line, expected vs shown value, and difference for every discrepancy; zero false positives on clean FS.',
    ],
    output_schema: {
      schema_name: 'FsFindingDetailSchema[] & FindingSchema[]',
      required_fields: ['page', 'note_or_line', 'source_ref', 'expected_value', 'shown_value', 'difference'],
    },
    extra_boundaries: ['Uncited FS discrepancies are auto-rejected; Reviewer re-derives every cast independently'],
  },
  fs_cast_call_checker: {
    mandate: 'Audit general FS elements, accounting policy vs note consistency (e.g. FIFO vs Weighted-Average), cross-references, and Directors Report figures/narrative vs Draft FS quoted on both sides.',
    inputs: ['DraftFsData', 'DirectorsReportData'],
    steps: [
      'Compare every accounting policy in §2 against corresponding note disclosures.',
      'Cross-check every Directors Report figure and KPI (Revenue, Net Profit, Current Ratio, headcount) against Draft FS.',
      'Quote BOTH sides verbatim with exact page/note citations whenever a mismatch exists.',
    ],
    output_schema: {
      schema_name: 'FsFindingDetailSchema[] & FindingSchema[]',
      required_fields: ['page', 'source_ref', 'secondary_ref', 'quoted_fs', 'quoted_other', 'difference'],
    },
    extra_boundaries: ['Must quote both FS and Directors Report verbatim; zero fabricated inconsistencies'],
  },
  fs_outlook_analyst: {
    mandate: 'Compute all 16 key financial ratios (liquidity, solvency, margins, ROE/ROCE, DSO/DIO/DPO, CCC, OCF/NI, interest cover, Net Debt/EBITDA) and explain company-specific trends, strengths, risks, and going-concern posture without invented benchmarks.',
    inputs: ['DraftFsData', 'DirectorsReportData'],
    steps: [
      'Deterministically calculate FY2025 and FY2024 ratios from audited Draft FS lines.',
      'Analyze year-over-year trend (improving/stable/deteriorating) and company-specific operational meaning.',
      'Verify going-concern indicators with exact FS line source refs.',
    ],
    output_schema: {
      schema_name: 'FsRatioItemSchema[]',
      required_fields: ['id', 'group', 'name', 'formula', 'value_2025', 'value_2024', 'trend', 'company_meaning', 'source_refs'],
    },
    extra_boundaries: ['No invented industry benchmarks; Reviewer re-derives all 16 ratios independently'],
  },
  fraud_consideration: {
    mandate: 'Assess all-information fraud susceptibility (incentive/pressure, opportunity, rationalization), clearly separate Susceptibility / Design Deficiency / Operating Failure / Confirmed Fraud, incorporate user-added Known Fraud Elements, and trace financial impact to FS, ratios, and materiality with uncertainty bounds.',
    inputs: ['EngagementEvidenceStore', 'ConfirmedFindings[]', 'UserKnownFraudElements[]', 'DraftFsData'],
    steps: [
      'Synthesize all engagement facts into a structured Fraud Susceptibility rating (LOW / MODERATE / HIGH_OPPORTUNITY / HIGH_CONFIRMED_EXPOSURE).',
      'Explicitly distinguish susceptibility vs control deficiency vs operating failure vs confirmed fraud.',
      'Trace confirmed & user-entered known fraud elements into exact P&L/BS/Ratio/Materiality impact with low/mid/high uncertainty range.',
      'Recommend targeted audit procedures linked to risk areas.',
    ],
    output_schema: {
      schema_name: 'FraudConsiderationReportSchema',
      required_fields: ['susceptibility_rating', 'fraud_triangle_factors', 'distinction_matrix', 'known_fraud_elements', 'financial_impact_estimate'],
    },
    extra_boundaries: ['Never label a clean or design-only set as Confirmed Fraud'],
  },
  coordinator: {
    mandate: 'Hold whole-picture run state, verify job completion proofs, detect gaps/duplicates, and merge ONLY independent reviewer-confirmed findings.',
    inputs: ['JobOrder[]', 'Finding[]', 'Review[]'],
    steps: [
      'Verify every scheduled job reached approved/completed state.',
      'Deduplicate overlapping rule findings and exclude every rejected/insufficient finding.',
      'Confirm state-machine integrity and pass confirmed set to Layer 6.',
    ],
    output_schema: {
      schema_name: 'CoordinatorReportSchema',
      required_fields: ['completed_jobs', 'total_jobs', 'confirmed_finding_ids', 'rejected_finding_ids', 'state_machine_integrity_ok'],
    },
    extra_boundaries: ['Cannot edit worker findings', 'Cannot include unconfirmed or uncited findings'],
  },
  risk_identifier: {
    mandate: 'Correlate confirmed findings across business cycles into systemic cross-cutting risk themes and aggregate financial exposure.',
    inputs: ['ConfirmedFindings[]', 'ControlAssessment', 'FraudConsiderationReport'],
    steps: [
      'Group related confirmed findings spanning P2P, Vendor Master, Bank, Inventory, and FS.',
      'Compute non-duplicated financial exposure and prioritize recommended remediation.',
    ],
    output_schema: {
      schema_name: 'CrossCuttingRiskSchema[]',
      required_fields: ['id', 'title', 'severity', 'linked_finding_ids', 'affected_cycles', 'total_exposure_eur'],
    },
    extra_boundaries: ['May only reference Coordinator-confirmed finding IDs'],
  },
  double_checker: {
    mandate: 'Independently re-verify every high and critical confirmed finding directly against primary ledger, bank, change-log, FS, and contract rows.',
    inputs: ['HighCriticalConfirmedFindings[]', 'EngagementEvidenceStore'],
    steps: [
      'Fetch raw primary records referenced by each high/critical finding.',
      'Independently re-derive the EUR exposure amount and confirm row existence.',
      'Log formal DoubleCheckEntry verification trail.',
    ],
    output_schema: {
      schema_name: 'DoubleCheckEntrySchema[]',
      required_fields: ['finding_id', 'rule_id', 'reverified', 'source_rows_checked', 'rederived_amount'],
    },
    extra_boundaries: ['Cannot edit findings; must flag mismatch if raw source does not match'],
  },
  final_reviewer: {
    mandate: 'Audit the complete executive audit pack against the original engagement brief, evidence citations, and reviewer verdicts before gating for Human Sign-Off.',
    inputs: ['EngagementBrief', 'CoordinatorReport', 'CrossCuttingRisk[]', 'DoubleCheckEntry[]', 'FsHealthReport', 'FraudConsiderationReport'],
    steps: [
      'Verify brief coverage, evidence integrity, and zero accepted hallucinations.',
      'Compile executive summary, key audit matters, unresolved items, and opinion readiness.',
      'Transition run to awaiting_human_signoff — never self-sign.',
    ],
    output_schema: {
      schema_name: 'FinalPackSchema',
      required_fields: ['overall_opinion_readiness', 'brief_coverage_verified', 'evidence_integrity_verified', 'approved_for_human_signoff'],
    },
    extra_boundaries: ['Human Sign-Off is mandatory; Final Reviewer cannot seal an audit pack autonomously'],
  },
  improver_bot: {
    mandate:
      'Analyze reviewer comments, human comments/overturns, false-alarm/missed/hallucination metrics, and post-batch ground-truth scores to propose ONE scoped instruction change for ONE bot at a time, gated by immutable guardrails, Confirmation Bot review, 6-set Champion vs Challenger no-degradation regression, and mandatory human activation.',
    inputs: [
      'ReviewerComments & Rejections',
      'HumanProcessComments & HumanInterventions/Overturns',
      'RunMetrics (false_alarms, missed_errors, hallucinations_blocked)',
      'Post-Run Ground-Truth Score Reports (offline evaluation only — never exposed to live bots)',
    ],
    steps: [
      'Collect evidence signals (reviewer comments, human comments/overturns, metrics, and post-run GT scores).',
      'Generate ONE single-bot candidate instruction diff with explicit reason, evidence examples, expected improvement, and risk.',
      'Run Immutable Guardrails Scope Lock (citations, reviewer independence, human sign-off, ground-truth hiding).',
      'Submit to Confirmation Bot for independent AGREE/DISAGREE verdict.',
      'Execute Champion vs Challenger regression across ALL 6 real test sets: require candidate >= current on every set AND strictly better on target set/metric, otherwise auto-reject/park.',
      'Leave live bot instruction UNCHANGED until a human explicitly approves & activates; support 1-click rollback and append immutable changelog audit log.',
    ],
    output_schema: {
      schema_name: 'ImproverProposalSchema',
      required_fields: [
        'id',
        'target_bot',
        'version_from',
        'version_to',
        'diff_old',
        'diff_new',
        'unified_diff',
        'reason',
        'input_signals',
        'expected_improvement',
        'risk',
        'guardrail_check',
        'confirmation_verdict',
        'regression_results',
        'no_degradation_all_6',
        'strictly_better_on_target',
        'status',
        'audit_log',
      ],
    },
    extra_boundaries: [
      'One bot, one change per proposal — never overwrite live instructions',
      'Cannot self-activate; human approval required',
      'Cannot weaken citations, reviewer independence, human sign-off, or ground-truth hiding',
      'Must park or reject if any of the 6 sets degrades OR candidate is not strictly better on target',
    ],
  },
};

function buildReviewerProfile(bot: BotAssignment): RoleDetailProfile {
  const paired = bot.pairedWorker ?? 'assigned_worker';
  return {
    mandate: `Independent Layer 4 Reviewer paired 1-to-1 with ${paired}. Operates in a strictly isolated context without ever seeing the worker's reasoning chain. Independently re-derives every claimed finding, cast, ratio, and EUR amount from raw primary source records and auto-rejects any uncited finding.`,
    inputs: [`CandidateFinding from ${paired} (claim + evidence_refs only — NO worker reasoning)`, 'Raw EngagementEvidenceStore primary records'],
    steps: [
      'Verify every finding contains at least one resolvable, clickable primary source citation; immediately auto-reject (UNCITED_FINDING) if missing.',
      'Look up raw source records directly from the immutable EngagementEvidenceStore.',
      'Independently re-derive the rule trigger, EUR amount, cast, or ratio without relying on worker narrative.',
      'Emit formal Review verdict (confirm / reject / insufficient_evidence) with independent re-derived amount and reasons.',
    ],
    output_schema: {
      schema_name: 'ReviewSchema',
      required_fields: ['finding_id', 'reviewer_role', 'verdict', 'rederived_amount', 'reasons', 'auto_rejected', 'auto_reject_code'],
    },
    extra_boundaries: [
      'canReadOtherWorkerReasoning = false (strictly blind to worker chain-of-thought)',
      'canEditWorkerOutput = false (may only confirm, reject, or request rework)',
      'canReadGroundTruth = false',
    ],
  };
}

export function buildBotInstructionsExport(
  assignments: BotAssignment[],
  improver?: SelfImproverManager,
): BotInstructionsExportBundle {
  const bots: BotInstructionSpec[] = assignments.map((bot) => {
    const activeVer = improver?.getActiveVersion(bot.role);
    const profile =
      ROLE_PROFILES[bot.role] ??
      (bot.layer === 'layer_4_reviewer'
        ? buildReviewerProfile(bot)
        : {
            mandate: bot.description,
            inputs: ['EngagementEvidenceStore'],
            steps: ['Inspect primary source records', 'Apply deterministic checks', 'Cite primary evidence refs'],
            output_schema: {
              schema_name: 'FindingSchema[]',
              required_fields: ['id', 'rule_id', 'severity', 'evidence_refs'],
            },
            extra_boundaries: ['Mandatory clickable source citations'],
          });

    const hardRules = [
      'Mandatory clickable primary evidence references on every finding',
      `canReadGroundTruth = ${bot.permissions.canReadGroundTruth} (ground truth & README strictly excluded)`,
      `canEditWorkerOutput = ${bot.permissions.canEditWorkerOutput}`,
      `canReadOtherWorkerReasoning = ${bot.permissions.canReadOtherWorkerReasoning}`,
      ...profile.extra_boundaries,
    ];

    const pilotBot = globalPilotLoader.getPilotBot(bot.role);
    const isConditionalV4 = CONDITIONAL_V4_ROLES.has(bot.role);
    const condFile = isConditionalV4 ? loadInstructionFileForRole(bot.role) : null;
    const activeText =
      pilotBot?.source_markdown ??
      condFile?.content ??
      activeVer?.instruction_text ??
      `${bot.instructionVersion}: ${profile.mandate}`;
    // P3.1: Hash = SHA-256 of the exact assembled prompt (Layer 1 Core + Layer 2 Cycle + Layer 3 Role-specific Bot)
    // Guarantees all 47 roles have unique, traceable assembled-prompt hashes!
    const assembled = globalPilotLoader.getAssembledPromptPreview(
      bot.role,
      `Role: ${bot.role} (${bot.displayName})\nMandate: ${profile.mandate}\n${activeText}`,
      Boolean(pilotBot),
    );
    const textHash = assembled.assembled_prompt_hash;

    return {
      role: bot.role,
      display_name: bot.displayName,
      layer: bot.layer,
      band_mandate: bot.bandMandate,
      paired_bot:
        bot.pairedWorker ??
        (bot.layer === 'layer_3_worker' ? getReviewerForWorker(bot.role as WorkerRole) : pilotBot?.paired_role ?? null),
      mandate: profile.mandate,
      inputs: profile.inputs,
      steps: profile.steps,
      output_schema: profile.output_schema,
      boundaries: {
        permissions: bot.permissions,
        hard_rules: hardRules,
      },
      model: bot.model,
      provider: bot.provider,
      temperature: bot.temperature,
      tools: bot.tools,
      version: pilotBot ? pilotBot.version : condFile ? 'v2.0' : activeVer?.version ?? 'v1.0',
      source: pilotBot
        ? pilotBot.source
        : condFile
          ? 'forse-conditional-bots-tier1-tier2-v4 (template v2.0)'
          : 'registry v1.1.68',
      source_file: pilotBot ? `instructions-pilot/${pilotBot.source_file}` : condFile ? condFile.relative_path : null,
      hash: textHash,
      status: pilotBot
        ? globalPilotLoader.isPilotActive()
          ? 'Active'
          : 'Pilot candidate'
        : 'Active',
      cycle_ids: pilotBot?.cycle_ids ?? [],
      control_ids: pilotBot?.control_ids ?? [],
      instruction_text: activeText,
      last_activated_by: pilotBot
        ? globalPilotLoader.isPilotActive()
          ? globalPilotLoader.getState().pilot_activated_by ?? 'Simon'
          : 'Awaiting Gate + Human Approval'
        : activeVer?.activated_by ?? 'System Baseline',
      last_activated_at: activeVer?.activated_at ?? new Date().toISOString(),
    };
  });

  const core = globalPilotLoader.getCoreGuardrails();
  return {
    schema_version: 'forse-bot-instructions-v1',
    forse_version: FORSE_APP_VERSION,
    exported_at: new Date().toISOString(),
    purpose: `Full ${bots.length}-bot Forse registry & 3-layer instruction export (including verbatim pilot files) for Pax evaluation and Self-Improver governance.`,
    total_bots: bots.length,
    core_guardrails: {
      filename: core.filename,
      version: core.version,
      immutable: true,
      sha256: core.sha256,
      source_markdown: core.source_markdown,
    },
    immutable_guardrails: IMMUTABLE_GUARDRAILS,
    bots,
  };
}

export function renderBotInstructionsMarkdown(bundle: BotInstructionsExportBundle): string {
  const lines: string[] = [
    `# FORSE — Complete Bot Instructions & Registry Export (${bundle.forse_version})`,
    '',
    `- **Schema Version:** \`${bundle.schema_version}\``,
    `- **Exported At:** \`${bundle.exported_at}\``,
    `- **Total Bots Registered:** \`${bundle.total_bots}\``,
    `- **Purpose:** ${bundle.purpose}`,
    '',
    '## Immutable Guardrails (Scope-Locked — Never Weakened)',
    '',
    ...bundle.immutable_guardrails.map((g, i) => `${i + 1}. ${g}`),
    '',
    '## Registry Summary Table',
    '',
    '| # | Role ID | Display Name | Layer | Mandate Band | Model / Provider | Version | Paired Bot |',
    '|---|---|---|---|---|---|---|---|',
    ...bundle.bots.map(
      (b, i) =>
        `| ${i + 1} | \`${b.role}\` | ${b.display_name} | \`${b.layer}\` | ${b.band_mandate} | \`${b.model}\` (${b.provider}) | \`${b.version}\` | ${b.paired_bot ? `\`${b.paired_bot}\`` : '—'} |`,
    ),
    '',
    '---',
    '',
    `## Detailed Bot Specifications (All ${bundle.total_bots} Bots)`,
    '',
  ];

  for (const b of bundle.bots) {
    lines.push(`### \`${b.role}\` — ${b.display_name} (\`${b.version}\`)`);
    lines.push('');
    lines.push(`- **Layer / Band:** \`${b.layer}\` · \`${b.band_mandate}\`${b.paired_bot ? ` · **Paired Bot:** \`${b.paired_bot}\`` : ''}`);
    lines.push(`- **Model / Provider:** \`${b.model}\` · \`${b.provider}\` (temp \`${b.temperature}\`)`);
    lines.push(`- **Version:** \`${b.version}\` (Activated by: ${b.last_activated_by})`);
    lines.push(`- **Tools:** ${b.tools.map((t) => `\`${t}\``).join(', ')}`);
    lines.push(`- **Mandate:** ${b.mandate}`);
    lines.push(`- **Active Instruction Text:** ${b.instruction_text}`);
    lines.push(`- **Inputs:** ${b.inputs.join('; ')}`);
    lines.push(`- **Output Schema:** \`${b.output_schema.schema_name}\` — required fields: ${b.output_schema.required_fields.map((f) => `\`${f}\``).join(', ')}`);
    lines.push('- **Execution Steps:**');
    b.steps.forEach((s, idx) => lines.push(`  ${idx + 1}. ${s}`));
    lines.push('- **Boundaries & Guardrails:**');
    b.boundaries.hard_rules.forEach((r) => lines.push(`  - ${r}`));
    lines.push('');
  }

  return lines.join('\n');
}

export function writeBotInstructionExportFiles(
  rootDir: string,
  assignments: BotAssignment[],
  improver?: SelfImproverManager,
): { jsonPath: string; mdPath: string; bundle: BotInstructionsExportBundle } {
  const bundle = buildBotInstructionsExport(assignments, improver);
  const md = renderBotInstructionsMarkdown(bundle);
  const jsonPath = path.resolve(rootDir, 'BOT-INSTRUCTIONS.json');
  const mdPath = path.resolve(rootDir, 'BOT-INSTRUCTIONS.md');
  fs.writeFileSync(jsonPath, JSON.stringify(bundle, null, 2), 'utf-8');
  fs.writeFileSync(mdPath, md, 'utf-8');
  return { jsonPath, mdPath, bundle };
}
