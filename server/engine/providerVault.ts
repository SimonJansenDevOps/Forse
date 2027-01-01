import fs from 'node:fs';
import path from 'node:path';
import type { ProviderKeyHealth } from '../../shared/schemas.js';
import { detectAgyCli, type AgyCliStatus } from './agyCli.js';

interface StoredVaultKey {
  id: string;
  label: string;
  provider: 'google-gemini';
  secret: string;
  source: 'env' | 'vault';
  enabled: boolean;
  requests_ok: number;
  rate_limit_429s: number;
  errors: number;
  cooldown_until: number | null; // epoch ms
  input_tokens: number;
  output_tokens: number;
  estimated_cost_eur: number;
  last_used_at: string | null;
  last_error: string | null;
}

interface PersistedVaultPayload {
  active_provider: 'google-gemini' | 'agy-cli';
  keys: Array<{
    id: string;
    label: string;
    provider: 'google-gemini';
    secret: string;
    enabled: boolean;
  }>;
}

function maskSecret(secret: string): string {
  const s = secret.trim();
  if (!s) return '(not set)';
  if (s.length <= 8) return `${s.slice(0, 2)}••••`;
  return `${s.slice(0, 6)}••••${s.slice(-4)}`;
}

/**
 * Server-Side Provider & Multi-Key Gemini Vault + Local AGY CLI Provider (Dev/Test).
 * - Google Gemini keys: loaded from .env (GEMINI_API_KEY, GEMINI_API_KEYS, GEMINI_API_KEY_2..6)
 *   and server-side vault file (data/provider-vault.json, gitignored). NEVER returned raw to browser.
 *   Auto-rotates to next healthy Gemini key on HTTP 429 / quota exhaustion.
 * - AGY Provider: uses local `agy` CLI authenticated session directly (ZERO API key prompt or field),
 *   strictly labelled DEV / TEST ONLY (Judged demo runs on Google Gemini runtime).
 */
export class ProviderKeyVault {
  private readonly filePath: string;
  private keys = new Map<string, StoredVaultKey>();
  private activeProvider: 'google-gemini' | 'agy-cli' = 'google-gemini';
  private rrCursor = 0;

  constructor(customFilePath?: string) {
    this.filePath =
      customFilePath ||
      process.env.FORSE_VAULT_PATH ||
      path.resolve(process.cwd(), 'data', 'provider-vault.json');
    this.loadEnvKeys();
    // Keep Vitest isolated from the user's live data/provider-vault.json unless explicitly passed
    if (!process.env.VITEST || customFilePath) {
      this.loadVaultFile();
    }
  }

  private loadEnvKeys(): void {
    const envSecrets: Array<{ id: string; label: string; secret: string }> = [];
    const primary = (process.env.GEMINI_API_KEY || '').trim();
    if (primary) {
      envSecrets.push({ id: 'env-gemini-1', label: 'Server .env Primary Gemini Key', secret: primary });
    }
    const multi = (process.env.GEMINI_API_KEYS || '').trim();
    if (multi) {
      multi
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((sec, idx) => {
          if (!envSecrets.some((e) => e.secret === sec)) {
            envSecrets.push({
              id: `env-gemini-pool-${idx + 1}`,
              label: `Server .env Gemini Pool Key #${idx + 1}`,
              secret: sec,
            });
          }
        });
    }
    for (let i = 2; i <= 6; i++) {
      const extra = (process.env[`GEMINI_API_KEY_${i}`] || '').trim();
      if (extra && !envSecrets.some((e) => e.secret === extra)) {
        envSecrets.push({
          id: `env-gemini-${i}`,
          label: `Server .env Gemini Key #${i}`,
          secret: extra,
        });
      }
    }

    for (const item of envSecrets) {
      if (!this.keys.has(item.id)) {
        this.keys.set(item.id, {
          id: item.id,
          label: item.label,
          provider: 'google-gemini',
          secret: item.secret,
          source: 'env',
          enabled: true,
          requests_ok: 0,
          rate_limit_429s: 0,
          errors: 0,
          cooldown_until: null,
          input_tokens: 0,
          output_tokens: 0,
          estimated_cost_eur: 0,
          last_used_at: null,
          last_error: null,
        });
      }
    }
  }

