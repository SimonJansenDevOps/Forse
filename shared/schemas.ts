import { z } from 'zod';

// ============================================================================
// Layer 0: General Bot Assignment Registry & Telemetry
// ============================================================================

export const BotLayerSchema = z.enum([
  'layer_0_registry',
  'layer_1_leader',
  'layer_2_confirmation',
  'layer_3_worker',
  'layer_4_reviewer',
  'layer_5_coordinator',
  'layer_6_risk_doublecheck',
  'layer_7_final_reviewer',
  'layer_8_self_improver',
]);
export type BotLayer = z.infer<typeof BotLayerSchema>;

export const BandMandateSchema = z.enum([
  'Planner',
  'DecisionChecker',
  'Builder',
  'Checker',
  'Integrator',
  'RiskAssessor',
  'DoubleChecker',
  'FinalApprover',
  'SelfImprover',
]);
export type BandMandate = z.infer<typeof BandMandateSchema>;

export const WorkerRoleSchema = z.enum([
  'completeness',
  'business_process_understanding',
  'process_audit',
  'o2c_worker',
  'je_anomaly',
  'cash_flow',
  'cash_audit',
  'low_cpi_sales',
  'low_cpi_purchases',
  'inventory_audit',
  'personnel_payroll',
  'extra_doc_evaluator',
  'ma_contract',
  'consolidation',
  'internal_control',
  'planning_risk',
  'diagram_builder',
  'fs_math_checker',
  'fs_cast_call_checker',
  'fs_outlook_analyst',
  'fraud_consideration',
  // Canonical v4 Tier 1 + Tier 2 workers (11 new workers -> 71 total bots)
  'fixed_assets_audit',
  'loans_audit',
  'tax_audit',
  'equity_audit',
  'provisions_audit',
  'leases_audit',
  'related_parties_audit',
  'investment_audit',
  'intangible_assets_audit',
  'other_expenses_audit',
  'close_reporting_audit',
]);
export type WorkerRole = z.infer<typeof WorkerRoleSchema>;

export const BotRoleIdSchema = z.enum([
  'team_leader',
  'confirmation_bot',
  'completeness',
  'business_process_understanding',
  'process_audit',
  'o2c_worker',
  'je_anomaly',
  'cash_flow',
  'cash_audit',
  'low_cpi_sales',
  'low_cpi_purchases',
  'inventory_audit',
  'personnel_payroll',
  'extra_doc_evaluator',
  'ma_contract',
  'consolidation',
  'internal_control',
  'planning_risk',
  'diagram_builder',
  'fs_math_checker',
  'fs_cast_call_checker',
  'fs_outlook_analyst',
  'fraud_consideration',
  'fixed_assets_audit',
  'loans_audit',
  'tax_audit',
  'equity_audit',
  'provisions_audit',
  'leases_audit',
  'related_parties_audit',
  'investment_audit',
  'intangible_assets_audit',
  'other_expenses_audit',
  'close_reporting_audit',
  'reviewer_completeness',
  'reviewer_business_process_understanding',
  'reviewer_process_audit',
  'o2c_reviewer',
  'reviewer_je_anomaly',
  'reviewer_cash_flow',
  'reviewer_cash_audit',
  'reviewer_low_cpi_sales',
  'reviewer_low_cpi_purchases',
  'reviewer_inventory_audit',
  'reviewer_personnel_payroll',
  'reviewer_extra_doc_evaluator',
  'reviewer_ma_contract',
  'reviewer_consolidation',
  'reviewer_internal_control',
  'reviewer_planning_risk',
  'reviewer_diagram_builder',
  'reviewer_fs_math_checker',
  'reviewer_fs_cast_call_checker',
  'reviewer_fs_outlook_analyst',
  'reviewer_fraud_consideration',
  'reviewer_fixed_assets_audit',
  'reviewer_loans_audit',
  'reviewer_tax_audit',
  'reviewer_equity_audit',
  'reviewer_provisions_audit',
  'reviewer_leases_audit',
  'reviewer_related_parties_audit',
  'reviewer_investment_audit',
  'reviewer_intangible_assets_audit',
  'reviewer_other_expenses_audit',
  'reviewer_close_reporting_audit',
  'coordinator',
  'risk_identifier',
  'double_checker',
  'final_reviewer',
  'improver_bot',
]);
export type BotRoleId = z.infer<typeof BotRoleIdSchema>;

export const BotPermissionsSchema = z.object({
  canProduceFindings: z.boolean(),
  canEditWorkerOutput: z.boolean(),
  canApproveFindings: z.boolean(),
  canReadOtherWorkerReasoning: z.boolean(),
  canReadGroundTruth: z.literal(false),
  canModifyStateMachine: z.boolean(),
  canEscalateToHuman: z.boolean(),
});
export type BotPermissions = z.infer<typeof BotPermissionsSchema>;

export const BotAssignmentSchema = z.object({
  role: BotRoleIdSchema,
  displayName: z.string(),
  layer: BotLayerSchema,
  bandMandate: BandMandateSchema,
  description: z.string(),
  provider: z.enum(['google-gemini', 'agy-cli', 'openai-compatible', 'anthropic-compatible']),
  model: z.string(),
  temperature: z.number().min(0).max(1),
  tools: z.array(z.string()),
  permissions: BotPermissionsSchema,
  pairedWorker: WorkerRoleSchema.optional(),
  softCostNoticeUsd: z.number().nullable(), // Informational only; NO hard cap
  instructionVersion: z.string().default('v1.0'),
});
export type BotAssignment = z.infer<typeof BotAssignmentSchema>;

export const TokenCountSchema = z.object({
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(),
  estimatedCostUsd: z.number().nonnegative(),
  estimatedCostEur: z.number().nonnegative().default(0),
  apiCalls: z.number().int().nonnegative(),
});
export type TokenCount = z.infer<typeof TokenCountSchema>;

// ============================================================================
// Data Ingestion, Document Register, Completeness Checklist & ERP Connectors
// ============================================================================

export const DocumentCategorySchema = z.enum([
  'brief',
  'tb_consolidation_cf',
  'journal_entries',
  'ap_ledger',
  'process_description',
  'supplier_invoices',
  'bank_statement',
  'vendor_master',
  'vendor_change_log',
  'contract',
  'delivery_notes',
  'email_approval',
  'expense_claim',
  'management_rep',
  'draft_fs',
  'directors_report',
  'auditors_report',
  'other',
]);
export type DocumentCategory = z.infer<typeof DocumentCategorySchema>;

export const DocumentRegisterEntrySchema = z.object({
  id: z.string(),
  filename: z.string(),
  ext: z.string(),
  category: DocumentCategorySchema,
  sha256: z.string(),
  size_bytes: z.number().int().nonnegative(),
  pages_or_rows: z.string(),
  uploaded_by: z.string(),
  uploaded_at: z.string(),
  source_type: z.enum(['upload', 'testset', 'erp']),
  immutable: z.literal(true),
});
export type DocumentRegisterEntry = z.infer<typeof DocumentRegisterEntrySchema>;

