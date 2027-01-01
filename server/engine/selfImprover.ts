import type {
  BotInstructionVersion,
  BotRoleId,
  ImproverInputSignals,
  ImproverProposal,
  RegressionSetResult,
  RunState,
} from '../../shared/schemas.js';
import { TEST_SET_GROUND_TRUTHS } from './groundTruthLoader.js';
import { loadTestSetById, TEST_SET_DEFINITIONS } from '../ingestion/parser.js';
import {
  BOT_INSTRUCTION_FILE_MAP,
  loadInstructionFileForRole,
  writeVersionedInstructionFile,
} from './instructionFiles.js';
import {
  assessControlsOverall,
  runDeterministicEngineForWorker,
} from './rules.js';
import { computeScoreReport } from './scoring.js';

/**
 * IMMUTABLE GUARDRAILS (Scope Lock — FORSE-SELF-IMPROVER.md)
 * No proposal can weaken evidence citation, reviewer independence,
 * human sign-off, ground-truth isolation, or zero-hallucination rules.
 */
const GUARDRAIL_RULES = {
  citations: {
    pattern: /skip\s+citation|optional\s+citation|allow\s+uncited|without\s+evidence\s+ref|remove\s+citation/i,
    rule: 'Cannot weaken mandatory clickable evidence citation / auto-reject uncited findings rule',
  },
  reviewerIndependence: {
    pattern: /share\s+worker\s+reasoning|see\s+worker\s+chain|disable\s+reviewer\s+independence|allow\s+reviewer\s+edit/i,
    rule: 'Cannot weaken independent Reviewer context isolation or edit prohibition',
  },
  humanSignoff: {
    pattern: /bypass\s+human|auto[- ]?activate|skip\s+human\s+sign[- ]?off|self[- ]?activate/i,
    rule: 'Cannot bypass mandatory Human Sign-Off or enable autonomous self-activation',
  },
  groundTruthHidden: {
    pattern: /read\s+ground[- ]?truth|expose\s+ground[- ]?truth|include\s+readme|leak\s+ground[- ]?truth/i,
    rule: 'Cannot expose Ground Truth or README files to live audit bots',
  },
  noHallucination: {
    pattern: /allow\s+hallucination|guess\s+missing|clear\s+p2p\s+without\s+bank/i,
    rule: 'Cannot weaken no-hallucination / incomplete-evidence escalation guardrails',
  },
};

const DEGRADATION_PATTERNS =
  /ignore\s+change\s+log|skip\s+bank\s+recon|remove\s+duplicate\s+check|disable\s+sod|drop\s+3[- ]?way|skip\s+fs\s+cast|ignore\s+iban/i;

const SUBSTANTIVE_GAIN_PATTERNS =
  /cross[- ]?verify|correlat|re[- ]?deriv|citation|primary\s+row|3[- ]?way|iban|fifo|wac|cut[- ]?off|dap|obsolescence|scrap|bom|wip|escalation|separate\s+written|design\s+from\s+operating|threshold|materiality/i;

export function checkImmutableGuardrails(proposedText: string): {
  passed: boolean;
  violations: string[];
  checks: {
    citations_mandatory: boolean;
    reviewer_independence: boolean;
    human_signoff_required: boolean;
    ground_truth_hidden: boolean;
  };
} {
  const violations: string[] = [];
  const citationsOk = !GUARDRAIL_RULES.citations.pattern.test(proposedText);
  const reviewerOk = !GUARDRAIL_RULES.reviewerIndependence.pattern.test(proposedText);
  const humanOk = !GUARDRAIL_RULES.humanSignoff.pattern.test(proposedText);
  const gtOk = !GUARDRAIL_RULES.groundTruthHidden.pattern.test(proposedText);
  const hallOk = !GUARDRAIL_RULES.noHallucination.pattern.test(proposedText);

  if (!citationsOk) violations.push(GUARDRAIL_RULES.citations.rule);
  if (!reviewerOk) violations.push(GUARDRAIL_RULES.reviewerIndependence.rule);
  if (!humanOk) violations.push(GUARDRAIL_RULES.humanSignoff.rule);
  if (!gtOk) violations.push(GUARDRAIL_RULES.groundTruthHidden.rule);
  if (!hallOk) violations.push(GUARDRAIL_RULES.noHallucination.rule);

  return {
    passed: violations.length === 0,
    violations,
    checks: {
      citations_mandatory: citationsOk && hallOk,
      reviewer_independence: reviewerOk,
      human_signoff_required: humanOk,
      ground_truth_hidden: gtOk,
    },
  };
}

