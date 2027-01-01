import type { BatchItem, BatchRun, BotAssignment, RunState, WorkerRole } from '../../shared/schemas.js';
import { TEST_SET_GROUND_TRUTHS } from './groundTruthLoader.js';
import { TEST_SET_DEFINITIONS, loadTestSetById } from '../ingestion/parser.js';
import {
  deriveDisabledRolesForErrorsOnly,
  type PersistentRunStore,
} from '../persistence/runStore.js';
import { AuditRunOrchestrator } from './orchestrator.js';
import { computeScoreReport } from './scoring.js';

export type BatchListener = (batch: BatchRun) => void;

export class SequentialBatchRunner {
  private batches = new Map<string, BatchRun>();
  private paused = new Set<string>();
  private resumeResolvers = new Map<string, () => void>();
  private listeners = new Set<BatchListener>();
  private seq = 0;

  constructor(
    private readonly store: PersistentRunStore,
    private readonly registerLiveRun: (orch: AuditRunOrchestrator) => void,
    private readonly getInstructionAddenda: () => Record<string, string>,
    private readonly getVersionedAssignments: () => BotAssignment[],
  ) {
    // Hydrate persisted batches from disk so history survives restarts!
    for (const b of store.listBatches()) {
      this.batches.set(b.id, b);
    }
  }