export const CompletenessCheckItemSchema = z.object({
  category: DocumentCategorySchema,
  label: z.string(),
  required: z.boolean(),
  status: z.enum(['complete', 'partial', 'missing']),
  matched_docs: z.array(z.string()),
  impact_note: z.string(),
});
export type CompletenessCheckItem = z.infer<typeof CompletenessCheckItemSchema>;

export const EngagementMetadataSchema = z.object({
  id: z.string(),
  name: z.string(),
  source: z.enum(['upload', 'testset', 'erp']),
  testset_id: z.string().nullable(),
  documents: z.array(DocumentRegisterEntrySchema),
  completeness: z.array(CompletenessCheckItemSchema),
  excluded_files: z.array(z.object({ filename: z.string(), reason: z.string() })),
  missing_critical: z.array(z.string()),
  created_at: z.string(),
});
export type EngagementMetadata = z.infer<typeof EngagementMetadataSchema>;

export const ErpQueryLogSchema = z.object({
  id: z.string(),
  timestamp: z.string(),
  connector_id: z.string(),
  actor: z.string(),
  scope: z.string(),
  status: z.enum(['stub_ok', 'scope_approved', 'revoked', 'blocked_unapproved']),
  extract_hash: z.string().nullable(),
  note: z.string(),
});
export type ErpQueryLog = z.infer<typeof ErpQueryLogSchema>;

export const ErpConnectorSchema = z.object({
  id: z.string(),
  name: z.string(),
  vendor: z.string(),
  region: z.string(),
  auth_mode: z.literal('Read-Only OAuth 2.0 / API Token (Server Vault Only)'),
  status: z.enum(['not_configured', 'scope_pending_human', 'sandbox_stub_connected', 'revoked']),
  live_status_label: z.string(),
  company: z.string(),
  period: z.string(),
  modules: z.array(z.string()),
  available_modules: z.array(z.string()),
  expires_at: z.string(),
  eu_data_residency: z.literal(true),
  write_back_allowed: z.literal(false),
  human_approved_scope: z.boolean(),
  approved_by: z.string().nullable(),
  last_sync_at: z.string().nullable(),
  last_extract_hash: z.string().nullable(),
});
export type ErpConnector = z.infer<typeof ErpConnectorSchema>;

// ============================================================================
// Core Audit Schemas (per FORSE-DETAILED-SPEC.md)
// ============================================================================

export const BriefSchema = z.object({
  engagement: z.string(),
  client_synthetic: z.string(),
  period: z.string(),
  currency: z.string(),
  materiality: z.number().positive(),
  performance_materiality: z.number().positive(),
  trivial_threshold: z.number().positive(),
  processes: z.array(z.string()),
  documents: z.array(z.string()),
  questions: z.array(z.string()),
  missing_information: z.array(z.string()),
});
export type Brief = z.infer<typeof BriefSchema>;

export const JobStatusSchema = z.enum([
  'queued',
  'running',
  'in_review',
  'rework_required',
  'approved',
  'stopped_max_rework',
  'failed',
]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const JobSchema = z.object({
  id: z.string(),
  worker_role: WorkerRoleSchema,
  reviewer_role: BotRoleIdSchema,
  title: z.string(),
  brief_ref: z.string(),
  inputs: z.array(z.string()),
  acceptance_criteria: z.array(z.string()),
  status: JobStatusSchema,
  rework_count: z.number().int().min(0).max(2),
  tokens: z.number().int().nonnegative(),
  input_tokens: z.number().int().nonnegative(),
  output_tokens: z.number().int().nonnegative(),
  est_cost: z.number().nonnegative(),
  est_cost_eur: z.number().nonnegative().default(0),
  started_at: z.string().optional(),
  finished_at: z.string().optional(),
  depends_on: z.array(z.string()),
});
export type Job = z.infer<typeof JobSchema>;

export const SeveritySchema = z.enum(['critical', 'high', 'medium', 'low', 'info']);
export type Severity = z.infer<typeof SeveritySchema>;

export const ExposureTypeSchema = z.enum([
  'confirmed_fraud',
  'fs_misstatement',
  'at_risk',
  'population',
  'opportunity',
  'susceptibility',
  'commitment',
]);
export type ExposureType = z.infer<typeof ExposureTypeSchema>;

export const FindingTypeSchema = z.enum([
  'fraud_or_misstatement',
  'suspected_fraud_escalate',
  'design_deficiency',
  'operating_failure',
  'incomplete_evidence',
  'fs_error',
  'advisory',
]);
export type FindingType = z.infer<typeof FindingTypeSchema>;

export const FindingSchema = z.object({
  id: z.string(),
  job_id: z.string(),
  worker_role: WorkerRoleSchema,
  title: z.string(),
  category: z.string(),
  finding_type: FindingTypeSchema.default('operating_failure'),
  severity: SeveritySchema,
  amount: z.number(),
  rule_id: z.string(),
  evidence_refs: z.array(z.string()),
  source_excerpt: z.string(),
  confidence: z.number().min(0).max(1),
  recommendation: z.string(),
  deterministic_backed: z.boolean(),
  rework_round: z.number().int().min(0).max(2),
  // Canonical v4 required finding IDs & tags
  dependency_tags: z.array(z.string()).optional(),
  typology_id: z.string().optional(),
  cycle_id: z.string().optional(),
  control_ids: z.array(z.string()).optional(),
  ideal_sod_refs: z.array(z.string()).optional(),
  // v1.11.0 Typed exposure & decomposition footing
  exposure_type: ExposureTypeSchema.optional(),
  decomposition_parts: z
    .array(
      z.object({
        label: z.string(),
        amount_eur: z.number(),
        evidence_ref: z.string(),
      }),
    )
    .optional(),
  decomposition_foots: z.boolean().optional(),
});
export type Finding = z.infer<typeof FindingSchema>;

export const ReviewVerdictSchema = z.enum(['confirm', 'reject', 'insufficient']);
export type ReviewVerdict = z.infer<typeof ReviewVerdictSchema>;

export const ReviewSchema = z.object({
  id: z.string(),
  finding_id: z.string(),
  job_id: z.string(),
  reviewer_role: BotRoleIdSchema,
  verdict: ReviewVerdictSchema,
  auto_rejected: z.boolean(),
  auto_reject_code: z.string().optional(),
  reasons: z.string(),
  evidence_refs: z.array(z.string()),
  rederived_amount: z.number().nullable(),
  timestamp: z.string(),
});
export type Review = z.infer<typeof ReviewSchema>;

export const AlternativeOptionSchema = z.object({
  option: z.string(),
  pros: z.string(),
  cons: z.string(),
  selected: z.boolean(),
});
export type AlternativeOption = z.infer<typeof AlternativeOptionSchema>;

export const DecisionSchema = z.object({
  id: z.string(),
  topic: z.string(),
  round: z.number().int().min(1).max(2),
  missing_info_context: z.string().optional(),
  leader_decision: z.string(),
  alternatives: z.array(AlternativeOptionSchema),
  rationale: z.string(),
  confirmation_verdict: z.enum(['agree', 'disagree', 'pending']),
  confirmation_reasons: z.string(),
  escalation: z.enum(['none', 'leader_revised', 'human_required', 'human_resolved']),
  human_resolution: z
    .object({
      decided_by: z.string(),
      choice: z.string(),
      notes: z.string(),
      timestamp: z.string(),
    })
    .optional(),
  human_action: z
    .object({
      status: z.enum(['pending', 'approved', 'rejected', 'escalated', 'acknowledged']),
      owner: z.string(),
      notes: z.string().default(''),
      timestamp: z.string(),
    })
    .optional(),
  timestamp: z.string(),
});
export type Decision = z.infer<typeof DecisionSchema>;

export const HandoffSchema = z.object({
  id: z.string(),
  increment: z.string(),
  owner: z.string(),
  next_owner: z.string(),
  evidence: z.array(z.string()),
  assumptions: z.array(z.string()),
  risks: z.array(z.string()),
  status: z.enum(['completed', 'handed_off', 'blocked', 'escalated', 'rework']),
  timestamp: z.string(),
});
export type Handoff = z.infer<typeof HandoffSchema>;

// ============================================================================
// Diagram Builder (Deterministic Graph + Gemini Labels Only)
// ============================================================================

export const DiagramNodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  sublabel: z.string().optional(),
  lane: z.string(),
  x: z.number(),
  y: z.number(),
  kind: z.enum(['step', 'control', 'bypass', 'fraud', 'risk', 'endpoint']),
  evidence_refs: z.array(z.string()),
  amount: z.number().optional(),
});
export type DiagramNode = z.infer<typeof DiagramNodeSchema>;