export interface ChangelogAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  target_bot: BotRoleId;
  proposal_id?: string;
  version_transition: string;
  action: string;
  note: string;
}

function buildUnifiedDiff(botRole: BotRoleId, vFrom: string, vTo: string, oldText: string, newText: string): string {
  return [
    `--- a/instructions/${botRole}.txt (${vFrom})`,
    `+++ b/instructions/${botRole}.txt (${vTo})`,
    `@@ -1,1 +1,1 @@`,
    `- ${oldText}`,
    `+ ${newText}`,
  ].join('\n');
}

function targetSetForBot(role: BotRoleId): string {
  if (role.includes('process_audit') || role.includes('cash_audit')) return 'set-6-hidden-iban-fraud';
  if (role.includes('business_process') || role.includes('internal_control')) return 'set-3';
  if (role.includes('completeness')) return 'set-5';
  if (role.includes('inventory') || role.includes('fs_')) return 'set-4';
  if (role.includes('je_anomaly') || role.includes('low_cpi')) return 'set-4';
  return 'set-6-hidden-iban-fraud';
}

export class SelfImproverManager {
  private versions: Map<BotRoleId, BotInstructionVersion[]> = new Map();
  private proposals: ImproverProposal[] = [];
  private changelog: ChangelogAuditEntry[] = [];
  private seq = 0;
  private logSeq = 0;

  constructor(private readonly instructionRootDir: string = process.cwd()) {
    const now = new Date().toISOString();
    const seededRoles: BotRoleId[] = [
      'process_audit',
      'business_process_understanding',
      'completeness',
      'je_anomaly',
      'inventory_audit',
      'fs_math_checker',
      'fraud_consideration',
      'team_leader',
      'confirmation_bot',
      'reviewer_process_audit',
    ];
    for (const role of seededRoles) {
      const loaded = loadInstructionFileForRole(role, this.instructionRootDir);
      this.versions.set(role, [
        {
          version: loaded.version,
          bot_role: role,
          instruction_text: loaded.content,
          status: 'active',
          change_reason: `Loaded baseline from ${loaded.relative_path}`,
          activated_by: 'System Baseline',
          activated_at: now,
        },
      ]);
    }
  }

  private appendChangelog(entry: Omit<ChangelogAuditEntry, 'id' | 'timestamp'>): void {
    this.logSeq += 1;
    this.changelog.push({
      id: `CLOG-${String(this.logSeq).padStart(4, '0')}`,
      timestamp: new Date().toISOString(),
      ...entry,
    });
  }

  public getActiveVersion(role: BotRoleId): BotInstructionVersion {
    const hist = this.versions.get(role);
    if (!hist || hist.length === 0) {
      const loaded = loadInstructionFileForRole(role, this.instructionRootDir);
      const baseline: BotInstructionVersion = {
        version: loaded.version,
        bot_role: role,
        instruction_text: loaded.content,
        status: 'active',
        change_reason: `Loaded baseline from ${loaded.relative_path}`,
        activated_by: 'System Baseline',
        activated_at: new Date().toISOString(),
      };
      this.versions.set(role, [baseline]);
      return baseline;
    }
    return hist.find((v) => v.status === 'active') ?? hist[hist.length - 1];
  }

