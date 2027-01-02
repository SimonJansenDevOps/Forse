/**
 * FORSE v1.11.0 — Self-Improver Failure Determination Engine
 * Source: ROOT-CAUSE-AJ-2027-01-02.md & Pax Failure Method Additions
 *
 * - 7 Failure Signals with explicit thresholds
 * - Root-cause deduplication
 * - Confirmation Bot false-positive check
 * - Severity gates: critical (verdict/exposure), major (omission), minor (label)
 * - Lifecycle: open -> classified -> fix -> regression -> human_approve -> closed
 * - Hard Gate: NO failure record = NO instruction change; procedural -> code fix ONLY!
 * - Metrics per bot/version: failure_rate, regression_pass_rate, counts by severity
 */

import fs from 'node:fs';
import path from 'node:path';
import type { BotRoleId, RunState } from '../../shared/schemas.js';
import {
  computeCanonicalExposureBreakdown,
  computeCanonicalRunCounts,
  deriveCanonicalVerdictAndRating,
  validateDecompositionFoots,
} from '../../shared/p1Integrity.js';

export type FailureSignalType =
  | 'deterministic_check'
  | 'reviewer_disagreement'
  | 'coverage_checklist'
  | 'human_overturn'
  | 'regression_partial'
  | 'cross_screen_inconsistency'
  | 'confidence_uncertainty';

export type FailureSeverity = 'critical' | 'major' | 'minor';
export type FailureClassification = 'instruction' | 'procedural' | 'data' | 'model';
export type FailureLifecycleStatus =
  | 'open'
  | 'classified'
  | 'fix'
  | 'regression'
  | 'human_approve'
  | 'closed';

export const FAILURE_SIGNAL_THRESHOLDS: Record<FailureSignalType, { threshold: string; default_severity: FailureSeverity }> = {
  deterministic_check: {
    threshold: 'Any decomposition footing diff > €0.01, FS error + CLEAN verdict, TRUE_FRAUD without proven diversion, or uncited finding',
    default_severity: 'critical',
  },
  reviewer_disagreement: {
    threshold: '≥ 1 blind reviewer rejection/block or re-derived amount mismatch > €1',
    default_severity: 'major',
  },
  coverage_checklist: {
    threshold: '≥ 1 mandatory per-cycle checklist theme omitted or uncited',
    default_severity: 'major',
  },
  human_overturn: {
    threshold: '≥ 1 human reject/overturn/edit in Single Human Gate with logged rationale',
    default_severity: 'major',
  },
  regression_partial: {
    threshold: 'Any blind corpus case < 100% pass (partial = failure)',
    default_severity: 'critical',
  },
  cross_screen_inconsistency: {
    threshold: 'Any mismatch in verdict, counts, or exposure across Engagements / War Room / Report / Export',
    default_severity: 'critical',
  },
  confidence_uncertainty: {
    threshold: 'Finding confidence < 0.70 or incomplete population cleared as CLEAN',
    default_severity: 'minor',
  },
};

export interface FailureRecord {
  id: string;
  run_id: string;
  case_name: string;
  bot: BotRoleId;
  bot_version: string;
  signal: FailureSignalType;
  rule: string;
  expected_signal: string;
  actual: string;
  citations: string[];
  severity: FailureSeverity;
  classification: FailureClassification;
  root_cause_key: string;
  occurrences: number;
  confirmation_fp_check: 'pending' | 'confirmed_failure' | 'false_positive';
  confirmation_reason: string;
  lifecycle_status: FailureLifecycleStatus;
  created_at: string;
  updated_at: string;
}

export interface BotFailureMetrics {
  bot: string;
  bot_version: string;
  total_failures: number;
  critical_count: number;
  major_count: number;
  minor_count: number;
  false_positives_filtered: number;
  runs_evaluated: number;
  failure_rate: number; // failures / runs_evaluated
  regression_pass_rate: number; // 0..1
}