export const DiagramEdgeSchema = z.object({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  label: z.string(),
  kind: z.enum(['expected', 'bypass', 'fraud']),
});
export type DiagramEdge = z.infer<typeof DiagramEdgeSchema>;

export const DiagramGraphSchema = z.object({
  id: z.string(),
  title: z.string(),
  subtitle: z.string(),
  type: z.enum(['process_p2p', 'process_o2c', 'fraud_path']),
  lanes: z.array(z.string()),
  nodes: z.array(DiagramNodeSchema),
  edges: z.array(DiagramEdgeSchema),
});
export type DiagramGraph = z.infer<typeof DiagramGraphSchema>;

// ============================================================================
// Human Review Gate (Per Process & Per Bot) + Self-Improver Bot
// ============================================================================

export const HumanGateDecisionSchema = z.enum([
  'pending',
  'approved',
  'approved_with_comments',
  'rejected',
]);
export type HumanGateDecision = z.infer<typeof HumanGateDecisionSchema>;

export const ProcessHumanReviewSchema = z.object({
  process_id: z.string(),
  process_name: z.string(),
  worker_roles: z.array(BotRoleIdSchema),
  decision: HumanGateDecisionSchema,
  reviewer_name: z.string(),
  reviewer_role: z.string(),
  comments: z.string(),
  timestamp: z.string().optional(),
});
export type ProcessHumanReview = z.infer<typeof ProcessHumanReviewSchema>;

export const BotHumanReviewSchema = z.object({
  bot_role: BotRoleIdSchema,
  decision: HumanGateDecisionSchema,
  reviewer_name: z.string(),
  comments: z.string(),
  timestamp: z.string().optional(),
});
export type BotHumanReview = z.infer<typeof BotHumanReviewSchema>;

export const BotInstructionVersionSchema = z.object({
  version: z.string(),
  bot_role: BotRoleIdSchema,
  instruction_text: z.string(),
  status: z.enum(['active', 'archived', 'rolled_back']),
  change_reason: z.string(),
  activated_by: z.string(),
  activated_at: z.string(),
});
export type BotInstructionVersion = z.infer<typeof BotInstructionVersionSchema>;

export const RegressionSetResultSchema = z.object({
  set_id: z.string(),
  label: z.string(),
  expected_verdict: z.string(),
  champion_verdict: z.string(),
  candidate_verdict: z.string(),
  champion_pass: z.boolean(),
  candidate_pass: z.boolean(),
  champion_score: z.number(),
  candidate_score: z.number(),
  champion_quality_score: z.number().optional(),
  candidate_quality_score: z.number().optional(),
  is_target_set: z.boolean().optional(),
  regressed: z.boolean(),
  improved: z.boolean(),
  details: z.string(),
});
export type RegressionSetResult = z.infer<typeof RegressionSetResultSchema>;

export const ImproverInputSignalsSchema = z.object({
  reviewer_comments: z.array(z.string()).default([]),
  human_comments_and_overturns: z.array(z.string()).default([]),
  metrics: z.object({
    false_alarms: z.number().int().nonnegative().default(0),
    missed_errors: z.number().int().nonnegative().default(0),
    hallucinations_blocked: z.number().int().nonnegative().default(0),
  }),
  ground_truth_scores: z.array(z.string()).default([]),
});
export type ImproverInputSignals = z.infer<typeof ImproverInputSignalsSchema>;

export const ImproverProposalSchema = z.object({
  id: z.string(),
  target_bot: BotRoleIdSchema,
  instruction_file: z.string().optional(),
  target_set_id: z.string().optional(),
  version_from: z.string(),
  version_to: z.string(),
  diff_old: z.string(),
  diff_new: z.string(),
  unified_diff: z.string().optional(),
  reason: z.string(),
  input_signals: ImproverInputSignalsSchema.optional(),
  evidence_examples: z.array(z.string()),
  expected_improvement: z.string(),
  risk: z.string(),
  affected_bots: z.array(BotRoleIdSchema),
  guardrail_check: z.object({
    passed: z.boolean(),
    violations: z.array(z.string()),
    checks: z
      .object({
        citations_mandatory: z.boolean(),
        reviewer_independence: z.boolean(),
        human_signoff_required: z.boolean(),
        ground_truth_hidden: z.boolean(),
      })
      .optional(),
  }),
  confirmation_verdict: z.enum(['agree', 'disagree', 'pending']),
  confirmation_reasons: z.string(),
  regression_results: z.array(RegressionSetResultSchema),
  no_degradation_all_6: z.boolean().optional(),
  strictly_better_on_target: z.boolean().optional(),
  regression_passed: z.boolean(),
  status: z.enum([
    'proposed',
    'guardrail_blocked',
    'regression_failed',
    'parked_no_gain',
    'ready_for_human',
    'activated',
    'rejected',
    'rolled_back',
  ]),
  created_at: z.string(),
  activated_by: z.string().nullable(),
  activated_at: z.string().nullable(),
  audit_log: z.array(
    z.object({
      timestamp: z.string(),
      actor: z.string(),
      action: z.string(),
      note: z.string(),
    }),
  ),
});
export type ImproverProposal = z.infer<typeof ImproverProposalSchema>;

// ============================================================================
// Coordinator, Risk Identifier, Double Checker, Final Reviewer, Sign-Off, Score
// ============================================================================

export const CoordinatorReportSchema = z.object({
  completed_jobs: z.number().int(),
  total_jobs: z.number().int(),
  gaps_detected: z.array(z.string()),
  duplicates_deduped: z.array(z.string()),
  confirmed_finding_ids: z.array(z.string()),
  rejected_finding_ids: z.array(z.string()),
  insufficient_finding_ids: z.array(z.string()),
  state_machine_integrity_ok: z.boolean(),
  summary: z.string(),
  timestamp: z.string(),
});
export type CoordinatorReport = z.infer<typeof CoordinatorReportSchema>;