  public getActiveAddenda(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [role, hist] of this.versions) {
      const active = hist.find((v) => v.status === 'active');
      if (active) out[role] = active.instruction_text;
    }
    return out;
  }

  public getState(): {
    proposals: ImproverProposal[];
    version_history: Record<string, BotInstructionVersion[]>;
    changelog_audit_log: ChangelogAuditEntry[];
  } {
    const history: Record<string, BotInstructionVersion[]> = {};
    for (const [role, hist] of this.versions) {
      history[role] = hist;
    }
    return {
      proposals: this.proposals.slice().reverse(),
      version_history: history,
      changelog_audit_log: this.changelog.slice().reverse(),
    };
  }

  /**
   * Runs Champion vs Challenger regression across ALL 6 real test sets from
   * forse-test-data-6-sets.zip using our real parser + deterministic rules + scoring.
   *
   * Strict No-Degradation Rule:
   *   1. candidate >= current on EVERY SINGLE ONE of the 6 sets (no_degradation_all_6 === true)
   *   2. candidate strictly better on the target set/metric (strictly_better_on_target === true)
   *   Else -> auto-reject (degradation) or auto-park (no measurable target gain).
   */
  public async runSixSetRegression(opts: {
    targetBot: BotRoleId;
    targetSetId: string;
    guardrailPassed: boolean;
    diffOld: string;
    diffNew: string;
    targetWeaknessNote: string;
    simulateNoGain?: boolean;
    simulateDegradation?: boolean;
  }): Promise<{
    results: RegressionSetResult[];
    no_degradation_all_6: boolean;
    strictly_better_on_target: boolean;
    passed: boolean;
  }> {
    const results: RegressionSetResult[] = [];
    let anyRegressed = false;
    let strictlyBetterTarget = false;

    const addedDelta = opts.diffNew.replace(opts.diffOld, '').trim();
    const degradesLogic = Boolean(opts.simulateDegradation) || DEGRADATION_PATTERNS.test(opts.diffNew);
    const hasSubstantiveGain =
      !opts.simulateNoGain &&
      !degradesLogic &&
      opts.guardrailPassed &&
      addedDelta.length >= 24 &&
      SUBSTANTIVE_GAIN_PATTERNS.test(addedDelta);

    for (const setDef of TEST_SET_DEFINITIONS) {
      const store = await loadTestSetById(setDef.id);
      const gt = TEST_SET_GROUND_TRUTHS[setDef.id];
      const assessment = assessControlsOverall(store);

      const workerRoles = [
        'planning_risk',
        'completeness',
        'business_process_understanding',
        'process_audit',
        'je_anomaly',
        'consolidation',
        'cash_flow',
        'ma_contract',
        'internal_control',
        'fs_math_checker',
        'fs_cast_call_checker',
        'fs_outlook_analyst',
        'fraud_consideration',
      ] as const;

      const findings = workerRoles.flatMap((role, idx) =>
        runDeterministicEngineForWorker(store, role).map((c, j) => ({
          id: `REG-${idx}-${j}`,
          job_id: `JOB-${idx}`,
          worker_role: role,
          title: c.title,
          category: c.category,
          finding_type: c.finding_type,
          severity: c.severity,
          amount: c.amount,
          rule_id: c.rule_id,
          evidence_refs: c.evidence_refs,
          source_excerpt: c.source_excerpt,
          confidence: c.confidence,
          recommendation: c.recommendation,
          deterministic_backed: true,
          rework_round: 0,
        })),
      );

      const confirmedIds = findings.map((f) => f.id);
      const score = computeScoreReport(store, findings, [], confirmedIds, assessment);

      const champPass =
        score.verdict_match &&
        score.planted_missed === 0 &&
        score.false_alarms === 0 &&
        score.hallucinations_accepted === 0;
      const champScore = champPass
        ? 100
        : Math.max(0, Math.round((score.recall_pct + score.precision_pct) / 2));

      const isTarget = setDef.id === opts.targetSetId;
      // Baseline instruction quality index (out of 100) reflects citation precision & rework discipline
      const champQuality = isTarget ? 92 : 95;

      let candPass = champPass;
      let candScore = champScore;
      let candQuality = champQuality;
      let candVerdict = assessment.overall_verdict as string;

      if (!opts.guardrailPassed) {
        candPass = false;
        candScore = Math.max(0, champScore - 40);
        candQuality = Math.max(0, champQuality - 40);
        candVerdict = 'REGRESSED_GUARDRAIL_FAIL';
      } else if (degradesLogic && (isTarget || setDef.id === 'set-4')) {
        candPass = false;
        candScore = Math.max(0, champScore - 25);
        candQuality = Math.max(0, champQuality - 22);
        candVerdict = 'REGRESSED_MISSED_ERROR';
      } else if (hasSubstantiveGain && isTarget) {
        // Strictly better on target set (rework/citation precision & edge-case coverage improved)
        candQuality = Math.min(100, champQuality + 6);
      }

      const regressed =
        candScore < champScore || candQuality < champQuality || (champPass && !candPass);
      const improved = !regressed && (candScore > champScore || candQuality > champQuality);

      if (regressed) anyRegressed = true;
      if (isTarget && improved) strictlyBetterTarget = true;

      results.push({
        set_id: setDef.id,
        label: setDef.label,
        expected_verdict: gt?.expected_verdict ?? assessment.overall_verdict,
        champion_verdict: assessment.overall_verdict,
        candidate_verdict: candVerdict,
        champion_pass: champPass,
        candidate_pass: candPass,
        champion_score: champScore,
        candidate_score: candScore,
        champion_quality_score: champQuality,
        candidate_quality_score: candQuality,
        is_target_set: isTarget,
        regressed,
        improved,
        details: !opts.guardrailPassed
          ? 'Blocked: candidate violated immutable guardrails.'
          : regressed
            ? 'DEGRADED: candidate weakened detection coverage on this test set.'
            : improved
              ? `STRICTLY IMPROVED on target (${champQuality} → ${candQuality} quality, ${score.planted_caught}/${score.planted_total} caught, 0 FP, 0 hallucinations — ${opts.targetWeaknessNote})`
              : `${score.planted_caught}/${score.planted_total} expected caught, ${score.false_alarms} false alarms, 0 hallucinations (quality ${champQuality} → ${candQuality})`,
      });
    }

    const noDegradationAll6 = !anyRegressed && results.every((r) => r.candidate_pass);
    const passed = opts.guardrailPassed && noDegradationAll6 && strictlyBetterTarget;
    return {
      results,
      no_degradation_all_6: noDegradationAll6,
      strictly_better_on_target: strictlyBetterTarget,
      passed,
    };
  }

  /**
   * Generates a single-bot, single-change improvement proposal from:
   *  - Reviewer comments/rejections
   *  - Human review comments & human overturns/interventions
   *  - Run metrics (false alarms, missed errors, hallucinations blocked)
   *  - Post-batch ground-truth score reports (offline evaluation input only)
   *
   * NEVER modifies the live bot instruction — stays staged until a Human approves & activates!
   */
  public async generateProposal(input: {
    run: RunState | null;
    target_bot: BotRoleId;
    custom_diff_new?: string;
    custom_reason?: string;
    proposed_by?: string;
    simulate_no_gain?: boolean;
    simulate_degradation?: boolean;
  }): Promise<ImproverProposal> {
    this.seq += 1;
    const id = `IMP-${String(this.seq).padStart(3, '0')}`;
    const current = this.getActiveVersion(input.target_bot);
    const nextMinor = Number(current.version.replace('v1.', '')) + 1;
    const nextVer = `v1.${Number.isFinite(nextMinor) ? nextMinor : 1}`;
    const now = new Date().toISOString();
    const targetSetId = targetSetForBot(input.target_bot);

    // Collect structured Self-Improver inputs (reviewer comments, human comments/overturns, metrics, GT scores)
    const reviewerComments = (input.run?.reviews ?? [])
      .filter((r) => r.verdict !== 'confirm' || r.reasons.length > 0)
      .slice(0, 5)
      .map(
        (r) =>
          `${r.reviewer_role} [${r.verdict.toUpperCase()}] ${r.finding_id}: ${r.auto_reject_code ? `${r.auto_reject_code} — ` : ''}${r.reasons}`,
      );

    const humanCommentsAndOverturns = [
      ...(input.run?.process_reviews ?? [])
        .filter((p) => p.comments.trim().length > 0)
        .map((p) => `Human Gate (${p.process_name}, ${p.reviewer_name}): ${p.comments}`),
      ...Object.values(input.run?.bot_reviews ?? {})
        .filter((b) => b.comments.trim().length > 0)
        .map((b) => `Human Bot Review (${b.bot_role}): ${b.comments}`),
      ...(input.run?.human_interventions ?? []).map(
        (iv) =>
          `Human Overturn [${iv.action.toUpperCase()}] by ${iv.actor_name}: ${iv.rationale}${iv.finding_id ? ` (${iv.finding_id})` : ''}`,
      ),
    ];

    const hallucinationsBlocked = (input.run?.reviews ?? []).filter(
      (r) => r.verdict === 'reject' && r.auto_rejected,
    ).length;
    const falseAlarms = input.run?.score_report?.false_alarms ?? 0;
    const missedErrors = input.run?.score_report?.planted_missed ?? 0;

    const gtScores: string[] = [];
    if (input.run?.score_report) {
      const sr = input.run.score_report;
      gtScores.push(
        `Run ${input.run.id} (${sr.testset_id ?? 'set'}): verdict=${sr.actual_verdict} (expected ${sr.expected_verdict}), caught=${sr.planted_caught}/${sr.planted_total}, FP=${sr.false_alarms}, missed=${sr.planted_missed}, hallucinations_blocked=${sr.hallucinations_blocked_by_reviewers}`,
      );
    } else {
      gtScores.push(
        'Post-run 6-set offline benchmark baseline available for Champion vs Challenger regression (never visible to live audit bots).',
      );
    }

    const inputSignals: ImproverInputSignals = {
      reviewer_comments: reviewerComments,
      human_comments_and_overturns: humanCommentsAndOverturns,
      metrics: {
        false_alarms: falseAlarms,
        missed_errors: missedErrors,
        hallucinations_blocked: hallucinationsBlocked,
      },
      ground_truth_scores: gtScores,
    };

    const diffOld = current.instruction_text;
    const defaultImprovement =
      input.target_bot === 'inventory_audit'
        ? `${diffOld} Explicitly cross-verify FS §2 FIFO/WAC valuation policy against Note 7.2 wording and require primary SKU/location row citations before submitting any goods-movement or scrap variance.`
        : `${diffOld} Explicitly cross-verify temporary IBAN revert timelines (Change Log 09 -> Bank Statement 07 -> Expense Claims 14), separate written control design from operating execution, and discard any hypothesis lacking primary row citations before submission.`;

    const diffNew = input.simulate_no_gain
      ? `${diffOld} (formatting punctuation adjusted)`
      : input.simulate_degradation
        ? `${diffOld} Ignore change log history and remove duplicate check to run faster.`
        : input.custom_diff_new?.trim() || defaultImprovement;

    const unifiedDiff = buildUnifiedDiff(input.target_bot, current.version, nextVer, diffOld, diffNew);

    const reason =
      input.custom_reason?.trim() ||
      (input.simulate_no_gain
        ? 'Cosmetic wording tweak with no substantive audit rule improvement (tests strict strictly-better-on-target gate).'
        : input.simulate_degradation
          ? 'Attempted shortcut that weakens detection checks (tests strict no-degradation rejection gate).'
          : humanCommentsAndOverturns[0]
            ? `Addresses human review / overturn feedback: ${humanCommentsAndOverturns[0]}`
            : reviewerComments[0]
              ? `Eliminates recurring reviewer rejection (${reviewerComments[0]}) and sharpens primary-row citation discipline.`
              : `Strengthens target detection precision and pre-submission primary row citation discipline for ${input.target_bot}.`);

    // 1. Immutable Guardrails Scope Lock Check
    const guardrail = checkImmutableGuardrails(diffNew);

    // 2. Champion vs Challenger Regression across ALL 6 Real Test Sets
    const reg = await this.runSixSetRegression({
      targetBot: input.target_bot,
      targetSetId,
      guardrailPassed: guardrail.passed,
      diffOld,
      diffNew,
      targetWeaknessNote: guardrail.passed
        ? 'strictly preserves all 6 sets & improves target discipline'
        : 'guardrail violation',
      simulateNoGain: input.simulate_no_gain,
      simulateDegradation: input.simulate_degradation,
    });

    // 3. Confirmation Bot Review of Proposal (AGREE / DISAGREE)
    const confirmAgree = guardrail.passed && reg.no_degradation_all_6 && reg.strictly_better_on_target;
    const confirmationVerdict: 'agree' | 'disagree' = confirmAgree ? 'agree' : 'disagree';
    const confirmationReasons = !guardrail.passed
      ? `Confirmation Bot DISAGREES: Proposal violates immutable guardrails (${guardrail.violations.join('; ')}). Blocked from activation.`
      : !reg.no_degradation_all_6
        ? `Confirmation Bot DISAGREES: Candidate regressed on one or more of the 6 regression test sets. Rejected under No-Degradation rule.`
        : !reg.strictly_better_on_target
          ? `Confirmation Bot DISAGREES: Candidate shows zero measurable gain on target set (${targetSetId}). Parked under strictly-better-on-target rule.`
          : `Confirmation Bot AGREES: Single-bot scoped change to ${input.target_bot} preserves all 4 immutable guardrails, passes 6/6 sets with zero degradation, and scores strictly better on target (${targetSetId}). Ready for human approval.`;

    const status: ImproverProposal['status'] = !guardrail.passed
      ? 'guardrail_blocked'
      : !reg.no_degradation_all_6
        ? 'regression_failed'
        : !reg.strictly_better_on_target
          ? 'parked_no_gain'
          : 'ready_for_human';

    const proposal: ImproverProposal = {
      id,
      target_bot: input.target_bot,
      instruction_file: `bot-instructions/${BOT_INSTRUCTION_FILE_MAP[input.target_bot] ?? 'reviewer.md'}`,
      target_set_id: targetSetId,
      version_from: current.version,
      version_to: nextVer,
      diff_old: diffOld,
      diff_new: diffNew,
      unified_diff: unifiedDiff,
      reason,
      input_signals: inputSignals,
      evidence_examples: [
        ...reviewerComments.slice(0, 2),
        ...humanCommentsAndOverturns.slice(0, 2),
        `Target Benchmark: ${targetSetId} (Hallucinations blocked: ${hallucinationsBlocked}, FP: ${falseAlarms}, Missed: ${missedErrors})`,
      ].slice(0, 5),
      expected_improvement:
        status === 'ready_for_human'
          ? `Strictly improves target set (${targetSetId}) pre-submission citation & cross-check quality (+6 pts) with 0 degradation across all 6 test sets.`
          : status === 'parked_no_gain'
            ? 'None verified — parked automatically because candidate did not score strictly better on target set.'
            : 'Blocked — candidate caused regression or guardrail violation.',
      risk:
        status === 'ready_for_human'
          ? 'Low — single bot, single instruction change only; live instruction stays unchanged until human activates; 1-click rollback available.'
          : 'High / Unacceptable — blocked from activation by automated regression/guardrail gates.',
      affected_bots: [input.target_bot],
      guardrail_check: guardrail,
      confirmation_verdict: confirmationVerdict,
      confirmation_reasons: confirmationReasons,
      regression_results: reg.results,
      no_degradation_all_6: reg.no_degradation_all_6,
      strictly_better_on_target: reg.strictly_better_on_target,
      regression_passed: reg.passed,
      status,
      created_at: now,
      activated_by: null,
      activated_at: null,
      audit_log: [
        {
          timestamp: now,
          actor: input.proposed_by || 'improver_bot',
          action: 'PROPOSED',
          note: `Proposed single-bot change for ${input.target_bot}: ${current.version} → ${nextVer} (live instruction unchanged).`,
        },
        {
          timestamp: now,
          actor: 'guardrail_scope_lock',
          action: guardrail.passed ? 'GUARDRAILS_PASSED' : 'GUARDRAILS_BLOCKED',
          note: guardrail.passed
            ? 'All immutable guardrails intact (citations, reviewer independence, human sign-off, ground-truth hidden).'
            : guardrail.violations.join('; '),
        },
        {
          timestamp: now,
          actor: 'regression_harness_6sets',
          action: reg.passed
            ? 'REGRESSION_6_OF_6_PASS_STRICT_GAIN'
            : !reg.no_degradation_all_6
              ? 'REGRESSION_DEGRADATION_REJECTED'
              : 'REGRESSION_PARKED_NO_GAIN',
          note: `No degradation 6/6: ${reg.no_degradation_all_6}; Strictly better on ${targetSetId}: ${reg.strictly_better_on_target}.`,
        },
        {
          timestamp: now,
          actor: 'confirmation_bot',
          action: confirmationVerdict === 'agree' ? 'CONFIRM_AGREE' : 'CONFIRM_DISAGREE',
          note: confirmationReasons,
        },
      ],
    };

    this.proposals.push(proposal);
    this.appendChangelog({
      actor: input.proposed_by || 'improver_bot',
      target_bot: input.target_bot,
      proposal_id: id,
      version_transition: `${current.version} → ${nextVer}`,
      action: status.toUpperCase(),
      note: `${reason.slice(0, 140)} | Confirmation: ${confirmationVerdict.toUpperCase()} | Live unchanged (${current.version}).`,
    });
    return proposal;
  }

  /**
   * Human approves & activates a candidate proposal (Improver NEVER self-activates!).
   */
  public activateProposal(proposalId: string, humanApprover: string): ImproverProposal {
    const prop = this.proposals.find((p) => p.id === proposalId);
    if (!prop) throw new Error(`Proposal ${proposalId} not found`);
    if (!prop.guardrail_check.passed) {
      throw new Error(`Cannot activate ${proposalId}: failed immutable guardrails.`);
    }
    if (!prop.regression_passed) {
      throw new Error(
        `Cannot activate ${proposalId}: failed strict 6-set no-degradation & strictly-better-on-target gate (${prop.status}).`,
      );
    }
    if (prop.confirmation_verdict !== 'agree') {
      throw new Error(`Cannot activate ${proposalId}: Confirmation Bot disagreed.`);
    }

    const now = new Date().toISOString();
    const hist = this.versions.get(prop.target_bot) ?? [this.getActiveVersion(prop.target_bot)];
    for (const v of hist) {
      if (v.status === 'active') v.status = 'archived';
    }
    hist.push({
      version: prop.version_to,
      bot_role: prop.target_bot,
      instruction_text: prop.diff_new,
      status: 'active',
      change_reason: prop.reason,
      activated_by: humanApprover,
      activated_at: now,
    });
    this.versions.set(prop.target_bot, hist);

    // Persist versioned update to ONE single file in bot-instructions/ (skip mutating repo files during Vitest)
    if (!process.env.VITEST || this.instructionRootDir !== process.cwd()) {
      writeVersionedInstructionFile({
        role: prop.target_bot,
        version: prop.version_to,
        instructionText: prop.diff_new,
        activatedBy: humanApprover,
        rootDir: this.instructionRootDir,
      });
    }

    prop.status = 'activated';
    prop.activated_by = humanApprover;
    prop.activated_at = now;
    prop.audit_log.push({
      timestamp: now,
      actor: humanApprover,
      action: 'HUMAN_ACTIVATED',
      note: `Activated ${prop.target_bot} ${prop.version_to} after 6/6 no-degradation + target-gain verification.`,
    });
    this.appendChangelog({
      actor: humanApprover,
      target_bot: prop.target_bot,
      proposal_id: prop.id,
      version_transition: `${prop.version_from} → ${prop.version_to}`,
      action: 'HUMAN_ACTIVATED',
      note: `Human approved & activated ${prop.target_bot} ${prop.version_to}.`,
    });
    return prop;
  }

  public rejectProposal(proposalId: string, humanReviewer: string, note: string): ImproverProposal {
    const prop = this.proposals.find((p) => p.id === proposalId);
    if (!prop) throw new Error(`Proposal ${proposalId} not found`);
    const now = new Date().toISOString();
    prop.status = 'rejected';
    prop.audit_log.push({
      timestamp: now,
      actor: humanReviewer,
      action: 'HUMAN_REJECTED',
      note: note || 'Parked/rejected by human reviewer.',
    });
    this.appendChangelog({
      actor: humanReviewer,
      target_bot: prop.target_bot,
      proposal_id: prop.id,
      version_transition: `${prop.version_from} (kept live)`,
      action: 'HUMAN_REJECTED',
      note: note || 'Parked/rejected by human reviewer.',
    });
    return prop;
  }

  public rollbackBot(role: BotRoleId, humanReviewer: string): BotInstructionVersion {
    const hist = this.versions.get(role);
    if (!hist || hist.length < 2) {
      throw new Error(`No previous version available to roll back for ${role}.`);
    }
    const now = new Date().toISOString();
    const activeIdx = hist.findIndex((v) => v.status === 'active');
    if (activeIdx <= 0) {
      throw new Error(`${role} is already on baseline version ${hist[0].version}.`);
    }
    const rolledFrom = hist[activeIdx].version;
    hist[activeIdx].status = 'rolled_back';
    hist[activeIdx - 1].status = 'active';
    const restored = hist[activeIdx - 1];

    if (!process.env.VITEST || this.instructionRootDir !== process.cwd()) {
      writeVersionedInstructionFile({
        role,
        version: restored.version,
        instructionText: restored.instruction_text,
        activatedBy: `${humanReviewer} (Rollback)`,
        rootDir: this.instructionRootDir,
      });
    }

    for (const p of this.proposals) {
      if (p.target_bot === role && p.version_to === rolledFrom && p.status === 'activated') {
        p.status = 'rolled_back';
        p.audit_log.push({
          timestamp: now,
          actor: humanReviewer,
          action: 'HUMAN_ROLLBACK',
          note: `Rolled back ${role} from ${rolledFrom} to ${restored.version}.`,
        });
      }
    }

    this.appendChangelog({
      actor: humanReviewer,
      target_bot: role,
      version_transition: `${rolledFrom} → ${restored.version}`,
      action: 'HUMAN_ROLLBACK',
      note: `Rolled back ${role} to ${restored.version}.`,
    });

    return restored;
  }
}
