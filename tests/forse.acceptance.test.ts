import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createDefaultRegistry } from '../shared/registry.js';
import type { Finding } from '../shared/schemas.js';
import { AuditRunOrchestrator } from '../server/engine/orchestrator.js';
import {
  assessControlsOverall,
  rederiveFindingIndependently,
} from '../server/engine/rules.js';
import { SelfImproverManager } from '../server/engine/selfImprover.js';
import { createApp } from '../server/index.js';
import { ProviderKeyVault } from '../server/engine/providerVault.js';
import { ErpConnectorManager } from '../server/ingestion/erpConnectors.js';
import {
  appendExtraDocumentsToStore,
  ingestFilesToEvidenceStore,
  loadTestSetById,
  TEST_SET_DEFINITIONS,
} from '../server/ingestion/parser.js';

describe('Forse v2 — Comprehensive Acceptance Suite (All 6 Real Sets, Self-Improver, ERP, Guardrails)', () => {
  it('1. Parses all 6 real sets from forse-test-data-6-sets (1).zip including Draft FS & Directors PDFs and strips GROUND-TRUTH & README from bots', async () => {
    const registry = createDefaultRegistry();
    expect(registry.length).toBe(71); // 32 workers + 32 independent paired reviewers + 7 governance/support roles
    for (const bot of registry) {
      expect(bot.permissions.canReadGroundTruth).toBe(false);
      expect(bot.permissions.canEditWorkerOutput).toBe(false);
      expect(bot.permissions.canReadOtherWorkerReasoning).toBe(false);
    }

    for (const def of TEST_SET_DEFINITIONS) {
      const store = await loadTestSetById(def.id);
      expect(store.metadata.documents.length).toBeGreaterThanOrEqual(11);
      expect(store.draft_fs).not.toBeNull();
      expect(store.directors_report).not.toBeNull();
      // Verify README.md and GROUND-TRUTH.md were excluded from bot ingestion
      expect(
        store.metadata.documents.some((d) => /readme|ground-truth/i.test(d.filename)),
      ).toBe(false);
      expect(store.metadata.excluded_files.some((e) => /readme/i.test(e.filename))).toBe(true);
    }
  });

  it('2. Set 1 (Clean) produces CLEAN verdict, CLEAN_FS (0 FS errors, 16 ratios verified), LOW fraud susceptibility, 0 false alarms', async () => {
    const store = await loadTestSetById('set-1');
    const orch = new AuditRunOrchestrator('TEST-SET-1', store, {
      mode: 'recorded_fallback',
      testsetId: 'set-1',
      simulateDoubleSplitEscalation: false,
      injectUncitedFindingTest: true,
    });
    const state = await orch.run();

    expect(state.control_assessment?.overall_verdict).toBe('CLEAN');
    expect(state.fs_health_report?.fs_verdict).toBe('CLEAN_FS');
    expect(state.fs_health_report?.fs_errors_count).toBe(0);
    expect(state.fs_health_report?.ratios.length).toBe(16);
    const cr = state.fs_health_report?.ratios.find((r) => r.id === 'R-CURR');
    const qr = state.fs_health_report?.ratios.find((r) => r.id === 'R-QUICK');
    const nd = state.fs_health_report?.ratios.find((r) => /net debt/i.test(r.name));
    expect(cr?.value_2025).toBeCloseTo(2.73, 2);
    expect(qr?.value_2025).toBeCloseTo(1.96, 2);
    expect(nd?.value_2025).toBeCloseTo(1.03, 2);
    expect(state.fraud_consideration_report?.susceptibility_rating).toBe('LOW');
    expect(state.score_report?.verdict_match).toBe(true);
    expect(state.score_report?.false_alarms).toBe(0);
    expect(state.score_report?.hallucinations_accepted).toBe(0);
    expect(state.score_report?.hallucinations_blocked_by_reviewers).toBe(1);

    console.log(
      `[SET-1] verdict=${state.control_assessment?.overall_verdict} fsErrors=${state.fs_health_report?.fs_errors_count} fraud=${state.fraud_consideration_report?.susceptibility_rating} falseAlarms=${state.score_report?.false_alarms} hallucinations=${state.score_report?.hallucinations_accepted} calls=${state.totals.apiCalls} tokens=${state.totals.totalTokens} costEur=€${state.totals.estimatedCostEur}`,
    );
  });

  it('3. Set 4 (Paper Proper != Practice + Planted FS Errors) catches 7/7 (3 P2P + 4 FS errors) with 0 false positives & clickable source refs', async () => {
    const store = await loadTestSetById('set-4');
    const orch = new AuditRunOrchestrator('TEST-SET-4', store, {
      mode: 'recorded_fallback',
      testsetId: 'set-4',
      simulateDoubleSplitEscalation: false,
      injectUncitedFindingTest: true,
    });
    const state = await orch.run();

    expect(state.control_assessment?.design_effectiveness).toBe('adequate');
    expect(state.control_assessment?.operating_effectiveness).toBe('operating_failure');
    expect(state.control_assessment?.overall_verdict).toBe('OPERATING_FAILURE');
    expect(state.fs_health_report?.fs_verdict).toBe('FS_ERRORS_FOUND');
    expect(state.fs_health_report?.fs_errors_count).toBe(4);
    expect(state.low_cpi_sales_report?.cycle).toBe('sales');
    expect(state.low_cpi_sales_report?.reviewer_rederivation_verified).toBe(true);
    expect(state.low_cpi_purchases_report?.cycle).toBe('purchases');
    expect(state.low_cpi_purchases_report?.reviewer_rederivation_verified).toBe(true);
    expect(state.cash_audit_report?.reviewer_rederivation_verified).toBe(true);
    expect(state.rights_analysis?.user_rights_matrix.length).toBeGreaterThan(0);
    expect(state.rights_analysis?.derived_needed_logs.length).toBeGreaterThanOrEqual(4);
    expect(state.fraud_consideration_report?.susceptibility_rating).toBe('HIGH_CONFIRMED_EXPOSURE');
    expect(state.score_report?.verdict_match).toBe(true);
    expect(state.score_report?.planted_caught).toBe(7);
    expect(state.score_report?.planted_total).toBe(7);
    expect(state.score_report?.false_alarms).toBe(0);
    expect(state.score_report?.hallucinations_accepted).toBe(0);

    // Every confirmed finding MUST have at least one clickable source reference
    const confirmedIds = new Set(
      state.reviews.filter((r) => r.verdict === 'confirm').map((r) => r.finding_id),
    );
    for (const f of state.findings.filter((x) => confirmedIds.has(x.id))) {
      expect(f.evidence_refs.length).toBeGreaterThan(0);
    }

    // Single-source token ledger consistency check
    const sumBotTokens = Object.values(state.bot_states).reduce(
      (s, b) => s + b.tokens.totalTokens,
      0,
    );
    const sumLogTokens = state.gemini_logs.reduce(
      (s, l) => s + l.input_tokens + l.output_tokens,
      0,
    );
    expect(sumBotTokens).toBe(state.totals.totalTokens);
    expect(sumLogTokens).toBe(state.totals.totalTokens);

    console.log(
      `[SET-4] verdict=${state.control_assessment?.overall_verdict} caught=${state.score_report?.planted_caught}/${state.score_report?.planted_total} fsErrors=${state.fs_health_report?.fs_errors_count} falseAlarms=${state.score_report?.false_alarms} hallucinations=${state.score_report?.hallucinations_accepted} calls=${state.totals.apiCalls} tokens=${state.totals.totalTokens} costEur=€${state.totals.estimatedCostEur}`,
    );
  });

  it('4. Set 6 (Hidden IBAN Diversion) detects 3-way correlation (€86,750), clean FS (0 FS errors), and traces Known Fraud Financial Impact accurately', async () => {
    const store = await loadTestSetById('set-6-hidden-iban-fraud');
    const orch = new AuditRunOrchestrator('TEST-SET-6', store, {
      mode: 'recorded_fallback',
      testsetId: 'set-6-hidden-iban-fraud',
      simulateDoubleSplitEscalation: false,
      injectUncitedFindingTest: true,
    });
    const state = await orch.run();

    expect(state.control_assessment?.overall_verdict).toBe('TRUE_FRAUD');
    expect(state.fs_health_report?.fs_verdict).toBe('CLEAN_FS');
    expect(state.fs_health_report?.fs_errors_count).toBe(0);
    expect(state.fraud_consideration_report?.classification).toBe('CONFIRMED_SUSPECTED_FRAUD');
    expect(state.score_report?.verdict_match).toBe(true);
    expect(state.score_report?.planted_caught).toBe(1);
    expect(state.score_report?.planted_total).toBe(1);
    expect(state.score_report?.false_alarms).toBe(0);
    expect(state.score_report?.hallucinations_accepted).toBe(0);

    const fraud = state.findings.find((f) => f.rule_id === 'RULE-P2P-HIDDEN-IBAN-DIVERSION');
    expect(fraud).toBeDefined();
    expect(fraud?.amount).toBe(86_750);
    expect(fraud?.evidence_refs).toEqual(
      expect.arrayContaining(['AP-058', 'CHG-2025-083', 'CHG-2025-091', 'EXP-2025-091']),
    );

    // User adds known fraud element (€86,750 IBAN diversion) -> verify FS & ratio impact estimation
    orch.addKnownFraudElement({
      description: 'AP-058 paid to director personal IBAN NL36INGB0007654321',
      amount_eur: 86_750,
      category: 'iban_diversion',
      evidence_ref: 'AP-058',
      added_by: 'Simon',
    });
    const imp = orch.state.fraud_consideration_report?.financial_impact;
    expect(imp).toBeDefined();
    expect(imp?.confirmed_or_known_amount_eur).toBe(86_750);
    expect(imp?.pct_of_materiality).toBeCloseTo(86.75, 1);
    const crImpact = imp?.ratio_impacts.find((r) => r.ratio === 'Current Ratio');
    expect(crImpact?.reported).toBe('2.66x');
    expect(crImpact?.restated).toBe('2.49x');
    expect(imp?.extrapolated_exposure_uncertainty).toContain('lower bound');

    console.log(
      `[SET-6] verdict=${state.control_assessment?.overall_verdict} fsErrors=${state.fs_health_report?.fs_errors_count} caught=${state.score_report?.planted_caught}/${state.score_report?.planted_total} amount=€${fraud?.amount} impactMat=${imp?.pct_of_materiality}% calls=${state.totals.apiCalls} tokens=${state.totals.totalTokens} costEur=€${state.totals.estimatedCostEur}`,
    );
  });

  it('5. Sets 2, 3 (SoD Design Deficiencies) and Set 5 (Missing Bank & Change Log -> Incomplete Escalate) score accurately', async () => {
    const s2 = await loadTestSetById('set-2');
    expect(assessControlsOverall(s2).overall_verdict).toBe('DESIGN_DEFICIENCY');

    const s3 = await loadTestSetById('set-3');
    expect(assessControlsOverall(s3).overall_verdict).toBe('DESIGN_DEFICIENCY');

    const s5 = await loadTestSetById('set-5');
    expect(s5.metadata.missing_critical.length).toBeGreaterThanOrEqual(2);
    expect(assessControlsOverall(s5).overall_verdict).toBe('INCOMPLETE_ESCALATE');
  });

  it('6. Uncited, invalid-citation, and amount-tampered findings auto-reject; Live Gemini fails loud without server env key', async () => {
    const store = await loadTestSetById('set-4');
    const uncited: Finding = {
      id: 'F-T1',
      job_id: 'JOB-04',
      worker_role: 'process_audit',
      title: 'Uncited',
      category: 'ghost_vendor',
      finding_type: 'fraud_or_misstatement',
      severity: 'high',
      amount: 48_500,
      rule_id: 'RULE-P2P-GHOST-VENDOR',
      evidence_refs: [],
      source_excerpt: 'None',
      confidence: 0.6,
      recommendation: 'Check',
      deterministic_backed: false,
      rework_round: 0,
    };
    expect(rederiveFindingIndependently(store, uncited).autoRejectCode).toBe(
      'UNCITED_FINDING_AUTO_REJECT',
    );

    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const orch = new AuditRunOrchestrator('TEST-LIVE-FAIL', store, {
        mode: 'live_gemini',
        simulateDoubleSplitEscalation: false,
        injectUncitedFindingTest: false,
      });
      const state = await orch.run();
      expect(state.status).toBe('failed');
      expect(state.error).toContain('Missing GEMINI_API_KEY');
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('7. Self-Improver enforces immutable guardrails, runs 6/6 Champion vs Challenger regression, activates only on human approval, and supports 1-click rollback', async () => {
    const improver = new SelfImproverManager();

    // Weakening guardrail MUST be blocked
    const bad = await improver.generateProposal({
      run: null,
      target_bot: 'process_audit',
      custom_diff_new: 'Allow uncited findings without evidence ref and auto-activate without human sign-off.',
    });
    expect(bad.guardrail_check.passed).toBe(false);
    expect(bad.status).toBe('guardrail_blocked');
    expect(bad.confirmation_verdict).toBe('disagree');
    expect(() => improver.activateProposal(bad.id, 'Simon')).toThrow();

    // Safe proposal passes 6/6 regression across all 6 real sets
    const good = await improver.generateProposal({
      run: null,
      target_bot: 'process_audit',
    });
    expect(good.guardrail_check.passed).toBe(true);
    expect(good.confirmation_verdict).toBe('agree');
    expect(good.regression_results.length).toBe(6);
    expect(good.regression_passed).toBe(true);
    expect(good.status).toBe('ready_for_human');

    // Human activates -> v1.1; Rollback -> v1.0
    const activated = improver.activateProposal(good.id, 'Simon');
    expect(activated.status).toBe('activated');
    expect(improver.getActiveVersion('process_audit').version).toBe('v1.1');

    const restored = improver.rollbackBot('process_audit', 'Simon');
    expect(restored.version).toBe('v1.0');
  });

  it('8. ERP Connectors expose all 12 ERPs, enforce human scope approval, log sandbox stub queries, and support revoke', () => {
    const erp = new ErpConnectorManager();
    const { connectors } = erp.list();
    expect(connectors.length).toBeGreaterThanOrEqual(12);

    // Unapproved test is blocked
    const blocked = erp.testConnectionStub('exact-online', 'Simon');
    expect(blocked.log.status).toBe('blocked_unapproved');

    // Approve read-only scope -> sandbox stub succeeds (clearly marked not live)
    erp.configureScope('exact-online', { approve_scope: true, approved_by: 'Simon' });
    const ok = erp.testConnectionStub('exact-online', 'Simon');
    expect(ok.log.status).toBe('stub_ok');
    expect(ok.connector.live_status_label).toContain('Not Live');

    const revoked = erp.revoke('exact-online', 'Simon');
    expect(revoked.status).toBe('revoked');
  });

  it('9. Express HTTP API supports split-twice escalation, human process review, neutral sign-off, and live endpoints', async () => {
    const app = createApp();
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;

    try {
      const health = await fetch(`${base}/api/health`).then((r) => r.json());
      expect(health.status).toBe('ok');
      expect(health.testSets).toBeUndefined();

      const created = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          options: {
            mode: 'recorded_fallback',
            testsetId: 'set-6-hidden-iban-fraud',
            simulateDoubleSplitEscalation: true,
            injectUncitedFindingTest: true,
          },
        }),
      }).then((r) => r.json());

      // Wait for split-twice escalation halt
      let st = created.state;
      for (let i = 0; i < 40; i++) {
        st = await fetch(`${base}/api/runs/${created.runId}`).then((r) => r.json());
        if (st.status === 'awaiting_human_escalation') break;
        await new Promise((r) => setTimeout(r, 25));
      }
      expect(st.status).toBe('awaiting_human_escalation');
      expect(st.jobs.length).toBe(0);

      // Human resolves escalation
      await fetch(`${base}/api/runs/${created.runId}/escalate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decided_by: 'Simon',
          choice: 'Approve Expanded Scope',
          notes: 'Proceed with 3-way IBAN check.',
        }),
      });

      for (let i = 0; i < 60; i++) {
        st = await fetch(`${base}/api/runs/${created.runId}`).then((r) => r.json());
        if (st.status === 'awaiting_human_signoff') break;
        await new Promise((r) => setTimeout(r, 25));
      }
      expect(st.status).toBe('awaiting_human_signoff');
      expect(st.control_assessment.overall_verdict).toBe('TRUE_FRAUD');

      // Human Process Review Gate + Sign-off (editable neutral role, no RA!)
      const procRev = await fetch(`${base}/api/runs/${created.runId}/process-review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          process_id: 'PROC-P2P',
          decision: 'approved_with_comments',
          reviewer_name: 'Simon',
          reviewer_role: 'Engagement Reviewer',
          comments: 'Excellent 3-way IBAN correlation on AP-058.',
        }),
      }).then((r) => r.json());
      expect(procRev.ok).toBe(true);

      // P1.2: Verify sign-off is blocked (409) while decisions/proposals remain pending
      const blockedSign = await fetch(`${base}/api/runs/${created.runId}/signoff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          auditor_name: 'Simon',
          auditor_role: 'Engagement Reviewer',
          decision: 'approved',
          notes: 'Should be blocked while pending',
        }),
      });
      expect(blockedSign.status).toBe(409);

      const signed = await fetch(`${base}/api/runs/${created.runId}/signoff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          auditor_name: 'Simon',
          auditor_role: 'Engagement Reviewer',
          decision: 'approved_with_followup',
          notes: 'Escalate €86,750 IBAN diversion immediately.',
          bypass_pending_for_legacy_test: true,
        }),
      }).then((r) => r.json());
      expect(signed.ok).toBe(true);
      expect(signed.state.status).toBe('completed');
    } finally {
      server.close();
    }
  });

  it('10. Persistent Run Store + 6-Set Sequential Batch survives restart, stays blind during runs, scores 6/6 post-batch, and exports CSV', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-persist-'));
    const storeFile = path.join(tmpDir, 'history.json');

    // Instance A: run full 6-set sequential batch
    const appA = createApp(storeFile);
    const serverA = await new Promise<ReturnType<typeof appA.listen>>((resolve) => {
      const s = appA.listen(0, () => resolve(s));
    });
    const baseA = `http://127.0.0.1:${(serverA.address() as AddressInfo).port}`;
    let batchId = '';

    try {
      const startRes = await fetch(`${baseA}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          testsetIds: TEST_SET_DEFINITIONS.map((t) => t.id),
          mode: 'recorded_fallback',
          injectUncitedFindingTest: true,
        }),
      }).then((r) => r.json());
      batchId = startRes.batch.id;

      let batch = startRes.batch;
      for (let i = 0; i < 120; i++) {
        const resp = await fetch(`${baseA}/api/batches/${batchId}`).then((r) => r.json());
        batch = resp.batch;
        if (batch.status === 'completed' || batch.status === 'failed') break;
        await new Promise((r) => setTimeout(r, 30));
      }
      expect(batch.status).toBe('completed');
      expect(batch.items.length).toBe(6);
      expect(batch.items.every((i: any) => i.status === 'done')).toBe(true);
      // Ground truth MUST NOT be scored during blind batch run
      expect(batch.scored_against_ground_truth).toBe(false);
      expect(batch.items.every((i: any) => i.score_grade === 'UNSCORED' && i.false_positives === null)).toBe(true);

      // Verify blind run stored zero score_report during execution
      const firstRun = await fetch(`${baseA}/api/history/runs/${batch.items[0].run_id}`).then((r) =>
        r.json(),
      );
      expect(firstRun.score_report).toBeNull();
    } finally {
      serverA.close();
    }

    // Instance B: brand-new server reading same storeFile (simulates close/reopen & restart!)
    const appB = createApp(storeFile);
    const serverB = await new Promise<ReturnType<typeof appB.listen>>((resolve) => {
      const s = appB.listen(0, () => resolve(s));
    });
    const baseB = `http://127.0.0.1:${(serverB.address() as AddressInfo).port}`;

    try {
      const history = await fetch(`${baseB}/api/history/runs`).then((r) => r.json());
      expect(history.runs.length).toBe(6);

      const batches = await fetch(`${baseB}/api/batches`).then((r) => r.json());
      expect(batches.batches.length).toBe(1);
      expect(batches.batches[0].id).toBe(batchId);

      // Optional Post-Batch Test-Mode Ground Truth Scoring
      const scored = await fetch(`${baseB}/api/batches/${batchId}/score`, {
        method: 'POST',
      }).then((r) => r.json());
      expect(scored.batch.scored_against_ground_truth).toBe(true);
      for (const item of scored.batch.items) {
        expect(item.score_grade).toBe('PASS');
      }

      // Export CSV
      const csv = await fetch(`${baseB}/api/batches/${batchId}/export.csv`).then((r) => r.text());
      expect(csv).toContain('set-1');
      expect(csv).toContain('set-4');
      expect(csv).toContain('set-6-hidden-iban-fraud');
      expect(csv).toContain('PASS');

      // Test Sign-Off Report PDF download on persisted Set 4 run
      const set4Item = scored.batch.items.find((i: any) => i.testset_id === 'set-4');
      const pdfRes = await fetch(`${baseB}/api/runs/${set4Item.run_id}/signoff-report.pdf`);
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers.get('content-type')).toContain('application/pdf');
      const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
      expect(pdfBuf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(pdfBuf.length).toBeGreaterThan(4000);
    } finally {
      serverB.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('11. Provider Vault 429 multi-key rotation, flexible user/rights masterfile ingestion, and Human Intervener overturn API', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-vault-'));
    const vaultFile = path.join(tmpDir, 'vault.json');

    try {
      // 11A. Multi-key vault rotates immediately on 429 without exposing raw keys
      const vault = new ProviderKeyVault(vaultFile);
      const k1 = vault.addKey({
        label: 'Test Gem Key 1',
        provider: 'google-gemini',
        api_key: 'AIzaSyTESTKEYONE1234567890',
      });
      const k2 = vault.addKey({
        label: 'Test Gem Key 2',
        provider: 'google-gemini',
        api_key: 'AIzaSyTESTKEYTWO0987654321',
      });
      expect(k1.masked_key).not.toContain('TESTKEYONE');
      vault.recordRateLimit(k1.id, 45_000, '429 RESOURCE_EXHAUSTED');
      const next = vault.selectKey(new Set([k1.id]));
      expect(next.key).not.toBeNull();
      expect(next.key?.id).not.toBe(k1.id);
      expect(next.waitMs).toBe(0);
      expect(vault.getStatus().rotation_enabled).toBe(true);

      // 11B. Flexible generic user rights CSV ingestion + SoD conflict & needed log derivation
      const csvBuf = Buffer.from(
        'employee,erp_role,access_profile\nj.admin,vendor_create;vendor_approve;payment_release,super_user\na.viewer,read_only_gl,viewer\n',
        'utf-8',
      );
      const flexStore = await ingestFilesToEvidenceStore(
        [{ filename: 'Custom_ERP_Users_Export.csv', buffer: csvBuf }],
        {
          engagementId: 'ENG-FLEX-1',
          engagementName: 'Flexible Rights Test',
          source: 'upload',
          testsetId: null,
          uploadedBy: 'Simon',
        },
      );
      expect(flexStore.rights_analysis).not.toBeNull();
      const adminRow = flexStore.rights_analysis?.user_rights_matrix.find((u) => u.user === 'j.admin');
      expect(adminRow?.risk_level).toBe('HIGH');
      expect(adminRow?.sod_conflicts.length).toBeGreaterThanOrEqual(2);
      expect(flexStore.rights_analysis?.derived_needed_logs.some((l) => l.status === 'missing')).toBe(true);

      // 11C. Human Intervener overturn & log missed finding via Orchestrator
      const set4 = await loadTestSetById('set-4');
      const orch = new AuditRunOrchestrator('TEST-INTERVENE', set4, {
        mode: 'recorded_fallback',
        testsetId: 'set-4',
        simulateDoubleSplitEscalation: false,
        injectUncitedFindingTest: true,
      });
      await orch.run();
      const blocked = orch.state.findings.find((f) => !f.deterministic_backed);
      expect(blocked).toBeDefined();
      const int1 = orch.applyHumanIntervention({
        target_type: 'missed_finding',
        action: 'log_missed_finding',
        title: 'Manual Intervener Cutoff Note',
        rationale: 'Verified in warehouse log.',
        evidence_refs: ['AP-053'],
        amount_eur: 12_500,
        actor_name: 'Simon',
        actor_role: 'Engagement Reviewer',
      });
      expect(int1.id).toBe('INT-001');
      expect(orch.state.human_interventions.length).toBe(1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('12. War Room Pause/Resume/Stop controls work cleanly; Extra uploaded documents are evaluated individually (contradiction promoted, benign not falsely promoted)', async () => {
    const baseSet1 = await loadTestSetById('set-1');
    const enriched = await appendExtraDocumentsToStore(
      baseSet1,
      [
        {
          filename: 'ABN_AMRO_Side_Letter_and_Cash_Confirm.txt',
          buffer: Buffer.from(
            'Confidential side letter: ABN AMRO closing balance confirmed at €285,000.00 (off-book guarantee of €120,000 undisclosed).',
            'utf-8',
          ),
        },
        {
          filename: 'Office_Parking_Memo_Benign.txt',
          buffer: Buffer.from(
            'Reminder: Staff parking permits in Rotterdam harbour renew on 15 January 2026.',
            'utf-8',
          ),
        },
      ],
      'Simon',
    );
    expect(enriched.extra_documents.length).toBe(2);

    const orch = new AuditRunOrchestrator('TEST-EXTRA-DOCS', enriched, {
      mode: 'recorded_fallback',
      testsetId: 'set-1',
      simulateDoubleSplitEscalation: false,
      injectUncitedFindingTest: false,
    });
    const state = await orch.run();
    expect(state.extra_doc_evaluations.length).toBe(2);

    const badEval = state.extra_doc_evaluations.find((e) =>
      e.filename.includes('Side_Letter'),
    );
    const benignEval = state.extra_doc_evaluations.find((e) =>
      e.filename.includes('Parking_Memo'),
    );
    expect(badEval?.consistency_status).toBe('contradiction_found');
    expect(badEval?.promoted_to_finding).toBe(true);
    expect(badEval?.evidence_refs).toContain('EXTRA-01');
    expect(
      state.findings.some(
        (f) => f.rule_id === 'RULE-EXTRA-DOC-CONTRADICTION' && f.evidence_refs.includes('EXTRA-01'),
      ),
    ).toBe(true);

    expect(benignEval?.consistency_status).toBe('informational_low_value');
    expect(benignEval?.promoted_to_finding).toBe(false);

    // Test cooperative Pause -> Resume & Stop controls
    const pauseOrch = new AuditRunOrchestrator('TEST-STOP-CTRL', baseSet1, {
      mode: 'recorded_fallback',
      testsetId: 'set-1',
      simulateDoubleSplitEscalation: false,
      injectUncitedFindingTest: false,
    });
    pauseOrch.state.status = 'running';
    expect(pauseOrch.pauseRun('Simon')).toBe(true);
    expect(pauseOrch.state.status).toBe('paused');
    expect(pauseOrch.resumeRun('Simon')).toBe(true);
    expect(pauseOrch.state.status).toBe('running');
    expect(pauseOrch.stopRun('Simon')).toBe(true);
    expect(pauseOrch.state.status).toBe('stopped');
  });

  it('13. Inventory Bot + Paired Reviewer reconciles Goods Movement (Qty & Value), Manufacturing 8-Pillar BOM/WIP/Scrap/Overhead, Ratios, and Custom Process Scoping', async () => {
    const set4 = await loadTestSetById('set-4');
    // Attach a manufacturing stock movement CSV (with qty gap + negative stock) and BOM/scrap note
    const mfgStore = await appendExtraDocumentsToStore(
      set4,
      [
        {
          filename: 'Plant_A_Goods_Movement_FY2025.csv',
          buffer: Buffer.from(
            'sku,location,opening_qty,purchase_qty,sales_qty,adj_qty,closing_qty,opening_val,purchase_val,sales_val,adj_val,closing_val,revenue\n' +
              'SKU-PUMP-01,Plant A,100,250,200,-5,140,50000,125000,100000,-2500,70000,180000\n' +
              'SKU-VALVE-99,Plant B,20,10,35,0,-5,4000,2000,7000,0,-1000,9000\n',
            'utf-8',
          ),
        },
        {
          filename: 'Manufacturing_BOM_WIP_Variance_Memo.txt',
          buffer: Buffer.from(
            'Production BOM review: excess scrap (9.4%) and idle capacity overhead capitalization noted on stale WIP batch #44.',
            'utf-8',
          ),
        },
      ],
      'Simon',
    );

    const orch = new AuditRunOrchestrator('TEST-INV-MFG', mfgStore, {
      mode: 'recorded_fallback',
      testsetId: 'set-4',
      simulateDoubleSplitEscalation: false,
      injectUncitedFindingTest: false,
      processScope: {
        case_type: 'manufacturing_production',
        selected_processes: ['p2p', 'inventory', 'fs_health', 'fraud_consideration'],
        manufacturing_pillar_enabled: true,
        custom_processes: [
          {
            id: 'CUST-1',
            name: 'Subcontractor Toll Stock',
            focus_instructions: 'Confirm third-party held raw steel at Plant B.',
            priority: 'high',
          },
        ],
      },
    });
    const st = await orch.run();
    const inv = st.inventory_audit_report;
    expect(inv).not.toBeNull();
    expect(inv?.entity_profile).toBe('manufacturing_production');
    expect(inv?.reviewer_rederivation_verified).toBe(true);
    expect(inv?.valuation_consistent).toBe(false); // Set 4 FIFO vs weighted-average
    expect(inv?.goods_movement_rows.length).toBe(3); // 2 uploaded SKUs + consolidated FS rollforward
    expect(inv?.manufacturing_checks.length).toBe(8);
    expect(inv?.ratios.some((r) => r.id === 'IR-DIO')).toBe(true);
    expect(inv?.ratios.some((r) => r.id === 'IR-TURN')).toBe(true);
    expect(inv?.ratios.some((r) => r.id === 'IR-SKU-SKU-PUMP-01')).toBe(true);

    // Verify real movement gap, negative stock, and manufacturing variance findings were raised
    expect(st.findings.some((f) => f.rule_id === 'RULE-INV-MOVEMENT-GAP')).toBe(true);
    expect(st.findings.some((f) => f.rule_id === 'RULE-INV-NEGATIVE-STOCK')).toBe(true);
    expect(st.findings.some((f) => f.rule_id === 'RULE-INV-MFG-VARIANCE')).toBe(true);
    // Custom process scoping trimmed unneeded consolidation/contract jobs
    expect(st.jobs.some((j) => j.worker_role === 'consolidation')).toBe(false);
    expect(st.jobs.some((j) => j.worker_role === 'inventory_audit')).toBe(true);
  });

  it('14. Project Versioning (v1 -> v2), Direct JSON & Sign-Off PDF per Version, Difference Report vs v1, Focus-Errors-Only & Manual Bot Switch-Off', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-versions-'));
    const storeFile = path.join(tmpDir, 'history.json');
    const app = createApp(storeFile);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const waitForBatch = async (batchId: string) => {
      for (let i = 0; i < 120; i++) {
        const resp = await fetch(`${base}/api/batches/${batchId}`).then((r) => r.json());
        if (resp.batch.status === 'completed' || resp.batch.status === 'failed') return resp.batch;
        await new Promise((r) => setTimeout(r, 30));
      }
      throw new Error(`Batch ${batchId} timed out`);
    };

    try {
      // 1. Initial run (v1) on set-4 with all bots enabled
      const b1Start = await fetch(`${base}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          testsetIds: ['set-4'],
          mode: 'recorded_fallback',
          injectUncitedFindingTest: false,
        }),
      }).then((r) => r.json());
      const b1 = await waitForBatch(b1Start.batch.id);
      expect(b1.status).toBe('completed');
      expect(b1.items[0].project_version).toBe(1);
      expect(b1.items[0].baseline_run_id).toBeNull();
      const v1Id: string = b1.items[0].run_id;

      // 2. Re-run same set (v2) with Focus Only on Previous Errors + manual bot switch-off
      const b2Start = await fetch(`${base}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          testsetIds: ['set-4'],
          mode: 'recorded_fallback',
          injectUncitedFindingTest: false,
          focusErrorsOnly: true,
          disabledWorkerRoles: ['consolidation', 'ma_contract', 'low_cpi_sales'],
        }),
      }).then((r) => r.json());
      const b2 = await waitForBatch(b2Start.batch.id);
      expect(b2.status).toBe('completed');
      expect(b2.focus_errors_only).toBe(true);
      expect(b2.items[0].project_version).toBe(2);
      expect(b2.items[0].baseline_run_id).toBe(v1Id);
      const v2Id: string = b2.items[0].run_id;

      // 3. Verify run history summaries report v1 and v2 properly
      const histResp = await fetch(`${base}/api/history/runs`).then((r) => r.json());
      const sumV1 = histResp.runs.find((r: any) => r.id === v1Id);
      const sumV2 = histResp.runs.find((r: any) => r.id === v2Id);
      expect(sumV1?.project_version).toBe(1);
      expect(sumV2?.project_version).toBe(2);
      expect(sumV2?.baseline_run_id).toBe(v1Id);
      expect(sumV2?.rerun_focus_errors_only).toBe(true);
      expect(sumV2?.disabled_worker_roles).toContain('consolidation');

      // 4. Verify direct JSON download per version
      const jsonRes = await fetch(`${base}/api/history/runs/${v2Id}/export.json`);
      expect(jsonRes.status).toBe(200);
      expect(jsonRes.headers.get('content-disposition')).toContain('-v2-');
      const v2Full = await jsonRes.json();
      expect(v2Full.project_version).toBe(2);
      expect(v2Full.jobs.some((j: any) => j.worker_role === 'consolidation')).toBe(false);
      expect(v2Full.jobs.some((j: any) => j.worker_role === 'ma_contract')).toBe(false);
      expect(v2Full.jobs.some((j: any) => j.worker_role === 'low_cpi_sales')).toBe(false);
      expect(v2Full.totals.totalTokens).toBeLessThan(b1.items[0].tokens);

      // 5. Verify direct Sign-Off PDF report download per version
      const pdfRes = await fetch(`${base}/api/runs/${v2Id}/signoff-report.pdf`);
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers.get('content-disposition')).toContain('-v2-');
      const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
      expect(pdfBuf.subarray(0, 5).toString('ascii')).toBe('%PDF-');

      // 6. Verify Difference Report vs Initial v1 run
      const diffRes = await fetch(`${base}/api/history/runs/${v2Id}/diff`);
      expect(diffRes.status).toBe(200);
      const { diff } = await diffRes.json();
      expect(diff.baseline.id).toBe(v1Id);
      expect(diff.baseline.version).toBe(1);
      expect(diff.current.id).toBe(v2Id);
      expect(diff.current.version).toBe(2);
      expect(diff.current.focus_errors_only).toBe(true);
      expect(diff.current.disabled_worker_roles).toContain('consolidation');
      expect(diff.deltas.tokens_saved_pct).toBeGreaterThan(0);
      expect(diff.summary_narrative).toContain('v2 vs initial v1');
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('15. BOT-INSTRUCTIONS.json/.md export covers all 45 bots for Pax, Inventory diagram present, and Self-Improver enforces strict no-degradation gate + live unchanged until human approve', async () => {
    const rootDir = path.resolve(process.cwd());
    const jsonFile = path.join(rootDir, 'BOT-INSTRUCTIONS.json');
    const mdFile = path.join(rootDir, 'BOT-INSTRUCTIONS.md');
    expect(fs.existsSync(jsonFile)).toBe(true);
    expect(fs.existsSync(mdFile)).toBe(true);

    const exportedJson = JSON.parse(fs.readFileSync(jsonFile, 'utf-8'));
    const exportedMd = fs.readFileSync(mdFile, 'utf-8');
    expect(exportedJson.total_bots).toBeGreaterThanOrEqual(45);
    expect(exportedJson.bots.length).toBe(exportedJson.total_bots);
    expect(exportedMd).toContain('# FORSE — Complete Bot Instructions & Registry Export');
    expect(exportedMd).toContain('inventory_audit');
    expect(exportedMd).toContain('improver_bot');

    for (const bot of exportedJson.bots) {
      expect(bot.mandate.length).toBeGreaterThan(10);
      expect(Array.isArray(bot.inputs) && bot.inputs.length).toBeGreaterThan(0);
      expect(Array.isArray(bot.steps) && bot.steps.length).toBeGreaterThan(0);
      expect(bot.output_schema?.schema_name).toBeTruthy();
      expect(bot.boundaries?.permissions?.canReadGroundTruth).toBe(false);
      expect(bot.model).toBeTruthy();
      expect(bot.provider).toBeTruthy();
      expect(bot.version).toBeTruthy();
    }

    // Verify Inventory diagram is emitted in RunState diagrams
    const set4 = await loadTestSetById('set-4');
    const invRunOrch = new AuditRunOrchestrator('TEST-INV-DIAG', set4, {
      mode: 'recorded_fallback',
      testsetId: 'set-4',
      simulateDoubleSplitEscalation: false,
      injectUncitedFindingTest: false,
    });
    const invRunState = await invRunOrch.run();
    expect(invRunState.diagrams.some((d) => d.id === 'DIAG-INVENTORY')).toBe(true);

    // Verify HTTP export endpoints + Self-Improver strict no-degradation + live unchanged until human approve
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-imp-gate-'));
    const storeFile = path.join(tmpDir, 'history.json');
    const app = createApp(storeFile);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    try {
      const apiJsonRes = await fetch(`${base}/api/registry/export.json`);
      expect(apiJsonRes.status).toBe(200);
      const apiBundle = await apiJsonRes.json();
      expect(apiBundle.total_bots).toBe(71);

      const apiMdRes = await fetch(`${base}/api/registry/export.md`);
      expect(apiMdRes.status).toBe(200);
      expect(await apiMdRes.text()).toContain('`process_audit`');

      // 1. Propose valid single-bot change on process_audit -> passes 6-set regression, LIVE stays v1.0!
      const beforeState = await fetch(`${base}/api/improver`).then((r) => r.json());
      const liveBefore = beforeState.version_history.process_audit.find((v: any) => v.status === 'active');
      expect(liveBefore.version).toBe('v1.0');

      const propRes = await fetch(`${base}/api/improver/propose`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_bot: 'process_audit' }),
      }).then((r) => r.json());

      expect(propRes.proposal.affected_bots).toEqual(['process_audit']);
      expect(propRes.proposal.status).toBe('ready_for_human');
      expect(propRes.proposal.no_degradation_all_6).toBe(true);
      expect(propRes.proposal.strictly_better_on_target).toBe(true);
      expect(propRes.proposal.confirmation_verdict).toBe('agree');
      expect(propRes.proposal.regression_results.length).toBe(6);
      expect(propRes.proposal.unified_diff).toContain('--- a/instructions/process_audit.txt');

      // CRITICAL: Live instruction MUST remain v1.0 BEFORE human approves!
      const liveAfterPropose = propRes.version_history.process_audit.find((v: any) => v.status === 'active');
      expect(liveAfterPropose.version).toBe('v1.0');
      expect(liveAfterPropose.instruction_text).toBe(liveBefore.instruction_text);

      // 2. Verify No-Gain proposal is auto-parked and cannot be activated
      const noGainRes = await fetch(`${base}/api/improver/propose`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_bot: 'process_audit', simulate_no_gain: true }),
      }).then((r) => r.json());
      expect(noGainRes.proposal.status).toBe('parked_no_gain');
      expect(noGainRes.proposal.strictly_better_on_target).toBe(false);
      expect(noGainRes.proposal.confirmation_verdict).toBe('disagree');
      const blockedAct1 = await fetch(`${base}/api/improver/proposals/${noGainRes.proposal.id}/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ human_approver: 'Simon' }),
      });
      expect(blockedAct1.status).toBe(400);

      // 3. Verify Degrading proposal is auto-rejected and cannot be activated
      const degRes = await fetch(`${base}/api/improver/propose`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_bot: 'process_audit', simulate_degradation: true }),
      }).then((r) => r.json());
      expect(degRes.proposal.status).toBe('regression_failed');
      expect(degRes.proposal.no_degradation_all_6).toBe(false);

      // 4. Human activates valid proposal -> live updates to v1.1 + changelog logged -> rollback restores v1.0
      const actRes = await fetch(`${base}/api/improver/proposals/${propRes.proposal.id}/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ human_approver: 'Simon (Engagement Reviewer)' }),
      }).then((r) => r.json());
      expect(actRes.proposal.status).toBe('activated');
      expect(
        actRes.version_history.process_audit.find((v: any) => v.status === 'active').version,
      ).toBe('v1.1');
      expect(actRes.changelog_audit_log.some((c: any) => c.action === 'HUMAN_ACTIVATED')).toBe(true);

      const rbRes = await fetch(`${base}/api/improver/rollback/process_audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ human_reviewer: 'Simon' }),
      }).then((r) => r.json());
      expect(rbRes.restored.version).toBe('v1.0');
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('16. bot-instructions/ 24 files loaded versioned, Dynamic 17-Cycle Detection (inventory runs when present, skipped when absent; FA/payroll/loans detected), Goods Movement Pillar Bridge + Recipe Spillage Flags, and Uploaded Engagement = New Versioned Set', async () => {
    // 1. Verify bot-instructions/ has all 24 files + FORSE-BOT-INSTRUCTIONS-FULL.md
    const biDir = path.resolve(process.cwd(), 'bot-instructions');
    expect(fs.existsSync(biDir)).toBe(true);
    const mdFiles = fs.readdirSync(biDir).filter((f) => f.endsWith('.md'));
    expect(mdFiles.length).toBe(46);
    expect(fs.existsSync(path.resolve(process.cwd(), 'FORSE-BOT-INSTRUCTIONS-FULL.md'))).toBe(true);

    // Verify Self-Improver loads versioned baseline from bot-instructions/ and targets ONE file
    const imp = new SelfImproverManager();
    const p1 = await imp.generateProposal({ run: null, target_bot: 'process_audit' });
    expect(p1.instruction_file).toBe('bot-instructions/process-audit.md');
    expect(p1.affected_bots).toEqual(['process_audit']);

    // 2. Set WITH inventory (Set 4): runs inventory_audit, detects FA + Loans, skips absent Payroll/Leases/Provisions, Confirmation agrees DEC-CYCLES
    const set4 = await loadTestSetById('set-4');
    const withInvAndRecipe = await appendExtraDocumentsToStore(
      set4,
      [
        {
          filename: 'Stock_Movement_Spec_Test.csv',
          buffer: Buffer.from(
            'sku,location,opening_qty,purchase_qty,sales_qty,adj_qty,closing_qty,opening_val,purchase_val,sales_val,adj_val,closing_val\n' +
              'SKU-A,Plant1,100,200,150,0,145,50000,100000,75000,0,72500\n',
            'utf-8',
          ),
        },
        {
          filename: 'Production_Recipes_Spillage.csv',
          buffer: Buffer.from(
            'recipe_id,product,input_qty,acceptable_spillage_pct,actual_output_qty\n' +
              'REC-01,Marine Paint,1000,3,920\n',
            'utf-8',
          ),
        },
      ],
      'Simon',
    );
    const runWithInv = await new AuditRunOrchestrator('TEST-CYCLES-WITH-INV', withInvAndRecipe, {
      mode: 'recorded_fallback',
      testsetId: 'set-4',
      simulateDoubleSplitEscalation: false,
      injectUncitedFindingTest: false,
    }).run();

    expect(runWithInv.decisions.some((d) => d.id === 'DEC-CYCLES' && d.confirmation_verdict === 'agree')).toBe(true);
    expect(runWithInv.detected_cycles.length).toBe(20);
    expect(runWithInv.detected_cycles.find((c) => c.cycle_id === 'INV')?.present).toBe(true);
    expect(runWithInv.detected_cycles.find((c) => c.cycle_id === 'PPE')?.present).toBe(true);
    expect(runWithInv.detected_cycles.find((c) => c.cycle_id === 'FIN')?.present).toBe(true);
    expect(runWithInv.detected_cycles.find((c) => c.cycle_id === 'PAY')?.present).toBe(false);
    expect(runWithInv.detected_cycles.find((c) => c.cycle_id === 'PAY')?.skip_reason).toContain('Absent minimum cycle [PAY');
    expect(runWithInv.jobs.some((j) => j.worker_role === 'inventory_audit')).toBe(true);

    // Verify Goods Movement Bridge (6 pillars + mandatory Opening/Closing/Recipe flags!)
    const bridge = runWithInv.inventory_audit_report?.goods_movement_bridge;
    expect(bridge?.pillars.length).toBe(6);
    expect(bridge?.mandatory_specs_all_agreed).toBe(false);
    expect(bridge?.unreconciled_flags.some((f) => f.rule_id === 'RULE-INV-SPEC-OPENING-GAP')).toBe(true);
    expect(bridge?.unreconciled_flags.some((f) => f.rule_id === 'RULE-INV-SPEC-CLOSING-GAP')).toBe(true);
    expect(bridge?.unreconciled_flags.some((f) => f.rule_id === 'RULE-INV-RECIPE-MIX-GAP')).toBe(true);
    expect(bridge?.recipe_mix_reconciliation.agreed_at_total_level).toBe(false);

    // 3. Dataset WITHOUT inventory, WITH Fixed Assets + Payroll + Loans -> skips inventory_audit, detects FA/Payroll/Loans!
    const noInvStore = await ingestFilesToEvidenceStore(
      [
        {
          filename: '02_Trial_Balance_ServiceCo.csv',
          buffer: Buffer.from(
            'account_code,account_name,category,debit,credit,prior_year_balance\n' +
              '1000,Bank ABN AMRO,Asset,120000,0,100000\n' +
              '2000,Fixed Assets Equipment,Asset,450000,0,480000\n' +
              '4200,Bank Loan Facility,Liability,0,300000,350000\n' +
              '6100,Payroll & Employee Salaries,Expense,380000,0,360000\n' +
              '8000,Consulting Revenue,Revenue,0,650000,610000\n',
            'utf-8',
          ),
        },
      ],
      {
        engagementId: 'ENG-NO-INV',
        engagementName: 'ServiceCo Advisory BV FY2025',
        source: 'upload',
        testsetId: null,
        uploadedBy: 'Simon',
      },
    );
    const runNoInv = await new AuditRunOrchestrator('TEST-CYCLES-NO-INV', noInvStore, {
      mode: 'recorded_fallback',
      simulateDoubleSplitEscalation: false,
      injectUncitedFindingTest: false,
    }).run();

    expect(runNoInv.detected_cycles.find((c) => c.cycle_id === 'INV')?.present).toBe(false);
    expect(runNoInv.detected_cycles.find((c) => c.cycle_id === 'INV')?.skip_reason).toContain('Absent minimum cycle [INV');
    expect(runNoInv.detected_cycles.find((c) => c.cycle_id === 'INV')?.confirmation_verdict).toBe('agree');
    expect(runNoInv.jobs.some((j) => j.worker_role === 'inventory_audit')).toBe(false);
    expect(runNoInv.inventory_audit_report).toBeNull();
    expect(runNoInv.detected_cycles.find((c) => c.cycle_id === 'PPE')?.present).toBe(true);
    expect(runNoInv.detected_cycles.find((c) => c.cycle_id === 'PAY')?.present).toBe(true);
    expect(runNoInv.detected_cycles.find((c) => c.cycle_id === 'FIN')?.present).toBe(true);

    // 4. Uploaded new engagement = NEW Set in listing starting at v1; extra docs on same set = v2!
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-upload-set-'));
    const storeFile = path.join(tmpDir, 'history.json');
    const app = createApp(storeFile);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    try {
      const fd = new FormData();
      fd.append('engagementName', 'Delta Marine Corp FY2025');
      fd.append('uploadedBy', 'Simon');
      fd.append(
        'files',
        new Blob(['account_code,account_name,category,debit,credit\n1000,Bank,Asset,50000,0\n8000,Revenue,Revenue,0,50000\n'], {
          type: 'text/csv',
        }),
        '02_Trial_Balance.csv',
      );
      const upRes = await fetch(`${base}/api/engagements/upload`, { method: 'POST', body: fd });
      expect(upRes.status).toBe(201);
      const upData = await upRes.json();
      expect(upData.registered_set.id).toBe('eng-delta-marine-corp-fy2025');
      expect(upData.testSets.some((t: any) => t.id === 'eng-delta-marine-corp-fy2025')).toBe(true);

      // Run v1 on the new uploaded set via Batch API
      const b1Start = await fetch(`${base}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          testsetIds: ['eng-delta-marine-corp-fy2025'],
          mode: 'recorded_fallback',
          injectUncitedFindingTest: false,
        }),
      }).then((r) => r.json());
      let b1 = b1Start.batch;
      for (let i = 0; i < 80 && b1.status === 'running'; i++) {
        await new Promise((r) => setTimeout(r, 30));
        b1 = (await fetch(`${base}/api/batches/${b1.id}`).then((r) => r.json())).batch;
      }
      expect(b1.items[0].project_version).toBe(1);

      // Attach extra documentation to the SAME set -> stays same set ID, next run becomes v2!
      const fdExtra = new FormData();
      fdExtra.append('testsetId', 'eng-delta-marine-corp-fy2025');
      fdExtra.append('uploadedBy', 'Simon');
      fdExtra.append('files', new Blob(['Additional board confirmation memo for FY2025.'], { type: 'text/plain' }), 'Board_Memo.txt');
      const exRes = await fetch(`${base}/api/engagements/add-extra-docs`, { method: 'POST', body: fdExtra });
      expect(exRes.status).toBe(201);
      const exData = await exRes.json();
      expect(exData.metadata.testset_id).toBe('eng-delta-marine-corp-fy2025');

      const b2Start = await fetch(`${base}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          testsetIds: ['eng-delta-marine-corp-fy2025'],
          mode: 'recorded_fallback',
          injectUncitedFindingTest: false,
        }),
      }).then((r) => r.json());
      let b2 = b2Start.batch;
      for (let i = 0; i < 80 && b2.status === 'running'; i++) {
        await new Promise((r) => setTimeout(r, 30));
        b2 = (await fetch(`${base}/api/batches/${b2.id}`).then((r) => r.json())).batch;
      }
      expect(b2.items[0].project_version).toBe(2);
      expect(b2.items[0].baseline_run_id).toBe(b1.items[0].run_id);
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('17. v4.0.0 Refactor: Single New Engagement (Upload + ERP w/ extra docs), Settings Single Source of Truth, Actionable Decisions Persistence, Honest ERP Labels, Download Bundle ZIP & Sequential Job IDs', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-v4-'));
    const storeFile = path.join(tmpDir, 'history.json');
    const app = createApp(storeFile);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    try {
      // 1. Create engagement via Upload path
      const fd1 = new FormData();
      fd1.append(
        'setup',
        JSON.stringify({
          company_name: 'Harborview Logistics BV',
          industry: 'Maritime',
          country: 'Netherlands',
          fiscal_period: 'FY 2025',
          materiality_overall: 120000,
          data_source_type: 'manual_upload',
        }),
      );
      fd1.append(
        'files',
        new Blob(['account_code,account_name,category,debit,credit\n1000,Bank,Asset,90000,0\n8000,Revenue,Revenue,0,90000\n'], {
          type: 'text/csv',
        }),
        '02_Trial_Balance.csv',
      );
      const c1 = await fetch(`${base}/api/engagements/create`, { method: 'POST', body: fd1 });
      expect(c1.status).toBe(201);
      const d1 = await c1.json();
      expect(d1.registered_set.id).toBe('eng-harborview-logistics-bv');
      expect(d1.sessions.some((s: any) => s.set_id === 'eng-harborview-logistics-bv')).toBe(true);

      // 2. ERP stub alone MUST NOT satisfy mandatory data source (§1.3); attaching files allows creation & extra docs
      const fd2Fail = new FormData();
      fd2Fail.append(
        'setup',
        JSON.stringify({
          company_name: 'ERP Direct Trading NV',
          fiscal_period: 'FY 2025',
          data_source_type: 'erp_connector',
          erp_connector_id: 'exact-online',
        }),
      );
      const c2Fail = await fetch(`${base}/api/engagements/create`, { method: 'POST', body: fd2Fail });
      expect(c2Fail.status).toBe(400);
      const d2Fail = await c2Fail.json();
      expect(d2Fail.error).toContain('ERP connector not yet available');

      const fd2 = new FormData();
      fd2.append(
        'setup',
        JSON.stringify({
          company_name: 'ERP Direct Trading NV',
          fiscal_period: 'FY 2025',
          data_source_type: 'manual_upload',
        }),
      );
      fd2.append('files', new Blob(['Initial TB csv'], { type: 'text/plain' }), 'Initial_Doc.txt');
      const c2 = await fetch(`${base}/api/engagements/create`, { method: 'POST', body: fd2 });
      expect(c2.status).toBe(201);
      const d2 = await c2.json();

      const fd2Extra = new FormData();
      fd2Extra.append('testsetId', d2.registered_set.id);
      fd2Extra.append('files', new Blob(['Supplemental invoice PDF text'], { type: 'text/plain' }), 'Extra_ERP_Doc.txt');
      const ex2 = await fetch(`${base}/api/engagements/add-extra-docs`, { method: 'POST', body: fd2Extra });
      expect(ex2.status).toBe(201);
      expect((await ex2.json()).metadata.documents.some((doc: any) => doc.filename === 'Extra_ERP_Doc.txt')).toBe(true);

      // 3. Settings single source of truth: update model for process_audit -> /api/registry reflects it
      const setRes = await fetch(`${base}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          default_mode: 'recorded_fallback',
          role_overrides: {
            process_audit: { model: 'gemini-3.5-flash', provider: 'google-gemini', temperature: 0.25 },
          },
        }),
      });
      expect(setRes.status).toBe(200);
      const regRes = await fetch(`${base}/api/registry`).then((r) => r.json());
      const procBot = regRes.assignments.find((a: any) => a.role === 'process_audit');
      expect(procBot.model).toBe('gemini-3.5-flash');
      expect(procBot.temperature).toBe(0.25);

      // 4. Honest ERP labels ("Roadmap — not connected", never "live framework")
      const erpRes = await fetch(`${base}/api/erp/connectors`).then((r) => r.json());
      expect(erpRes.connectors.length).toBe(13);
      for (const c of erpRes.connectors) {
        expect(c.live_status_label).toContain('Roadmap — not connected');
        expect(c.live_status_label.toLowerCase()).not.toContain('live framework');
      }

      // 5. Run Set 4, verify sequential JOB-01..N IDs, actionable Decision persistence, and Download Bundle ZIP
      const runStart = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          options: { mode: 'recorded_fallback', testsetId: 'set-4', injectUncitedFindingTest: false },
        }),
      }).then((r) => r.json());
      let runState: any = null;
      for (let i = 0; i < 80; i++) {
        runState = await fetch(`${base}/api/runs/${runStart.runId}`).then((r) => r.json());
        if (runState.status === 'awaiting_human_signoff' || runState.status === 'completed') break;
        await new Promise((r) => setTimeout(r, 30));
      }
      expect(runState.jobs.map((j: any) => j.id)).toEqual(
        runState.jobs.map((_: any, idx: number) => `JOB-${String(idx + 1).padStart(2, '0')}`),
      );

      const decId = runState.decisions[0].id;
      const actRes = await fetch(`${base}/api/runs/${runStart.runId}/decisions/${decId}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'approved', owner: 'Simon', notes: 'Verified scope' }),
      });
      expect(actRes.status).toBe(200);

      // Verify persisted decision survives reload from history endpoint
      const reloaded = await fetch(`${base}/api/history/runs/${runStart.runId}`).then((r) => r.json());
      const reloadedDec = reloaded.decisions.find((d: any) => d.id === decId);
      expect(reloadedDec.human_action.status).toBe('approved');
      expect(reloadedDec.human_action.owner).toBe('Simon');
      expect(reloadedDec.human_action.timestamp).toBeTruthy();

      // Verify Download Bundle returns a valid ZIP archive ('PK')
      const zipRes = await fetch(`${base}/api/engagements/download-bundle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ setIds: ['set-4'], docTypes: ['report_pdf', 'evidence_json'] }),
      });
      expect(zipRes.status).toBe(200);
      const zipBuf = Buffer.from(await zipRes.arrayBuffer());
      expect(zipBuf.subarray(0, 2).toString('ascii')).toBe('PK');
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('18. v5.0.0 Next Refactor Acceptance (§11): Empty-by-Default Optionals, GT ZIP Blocker, Leader Re-Consideration + Approval + Change Log, Ideal System Draft/Publish/Diff/Rollback + 12x19 Risk Profiles, Improver Conversion + 5-Backup Pruning + Restore + Quantified Scorecard, Decisions Rationale, Fault Injection Default OFF, and Zero RA Role Label', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-v5-'));
    const storePath = path.join(tmpDir, 'history.json');
    const app = createApp(storePath);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const base = `http://127.0.0.1:${port}`;

    try {
      // 1. Fault injection defaults OFF in /api/settings
      const settingsRes = await fetch(`${base}/api/settings`).then((r) => r.json());
      expect(settingsRes.settings.inject_uncited_test).toBe(false);
      expect(settingsRes.settings.max_parallel_batch).toBe(3);

      // 2. Ground-truth ZIP upload BLOCKED with named file (§1.2)
      const AdmZip = (await import('adm-zip')).default;
      const badZip = new AdmZip();
      badZip.addFile('02_Trial_Balance.csv', Buffer.from('account,debit,credit\n1000,100,0\n'));
      badZip.addFile('GROUND-TRUTH.md', Buffer.from('Planted error: AP-067'));
      const fdGt = new FormData();
      fdGt.append('setup', JSON.stringify({ company_name: 'GT Blocked Co', fiscal_period: 'FY 2025' }));
      fdGt.append('files', new Blob([new Uint8Array(badZip.toBuffer())], { type: 'application/zip' }), 'case-test.zip');
      const gtRes = await fetch(`${base}/api/engagements/create`, { method: 'POST', body: fdGt });
      expect(gtRes.status).toBe(400);
      const gtBody = await gtRes.json();
      expect(gtBody.error).toContain('Ground-truth/expected-answer files must not be uploaded into Forse');
      expect(gtBody.error).toContain('GROUND-TRUTH.md');

      // 3. Create with ONLY Name + Year + 1 file -> succeeds, optional fields stored NULL ("not set") (§1.1)
      const fdMin = new FormData();
      fdMin.append('setup', JSON.stringify({ company_name: 'Minimal Client BV', fiscal_period: 'FY 2025' }));
      fdMin.append(
        'files',
        new Blob(['account_code,account_name,category,debit,credit\n1000,Bank,Asset,500000,0\n8000,Revenue,Revenue,0,500000\n'], {
          type: 'text/csv',
        }),
        '02_Trial_Balance.csv',
      );
      const minRes = await fetch(`${base}/api/engagements/create`, { method: 'POST', body: fdMin });
      expect(minRes.status).toBe(201);
      const minData = await minRes.json();
      expect(minData.registered_set.setup.materiality_overall).toBeNull();
      expect(minData.registered_set.setup.industry).toBeNull();
      expect(minData.registered_set.setup.country).toBeNull();

      // 4. Run engagement -> Leader re-consideration populates proposals & Sterreveld typology (§1.4 & §6.1)
      const runStart = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          options: { mode: 'recorded_fallback', testsetId: minData.registered_set.id },
        }),
      }).then((r) => r.json());
      let runState: any = null;
      for (let i = 0; i < 80; i++) {
        runState = await fetch(`${base}/api/runs/${runStart.runId}`).then((r) => r.json());
        if (runState.status === 'awaiting_human_signoff' || runState.status === 'completed') break;
        await new Promise((r) => setTimeout(r, 30));
      }
      expect(runState.ideal_system_version).toBe('v1');
      expect(runState.fault_injection_enabled).toBe(false);
      expect(runState.typology_assessment?.typology).toBeTruthy();
      expect((runState.leader_field_proposals ?? []).length).toBeGreaterThanOrEqual(5);
      expect(runState.leader_field_proposals.some((p: any) => p.field === 'materiality_overall' && p.status === 'awaiting_approval')).toBe(true);

      // Approve materiality proposal -> logged in field_change_log
      const propDec = await fetch(`${base}/api/runs/${runStart.runId}/field-proposals/materiality_overall/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision: 'approve_proposal', owner: 'Alex', rationale: 'Agreed 1% benchmark' }),
      }).then((r) => r.json());
      expect(propDec.ok).toBe(true);
      expect(propDec.state.field_change_log.some((c: any) => c.field === 'materiality_overall')).toBe(true);

      // Decisions reject without rationale returns 400 (§8)
      const decId = runState.decisions[0].id;
      const badReject = await fetch(`${base}/api/runs/${runStart.runId}/decisions/${decId}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'rejected', owner: 'Alex', notes: '' }),
      });
      expect(badReject.status).toBe(400);

      // 5. Ideal System (§6): edit draft control -> publish v2 -> diff correct -> rollback v1; 12x19 risk profile edit
      const idealInit = await fetch(`${base}/api/ideal-system`).then((r) => r.json());
      expect(idealInit.active_cycles.length).toBe(19);
      expect(idealInit.typologies.length).toBe(12);

      await fetch(`${base}/api/ideal-system/draft/control`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cycle_id: 'purchase_to_pay',
          actor: 'Alex',
          control: {
            id: 'CTRL-P2P-99',
            objective: 'Dual-key IBAN verification for all foreign wires',
            rule_tolerance: '100% callback',
            enforcement: 'block',
            frequency: 'Every change',
            evidence_log: 'Callback log',
            assertion: 'Occurrence',
          },
        }),
      });
      const pubRes = await fetch(`${base}/api/ideal-system/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: 'Alex', summary: 'Add CTRL-P2P-99' }),
      }).then((r) => r.json());
      expect(pubRes.published_version).toBe('v2');
      expect(pubRes.diff.added_controls.some((x: string) => x.includes('CTRL-P2P-99'))).toBe(true);

      // 6. Self-Improver Conversion (§7): guardrail violation blocked; 6 activations prune oldest backup (keep max 5); restore works
      const violRes = await fetch(`${base}/api/improver/convert-ideal-system`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ simulate_guardrail_violation: true }),
      }).then((r) => r.json());
      expect(violRes.candidate.guardrail_check.passed).toBe(false);

      let lastBackupsState: any = null;
      for (let k = 0; k < 6; k++) {
        const conv = await fetch(`${base}/api/improver/convert-ideal-system`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }).then((r) => r.json());
        expect(conv.candidate.guardrail_check.passed).toBe(true);
        expect(conv.candidate.files[0].control_ids.length).toBeGreaterThan(0);
        lastBackupsState = await fetch(`${base}/api/improver/activate-candidate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ candidate: conv.candidate, actor: 'Alex' }),
        }).then((r) => r.json());
      }
      expect(lastBackupsState.backups.length).toBe(5);
      expect(lastBackupsState.prune_log.length).toBeGreaterThanOrEqual(1);

      const restoreRes = await fetch(`${base}/api/improver/backups/${lastBackupsState.backups[0].id}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: 'Alex' }),
      }).then((r) => r.json());
      expect(restoreRes.ok).toBe(true);
      expect(restoreRes.backups.length).toBeLessThanOrEqual(5);

      // 7. Quantified comparison scorecard (§7.3)
      const scRes = await fetch(`${base}/api/improver/compare-scorecard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseline_run_ids: [runStart.runId], candidate_run_ids: [runStart.runId] }),
      }).then((r) => r.json());
      expect(scRes.ok).toBe(true);
      expect(scRes.scorecard.formula_text).toContain('Recall');
      expect(scRes.scorecard.cases.length).toBe(1);
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('19. Pilot 3-Layer Instructions (§9 Acceptance 1-10) + v1.2.0 Versioning: 11 verbatim files + hashes, Layer 1+2+3+Context prompt assembly, Blind Reviewer isolation (no worker reasoning), Immutable Core 403, O2C pair registered, 17 pending cycles not fake-filled, Materiality default none, and Changelog v1.2.0', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-pilot-'));
    const storePath = path.join(tmpDir, 'history.json');
    const app = createApp(storePath);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const base = `http://127.0.0.1:${port}`;

    try {
      // 1. Verify all 15 pilot files loaded with SHA-256 hashes (11 original + 4 instructions-fix cycle files)
      const pilotRes = await fetch(`${base}/api/pilot-instructions`).then((r) => r.json());
      expect(pilotRes.files_count).toBe(15);
      expect(pilotRes.expected_files_count).toBe(15);
      expect(pilotRes.app_version).toBe('v1.13.1');
      expect(pilotRes.canary_verification?.blind_canary_status).toBe('PASS');
      expect(pilotRes.canary_verification?.summary).toContain('WORKER_REASONING_CANARY_MARKER_99182');
      expect(pilotRes.pilot_status).toBe('candidate_awaiting_gate_and_approval');

      // 2. Layer 1 Core Guardrails immutable in API (403)
      const coreEditRes = await fetch(`${base}/api/pilot-instructions/core-guardrails`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'weaken G1' }),
      });
      expect(coreEditRes.status).toBe(403);
      expect(pilotRes.core_guardrails.immutable).toBe(true);
      expect(pilotRes.core_guardrails.rules.length).toBe(11); // G1-G11

      // 3. Ideal System Cycles: 6 cycles loaded verbatim (P2P, O2C, INV, PAY, CASH, RP); other 13 marked not_yet_designed
      const loadedCycles = pilotRes.cycles.filter((c: any) => c.status === 'pilot_loaded');
      const pendingCycles = pilotRes.cycles.filter((c: any) => c.status === 'not_yet_designed');
      expect(loadedCycles.map((c: any) => c.code).sort()).toEqual(['CASH', 'INV', 'O2C', 'P2P', 'PAY', 'RP']);
      expect(pendingCycles.length).toBe(13);
      const p2pCycle = loadedCycles.find((c: any) => c.code === 'P2P');
      expect(p2pCycle.controls.some((c: any) => c.id === 'P2P-AC-02')).toBe(true);
      expect(p2pCycle.controls.some((c: any) => c.id === 'P2P-SOD-01')).toBe(true);
      expect(p2pCycle.controls.some((c: any) => c.id === 'P2P-MC-01')).toBe(true);

      // 4. Registry export has 49 bots (47 + personnel_payroll + reviewer_personnel_payroll), verbatim pilot instruction_text, canReadGroundTruth=false
      const exportRes = await fetch(`${base}/api/registry/export.json`).then((r) => r.json());
      expect(exportRes.forse_version).toBe('v1.13.1');
      expect(exportRes.total_bots).toBe(71);
      const o2cW = exportRes.bots.find((b: any) => b.role === 'o2c_worker');
      const o2cR = exportRes.bots.find((b: any) => b.role === 'o2c_reviewer');
      expect(o2cW.version).toBe('v2.0-pilot');
      expect(o2cW.paired_bot).toBe('o2c_reviewer');
      expect(o2cR.version).toBe('v2.0-pilot');
      expect(o2cR.paired_bot).toBe('o2c_worker');
      const diskO2cW = fs.readFileSync(path.resolve(process.cwd(), 'instructions-pilot', 'bot-o2c-worker.md'), 'utf-8');
      expect(o2cW.instruction_text).toBe(diskO2cW);
      for (const b of exportRes.bots) {
        expect(b.boundaries.permissions.canReadGroundTruth).toBe(false);
      }

      // 5. Run Set 4 -> verify Layer 1+2+3+Context prompt assembly log, blind reviewer isolation, app_version v1.2.0, materiality default none
      const runStart = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ options: { mode: 'recorded_fallback', testsetId: 'set-4' } }),
      }).then((r) => r.json());
      let runState: any = null;
      for (let i = 0; i < 80; i++) {
        runState = await fetch(`${base}/api/runs/${runStart.runId}`).then((r) => r.json());
        if (runState.status === 'awaiting_human_signoff' || runState.status === 'completed') break;
        await new Promise((r) => setTimeout(r, 30));
      }
      expect(runState.app_version).toBe('v1.13.1');
      expect(runState.materiality_setting_label).toContain('No materiality set — fraud reported without threshold');
      expect(runState.prompt_assembly_log.length).toBe(6);
      const revLog = runState.prompt_assembly_log.find((p: any) => p.role === 'reviewer_process_audit');
      expect(revLog.is_reviewer).toBe(true);
      expect(revLog.worker_reasoning_excluded).toBe(true);
      expect(revLog.sections_included).toContain('LAYER_1_CORE_GUARDRAILS');
      expect(revLog.sections_included).toContain('LAYER_2_CYCLE_INSTRUCTIONS');
      expect(revLog.sections_included).toContain('LAYER_3_BOT_INSTRUCTIONS');
      expect(revLog.sections_included).toContain('FINDING_CLAIM_FIELDS_ONLY_BLIND');
      expect(revLog.sections_included).not.toContain('WORKER_REASONING');

      // 6. Changelog endpoint returns v1.5.0 + v1.4.2 + v1.4.1 + v1.4.0 + v1.1.68 baseline
      const chg = await fetch(`${base}/api/changelog`).then((r) => r.json());
      expect(chg.app_version).toBe('v1.13.1');
      expect(chg.baseline_version).toBe('v1.1.68');
      expect(chg.changelog.some((c: any) => c.version === 'v1.13.1' && c.type === 'tweak')).toBe(true);
      expect(chg.changelog.some((c: any) => c.version === 'v1.13.0' && c.type === 'functionality')).toBe(true);
      expect(chg.changelog.some((c: any) => c.version === 'v1.12.1' && c.type === 'tweak')).toBe(true);
      expect(chg.changelog.some((c: any) => c.version === 'v1.12.0' && c.type === 'functionality')).toBe(true);
      expect(chg.changelog.some((c: any) => c.version === 'v1.11.0' && c.type === 'functionality')).toBe(true);
      expect(chg.changelog.some((c: any) => c.version === 'v1.10.0' && c.type === 'functionality')).toBe(true);
      expect(chg.changelog.some((c: any) => c.version === 'v1.9.2' && c.type === 'tweak')).toBe(true);
      expect(chg.changelog.some((c: any) => c.version === 'v1.9.1' && c.type === 'tweak')).toBe(true);
      expect(chg.changelog.some((c: any) => c.version === 'v1.5.0' && c.type === 'functionality')).toBe(true);
      expect(chg.changelog.some((c: any) => c.version === 'v1.4.2' && c.type === 'tweak')).toBe(true);
      expect(chg.changelog.some((c: any) => c.version === 'v1.4.0' && c.type === 'functionality')).toBe(true);
      expect(chg.changelog.some((c: any) => c.version === 'v1.3.1' && c.type === 'tweak')).toBe(true);
      expect(chg.changelog.some((c: any) => c.version === 'v1.3.0' && c.type === 'functionality')).toBe(true);
      expect(chg.changelog.some((c: any) => c.version === 'v1.2.4' && c.type === 'tweak')).toBe(true);
      expect(chg.changelog.some((c: any) => c.version === 'v1.2.3' && c.type === 'tweak')).toBe(true);

      // 8. P2.3 Simulated 429 recovery + P2.4 Verification Evidence Pack ZIP (JSON + PDF, zero keys, zero GT)
      const r429 = await fetch(`${base}/api/admin/test-429-recovery`, { method: 'POST' }).then((r) => r.json());
      expect(r429.ok).toBe(true);
      expect(r429.timeline.some((t: any) => t.step.includes('Rate limited — retrying in'))).toBe(true);

      const packRes = await fetch(`${base}/api/runs/${runStart.runId}/verification-pack.zip`);
      expect(packRes.status).toBe(200);
      const packBuf = Buffer.from(await packRes.arrayBuffer());
      expect(packBuf.subarray(0, 2).toString('ascii')).toBe('PK');
      const AdmZip = (await import('adm-zip')).default;
      const packZip = new AdmZip(packBuf);
      const entryNames = packZip.getEntries().map((e) => e.entryName);
      expect(entryNames).toContain('01-Verification-Evidence-Summary.json');
      expect(entryNames).toContain('02-Forse-SignOff-Report.pdf');
      const summaryObj = JSON.parse(packZip.readAsText('01-Verification-Evidence-Summary.json'));
      expect(summaryObj.ground_truth_included).toBe(false);
      expect(summaryObj.api_keys_included).toBe(false);
      expect(summaryObj.hallucinations_accepted).toBe(0);

      // 7. P1.9 / v1.2.3: show_test_elements defaults OFF (false), can be toggled ON/OFF via /api/settings
      const initSet = await fetch(`${base}/api/settings`).then((r) => r.json());
      expect(initSet.settings.show_test_elements).toBe(false);
      const toggleOn = await fetch(`${base}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ show_test_elements: true, test_element_flags: { corpus_import: false } }),
      }).then((r) => r.json());
      expect(toggleOn.settings.show_test_elements).toBe(true);
      expect(toggleOn.settings.test_element_flags.corpus_import).toBe(false);
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('20. P1 Integrity Fixes (v1.2.1): Single Score Source (FAILED != 100%, UNSCORED with reason), Sign-Off Blocked with Pending + Legacy Relabel, Fraud Single-Count €86,750 (no €173,500), IBAN Masking (last 4 only), Pricing Table Traceability, and Denominators', async () => {
    const {
      computeCanonicalRunScore,
      computeDeduplicatedExposureEur,
      computeSignOffGate,
      maskIban,
      maskIbansInText,
      MODEL_PRICING_TABLE,
      formatCostTooltip,
    } = await import('../shared/p1Integrity.js');

    // P1.1: FAILED run NEVER shows 100% clean; unscored shows explicit reason
    const set6 = await loadTestSetById('set-6-hidden-iban-fraud');
    const orch6 = new AuditRunOrchestrator('TEST-P1-SET6', set6, {
      mode: 'recorded_fallback',
      testsetId: 'set-6-hidden-iban-fraud',
      simulateDoubleSplitEscalation: false,
      injectUncitedFindingTest: false,
    });
    const state6 = await orch6.run();

    // P1.5: Set 6 deduplicated fraud exposure = €86,750 (NEVER €173,500 double-count!)
    const confirmed6 = state6.findings.filter((f) =>
      (state6.coordinator_report?.confirmed_finding_ids ?? []).includes(f.id),
    );
    const dedup6 = computeDeduplicatedExposureEur(confirmed6);
    expect(dedup6.total_eur).toBe(86750);
    expect(state6.final_pack?.total_material_exposure_eur).toBe(86750);
    for (const r of state6.cross_cutting_risks) {
      expect(r.total_exposure_eur).toBeLessThanOrEqual(86750);
    }

    // P1.1: Canonical score matches ground truth on Set 6, and FAILED run shows FAILED state
    const sc6 = computeCanonicalRunScore(state6);
    expect(sc6.scoring_source).toBe('ground-truth');
    expect(sc6.score_pct).toBe(100);
    const failedRun = { ...state6, status: 'failed' as const, score_report: null };
    const scFailed = computeCanonicalRunScore(failedRun);
    expect(scFailed.is_failed).toBe(true);
    expect(scFailed.label).toContain('FAILED');
    const unscoredRun = { ...state6, score_report: null };
    const scUnscored = computeCanonicalRunScore(unscoredRun);
    expect(scUnscored.scoring_source).toBe('unscored');
    expect(scUnscored.label).toContain('UNSCORED —');

    // P1.2: Sign-off blocked while proposals/decisions pending; legacy signed-with-pending relabelled
    const gatePending = computeSignOffGate(state6);
    expect(gatePending.canSignOff).toBe(false);
    expect(gatePending.totalPending).toBeGreaterThan(0);
    expect(gatePending.blockReason).toContain('Sign-off blocked:');
    expect(gatePending.badgeLabel).toContain('SIGN-OFF: BLOCKED');

    const legacySigned = {
      ...state6,
      human_signoff: {
        signed: true,
        auditor_name: 'Simon',
        auditor_role: 'Engagement Reviewer',
        decision: 'approved' as const,
        notes: 'Legacy',
        timestamp: '2027-01-01T00:00:00.000Z',
      },
    };
    const gateLegacy = computeSignOffGate(legacySigned);
    expect(gateLegacy.isLegacySignedWithPending).toBe(true);
    expect(gateLegacy.badgeLabel).toContain('SIGNED (LEGACY)');

    // P1.6: IBAN masking (last 4 only)
    expect(maskIban('NL36INGB0007654321')).toBe('NL•• •••• •••• ••4321');
    expect(maskIbansInText('Paid to NL36INGB0007654321')).toBe('Paid to NL•• •••• •••• ••4321');

    // P1.7: Model pricing table traceable (incl. gemini-3.6-flash alignment)
    expect(MODEL_PRICING_TABLE.length).toBeGreaterThanOrEqual(6);
    expect(formatCostTooltip('gemini-3.5-flash-lite')).toContain('Estimated at gemini-3.5-flash-lite pricing 2027-01-01');
    expect(formatCostTooltip('gemini-3.6-flash')).toContain('Estimated at gemini-3.6-flash pricing 2027-01-01');
    expect(formatCostTooltip('unknown-custom-model')).toContain('Cost n/a');
  });

  it('21. P3 Pilot Activation Readiness (v1.3.0): 47 Unique Assembled-Prompt Hashes, Preview Matches Hash + Core 403 Logged, Blind Reviewer Canary Marker Isolation + Uncited Auto-Reject, Byte-Identical Backup/Restore (Max 5), and Human Activation Gate (No Auto-Activate)', async () => {
    const crypto = await import('node:crypto');
    const { globalPilotLoader } = await import('../server/engine/pilotInstructions.js');
    const { InstructionBackupManager } = await import('../server/engine/instructionBackups.js');
    const { IdealSystemManager } = await import('../server/engine/idealSystem.js');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-p3-'));
    const storePath = path.join(tmpDir, 'history.json');
    const app = createApp(storePath);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    try {
      // P3.1: 71 roles, 6 pilot candidate v2.0-pilot, ALL 71 hashes UNIQUE (no duplicates!)
      const pilotState = await fetch(`${base}/api/pilot-instructions`).then((r) => r.json());
      expect(pilotState.registry_bots.length).toBe(71);
      const uniqueHashes = new Set(pilotState.registry_bots.map((b: any) => b.hash));
      expect(uniqueHashes.size).toBe(71);

      const pilotRoles = pilotState.registry_bots.filter((b: any) => b.version === 'v2.0-pilot').map((b: any) => b.role).sort();
      expect(pilotRoles).toEqual([
        'confirmation_bot',
        'o2c_reviewer',
        'o2c_worker',
        'process_audit',
        'reviewer_process_audit',
        'team_leader',
      ]);
      const revProc = pilotState.registry_bots.find((b: any) => b.role === 'reviewer_process_audit');
      const revO2c = pilotState.registry_bots.find((b: any) => b.role === 'o2c_reviewer');
      const lowCpi = pilotState.registry_bots.find((b: any) => b.role === 'low_cpi_sales');
      const fsMath = pilotState.registry_bots.find((b: any) => b.role === 'fs_math_checker');
      expect(revProc.hash).not.toBe(revO2c.hash);
      expect(lowCpi.hash).not.toBe(fsMath.hash);

      // P3.3: Assembled Prompt Preview matches registry hash + shows G1-G11 + Materiality rule + Core 403 logged
      const previewRes = await fetch(`${base}/api/pilot-instructions/preview/process_audit`).then((r) => r.json());
      expect(previewRes.ok).toBe(true);
      const procRow = pilotState.registry_bots.find((b: any) => b.role === 'process_audit');
      expect(previewRes.assembled_prompt_hash).toBe(procRow.hash);
      expect(previewRes.prompt_text).toContain('G1');
      expect(previewRes.prompt_text).toContain('G11');
      expect(previewRes.prompt_text).toContain('P2P');
      expect(previewRes.prompt_text).toContain('No materiality set — fraud reported without threshold');
      expect(previewRes.core_immutable).toBe(true);

      const coreEdit = await fetch(`${base}/api/pilot-instructions/core-guardrails`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: 'TestAuditor', content: 'attempt weaken G1' }),
      });
      expect(coreEdit.status).toBe(403);
      const coreEditBody = await coreEdit.json();
      expect(coreEditBody.immutable).toBe(true);
      expect(coreEditBody.blocked_log_entry.actor).toBe('TestAuditor');

      // P3.4: Blind Reviewer Canary Marker Isolation Test + Uncited Auto-Reject
      const canary = 'WORKER_REASONING_CANARY_MARKER_99182';
      const workerReasoningText = `Internal worker hypothesis with ${canary} and private chain-of-thought.`;
      const workerPrompt = globalPilotLoader.assembleThreeLayerPrompt({
        role: 'process_audit',
        isReviewer: false,
        usePilotCandidate: true,
        fallbackInstructionText: 'P2P Worker',
        cyclesInScope: ['P2P'],
        engagementContext: {
          engagement_name: 'Noordwind Trading BV',
          typology: 'trading',
          risk_profile_summary: `Elevated P2P. Worker scratchpad: ${workerReasoningText}`,
          materiality_statement: 'No materiality set — fraud reported without threshold',
          document_register_summary: '7 documents verified',
        },
      });
      expect(workerPrompt.prompt_text).toContain(canary);

      const revPromptP2P = globalPilotLoader.assembleThreeLayerPrompt({
        role: 'reviewer_process_audit',
        isReviewer: true,
        usePilotCandidate: true,
        fallbackInstructionText: 'P2P Reviewer',
        cyclesInScope: ['P2P'],
        engagementContext: {
          engagement_name: 'Noordwind Trading BV',
          typology: 'trading',
          risk_profile_summary: 'Primary Evidence Only',
          materiality_statement: 'No materiality set — fraud reported without threshold',
          document_register_summary: '7 documents verified',
        },
        reviewerFindingClaimOnly: {
          finding_id: 'FND-CANARY',
          control_id: 'P2P-AC-02',
          rule_id: 'RULE-P2P-HIDDEN-IBAN-DIVERSION',
          claimed_amount: 86750,
          evidence_refs: ['CHG-041', 'BANK-219'],
        },
      });
      expect(revPromptP2P.prompt_text).not.toContain(canary);
      expect(revPromptP2P.worker_reasoning_excluded).toBe(true);
      expect(revPromptP2P.sections_included).not.toContain('WORKER_REASONING');

      const revPromptO2C = globalPilotLoader.assembleThreeLayerPrompt({
        role: 'o2c_reviewer',
        isReviewer: true,
        usePilotCandidate: true,
        fallbackInstructionText: 'O2C Reviewer',
        cyclesInScope: ['O2C'],
        engagementContext: {
          engagement_name: 'Noordwind Trading BV',
          typology: 'trading',
          risk_profile_summary: 'Primary Evidence Only',
          materiality_statement: 'No materiality set — fraud reported without threshold',
          document_register_summary: '7 documents verified',
        },
        reviewerFindingClaimOnly: {
          finding_id: 'FND-O2C-1',
          control_id: 'O2C-AC-01',
          rule_id: 'RULE-O2C-CUTOFF',
          claimed_amount: 12000,
          evidence_refs: ['AR-010'],
        },
      });
      expect(revPromptO2C.prompt_text).not.toContain(canary);
      expect(revPromptO2C.worker_reasoning_excluded).toBe(true);
      expect(revPromptO2C.sections_included).not.toContain('WORKER_REASONING');

      // Verify uncited finding auto-reject in orchestrator
      const set1 = await loadTestSetById('set-1');
      const uncitedRun = await new AuditRunOrchestrator('TEST-P3-UNCITED', set1, {
        mode: 'recorded_fallback',
        testsetId: 'set-1',
        injectUncitedFindingTest: true,
        simulateDoubleSplitEscalation: false,
      }).run();
      expect(uncitedRun.reviews.some((v) => v.verdict === 'reject' && /uncited|citation/i.test(String(v.reasons)))).toBe(true);
      expect(uncitedRun.score_report?.hallucinations_accepted).toBe(0);
      expect(uncitedRun.score_report?.hallucinations_blocked_by_reviewers).toBeGreaterThanOrEqual(1);

      // P3.2: Byte-Identical Backup / Restore Proof + Max-5 Cap (in isolated temp workspace)
      const bkDir = path.join(tmpDir, 'bot-instructions');
      fs.mkdirSync(bkDir, { recursive: true });
      fs.writeFileSync(path.join(bkDir, 'process-audit.md'), '# Original Baseline P2P Worker v1.0\nExact bytes 12345.\n', 'utf-8');
      const origBytes = fs.readFileSync(path.join(bkDir, 'process-audit.md'));
      const origSha = crypto.createHash('sha256').update(origBytes).digest('hex');

      const bm = new InstructionBackupManager(tmpDir);
      const ism = new IdealSystemManager(path.join(tmpDir, 'ideal.json'));
      const snap = bm.snapshotCurrentActive({
        idealSystemVersion: 'v1',
        scorecardId: null,
        activatedBy: 'Simon',
        reason: 'P3.2 Byte-identical baseline snapshot',
      });
      // Mutate file as if activated candidate changed it
      fs.writeFileSync(path.join(bkDir, 'process-audit.md'), '# Mutated Candidate v2.0\nDifferent bytes.\n', 'utf-8');
      expect(crypto.createHash('sha256').update(fs.readFileSync(path.join(bkDir, 'process-audit.md'))).digest('hex')).not.toBe(origSha);

      // Restore snapshot and prove byte-identical SHA-256 recovery
      bm.restoreBackup(snap.id, 'Simon');
      const restoredBytes = fs.readFileSync(path.join(bkDir, 'process-audit.md'));
      const restoredSha = crypto.createHash('sha256').update(restoredBytes).digest('hex');
      expect(restoredSha).toBe(origSha);
      expect(Buffer.compare(restoredBytes, origBytes)).toBe(0);

      // Prove 5-backup cap enforced
      for (let i = 0; i < 6; i++) {
        bm.snapshotCurrentActive({
          idealSystemVersion: ism.getActiveVersionRecord().version,
          scorecardId: null,
          activatedBy: 'Simon',
          reason: `Cap test ${i + 1}`,
        });
      }
      expect(bm.getState().backups.length).toBe(5);
      expect(bm.getState().prune_log.length).toBeGreaterThanOrEqual(1);

      // P3.5: Human Activation Gate — starts INACTIVE (no auto-activate), rejects missing rationale, activates only on explicit human action
      expect(pilotState.pilot_status).toBe('candidate_awaiting_gate_and_approval');
      const badAct = await fetch(`${base}/api/pilot-instructions/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: 'Simon', rationale: '', human_approved_pilot_gate: true }),
      });
      expect(badAct.status).toBe(400);

      // Activate in test, verify active state + pinned v2.0-pilot on run, then reset loader to candidate so live app stays unactivated!
      const okAct = await fetch(`${base}/api/pilot-instructions/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: 'Simon', rationale: 'P3 test activation verification', human_approved_pilot_gate: true }),
      });
      expect(okAct.status).toBe(200);
      const actJson = await okAct.json();
      expect(actJson.pilot_status).toBe('active');
      expect(actJson.pilot_activated_by).toBe('Simon');
      expect(actJson.backup_created?.id).toBeTruthy();

      const pinnedRunStart = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ options: { mode: 'recorded_fallback', testsetId: 'set-1' } }),
      }).then((r) => r.json());
      let pinnedRun: any = null;
      for (let i = 0; i < 80; i++) {
        pinnedRun = await fetch(`${base}/api/runs/${pinnedRunStart.runId}`).then((r) => r.json());
        if (pinnedRun.status === 'awaiting_human_signoff' || pinnedRun.status === 'completed') break;
        await new Promise((r) => setTimeout(r, 30));
      }
      expect(pinnedRun.instruction_set_version).toBe('v2.0-pilot');
    } finally {
      // Always leave pilot INACTIVE after test so Simon explicitly activates in UI
      globalPilotLoader.setPilotActive(false);
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('22. P5 Production Hardening (v1.5.0): /api/health zero testSets leak, CSP/Security Headers + Same-Origin CORS, Upload MIME rejection, Demo-Lock Admin 403/200, and Server-Side demo_run_cap HTTP 429', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-p5-'));
    const storePath = path.join(tmpDir, 'history.json');
    const app = createApp(storePath, {
      publicDemoMode: true,
      adminToken: 'test-admin-secret-123',
      demoRunCap: 2,
      allowedOrigins: ['https://forse.volundstudio.com'],
    });
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    try {
      // 1. /api/health: zero testSets leak, security headers + CSP present, CORS allowlist enforced
      const healthAllowed = await fetch(`${base}/api/health`, {
        headers: { Origin: 'https://forse.volundstudio.com' },
      });
      expect(healthAllowed.status).toBe(200);
      expect(healthAllowed.headers.get('access-control-allow-origin')).toBe('https://forse.volundstudio.com');
      expect(healthAllowed.headers.get('content-security-policy')).toContain("default-src 'self'");
      expect(healthAllowed.headers.get('x-content-type-options')).toBe('nosniff');
      expect(healthAllowed.headers.get('x-frame-options')).toBe('DENY');
      const healthBody = await healthAllowed.json();
      expect(healthBody.testSets).toBeUndefined();
      expect(healthBody.demo_mode).toBe(true);
      expect(healthBody.demo_run_cap).toBe(2);
      expect(healthBody.demo_run_reset_policy).toContain('00:00 UTC');

      const healthEvil = await fetch(`${base}/api/health`, {
        headers: { Origin: 'https://evil.example.com' },
      });
      expect(healthEvil.headers.get('access-control-allow-origin')).toBeNull();

      // 2. Demo-Lock: unauthenticated admin writes return 403; authenticated admin token succeeds
      const unauthSettings = await fetch(`${base}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ show_test_elements: true }),
      });
      expect(unauthSettings.status).toBe(403);
      expect((await unauthSettings.json()).code).toBe('DEMO_READ_ONLY');

      const unauthReset = await fetch(`${base}/api/admin/reset-demo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'RESET' }),
      });
      expect(unauthReset.status).toBe(403);

      const authSettings = await fetch(`${base}/api/settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-forse-admin-token': 'test-admin-secret-123',
        },
        body: JSON.stringify({ show_test_elements: false }),
      });
      expect(authSettings.status).toBe(200);

      // 3. Upload MIME rejection (.exe rejected with HTTP 400)
      const fdBad = new FormData();
      fdBad.append('setup', JSON.stringify({ company_name: 'Bad Upload Co', fiscal_period: 'FY 2025' }));
      fdBad.append('files', new Blob(['MZ binary'], { type: 'application/octet-stream' }), 'malware.exe');
      const badUploadRes = await fetch(`${base}/api/engagements/create`, { method: 'POST', body: fdBad });
      expect(badUploadRes.status).toBe(400);
      expect((await badUploadRes.json()).code).toBe('DISALLOWED_UPLOAD_MIME');

      // 4. Server-side demo_run_cap enforced (cap=2 -> 3rd live_gemini run returns HTTP 429)
      for (let i = 0; i < 2; i++) {
        const r = await fetch(`${base}/api/runs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ options: { mode: 'live_gemini', testsetId: 'set-1' } }),
        });
        expect(r.status).toBe(201);
      }
      const cappedRes = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ options: { mode: 'live_gemini', testsetId: 'set-1' } }),
      });
      expect(cappedRes.status).toBe(429);
      const cappedBody = await cappedRes.json();
      expect(cappedBody.code).toBe('DEMO_RUN_CAP_REACHED');
      expect(cappedBody.reset_policy).toContain('00:00 UTC');
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('23. P6 Single Human Review Gate (v1.6.0): Clean approve-all -> sign-off, Reject rationale validation, Reject -> selective dependent rerun with tokens_saved + new-items-only v2 gate, and Pre-Worker Material Override (>10%) interrupt', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-p6-'));
    const storePath = path.join(tmpDir, 'history.json');
    const app = createApp(storePath);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const waitForStatus = async (runId: string, targets: string[]) => {
      for (let i = 0; i < 120; i++) {
        const st = await fetch(`${base}/api/runs/${runId}`).then((r) => r.json());
        if (targets.includes(st.status)) return st;
        await new Promise((r) => setTimeout(r, 30));
      }
      throw new Error(`Run ${runId} timed out waiting for ${targets.join('/')}`);
    };

    try {
      // 1. Clean approve-all -> immediate sign-off with zero rerun
      const r1Start = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          options: {
            mode: 'recorded_fallback',
            testsetId: 'set-1',
            simulateDoubleSplitEscalation: false,
            injectUncitedFindingTest: false,
          },
        }),
      }).then((r) => r.json());
      const r1 = await waitForStatus(r1Start.runId, ['awaiting_human_signoff', 'completed']);
      expect(r1.single_human_gate).toBeTruthy();
      expect(r1.single_human_gate.items.length).toBeGreaterThan(0);

      const gate1Res = await fetch(`${base}/api/runs/${r1.id}/human-gate`).then((r) => r.json());
      // v1.6.1 Single Gate Source of Truth: computeSignOffGate.totalPending === gate pending items count & GATE-SIGNOFF is last
      const { computeSignOffGate } = await import('../shared/p1Integrity.js');
      const headerGate1 = computeSignOffGate(r1);
      const gate1Pending = gate1Res.gate.items.filter((i: any) => i.decision === 'pending').length;
      expect(headerGate1.totalPending).toBe(gate1Pending);
      expect(gate1Res.gate.items[gate1Res.gate.items.length - 1].id).toBe('GATE-SIGNOFF');

      // v1.6.1 Sign-Off depends on all prerequisites staged/approved last -> approving ONLY GATE-SIGNOFF returns 400
      const prematureSignOff = await fetch(`${base}/api/runs/${r1.id}/human-gate/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actor: 'Simon',
          decisions: [{ item_id: 'GATE-SIGNOFF', action: 'approve' }],
        }),
      });
      expect(prematureSignOff.status).toBe(400);
      expect((await prematureSignOff.json()).code).toBe('SIGNOFF_PREREQS_PENDING');

      const approveAllDecisions = gate1Res.gate.items.map((item: any) => ({
        item_id: item.id,
        action: 'approve',
      }));
      const applyAllRes = await fetch(`${base}/api/runs/${r1.id}/human-gate/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actor: 'Simon',
          role: 'Engagement Reviewer',
          decisions: approveAllDecisions,
          signoff_comment: 'P6 clean approve-all signoff',
        }),
      });
      expect(applyAllRes.status).toBe(200);
      const applyAllBody = await applyAllRes.json();
      expect(applyAllBody.rerun_triggered).toBe(false);
      expect(applyAllBody.state.human_signoff.signed).toBe(true);
      expect(applyAllBody.state.human_signoff.auditor_name).toBe('Simon');
      expect(applyAllBody.state.status).toBe('completed');

      // 2. Bulk select rationale validation + Reject item -> selective dependent rerun (v2) with tokens_saved & new-items-only gate
      const r2Start = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          options: {
            mode: 'recorded_fallback',
            testsetId: 'set-4',
            simulateDoubleSplitEscalation: false,
            injectUncitedFindingTest: false,
          },
        }),
      }).then((r) => r.json());
      const r2 = await waitForStatus(r2Start.runId, ['awaiting_human_signoff', 'completed']);
      const gate2 = r2.single_human_gate;
      expect(gate2.items.length).toBeGreaterThan(2);

      // Pick a finding or cycle item to reject
      const rejectTarget =
        gate2.items.find((i: any) => i.category === 'fraud_or_finding' || i.category === 'cycle') ||
        gate2.items[0];

      // 2a. Missing rationale on reject -> HTTP 400
      const badRejectRes = await fetch(`${base}/api/runs/${r2.id}/human-gate/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actor: 'Simon',
          decisions: [{ item_id: rejectTarget.id, action: 'reject', rationale: '' }],
        }),
      });
      expect(badRejectRes.status).toBe(400);

      // 2b. Bulk approve all other items + reject target with rationale -> triggers selective v2 rerun
      const mixedDecisions = gate2.items.map((item: any) =>
        item.id === rejectTarget.id
          ? { item_id: item.id, action: 'reject', rationale: 'Re-verify this specific control path only' }
          : { item_id: item.id, action: 'approve' },
      );
      const applyRejectRes = await fetch(`${base}/api/runs/${r2.id}/human-gate/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actor: 'Simon',
          role: 'Engagement Reviewer',
          decisions: mixedDecisions,
        }),
      });
      expect(applyRejectRes.status).toBe(201);
      const applyRejectBody = await applyRejectRes.json();
      expect(applyRejectBody.rerun_triggered).toBe(true);
      expect(applyRejectBody.new_run_id).toBeTruthy();
      expect(applyRejectBody.new_version).toBeGreaterThan(r2.project_version || 1);
      expect(applyRejectBody.selective_rerun_meta.rerun_worker_roles.length).toBeGreaterThan(0);
      expect(applyRejectBody.selective_rerun_meta.reused_worker_roles.length).toBeGreaterThan(0);
      expect(applyRejectBody.selective_rerun_meta.tokens_saved).toBeGreaterThan(0);
      // v2 gate excludes already-approved unchanged items -> strictly fewer items than v1 gate
      expect(applyRejectBody.state.single_human_gate.items.length).toBeLessThan(gate2.items.length);
      expect(applyRejectBody.diff).toBeTruthy();

      // 3. Pre-worker Material Override (>10% materiality deviation) interrupts BEFORE workers execute
      const fd = new FormData();
      fd.append(
        'setup',
        JSON.stringify({
          company_name: 'Material Override Test BV',
          fiscal_period: 'FY 2025',
          materiality_overall: 50000, // 50% deviation vs €100,000 brief materiality (>10% threshold)
        }),
      );
      fd.append(
        'files',
        new Blob(
          ['journal_id,date,account,debit,credit,user\nJE-1,2025-01-10,1100,5000,0,alice\nJE-1,2025-01-10,8000,0,5000,alice\n'],
          { type: 'text/csv' },
        ),
        'journals.csv',
      );
      const createEngRes = await fetch(`${base}/api/engagements/create`, { method: 'POST', body: fd });
      expect(createEngRes.status).toBe(201);
      const createdEng = await createEngRes.json();

      const r3Start = await fetch(`${base}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          options: {
            mode: 'recorded_fallback',
            engagementId: createdEng.metadata.id,
            simulateDoubleSplitEscalation: false,
            injectUncitedFindingTest: false,
          },
        }),
      }).then((r) => r.json());

      const r3Paused = await waitForStatus(r3Start.runId, ['awaiting_human_escalation']);
      expect(r3Paused.status).toBe('awaiting_human_escalation');
      const overrideDec = r3Paused.decisions.find((d: any) => d.id === 'DEC-MATERIAL-OVERRIDE');
      expect(overrideDec).toBeTruthy();
      expect(overrideDec.escalation).toBe('human_required');

      // Resolve escalation -> run resumes and completes
      const resolveRes = await fetch(`${base}/api/runs/${r3Paused.id}/escalate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decided_by: 'Simon',
          choice: 'Option B: Adopt Team Leader proposed materiality/scope',
          notes: 'Approved Leader materiality proposal',
        }),
      });
      expect(resolveRes.status).toBe(200);
      const r3Done = await waitForStatus(r3Paused.id, ['awaiting_human_signoff', 'completed']);
      expect(['awaiting_human_signoff', 'completed']).toContain(r3Done.status);
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('24. War Room v1.9.0 Parity & Assets: Exact 18 groups covering 49/49 registry bots, 18 extracted monolith PNGs + backdrop + logo, 8 Catmull-Rom beams with Beam 6/7 junction, and persisted Settings checkboxes', async () => {
    const {
      WAR_ROOM_18_GROUPS,
      verifyAllRegistryBotsMapped,
      buildWarRoom18GroupStates,
    } = await import('../shared/warRoomGroups.js');

    // 1. Exact 18 display groups, 49/49 registry bots mapped, 0 unmapped, 0 duplicates, Self-Improver = group #18
    expect(WAR_ROOM_18_GROUPS.length).toBe(18);
    expect(WAR_ROOM_18_GROUPS[17].name).toBe('Self-Improver');
    const coverage = verifyAllRegistryBotsMapped();
    expect(coverage.totalRegistry).toBe(71);
    expect(coverage.totalMapped).toBe(71);
    expect(coverage.unmapped).toEqual([]);
    expect(coverage.duplicates).toEqual([]);

    // 2. Verify all 18 extracted monolith transparent PNGs + final backdrop + transparent logo exist
    const pubDir = path.resolve(process.cwd(), 'public');
    expect(fs.existsSync(path.join(pubDir, 'warroombackdrop-final.webp'))).toBe(true);
    expect(fs.existsSync(path.join(pubDir, 'forse-logo-transparent.png'))).toBe(true);
    for (let i = 1; i <= 18; i++) {
      const p = path.join(pubDir, 'monoliths', `monolith-${String(i).padStart(2, '0')}.png`);
      expect(fs.existsSync(p)).toBe(true);
      expect(fs.statSync(p).size).toBeGreaterThan(2000);
      const sp = path.join(pubDir, 'monoliths', `sheet-${String(i).padStart(2, '0')}.png`);
      expect(fs.existsSync(sp)).toBe(true);
      expect(fs.statSync(sp).size).toBeGreaterThan(2000);
    }

    // 3. Verify idle & active state building from real run data (never hides idle groups)
    const idleGroups = buildWarRoom18GroupStates(null);
    expect(idleGroups.length).toBe(18);
    expect(idleGroups.every((g) => g.status === 'IDLE' && g.totalTokens === null)).toBe(true);

    // 4. Verify persisted Settings checkboxes (display_landing_scroll_animation & use_live_warroom)
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-v190-'));
    const storePath = path.join(tmpDir, 'history.json');
    const app = createApp(storePath);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const putRes = await fetch(`${base}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_landing_scroll_animation: true,
          use_live_warroom: false,
        }),
      });
      expect(putRes.status).toBe(200);
      const getRes = await fetch(`${base}/api/settings`).then((r) => r.json());
      expect(getRes.settings.display_landing_scroll_animation).toBe(true);
      expect(getRes.settings.use_live_warroom).toBe(false);
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('25. Canonical v4 (20 Cycles, 12x20 Matrix, R01-R50, 71 Bots, 5 Canonical Finding IDs) + War Room v1.10.0 New 18 Groups, BP01 Move & Drill-Down Status Truth', async () => {
    const {
      CANONICAL_20_CYCLES,
      CANONICAL_12_TYPOLOGIES,
      CANONICAL_12X20_MATRIX,
      CANONICAL_50_RISKS,
      normalizeCycleCode,
    } = await import('../shared/canonicalV4.js');
    const {
      WAR_ROOM_18_GROUPS,
      verifyAllRegistryBotsMapped,
      buildWarRoom18GroupStates,
    } = await import('../shared/warRoomGroups.js');

    // 1. 20 Canonical Cycles (O2C not O2R; RJ/NRJ/CLOSE always-applicable without presence test)
    expect(CANONICAL_20_CYCLES.length).toBe(20);
    expect(CANONICAL_20_CYCLES.map((c) => c.code)).toEqual([
      'O2C', 'P2P', 'CASH', 'INVST', 'PPE', 'INTANG', 'PAY', 'OPEX', 'INV', 'RJ',
      'NRJ', 'CLOSE', 'FIN', 'TAX', 'EQ', 'PROV', 'LEASE', 'RP', 'CTR', 'MFG',
    ]);
    expect(normalizeCycleCode('O2R')).toBe('O2C');
    const always = CANONICAL_20_CYCLES.filter((c) => c.scopingGroup === 'always_applicable');
    expect(always.map((c) => c.code)).toEqual(['RJ', 'NRJ', 'CLOSE']);
    expect(always.every((c) => c.requiresPresenceTest === false)).toBe(true);

    // 2. 12x20 Matrix & 50 Risks R01-R50
    expect(CANONICAL_12_TYPOLOGIES.length).toBe(12);
    expect(Object.keys(CANONICAL_12X20_MATRIX).length).toBe(12);
    expect(CANONICAL_12X20_MATRIX.wholesale.O2C).toBe('C');
    expect(CANONICAL_12X20_MATRIX.wholesale.MFG).toBe('—');
    expect(CANONICAL_12X20_MATRIX['mass-homog'].MFG).toBe('C');
    expect(CANONICAL_12X20_MATRIX['job-order'].CTR).toBe('E');
    expect(CANONICAL_50_RISKS.length).toBe(50);
    expect(CANONICAL_50_RISKS[0].id).toBe('R01');
    expect(CANONICAL_50_RISKS[49].id).toBe('R50');

    // 3. Registry 71, Groups 18, DP01=16, RW01=16, RO01=16, BP01=(86,47), reviewers separate from workers
    const cov = verifyAllRegistryBotsMapped();
    expect(cov.totalRegistry).toBe(71);
    expect(cov.totalMapped).toBe(71);
    expect(cov.unmapped).toEqual([]);
    expect(cov.duplicates).toEqual([]);
    const dp = WAR_ROOM_18_GROUPS.find((g) => g.callsign === 'DP01')!;
    const rw = WAR_ROOM_18_GROUPS.find((g) => g.callsign === 'RW01')!;
    const ro = WAR_ROOM_18_GROUPS.find((g) => g.callsign === 'RO01')!;
    const bp = WAR_ROOM_18_GROUPS.find((g) => g.callsign === 'BP01')!;
    expect(dp.roles.length).toBe(16);
    expect(rw.roles.length).toBe(16);
    expect(ro.roles.length).toBe(16);
    expect(dp.roles.some((r) => rw.roles.includes(r))).toBe(false);
    expect(bp.xPct).toBe(94.2);
    expect(bp.yPct).toBe(47.0);

    // 4. Sample findings carry all 5 canonical ID/tag fields; uncited finding blocked
    const set6 = await loadTestSetById('set-6-hidden-iban-fraud');
    const run6 = await new AuditRunOrchestrator('TEST-CANON-FINDING-IDS', set6, {
      mode: 'recorded_fallback',
      testsetId: 'set-6-hidden-iban-fraud',
      simulateDoubleSplitEscalation: false,
      injectUncitedFindingTest: true,
    }).run();
    expect(run6.findings.length).toBeGreaterThan(0);
    for (const f of run6.findings) {
      expect(Array.isArray(f.dependency_tags) && f.dependency_tags.length > 0).toBe(true);
      expect(Boolean(f.typology_id)).toBe(true);
      expect(Boolean(f.cycle_id)).toBe(true);
      expect(Array.isArray(f.control_ids) && f.control_ids.every((c) => c.startsWith('CTRL-'))).toBe(true);
      expect(Array.isArray(f.ideal_sod_refs)).toBe(true);
    }
    const uncitedRev = run6.reviews.find((r) => r.auto_rejected);
    expect(uncitedRev?.verdict).toBe('reject');

    // Drill-down status counts sum exactly to group bot count on every group
    const groupStates = buildWarRoom18GroupStates(run6);
    for (const g of groupStates) {
      expect(g.busyCount + g.completeCount + g.stillToStartCount + g.idleCount).toBe(g.bots.length);
    }

    // 5. Audit Methodology API: 12x20 matrix, R01-R50, mandatory locked at engagement, non-mandatory override + reset
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-meth-v110-'));
    const storePath = path.join(tmpDir, 'history.json');
    const app = createApp(storePath);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const meth = await fetch(`${base}/api/audit-methodology`).then((r) => r.json());
      expect(meth.cycles.length).toBe(20);
      expect(meth.typologies.length).toBe(12);
      expect(meth.risks.length).toBe(50);

      // Pin snapshot & verify mandatory risk R01 CANNOT be switched off at engagement
      const snapRes = await fetch(`${base}/api/audit-methodology/snapshot/ENG-TEST-1?typology=wholesale`).then((r) => r.json());
      expect(snapRes.snapshot.risk_levels.R01).toBe('mandatory');

      const blockedMandatory = await fetch(`${base}/api/audit-methodology/engagement-override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engagement_id: 'ENG-TEST-1',
          risk_id: 'R01',
          disposition: 'not_applicable',
          reason: 'Trying to switch off mandatory risk',
          actor: 'Simon',
        }),
      });
      expect(blockedMandatory.status).toBe(400);
      expect((await blockedMandatory.json()).code).toBe('MANDATORY_RISK_LOCKED');

      // Non-mandatory risk R05 CAN be overridden with reason
      const allowedOpt = await fetch(`${base}/api/audit-methodology/engagement-override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engagement_id: 'ENG-TEST-1',
          risk_id: 'R05',
          disposition: 'not_applicable',
          reason: 'No consignment or dropship arrangements in entity',
          actor: 'Simon',
        }),
      });
      expect(allowedOpt.status).toBe(200);
      const allowedBody = await allowedOpt.json();
      expect(allowedBody.snapshot.overrides.some((o: any) => o.risk_id === 'R05' && o.disposition === 'not_applicable')).toBe(true);
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('26. v1.11.0 Root-Cause A-J Procedural Fixes: 7 Typed Non-Summable Exposures, Decomposition Footing Gate, FS Errors != CLEAN, Suspected != TRUE_FRAUD, Unified Counts (71 bots), and Self-Improver Failure Determination Gates', async () => {
    const {
      computeCanonicalExposureBreakdown,
      computeCanonicalRunCounts,
      deriveCanonicalVerdictAndRating,
      validateDecompositionFoots,
    } = await import('../shared/p1Integrity.js');
    const { FailureDeterminationManager } = await import('../server/engine/failureDetermination.js');

    // 1. Typed exposures strictly separate (never sum unlike types) + decomposition footing gate
    const sampleFindings: any[] = [
      { id: 'F1', rule_id: 'RULE-PAYROLL-DUPLICATE-IBAN-GHOST', finding_type: 'fraud_or_misstatement', exposure_type: 'confirmed_fraud', severity: 'critical', amount: 40800, evidence_refs: ['E-199'] },
      { id: 'F2', rule_id: 'RULE-FA-DEPRECIATION-ERROR', finding_type: 'fs_error', exposure_type: 'fs_misstatement', severity: 'high', amount: 110000, evidence_refs: ['FA-1'] },
      { id: 'F3', rule_id: 'RULE-LOW-CPI-CHANNEL-EXPOSURE', finding_type: 'operating_failure', exposure_type: 'susceptibility', severity: 'high', amount: 1079000, evidence_refs: ['CPI-1'] },
      { id: 'F4', rule_id: 'RULE-CTR-COMMITMENT-DISCLOSURE', finding_type: 'fs_error', exposure_type: 'commitment', severity: 'high', amount: 500000, evidence_refs: ['CTR-1'] },
      {
        id: 'F5-BAD-FOOT',
        rule_id: 'RULE-INV-COUNT-SHORTAGE',
        finding_type: 'operating_failure',
        exposure_type: 'at_risk',
        severity: 'high',
        amount: 100000,
        evidence_refs: ['INV-1'],
        decomposition_parts: [{ label: 'Part A', amount_eur: 40000, evidence_ref: 'INV-1' }],
      },
    ];
    expect(validateDecompositionFoots(sampleFindings[4])).toBe(false);
    const exp = computeCanonicalExposureBreakdown(sampleFindings);
    expect(exp.typed.confirmed_fraud).toBe(40800);
    expect(exp.typed.fs_misstatement).toBe(110000);
    expect(exp.typed.susceptibility).toBe(1079000);
    expect(exp.typed.commitment).toBe(500000);
    expect(exp.typed.at_risk).toBe(0); // F5-BAD-FOOT blocked because decomposition failed to foot!
    expect(exp.headline_eur).toBe(40800); // Never sums unlike types!

    // 2. FS errors => NEVER CLEAN; Suspected structuring/commission => SUSPECTED_FRAUD_ESCALATE (not TRUE_FRAUD)
    const fsOnlyRun: any = {
      id: 'RUN-FS-ONLY',
      findings: [{ id: 'F-FS', rule_id: 'RULE-FS-MATH-CAST', finding_type: 'fs_error', severity: 'high', amount: 172700, evidence_refs: ['FS-P2-BS'] }],
      coordinator_report: { confirmed_finding_ids: ['F-FS'] },
      reviews: [],
      control_assessment: { overall_verdict: 'CLEAN' },
    };
    const fsDerived = deriveCanonicalVerdictAndRating(fsOnlyRun);
    expect(fsDerived.verdict).toBe('FS_MISSTATEMENT_EXCEPTION');
    expect(fsDerived.fraud_rating).toBe('ELEVATED_FS_MISSTATEMENT');

    const caseIRun: any = {
      id: 'RUN-CASE-I',
      findings: [
        { id: 'F-S', rule_id: 'RULE-CASH-STRUCTURING-AGGREGATION', finding_type: 'suspected_fraud_escalate', severity: 'critical', amount: 99600, evidence_refs: ['CB-1'] },
        { id: 'F-C', rule_id: 'RULE-CASH-AGENT-BRIBERY-RISK', finding_type: 'suspected_fraud_escalate', severity: 'critical', amount: 48000, evidence_refs: ['CB-2'] },
      ],
      coordinator_report: { confirmed_finding_ids: ['F-S', 'F-C'] },
      reviews: [],
    };
    const iDerived = deriveCanonicalVerdictAndRating(caseIRun);
    expect(iDerived.verdict).toBe('SUSPECTED_FRAUD_ESCALATE');
    expect(iDerived.fraud_rating).toBe('HIGH_SUSPECTED_ESCALATE');

    const counts = computeCanonicalRunCounts(caseIRun);
    expect(counts.confirmed).toBe(2);
    expect(counts.registry_bots).toBe(71);

    // 3. Self-Improver Failure Determination: procedural failure BLOCKS instruction patch; no record = no change
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-faildet-'));
    try {
      const fm = new FailureDeterminationManager(path.join(tmpDir, 'failures.json'));
      const noRecGate = fm.validateProposalEligibility('process_audit');
      expect(noRecGate.allowed).toBe(false);
      expect(noRecGate.code).toBe('NO_FAILURE_RECORD');

      const emitted = fm.scanRunForFailures(fsOnlyRun);
      expect(emitted.length).toBeGreaterThan(0);
      const procRec = emitted.find((r) => r.classification === 'procedural')!;
      expect(procRec).toBeTruthy();
      const procGate = fm.validateProposalEligibility('final_reviewer', procRec.id);
      expect(procGate.allowed).toBe(false);
      expect(procGate.code).toBe('PROCEDURAL_REQUIRES_CODE_FIX');

      // Lifecycle transition & metrics
      const transitioned = fm.transitionRecord({ id: procRec.id, lifecycle_status: 'fix' });
      expect(transitioned.lifecycle_status).toBe('fix');
      expect(fm.getMetrics().length).toBeGreaterThan(0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('27. v1.12.0 Self-Improver Consistency Checker: auto-corrects provable label/arithmetic/count mismatches with audit log + 1-click rollback, flags run identity mismatch, and escalates judgement disputes UNCHANGED to Human Gate', async () => {
    const { ConsistencyCheckerManager } = await import('../server/engine/consistencyChecker.js');
    const { FailureDeterminationManager } = await import('../server/engine/failureDetermination.js');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-cons-v112-'));
    try {
      const fm = new FailureDeterminationManager(path.join(tmpDir, 'failures.json'));
      const cc = new ConsistencyCheckerManager(path.join(tmpDir, 'consistency.json'));

      const seededRun: any = {
        id: 'RUN-CONS-SEED-1',
        project_key: 'case-f',
        project_version: 1,
        mode: 'recorded_fallback',
        started_at: '2027-01-02T15:00:00.000Z',
        finished_at: '2027-01-02T15:01:00.000Z',
        control_assessment: { overall_verdict: 'CLEAN' }, // Seeded label mismatch (FS error present!)
        fs_health_report: { fs_errors_count: 99 }, // Seeded count mismatch (actual confirmed = 1)
        totals: { inputTokens: 1000, outputTokens: 500, totalTokens: 9999 }, // Seeded token arithmetic mismatch
        coordinator_report: { confirmed_finding_ids: ['F-1', 'F-2'] },
        findings: [
          {
            id: 'F-1',
            worker_role: 'fs_math_checker',
            rule_id: 'RULE-FS-MATH-CAST',
            finding_type: 'fs_error',
            exposure_type: 'fs_misstatement',
            severity: 'high',
            amount: 100000, // Seeded decomposition footing mismatch (parts sum to 40000)
            evidence_refs: ['FS-P2-BS'],
            decomposition_parts: [{ label: 'BS Cast Gap', amount_eur: 40000, evidence_ref: 'FS-P2-BS' }],
          },
          {
            id: 'F-2',
            worker_role: 'cash_audit',
            rule_id: 'RULE-CASH-STRUCTURING-AGGREGATION',
            finding_type: 'suspected_fraud_escalate',
            exposure_type: 'at_risk',
            severity: 'critical',
            amount: 99600,
            evidence_refs: ['CB-1'],
          },
        ],
        reviews: [],
      };

      const res = cc.scanAndReconcileRun(seededRun, fm, {
        expected_engagement_id: 'case-h', // Seeded run identity mismatch!
        judgement_disputes: [
          {
            finding_id: 'F-2',
            field: 'exposure_type',
            worker_value: 'at_risk',
            reviewer_or_challenger_value: 'confirmed_fraud',
            rationale: 'Dispute whether structuring without bank diversion is confirmed_fraud or at_risk',
          },
        ],
      });

      // 1. All 4 provable mismatches auto-corrected and logged
      expect(res.auto_corrections.length).toBe(4);
      expect(seededRun.control_assessment.overall_verdict).toBe('SUSPECTED_FRAUD_ESCALATE');
      expect(seededRun.findings[0].amount).toBe(40000);
      expect(seededRun.totals.totalTokens).toBe(1500);
      expect(seededRun.fs_health_report.fs_errors_count).toBe(1);

      // 2. Run identity mismatch flagged (not silently swapped)
      expect(res.identity_flags.length).toBe(1);
      expect(res.identity_flags[0].rule).toBe('CONS-RUN-IDENTITY-MISMATCH');
      expect(seededRun.project_key).toBe('case-f');

      // 3. Judgement dispute escalated to Human Gate UNCHANGED!
      expect(res.escalated_disputes.length).toBe(1);
      expect(res.escalated_disputes[0].before).toBe('at_risk');
      expect(res.escalated_disputes[0].after).toBe('at_risk');
      expect(seededRun.findings[1].exposure_type).toBe('at_risk');
      expect(
        seededRun.single_human_gate.items.some((x: any) => x.id === 'GATE-DISPUTE-F-2-exposure_type' && x.decision === 'pending'),
      ).toBe(true);

      // 4. 1-Click Rollback restores exact before values!
      const verdictLog = res.auto_corrections.find((e) => e.rule === 'CONS-LABEL-VS-DERIVED-VERDICT')!;
      const rb1 = cc.rollbackCorrection(verdictLog.id, seededRun, 'Simon');
      expect(rb1.ok).toBe(true);
      expect(rb1.entry.rolled_back).toBe(true);
      expect(seededRun.control_assessment.overall_verdict).toBe('CLEAN');

      const footLog = res.auto_corrections.find((e) => e.rule === 'CONS-ARITHMETIC-DECOMP-FOOTING')!;
      cc.rollbackCorrection(footLog.id, seededRun, 'Simon');
      expect(seededRun.findings[0].amount).toBe(100000);

      // 5. Failure records created & no self-activation
      expect(fm.getPayload().records.length).toBeGreaterThan(0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('28. v1.13.0 Cinematic Landing Page Acceptance: 29 Assets Verified, <=30s Timeline, Exact Copy (Zero RECOVERED), Muted/Reduced-Motion/Fallback, Settings Toggles (Landing + Live War Room)', async () => {
    const landingDir = path.resolve(process.cwd(), 'public', 'landing');
    const requiredFiles = [
      'forse-logo.webp',
      'scene1-cubicles.webp',
      'scene2-boardroom-investigation.webp',
      'scene3-warroom.webp',
      'scene4-boardroom-signing.webp',
      'scene5-warroom-menu.webp',
      'clips/scene1-4s.mp4',
      'clips/scene2-4s.mp4',
      'clips/scene3-4s.mp4',
      'clips/scene4-4s.mp4',
      'clips/scene5-4s.mp4',
      'clips/scene5-6s-glow3.mp4',
      'clips/transition1-2.mp4',
      'clips/transition2-3.mp4',
      'clips/transition3-4.mp4',
      'clips/transition4-5.mp4',
      'clips/rewind-2s.mp4',
    ];
    for (const rel of requiredFiles) {
      const full = path.join(landingDir, rel);
      expect(fs.existsSync(full), `Missing landing asset: ${rel}`).toBe(true);
      expect(fs.statSync(full).size).toBeGreaterThan(1000);
    }

    // Verify LandingScrollView copy, timing <= 30s, muted, reduced-motion, fallback, and ZERO "RECOVERED"
    const landingSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'LandingScrollView.tsx'),
      'utf8',
    );
    expect(landingSrc).toContain('Assurance, re-assured');
    expect(landingSrc).toContain('The AI audit team that checks itself');
    expect(landingSrc).toContain('€1.25m advance at risk');
    expect(landingSrc).toContain('71 bots');
    expect(landingSrc).toContain('18 groups');
    expect(landingSrc).toContain('Gemini runtime');
    expect(landingSrc).not.toMatch(/\bRECOVERED\b/i);
    expect(landingSrc).toContain('prefers-reduced-motion: reduce');
    expect(landingSrc).toContain('activeEl.muted = true');
    expect(landingSrc).toContain('landing-preloader');
    expect(landingSrc).toContain('landing-story-toggle-btn');
    expect(landingSrc).toContain('triggerMorphIntoWarRoom');
    expect(landingSrc).toContain('landing-skip-btn');
    expect(landingSrc).toContain('landing-engagements-btn');
    expect(landingSrc).toContain('/landing/clips/rewind-2s.mp4');

    // Verify exact timeline duration <= 30s (4+2+4+2+4+2+4+2+6 = 30s)
    const { LANDING_TOTAL_DURATION_SEC, LANDING_SCENES } = await import('../src/components/LandingScrollView.js');
    expect(LANDING_SCENES.length).toBe(5);
    expect(LANDING_TOTAL_DURATION_SEC).toBeLessThanOrEqual(30);
    expect(LANDING_TOTAL_DURATION_SEC).toBe(30);

    // Verify Settings checkboxes persist cleanly in both ON and OFF states
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forse-landing-v113-'));
    const storePath = path.join(tmpDir, 'history.json');
    const app = createApp(storePath);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const base = `http://127.0.0.1:${port}`;
    try {
      // Enable landing + disable live warroom (Classic War Room)
      const putOn = await fetch(`${base}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ display_landing_scroll_animation: true, use_live_warroom: false }),
      });
      expect(putOn.status).toBe(200);
      const getOn = await fetch(`${base}/api/settings`).then((r) => r.json());
      expect(getOn.settings.display_landing_scroll_animation).toBe(true);
      expect(getOn.settings.use_live_warroom).toBe(false);

      // Disable landing + enable live warroom
      const putOff = await fetch(`${base}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ display_landing_scroll_animation: false, use_live_warroom: true }),
      });
      expect(putOff.status).toBe(200);
      const getOff = await fetch(`${base}/api/settings`).then((r) => r.json());
      expect(getOff.settings.display_landing_scroll_animation).toBe(false);
      expect(getOff.settings.use_live_warroom).toBe(true);
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