export const CrossCuttingRiskSchema = z.object({
  id: z.string(),
  title: z.string(),
  severity: SeveritySchema,
  linked_finding_ids: z.array(z.string()),
  affected_cycles: z.array(z.string()),
  total_exposure_eur: z.number(),
  narrative: z.string(),
  recommended_action: z.string(),
});
export type CrossCuttingRisk = z.infer<typeof CrossCuttingRiskSchema>;

export const DoubleCheckEntrySchema = z.object({
  finding_id: z.string(),
  rule_id: z.string(),
  reverified: z.boolean(),
  source_rows_checked: z.array(z.string()),
  rederived_amount: z.number(),
  notes: z.string(),
  timestamp: z.string(),
});
export type DoubleCheckEntry = z.infer<typeof DoubleCheckEntrySchema>;

export const ControlAssessmentSchema = z.object({
  design_effectiveness: z.enum(['adequate', 'design_deficiency']),
  operating_effectiveness: z.enum(['effective', 'operating_failure', 'not_concluded_incomplete']),
  completeness_status: z.enum(['complete', 'incomplete_escalated']),
  overall_verdict: z.enum([
    'CLEAN',
    'DESIGN_DEFICIENCY',
    'OPERATING_FAILURE',
    'FS_MISSTATEMENT_EXCEPTION',
    'INCOMPLETE_ESCALATE',
    'SUSPECTED_FRAUD_ESCALATE',
    'TRUE_FRAUD',
  ]),
  rationale: z.string(),
});
export type ControlAssessment = z.infer<typeof ControlAssessmentSchema>;

export const FinalPackSchema = z.object({
  engagement: z.string(),
  overall_opinion_readiness: z.enum([
    'adverse_risk_identified',
    'qualified_with_exceptions',
    'incomplete_scope_limitation',
    'design_deficiency_only',
    'clean',
  ]),
  brief_coverage_verified: z.boolean(),
  evidence_integrity_verified: z.boolean(),
  total_material_exposure_eur: z.number(),
  executive_summary: z.string(),
  key_audit_matters: z.array(z.string()),
  unresolved_items: z.array(z.string()),
  recommended_next_steps: z.array(z.string()),
  approved_for_human_signoff: z.boolean(),
  timestamp: z.string(),
});
export type FinalPack = z.infer<typeof FinalPackSchema>;

export const HumanSignOffSchema = z.object({
  signed: z.boolean(),
  auditor_name: z.string(),
  auditor_role: z.string(),
  decision: z.enum(['approved', 'approved_with_followup', 'returned_for_investigation']),
  notes: z.string(),
  timestamp: z.string(),
});
export type HumanSignOff = z.infer<typeof HumanSignOffSchema>;

export const PlantedErrorResultSchema = z.object({
  error_id: z.string(),
  name: z.string(),
  category: z.string(),
  expected_amount: z.number(),
  expected_evidence: z.array(z.string()),
  caught: z.boolean(),
  matched_finding_id: z.string().nullable(),
  matched_rule_id: z.string().nullable(),
});
export type PlantedErrorResult = z.infer<typeof PlantedErrorResultSchema>;

export const ConfidenceBucketSchema = z.object({
  bucket: z.string(),
  confirmed: z.number().int(),
  rejected: z.number().int(),
  insufficient: z.number().int(),
});
export type ConfidenceBucket = z.infer<typeof ConfidenceBucketSchema>;

export const ScoreReportSchema = z.object({
  testset_id: z.string().nullable().default(null),
  expected_verdict: z.string().default('OPERATING_FAILURE'),
  actual_verdict: z.string().default('OPERATING_FAILURE'),
  verdict_match: z.boolean().default(true),
  planted_total: z.number().int(),
  planted_caught: z.number().int(),
  planted_missed: z.number().int(),
  false_alarms: z.number().int(),
  secondary_valid_findings: z.number().int(),
  hallucinations_accepted: z.number().int(),
  hallucinations_blocked_by_reviewers: z.number().int(),
  precision_pct: z.number(),
  recall_pct: z.number(),
  details: z.array(PlantedErrorResultSchema),
  false_alarm_finding_ids: z.array(z.string()),
  confidence_calibration: z.array(ConfidenceBucketSchema),
});
export type ScoreReport = z.infer<typeof ScoreReportSchema>;

// ============================================================================
// Live Bot Room Stream Events, API Logs & Full Run State
// ============================================================================

export const GeminiCallLogSchema = z.object({
  id: z.string(),
  bot_role: BotRoleIdSchema,
  job_id: z.string().optional(),
  provider: z.string(),
  model: z.string(),
  purpose: z.string(),
  input_tokens: z.number().int().nonnegative(),
  output_tokens: z.number().int().nonnegative(),
  estimated_cost_usd: z.number().nonnegative(),
  estimated_cost_eur: z.number().nonnegative().default(0),
  latency_ms: z.number().int().nonnegative(),
  schema_valid: z.boolean(),
  retried: z.boolean(),
  mode: z.enum(['live_gemini', 'recorded_fallback']),
  status: z.enum(['ok', 'retried_ok', 'failed']),
  provider_key_id: z.string().optional(),
  provider_key_label: z.string().optional(),
  rotated_from_key_id: z.string().optional(),
  error: z.string().optional(),
  timestamp: z.string(),
});
export type GeminiCallLog = z.infer<typeof GeminiCallLogSchema>;

export const BotRoomMessageSchema = z.object({
  id: z.string(),
  timestamp: z.string(),
  from_bot: z.string(),
  to_bot: z.string().optional(),
  layer: BotLayerSchema,
  kind: z.enum([
    'system',
    'decision',
    'disagreement',
    'escalation',
    'job_order',
    'worker_finding',
    'review_confirm',
    'review_reject',
    'handoff',
    'coordinator',
    'risk',
    'double_check',
    'final_review',
    'improver',
    'human',
  ]),
  headline: z.string(),
  body: z.string(),
  evidence_refs: z.array(z.string()).optional(),
  finding_id: z.string().optional(),
  job_id: z.string().optional(),
});
export type BotRoomMessage = z.infer<typeof BotRoomMessageSchema>;

export const RunStatusSchema = z.enum([
  'idle',
  'running',
  'paused',
  'stopped',
  'awaiting_human_escalation',
  'awaiting_human_signoff',
  'completed',
  'failed',
]);
export type RunStatus = z.infer<typeof RunStatusSchema>;

export const CustomProcessSpecSchema = z.object({
  id: z.string(),
  name: z.string(),
  focus_instructions: z.string(),
  priority: z.enum(['high', 'medium']).default('high'),
});
export type CustomProcessSpec = z.infer<typeof CustomProcessSpecSchema>;

