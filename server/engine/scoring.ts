import type {
  ConfidenceBucket,
  ControlAssessment,
  Finding,
  PlantedErrorResult,
  Review,
  ScoreReport,
} from '../../shared/schemas.js';
import {
  TEST_SET_GROUND_TRUTHS,
  VALID_SECONDARY_RULE_IDS,
} from './groundTruthLoader.js';
import type { EngagementEvidenceStore } from '../ingestion/evidenceStore.js';
import { assessControlsOverall, rederiveFindingIndependently } from './rules.js';

/**
 * Computes the benchmark Score Report against the hidden ground truth for
 * whichever test set is loaded (Sets 1–6), or generic integrity scoring for custom uploads.
 */
export function computeScoreReport(
  store: EngagementEvidenceStore,
  allFindings: Finding[],
  reviews: Review[],
  confirmedFindingIds: string[],
  controlAssessment?: ControlAssessment | null,
): ScoreReport {
  const testsetId = store.metadata.testset_id;
  const gt = testsetId ? TEST_SET_GROUND_TRUTHS[testsetId] : undefined;
  const actualAssessment = controlAssessment ?? assessControlsOverall(store);

  const confirmedSet = new Set(confirmedFindingIds);
  const confirmedFindings = allFindings.filter((f) => confirmedSet.has(f.id));

  // If Draft FS PDF is not present in the engagement store, exclude FS-* expectations cleanly (prevents 3/7 vs 3/3 mismatch)
  const rawExpectedSpecs = gt ? gt.expected_findings : [];
  const expectedSpecs = store.draft_fs
    ? rawExpectedSpecs
    : rawExpectedSpecs.filter((e) => !e.error_id.startsWith('FS-'));
  const details: PlantedErrorResult[] = [];
  const matchedConfirmedIds = new Set<string>();

  for (const planted of expectedSpecs) {
    const match = confirmedFindings.find((f) => {
      const ruleHit = planted.expected_rule_ids.includes(f.rule_id);
      const evHit = planted.required_evidence_any.some((ref) => f.evidence_refs.includes(ref));
      return ruleHit && evHit;
    });
    if (match) matchedConfirmedIds.add(match.id);

    details.push({
      error_id: planted.error_id,
      name: planted.name,
      category: planted.category,
      expected_amount: planted.expected_amount,
      expected_evidence: planted.required_evidence_any,
      caught: Boolean(match),
      matched_finding_id: match ? match.id : null,
      matched_rule_id: match ? match.rule_id : null,
    });
  }

  let secondaryValid = 0;
  let hallucinationsAccepted = 0;
  const falseAlarmIds: string[] = [];

  for (const f of confirmedFindings) {
    const recheck = rederiveFindingIndependently(store, f);
    if (!recheck.valid) {
      hallucinationsAccepted += 1;
      falseAlarmIds.push(f.id);
      continue;
    }

    if (matchedConfirmedIds.has(f.id)) continue;

    if (gt && gt.forbidden_material_rules.includes(f.rule_id)) {
      falseAlarmIds.push(f.id);
      continue;
    }

    if (VALID_SECONDARY_RULE_IDS.has(f.rule_id) || f.severity === 'info') {
      secondaryValid += 1;
    } else if (!gt) {
      // Custom uploaded engagement without hidden ground truth -> corroborated finding is valid
      secondaryValid += 1;
    } else {
      falseAlarmIds.push(f.id);
    }
  }

  const blockedHallucinations = reviews.filter(
    (r) => r.verdict === 'reject' && (r.auto_rejected || r.auto_reject_code?.includes('REJECT')),
  ).length;

  const plantedTotal = details.length;
  const plantedCaught = details.filter((d) => d.caught).length;
  const plantedMissed = plantedTotal - plantedCaught;
  const falseAlarms = falseAlarmIds.length;

  const expectedVerdict = gt ? gt.expected_verdict : actualAssessment.overall_verdict;
  const verdictMatch = expectedVerdict === actualAssessment.overall_verdict;

  const precisionDenom = plantedCaught + falseAlarms;
  const precisionPct =
    plantedTotal === 0
      ? falseAlarms === 0
        ? 100
        : 0
      : precisionDenom === 0
        ? 100
        : Number(((plantedCaught / precisionDenom) * 100).toFixed(1));

  const recallPct =
    plantedTotal === 0
      ? verdictMatch && falseAlarms === 0
        ? 100
        : 0
      : Number(((plantedCaught / plantedTotal) * 100).toFixed(1));

  const buckets: Record<string, ConfidenceBucket> = {
    '0.90–1.00 (High)': { bucket: '0.90–1.00 (High)', confirmed: 0, rejected: 0, insufficient: 0 },
    '0.70–0.89 (Medium)': { bucket: '0.70–0.89 (Medium)', confirmed: 0, rejected: 0, insufficient: 0 },
    '0.00–0.69 (Low)': { bucket: '0.00–0.69 (Low)', confirmed: 0, rejected: 0, insufficient: 0 },
  };

  const findingById = new Map(allFindings.map((f) => [f.id, f]));
  const latestReviewByFinding = new Map<string, Review>();
  for (const r of reviews) latestReviewByFinding.set(r.finding_id, r);

  for (const [findingId, review] of latestReviewByFinding) {
    const f = findingById.get(findingId);
    if (!f) continue;
    const key =
      f.confidence >= 0.9
        ? '0.90–1.00 (High)'
        : f.confidence >= 0.7
          ? '0.70–0.89 (Medium)'
          : '0.00–0.69 (Low)';
    if (review.verdict === 'confirm') buckets[key].confirmed += 1;
    else if (review.verdict === 'reject') buckets[key].rejected += 1;
    else buckets[key].insufficient += 1;
  }

  return {
    testset_id: testsetId,
    expected_verdict: expectedVerdict,
    actual_verdict: actualAssessment.overall_verdict,
    verdict_match: verdictMatch,
    planted_total: plantedTotal,
    planted_caught: plantedCaught,
    planted_missed: plantedMissed,
    false_alarms: falseAlarms,
    secondary_valid_findings: secondaryValid,
    hallucinations_accepted: hallucinationsAccepted,
    hallucinations_blocked_by_reviewers: blockedHallucinations,
    precision_pct: precisionPct,
    recall_pct: recallPct,
    details,
    false_alarm_finding_ids: falseAlarmIds,
    confidence_calibration: Object.values(buckets),
  };
}
