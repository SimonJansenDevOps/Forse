import path from 'node:path';
import { createDefaultRegistry } from '../../shared/registry.js';
import { writeBotInstructionExportFiles } from '../engine/botInstructionsExport.js';
import { SelfImproverManager } from '../engine/selfImprover.js';

const rootDir = path.resolve(process.cwd());
const registry = createDefaultRegistry();
const improver = new SelfImproverManager();
const { jsonPath, mdPath, bundle } = writeBotInstructionExportFiles(rootDir, registry, improver);
console.log(
  `[FORSE] Exported ${bundle.total_bots} bot instructions (${bundle.forse_version}):\n  - ${jsonPath}\n  - ${mdPath}`,
);