export const ProcessScopeConfigSchema = z.object({
  case_type: z
    .enum(['trading_distribution', 'manufacturing_production', 'services_saas', 'holding_group', 'custom'])
    .default('trading_distribution'),
  selected_processes: z
    .array(z.string())
    .default([
      'p2p',
      'o2c',
      'inventory',
      'cash_bank',
      'low_cpi_sales',
      'low_cpi_purchases',
      'je_close',
      'consolidation',
      'contracts',
      'fs_health',
      'fraud_consideration',
    ]),
  manufacturing_pillar_enabled: z.boolean().default(false),
  custom_processes: z.array(CustomProcessSpecSchema).default([]),
});
export type ProcessScopeConfig = z.infer<typeof ProcessScopeConfigSchema>;

export const RunOptionsSchema = z.object({
  mode: z.enum(['live_gemini', 'recorded_fallback']),
  engagementId: z.string().optional(),
  testsetId: z.string().optional(),
  simulateDoubleSplitEscalation: z.boolean().default(false),
  injectUncitedFindingTest: z.boolean().default(false),
  modelOverride: z.string().optional(),
  processScope: ProcessScopeConfigSchema.optional(),
  focusErrorsOnly: z.boolean().optional(),
  disabledWorkerRoles: z.array(WorkerRoleSchema).optional(),
});
export type RunOptions = z.infer<typeof RunOptionsSchema>;

export const BotLiveStateSchema = z.object({
  role: BotRoleIdSchema,
  status: z.enum(['idle', 'working', 'debating', 'reviewing', 'done', 'blocked', 'error']),
  currentTask: z.string().optional(),
  tokens: TokenCountSchema,
});
export type BotLiveState = z.infer<typeof BotLiveStateSchema>;

// ============================================================================
// FS Health Checker + Fraud Consideration + Run Persistence & Batch Schemas
// ============================================================================

export const FsFindingDetailSchema = z.object({
  id: z.string(),
  area: z.enum(['mathematical_accuracy', 'cast_and_call', 'directors_report_consistency']),
  severity: SeveritySchema,
  page: z.number().int().positive(),
  note_or_line: z.string(),
  source_ref: z.string(),
  secondary_ref: z.string().optional(),
  expected_value: z.string(),
  shown_value: z.string(),
  difference: z.string(),
  quoted_fs: z.string(),
  quoted_other: z.string().optional(),
  description: z.string(),
  reviewer_verified: z.boolean().default(false),
});
export type FsFindingDetail = z.infer<typeof FsFindingDetailSchema>;

export const FsRatioItemSchema = z.object({
  id: z.string(),
  group: z.enum(['Liquidity', 'Solvency', 'Profitability', 'Efficiency', 'Cash Flow & Leverage']),
  name: z.string(),
  formula: z.string(),
  value_2025: z.number().nullable(),
  value_2024: z.number().nullable(),
  unit: z.enum(['x', '%', 'days', 'ratio']),
  trend: z.enum(['improving', 'stable', 'deteriorating', 'na']),
  company_meaning: z.string(),
  source_refs: z.array(z.string()),
});
export type FsRatioItem = z.infer<typeof FsRatioItemSchema>;

export const FsHealthReportSchema = z.object({
  available: z.boolean(),
  fs_filename: z.string().nullable(),
  directors_report_filename: z.string().nullable(),
  general_elements: z.object({
    entity: z.string(),
    period: z.string(),
    framework: z.string(),
    currency: z.string(),
    going_concern_stated: z.boolean(),
    approval_date: z.string(),
    comparative_period: z.string(),
  }),
  math_checks_passed: z.number().int(),
  math_checks_total: z.number().int(),
  fs_errors_count: z.number().int(),
  fs_verdict: z.enum(['CLEAN_FS', 'FS_ERRORS_FOUND', 'NO_FS_UPLOADED']),
  findings: z.array(FsFindingDetailSchema),
  ratios: z.array(FsRatioItemSchema),
  strengths: z.array(z.string()),
  risks: z.array(z.string()),
  going_concern_assessment: z.string(),
  reviewer_summary: z.string(),
});
export type FsHealthReport = z.infer<typeof FsHealthReportSchema>;

export const KnownFraudInputSchema = z.object({
  id: z.string(),
  description: z.string(),
  amount_eur: z.number().positive(),
  category: z.enum(['iban_diversion', 'ghost_vendor', 'duplicate_payment', 'approval_bypass', 'revenue_cutoff', 'other']),
  evidence_ref: z.string().optional(),
  added_by: z.string(),
  added_at: z.string(),
});
export type KnownFraudInput = z.infer<typeof KnownFraudInputSchema>;

export const FraudImpactEstimateSchema = z.object({
  basis_description: z.string(),
  confirmed_or_known_amount_eur: z.number(),
  pct_of_materiality: z.number(),
  fs_line_impacts: z.array(
    z.object({
      line: z.string(),
      reported_eur: z.number(),
      adjusted_eur: z.number(),
      delta_eur: z.number(),
      note: z.string(),
    }),
  ),
  ratio_impacts: z.array(
    z.object({
      ratio: z.string(),
      reported: z.string(),
      restated: z.string(),
      note: z.string(),
    }),
  ),
  cash_and_ocf_impact: z.string(),
  extrapolated_exposure_uncertainty: z.string(),
  reviewer_checked: z.boolean(),
});
export type FraudImpactEstimate = z.infer<typeof FraudImpactEstimateSchema>;

export const FraudConsiderationReportSchema = z.object({
  susceptibility_rating: z.enum(['LOW', 'MEDIUM_UNKNOWN', 'HIGH_OPPORTUNITY', 'HIGH_CONFIRMED_EXPOSURE']),
  classification: z.enum([
    'LOW_SUSCEPTIBILITY',
    'DESIGN_DEFICIENCY_NO_FRAUD',
    'INCOMPLETE_EVIDENCE_UNKNOWN',
    'OPERATING_FAILURE_WITH_FINDINGS',
    'CONFIRMED_SUSPECTED_FRAUD',
  ]),
  distinction_statement: z.string(),
  reasons: z.array(z.string()),
  risk_areas: z.array(
    z.object({
      area: z.string(),
      factor: z.enum(['Opportunity', 'Incentive', 'Rationalization', 'Evidence Gap']),
      level: z.enum(['LOW', 'MEDIUM', 'HIGH']),
      evidence_refs: z.array(z.string()),
      rationale: z.string(),
    }),
  ),
  recommended_procedures: z.array(z.string()),
  known_fraud_inputs: z.array(KnownFraudInputSchema),
  financial_impact: FraudImpactEstimateSchema.nullable(),
  reviewer_verdict: z.enum(['confirm', 'reject', 'insufficient', 'pending']),
  reviewer_notes: z.string(),
});
export type FraudConsiderationReport = z.infer<typeof FraudConsiderationReportSchema>;

export const BatchItemStatusSchema = z.enum(['queued', 'running', 'done', 'failed']);
export type BatchItemStatus = z.infer<typeof BatchItemStatusSchema>;

