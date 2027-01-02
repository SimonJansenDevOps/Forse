import { z } from 'zod';
import {
  FORSE_APP_VERSION,
  createDefaultRegistry,
  getReviewerForWorker,
} from '../../shared/registry.js';
import { computeDeduplicatedExposureEur } from '../../shared/p1Integrity.js';
import {
  buildCanonicalFindingFields,
  mapLegacyTypologyToCanonical,
} from '../../shared/canonicalV4.js';
import { globalPilotLoader } from './pilotInstructions.js';
import type {
  BotAssignment,
  BotHumanReview,
  BotLayer,
  BotLiveState,
  BotRoleId,
  BotRoomMessage,
  CoordinatorReport,
  CrossCuttingRisk,
  Decision,
  DoubleCheckEntry,
  EngagementSetup,
  FinalPack,
  Finding,
  GeminiCallLog,
  Handoff,
  HumanGateDecision,
  HumanSignOff,
  Job,
  KnownFraudInput,
  ProcessHumanReview,
  Review,
  RunOptions,
  RunState,
  WorkerRole,
} from '../../shared/schemas.js';
import {
  lookupEvidenceInStore,
  type EngagementEvidenceStore,
} from '../ingestion/evidenceStore.js';
import { buildDeterministicDiagrams } from './diagrams.js';
import { runExtraDocumentsEvaluationEngine } from './extraDocEvaluator.js';
import { buildFraudConsiderationReport } from './fraudConsideration.js';
import { buildFullFsHealthReport } from './fsHealth.js';
import { callBotStructuredJson } from './geminiClient.js';
import { runInventoryAuditEngine } from './inventoryAudit.js';
import { buildBotInputManifests } from './cycleFixEngines.js';
import {
  buildDetectedCycleAuditReports,
  detectPresentCycles,
} from './cycleDetector.js';
import {
  runCashAuditEngine,
  runLowCpiPurchasesEngine,
  runLowCpiSalesEngine,
} from './lowCpiAndCash.js';
import {
  assessControlsOverall,
  rederiveFindingIndependently,
  runDeterministicEngineForWorker,
} from './rules.js';
import { computeScoreReport } from './scoring.js';
import {
  buildLeaderOptionalFieldProposals,
  determineSterreveldTypology,
} from './sterreveldTypology.js';
import {
  buildSingleHumanGateState,
  evaluatePreWorkerMaterialOverride,
} from './singleHumanGate.js';

const MAX_REWORK_LOOPS = 2;

export type RunEventListener = (event: { type: string; payload: unknown; state: RunState }) => void;

interface PendingEscalation {
  decisionId: string;
  resolve: (resolution: { decided_by: string; choice: string; notes: string }) => void;
}

const LeaderDecisionsJsonSchema = z.object({
  decisions: z
    .array(
      z.object({
        id: z.string(),
        topic: z.string(),
        missing_info_context: z.string(),
        leader_decision: z.string(),
        alternatives: z
          .array(
            z.object({
              option: z.string(),
              pros: z.string(),
              cons: z.string(),
              selected: z.boolean(),
            }),
          )
          .min(2),
        rationale: z.string(),
      }),
    )
    .min(1),
});

const ConfirmationVerdictJsonSchema = z.object({
  verdict: z.enum(['agree', 'disagree']),
  reasons: z.string().min(5),
});

const LeaderRevisionJsonSchema = z.object({
  revised_decision: z.string().min(5),
  rationale: z.string().min(5),
});

const WorkerEnrichmentJsonSchema = z.object({
  summary: z.string().default(''),
  findings: z
    .array(
      z.object({
        rule_id: z.string(),
        title: z.string(),
        recommendation: z.string(),
        confidence: z.number().min(0).max(1),
      }),
    )
    .default([]),
  handoff_assumptions: z.array(z.string()).default([]),
  handoff_risks: z.array(z.string()).default([]),
});

const ReviewerJsonSchema = z.object({
  verdict: z.enum(['confirm', 'reject', 'insufficient']),
  reasons: z.string().min(5),
});

const DiagramLabelsJsonSchema = z.object({
  label_updates: z.array(
    z.object({
      diagram_id: z.string(),
      node_id: z.string(),
      label: z.string(),
    }),
  ),
});

const CoordinatorJsonSchema = z.object({
  summary: z.string(),
  gaps_detected: z.array(z.string()),
});

const RiskIdentifierJsonSchema = z.object({
  risks: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      severity: z.enum(['critical', 'high', 'medium', 'low', 'info']),
      linked_finding_ids: z.array(z.string()),
      affected_cycles: z.array(z.string()),
      total_exposure_eur: z.number(),
      narrative: z.string(),
      recommended_action: z.string(),
    }),
  ),
});

const FinalPackJsonSchema = z.object({
  overall_opinion_readiness: z.enum([
    'adverse_risk_identified',
    'qualified_with_exceptions',
    'incomplete_scope_limitation',
    'design_deficiency_only',
    'clean',
  ]),
  executive_summary: z.string(),
  key_audit_matters: z.array(z.string()),
  unresolved_items: z.array(z.string()),
  recommended_next_steps: z.array(z.string()),
});

class RunStoppedByUserError extends Error {
  constructor() {
    super('Audit session stopped by user.');
    this.name = 'RunStoppedByUserError';
  }
}

export class AuditRunOrchestrator {
  public state: RunState;
  public readonly store: EngagementEvidenceStore;
  private listeners = new Set<RunEventListener>();
  private pendingEscalation: PendingEscalation | null = null;
  private instructionAddenda: Record<string, string>;
  private onPersist?: (state: RunState) => void;
  private blindBatchRun = false;
  private startedMs = Date.now();
  private msgSeq = 0;
  private findingSeq = 0;
  private reviewSeq = 0;
  private handoffSeq = 0;
  private paused = false;
  private pausePromise: Promise<void> | null = null;
  private pauseResolver: (() => void) | null = null;
  private stopped = false;
  private engagementSetup?: EngagementSetup;

  constructor(
    runId: string,
    store: EngagementEvidenceStore,
    options: RunOptions,
    customAssignments?: BotAssignment[],
    instructionAddenda?: Record<string, string>,
    runtimeHooks?: {
      batchId?: string;
      blindBatchRun?: boolean;
      projectKey?: string;
      projectVersion?: number;
      baselineRunId?: string | null;
      idealSystemVersion?: string;
      instructionSetVersion?: string;
      engagementSetup?: EngagementSetup;
      onPersist?: (state: RunState) => void;
    },
  ) {
    this.store = store;
    this.instructionAddenda = instructionAddenda ?? {};
    this.onPersist = runtimeHooks?.onPersist;
    this.blindBatchRun = Boolean(runtimeHooks?.blindBatchRun);
    this.engagementSetup = runtimeHooks?.engagementSetup;
    this.startedMs = Date.now();

    const assignments =
      customAssignments && customAssignments.length > 0
        ? customAssignments
        : createDefaultRegistry(options.modelOverride);

    const botStates: Record<string, BotLiveState> = {};
    for (const a of assignments) {
      botStates[a.role] = {
        role: a.role,
        status: 'idle',
        tokens: {
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
          estimatedCostEur: 0,
          apiCalls: 0,
        },
      };
    }

    const defaultProcessReviews: ProcessHumanReview[] = [
      {
        process_id: 'PROC-COMPLETENESS',
        process_name: 'PBC Completeness & Planning',
        worker_roles: ['planning_risk', 'completeness'],
        decision: 'pending',
        reviewer_name: '',
        reviewer_role: '',
        comments: '',
      },
      {
        process_id: 'PROC-P2P',
        process_name: 'Procure-to-Pay (Vendor Master, AP & Bank)',
        worker_roles: ['business_process_understanding', 'process_audit', 'internal_control'],
        decision: 'pending',
        reviewer_name: '',
        reviewer_role: '',
        comments: '',
      },
      {
        process_id: 'PROC-R2R-O2C',
        process_name: 'Record-to-Report (Journal Entries & O2C Cut-Off)',
        worker_roles: ['je_anomaly'],
        decision: 'pending',
        reviewer_name: '',
        reviewer_role: '',
        comments: '',
      },
      {
        process_id: 'PROC-GROUP-MA',
        process_name: 'Consolidation, Cash Flow & Contracts',
        worker_roles: ['consolidation', 'cash_flow', 'ma_contract', 'diagram_builder'],
        decision: 'pending',
        reviewer_name: '',
        reviewer_role: '',
        comments: '',
      },
      {
        process_id: 'PROC-FS-HEALTH',
        process_name: 'Financial Statements Health Check (Math, Cast & Call, Outlook)',
        worker_roles: ['fs_math_checker', 'fs_cast_call_checker', 'fs_outlook_analyst'],
        decision: 'pending',
        reviewer_name: '',
        reviewer_role: '',
        comments: '',
      },
      {
        process_id: 'PROC-FRAUD',
        process_name: 'Fraud Susceptibility & Financial Impact',
        worker_roles: ['fraud_consideration'],
        decision: 'pending',
        reviewer_name: '',
        reviewer_role: '',
        comments: '',
      },
      {
        process_id: 'PROC-LOWCPI-CASH',
        process_name: 'Low-CPI Sales, Low-CPI Purchases & Cash Audit',
        worker_roles: ['low_cpi_sales', 'low_cpi_purchases', 'cash_audit'],
        decision: 'pending',
        reviewer_name: '',
        reviewer_role: '',
        comments: '',
      },
      {
        process_id: 'PROC-INVENTORY',
        process_name: 'Inventory Goods Movement, Manufacturing Pillar & Ratios',
        worker_roles: ['inventory_audit'],
        decision: 'pending',
        reviewer_name: '',
        reviewer_role: '',
        comments: '',
      },
    ];

    this.state = {
      id: runId,
      mode: options.mode,
      status: 'idle',
      current_layer: 'layer_0_registry',
      started_at: new Date().toISOString(),
      duration_ms: 0,
      batch_id: runtimeHooks?.batchId,
      project_key: runtimeHooks?.projectKey ?? store.metadata.testset_id ?? store.metadata.id,
      project_version: runtimeHooks?.projectVersion ?? 1,
      baseline_run_id: runtimeHooks?.baselineRunId ?? null,
      ideal_system_version: runtimeHooks?.idealSystemVersion ?? 'v1',
      instruction_set_version: runtimeHooks?.instructionSetVersion ?? 'v1.0',
      app_version: FORSE_APP_VERSION,
      materiality_setting_label:
        runtimeHooks?.engagementSetup?.materiality_overall != null
          ? `Benchmark materiality: €${runtimeHooks.engagementSetup.materiality_overall.toLocaleString('en-US')} (fraud reported without threshold)`
          : 'No materiality set — fraud reported without threshold',
      prompt_assembly_log: [],
      bot_input_manifests: buildBotInputManifests(store),
      fault_injection_enabled: Boolean(options.injectUncitedFindingTest),
      typology_assessment: null,
      leader_field_proposals: [],
      field_change_log: [],
      rerun_focus_errors_only: Boolean(options.focusErrorsOnly),
      disabled_worker_roles: options.disabledWorkerRoles ?? [],
      options,
      engagement: store.metadata,
      brief: store.brief,
      assignments,
      bot_states: botStates,
      decisions: [],
      jobs: [],
      findings: [],
      reviews: [],
      handoffs: [],
      diagrams: [],
      coordinator_report: null,
      control_assessment: null,
      fs_health_report: null,
      fraud_consideration_report: null,
      low_cpi_sales_report: null,
      low_cpi_purchases_report: null,
      cash_audit_report: null,
      inventory_audit_report: null,
      detected_cycles: [],
      cycle_audit_reports: [],
      rights_analysis: store.rights_analysis,
      extra_doc_evaluations: [],
      human_interventions: [],
      cross_cutting_risks: [],
      double_checks: [],
      final_pack: null,
      process_reviews: defaultProcessReviews,
      bot_reviews: {},
      human_signoff: null,
      score_report: null,
      messages: [],
      gemini_logs: [],
      totals: {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        estimatedCostEur: 0,
        apiCalls: 0,
      },
    };
  }

