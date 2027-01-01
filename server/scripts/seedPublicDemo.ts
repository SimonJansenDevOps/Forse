import path from 'node:path';
import { AuditRunOrchestrator } from '../engine/orchestrator.js';
import { loadTestSetById } from '../ingestion/parser.js';
import { PersistentRunStore } from '../persistence/runStore.js';

/**
 * Seeds a clean public demo store containing ONLY 2 synthetic engagements:
 * 1) Clean Control Baseline (Noordwind Trading BV — Clean)
 * 2) Fraud Case (Noordwind Trading BV — €86,750 Hidden IBAN Diversion)
 * Ensures TEST ELEMENTS = OFF and zero ground truth in the store.
 *
 * Usage: npx tsx server/scripts/seedPublicDemo.ts [optional-store-path]
 */
async function main() {
  const targetPath = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.resolve(process.cwd(), 'data', 'run-history.json');

  const store = new PersistentRunStore(targetPath);
  store.resetDemoRuns();
  store.saveAppSettings({
    ...store.getAppSettings(),
    show_test_elements: false,
    inject_uncited_test: false,
    demo_run_cap: 5,
    default_mode: 'live_gemini',
  });

  const cleanData = await loadTestSetById('set-1');
  cleanData.metadata.name = 'Noordwind Trading BV — Clean Baseline (Synthetic)';
  const cleanOrch = new AuditRunOrchestrator('DEMO-CLEAN-001', cleanData, {
    mode: 'recorded_fallback',
    testsetId: 'set-1',
    simulateDoubleSplitEscalation: false,
    injectUncitedFindingTest: false,
  });
  const cleanState = await cleanOrch.run();
  store.saveRun(cleanState);

  const fraudData = await loadTestSetById('set-6-hidden-iban-fraud');
  fraudData.metadata.name = 'Noordwind Trading BV — Fraud Case (Synthetic)';
  const fraudOrch = new AuditRunOrchestrator('DEMO-FRAUD-001', fraudData, {
    mode: 'recorded_fallback',
    testsetId: 'set-6-hidden-iban-fraud',
    simulateDoubleSplitEscalation: false,
    injectUncitedFindingTest: false,
  });
  const fraudState = await fraudOrch.run();
  store.saveRun(fraudState);

  console.log(
    `[FORSE SEED] Public demo store seeded at ${targetPath}: 2 engagements (Clean + Fraud), TEST ELEMENTS=OFF, demo_run_cap=5.`,
  );
}

main().catch((err) => {
  console.error('[FORSE SEED] Failed:', err);
  process.exit(1);
});