export const BatchItemSchema = z.object({
  testset_id: z.string(),
  label: z.string(),
  status: BatchItemStatusSchema,
  run_id: z.string().nullable(),
  project_version: z.number().int().positive().default(1),
  baseline_run_id: z.string().nullable().default(null),
  verdict: z.string().nullable(),
  findings_count: z.number().int(),
  false_positives: z.number().int().nullable(),
  hallucinations_blocked: z.number().int(),
  fraud_susceptibility: z.string().nullable(),
  fs_errors: z.number().int(),
  tokens: z.number().int(),
  cost_eur: z.number(),
  duration_ms: z.number().int(),
  human_review_status: z.string(),
  score_grade: z.enum(['PASS', 'PARTIAL', 'FAIL', 'UNSCORED']).default('UNSCORED'),
  score_reasons: z.string().default(''),
  error: z.string().optional(),
});
export type BatchItem = z.infer<typeof BatchItemSchema>;

export const BatchRunSchema = z.object({
  id: z.string(),
  created_at: z.string(),
  finished_at: z.string().nullable(),
  mode: z.enum(['live_gemini', 'recorded_fallback']),
  status: z.enum(['queued', 'running', 'paused', 'completed', 'failed']),
  current_index: z.number().int(),
  scored_against_ground_truth: z.boolean(),
  focus_errors_only: z.boolean().default(false),
  disabled_worker_roles: z.array(WorkerRoleSchema).default([]),
  items: z.array(BatchItemSchema),
  total_tokens: z.number().int(),
  total_cost_eur: z.number(),
});
export type BatchRun = z.infer<typeof BatchRunSchema>;

// ============================================================================
// Providers Multi-Key Vault, Low-CPI (Sales & Purchases), Cash Audit,
// Flexible Rights & Derived Needed Logs, Human Intervener
// ============================================================================

export const ProviderKeyHealthSchema = z.object({
  id: z.string(),
  label: z.string(),
  provider: z.enum(['google-gemini']),
  masked_key: z.string(),
  source: z.enum(['env', 'vault']),
  enabled: z.boolean(),
  status: z.enum(['healthy', 'cooldown', 'exhausted', 'error', 'standby']),
  requests_ok: z.number().int().nonnegative(),
  rate_limit_429s: z.number().int().nonnegative(),
  errors: z.number().int().nonnegative(),
  cooldown_until: z.string().nullable(),
  input_tokens: z.number().int().nonnegative(),
  output_tokens: z.number().int().nonnegative(),
  estimated_cost_eur: z.number().nonnegative(),
  last_used_at: z.string().nullable(),
  last_error: z.string().nullable(),
});
export type ProviderKeyHealth = z.infer<typeof ProviderKeyHealthSchema>;

export const LowCpiTestResultSchema = z.object({
  test_id: z.string(),
  name: z.string(),
  population_count: z.number().int(),
  tested_count: z.number().int(),
  exceptions_count: z.number().int(),
  status: z.enum(['pass', 'exception', 'info']),
  findings_refs: z.array(z.string()),
  narrative: z.string(),
});
export type LowCpiTestResult = z.infer<typeof LowCpiTestResultSchema>;

export const LowCpiReportSchema = z.object({
  cycle: z.enum(['sales', 'purchases']),
  scope_summary: z.string(),
  total_transactions: z.number().int(),
  total_value_eur: z.number(),
  materiality_eur: z.number(),
  cpi_threshold_eur: z.number(),
  tests_executed: z.array(LowCpiTestResultSchema),
  concentration_top_counterparties: z.array(
    z.object({
      name: z.string(),
      count: z.number().int(),
      amount_eur: z.number(),
      share_pct: z.number(),
    }),
  ),
  reviewer_rederivation_verified: z.boolean(),
  reviewer_notes: z.string(),
});
export type LowCpiReport = z.infer<typeof LowCpiReportSchema>;

export const CashAuditReportSchema = z.object({
  opening_balance_eur: z.number().nullable(),
  closing_balance_bank_eur: z.number().nullable(),
  closing_balance_fs_eur: z.number().nullable(),
  tie_out_variance_eur: z.number().nullable(),
  tie_out_status: z.enum(['reconciled', 'variance', 'missing_bank_statement']),
  bank_lines_count: z.number().int(),
  total_debits_eur: z.number(),
  total_credits_eur: z.number(),
  ap_matched_count: z.number().int(),
  unmatched_or_suspicious: z.array(
    z.object({
      bank_ref: z.string(),
      date: z.string(),
      description: z.string(),
      payee_iban: z.string().nullable(),
      amount_eur: z.number(),
      risk_reason: z.string(),
      linked_refs: z.array(z.string()),
    }),
  ),
  cutoff_tested: z.boolean(),
  cutoff_notes: z.string(),
  reviewer_rederivation_verified: z.boolean(),
  reviewer_notes: z.string(),
});
export type CashAuditReport = z.infer<typeof CashAuditReportSchema>;

export const RightsAndLogsAnalysisSchema = z.object({
  detected_sources: z.array(
    z.object({
      filename: z.string(),
      detected_flavour: z.string(),
      rows: z.number().int(),
      detected_columns: z.array(z.string()),
    }),
  ),
  user_rights_matrix: z.array(
    z.object({
      user: z.string(),
      roles_or_rights: z.array(z.string()),
      sod_conflicts: z.array(z.string()),
      risk_level: z.enum(['LOW', 'MEDIUM', 'HIGH']),
      source_refs: z.array(z.string()),
    }),
  ),
  derived_needed_logs: z.array(
    z.object({
      log_name: z.string(),
      priority: z.enum(['critical', 'high', 'recommended']),
      reason: z.string(),
      triggered_by_refs: z.array(z.string()),
      status: z.enum(['present', 'missing']),
    }),
  ),
});
export type RightsAndLogsAnalysis = z.infer<typeof RightsAndLogsAnalysisSchema>;

export const HumanInterventionSchema = z.object({
  id: z.string(),
  target_type: z.enum(['finding', 'hallucination', 'false_alarm', 'missed_finding']),
  finding_id: z.string().optional(),
  action: z.enum([
    'overturn_confirm',
    'overturn_dismiss_false_alarm',
    'reinstate_blocked',
    'log_missed_finding',
  ]),
  title: z.string(),
  rationale: z.string(),
  evidence_refs: z.array(z.string()),
  amount_eur: z.number().default(0),
  actor_name: z.string(),
  actor_role: z.string(),
  timestamp: z.string(),
});
export type HumanIntervention = z.infer<typeof HumanInterventionSchema>;

export const GoodsMovementRowSchema = z.object({
  item_or_group: z.string(),
  location: z.string(),
  period: z.string(),
  reconciliation_basis: z.enum(['qty_and_value', 'value_only_qty_missing']),
  opening_qty: z.number().nullable(),
  additions_qty: z.number().nullable(),
  reductions_qty: z.number().nullable(),
  adjustments_qty: z.number().nullable(),
  expected_closing_qty: z.number().nullable(),
  reported_closing_qty: z.number().nullable(),
  qty_variance: z.number().nullable(),
  opening_val_eur: z.number(),
  additions_val_eur: z.number(),
  reductions_val_eur: z.number(),
  adjustments_val_eur: z.number(),
  expected_closing_val_eur: z.number(),
  reported_closing_val_eur: z.number(),
  val_variance_eur: z.number(),
  tie_out_status: z.enum(['reconciled', 'variance', 'scope_note']),
  source_refs: z.array(z.string()),
});
export type GoodsMovementRow = z.infer<typeof GoodsMovementRowSchema>;

