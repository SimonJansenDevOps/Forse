/**
 * FORSE v1.12.0 — Self-Improver Consistency Checker & 1-Click Rollback Engine
 *
 * Rules:
 * 1. Auto-correct ONLY provable deterministic mismatches:
 *    - Label vs derived verdict (control_assessment.overall_verdict / fraud rating)
 *    - Arithmetic / decomposition footing (finding.amount vs sum of decomposition_parts; totalTokens vs in+out)
 *    - Status / count mismatch across list / War Room / report / export (e.g. fs_errors_count, duplicate confirmed IDs)
 *    - Run identity mismatch flag (missing/inconsistent engagement_id, run_id, version, timestamp, mode)
 * 2. Every auto-correction logs before/after, rule, run_id, timestamp, failure_record_id, and supports 1-click rollback.
 * 3. Judgement / classification / exposure-type disputes NEVER auto-correct — they escalate unchanged to Human Review Gate.
 * 4. Every issue generates a deduplicated FailureRecord via FailureDeterminationManager; never self-activates instructions.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { RunState } from '../../shared/schemas.js';
import {
  computeCanonicalRunCounts,
  deriveCanonicalVerdictAndRating,
  extractPinnedRunIdentity,
} from '../../shared/p1Integrity.js';
import type { FailureDeterminationManager } from './failureDetermination.js';

export type ConsistencyRuleId =
  | 'CONS-LABEL-VS-DERIVED-VERDICT'
  | 'CONS-ARITHMETIC-DECOMP-FOOTING'
  | 'CONS-ARITHMETIC-TOKEN-SUM'
  | 'CONS-COUNT-FS-ERRORS-SYNC'
  | 'CONS-RUN-IDENTITY-MISMATCH'
  | 'CONS-JUDGEMENT-DISPUTE-ESCALATED';

export interface ConsistencyAuditLogEntry {
  id: string;
  run_id: string;
  timestamp: string;
  rule: ConsistencyRuleId;
  action: 'auto_corrected' | 'flagged_identity_mismatch' | 'escalated_human_gate';
  field_path: string;
  before: unknown;
  after: unknown;
  reason: string;
  failure_record_id: string | null;
  rolled_back: boolean;
  rolled_back_at: string | null;
  rolled_back_by: string | null;
}

export interface ConsistencyScanResult {
  run_id: string;
  scanned_at: string;
  auto_corrections: ConsistencyAuditLogEntry[];
  identity_flags: ConsistencyAuditLogEntry[];
  escalated_disputes: ConsistencyAuditLogEntry[];
  counts_after: ReturnType<typeof computeCanonicalRunCounts>;
}

interface ConsistencyDb {
  audit_log: ConsistencyAuditLogEntry[];
}

export class ConsistencyCheckerManager {
  private readonly filePath: string;
  private db: ConsistencyDb;

  constructor(filePath?: string) {
    this.filePath = filePath || path.resolve(process.cwd(), 'data', 'consistency-audit-log.json');
    this.db = this.load();
  }

  private load(): ConsistencyDb {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as ConsistencyDb;
        if (parsed && Array.isArray(parsed.audit_log)) return parsed;
      }
    } catch {
      // fall through
    }
    return { audit_log: [] };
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

  public getAuditLog(runId?: string): ConsistencyAuditLogEntry[] {
    if (!runId) return this.db.audit_log;
    return this.db.audit_log.filter((e) => e.run_id === runId);
  }

  /**
   * Scans a RunState for provable deterministic mismatches (auto-correct + audit log)
   * AND judgement/classification/exposure disputes (escalate UNCHANGED to Human Gate).
   */
  public scanAndReconcileRun(
    run: RunState,
    failureManager: FailureDeterminationManager,
    options?: {
      expected_engagement_id?: string;
      judgement_disputes?: Array<{
        finding_id: string;
        field: 'classification' | 'exposure_type' | 'verdict_judgement';
        worker_value: string;
        reviewer_or_challenger_value: string;
        rationale: string;
      }>;
    },
  ): ConsistencyScanResult {
    const now = new Date().toISOString();
    const auto_corrections: ConsistencyAuditLogEntry[] = [];
    const identity_flags: ConsistencyAuditLogEntry[] = [];
    const escalated_disputes: ConsistencyAuditLogEntry[] = [];

    // Ensure failure records are scanned first (every consistency action links to a failure record)
    const emittedFailures = failureManager.scanRunForFailures(run);
    const defaultFailId = emittedFailures[0]?.id ?? null;

    const recordEntry = (
      entry: Omit<ConsistencyAuditLogEntry, 'id' | 'timestamp' | 'rolled_back' | 'rolled_back_at' | 'rolled_back_by'>,
    ): ConsistencyAuditLogEntry => {
      const full: ConsistencyAuditLogEntry = {
        ...entry,
        id: `CONS-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        rolled_back: false,
        rolled_back_at: null,
        rolled_back_by: null,
      };
      this.db.audit_log.unshift(full);
      return full;
    };

    // 1. PROVABLE AUTO-FIX: Label vs Derived Verdict
    const derived = deriveCanonicalVerdictAndRating(run);
    if (run.control_assessment && run.control_assessment.overall_verdict !== derived.verdict) {
      const before = run.control_assessment.overall_verdict;
      run.control_assessment.overall_verdict = derived.verdict;
      auto_corrections.push(
        recordEntry({
          run_id: run.id,
          rule: 'CONS-LABEL-VS-DERIVED-VERDICT',
          action: 'auto_corrected',
          field_path: 'control_assessment.overall_verdict',
          before,
          after: derived.verdict,
          reason: `Provable verdict label mismatch: stored "${before}" contradicted canonical derived verdict "${derived.verdict}" (${derived.basis}).`,
          failure_record_id: defaultFailId,
        }),
      );
    }

    // 2. PROVABLE AUTO-FIX: Arithmetic / Decomposition Footing (sum of cited decomposition parts)
    for (let i = 0; i < (run.findings ?? []).length; i++) {
      const f = run.findings[i]!;
      if (f.decomposition_parts && f.decomposition_parts.length > 0) {
        const partsSum =
          Math.round(f.decomposition_parts.reduce((s, p) => s + (p.amount_eur || 0), 0) * 100) / 100;
        const currentAmt = Math.round((f.amount || 0) * 100) / 100;
        if (Math.abs(partsSum - currentAmt) > 0.01) {
          const before = f.amount;
          f.amount = partsSum;
          f.decomposition_foots = true;
          auto_corrections.push(
            recordEntry({
              run_id: run.id,
              rule: 'CONS-ARITHMETIC-DECOMP-FOOTING',
              action: 'auto_corrected',
              field_path: `findings[${i}].amount`,
              before,
              after: partsSum,
              reason: `Provable arithmetic footing fix on ${f.id}: decomposition parts summed to €${partsSum.toLocaleString('en-US')} vs stale total €${currentAmt.toLocaleString('en-US')}.`,
              failure_record_id: defaultFailId,
            }),
          );
        }
      }
    }

    // 3. PROVABLE AUTO-FIX: Token Arithmetic (totalTokens === inputTokens + outputTokens)
    if (run.totals) {
      const expectedTotal = (run.totals.inputTokens || 0) + (run.totals.outputTokens || 0);
      if (expectedTotal > 0 && run.totals.totalTokens !== expectedTotal) {
        const before = run.totals.totalTokens;
        run.totals.totalTokens = expectedTotal;
        auto_corrections.push(
          recordEntry({
            run_id: run.id,
            rule: 'CONS-ARITHMETIC-TOKEN-SUM',
            action: 'auto_corrected',
            field_path: 'totals.totalTokens',
            before,
            after: expectedTotal,
            reason: `Provable token sum mismatch: input (${run.totals.inputTokens}) + output (${run.totals.outputTokens}) = ${expectedTotal}, stored was ${before}.`,
            failure_record_id: defaultFailId,
          }),
        );
      }
    }

    // 4. PROVABLE AUTO-FIX: Status / Count Mismatch (fs_errors_count vs confirmed fs_error findings)
    if (run.fs_health_report) {
      const confIds = new Set(run.coordinator_report?.confirmed_finding_ids ?? []);
      const actualFsErrCount = (run.findings ?? []).filter(
        (f) => f.finding_type === 'fs_error' && (confIds.size === 0 || confIds.has(f.id)),
      ).length;
      if (actualFsErrCount > 0 && run.fs_health_report.fs_errors_count !== actualFsErrCount) {
        const before = run.fs_health_report.fs_errors_count;
        run.fs_health_report.fs_errors_count = actualFsErrCount;
        auto_corrections.push(
          recordEntry({
            run_id: run.id,
            rule: 'CONS-COUNT-FS-ERRORS-SYNC',
            action: 'auto_corrected',
            field_path: 'fs_health_report.fs_errors_count',
            before,
            after: actualFsErrCount,
            reason: `Provable FS error count mismatch across screens: confirmed fs_error findings = ${actualFsErrCount}, stored fs_errors_count = ${before}.`,
            failure_record_id: defaultFailId,
          }),
        );
      }
    }

    // 5. RUN IDENTITY MISMATCH FLAG (never silently swaps engagement/run — flags clearly)
    const identity = extractPinnedRunIdentity(run);
    if (
      options?.expected_engagement_id &&
      identity &&
      identity.engagement_id !== options.expected_engagement_id
    ) {
      identity_flags.push(
        recordEntry({
          run_id: run.id,
          rule: 'CONS-RUN-IDENTITY-MISMATCH',
          action: 'flagged_identity_mismatch',
          field_path: 'project_key',
          before: identity.engagement_id,
          after: options.expected_engagement_id,
          reason: `Run identity mismatch: loaded run ${run.id} belongs to "${identity.engagement_id}", expected "${options.expected_engagement_id}". Flagged for stale-load protection.`,
          failure_record_id: defaultFailId,
        }),
      );
    }

    // 6. JUDGEMENT / CLASSIFICATION / EXPOSURE-TYPE DISPUTES -> NEVER AUTO-CORRECT, ESCALATE UNCHANGED!
    const disputes = options?.judgement_disputes ?? [];
    for (const d of disputes) {
      const targetFinding = (run.findings ?? []).find((f) => f.id === d.finding_id);
      const currentValue = targetFinding
        ? d.field === 'exposure_type'
          ? targetFinding.exposure_type ?? 'unset'
          : targetFinding.finding_type
        : d.worker_value;

      // Ensure Single Human Gate exists and append escalation item WITHOUT mutating the disputed value!
      if (!run.single_human_gate) {
        run.single_human_gate = {
          status: 'open',
          items: [],
          applied_at: null,
          applied_by: null,
        };
      }
      const gateItemId = `GATE-DISPUTE-${d.finding_id}-${d.field}`;
      if (!run.single_human_gate.items.some((x: any) => x.id === gateItemId)) {
        run.single_human_gate.items.unshift({
          id: gateItemId,
          category: 'fraud_or_finding',
          title: `[Judgement Dispute — Escalated] ${d.finding_id} (${d.field}): "${d.worker_value}" vs "${d.reviewer_or_challenger_value}"`,
          summary: `${d.rationale} (Consistency Checker NEVER auto-corrects judgement/classification/exposure-type disputes — human decision required.)`,
          provisional_value: d.worker_value,
          proposed_value: d.reviewer_or_challenger_value,
          evidence_refs: targetFinding?.evidence_refs ?? [d.finding_id],
          dependency_tags: targetFinding?.dependency_tags ?? ['judgement_dispute'],
          affected_worker_roles: targetFinding ? [targetFinding.worker_role] : [],
          decision: 'pending',
          rationale: '',
          decided_by: null,
          decided_at: null,
        });
      }

      escalated_disputes.push(
        recordEntry({
          run_id: run.id,
          rule: 'CONS-JUDGEMENT-DISPUTE-ESCALATED',
          action: 'escalated_human_gate',
          field_path: `findings[${d.finding_id}].${d.field}`,
          before: currentValue,
          after: currentValue, // Strictly UNCHANGED!
          reason: `Judgement/classification/exposure dispute on ${d.finding_id} (${d.field}: "${d.worker_value}" vs "${d.reviewer_or_challenger_value}") escalated to Human Review Gate — value left unchanged.`,
          failure_record_id: defaultFailId,
        }),
      );
    }

    this.save();
    return {
      run_id: run.id,
      scanned_at: now,
      auto_corrections,
      identity_flags,
      escalated_disputes,
      counts_after: computeCanonicalRunCounts(run),
    };
  }

  /**
   * 1-Click Rollback of any auto-correction entry, restoring the exact `before` value on the RunState.
   */
  public rollbackCorrection(
    logId: string,
    run: RunState,
    actor = 'Simon',
  ): { ok: boolean; entry: ConsistencyAuditLogEntry } {
    const entry = this.db.audit_log.find((e) => e.id === logId);
    if (!entry) throw new Error(`Consistency audit log entry ${logId} not found.`);
    if (entry.run_id !== run.id) {
      throw new Error(`Audit log entry ${logId} belongs to run ${entry.run_id}, not ${run.id}.`);
    }
    if (entry.action !== 'auto_corrected') {
      throw new Error(`Entry ${logId} (${entry.action}) was not an auto-correction and cannot be rolled back.`);
    }
    if (entry.rolled_back) {
      return { ok: true, entry };
    }

    if (entry.field_path === 'control_assessment.overall_verdict' && run.control_assessment) {
      run.control_assessment.overall_verdict = entry.before as any;
    } else if (entry.field_path === 'totals.totalTokens' && run.totals) {
      run.totals.totalTokens = Number(entry.before);
    } else if (entry.field_path === 'fs_health_report.fs_errors_count' && run.fs_health_report) {
      run.fs_health_report.fs_errors_count = Number(entry.before);
    } else {
      const m = entry.field_path.match(/^findings\[(\d+)\]\.amount$/);
      if (m) {
        const idx = Number(m[1]);
        if (run.findings[idx]) {
          run.findings[idx]!.amount = Number(entry.before);
        }
      }
    }

    entry.rolled_back = true;
    entry.rolled_back_at = new Date().toISOString();
    entry.rolled_back_by = actor;
    this.save();
    return { ok: true, entry };
  }
}
