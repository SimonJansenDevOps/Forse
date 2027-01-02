import fs from 'node:fs';
import path from 'node:path';
import {
  CANONICAL_12X20_MATRIX,
  CANONICAL_12_TYPOLOGIES,
  CANONICAL_20_CYCLES,
  CANONICAL_50_RISKS,
  buildDefaultAuditMethodology,
  mapLegacyTypologyToCanonical,
  type AuditMethodologyState,
  type CanonicalTypologyId,
  type EngagementMethodologyOverride,
  type EngagementMethodologySnapshot,
  type RiskFocusLevel,
} from '../../shared/canonicalV4.js';

export class AuditMethodologyManager {
  private readonly filePath: string;
  private state: AuditMethodologyState;
  private engagementSnapshots = new Map<string, EngagementMethodologySnapshot>();

  constructor(filePath?: string) {
    this.filePath = filePath || path.resolve(process.cwd(), 'data', 'audit-methodology.json');
    this.state = this.load();
  }

  private load(): AuditMethodologyState {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as AuditMethodologyState;
        if (parsed && parsed.risk_levels) {
          // Ensure all 50 canonical risks are present
          const defaults = buildDefaultAuditMethodology();
          return {
            ...defaults,
            ...parsed,
            risk_levels: { ...defaults.risk_levels, ...parsed.risk_levels },
            firm_custom_risks: Array.isArray(parsed.firm_custom_risks) ? parsed.firm_custom_risks : [],
            changelog: Array.isArray(parsed.changelog) ? parsed.changelog : defaults.changelog,
          };
        }
      }
    } catch {
      // fall through to defaults
    }
    return buildDefaultAuditMethodology();
  }

  private save(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), 'utf-8');
    } catch {
      // non-fatal in read-only test sandboxes
    }
  }

  public getPayload() {
    return {
      cycles: CANONICAL_20_CYCLES,
      typologies: CANONICAL_12_TYPOLOGIES,
      matrix: CANONICAL_12X20_MATRIX,
      risks: [...CANONICAL_50_RISKS, ...this.state.firm_custom_risks].map((r) => ({
        ...r,
        effective_level: this.state.risk_levels[r.id] ?? r.focus_level,
      })),
      state: this.state,
    };
  }

  public updateRiskLevel(params: {
    risk_id: string;
    new_level: RiskFocusLevel;
    actor: string;
    reason: string;
  }) {
    const allRisks = [...CANONICAL_50_RISKS, ...this.state.firm_custom_risks];
    const target = allRisks.find((r) => r.id === params.risk_id);
    if (!target) {
      throw new Error(`Unknown risk_id: ${params.risk_id}`);
    }
    const prev = this.state.risk_levels[params.risk_id] ?? target.focus_level;
    // D15: no silent lowering below canonical mandatory without explicit reason
    if (target.focus_level === 'mandatory' && params.new_level !== 'mandatory' && !params.reason.trim()) {
      throw new Error(`Cannot lower canonical mandatory risk ${params.risk_id} without explicit logged reason.`);
    }
    this.state.risk_levels[params.risk_id] = params.new_level;
    this.state.updated_at = new Date().toISOString();
    this.state.changelog.unshift({
      id: `METH-${Date.now().toString(36)}`,
      timestamp: this.state.updated_at,
      actor: params.actor || 'User',
      action: 'update_risk_level',
      target_id: params.risk_id,
      previous_value: prev,
      new_value: params.new_level,
      reason: params.reason || 'App-wide methodology update',
    });
    this.save();
    return this.getPayload();
  }

  public resetToDefaults(actor: string) {
    const defaults = buildDefaultAuditMethodology();
    const prevCount = Object.keys(this.state.risk_levels).length;
    this.state.risk_levels = defaults.risk_levels;
    this.state.updated_at = new Date().toISOString();
    this.state.changelog.unshift({
      id: `METH-RST-${Date.now().toString(36)}`,
      timestamp: this.state.updated_at,
      actor: actor || 'User',
      action: 'reset_defaults',
      target_id: 'R01..R50',
      previous_value: `${prevCount} custom/configured risks`,
      new_value: 'Shipped Canonical v4 defaults',
      reason: 'Reset Audit Methodology to shipped Canonical v4 defaults.',
    });
    this.save();
    return this.getPayload();
  }

  public pinSnapshotForEngagement(engagementId: string, rawTypology?: string | null): EngagementMethodologySnapshot {
    const existing = this.engagementSnapshots.get(engagementId);
    if (existing) return existing;
    const typology_id: CanonicalTypologyId = mapLegacyTypologyToCanonical(rawTypology);
    const snapshot: EngagementMethodologySnapshot = {
      pinned_at: new Date().toISOString(),
      methodology_version: this.state.version,
      typology_id,
      risk_levels: { ...this.state.risk_levels },
      overrides: [],
    };
    this.engagementSnapshots.set(engagementId, snapshot);
    return snapshot;
  }

  public applyEngagementOverride(params: {
    engagement_id: string;
    risk_id: string;
    disposition: EngagementMethodologyOverride['disposition'];
    reason: string;
    actor: string;
    typology_id?: string | null;
  }): EngagementMethodologySnapshot {
    const snapshot = this.pinSnapshotForEngagement(params.engagement_id, params.typology_id);
    const pinnedLevel = snapshot.risk_levels[params.risk_id];
    if (!pinnedLevel) {
      throw new Error(`Unknown risk_id in pinned snapshot: ${params.risk_id}`);
    }
    if (pinnedLevel === 'mandatory' && params.disposition !== 'applicable') {
      const err = new Error(
        `Mandatory risk ${params.risk_id} is locked at engagement level and cannot be switched off (D14/D15).`,
      );
      (err as any).code = 'MANDATORY_RISK_LOCKED';
      throw err;
    }
    if (!params.reason.trim()) {
      throw new Error(`Override reason is required for non-mandatory risk ${params.risk_id}.`);
    }
    const override: EngagementMethodologyOverride = {
      risk_id: params.risk_id,
      disposition: params.disposition,
      reason: params.reason.trim(),
      actor: params.actor || 'User',
      timestamp: new Date().toISOString(),
    };
    snapshot.overrides = snapshot.overrides.filter((o) => o.risk_id !== params.risk_id);
    snapshot.overrides.push(override);
    this.state.changelog.unshift({
      id: `METH-OVR-${Date.now().toString(36)}`,
      timestamp: override.timestamp,
      actor: override.actor,
      action: 'engagement_override',
      target_id: `${params.engagement_id}:${params.risk_id}`,
      previous_value: pinnedLevel,
      new_value: params.disposition,
      reason: override.reason,
    });
    this.save();
    return snapshot;
  }
}