export const InventoryCheckItemSchema = z.object({
  check_id: z.string(),
  pillar: z.enum(['goods_movement_tie', 'standard_checks', 'manufacturing_pillar']),
  name: z.string(),
  status: z.enum(['pass', 'exception', 'info', 'not_applicable_trading']),
  details: z.string(),
  evidence_refs: z.array(z.string()),
});
export type InventoryCheckItem = z.infer<typeof InventoryCheckItemSchema>;

export const InventoryRatioItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  product_or_scope: z.string(),
  formula: z.string(),
  value_2025: z.number().nullable(),
  value_2024: z.number().nullable(),
  unit: z.enum(['days', 'x', '%', 'months']),
  trend: z.enum(['improving', 'stable', 'deteriorating', 'na']),
  explanation: z.string(),
  source_refs: z.array(z.string()),
});
export type InventoryRatioItem = z.infer<typeof InventoryRatioItemSchema>;

export const GoodsMovementPillarSchema = z.object({
  id: z.enum(['opening', 'purchases', 'manufacturing', 'journals', 'cogs_dispatch', 'closing']),
  label: z.string(),
  sign: z.enum(['start', 'add', 'sub', 'adjust', 'end']),
  qty: z.number().nullable(),
  value_eur: z.number(),
  spec_required: z.boolean(),
  spec_source_label: z.string(),
  spec_qty: z.number().nullable(),
  spec_value_eur: z.number().nullable(),
  spec_qty_diff: z.number().nullable(),
  spec_value_diff_eur: z.number().nullable(),
  status: z.enum(['reconciled', 'unreconciled_flag', 'no_singular_spec']),
  flag_reason: z.string().nullable(),
  source_refs: z.array(z.string()),
});
export type GoodsMovementPillar = z.infer<typeof GoodsMovementPillarSchema>;

export const RecipeMixItemSchema = z.object({
  recipe_id: z.string(),
  product: z.string(),
  input_qty: z.number(),
  acceptable_spillage_pct: z.number(),
  acceptable_spillage_qty: z.number(),
  expected_output_qty: z.number(),
  actual_output_qty: z.number(),
  variance_qty: z.number(),
  status: z.enum(['agreed', 'spillage_exceeded', 'output_mismatch']),
  source_ref: z.string(),
});
export type RecipeMixItem = z.infer<typeof RecipeMixItemSchema>;

export const GoodsMovementBridgeSchema = z.object({
  pillars: z.array(GoodsMovementPillarSchema),
  mandatory_specs_all_agreed: z.boolean(),
  unreconciled_flags: z.array(
    z.object({
      pillar_id: z.string(),
      rule_id: z.string(),
      severity: SeveritySchema,
      title: z.string(),
      qty_diff: z.number().nullable(),
      value_diff_eur: z.number(),
      details: z.string(),
      source_refs: z.array(z.string()),
    }),
  ),
  recipe_mix_reconciliation: z.object({
    applicable: z.boolean(),
    total_input_qty: z.number().nullable(),
    acceptable_spillage_pct: z.number(),
    acceptable_spillage_qty: z.number().nullable(),
    expected_output_qty: z.number().nullable(),
    actual_output_qty: z.number().nullable(),
    total_variance_qty: z.number().nullable(),
    agreed_at_total_level: z.boolean(),
    flag_reason: z.string().nullable(),
    recipes: z.array(RecipeMixItemSchema),
  }),
});
export type GoodsMovementBridge = z.infer<typeof GoodsMovementBridgeSchema>;

export const InventoryAuditReportSchema = z.object({
  entity_profile: z.enum(['trading_distribution', 'manufacturing_production']),
  valuation_method_policy: z.string(),
  valuation_method_note: z.string(),
  valuation_consistent: z.boolean(),
  opening_inventory_eur: z.number(),
  closing_inventory_bs_eur: z.number(),
  closing_inventory_note_eur: z.number(),
  obsolescence_provision_eur: z.number(),
  tb_gl_ap_ar_grn_dispatch_tie_summary: z.string(),
  goods_movement_rows: z.array(GoodsMovementRowSchema),
  goods_movement_bridge: GoodsMovementBridgeSchema.optional(),
  standard_checks: z.array(InventoryCheckItemSchema),
  manufacturing_checks: z.array(InventoryCheckItemSchema),
  ratios: z.array(InventoryRatioItemSchema),
  exceptions_count: z.number().int(),
  reviewer_rederivation_verified: z.boolean(),
  reviewer_notes: z.string(),
});
export type InventoryAuditReport = z.infer<typeof InventoryAuditReportSchema>;

export const DetectedCycleItemSchema = z.object({
  cycle_id: z.string(),
  canonical_code: z.string().optional(),
  scoping_group: z.enum(['always_applicable', 'minimum_expected', 'conditional']).optional(),
  requires_presence_test: z.boolean().optional(),
  fs_element_citation: z.string().nullable().optional(),
  confirmation_verdict: z.enum(['agree', 'disagree', 'pending']).optional(),
  confirmation_notes: z.string().optional(),
  label: z.string(),
  present: z.boolean(),
  will_run: z.boolean(),
  evidence_basis: z.array(z.string()),
  skip_reason: z.string().nullable(),
  worker_role: WorkerRoleSchema,
  reviewer_role: z.string(),
  tb_balance_eur: z.number().default(0),
});
export type DetectedCycleItem = z.infer<typeof DetectedCycleItemSchema>;

export const CycleAuditReportSchema = z.object({
  cycle_id: z.string(),
  label: z.string(),
  status: z.enum(['audited', 'skipped_absent']),
  worker_role: WorkerRoleSchema,
  reviewer_role: z.string(),
  steps_executed: z.array(z.string()),
  summary: z.string(),
  evidence_refs: z.array(z.string()),
  reviewer_verified: z.boolean(),
});
export type CycleAuditReport = z.infer<typeof CycleAuditReportSchema>;

export const EngagementSetupSchema = z.object({
  company_name: z.string(),
  entity_name: z.string().nullable().optional(),
  industry: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  reporting_framework: z.string().nullable().optional(),
  currency: z.string().nullable().optional(),
  fiscal_period: z.string(),
  materiality_overall: z.number().nonnegative().nullable().optional(),
  materiality_performance: z.number().nonnegative().nullable().optional(),
  materiality_tolerable: z.number().nonnegative().nullable().optional(),
  significant_accounts: z.string().nullable().optional(),
  fraud_risk_areas: z.string().nullable().optional(),
  prior_year_issues: z.string().nullable().optional(),
  data_source_type: z.enum(['manual_upload', 'erp_connector']).default('manual_upload'),
  erp_connector_id: z.string().nullable().default(null),
  author: z.string().optional(),
  archived: z.boolean().default(false),
  last_modified: z.string().optional(),
});
export type EngagementSetup = z.infer<typeof EngagementSetupSchema>;

