import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  Zap,
} from 'lucide-react';
import type { ProviderKeyHealth } from '@shared/schemas';
import { MODEL_PRICING_TABLE, formatCostTooltip } from '@shared/p1Integrity';
import { TestOnlyBlock, type TestElementsVisibilityConfig } from './TestOnlyBlock';

interface AgyCliStatus {
  installed: boolean;
  executable: string | null;
  version: string | null;
  auth_mode: 'local_cli_session';
  environment_label: 'DEV / TEST ONLY';
  authenticated: boolean | null;
  requests_ok: number;
  errors: number;
  input_tokens: number;
  output_tokens: number;
  last_tested_at: string | null;
  last_latency_ms: number | null;
  last_error: string | null;
}

interface ProviderStatus {
  active_provider: 'google-gemini' | 'agy-cli';
  has_usable_key: boolean;
  healthy_keys: number;
  total_keys: number;
  rotation_enabled: boolean;
  judged_demo_runtime: string;
  agy_cli: AgyCliStatus;
  keys: ProviderKeyHealth[];
}

interface Props {
  onStatusChange?: (hasKey: boolean, activeProvider?: 'google-gemini' | 'agy-cli') => void;
  testConfig?: TestElementsVisibilityConfig;
}

export const ProvidersVaultPanel: React.FC<Props> = ({ onStatusChange, testConfig }) => {
  const [status, setStatus] = useState<ProviderStatus | null>(null);
  const [label, setLabel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = async () => {
    const res = await fetch('/api/providers');
    if (res.ok) {
      const data: ProviderStatus = await res.json();
      setStatus(data);
      onStatusChange?.(data.has_usable_key, data.active_provider);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSetActiveProvider = async (p: 'google-gemini' | 'agy-cli') => {
    const res = await fetch('/api/providers/active', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: p }),
    });
    if (res.ok) {
      const data: ProviderStatus = await res.json();
      setStatus(data);
      onStatusChange?.(data.has_usable_key, data.active_provider);
      setFeedback(
        p === 'agy-cli'
          ? 'Switched to Local AGY CLI authenticated session (DEV / TEST ONLY — no API key needed).'
          : 'Switched to Google Gemini Multi-Key Server Vault (Judged Demo Runtime).',
      );
    }
  };

  const handleTestAgyCli = async () => {
    setBusyId('agy-cli');
    setFeedback(null);
    try {
      const res = await fetch('/api/providers/agy/test', { method: 'POST' });
      const data = await res.json();
      if (data.agy_cli) setStatus(data);
      setFeedback(
        data.ok
          ? `Local AGY CLI authenticated session OK! (${data.agy_cli?.version ?? 'agy'}, ${data.latency_ms}ms, ${data.tokens} tok — DEV/TEST)`
          : `AGY CLI test failed: ${data.error}`,
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleAddKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey.trim()) return;
    setBusyId('add');
    setFeedback(null);
    try {
      const res = await fetch('/api/providers/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: label.trim() || 'Gemini Own Key',
          api_key: apiKey.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setStatus(data);
        onStatusChange?.(data.has_usable_key, data.active_provider);
        setLabel('');
        setApiKey('');
        setFeedback('Gemini key stored securely in server-only vault (masked in UI, auto-rotates on 429).');
      } else {
        setFeedback(`Error: ${data.error}`);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = async (id: string, enabled: boolean) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/providers/keys/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      if (res.ok) {
        const data = await res.json();
        setStatus(data);
        onStatusChange?.(data.has_usable_key, data.active_provider);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/providers/keys/${id}`, { method: 'DELETE' });
      if (res.ok) {
        const data = await res.json();
        setStatus(data);
        onStatusChange?.(data.has_usable_key, data.active_provider);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleTest = async (id: string) => {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/providers/keys/${id}/test`, { method: 'POST' });
      const data = await res.json();
      if (data.keys) setStatus(data);
      setFeedback(
        data.ok
          ? `Live Gemini health check OK (${data.model}, ${data.tokens} tok).`
          : `Health check warning: ${data.error}`,
      );
    } finally {
      setBusyId(null);
    }
  };

  const agy = status?.agy_cli;

  return (
    <div className="rounded-2xl border border-amber-400/35 bg-slate-900/70 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2.5">
          <KeyRound className="w-5 h-5 text-amber-300" />
          <div>
            <h3 className="text-sm font-extrabold uppercase tracking-wide text-white">
              AI Runtime Providers — Gemini Multi-Key Server Vault &amp; Local AGY CLI (Dev/Test)
            </h3>
            <p className="text-xs text-slate-400">
              Own Gemini keys stored server-side with 429 rotation · Local AGY CLI uses your authenticated CLI session (no API key) · Judged Demo Runtime:{' '}
              <span className="text-emerald-300 font-mono">
                {status?.judged_demo_runtime ?? 'gemini-3.5-flash-lite'}
              </span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border ${
              status?.rotation_enabled
                ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                : 'bg-sky-500/15 border-sky-400/40 text-sky-200'
            }`}
          >
            {status?.rotation_enabled
              ? `429 Multi-Key Rotation ACTIVE (${status.healthy_keys}/${status.total_keys} healthy)`
              : `${status?.healthy_keys ?? 0}/${status?.total_keys ?? 0} Gemini Key(s) Ready`}
          </span>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-300 hover:border-amber-400"
            title="Refresh provider detection & health"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Active Provider Selector */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-400 font-mono uppercase text-[10px]">Active Runtime Provider:</span>
        <button
          type="button"
          onClick={() => void handleSetActiveProvider('google-gemini')}
          className={`px-3 py-1.5 rounded-lg font-bold border transition ${
            status?.active_provider === 'google-gemini'
              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
              : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
          }`}
        >
          Google Gemini Multi-Key Vault (Judged Demo)
        </button>
        <button
          type="button"
          disabled={!agy?.installed}
          onClick={() => void handleSetActiveProvider('agy-cli')}
          className={`px-3 py-1.5 rounded-lg font-bold border transition disabled:opacity-45 ${
            status?.active_provider === 'agy-cli'
              ? 'border-amber-400 bg-amber-400/20 text-amber-200'
              : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
          }`}
        >
          Local AGY CLI Session (DEV / TEST · No API Key)
        </button>
      </div>

      {/* LOCAL AGY CLI AUTHENTICATED SESSION CARD (DEV / TEST — NO API KEY PROMPT) */}
      <div className="rounded-xl border border-indigo-400/40 bg-indigo-950/20 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Terminal className="w-4 h-4 text-indigo-300" />
            <span className="text-xs font-extrabold text-white">
              Local AGY CLI Provider (Authenticated Local Session — No API Key Required)
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 font-mono text-[9.5px] font-extrabold text-amber-300 uppercase">
              DEV / TEST ONLY
            </span>
            <span
              className={`px-2 py-0.5 rounded font-mono text-[9.5px] font-bold uppercase ${
                agy?.installed
                  ? agy.authenticated === true
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : agy.authenticated === false
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-sky-500/20 text-sky-200'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {agy?.installed
                ? agy.authenticated === true
                  ? `CLI v${agy.version} · SESSION VERIFIED ✓`
                  : agy.authenticated === false
                    ? `CLI v${agy.version} · AUTH CHECK FAILED`
                    : `CLI v${agy.version} DETECTED`
                : 'CLI NOT DETECTED'}
            </span>
          </div>
          <div className="font-mono text-[10.5px] text-slate-400">
            Binary: <span className="text-slate-200">{agy?.executable ?? 'Not found on PATH'}</span> ·
            Calls OK: <span className="text-emerald-300">{agy?.requests_ok ?? 0}</span> ·
            Tokens: <span className="text-white">{((agy?.input_tokens ?? 0) + (agy?.output_tokens ?? 0)).toLocaleString()}</span>
            {agy?.last_latency_ms ? ` · Last Ping: ${agy.last_latency_ms}ms` : ''}
          </div>
        </div>
        <TestOnlyBlock config={testConfig} elementKey="provider_diagnostics" inline>
          <button
            type="button"
            disabled={!agy?.installed || busyId === 'agy-cli'}
            onClick={() => void handleTestAgyCli()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/60 bg-indigo-500/20 hover:bg-indigo-500/35 px-2.5 py-1 text-[11px] font-extrabold text-indigo-100 disabled:opacity-45"
          >
            <Zap className="w-3.5 h-3.5" />
            {busyId === 'agy-cli' ? 'Testing AGY CLI…' : 'Test Local AGY CLI Session'}
          </button>
        </TestOnlyBlock>
      </div>

      {/* Per-Key Health & Usage Table (P1.4 Explicit Session-Only Label) */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/75">
        <div className="px-3 py-1.5 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between text-[10.5px] font-mono">
          <span className="text-amber-300 font-bold">Gemini Multi-Key Pool Usage &amp; Health</span>
          <span className="text-slate-400">This session only — historical runs not included</span>
        </div>
        <table className="w-full text-left text-xs font-mono">
          <thead className="bg-slate-900 text-[10px] uppercase text-slate-400">
            <tr>
              <th className="p-2.5">Gemini Key Label</th>
              <th className="p-2.5">Storage</th>
              <th className="p-2.5">Health</th>
              <th className="p-2.5 text-right">OK / 429 / Err</th>
              <th className="p-2.5 text-right">Tokens (In/Out)</th>
              <th className="p-2.5 text-right">Cost (€)</th>
              <th className="p-2.5 text-right">Controls</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {(status?.keys ?? []).map((k) => (
              <tr key={k.id} className="text-slate-200">
                <td className="p-2.5">
                  <div className="font-bold text-white">{k.label}</div>
                  <div className="text-[10px] text-slate-400">
                    google-gemini · {k.id}
                  </div>
                </td>
                <td className="p-2.5 text-emerald-300">Server-Only ({k.source.toUpperCase()})</td>
                <td className="p-2.5">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      k.status === 'healthy'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : k.status === 'cooldown'
                          ? 'bg-amber-500/20 text-amber-300'
                          : k.status === 'standby'
                            ? 'bg-slate-800 text-slate-400'
                            : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    <Activity className="w-3 h-3" /> {k.status}
                  </span>
                  {k.cooldown_until && (
                    <div className="text-[9.5px] text-amber-300 mt-0.5">
                      Until {new Date(k.cooldown_until).toLocaleTimeString()}
                    </div>
                  )}
                </td>
                <td className="p-2.5 text-right">
                  <span className="text-emerald-300">{k.requests_ok}</span> /{' '}
                  <span className="text-amber-300">{k.rate_limit_429s}</span> /{' '}
                  <span className="text-rose-300">{k.errors}</span>
                </td>
                <td className="p-2.5 text-right">
                  {k.input_tokens.toLocaleString()} / {k.output_tokens.toLocaleString()}
                </td>
                <td className="p-2.5 text-right text-amber-300" title={formatCostTooltip()}>€{k.estimated_cost_eur.toFixed(4)}</td>
                <td className="p-2.5 text-right">
                  <div className="inline-flex items-center gap-1">
                    <TestOnlyBlock config={testConfig} elementKey="provider_diagnostics" inline>
                      <button
                        type="button"
                        disabled={busyId === k.id}
                        onClick={() => void handleTest(k.id)}
                        className="px-2 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 text-[10px] font-bold"
                      >
                        <Zap className="w-3 h-3 inline mr-0.5" /> Test
                      </button>
                    </TestOnlyBlock>
                    <button
                      type="button"
                      disabled={busyId === k.id}
                      onClick={() => void handleToggle(k.id, !k.enabled)}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px]"
                    >
                      {k.enabled ? 'Pause' : 'Enable'}
                    </button>
                    {k.source === 'vault' && (
                      <button
                        type="button"
                        disabled={busyId === k.id}
                        onClick={() => void handleRemove(k.id)}
                        className="p-1 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-300"
                        title="Remove vault key"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {(status?.keys ?? []).length === 0 && (
              <tr>
                <td colSpan={7} className="p-4 text-center text-slate-500">
                  No Gemini keys configured yet. Add a Gemini API key below or set GEMINI_API_KEY in server .env.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Add Own Google Gemini Key to Server-Only Vault (NO AGY key prompt!) */}
      <form
        onSubmit={handleAddKey}
        className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs"
      >
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Gemini key label (e.g. Gemini Key #2)"
          className="md:col-span-4 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white focus:border-amber-400 focus:outline-none"
        />
        <div className="md:col-span-5 relative flex items-center">
          <input
            type={showKey ? 'text' : 'password'}
            autoComplete="off"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Paste Google Gemini API key (stored server-side only)"
            required
            className="w-full rounded-lg border border-slate-700 bg-slate-900 pl-2.5 pr-8 py-1.5 text-white font-mono focus:border-amber-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setShowKey((v) => !v)}
            aria-label={showKey ? 'Hide API key' : 'Show API key'}
            className="absolute right-2 text-slate-400 hover:text-white"
          >
            {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        </div>
        <button
          type="submit"
          disabled={busyId === 'add'}
          className="md:col-span-3 inline-flex items-center justify-center gap-1 rounded-lg bg-amber-400 hover:bg-amber-300 px-3 py-1.5 font-extrabold text-slate-950"
        >
          <Plus className="w-3.5 h-3.5" /> Add Gemini Key to Vault
        </button>
      </form>

      {/* P1.7 MODEL COST PRICING SOURCE TABLE */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/75">
        <div className="px-3 py-1.5 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between text-[10.5px] font-mono">
          <span className="text-cyan-300 font-bold">Model Pricing Source Table (Used for All € Cost Estimates)</span>
          <span className="text-slate-400">Unknown models show tokens only + "cost n/a"</span>
        </div>
        <table className="w-full text-left text-[11px] font-mono">
          <thead className="bg-slate-900/50 text-[9.5px] uppercase text-slate-400">
            <tr>
              <th className="p-2">Model</th>
              <th className="p-2 text-right">Input €/1M</th>
              <th className="p-2 text-right">Output €/1M</th>
              <th className="p-2">Pricing Source</th>
              <th className="p-2">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {MODEL_PRICING_TABLE.map((p) => (
              <tr key={p.model}>
                <td className="p-2 font-bold text-white">{p.model}</td>
                <td className="p-2 text-right text-amber-300">{p.inputEurPer1M !== null ? `€${p.inputEurPer1M.toFixed(3)}` : 'n/a'}</td>
                <td className="p-2 text-right text-amber-300">{p.outputEurPer1M !== null ? `€${p.outputEurPer1M.toFixed(3)}` : 'n/a'}</td>
                <td className="p-2 text-slate-300 font-sans text-[11px]">{p.source}</td>
                <td className="p-2 text-slate-400">{p.date}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
    </div>
  );
};
