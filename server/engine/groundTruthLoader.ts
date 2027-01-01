import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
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

async function loadOptionalLocalGroundTruths(): Promise<Record<string, TestSetGroundTruth>> {
  // Ground truth is NEVER committed to the public repository and NEVER accessible to bots (canReadGroundTruth=false).
  // Dynamically loaded ONLY if a local private test file exists outside git; public clones boot cleanly with {}.
  try {
    const localTs = path.resolve(process.cwd(), 'server', 'data', 'groundTruth.ts');
    const localJs = path.resolve(process.cwd(), 'server', 'data', 'groundTruth.js');
    const target = fs.existsSync(localTs) ? localTs : fs.existsSync(localJs) ? localJs : null;
    if (!target) return {};
    const mod = (await import(/* @vite-ignore */ pathToFileURL(target).href)) as {
      TEST_SET_GROUND_TRUTHS?: Record<string, TestSetGroundTruth>;
    };
    return mod.TEST_SET_GROUND_TRUTHS ?? {};
  } catch {
    return {};
  }
}

export const TEST_SET_GROUND_TRUTHS: Record<string, TestSetGroundTruth> =
  await loadOptionalLocalGroundTruths();