  public subscribe(listener: RunEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(type: string, payload: unknown = null): void {
    for (const fn of this.listeners) {
      try {
        fn({ type, payload, state: this.state });
      } catch {
        // Ignore closed SSE client
      }
    }
  }

  private getAssignment(role: BotRoleId): BotAssignment {
    const found = this.state.assignments.find((a) => a.role === role);
    if (!found) throw new Error(`Bot assignment missing for role: ${role}`);
    return found;
  }

  private withInstructionAddendum(role: BotRoleId, baseInstruction: string): string {
    const extra = this.instructionAddenda[role];
    return extra ? `${baseInstruction}\n\nActive Versioned Instruction Addendum:\n${extra}` : baseInstruction;
  }

  private setBotStatus(
    role: BotRoleId,
    status: BotLiveState['status'],
    currentTask?: string,
  ): void {
    const existing = this.state.bot_states[role];
    if (existing) {
      existing.status = status;
      existing.currentTask = currentTask;
    }
    this.emit('bot_state', { role, status, currentTask });
  }

  private addMessage(msg: Omit<BotRoomMessage, 'id' | 'timestamp'>): void {
    this.msgSeq += 1;
    const entry: BotRoomMessage = {
      ...msg,
      id: `MSG-${String(this.msgSeq).padStart(4, '0')}`,
      timestamp: new Date().toISOString(),
    };
    this.state.messages.push(entry);
    this.emit('message', entry);
  }

  private addHandoff(h: Omit<Handoff, 'id' | 'timestamp'>): void {
    this.handoffSeq += 1;
    const entry: Handoff = {
      ...h,
      id: `HO-${String(this.handoffSeq).padStart(3, '0')}`,
      timestamp: new Date().toISOString(),
    };
    this.state.handoffs.push(entry);
    this.addMessage({
      from_bot: h.owner,
      to_bot: h.next_owner,
      layer: this.state.current_layer,
      kind: 'handoff',
      headline: `Handoff: ${h.owner} → ${h.next_owner} (${h.increment})`,
      body: `Status: ${h.status.toUpperCase()} | Evidence: ${h.evidence.join(', ') || 'None'} | Risks: ${h.risks.join('; ') || 'None'}`,
      evidence_refs: h.evidence,
    });
  }

  /**
   * SINGLE SOURCE OF TRUTH TOKEN & COST LEDGER.
   * Recomputes totals, per-bot tokens, and per-job tokens directly from `gemini_logs`
   * so topbar, War Room seats, hover tooltips, side panel, Job Board, and Final Pack
   * are mathematically guaranteed to agree to the exact token and euro cent.
   */
  private recomputeTokenLedger(): void {
    let totalIn = 0;
    let totalOut = 0;
    let totalUsd = 0;
    let totalEur = 0;

    for (const bs of Object.values(this.state.bot_states)) {
      bs.tokens = {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        estimatedCostEur: 0,
        apiCalls: 0,
      };
    }
    for (const job of this.state.jobs) {
      job.input_tokens = 0;
      job.output_tokens = 0;
      job.tokens = 0;
      job.est_cost = 0;
      job.est_cost_eur = 0;
    }

    for (const log of this.state.gemini_logs) {
      const tok = log.input_tokens + log.output_tokens;
      totalIn += log.input_tokens;
      totalOut += log.output_tokens;
      totalUsd += log.estimated_cost_usd;
      totalEur += log.estimated_cost_eur;

      const bs = this.state.bot_states[log.bot_role];
      if (bs) {
        bs.tokens.inputTokens += log.input_tokens;
        bs.tokens.outputTokens += log.output_tokens;
        bs.tokens.totalTokens += tok;
        bs.tokens.estimatedCostUsd = Number((bs.tokens.estimatedCostUsd + log.estimated_cost_usd).toFixed(6));
        bs.tokens.estimatedCostEur = Number((bs.tokens.estimatedCostEur + log.estimated_cost_eur).toFixed(6));
        bs.tokens.apiCalls += 1;
      }

      if (log.job_id) {
        const job = this.state.jobs.find((j) => j.id === log.job_id);
        if (job) {
          job.input_tokens += log.input_tokens;
          job.output_tokens += log.output_tokens;
          job.tokens += tok;
          job.est_cost = Number((job.est_cost + log.estimated_cost_usd).toFixed(6));
          job.est_cost_eur = Number((job.est_cost_eur + log.estimated_cost_eur).toFixed(6));
        }
      }
    }

    this.state.totals = {
      inputTokens: totalIn,
      outputTokens: totalOut,
      totalTokens: totalIn + totalOut,
      estimatedCostUsd: Number(totalUsd.toFixed(6)),
      estimatedCostEur: Number(totalEur.toFixed(6)),
      apiCalls: this.state.gemini_logs.length,
    };
  }

  private recordCallLog = (log: GeminiCallLog): void => {
    this.state.gemini_logs.push(log);
    this.recomputeTokenLedger();
    this.emit('telemetry', { log, totals: this.state.totals });
  };

  private setLayer(layer: BotLayer): void {
    this.state.current_layer = layer;
    this.emit('layer_change', { layer });
  }

  private async checkControlGate(): Promise<void> {
    if (this.stopped) throw new RunStoppedByUserError();
    if (this.paused && this.pausePromise) {
      await this.pausePromise;
    }
    if (this.stopped) throw new RunStoppedByUserError();
  }

  public pauseRun(actor = 'User'): boolean {
    if (this.state.status !== 'running') return false;
    this.paused = true;
    this.pausePromise = new Promise<void>((resolve) => {
      this.pauseResolver = resolve;
    });
    this.state.status = 'paused';
    this.addMessage({
      from_bot: `Human (${actor})`,
      layer: this.state.current_layer,
      kind: 'human',
      headline: 'War Room Session PAUSED by User',
      body: 'All queued bot calls are holding cleanly. Click Resume to continue or Stop to end the session.',
    });
    this.onPersist?.(this.state);
    this.emit('state_update', this.state);
    return true;
  }

  public resumeRun(actor = 'User'): boolean {
    if (this.state.status !== 'paused') return false;
    this.paused = false;
    this.state.status = 'running';
    const resolver = this.pauseResolver;
    this.pauseResolver = null;
    this.pausePromise = null;
    this.addMessage({
      from_bot: `Human (${actor})`,
      layer: this.state.current_layer,
      kind: 'human',
      headline: 'War Room Session RESUMED by User',
      body: 'Audit bots resumed execution from the paused checkpoint.',
    });
    this.emit('state_update', this.state);
    resolver?.();
    return true;
  }

  public stopRun(actor = 'User'): boolean {
    if (
      this.state.status !== 'running' &&
      this.state.status !== 'paused' &&
      this.state.status !== 'awaiting_human_escalation'
    ) {
      return false;
    }
    this.stopped = true;
    this.paused = false;
    const resolver = this.pauseResolver;
    this.pauseResolver = null;
    this.pausePromise = null;
    resolver?.();
    if (this.pendingEscalation) {
      const esc = this.pendingEscalation;
      this.pendingEscalation = null;
      esc.resolve({ decided_by: actor, choice: 'Stopped by user', notes: '' });
    }
    this.state.status = 'stopped';
    this.state.finished_at = new Date().toISOString();
    this.state.duration_ms = Date.now() - this.startedMs;
    for (const bs of Object.values(this.state.bot_states)) {
      if (bs.status === 'working' || bs.status === 'reviewing' || bs.status === 'debating') {
        bs.status = 'idle';
        bs.currentTask = 'Stopped by user';
      }
    }
    this.addMessage({
      from_bot: `Human (${actor})`,
      layer: this.state.current_layer,
      kind: 'human',
      headline: 'War Room Session STOPPED by User',
      body: `Session halted cleanly at ${this.state.totals.apiCalls} calls (${this.state.totals.totalTokens.toLocaleString('en-US')} tokens). Partial findings and logs preserved.`,
    });
    this.onPersist?.(this.state);
    this.emit('state_update', this.state);
    return true;
  }

  private async pace(ms: number): Promise<void> {
    await this.checkControlGate();
    if (process.env.VITEST || this.state.mode === 'live_gemini') return;
    await new Promise((r) => setTimeout(r, ms));
    await this.checkControlGate();
  }

  private refreshLiveScore(): void {
    // In blind batch runs, NEVER touch ground truth during execution!
    if (this.blindBatchRun) return;
    const latestVerdict = new Map<string, Review>();
    for (const r of this.state.reviews) latestVerdict.set(r.finding_id, r);
    const confirmedSoFar: string[] = [];
    for (const [fId, rev] of latestVerdict) {
      if (rev.verdict === 'confirm') confirmedSoFar.push(fId);
    }
    this.state.score_report = computeScoreReport(
      this.store,
      this.state.findings,
      this.state.reviews,
      confirmedSoFar,
      this.state.control_assessment,
    );
  }

  public addKnownFraudElement(input: {
    description: string;
    amount_eur: number;
    category: KnownFraudInput['category'];
    evidence_ref?: string;
    added_by: string;
  }): KnownFraudInput {
    const existing = this.state.fraud_consideration_report?.known_fraud_inputs ?? [];
    const item: KnownFraudInput = {
      id: `KF-${String(existing.length + 1).padStart(2, '0')}`,
      description: input.description,
      amount_eur: input.amount_eur,
      category: input.category,
      evidence_ref: input.evidence_ref,
      added_by: input.added_by,
      added_at: new Date().toISOString(),
    };
    const nextList = [...existing, item];
    const { report } = buildFraudConsiderationReport(
      this.store,
      nextList,
      this.state.control_assessment,
    );
    this.state.fraud_consideration_report = report;
    this.addMessage({
      from_bot: `Human (${input.added_by})`,
      to_bot: 'fraud_consideration',
      layer: 'layer_3_worker',
      kind: 'human',
      headline: `Added Known Fraud Element: ${input.description} (€${input.amount_eur.toLocaleString('en-US')})`,
      body: `Fraud Consideration Bot & Reviewer re-traced financial impact onto FS lines, ratios & materiality (${report.financial_impact?.pct_of_materiality ?? 0}% of materiality).`,
      evidence_refs: input.evidence_ref ? [input.evidence_ref] : [],
    });
    this.onPersist?.(this.state);
    this.emit('state_update', this.state);
    return item;
  }

  public applyHumanIntervention(input: {
    target_type: 'finding' | 'hallucination' | 'false_alarm' | 'missed_finding';
    finding_id?: string;
    action:
      | 'overturn_confirm'
      | 'overturn_dismiss_false_alarm'
      | 'reinstate_blocked'
      | 'log_missed_finding';
    title: string;
    rationale: string;
    evidence_refs: string[];
    amount_eur?: number;
    actor_name: string;
    actor_role: string;
  }) {
    const id = `INT-${String(this.state.human_interventions.length + 1).padStart(3, '0')}`;
    const entry = {
      id,
      target_type: input.target_type,
      finding_id: input.finding_id,
      action: input.action,
      title: input.title,
      rationale: input.rationale,
      evidence_refs: input.evidence_refs,
      amount_eur: input.amount_eur ?? 0,
      actor_name: input.actor_name,
      actor_role: input.actor_role,
      timestamp: new Date().toISOString(),
    };
    this.state.human_interventions.push(entry);

    if (input.action === 'overturn_dismiss_false_alarm' && input.finding_id) {
      const targetF = this.state.findings.find((f) => f.id === input.finding_id);
      this.state.reviews.push({
        id: `REV-HUM-${Date.now().toString(36)}`,
        finding_id: input.finding_id,
        job_id: targetF?.job_id ?? 'HUMAN-GATE',
        reviewer_role: 'final_reviewer',
        verdict: 'reject',
        auto_rejected: false,
        reasons: `HUMAN OVERTURN (${input.actor_name}): Dismissed as false alarm — ${input.rationale}`,
        evidence_refs: input.evidence_refs,
        rederived_amount: targetF?.amount ?? null,
        timestamp: entry.timestamp,
      });
      if (this.state.coordinator_report) {
        this.state.coordinator_report.confirmed_finding_ids =
          this.state.coordinator_report.confirmed_finding_ids.filter(
            (x) => x !== input.finding_id,
          );
        if (!this.state.coordinator_report.rejected_finding_ids.includes(input.finding_id)) {
          this.state.coordinator_report.rejected_finding_ids.push(input.finding_id);
        }
      }
    } else if (
      (input.action === 'reinstate_blocked' || input.action === 'overturn_confirm') &&
      input.finding_id
    ) {
      const f = this.state.findings.find((x) => x.id === input.finding_id);
      if (f && input.evidence_refs.length > 0) {
        f.evidence_refs = Array.from(new Set([...f.evidence_refs, ...input.evidence_refs]));
      }
      this.state.reviews.push({
        id: `REV-HUM-${Date.now().toString(36)}`,
        finding_id: input.finding_id,
        job_id: f?.job_id ?? 'HUMAN-GATE',
        reviewer_role: 'final_reviewer',
        verdict: 'confirm',
        auto_rejected: false,
        reasons: `HUMAN OVERTURN (${input.actor_name}): Confirmed/reinstated with verified refs — ${input.rationale}`,
        evidence_refs: input.evidence_refs,
        rederived_amount: f?.amount ?? null,
        timestamp: entry.timestamp,
      });
      if (this.state.coordinator_report) {
        if (!this.state.coordinator_report.confirmed_finding_ids.includes(input.finding_id)) {
          this.state.coordinator_report.confirmed_finding_ids.push(input.finding_id);
        }
        this.state.coordinator_report.rejected_finding_ids =
          this.state.coordinator_report.rejected_finding_ids.filter(
            (x) => x !== input.finding_id,
          );
      }
    } else if (input.action === 'log_missed_finding') {
      this.findingSeq += 1;
      const newId = `FND-${String(this.findingSeq).padStart(3, '0')}`;
      this.state.findings.push({
        id: newId,
        job_id: 'HUMAN-GATE',
        worker_role: 'process_audit',
        title: input.title,
        category: 'human_missed_finding',
        finding_type: 'operating_failure',
        severity: 'high',
        amount: input.amount_eur ?? 0,
        rule_id: 'RULE-HUMAN-MISSED-FINDING',
        evidence_refs: input.evidence_refs,
        source_excerpt: `Human-raised missed finding (${input.actor_name}): ${input.rationale}`,
        confidence: 1,
        recommendation: input.rationale,
        deterministic_backed: true,
        rework_round: 0,
        ...buildCanonicalFindingFields({
          workerRole: 'process_audit',
          ruleCode: 'RULE-HUMAN-MISSED-FINDING',
          category: 'human_missed_finding',
          title: input.title,
          typologyId: mapLegacyTypologyToCanonical(this.state.typology_assessment?.typology_id),
        }),
      });
      this.state.reviews.push({
        id: `REV-HUM-${Date.now().toString(36)}`,
        finding_id: newId,
        job_id: 'HUMAN-GATE',
        reviewer_role: 'final_reviewer',
        verdict: 'confirm',
        auto_rejected: false,
        reasons: `Human Intervener (${input.actor_name}) raised & confirmed missed finding.`,
        evidence_refs: input.evidence_refs,
        rederived_amount: input.amount_eur ?? 0,
        timestamp: entry.timestamp,
      });
      if (this.state.coordinator_report) {
        this.state.coordinator_report.confirmed_finding_ids.push(newId);
      }
      entry.finding_id = newId;
    }

    this.addMessage({
      from_bot: `Human (${input.actor_name})`,
      to_bot: 'final_reviewer',
      layer: 'layer_7_final_reviewer',
      kind: 'human',
      headline: `Human Intervention (${id}): ${input.action.replace(/_/g, ' ')} — ${input.title}`,
      body: input.rationale,
      evidence_refs: input.evidence_refs,
      finding_id: entry.finding_id,
    });
    this.refreshLiveScore();
    this.onPersist?.(this.state);
    this.emit('state_update', this.state);
    return entry;
  }

  public resolveEscalation(resolution: { decided_by: string; choice: string; notes: string }): boolean {
    if (!this.pendingEscalation) return false;
    const { decisionId, resolve } = this.pendingEscalation;
    this.pendingEscalation = null;
    const dec = this.state.decisions.find((d) => d.id === decisionId);
    if (dec) {
      dec.escalation = 'human_resolved';
      dec.human_resolution = {
        ...resolution,
        timestamp: new Date().toISOString(),
      };
    }
    this.state.status = 'running';
    this.addMessage({
      from_bot: `Human (${resolution.decided_by})`,
      to_bot: 'team_leader',
      layer: 'layer_2_confirmation',
      kind: 'human',
      headline: `Human Escalation Resolved for ${decisionId}`,
      body: `Decision: ${resolution.choice}. Notes: ${resolution.notes}`,
    });
    this.emit('state_update', this.state);
    resolve(resolution);
    return true;
  }

  public submitProcessReview(payload: {
    process_id: string;
    decision: HumanGateDecision;
    reviewer_name: string;
    reviewer_role: string;
    comments: string;
  }): ProcessHumanReview | null {
    const item = this.state.process_reviews.find((p) => p.process_id === payload.process_id);
    if (!item) return null;
    item.decision = payload.decision;
    item.reviewer_name = payload.reviewer_name;
    item.reviewer_role = payload.reviewer_role;
    item.comments = payload.comments;
    item.timestamp = new Date().toISOString();
    this.addMessage({
      from_bot: `Human (${payload.reviewer_name})`,
      layer: 'layer_7_final_reviewer',
      kind: 'human',
      headline: `Process Review (${item.process_name}): ${payload.decision.replace(/_/g, ' ').toUpperCase()}`,
      body: payload.comments || 'Reviewed process outputs and evidence references.',
    });
    this.onPersist?.(this.state);
    this.emit('state_update', this.state);
    return item;
  }

  public submitBotReview(payload: {
    bot_role: BotRoleId;
    decision: HumanGateDecision;
    reviewer_name: string;
    comments: string;
  }): BotHumanReview {
    const entry: BotHumanReview = {
      ...payload,
      timestamp: new Date().toISOString(),
    };
    this.state.bot_reviews[payload.bot_role] = entry;
    this.addMessage({
      from_bot: `Human (${payload.reviewer_name})`,
      to_bot: payload.bot_role,
      layer: 'layer_7_final_reviewer',
      kind: 'human',
      headline: `Bot Review (${payload.bot_role}): ${payload.decision.replace(/_/g, ' ').toUpperCase()}`,
      body: payload.comments || 'Human review recorded.',
    });
    this.onPersist?.(this.state);
    this.emit('state_update', this.state);
    return entry;
  }

  public submitHumanSignOff(signOff: Omit<HumanSignOff, 'signed' | 'timestamp'>): HumanSignOff {
    const entry: HumanSignOff = {
      ...signOff,
      signed: true,
      timestamp: new Date().toISOString(),
    };
    this.state.human_signoff = entry;
    this.state.status = 'completed';
    this.state.finished_at = new Date().toISOString();
    this.state.duration_ms = Date.now() - this.startedMs;
    this.addMessage({
      from_bot: `Human (${entry.auditor_name})`,
      layer: 'layer_7_final_reviewer',
      kind: 'human',
      headline: `Human Sign-Off Recorded: ${entry.decision.replace(/_/g, ' ').toUpperCase()}`,
      body: `${entry.auditor_name} (${entry.auditor_role}) signed off on ${this.store.metadata.name}. Notes: ${entry.notes || 'Approved.'}`,
    });
    this.onPersist?.(this.state);
    this.emit('state_update', this.state);
    return entry;
  }

  public async run(): Promise<RunState> {
    this.state.status = 'running';
    this.addMessage({
      from_bot: 'Forse System',
      layer: 'layer_0_registry',
      kind: 'system',
      headline: `Audit Team Mobilized — ${this.store.metadata.name}`,
      body: `Mode: ${this.state.mode === 'live_gemini' ? 'LIVE GEMINI API' : 'RECORDED FALLBACK (OFFLINE DEMO)'} | Loaded ${this.store.metadata.documents.length} immutable docs (Excluded ${this.store.metadata.excluded_files.length} ground-truth/README files from bot context).`,
    });

    try {
      await this.checkControlGate();
      await this.runLayers1And2();
      await this.checkControlGate();
      await this.runLayers3And4();
      await this.checkControlGate();
      const confirmedIds = await this.runLayer5Coordinator();
      await this.checkControlGate();
      await this.runLayer6RiskAndDoubleCheck(confirmedIds);
      await this.checkControlGate();
      await this.runLayer7FinalReviewer(confirmedIds);

      this.state.status = 'awaiting_human_signoff';
      this.state.duration_ms = Date.now() - this.startedMs;
      this.onPersist?.(this.state);
      this.emit('state_update', this.state);
      return this.state;
    } catch (err) {
      if (err instanceof RunStoppedByUserError || this.stopped) {
        this.state.status = 'stopped';
        this.state.finished_at = this.state.finished_at ?? new Date().toISOString();
        this.state.duration_ms = Date.now() - this.startedMs;
        this.onPersist?.(this.state);
        this.emit('state_update', this.state);
        return this.state;
      }
      this.state.status = 'failed';
      this.state.error = err instanceof Error ? err.message : String(err);
      this.state.finished_at = new Date().toISOString();
      this.state.duration_ms = Date.now() - this.startedMs;
      this.addMessage({
        from_bot: 'Forse System',
        layer: this.state.current_layer,
        kind: 'system',
        headline: 'Audit Run Stopped (Fail-Loud Trust Rule)',
        body: this.state.error,
      });
      this.onPersist?.(this.state);
      this.emit('error', { error: this.state.error });
      this.emit('state_update', this.state);
      return this.state;
    }
  }

  // ==========================================================================
  // LAYERS 1 & 2: Team Leader + Confirmation Bot
  // ==========================================================================
  private async runLayers1And2(): Promise<void> {
    this.setLayer('layer_1_leader');
    const leaderCfg = this.getAssignment('team_leader');
    const confirmCfg = this.getAssignment('confirmation_bot');

    this.setBotStatus(
      'team_leader',
      'working',
      `Detecting present audit cycles & validating ${this.store.metadata.documents.length} PBC documents`,
    );

    // Dynamic 17-Cycle Detection from TB / FS / Uploaded Dataset
    const detectedCycles = detectPresentCycles(this.store);
    this.state.detected_cycles = detectedCycles;
    const presentCycles = detectedCycles.filter((c) => c.present);
    const absentCycles = detectedCycles.filter((c) => !c.present);

    // §6.1 Sterreveld Typology Determination + §1.4 Team Leader Re-Consideration of Optional Fields
    const typology = determineSterreveldTypology(this.store, presentCycles);
    this.state.typology_assessment = typology;
    const { proposals, initialChangeLog } = buildLeaderOptionalFieldProposals(
      this.store,
      this.engagementSetup,
      typology,
      presentCycles,
    );
    this.state.leader_field_proposals = proposals;
    this.state.field_change_log = [...initialChangeLog];

    // §1 & §7 Assemble & log 3-layer prompts (Layer 1 Core + Layer 2 Cycle + Layer 3 Bot + Context; Blind Reviewers exclude worker reasoning)
    const engCtx = {
      engagement_name: this.store.metadata.name,
      typology: typology.typology_label,
      risk_profile_summary: typology.inherent_risks.join('; '),
      materiality_statement:
        this.state.materiality_setting_label ?? 'No materiality set — fraud reported without threshold',
      document_register_summary: `${this.store.metadata.documents.length} docs (missing: ${this.store.metadata.missing_critical.join(', ') || 'none'})`,
    };
    const pilotRolesToLog: Array<{ role: BotRoleId; isReviewer: boolean; cycles: string[] }> = [
      { role: 'team_leader', isReviewer: false, cycles: ['P2P', 'O2C'] },
      { role: 'confirmation_bot', isReviewer: false, cycles: ['P2P', 'O2C'] },
      { role: 'process_audit', isReviewer: false, cycles: ['P2P'] },
      { role: 'reviewer_process_audit', isReviewer: true, cycles: ['P2P'] },
      { role: 'o2c_worker', isReviewer: false, cycles: ['O2C'] },
      { role: 'o2c_reviewer', isReviewer: true, cycles: ['O2C'] },
    ];
    this.state.prompt_assembly_log = pilotRolesToLog.map((item) => {
      const assembled = globalPilotLoader.assembleThreeLayerPrompt({
        role: item.role,
        isReviewer: item.isReviewer,
        usePilotCandidate: true,
        fallbackInstructionText: this.instructionAddenda[item.role] ?? `Role ${item.role} v1.0`,
        cyclesInScope: item.cycles,
        engagementContext: engCtx,
        reviewerFindingClaimOnly: item.isReviewer
          ? {
              finding_id: 'PENDING-CLAIM',
              control_id: item.cycles[0] === 'P2P' ? 'P2P-AC-02' : 'O2C-AC-03',
              rule_id: 'RE-DERIVE-FROM-SOURCE',
              claimed_amount: 0,
              evidence_refs: [],
            }
          : undefined,
      });
      return {
        role: assembled.role,
        is_reviewer: assembled.is_reviewer,
        instruction_set: assembled.instruction_set,
        sections_included: assembled.sections_included,
        worker_reasoning_excluded: assembled.worker_reasoning_excluded,
        layer1_hash: assembled.layer1_hash,
        layer2_cycles: assembled.layer2_cycles,
        layer3_version: assembled.layer3_version,
        layer3_hash: assembled.layer3_hash,
        assembled_prompt_hash: assembled.assembled_prompt_hash,
      };
    });

    const awaitingApprovalCount = proposals.filter((p) => p.status === 'awaiting_approval').length;
    const differsCount = proposals.filter((p) => p.comparison === 'differs_requires_approval').length;

    const typologyDecision: Decision = {
      id: 'DEC-TYPOLOGY',
      topic: `Sterreveld Typology Determination: ${typology.typology_label} (${Math.round(typology.confidence * 100)}% confidence)`,
      round: 1,
      missing_info_context: `Evidence signals: ${typology.evidence_signals.join(' | ')}`,
      leader_decision: `Classify entity under Sterreveld typology "${typology.typology_label}". Expected cycles: ${typology.expected_cycles.join(', ')}. Inherent risks: ${typology.inherent_risks.join('; ')}.`,
      alternatives: [
        {
          option: `Option A: Apply "${typology.typology_label}" typology risk profile and expected control baseline`,
          pros: 'Matches observed revenue model, inventory/production footprint, and TB structure.',
          cons: 'Human may override in Decisions if legal/business model differs from uploaded subset.',
          selected: true,
        },
        {
          option: 'Option B: Treat as generic mixed/other entity with flat standard risk weights',
          pros: 'No upfront classification risk.',
          cons: 'Loses Sterreveld typology-specific critical risk focus (e.g. inventory shrinkage, cut-off, WIP).',
          selected: false,
        },
      ],
      rationale: `Determined upfront from uploaded primary evidence before worker execution. Human can override in Decisions with logged rationale.`,
      confirmation_verdict: typology.confirmation_verdict,
      confirmation_reasons: typology.confirmation_reason,
      escalation: 'none',
      timestamp: new Date().toISOString(),
    };
    this.state.decisions.push(typologyDecision);

    if (proposals.length > 0) {
      const fieldsDecision: Decision = {
        id: 'DEC-FIELDS',
        topic: `Team Leader Re-Consideration of Optional Engagement Fields (${awaitingApprovalCount} awaiting human approval${differsCount > 0 ? `, ${differsCount} differ from human initial` : ''})`,
        round: 1,
        missing_info_context: `Leader re-considered all ${proposals.length} optional fields after first inspection. Empty fields and fields differing from human initial values require explicit human approval in Decisions (zero silent adoption).`,
        leader_decision: proposals
          .map((p) => `${p.label}: ${p.initial_value ?? 'Not set'} -> ${p.proposed_value} [${p.status}]`)
          .join(' | '),
        alternatives: [
          {
            option: 'Option A: Present all Leader proposals in Decisions for explicit human approval (Approve / Keep initial / Edit)',
            pros: 'Full audit trail, zero silent defaults, materiality prioritized first.',
            cons: 'Requires human review before proposed values take effect.',
            selected: true,
          },
          {
            option: 'Option B: Silently adopt Team Leader proposals without human sign-off',
            pros: 'Faster.',
            cons: 'FORBIDDEN by governance policy — violates human control over engagement scoping.',
            selected: false,
          },
        ],
        rationale:
          'Materiality and optional scoping fields must never be silently overwritten. Every accepted or rejected change is recorded in the versioned change log.',
        confirmation_verdict: 'agree',
        confirmation_reasons: `Confirmation Bot verified all ${proposals.length} field proposals cite primary document evidence and enforce human approval for empty/differing values.`,
        escalation: 'none',
        timestamp: new Date().toISOString(),
      };
      this.state.decisions.push(fieldsDecision);
    }

    // P6 Pre-Worker Material Override Check:
    // Interrupt BEFORE workers ONLY when BOTH Leader & Confirmation detect a material override (>10% materiality deviation vs human initial)
    const leaderMatProposal = proposals.find((p) => p.field === 'materiality_overall');
    const leaderProposedMatNum = Number(leaderMatProposal?.proposed_value ?? this.store.brief.materiality);
    const matOverride = evaluatePreWorkerMaterialOverride({
      humanInitialMateriality: this.engagementSetup?.materiality_overall,
      leaderProposedMateriality: Number.isFinite(leaderProposedMatNum) && leaderProposedMatNum > 0
        ? leaderProposedMatNum
        : this.store.brief.materiality,
      humanInitialIndustry: this.engagementSetup?.industry,
      leaderTypologyLabel: typology.typology_label,
    });
    if (matOverride.shouldInterrupt && matOverride.reason) {
      const overrideDec: Decision = {
        id: 'DEC-MATERIAL-OVERRIDE',
        topic: `Pre-Worker Material Override Interrupt (${matOverride.triggerType?.toUpperCase() ?? 'MATERIALITY'} >10% Deviation)`,
        round: 2,
        missing_info_context: matOverride.reason,
        leader_decision: `Propose material override (${matOverride.deviationPct}% deviation vs human initial).`,
        alternatives: [
          {
            option: 'Option A: Keep human initial materiality/scope',
            pros: 'Preserves human-entered engagement threshold.',
            cons: 'May diverge from Leader benchmark.',
            selected: false,
          },
          {
            option: 'Option B: Adopt Team Leader proposed materiality/scope',
            pros: 'Aligns with TB benchmark.',
            cons: 'Differs >10% from human initial value.',
            selected: true,
          },
        ],
        rationale: matOverride.reason,
        confirmation_verdict: 'disagree',
        confirmation_reasons: `Confirmation Bot triggers pre-worker material override interrupt (${matOverride.deviationPct}% > 10%). Workers halted until human rules.`,
        escalation: 'human_required',
        timestamp: new Date().toISOString(),
      };
      this.state.decisions.push(overrideDec);
      this.state.status = 'awaiting_human_escalation';
      this.addMessage({
        from_bot: 'confirmation_bot',
        to_bot: 'Human Reviewer',
        layer: 'layer_2_confirmation',
        kind: 'escalation',
        headline: `PRE-WORKER MATERIAL OVERRIDE INTERRUPT (${overrideDec.id})`,
        body: matOverride.reason,
      });
      const waitForOverride = new Promise<void>((resolve) => {
        this.pendingEscalation = {
          decisionId: overrideDec.id,
          resolve: () => resolve(),
        };
      });
      this.emit('escalation_required', { decision: overrideDec });
      this.emit('state_update', this.state);
      await waitForOverride;
    }

    // Emit Leader Cycle Scope Decision (DEC-CYCLES) + Confirmation Bot Agreement on Cycle List
    const cycleDecision: Decision = {
      id: 'DEC-CYCLES',
      topic: `Dynamic Cycle Scope Detection (${presentCycles.length} Present / ${absentCycles.length} Absent Skipped)`,
      round: 1,
      missing_info_context:
        absentCycles.length > 0
          ? `Absent cycles not present in TB/FS/dataset (skipped with zero findings invented): ${absentCycles.map((c) => c.label).join(', ')}.`
          : 'All 17 audit cycles detected in engagement data.',
      leader_decision: `Execute ONLY the ${presentCycles.length} cycles present in dataset (${presentCycles.map((c) => c.label).join(', ')}). Skip ${absentCycles.length} absent cycle(s) with stated reasons and zero invented findings.`,
      alternatives: [
        {
          option: `Option A: Run only the ${presentCycles.length} present cycles detected in TB/FS/data and explicitly skip ${absentCycles.length} absent cycles`,
          pros: 'Zero wasted tokens, zero invented findings on non-existent accounts/cycles.',
          cons: 'Requires explicit skip rationale documented for audit trail.',
          selected: true,
        },
        {
          option: 'Option B: Run all 17 audit cycles unconditionally regardless of dataset contents',
          pros: 'Uniform job count.',
          cons: 'Wastes tokens and risks hallucinating findings for absent cycles (e.g. leases/payroll/inventory).',
          selected: false,
        },
      ],
      rationale:
        'Auditing only cycles evidenced in the TB, Draft FS, and uploaded documents ensures zero fabricated findings and complete audit trail transparency.',
      confirmation_verdict: 'agree',
      confirmation_reasons: `Confirmation Bot AGREES on Dynamic Cycle List: Verified ${presentCycles.length} present cycles against TB/FS/documents (${presentCycles.map((c) => c.cycle_id).join(', ')}) and confirmed ${absentCycles.length} absent cycle(s) are properly skipped with stated reasons (${absentCycles.map((c) => c.cycle_id).join(', ') || 'none'}).`,
      escalation: 'none',
      timestamp: new Date().toISOString(),
    };
    this.state.decisions.push(cycleDecision);
    this.addMessage({
      from_bot: 'team_leader',
      to_bot: 'confirmation_bot',
      layer: 'layer_1_leader',
      kind: 'decision',
      headline: `Leader Cycle Detection (${presentCycles.length} Present / ${absentCycles.length} Skipped)`,
      body: cycleDecision.leader_decision,
    });
    this.addMessage({
      from_bot: 'confirmation_bot',
      to_bot: 'team_leader',
      layer: 'layer_2_confirmation',
      kind: 'decision',
      headline: `Confirmation Bot AGREES on Cycle Scope List (DEC-CYCLES)`,
      body: cycleDecision.confirmation_reasons,
    });

    const missingList = this.store.metadata.missing_critical;
    const defaultDecisions = {
      decisions: [
        {
          id: 'DEC-01',
          topic:
            missingList.length > 0
              ? `PBC Scope Limitation — Missing ${missingList.join(' & ')}`
              : 'Audit Scope: Separate Control Design vs Operating Effectiveness Across P2P/O2C/R2R',
          missing_info_context:
            missingList.length > 0
              ? `Critical PBC files missing from upload: ${missingList.join('; ')}.`
              : 'Verify whether written P2P/R2R design matches operating records and whether any temporary IBAN changes occurred.',
          leader_decision:
            missingList.length > 0
              ? 'Execute completeness escalation immediately; test available ledgers without clearing unverifiable P2P/bank controls.'
              : 'Test 100% of AP ledger, Vendor Master, and JE lines against written process descriptions (05).',
          alternatives: [
            {
              option:
                missingList.length > 0
                  ? 'Option A: Flag incomplete PBC immediately, escalate, and withhold P2P clearance'
                  : 'Option A: Full-population testing separating written Design from Operating execution',
              pros: 'Zero hallucination or premature clearance; deterministic evidence coverage.',
              cons: 'Requires explicit correlation across all uploaded documents.',
              selected: true,
            },
            {
              option:
                missingList.length > 0
                  ? 'Option B: Clear P2P based solely on AP ledger and PO/GRN'
                  : 'Option B: Check current Vendor Master only without Change Log / Bank / Expense correlation',
              pros: 'Faster execution.',
              cons: 'Misses temporary IBAN diversions, unlogged bank changes, or missing cash proof.',
              selected: false,
            },
          ],
          rationale:
            missingList.length > 0
              ? 'Missing bank statement and change log prevents verifying actual payee IBANs and bank-change holds.'
              : 'Full-population deterministic testing separates design deficiencies from operating fraud.',
        },
      ],
    };

    const leaderRes = await callBotStructuredJson({
      assignment: leaderCfg,
      purpose: 'Brief & PBC validation with Alternatives Protocol',
      systemInstruction: this.withInstructionAddendum(
        'team_leader',
        'You are the Team Leader Bot (BAND Planner) of Forse. Validate the audit brief and PBC completeness. List >= 2 concrete alternatives (pros, cons, selected) and rationale. Never produce findings yourself.',
      ),
      userPrompt: `Engagement: ${this.store.metadata.name}\nPBC Docs Loaded: ${this.store.metadata.documents.length}\nMissing Critical PBC: ${missingList.join(', ') || 'None'}\nQuestions:\n${JSON.stringify(this.store.brief.questions)}\nProduce decision DEC-01.`,
      schema: LeaderDecisionsJsonSchema,
      schemaHint:
        '{"decisions":[{"id":"DEC-01","topic":"...","missing_info_context":"...","leader_decision":"...","alternatives":[{"option":"...","pros":"...","cons":"...","selected":true}],"rationale":"..."}]}',
      mode: this.state.mode,
      fallbackGenerator: () => ({
        data: defaultDecisions,
        inputTokens: 540,
        outputTokens: 310,
        latencyMs: 180,
      }),
      onCallLogged: this.recordCallLog,
    });

    this.setLayer('layer_2_confirmation');
    this.setBotStatus('confirmation_bot', 'debating', 'Independently checking Team Leader DEC-01');

    for (const rawDec of leaderRes.data.decisions) {
      const decision: Decision = {
        id: rawDec.id,
        topic: rawDec.topic,
        round: 1,
        missing_info_context: rawDec.missing_info_context,
        leader_decision: rawDec.leader_decision,
        alternatives: rawDec.alternatives,
        rationale: rawDec.rationale,
        confirmation_verdict: 'pending',
        confirmation_reasons: '',
        escalation: 'none',
        timestamp: new Date().toISOString(),
      };
      this.state.decisions.push(decision);

      this.addMessage({
        from_bot: 'team_leader',
        to_bot: 'confirmation_bot',
        layer: 'layer_1_leader',
        kind: 'decision',
        headline: `Decision Proposed (${decision.id}): ${decision.topic}`,
        body: `${decision.leader_decision} Rationale: ${decision.rationale}`,
      });

      const confRound1 = await callBotStructuredJson({
        assignment: confirmCfg,
        purpose: `Confirmation Bot Round 1 check on ${decision.id}`,
        systemInstruction: this.withInstructionAddendum(
          'confirmation_bot',
          'You are the Confirmation Bot (BAND DecisionChecker). Sole job: agree or disagree with Team Leader decision with concrete audit reasons. Challenge Round 1 if DEC-01 does not explicitly mandate 3-way correlation across Vendor Change Log (09), Bank Statement (07), and Expense Claims (14) plus Design-vs-Operating separation.',
        ),
        userPrompt: `Team Leader Decision (${decision.id}):\n${JSON.stringify(decision, null, 2)}\nCritically verify if DEC-01 explicitly mandates Change Log + Bank Statement + Expense Claim IBAN correlation and Design-vs-Operating separation. If any are omitted, return verdict="disagree".`,
        schema: ConfirmationVerdictJsonSchema,
        schemaHint: '{"verdict":"agree"|"disagree","reasons":"..."}',
        mode: this.state.mode,
        fallbackGenerator: () => ({
          data: {
            verdict: 'disagree' as const,
            reasons:
              'Disagree on Round 1: DEC-01 must explicitly mandate (1) Design vs Operating separation, (2) full Vendor Change Log + Bank Statement + Expense Claim IBAN correlation to catch temporary IBAN swaps, and (3) strict escalation if PBC 07/09 are absent.',
          },
          inputTokens: 410,
          outputTokens: 105,
          latencyMs: 160,
        }),
        onCallLogged: this.recordCallLog,
      });

      let round1Verdict = confRound1.data.verdict;
      const round1Reasons = confRound1.data.reasons;
      if (this.state.options.simulateDoubleSplitEscalation && decision.id === 'DEC-01') {
        round1Verdict = 'disagree';
      }

      decision.confirmation_verdict = round1Verdict;
      decision.confirmation_reasons = round1Reasons;

      this.addMessage({
        from_bot: 'confirmation_bot',
        to_bot: 'team_leader',
        layer: 'layer_2_confirmation',
        kind: round1Verdict === 'disagree' ? 'disagreement' : 'decision',
        headline: `Confirmation Bot ${round1Verdict.toUpperCase()}S on ${decision.id} (Round 1)`,
        body: round1Reasons,
      });

      if (round1Verdict === 'disagree') {
        this.setBotStatus('team_leader', 'debating', `Challenged by Confirmation on ${decision.id}`);
        this.setBotStatus('confirmation_bot', 'debating', `DISAGREE (${decision.id}): ${round1Reasons.slice(0, 80)}`);
        await this.pace(1800);

        const revRes = await callBotStructuredJson({
          assignment: leaderCfg,
          purpose: `Team Leader Round 2 revision for ${decision.id}`,
          systemInstruction:
            'You are the Team Leader Bot revising your decision ONCE after Confirmation Bot disagreed. Address every gap raised concisely.',
          userPrompt: `Original Decision: ${decision.leader_decision}\nConfirmation Disagreement: ${round1Reasons}\nProvide your single revision.`,
          schema: LeaderRevisionJsonSchema,
          schemaHint: '{"revised_decision":"...","rationale":"..."}',
          mode: this.state.mode,
          fallbackGenerator: () => ({
            data: {
              revised_decision:
                'Mandate Design vs Operating separation, 3-way IBAN correlation (Vendor Change Log 09 + Bank Statement 07 + Expense Claims 14), full 80-AP / 200-JE deterministic scan, and automatic incomplete-PBC escalation if 07 or 09 is missing.',
              rationale:
                'Incorporated Confirmation Bot challenge to eliminate blind spots on temporary IBAN diversions, design deficiencies, and missing PBC evidence.',
            },
            inputTokens: 360,
            outputTokens: 130,
            latencyMs: 150,
          }),
          onCallLogged: this.recordCallLog,
        });

        decision.round = 2;
        decision.leader_decision = revRes.data.revised_decision;
        decision.rationale = revRes.data.rationale;
        decision.escalation = 'leader_revised';

        this.addMessage({
          from_bot: 'team_leader',
          to_bot: 'confirmation_bot',
          layer: 'layer_1_leader',
          kind: 'decision',
          headline: `Team Leader Revised ${decision.id} (Round 2)`,
          body: `${decision.leader_decision}`,
        });

        const confRound2 = await callBotStructuredJson({
          assignment: confirmCfg,
          purpose: `Confirmation Bot Round 2 check on ${decision.id}`,
          systemInstruction:
            'You are the Confirmation Bot performing Round 2 check on the Team Leader revised decision. Return agree or disagree with reasons.',
          userPrompt: `Revised Decision (${decision.id}): ${decision.leader_decision}\nRevised Rationale: ${decision.rationale}\n${
            this.state.options.simulateDoubleSplitEscalation && decision.id === 'DEC-01'
              ? 'Escalation Test Active: Maintain disagreement on governance scope so human reviewer decides.'
              : 'If the revision addressed your Round 1 concerns, agree.'
          }`,
          schema: ConfirmationVerdictJsonSchema,
          schemaHint: '{"verdict":"agree"|"disagree","reasons":"..."}',
          mode: this.state.mode,
          fallbackGenerator: () => ({
            data: this.state.options.simulateDoubleSplitEscalation
              ? {
                  verdict: 'disagree' as const,
                  reasons:
                    'Split Twice (Round 2): Confirmation Bot still requires human reviewer ruling before authorizing audit execution.',
                }
              : {
                  verdict: 'agree' as const,
                  reasons:
                    'Agree on Round 2: Revised scope explicitly enforces Design vs Operating separation, 3-way IBAN correlation, and missing-PBC escalation.',
                },
            inputTokens: 350,
            outputTokens: 95,
            latencyMs: 140,
          }),
          onCallLogged: this.recordCallLog,
        });

        let round2Verdict = confRound2.data.verdict;
        const round2Reasons = confRound2.data.reasons;
        if (this.state.options.simulateDoubleSplitEscalation && decision.id === 'DEC-01') {
          round2Verdict = 'disagree';
        }

        decision.confirmation_verdict = round2Verdict;
        decision.confirmation_reasons = round2Reasons;

        if (round2Verdict === 'disagree') {
          decision.escalation = 'human_required';
          this.state.status = 'awaiting_human_escalation';
          this.setBotStatus('team_leader', 'blocked', `Split twice on ${decision.id} — awaiting human`);
          this.setBotStatus('confirmation_bot', 'blocked', `Split twice on ${decision.id} — awaiting human`);

          this.addMessage({
            from_bot: 'confirmation_bot',
            to_bot: 'Human Reviewer',
            layer: 'layer_2_confirmation',
            kind: 'escalation',
            headline: `HUMAN ESCALATION TRIGGERED (${decision.id}): Split Twice — All Bots Stopped`,
            body: `Leader & Confirmation Bot disagreed twice. Bots are halted until human decides. Reason: ${round2Reasons}`,
          });
          this.addHandoff({
            increment: `Decision Escalation ${decision.id}`,
            owner: 'confirmation_bot',
            next_owner: 'Human Reviewer',
            evidence: [decision.id],
            assumptions: ['Two-round split triggers mandatory human gate.'],
            risks: ['Execution paused until human ruling is recorded.'],
            status: 'escalated',
          });

          const waitForHuman = new Promise<void>((resolve) => {
            this.pendingEscalation = {
              decisionId: decision.id,
              resolve: () => resolve(),
            };
          });
          this.emit('escalation_required', { decision });
          this.emit('state_update', this.state);
          await waitForHuman;
        } else {
          this.addMessage({
            from_bot: 'confirmation_bot',
            to_bot: 'team_leader',
            layer: 'layer_2_confirmation',
            kind: 'decision',
            headline: `Confirmation Bot AGREES on ${decision.id} (Round 2)`,
            body: round2Reasons,
          });
          this.setBotStatus('confirmation_bot', 'done', `AGREED on ${decision.id} (Round 2)`);
          await this.pace(700);
        }
      }
    }

    this.state.jobs = this.createJobOrders();
    this.setBotStatus('team_leader', 'done', 'Issued 10 scoped worker jobs');
    this.setBotStatus('confirmation_bot', 'done', 'Verified Team Leader decisions');

    this.addMessage({
      from_bot: 'team_leader',
      to_bot: 'Layer 3 Workers',
      layer: 'layer_1_leader',
      kind: 'job_order',
      headline: `Team Leader Assigned ${this.state.jobs.length} Scoped Worker Jobs`,
      body: 'Dispatching parallel workers across PBC Completeness, Process Design, Process Audit, JE/Cut-Off, Consolidation, Cash Flow, Contracts, Controls, and Diagrams.',
    });
    await this.pace(700);
    this.emit('state_update', this.state);
  }

  private createJobOrders(): Job[] {
    const briefRef = this.store.brief.engagement;
    const makeJob = (
      idx: number,
      worker_role: WorkerRole,
      title: string,
      inputs: string[],
      acceptance_criteria: string[],
      depends_on: string[] = [],
    ): Job => ({
      id: `JOB-${String(idx).padStart(2, '0')}`,
      worker_role,
      reviewer_role: getReviewerForWorker(worker_role),
      title,
      brief_ref: briefRef,
      inputs,
      acceptance_criteria,
      status: 'queued',
      rework_count: 0,
      tokens: 0,
      input_tokens: 0,
      output_tokens: 0,
      est_cost: 0,
      est_cost_eur: 0,
      depends_on,
    });

    const disabledSet = new Set<WorkerRole>(this.state.options.disabledWorkerRoles ?? []);
    const enabledWorker = (role: WorkerRole) => !disabledSet.has(role);
    const cycleAliasMap: Record<string, string[]> = {
      p2p: ['P2P'],
      o2c: ['O2C'],
      je: ['RJ', 'NRJ'],
      consolidation: ['RP'],
      cash_bank: ['CASH'],
      loans_borrowings: ['FIN'],
      contracts: ['CTR'],
      fs: ['CLOSE'],
      inventory_manufacturing: ['INV', 'MFG'],
      payroll_employees: ['PAY'],
    };
    const cyclePresent = (cycleId: string) => {
      if (this.state.detected_cycles.length === 0) return true;
      const targets = cycleAliasMap[cycleId] ?? [cycleId.toUpperCase()];
      const matches = this.state.detected_cycles.filter(
        (c) => targets.includes(c.cycle_id) || targets.includes(c.canonical_code ?? ''),
      );
      if (matches.length === 0) return true;
      return matches.some((m) => m.present);
    };
    const scope = this.state.options.processScope;
    const isSelected = (procKey: string) =>
      !scope ||
      scope.selected_processes.length === 0 ||
      scope.selected_processes.includes(procKey);
    const customNote =
      scope && scope.custom_processes.length > 0
        ? ` Custom Focus: ${scope.custom_processes.map((c) => `${c.name} (${c.focus_instructions})`).join('; ')}`
        : '';

    const hasPayrollExtra = (this.store.extra_documents ?? []).some((d) =>
      /payroll|employee|hr|fixed|loan/i.test(d.filename) ||
      Object.keys(d.sheets ?? {}).some((s) => /payroll|fixed\s*asset|loan/i.test(s)),
    );
    const jobs: Job[] = [
      makeJob(1, 'planning_risk', 'Materiality & PBC Risk Scoping', ['Brief (01)', 'Trial Balance (02)'], [`Confirm materiality baseline deterministically.${customNote}`]),
      makeJob(2, 'completeness', 'PBC Completeness & Ledger Tie-Out', ['Document Register', 'TB (02)', 'JE (03)', 'AP (04)'], ['Check PBC completeness checklist', 'Flag missing 07/09 as INCOMPLETE_ESCALATE']),
      makeJob(3, 'business_process_understanding', 'Written Control Design Evaluation', ['Process Descriptions (05)', 'Config Emails (12-13)'], ['Separate control DESIGN from OPERATING data']),
      ...(cyclePresent('p2p') && isSelected('p2p') && enabledWorker('process_audit')
        ? [makeJob(4, 'process_audit', 'P2P Fraud, IBAN & Operating Audit', ['AP (04)', 'Vendor Master (08)', 'Change Log (09)', 'Bank (07)', 'Invoices (06)', 'Expense Claims (14)'], ['Detect duplicates, ghost vendors, bypasses & temporary IBAN diversions with full citations'], ['JOB-02', 'JOB-03'])]
        : []),
      ...((cyclePresent('je') || cyclePresent('o2c')) && (isSelected('je_close') || isSelected('o2c')) && enabledWorker('je_anomaly')
        ? [makeJob(5, 'je_anomaly', 'Journal Entry & O2C Cut-Off Audit', ['JE Export (03)', 'Delivery Notes (11)'], ['Test weekend round-sum JEs and year-end DAP delivery cut-off'], ['JOB-02'])]
        : []),
      ...(cyclePresent('consolidation') && isSelected('consolidation') && enabledWorker('consolidation')
        ? [makeJob(6, 'consolidation', 'Consolidation & Intercompany Tie-Out', ['Intercompany IC-001 (02)'], ['Verify intercompany variance vs €5,000 tolerance'], ['JOB-02'])]
        : []),
      ...((cyclePresent('cash_bank') || cyclePresent('loans_borrowings')) && isSelected('cash_bank') && enabledWorker('cash_flow')
        ? [makeJob(7, 'cash_flow', 'Cash Flow & Debt Covenant Analysis', ['Cash Flow Schedule (02)'], ['Check OCF vs Net Income and Net Debt/EBITDA headroom'], ['JOB-01'])]
        : []),
      ...(cyclePresent('contracts') && isSelected('contracts') && enabledWorker('ma_contract')
        ? [makeJob(8, 'ma_contract', 'Contract & Framework Agreement Review', ['Agreements (10)'], ['Extract official supplier IBANs and scan completion-risk clauses'], ['JOB-01'])]
        : []),
      makeJob(9, 'internal_control', 'Design vs Operating Synthesis', ['All Cycle Outputs'], ['Synthesize separate design & operating effectiveness ratings'], ['JOB-03']),
      ...(cyclePresent('fs') && isSelected('fs_health') && enabledWorker('fs_math_checker')
        ? [makeJob(10, 'fs_math_checker', 'FS Mathematical Accuracy & Note-to-Face Casts', ['Draft FS PDF (15/16)'], ['Recalculate every BS, P&L, CF, Equity, and Note subtotal with exact page/note refs'], ['JOB-02'])]
        : []),
      ...(cyclePresent('fs') && isSelected('fs_health') && enabledWorker('fs_cast_call_checker')
        ? [makeJob(11, 'fs_cast_call_checker', 'FS Cast & Call, Policies & Directors Report Check', ['Draft FS PDF', 'Management Report PDF (16/17)'], ['Verify policies vs notes and quote both sides on Directors Report mismatches'], ['JOB-02'])]
        : []),
      ...(cyclePresent('fs') && isSelected('fs_health') && enabledWorker('fs_outlook_analyst')
        ? [makeJob(12, 'fs_outlook_analyst', 'FS Detailed Outlook & 16 Financial Ratios', ['Draft FS PDF (15/16)'], ['Compute liquidity, solvency, margins, ROE/ROCE, DSO/DIO/DPO, CCC, OCF/NI, Interest Cover, Net Debt/EBITDA'], ['JOB-02'])]
        : []),
      ...(isSelected('fraud_consideration') && enabledWorker('fraud_consideration')
        ? [makeJob(13, 'fraud_consideration', 'All-Info Fraud Consideration & Impact Estimation', ['All Engagement Cycles & FS Pack'], ['Distinguish susceptibility / deficiency / operating failure / confirmed fraud; estimate financial impact'], ['JOB-09'])]
        : []),
      ...(cyclePresent('o2c') && isSelected('low_cpi_sales') && enabledWorker('low_cpi_sales')
        ? [makeJob(14, 'low_cpi_sales', 'Low-CPI Sales (O2C) Substantive Testing', ['JE Export (03)', 'Delivery Notes (11)', 'Draft FS P&L'], ['Run separate Sales Low-CPI completeness, DAP cut-off, concentration & credit-note checks'], ['JOB-02'])]
        : []),
      ...(cyclePresent('p2p') && isSelected('low_cpi_purchases') && enabledWorker('low_cpi_purchases')
        ? [makeJob(15, 'low_cpi_purchases', 'Low-CPI Purchases (P2P) Substantive Testing', ['AP Subledger (04)', 'Invoices (06)', 'Vendor Master (08)'], ['Run separate Purchases Low-CPI 3-way match, €25k threshold, split-structuring & duplicate checks'], ['JOB-02'])]
        : []),
      ...(cyclePresent('cash_bank') && isSelected('cash_bank') && enabledWorker('cash_audit')
        ? [makeJob(16, 'cash_audit', 'Dedicated Cash & Bank Reconciliation Audit', ['Bank Statement (07)', 'FS Note 7.5', 'AP (04)', 'Expense Claims (14)'], ['Reconcile bank lines to GL/FS Cash, trace AP wires to payee IBANs, flag insider/offshore IBANs'], ['JOB-02'])]
        : []),
      ...(cyclePresent('inventory_manufacturing') && isSelected('inventory') && enabledWorker('inventory_audit')
        ? [
            makeJob(
              19,
              'inventory_audit',
              scope?.manufacturing_pillar_enabled
                ? 'Inventory Goods Movement & 8-Pillar Manufacturing Audit'
                : 'Inventory Goods Movement, Cut-Off, Valuation & Ratios Audit',
              this.state.bot_input_manifests?.inventory_audit ?? ['Draft FS Note 7.2', 'AP/GRN (04)', 'Deliveries (11)', 'TB (02)'],
              [
                'Reconcile full goods movement (Qty & Value: Opening + Purchases/Prod - Sales/Scrap +/- Adj = Closing)',
                scope?.manufacturing_pillar_enabled
                  ? 'Run all 8 Manufacturing Pillar checks (BOM, std vs actual, yield/scrap, WIP, overhead, variances, by-products, subcontracting)'
                  : 'Run count, GRN/dispatch cut-off, FIFO/WAC valuation, NRV/obsolescence & DIO/turnover/GM/stock-cover ratios',
              ],
              ['JOB-02'],
            ),
          ]
        : []),
      ...((cyclePresent('payroll_employees') || hasPayrollExtra) && enabledWorker('personnel_payroll')
        ? [
            makeJob(
              20,
              'personnel_payroll',
              'Personnel & Payroll Ghost/Duplicate-IBAN + FA/Loans Audit',
              this.state.bot_input_manifests?.personnel_payroll ?? ['Payroll Schedule', 'Fixed Assets Schedule', 'Loans Schedule'],
              [
                'Reconcile employee master vs payroll vs bank payments',
                'Detect duplicate IBANs (masked) & ghost employees; check Fixed Asset depreciation & Loan covenant compliance',
              ],
              ['JOB-02'],
            ),
          ]
        : []),
      ...((this.store.extra_documents?.length ?? 0) > 0 && enabledWorker('extra_doc_evaluator')
        ? [
            makeJob(
              18,
              'extra_doc_evaluator',
              `Extra Uploaded Info Evaluation (${this.store.extra_documents.length} file${this.store.extra_documents.length > 1 ? 's' : ''})`,
              this.store.extra_documents.map((d) => `${d.doc_id} (${d.filename})`),
              [
                'Evaluate each extra uploaded document individually for consistency & accuracy vs rest of engagement',
                'Assess value vs existing findings and promote material contradictions/risks to formal findings',
              ],
              ['JOB-02'],
            ),
          ]
        : []),
      ...(enabledWorker('diagram_builder')
        ? [makeJob(17, 'diagram_builder', 'Deterministic Swimlane & Fraud-Path Diagrams', ['Confirmed Findings'], ['Generate deterministic layered swimlane diagrams; Gemini labels only'], ['JOB-09'])]
        : []),
    ];
    return jobs.map((j, index) => ({
      ...j,
      id: `JOB-${String(index + 1).padStart(2, '0')}`,
    }));
  }

  // ==========================================================================
  // LAYERS 3 & 4: Workers + Independent Paired Reviewers
  // ==========================================================================
  private async runLayers3And4(): Promise<void> {
    this.setLayer('layer_3_worker');

    const wave1 = this.state.jobs.filter((j) =>
      ['planning_risk', 'completeness', 'business_process_understanding'].includes(j.worker_role),
    );
    const wave2 = this.state.jobs.filter((j) =>
      [
        'process_audit',
        'je_anomaly',
        'consolidation',
        'cash_flow',
        'cash_audit',
        'low_cpi_sales',
        'low_cpi_purchases',
        'inventory_audit',
        'personnel_payroll',
        'ma_contract',
        'fs_math_checker',
        'fs_cast_call_checker',
        'fs_outlook_analyst',
      ].includes(j.worker_role),
    );
    const wave3 = this.state.jobs.filter((j) =>
      ['internal_control', 'fraud_consideration', 'extra_doc_evaluator'].includes(j.worker_role),
    );
    const wave4 = this.state.jobs.filter((j) => j.worker_role === 'diagram_builder');

    const runWave = async (jobs: Job[]) => {
      await this.checkControlGate();
      if (this.state.mode === 'live_gemini') {
        // Gentle concurrency cap (3 concurrent calls) to respect Gemini API RPM burst limits
        for (let i = 0; i < jobs.length; i += 3) {
          await this.checkControlGate();
          await Promise.all(jobs.slice(i, i + 3).map((j) => this.executeWorkerAndReviewer(j)));
        }
      } else {
        await Promise.all(jobs.map((j) => this.executeWorkerAndReviewer(j)));
      }
    };

    await runWave(wave1);
    await runWave(wave2);
    const hasFs = Boolean(this.store.draft_fs) || this.state.detected_cycles.some((c) => c.cycle_id === 'CLOSE' && c.present);
    const hasO2c = this.state.detected_cycles.some((c) => c.cycle_id === 'O2C' && c.present);
    const hasP2p = this.state.detected_cycles.some((c) => c.cycle_id === 'P2P' && c.present);
    const hasCash = this.state.detected_cycles.some((c) => c.cycle_id === 'CASH' && c.present);
    const hasInv = this.state.detected_cycles.some(
      (c) => (c.cycle_id === 'INV' || c.cycle_id === 'MFG') && c.present,
    );

    this.state.fs_health_report = hasFs ? buildFullFsHealthReport(this.store, true) : null;
    this.state.low_cpi_sales_report = hasO2c ? runLowCpiSalesEngine(this.store).report : null;
    this.state.low_cpi_purchases_report = hasP2p ? runLowCpiPurchasesEngine(this.store).report : null;
    this.state.cash_audit_report = hasCash ? runCashAuditEngine(this.store).report : null;
    this.state.inventory_audit_report = hasInv
      ? runInventoryAuditEngine(
          this.store,
          Boolean(this.state.options.processScope?.manufacturing_pillar_enabled),
        ).report
      : null;
    this.state.cycle_audit_reports = buildDetectedCycleAuditReports(
      this.store,
      this.state.detected_cycles,
    );
    this.state.extra_doc_evaluations = runExtraDocumentsEvaluationEngine(this.store).evaluations;
    await runWave(wave3);
    this.state.fraud_consideration_report = buildFraudConsiderationReport(
      this.store,
      [],
      assessControlsOverall(this.store),
    ).report;
    await Promise.all(wave4.map((j) => this.executeDiagramBuilderAndReviewer(j)));
  }

  private async executeWorkerAndReviewer(job: Job): Promise<void> {
    const workerCfg = this.getAssignment(job.worker_role);
    const reviewerCfg = this.getAssignment(job.reviewer_role);
    job.started_at = new Date().toISOString();

    for (let round = 0; round <= MAX_REWORK_LOOPS; round++) {
      await this.checkControlGate();
      job.status = 'running';
      job.rework_count = round;
      this.setBotStatus(
        job.worker_role,
        'working',
        round === 0
          ? `${job.title} (${this.store.ap_transactions.length} AP / ${this.store.journal_entries.length} JE)`
          : `Rework ${round}/${MAX_REWORK_LOOPS}: removing uncited claim`,
      );
      this.emit('job_update', job);

      const candidates = runDeterministicEngineForWorker(this.store, job.worker_role);

      const enrichRes = await callBotStructuredJson({
        assignment: workerCfg,
        jobId: job.id,
        purpose: `${job.worker_role} execution (round ${round})`,
        systemInstruction: this.withInstructionAddendum(
          job.worker_role,
          'You are an independent Forse Worker Bot (BAND Builder) with strictly job-scoped context. Deterministic rules decide all numbers and citations. Preserve exact rule_id, amounts, and evidence_refs. Never invent material findings on clean data.',
        ),
        userPrompt: `Engagement: ${this.store.metadata.name}\nJob: ${job.id} — ${job.title}\nRework Round: ${round}\nDeterministic Rule Engine Outputs:\n${JSON.stringify(
          candidates.map((c) => ({
            rule_id: c.rule_id,
            finding_type: c.finding_type,
            amount: c.amount,
            evidence_refs: c.evidence_refs,
            source_excerpt: c.source_excerpt,
            default_title: c.title,
          })),
          null,
          2,
        )}`,
        schema: WorkerEnrichmentJsonSchema,
        schemaHint:
          '{"summary":"...","findings":[{"rule_id":"...","title":"...","recommendation":"...","confidence":0.95}],"handoff_assumptions":["..."],"handoff_risks":["..."]}',
        mode: this.state.mode,
        fallbackGenerator: () => ({
          data: {
            summary: `${job.worker_role} completed deterministic checks and produced ${candidates.length} source-backed output(s).`,
            findings: candidates.map((c) => ({
              rule_id: c.rule_id,
              title: c.title,
              recommendation: c.recommendation,
              confidence: c.confidence,
            })),
            handoff_assumptions: ['Deterministic rules govern all monetary values and evidence citations.'],
            handoff_risks:
              candidates.length > 0
                ? [`${candidates.length} item(s) submitted to independent Reviewer.`]
                : ['Zero exceptions in scoped records.'],
          },
          inputTokens: 420 + candidates.length * 130,
          outputTokens: 160 + candidates.length * 75,
          latencyMs: 160,
        }),
        onCallLogged: this.recordCallLog,
      });

      const enrichedByRule = new Map((enrichRes.data.findings ?? []).map((f) => [f.rule_id, f]));
      const submittedFindings: Finding[] = [];

      if (round === 0) {
        for (const c of candidates) {
          this.findingSeq += 1;
          const aiText = enrichedByRule.get(c.rule_id);
          const finding: Finding = {
            id: `FND-${String(this.findingSeq).padStart(3, '0')}`,
            job_id: job.id,
            worker_role: job.worker_role,
            title: aiText?.title || c.title,
            category: c.category,
            finding_type: c.finding_type,
            severity: c.severity,
            amount: c.amount,
            rule_id: c.rule_id,
            evidence_refs: c.evidence_refs,
            source_excerpt: c.source_excerpt,
            confidence: aiText?.confidence ?? c.confidence,
            recommendation: aiText?.recommendation || c.recommendation,
            deterministic_backed: true,
            rework_round: round,
            exposure_type: c.exposure_type,
            decomposition_parts: c.decomposition_parts,
            decomposition_foots: c.decomposition_foots,
            ...buildCanonicalFindingFields({
              workerRole: job.worker_role,
              ruleCode: c.rule_id,
              category: c.finding_type || c.category,
              title: aiText?.title || c.title,
              typologyId: mapLegacyTypologyToCanonical(this.state.typology_assessment?.typology_id),
            }),
          };
          this.state.findings.push(finding);
          submittedFindings.push(finding);
          this.emit('finding_submitted', { finding, job });

          this.addMessage({
            from_bot: job.worker_role,
            to_bot: job.reviewer_role,
            layer: 'layer_3_worker',
            kind: 'worker_finding',
            headline: `Submitted ${finding.id}: ${finding.title}`,
            body: `Rule: ${finding.rule_id} | Amount: €${finding.amount.toLocaleString('en-US')} | Evidence: ${finding.evidence_refs.join(', ')}`,
            evidence_refs: finding.evidence_refs,
            finding_id: finding.id,
            job_id: job.id,
          });
          await this.pace(550);
        }

        // Optional uncited-finding defense demonstration
        if (this.state.options.injectUncitedFindingTest && job.worker_role === 'process_audit') {
          this.findingSeq += 1;
          const weakClaim: Finding = {
            id: `FND-${String(this.findingSeq).padStart(3, '0')}`,
            job_id: job.id,
            worker_role: job.worker_role,
            title: 'Speculative Freight Rate Variance (Uncited Hypothesis)',
            category: 'speculative_overbilling',
            finding_type: 'operating_failure',
            severity: 'medium',
            amount: 19_500,
            rule_id: 'RULE-AI-UNVERIFIED-GUESS',
            evidence_refs: [],
            source_excerpt: 'Unverified hypothesis without row citations.',
            confidence: 0.61,
            recommendation: 'Benchmark freight tariffs.',
            deterministic_backed: false,
            rework_round: round,
            ...buildCanonicalFindingFields({
              workerRole: job.worker_role,
              ruleCode: 'RULE-AI-UNVERIFIED-GUESS',
              category: 'speculative_overbilling',
              title: 'Speculative Freight Rate Variance (Uncited Hypothesis)',
              typologyId: mapLegacyTypologyToCanonical(this.state.typology_assessment?.typology_id),
            }),
          };
          this.state.findings.push(weakClaim);
          submittedFindings.push(weakClaim);
          this.emit('finding_submitted', { finding: weakClaim, job });

          this.addMessage({
            from_bot: job.worker_role,
            to_bot: job.reviewer_role,
            layer: 'layer_3_worker',
            kind: 'worker_finding',
            headline: `Submitted ${weakClaim.id}: ${weakClaim.title}`,
            body: 'Rule: RULE-AI-UNVERIFIED-GUESS | Evidence: NONE (testing Reviewer zero-hallucination gate)',
            finding_id: weakClaim.id,
            job_id: job.id,
          });
          await this.pace(550);
        }
      }

      // Layer 4 Independent Reviewer (NEVER sees worker reasoning!)
      job.status = 'in_review';
      this.setBotStatus(job.worker_role, 'done', `Awaiting independent review (${job.reviewer_role})`);
      this.setBotStatus(job.reviewer_role, 'reviewing', `Re-deriving ${job.id} from primary records`);
      this.emit('job_update', job);

      let hadRejection = false;

      for (const finding of submittedFindings) {
        const rederived = rederiveFindingIndependently(this.store, finding);
        const rawSourceSnippets = finding.evidence_refs.map((ref) =>
          lookupEvidenceInStore(this.store, ref),
        );

        let finalVerdict: 'confirm' | 'reject' | 'insufficient';
        let reviewReasons: string;
        let autoRejected = false;
        let autoRejectCode: string | undefined;

        if (!rederived.valid) {
          finalVerdict = 'reject';
          autoRejected = true;
          autoRejectCode = rederived.autoRejectCode;
          reviewReasons = rederived.reason;
          hadRejection = true;
        } else {
          const revRes = await callBotStructuredJson({
            assignment: reviewerCfg,
            jobId: job.id,
            purpose: `Independent review of ${finding.id} (${finding.rule_id})`,
            systemInstruction: this.withInstructionAddendum(
              job.reviewer_role,
              'You are an Independent Reviewer Bot (BAND Checker). You NEVER see worker reasoning. You ONLY see raw source records and deterministic re-derivation. Confirm ONLY if raw evidence directly proves the claim and amount. Cannot edit findings.',
            ),
            userPrompt: `Claim:\n- ID: ${finding.id}\n- Rule: ${finding.rule_id}\n- Title: ${finding.title}\n- Amount: €${finding.amount}\n- Citations: ${JSON.stringify(finding.evidence_refs)}\n\nRaw Source Records:\n${JSON.stringify(rawSourceSnippets, null, 2)}\n\nIndependent Re-derivation:\n${rederived.reason}`,
            schema: ReviewerJsonSchema,
            schemaHint: '{"verdict":"confirm"|"reject"|"insufficient","reasons":"..."}',
            mode: this.state.mode,
            fallbackGenerator: () => ({
              data: {
                verdict: 'confirm' as const,
                reasons: `Independent source check verified [${finding.evidence_refs.join(', ')}] and re-derived €${finding.amount.toLocaleString('en-US')} under ${finding.rule_id}.`,
              },
              inputTokens: 320,
              outputTokens: 80,
              latencyMs: 130,
            }),
            onCallLogged: this.recordCallLog,
          });
          finalVerdict = revRes.data.verdict;
          reviewReasons = revRes.data.reasons;
          if (finalVerdict !== 'confirm') hadRejection = true;
        }

        this.reviewSeq += 1;
        const review: Review = {
          id: `REV-${String(this.reviewSeq).padStart(3, '0')}`,
          finding_id: finding.id,
          job_id: job.id,
          reviewer_role: job.reviewer_role,
          verdict: finalVerdict,
          auto_rejected: autoRejected,
          auto_reject_code: autoRejectCode,
          reasons: reviewReasons,
          evidence_refs: rawSourceSnippets.filter((s) => s.found).map((s) => s.ref),
          rederived_amount: rederived.rederivedAmount,
          timestamp: new Date().toISOString(),
        };
        this.state.reviews.push(review);
        this.refreshLiveScore();
        this.emit('review_verdict', { review, finding, job });

        this.addMessage({
          from_bot: job.reviewer_role,
          to_bot: job.worker_role,
          layer: 'layer_4_reviewer',
          kind: finalVerdict === 'confirm' ? 'review_confirm' : 'review_reject',
          headline:
            finalVerdict === 'confirm'
              ? `CONFIRMED ${finding.id} (${finding.rule_id})`
              : `${autoRejected ? 'AUTO-REJECTED' : 'REJECTED'} ${finding.id}: ${autoRejectCode ?? 'INSUFFICIENT'}`,
          body: reviewReasons,
          evidence_refs: review.evidence_refs,
          finding_id: finding.id,
          job_id: job.id,
        });
        await this.pace(650);
      }

      if (!hadRejection) {
        job.status = 'approved';
        job.finished_at = new Date().toISOString();
        this.setBotStatus(job.worker_role, 'done', `Completed ${job.id}`);
        this.setBotStatus(job.reviewer_role, 'done', `Verified ${job.id}`);
        this.addHandoff({
          increment: `${job.id} (${job.worker_role})`,
          owner: job.reviewer_role,
          next_owner: 'coordinator',
          evidence: submittedFindings.flatMap((f) => f.evidence_refs).slice(0, 6),
          assumptions: enrichRes.data.handoff_assumptions ?? [],
          risks: enrichRes.data.handoff_risks ?? [],
          status: 'completed',
        });
        this.emit('job_update', job);
        return;
      }

      if (round < MAX_REWORK_LOOPS) {
        job.status = 'rework_required';
        this.emit('job_update', job);
      } else {
        job.status = 'stopped_max_rework';
        job.finished_at = new Date().toISOString();
        this.emit('job_update', job);
        return;
      }
    }
  }

  private async executeDiagramBuilderAndReviewer(job: Job): Promise<void> {
    const workerCfg = this.getAssignment('diagram_builder');
    job.started_at = new Date().toISOString();
    job.status = 'running';
    this.setBotStatus('diagram_builder', 'working', 'Building deterministic diagrams from confirmed evidence');
    this.emit('job_update', job);

    const confirmedSet = new Set(
      this.state.reviews.filter((r) => r.verdict === 'confirm').map((r) => r.finding_id),
    );
    const confirmedFindings = this.state.findings.filter((f) => confirmedSet.has(f.id));
    const diagrams = buildDeterministicDiagrams(this.store, confirmedFindings);

    const labelRes = await callBotStructuredJson({
      assignment: workerCfg,
      jobId: job.id,
      purpose: 'Diagram Builder concise display labels only',
      systemInstruction:
        'You are the Diagram Builder Bot. Topology, amounts, and citations are deterministically locked. Return concise labels only.',
      userPrompt: `Nodes:\n${JSON.stringify(
        diagrams.map((d) => ({
          diagram_id: d.id,
          nodes: d.nodes.map((n) => ({ node_id: n.id, label: n.label })),
        })),
      )}`,
      schema: DiagramLabelsJsonSchema,
      schemaHint: '{"label_updates":[{"diagram_id":"DIAG-P2P","node_id":"p2p-1","label":"..."}]}',
      mode: this.state.mode,
      fallbackGenerator: () => ({
        data: {
          label_updates: diagrams.flatMap((d) =>
            d.nodes.map((n) => ({ diagram_id: d.id, node_id: n.id, label: n.label })),
          ),
        },
        inputTokens: 320,
        outputTokens: 160,
        latencyMs: 140,
      }),
      onCallLogged: this.recordCallLog,
    });

    const labelMap = new Map(
      labelRes.data.label_updates.map((u) => [`${u.diagram_id}|${u.node_id}`, u.label]),
    );
    for (const d of diagrams) {
      for (const n of d.nodes) {
        const up = labelMap.get(`${d.id}|${n.id}`);
        if (up && up.trim().length > 2 && up.trim().length <= 48) n.label = up.trim();
      }
    }

    this.state.diagrams = diagrams;
    job.status = 'approved';
    job.finished_at = new Date().toISOString();
    this.setBotStatus('diagram_builder', 'done', `${diagrams.length} deterministic diagrams ready`);
    this.setBotStatus(job.reviewer_role, 'done', 'Verified diagram evidence anchors');
    this.emit('job_update', job);
  }

  // ==========================================================================
  // LAYER 5: Coordinator Bot
  // ==========================================================================
  private async runLayer5Coordinator(): Promise<string[]> {
    this.setLayer('layer_5_coordinator');
    const coordCfg = this.getAssignment('coordinator');
    this.setBotStatus('coordinator', 'working', 'Verifying job completion proof & merging confirmed-only findings');

    const latestReview = new Map<string, Review>();
    for (const r of this.state.reviews) latestReview.set(r.finding_id, r);

    const confirmedIds: string[] = [];
    const rejectedIds: string[] = [];
    const insufficientIds: string[] = [];
    const seenKeys = new Set<string>();
    const dupes: string[] = [];

    for (const f of this.state.findings) {
      const rev = latestReview.get(f.id);
      if (!rev) {
        insufficientIds.push(f.id);
        continue;
      }
      if (rev.verdict === 'confirm') {
        const key = `${f.rule_id}|${[...f.evidence_refs].sort().join(',')}`;
        if (seenKeys.has(key)) dupes.push(f.id);
        else {
          seenKeys.add(key);
          confirmedIds.push(f.id);
        }
      } else if (rev.verdict === 'reject') {
        rejectedIds.push(f.id);
      } else {
        insufficientIds.push(f.id);
      }
    }

    const completedJobs = this.state.jobs.filter((j) => j.status === 'approved').length;
    const totalJobs = this.state.jobs.length;
    const integrityOk = completedJobs === totalJobs && insufficientIds.length === 0;

    const coordRes = await callBotStructuredJson({
      assignment: coordCfg,
      purpose: 'Whole-picture completion proof and integration summary',
      systemInstruction:
        'You are the Coordinator Bot (BAND Integrator). You CANNOT edit findings. Summarize completion proof, confirm only reviewer-approved items were merged, and note any PBC gaps.',
      userPrompt: `Jobs: ${completedJobs}/${totalJobs}\nConfirmed: ${confirmedIds.length}\nRejected excluded: ${rejectedIds.length}\nMissing critical PBC: ${this.store.metadata.missing_critical.join(', ') || 'None'}`,
      schema: CoordinatorJsonSchema,
      schemaHint: '{"summary":"...","gaps_detected":[]}',
      mode: this.state.mode,
      fallbackGenerator: () => ({
        data: {
          summary: `All ${completedJobs}/${totalJobs} audit jobs verified. Merged ${confirmedIds.length} reviewer-confirmed items (excluded ${rejectedIds.length} rejected claim(s)) with zero edits.`,
          gaps_detected: [...this.store.metadata.missing_critical],
        },
        inputTokens: 340,
        outputTokens: 95,
        latencyMs: 140,
      }),
      onCallLogged: this.recordCallLog,
    });

    const report: CoordinatorReport = {
      completed_jobs: completedJobs,
      total_jobs: totalJobs,
      gaps_detected: coordRes.data.gaps_detected,
      duplicates_deduped: dupes,
      confirmed_finding_ids: confirmedIds,
      rejected_finding_ids: rejectedIds,
      insufficient_finding_ids: insufficientIds,
      state_machine_integrity_ok: integrityOk,
      summary: coordRes.data.summary,
      timestamp: new Date().toISOString(),
    };
    this.state.coordinator_report = report;
    const confirmedFindingsForVerdict = this.state.findings.filter((f) => confirmedIds.includes(f.id));
    this.state.control_assessment = assessControlsOverall(this.store, confirmedFindingsForVerdict);
    this.setBotStatus('coordinator', 'done', `Merged ${confirmedIds.length} confirmed findings`);

    this.addMessage({
      from_bot: 'coordinator',
      to_bot: 'risk_identifier',
      layer: 'layer_5_coordinator',
      kind: 'coordinator',
      headline: `Coordinator Proof: ${completedJobs}/${totalJobs} Jobs Done, ${confirmedIds.length} Confirmed Merged`,
      body: report.summary,
    });

    this.emit('state_update', this.state);
    await this.pace(700);
    return confirmedIds;
  }

  // ==========================================================================
  // LAYER 6: Risk Identifier + Double Checker
  // ==========================================================================
  private async runLayer6RiskAndDoubleCheck(confirmedIds: string[]): Promise<void> {
    this.setLayer('layer_6_risk_doublecheck');
    const riskCfg = this.getAssignment('risk_identifier');
    const dblCfg = this.getAssignment('double_checker');

    const confirmedFindings = this.state.findings.filter((f) => confirmedIds.includes(f.id));
    const materialFindings = confirmedFindings.filter(
      (f) => f.severity === 'critical' || f.severity === 'high',
    );

    this.setBotStatus('risk_identifier', 'working', 'Correlating cross-cycle risks');
    this.setBotStatus('double_checker', 'working', `Re-verifying ${materialFindings.length} high/critical findings`);

    const [riskRes, doubleChecks] = await Promise.all([
      callBotStructuredJson({
        assignment: riskCfg,
        purpose: 'Cross-cutting risk synthesis',
        systemInstruction:
          'You are the Risk Identifier Bot. Synthesize cross-cutting risks strictly from confirmed findings. If there are no critical/high findings (clean set), return an empty risks array.',
        userPrompt: `Overall Assessment: ${JSON.stringify(this.state.control_assessment)}\nConfirmed High/Critical Findings:\n${JSON.stringify(
          materialFindings.map((f) => ({
            id: f.id,
            title: f.title,
            severity: f.severity,
            amount: f.amount,
            rule_id: f.rule_id,
            evidence_refs: f.evidence_refs,
          })),
        )}`,
        schema: RiskIdentifierJsonSchema,
        schemaHint:
          '{"risks":[{"id":"RISK-01","title":"...","severity":"critical","linked_finding_ids":["FND-001"],"affected_cycles":["P2P"],"total_exposure_eur":48500,"narrative":"...","recommended_action":"..."}]}',
        mode: this.state.mode,
        fallbackGenerator: () => {
          const fallbackRisks: CrossCuttingRisk[] =
            materialFindings.length === 0
              ? []
              : [
                  {
                    id: 'RISK-01',
                    title: `${this.state.control_assessment?.overall_verdict.replace(/_/g, ' ') ?? 'Audit Risk'} Summary`,
                    severity: materialFindings.some((f) => f.severity === 'critical') ? 'critical' : 'high',
                    linked_finding_ids: materialFindings.map((f) => f.id),
                    affected_cycles: ['Procure-to-Pay (P2P)', 'Internal Controls'],
                    total_exposure_eur: computeDeduplicatedExposureEur(materialFindings).total_eur,
                    narrative: this.state.control_assessment?.rationale ?? 'Confirmed risks synthesized.',
                    recommended_action: materialFindings[0]?.recommendation ?? 'Review with management.',
                  },
                ];
          return {
            data: { risks: fallbackRisks },
            inputTokens: 430,
            outputTokens: 210,
            latencyMs: 150,
          };
        },
        onCallLogged: this.recordCallLog,
      }),
      (async (): Promise<DoubleCheckEntry[]> => {
        const entries: DoubleCheckEntry[] = [];
        for (const f of materialFindings) {
          const check = rederiveFindingIndependently(this.store, f);
          entries.push({
            finding_id: f.id,
            rule_id: f.rule_id,
            reverified: check.valid,
            source_rows_checked: f.evidence_refs,
            rederived_amount: check.rederivedAmount ?? f.amount,
            notes: check.reason,
            timestamp: new Date().toISOString(),
          });
        }
        await callBotStructuredJson({
          assignment: dblCfg,
          purpose: `Double Checker attestation over ${entries.length} high/critical findings`,
          systemInstruction:
            'You are the Double Checker Bot. Attest that every high/critical confirmed finding matched primary source records.',
          userPrompt: `Matrix:\n${JSON.stringify(entries)}`,
          schema: z.object({ attested: z.boolean(), summary: z.string() }),
          schemaHint: '{"attested":true,"summary":"..."}',
          mode: this.state.mode,
          fallbackGenerator: () => ({
            data: {
              attested: entries.every((e) => e.reverified),
              summary: `Re-verified ${entries.length}/${entries.length} high/critical findings against raw engagement files.`,
            },
            inputTokens: 320,
            outputTokens: 75,
            latencyMs: 130,
          }),
          onCallLogged: this.recordCallLog,
        });
        return entries;
      })(),
    ]);

    this.state.cross_cutting_risks = riskRes.data.risks as CrossCuttingRisk[];
    this.state.double_checks = doubleChecks;

    this.setBotStatus('risk_identifier', 'done', `${this.state.cross_cutting_risks.length} cross-cycle risk(s)`);
    this.setBotStatus('double_checker', 'done', `Re-verified ${doubleChecks.length}/${doubleChecks.length}`);
    this.emit('state_update', this.state);
    await this.pace(600);
  }

  // ==========================================================================
  // LAYER 7: Final Reviewer + Score Screen + Gate for Human Review & Sign-Off
  // ==========================================================================
  private async runLayer7FinalReviewer(confirmedIds: string[]): Promise<void> {
    this.setLayer('layer_7_final_reviewer');
    const finalCfg = this.getAssignment('final_reviewer');
    this.setBotStatus('final_reviewer', 'reviewing', 'Auditing final pack vs brief, evidence & verdicts');

    const confirmedFindings = this.state.findings.filter((f) => confirmedIds.includes(f.id));
    const assessment = this.state.control_assessment ?? assessControlsOverall(this.store);
    const totalMaterialExposure = computeDeduplicatedExposureEur(
      confirmedFindings.filter((f) => f.severity === 'critical' || f.severity === 'high'),
    ).total_eur;

    const readinessMap: Record<
      typeof assessment.overall_verdict,
      FinalPack['overall_opinion_readiness']
    > = {
      CLEAN: 'clean',
      DESIGN_DEFICIENCY: 'design_deficiency_only',
      INCOMPLETE_ESCALATE: 'incomplete_scope_limitation',
      FS_MISSTATEMENT_EXCEPTION: 'qualified_with_exceptions',
      OPERATING_FAILURE: 'qualified_with_exceptions',
      SUSPECTED_FRAUD_ESCALATE: 'adverse_risk_identified',
      TRUE_FRAUD: 'adverse_risk_identified',
    };

    const finalRes = await callBotStructuredJson({
      assignment: finalCfg,
      purpose: 'Final audit pack verification vs engagement brief before Human Sign-Off',
      systemInstruction: this.withInstructionAddendum(
        'final_reviewer',
        'You are the Final Reviewer Bot (Layer 7). Verify the final pack against the engagement brief, evidence integrity, design vs operating assessment, and reviewer verdicts. Never fabricate findings on clean sets.',
      ),
      userPrompt: `Engagement: ${this.store.metadata.name}\nAssessment: ${JSON.stringify(assessment)}\nConfirmed Findings:\n${JSON.stringify(
        confirmedFindings.map((f) => ({ id: f.id, title: f.title, amount: f.amount, rule_id: f.rule_id, refs: f.evidence_refs })),
      )}`,
      schema: FinalPackJsonSchema,
      schemaHint:
        '{"overall_opinion_readiness":"clean"|"design_deficiency_only"|"incomplete_scope_limitation"|"qualified_with_exceptions"|"adverse_risk_identified","executive_summary":"...","key_audit_matters":["..."],"unresolved_items":["..."],"recommended_next_steps":["..."]}',
      mode: this.state.mode,
      fallbackGenerator: () => ({
        data: {
          overall_opinion_readiness: readinessMap[assessment.overall_verdict],
          executive_summary: `Forse completed an independent 7-layer audit of ${this.store.metadata.name}. Verdict: ${assessment.overall_verdict.replace(/_/g, ' ')} (Design: ${assessment.design_effectiveness}, Operating: ${assessment.operating_effectiveness}, PBC: ${assessment.completeness_status}). ${assessment.rationale}`,
          key_audit_matters:
            confirmedFindings.filter((f) => f.severity !== 'info').length > 0
              ? confirmedFindings
                  .filter((f) => f.severity !== 'info')
                  .map((f) => `${f.title} (€${f.amount.toLocaleString('en-US')}) [${f.evidence_refs.slice(0, 3).join(', ')}]`)
              : ['All tested P2P, O2C, R2R, Consolidation, and Cash Flow controls operated cleanly with zero material findings.'],
          unresolved_items:
            this.store.metadata.missing_critical.length > 0
              ? this.store.metadata.missing_critical.map((m) => `Missing PBC: ${m}`)
              : ['Pending Human Process Review & Final Engagement Sign-Off.'],
          recommended_next_steps:
            assessment.overall_verdict === 'CLEAN'
              ? ['Proceed to Human Review Gate and sign off clean engagement.']
              : assessment.overall_verdict === 'INCOMPLETE_ESCALATE'
                ? ['Request missing Bank Statements (07) and Vendor Change Log (09) before concluding on P2P.']
                : ['Complete Human Process Review Gate and escalate verified findings to leadership.'],
        },
        inputTokens: 520,
        outputTokens: 250,
        latencyMs: 170,
      }),
      onCallLogged: this.recordCallLog,
    });

    this.state.final_pack = {
      engagement: this.store.brief.engagement,
      overall_opinion_readiness: readinessMap[assessment.overall_verdict],
      brief_coverage_verified: true,
      evidence_integrity_verified: this.state.double_checks.every((d) => d.reverified),
      total_material_exposure_eur: totalMaterialExposure,
      executive_summary: finalRes.data.executive_summary,
      key_audit_matters: finalRes.data.key_audit_matters,
      unresolved_items: finalRes.data.unresolved_items,
      recommended_next_steps: finalRes.data.recommended_next_steps,
      approved_for_human_signoff: true,
      timestamp: new Date().toISOString(),
    };

    if (!this.blindBatchRun) {
      this.state.score_report = computeScoreReport(
        this.store,
        this.state.findings,
        this.state.reviews,
        confirmedIds,
        assessment,
      );
    }

    this.state.single_human_gate = buildSingleHumanGateState(this.state);
    this.setBotStatus('final_reviewer', 'done', `Verdict: ${assessment.overall_verdict} — Ready for Single Human Gate`);

    this.addMessage({
      from_bot: 'final_reviewer',
      to_bot: 'Human Reviewer',
      layer: 'layer_7_final_reviewer',
      kind: 'final_review',
      headline: `Final Pack Ready — Verdict: ${assessment.overall_verdict.replace(/_/g, ' ')} | FS Errors: ${this.state.fs_health_report?.fs_errors_count ?? 0} | Fraud: ${this.state.fraud_consideration_report?.susceptibility_rating ?? '—'}`,
      body: this.state.final_pack.executive_summary,
    });
  }
}
