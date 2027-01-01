import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { ControlAssessment } from '../../shared/schemas.js';

export interface PlantedErrorSpec {
  error_id: string;
  name: string;
  category: string;
  expected_amount: number;
  expected_rule_ids: string[];
  required_evidence_any: string[];
}

export interface TestSetGroundTruth {
  testset_id: string;
  expected_verdict: ControlAssessment['overall_verdict'];
  expected_findings: PlantedErrorSpec[];
  forbidden_material_rules: string[];
  notes?: string;
}

export const VALID_SECONDARY_RULE_IDS = new Set<string>([
  'RULE-PLAN-MATERIALITY',
  'RULE-COMP-RECONCILED',
  'RULE-PROC-BASELINE',
  'RULE-CF-HEALTHY',
  'RULE-MA-CLAUSE-STANDARD',
  'RULE-IC-CONTROL-SUMMARY',
  'RULE-FS-MATH-CLEAN',
  'RULE-FS-CAST-CLEAN',
  'RULE-FS-OUTLOOK-SUMMARY',
  'RULE-FRAUD-SUSCEPTIBILITY',
  'RULE-LOWCPI-SALES-SUMMARY',
  'RULE-LOWCPI-PURCHASES-SUMMARY',
  'RULE-CASH-AUDIT-SUMMARY',
  'RULE-INV-AUDIT-SUMMARY',
  'RULE-EXTRA-DOC-EVAL',
]);

function loadOptionalLocalGroundTruths(): Record<string, TestSetGroundTruth> {
  // Ground truth is NEVER committed to the public repository and NEVER accessible to bots (canReadGroundTruth=false).
  // When running local developer/benchmark tests with a private local file outside git, load it dynamically.
  try {
    const req = createRequire(import.meta.url);
    const localTs = path.resolve(process.cwd(), 'server', 'data', 'groundTruth.ts');
    const localJs = path.resolve(process.cwd(), 'server', 'data', 'groundTruth.js');
    if (fs.existsSync(localTs)) {
      const mod = req(localTs) as { TEST_SET_GROUND_TRUTHS?: Record<string, TestSetGroundTruth> };
      return mod.TEST_SET_GROUND_TRUTHS ?? {};
    }
    if (fs.existsSync(localJs)) {
      const mod = req(localJs) as { TEST_SET_GROUND_TRUTHS?: Record<string, TestSetGroundTruth> };
      return mod.TEST_SET_GROUND_TRUTHS ?? {};
    }
  } catch {
    // Public clone without private local ground truth file -> empty map (all runs UNSCORED cleanly)
  }
  return {};
}

export const TEST_SET_GROUND_TRUTHS: Record<string, TestSetGroundTruth> =
  loadOptionalLocalGroundTruths();