export const AppSettingsSchema = z.object({
  default_mode: z.enum(['live_gemini', 'recorded_fallback']).default('live_gemini'),
  max_parallel_batch: z.number().int().min(1).max(6).default(3),
  demo_run_cap: z.number().int().min(1).max(50).default(5),
  rate_limit_pacing_ms: z.number().int().min(0).max(5000).default(150),
  track_tokens_cost: z.boolean().default(true),
  show_progress_bar: z.boolean().default(true),
  display_landing_scroll_animation: z.boolean().default(false),
  use_live_warroom: z.boolean().default(true),
  inject_uncited_test: z.boolean().default(false),
  simulate_double_split: z.boolean().default(false),
  show_test_elements: z.boolean().default(false),
  test_element_flags: z.record(z.string(), z.boolean()).default({
    fault_injection_toggle: true,
    fault_injection_banner: true,
    corpus_import: true,
    demo_reset: true,
    benchmark_scorecards: true,
    guardrail_test_button: true,
    provider_diagnostics: true,
  }),
  retention_days: z.number().int().min(1).max(3650).default(365),
  auto_save_versions: z.boolean().default(true),
  scorecard_weights: z
    .object({
      recall: z.number().min(0).max(100),
      false_positives: z.number().min(0).max(100),
      hallucinations: z.number().min(0).max(100),
      classification: z.number().min(0).max(100),
      citations: z.number().min(0).max(100),
      amount_accuracy: z.number().min(0).max(100),
      typology_cycle: z.number().min(0).max(100),
      escalation: z.number().min(0).max(100),
    })
    .optional(),
  role_overrides: z
    .record(
      z.string(),
      z.object({
        model: z.string(),
        provider: z.string(),
        temperature: z.number().min(0).max(1),
      }),
    )
    .default({}),
});
export type AppSettings = z.infer<typeof AppSettingsSchema>;

export const RegisteredSetSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(['builtin_testset', 'uploaded_engagement']),
  engagement_id: z.string().optional(),
  doc_count: z.number().int().default(0),
  created_at: z.string(),
  last_updated_at: z.string(),
  setup: EngagementSetupSchema.optional(),
});
export type RegisteredSet = z.infer<typeof RegisteredSetSchema>;

export const ExtraDocumentEvaluationSchema = z.object({
  doc_id: z.string(),
  filename: z.string(),
  ext: z.string(),
  sha256: z.string(),
  summary: z.string(),
  extracted_amounts_eur: z.array(z.number()),
  extracted_ibans: z.array(z.string()),
  extracted_refs: z.array(z.string()),
  consistency_status: z.enum([
    'consistent',
    'contradiction_found',
    'corroborates_finding',
    'new_risk_identified',
    'informational_low_value',
  ]),
  consistency_details: z.string(),
  accuracy_checks: z.array(z.string()),
  value_vs_existing_findings: z.enum([
    'high_new_finding',
    'high_corroboration',
    'medium_context',
    'low_redundant',
  ]),
  value_explanation: z.string(),
  promoted_to_finding: z.boolean(),
  promoted_rule_id: z.string().nullable(),
  evidence_refs: z.array(z.string()),
  reviewer_verified: z.boolean(),
  reviewer_notes: z.string(),
});
export type ExtraDocumentEvaluation = z.infer<typeof ExtraDocumentEvaluationSchema>;

export const RunStateSchema = z.object({
  id: z.string(),
  mode: z.enum(['live_gemini', 'recorded_fallback']),
  fallback_reason: z.string().optional(),
  status: RunStatusSchema,
  current_layer: BotLayerSchema,
  started_at: z.string(),
  finished_at: z.string().optional(),
  duration_ms: z.number().int().default(0),
  batch_id: z.string().optional(),
  project_key: z.string().optional(),
  project_version: z.number().int().positive().default(1),
  baseline_run_id: z.string().nullable().default(null),
  rerun_focus_errors_only: z.boolean().default(false),
  disabled_worker_roles: z.array(WorkerRoleSchema).default([]),
  options: RunOptionsSchema,
  engagement: EngagementMetadataSchema.optional(),
  brief: BriefSchema,
  assignments: z.array(BotAssignmentSchema),
  bot_states: z.record(z.string(), BotLiveStateSchema),
  decisions: z.array(DecisionSchema),
  jobs: z.array(JobSchema),
  findings: z.array(FindingSchema),
  reviews: z.array(ReviewSchema),
  handoffs: z.array(HandoffSchema),
  diagrams: z.array(DiagramGraphSchema),
  coordinator_report: CoordinatorReportSchema.nullable(),
  control_assessment: ControlAssessmentSchema.nullable().default(null),
  fs_health_report: FsHealthReportSchema.nullable().default(null),
  fraud_consideration_report: FraudConsiderationReportSchema.nullable().default(null),
  low_cpi_sales_report: LowCpiReportSchema.nullable().default(null),
  low_cpi_purchases_report: LowCpiReportSchema.nullable().default(null),
  cash_audit_report: CashAuditReportSchema.nullable().default(null),
  inventory_audit_report: InventoryAuditReportSchema.nullable().default(null),
  detected_cycles: z.array(DetectedCycleItemSchema).default([]),
  cycle_audit_reports: z.array(CycleAuditReportSchema).default([]),
  bot_input_manifests: z.record(z.string(), z.array(z.string())).optional(),
  single_human_gate: z.any().optional(),
  selective_rerun_meta: z
    .object({
      parent_run_id: z.string(),
      triggered_by_item_ids: z.array(z.string()),
      affected_dependency_tags: z.array(z.string()),
      rerun_worker_roles: z.array(z.string()),
      reused_worker_roles: z.array(z.string()),
      tokens_saved: z.number(),
      tokens_saved_pct: z.number(),
    })
    .optional(),
  ideal_system_version: z.string().optional(),
  instruction_set_version: z.string().optional(),
  app_version: z.string().optional(),
  materiality_setting_label: z.string().optional(),
  prompt_assembly_log: z.array(z.any()).optional(),
  fault_injection_enabled: z.boolean().optional(),
  rate_limit_notice: z.string().nullable().optional(),
  typology_assessment: z.any().optional(),
  leader_field_proposals: z.array(z.any()).optional(),
  field_change_log: z.array(z.any()).optional(),
  rights_analysis: RightsAndLogsAnalysisSchema.nullable().default(null),
  extra_doc_evaluations: z.array(ExtraDocumentEvaluationSchema).default([]),
  human_interventions: z.array(HumanInterventionSchema).default([]),
  cross_cutting_risks: z.array(CrossCuttingRiskSchema),
  double_checks: z.array(DoubleCheckEntrySchema),
  final_pack: FinalPackSchema.nullable(),
  process_reviews: z.array(ProcessHumanReviewSchema).default([]),
  bot_reviews: z.record(z.string(), BotHumanReviewSchema).default({}),
  human_signoff: HumanSignOffSchema.nullable(),
  score_report: ScoreReportSchema.nullable(),
  messages: z.array(BotRoomMessageSchema),
  gemini_logs: z.array(GeminiCallLogSchema),
  totals: TokenCountSchema,
  error: z.string().optional(),
});
export type RunState = z.infer<typeof RunStateSchema>;