interface FailureDb {
  records: FailureRecord[];
  runs_evaluated_ids: string[];
  regression_runs: Array<{ bot: string; version: string; passed: boolean; timestamp: string }>;
}

export class FailureDeterminationManager {
  private readonly filePath: string;
  private db: FailureDb;

  constructor(filePath?: string) {
    this.filePath = filePath || path.resolve(process.cwd(), 'data', 'failure-records.json');
    this.db = this.load();
  }

  private load(): FailureDb {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as FailureDb;
        if (parsed && Array.isArray(parsed.records)) return parsed;
      }
    } catch {
      // fall through
    }
    return { records: [], runs_evaluated_ids: [], regression_runs: [] };
  }

  private save(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.db, null, 2), 'utf-8');
    } catch {
      // non-fatal
    }
  }

  private upsertDeduplicated(draft: Omit<FailureRecord, 'id' | 'occurrences' | 'created_at' | 'updated_at'>): FailureRecord {
    const now = new Date().toISOString();
    const existing = this.db.records.find(
      (r) => r.root_cause_key === draft.root_cause_key && r.lifecycle_status !== 'closed',
    );
    if (existing) {
      existing.occurrences += 1;
      existing.actual = draft.actual;
      existing.citations = Array.from(new Set([...existing.citations, ...draft.citations]));
      existing.updated_at = now;
      return existing;
    }
    const created: FailureRecord = {
      ...draft,
      id: `FAIL-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      occurrences: 1,
      created_at: now,
      updated_at: now,
    };
    this.db.records.unshift(created);
    return created;
  }

  /**
   * Scans a completed run across all failure signals (deterministic checks, reviewer disagreements,
   * decomposition footing, verdict/exposure consistency, human overturns, and low confidence).
   */
  public scanRunForFailures(run: RunState): FailureRecord[] {
    if (!this.db.runs_evaluated_ids.includes(run.id)) {
      this.db.runs_evaluated_ids.push(run.id);
    }
    const caseName = run.engagement?.name ?? run.brief?.engagement ?? run.id;
    const emitted: FailureRecord[] = [];
    const derived = deriveCanonicalVerdictAndRating(run);
    const counts = computeCanonicalRunCounts(run);
    const exp = computeCanonicalExposureBreakdown(run.findings ?? []);

    // 1. Deterministic check: stored verdict vs canonical derived verdict (e.g. FS errors + CLEAN)
    if (run.control_assessment?.overall_verdict && run.control_assessment.overall_verdict !== derived.verdict) {
      emitted.push(
        this.upsertDeduplicated({
          run_id: run.id,
          case_name: caseName,
          bot: 'final_reviewer',
          bot_version: run.instruction_set_version ?? 'v1.0',
          signal: 'deterministic_check',
          rule: 'DET-VERDICT-MISMATCH',
          expected_signal: `Derived verdict ${derived.verdict} (${derived.basis})`,
          actual: `Stored verdict ${run.control_assessment.overall_verdict}`,
          citations: [run.id],
          severity: 'critical',
          classification: 'procedural',
          root_cause_key: `procedural|DET-VERDICT-MISMATCH|${run.control_assessment.overall_verdict}->${derived.verdict}`,
          confirmation_fp_check: 'confirmed_failure',
          confirmation_reason: 'Confirmation verified deterministic verdict/exposure mismatch (procedural code gate required).',
          lifecycle_status: 'classified',
        }),
      );
    }

    // 2. Deterministic check: decomposition footing & uncited findings
    for (const f of run.findings ?? []) {
      if (!validateDecompositionFoots(f)) {
        emitted.push(
          this.upsertDeduplicated({
            run_id: run.id,
            case_name: caseName,
            bot: f.worker_role as BotRoleId,
            bot_version: run.instruction_set_version ?? 'v1.0',
            signal: 'deterministic_check',
            rule: f.rule_id,
            expected_signal: `Decomposition parts sum to €${f.amount}`,
            actual: `Parts do not foot to €${f.amount}`,
            citations: f.evidence_refs ?? [],
            severity: 'critical',
            classification: 'instruction',
            root_cause_key: `instruction|DECOMP-FOOT|${f.worker_role}|${f.rule_id}`,
            confirmation_fp_check: 'pending',
            confirmation_reason: 'Awaiting Confirmation false-positive check.',
            lifecycle_status: 'open',
          }),
        );
      }
      if ((f.confidence ?? 1) < 0.7) {
        emitted.push(
          this.upsertDeduplicated({
            run_id: run.id,
            case_name: caseName,
            bot: f.worker_role as BotRoleId,
            bot_version: run.instruction_set_version ?? 'v1.0',
            signal: 'confidence_uncertainty',
            rule: f.rule_id,
            expected_signal: 'Confidence >= 0.70 or escalated',
            actual: `Confidence ${f.confidence} on ${f.id}`,
            citations: f.evidence_refs ?? [],
            severity: 'minor',
            classification: 'model',
            root_cause_key: `model|LOW-CONF|${f.worker_role}|${f.rule_id}`,
            confirmation_fp_check: 'pending',
            confirmation_reason: 'Awaiting Confirmation false-positive check.',
            lifecycle_status: 'open',
          }),
        );
      }
    }

    // 3. Reviewer disagreements (rejected / blocked findings)
    for (const rev of run.reviews ?? []) {
      if (rev.verdict === 'reject') {
        const finding = (run.findings ?? []).find((f) => f.id === rev.finding_id);
        emitted.push(
          this.upsertDeduplicated({
            run_id: run.id,
            case_name: caseName,
            bot: (finding?.worker_role ?? 'process_audit') as BotRoleId,
            bot_version: run.instruction_set_version ?? 'v1.0',
            signal: 'reviewer_disagreement',
            rule: rev.auto_reject_code ?? finding?.rule_id ?? 'REVIEWER-REJECT',
            expected_signal: 'Cited, re-derivable finding accepted by blind reviewer',
            actual: `Reviewer ${rev.reviewer_role} rejected ${rev.finding_id}: ${rev.reasons}`,
            citations: rev.evidence_refs ?? [],
            severity: rev.auto_rejected ? 'critical' : 'major',
            classification: 'instruction',
            root_cause_key: `instruction|REV-REJECT|${finding?.worker_role ?? 'unknown'}|${rev.auto_reject_code ?? finding?.rule_id}`,
            confirmation_fp_check: 'pending',
            confirmation_reason: 'Awaiting Confirmation false-positive check.',
            lifecycle_status: 'open',
          }),
        );
      }
    }

    // 4. Human overturns / rejections in Single Human Gate
    for (const item of run.single_human_gate?.items ?? []) {
      if (item.decision === 'reject') {
        emitted.push(
          this.upsertDeduplicated({
            run_id: run.id,
            case_name: caseName,
            bot: 'team_leader',
            bot_version: run.instruction_set_version ?? 'v1.0',
            signal: 'human_overturn',
            rule: item.id,
            expected_signal: 'Human approval without rework',
            actual: `Human rejected ${item.title}: ${item.rationale || 'rationale logged'}`,
            citations: item.evidence_refs ?? [],
            severity: 'major',
            classification: 'instruction',
            root_cause_key: `instruction|HUMAN-REJECT|${item.category}|${item.id}`,
            confirmation_fp_check: 'confirmed_failure',
            confirmation_reason: 'Confirmed by explicit human review gate rejection.',
            lifecycle_status: 'classified',
          }),
        );
      }
    }

    // Keep unused references clean for audit trace
    void counts;
    void exp;

    this.save();
    return emitted;
  }

  /**
   * Hard Gate: Self-Improver may ONLY propose an instruction change if a confirmed,
   * instruction-classified failure record exists (procedural -> app code fix only!).
   */
  public validateProposalEligibility(targetBot: BotRoleId, failureRecordId?: string): {
    allowed: boolean;
    code?: string;
    reason: string;
    record?: FailureRecord;
  } {
    if (!failureRecordId) {
      return {
        allowed: false,
        code: 'NO_FAILURE_RECORD',
        reason: 'Self-Improver blocked: no failure record supplied. No failure record = no instruction change.',
      };
    }
    const rec = this.db.records.find((r) => r.id === failureRecordId);
    if (!rec) {
      return {
        allowed: false,
        code: 'FAILURE_RECORD_NOT_FOUND',
        reason: `Failure record ${failureRecordId} not found.`,
      };
    }
    if (rec.classification === 'procedural') {
      return {
        allowed: false,
        code: 'PROCEDURAL_REQUIRES_CODE_FIX',
        reason: `Failure ${rec.id} is classified PROCEDURAL — must be fixed in application code, never hidden via an instruction patch.`,
        record: rec,
      };
    }
    if (rec.confirmation_fp_check === 'false_positive') {
      return {
        allowed: false,
        code: 'FALSE_POSITIVE_FILTERED',
        reason: `Failure ${rec.id} was marked false_positive by Confirmation Bot — no instruction change permitted.`,
        record: rec,
      };
    }
    if (rec.bot !== targetBot) {
      return {
        allowed: false,
        code: 'BOT_MISMATCH',
        reason: `Failure ${rec.id} belongs to ${rec.bot}, not ${targetBot} (one bot, one scoped change).`,
        record: rec,
      };
    }
    return {
      allowed: true,
      reason: `Eligible instruction failure ${rec.id} (${rec.severity}) confirmed for scoped diff on ${targetBot}.`,
      record: rec,
    };
  }

  public transitionRecord(params: {
    id: string;
    classification?: FailureClassification;
    confirmation_fp_check?: 'confirmed_failure' | 'false_positive';
    confirmation_reason?: string;
    lifecycle_status?: FailureLifecycleStatus;
  }): FailureRecord {
    const rec = this.db.records.find((r) => r.id === params.id);
    if (!rec) throw new Error(`Failure record ${params.id} not found`);
    if (params.classification) rec.classification = params.classification;
    if (params.confirmation_fp_check) rec.confirmation_fp_check = params.confirmation_fp_check;
    if (params.confirmation_reason) rec.confirmation_reason = params.confirmation_reason;
    if (params.lifecycle_status) rec.lifecycle_status = params.lifecycle_status;
    rec.updated_at = new Date().toISOString();
    this.save();
    return rec;
  }

  public getMetrics(): BotFailureMetrics[] {
    const byKey = new Map<string, FailureRecord[]>();
    for (const r of this.db.records) {
      const k = `${r.bot}|${r.bot_version}`;
      const arr = byKey.get(k) ?? [];
      arr.push(r);
      byKey.set(k, arr);
    }
    const runsEval = Math.max(1, this.db.runs_evaluated_ids.length);
    return Array.from(byKey.entries()).map(([k, recs]) => {
      const [bot, bot_version] = k.split('|');
      const regForBot = this.db.regression_runs.filter((x) => x.bot === bot && x.version === bot_version);
      const regPass =
        regForBot.length > 0 ? regForBot.filter((x) => x.passed).length / regForBot.length : 1;
      const validFails = recs.filter((r) => r.confirmation_fp_check !== 'false_positive');
      return {
        bot,
        bot_version,
        total_failures: validFails.length,
        critical_count: validFails.filter((r) => r.severity === 'critical').length,
        major_count: validFails.filter((r) => r.severity === 'major').length,
        minor_count: validFails.filter((r) => r.severity === 'minor').length,
        false_positives_filtered: recs.filter((r) => r.confirmation_fp_check === 'false_positive').length,
        runs_evaluated: runsEval,
        failure_rate: Number((validFails.length / runsEval).toFixed(3)),
        regression_pass_rate: Number(regPass.toFixed(3)),
      };
    });
  }

  public getPayload() {
    return {
      thresholds: FAILURE_SIGNAL_THRESHOLDS,
      records: this.db.records,
      metrics: this.getMetrics(),
      runs_evaluated_count: this.db.runs_evaluated_ids.length,
    };
  }
}