  private loadVaultFile(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as PersistedVaultPayload;
      if (raw.active_provider === 'google-gemini' || raw.active_provider === 'agy-cli') {
        this.activeProvider = raw.active_provider;
      }
      for (const k of raw.keys ?? []) {
        // Ignore any legacy agy-proxy keys; AGY uses local CLI session only
        if (!k.id || !k.secret || (k.provider as string) !== 'google-gemini') continue;
        const normalizedLabel = String(k.label || k.id).replace(/\bFrose\b/gi, 'Forse');
        this.keys.set(k.id, {
          id: k.id,
          label: normalizedLabel,
          provider: 'google-gemini',
          secret: k.secret,
          source: 'vault',
          enabled: k.enabled !== false,
          requests_ok: 0,
          rate_limit_429s: 0,
          errors: 0,
          cooldown_until: null,
          input_tokens: 0,
          output_tokens: 0,
          estimated_cost_eur: 0,
          last_used_at: null,
          last_error: null,
        });
      }
    } catch {
      // ignore corrupted vault file
    }
  }

  private saveVaultFile(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const vaultOnly = Array.from(this.keys.values())
        .filter((k) => k.source === 'vault')
        .map((k) => ({
          id: k.id,
          label: k.label,
          provider: k.provider,
          secret: k.secret,
          enabled: k.enabled,
        }));
      const payload: PersistedVaultPayload = {
        active_provider: this.activeProvider,
        keys: vaultOnly,
      };
      fs.writeFileSync(this.filePath, JSON.stringify(payload, null, 2), 'utf-8');
    } catch {
      // ignore disk errors
    }
  }

  public refreshEnv(): void {
    const primary = (process.env.GEMINI_API_KEY || '').trim();
    if (!primary && this.keys.has('env-gemini-1')) {
      this.keys.delete('env-gemini-1');
    } else if (primary && !this.keys.has('env-gemini-1')) {
      this.loadEnvKeys();
    } else if (primary && this.keys.has('env-gemini-1')) {
      this.keys.get('env-gemini-1')!.secret = primary;
    }
  }

  public hasAnyUsableKey(): boolean {
    this.refreshEnv();
    if (this.activeProvider === 'agy-cli' && detectAgyCli().installed) {
      return true;
    }
    return Array.from(this.keys.values()).some((k) => k.enabled && Boolean(k.secret.trim()));
  }

  public getActiveProvider(): 'google-gemini' | 'agy-cli' {
    return this.activeProvider;
  }

  public setActiveProvider(provider: 'google-gemini' | 'agy-cli'): void {
    this.activeProvider = provider;
    this.saveVaultFile();
  }

  public addKey(input: {
    label: string;
    provider?: 'google-gemini';
    api_key: string;
  }): ProviderKeyHealth {
    const id = `vault-gem-${Date.now().toString(36)}`;
    const entry: StoredVaultKey = {
      id,
      label: input.label.trim() || `Gemini Key #${this.keys.size + 1}`,
      provider: 'google-gemini',
      secret: input.api_key.trim(),
      source: 'vault',
      enabled: true,
      requests_ok: 0,
      rate_limit_429s: 0,
      errors: 0,
      cooldown_until: null,
      input_tokens: 0,
      output_tokens: 0,
      estimated_cost_eur: 0,
      last_used_at: null,
      last_error: null,
    };
    this.keys.set(id, entry);
    this.saveVaultFile();
    return this.toHealth(entry);
  }

  public getRawKeyById(id: string): StoredVaultKey | null {
    this.refreshEnv();
    return this.keys.get(id) ?? null;
  }

  public toggleKey(id: string, enabled: boolean): ProviderKeyHealth | null {
    const entry = this.keys.get(id);
    if (!entry) return null;
    entry.enabled = enabled;
    if (enabled && entry.cooldown_until && entry.cooldown_until <= Date.now()) {
      entry.cooldown_until = null;
    }
    this.saveVaultFile();
    return this.toHealth(entry);
  }

  public removeKey(id: string): boolean {
    const entry = this.keys.get(id);
    if (!entry || entry.source === 'env') return false;
    this.keys.delete(id);
    this.saveVaultFile();
    return true;
  }

  public selectKey(excludeIds: Set<string> = new Set()): {
    key: StoredVaultKey | null;
    waitMs: number;
  } {
    this.refreshEnv();
    const now = Date.now();
    const pool = Array.from(this.keys.values()).filter(
      (k) => k.enabled && Boolean(k.secret.trim()) && !excludeIds.has(k.id),
    );
    if (pool.length === 0) return { key: null, waitMs: 0 };

    const healthy = pool.filter((k) => !k.cooldown_until || k.cooldown_until <= now);
    if (healthy.length > 0) {
      const picked = healthy[this.rrCursor % healthy.length];
      this.rrCursor = (this.rrCursor + 1) % 100_000;
      return { key: picked, waitMs: 0 };
    }

    const sorted = [...pool].sort(
      (a, b) => (a.cooldown_until ?? Infinity) - (b.cooldown_until ?? Infinity),
    );
    const soonest = sorted[0];
    const waitMs = Math.max(0, (soonest.cooldown_until ?? now) - now);
    return { key: soonest, waitMs };
  }

  public getEnabledKeyCount(): number {
    this.refreshEnv();
    return Array.from(this.keys.values()).filter((k) => k.enabled && Boolean(k.secret.trim())).length;
  }

  public recordSuccess(id: string, inputTokens: number, outputTokens: number, costEur: number): void {
    const k = this.keys.get(id);
    if (!k) return;
    k.requests_ok += 1;
    k.input_tokens += inputTokens;
    k.output_tokens += outputTokens;
    k.estimated_cost_eur = Number((k.estimated_cost_eur + costEur).toFixed(6));
    k.last_used_at = new Date().toISOString();
    k.cooldown_until = null;
    k.last_error = null;
  }

  public recordRateLimit(id: string, cooldownMs: number, errorMsg: string): void {
    const k = this.keys.get(id);
    if (!k) return;
    k.rate_limit_429s += 1;
    k.cooldown_until = Date.now() + Math.max(5_000, cooldownMs);
    k.last_used_at = new Date().toISOString();
    k.last_error = errorMsg.slice(0, 220);
  }

  public recordError(id: string, errorMsg: string, fatal = false): void {
    const k = this.keys.get(id);
    if (!k) return;
    k.errors += 1;
    k.last_used_at = new Date().toISOString();
    k.last_error = errorMsg.slice(0, 220);
    if (fatal) {
      k.cooldown_until = Date.now() + 10 * 60_000;
    }
  }

  private toHealth(k: StoredVaultKey): ProviderKeyHealth {
    const now = Date.now();
    let status: ProviderKeyHealth['status'] = 'healthy';
    if (!k.enabled) status = 'standby';
    else if (k.cooldown_until && k.cooldown_until > now) {
      status = k.rate_limit_429s > 0 ? 'cooldown' : 'error';
    } else if (k.errors > 0 && k.requests_ok === 0) {
      status = 'error';
    }
    return {
      id: k.id,
      label: k.label,
      provider: k.provider,
      masked_key: maskSecret(k.secret),
      source: k.source,
      enabled: k.enabled,
      status,
      requests_ok: k.requests_ok,
      rate_limit_429s: k.rate_limit_429s,
      errors: k.errors,
      cooldown_until: k.cooldown_until && k.cooldown_until > now ? new Date(k.cooldown_until).toISOString() : null,
      input_tokens: k.input_tokens,
      output_tokens: k.output_tokens,
      estimated_cost_eur: k.estimated_cost_eur,
      last_used_at: k.last_used_at,
      last_error: k.last_error,
    };
  }

  public getStatus(): {
    active_provider: 'google-gemini' | 'agy-cli';
    has_usable_key: boolean;
    healthy_keys: number;
    total_keys: number;
    rotation_enabled: boolean;
    judged_demo_runtime: string;
    agy_cli: AgyCliStatus;
    keys: ProviderKeyHealth[];
  } {
    this.refreshEnv();
    const list = Array.from(this.keys.values()).map((k) => this.toHealth(k));
    const healthyCount = list.filter((k) => k.enabled && k.status === 'healthy').length;
    return {
      active_provider: this.activeProvider,
      has_usable_key: this.hasAnyUsableKey(),
      healthy_keys: healthyCount,
      total_keys: list.length,
      rotation_enabled: list.filter((k) => k.enabled).length > 1,
      judged_demo_runtime: 'google-gemini (gemini-3.5-flash-lite)',
      agy_cli: detectAgyCli(),
      keys: list,
    };
  }
}

export const globalProviderVault = new ProviderKeyVault();