  public subscribe(fn: BatchListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(batch: BatchRun): void {
    this.store.saveBatch(batch);
    for (const fn of this.listeners) {
      try {
        fn(batch);
      } catch {
        // ignore broken listener
      }
    }
  }

  public list(): BatchRun[] {
    return Array.from(this.batches.values()).sort((a, b) =>
      b.created_at.localeCompare(a.created_at),
    );
  }

  public get(id: string): BatchRun | null {
    return this.batches.get(id) ?? this.store.getBatch(id);
  }

  public startBatch(opts: {
    testsetIds: string[];
    mode: 'live_gemini' | 'recorded_fallback';
    injectUncitedFindingTest?: boolean;
    focusErrorsOnly?: boolean;
    disabledWorkerRoles?: WorkerRole[];
  }): BatchRun {
    this.seq += 1;
    const id = `BATCH-${Date.now()}-${String(this.seq).padStart(2, '0')}`;
    const items: BatchItem[] = opts.testsetIds.map((setId) => {
      const def = TEST_SET_DEFINITIONS.find((d) => d.id === setId);
      const uploadedDef = this.store.listRegisteredUploadedSets().find((s) => s.id === setId);
      const nextVer = this.store.getNextVersionInfo(setId);
      return {
        testset_id: setId,
        label: def?.label ?? uploadedDef?.label ?? setId,
        status: 'queued',
        run_id: null,
        project_version: nextVer.version,
        baseline_run_id: nextVer.baselineRunId,
        verdict: null,
        findings_count: 0,
        false_positives: null, // Strictly hidden/unscored until post-batch test scoring!
        hallucinations_blocked: 0,
        fraud_susceptibility: null,
        fs_errors: 0,
        tokens: 0,
        cost_eur: 0,
        duration_ms: 0,
        human_review_status: 'PENDING',
        score_grade: 'UNSCORED',
        score_reasons: '',
      };
    });

    const batch: BatchRun = {
      id,
      created_at: new Date().toISOString(),
      finished_at: null,
      mode: opts.mode,
      status: 'running',
      current_index: 0,
      scored_against_ground_truth: false,
      focus_errors_only: Boolean(opts.focusErrorsOnly),
      disabled_worker_roles: opts.disabledWorkerRoles ?? [],
      items,
      total_tokens: 0,
      total_cost_eur: 0,
    };

    this.batches.set(id, batch);
    this.emit(batch);

    void this.executeQueue(batch, opts.injectUncitedFindingTest ?? true);
    return batch;
  }

  public pause(batchId: string): BatchRun | null {
    const b = this.batches.get(batchId);
    if (!b || b.status !== 'running') return b ?? null;
    this.paused.add(batchId);
    b.status = 'paused';
    this.emit(b);
    return b;
  }

  public resume(batchId: string): BatchRun | null {
    const b = this.batches.get(batchId);
    if (!b || b.status !== 'paused') return b ?? null;
    this.paused.delete(batchId);
    b.status = 'running';
    this.emit(b);
    const res = this.resumeResolvers.get(batchId);
    if (res) {
      this.resumeResolvers.delete(batchId);
      res();
    }
    return b;
  }

  public retryFailed(batchId: string): BatchRun | null {
    const b = this.batches.get(batchId);
    if (!b) return null;
    let hasFailed = false;
    for (const item of b.items) {
      if (item.status === 'failed') {
        item.status = 'queued';
        item.error = undefined;
        hasFailed = true;
      }
    }
    if (!hasFailed) return b;
    b.status = 'running';
    b.finished_at = null;
    this.emit(b);
    void this.executeQueue(b, true);
    return b;
  }

  private async waitIfPaused(batchId: string): Promise<void> {
    if (!this.paused.has(batchId)) return;
    await new Promise<void>((resolve) => {
      this.resumeResolvers.set(batchId, resolve);
    });
  }

  private async executeQueue(batch: BatchRun, injectUncited: boolean): Promise<void> {
    for (let i = 0; i < batch.items.length; i++) {
      const item = batch.items[i];
      if (item.status === 'done') continue; // Skip completed sets on retry!

      await this.waitIfPaused(batch.id);

      batch.current_index = i;
      item.status = 'running';
      item.error = undefined;
      this.emit(batch);

      const t0 = Date.now();
      try {
        const evidenceStore =
          this.store.loadEngagementSnapshot(item.testset_id) ??
          (await loadTestSetById(item.testset_id));
        const versionInfo = this.store.getNextVersionInfo(item.testset_id);
        item.project_version = versionInfo.version;
        item.baseline_run_id = versionInfo.baselineRunId;

        const autoDisabled = batch.focus_errors_only
          ? deriveDisabledRolesForErrorsOnly(versionInfo.latestRun)
          : [];
        const mergedDisabled = Array.from(
          new Set<WorkerRole>([
            ...(batch.disabled_worker_roles ?? []),
            ...autoDisabled,
          ]),
        );

        const runId = `RUN-${batch.id.slice(-6)}-${item.testset_id.slice(0, 5)}-v${versionInfo.version}-${Date.now()}`;

        const orch = new AuditRunOrchestrator(
          runId,
          evidenceStore,
          {
            mode: batch.mode,
            engagementId: evidenceStore.metadata.id,
            testsetId: item.testset_id,
            simulateDoubleSplitEscalation: false,
            injectUncitedFindingTest: injectUncited,
            focusErrorsOnly: Boolean(batch.focus_errors_only),
            disabledWorkerRoles: mergedDisabled,
          },
          this.getVersionedAssignments(),
          this.getInstructionAddenda(),
          {
            batchId: batch.id,
            blindBatchRun: true, // NEVER touch ground truth during batch execution!
            projectKey: item.testset_id,
            projectVersion: versionInfo.version,
            baselineRunId: versionInfo.baselineRunId,
            onPersist: (st) => this.store.saveRun(st),
          },
        );

        item.run_id = runId;
        this.registerLiveRun(orch);
        this.emit(batch);

        const finalState: RunState = await orch.run();
        item.duration_ms = Date.now() - t0;
        item.tokens = finalState.totals.totalTokens;
        item.cost_eur = finalState.totals.estimatedCostEur;
        item.hallucinations_blocked = finalState.reviews.filter(
          (r) => r.verdict === 'reject' && r.auto_rejected,
        ).length;
        item.fs_errors = finalState.fs_health_report?.fs_errors_count ?? 0;
        item.fraud_susceptibility =
          finalState.fraud_consideration_report?.susceptibility_rating ?? 'UNKNOWN';
        item.verdict = finalState.control_assessment?.overall_verdict ?? finalState.status;
        item.findings_count =
          finalState.coordinator_report?.confirmed_finding_ids.length ?? 0;
        item.human_review_status = finalState.human_signoff?.signed ? 'SIGNED' : 'PENDING';

        if (finalState.status === 'failed') {
          item.status = 'failed';
          item.error = finalState.error ?? 'Run failed';
        } else {
          item.status = 'done';
        }
      } catch (err) {
        item.status = 'failed';
        item.duration_ms = Date.now() - t0;
        item.error = err instanceof Error ? err.message : String(err);
      }

      batch.total_tokens = batch.items.reduce((s, x) => s + x.tokens, 0);
      batch.total_cost_eur = Number(
        batch.items.reduce((s, x) => s + x.cost_eur, 0).toFixed(6),
      );
      this.emit(batch);
    }

    batch.status = batch.items.some((x) => x.status === 'failed') ? 'failed' : 'completed';
    batch.finished_at = new Date().toISOString();
    this.emit(batch);
  }

  /**
   * Optional Post-Batch Test-Mode Scoring against hidden ground truth.
   * Ground truth is NEVER touched during batch runs; only invoked explicitly after completion.
   */
  public async scoreBatchAgainstGroundTruth(batchId: string): Promise<BatchRun> {
    const batch = this.get(batchId);
    if (!batch) throw new Error(`Batch ${batchId} not found`);

    for (const item of batch.items) {
      if (item.status !== 'done' || !item.run_id) continue;
      const savedRun = this.store.getRun(item.run_id);
      if (!savedRun) continue;

      const evidenceStore = await loadTestSetById(item.testset_id);
      const confirmedIds = savedRun.coordinator_report?.confirmed_finding_ids ?? [];
      const score = computeScoreReport(
        evidenceStore,
        savedRun.findings,
        savedRun.reviews,
        confirmedIds,
        savedRun.control_assessment,
      );

      savedRun.score_report = score;
      this.store.saveRun(savedRun);

      const gt = TEST_SET_GROUND_TRUTHS[item.testset_id];
      item.false_positives = score.false_alarms;

      const perfect =
        score.verdict_match &&
        score.planted_missed === 0 &&
        score.false_alarms === 0 &&
        score.hallucinations_accepted === 0;

      if (perfect) {
        item.score_grade = 'PASS';
        item.score_reasons = `Verdict ${score.actual_verdict} matches ground truth (${gt?.expected_verdict ?? ''}); ${score.planted_caught}/${score.planted_total} expected caught, 0 false positives, 0 hallucinations.`;
      } else if (score.planted_caught > 0 && score.hallucinations_accepted === 0) {
        item.score_grade = 'PARTIAL';
        item.score_reasons = `Caught ${score.planted_caught}/${score.planted_total}; verdict=${score.actual_verdict} (expected ${score.expected_verdict}); false alarms=${score.false_alarms}.`;
      } else {
        item.score_grade = 'FAIL';
        item.score_reasons = `Verdict ${score.actual_verdict} vs expected ${score.expected_verdict}; missed=${score.planted_missed}, false alarms=${score.false_alarms}, hallucinations=${score.hallucinations_accepted}.`;
      }
    }

    batch.scored_against_ground_truth = true;
    this.batches.set(batch.id, batch);
    this.emit(batch);
    return batch;
  }

  public exportBatchCsv(batchId: string): string {
    const batch = this.get(batchId);
    if (!batch) throw new Error(`Batch ${batchId} not found`);

    const esc = (v: unknown) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const headers = [
      'Batch ID',
      'Test Set',
      'Status',
      'Run ID',
      'Verdict',
      'Confirmed Findings',
      'False Positives',
      'Hallucinations Blocked',
      'Fraud Susceptibility',
      'FS Errors',
      'Tokens',
      'Est Cost (EUR)',
      'Duration (ms)',
      'Human Review',
      'Score Grade',
      'Score Reasons',
    ];

    const rows = batch.items.map((it) =>
      [
        batch.id,
        it.testset_id,
        it.status,
        it.run_id ?? '',
        it.verdict ?? '',
        it.findings_count,
        it.false_positives ?? 'UNSCORED',
        it.hallucinations_blocked,
        it.fraud_susceptibility ?? '',
        it.fs_errors,
        it.tokens,
        it.cost_eur.toFixed(6),
        it.duration_ms,
        it.human_review_status,
        it.score_grade,
        it.score_reasons,
      ]
        .map(esc)
        .join(','),
    );

    return [headers.map(esc).join(','), ...rows].join('\n');
  }
}
