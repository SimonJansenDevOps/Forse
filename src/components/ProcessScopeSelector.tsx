import React, { useState } from 'react';
import { Factory, Play, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { ProcessScopeConfig } from '@shared/schemas';

export const ALL_PROCESS_MODULES = [
  { key: 'p2p', label: 'P2P & Vendor Fraud' },
  { key: 'o2c', label: 'O2C & Cut-Off' },
  { key: 'inventory', label: 'Inventory & Goods Movement' },
  { key: 'cash_bank', label: 'Dedicated Cash & Bank' },
  { key: 'low_cpi_sales', label: 'Low-CPI Sales (O2C)' },
  { key: 'low_cpi_purchases', label: 'Low-CPI Purchases (P2P)' },
  { key: 'je_close', label: 'JE & Period Close' },
  { key: 'consolidation', label: 'Consolidation (IC)' },
  { key: 'contracts', label: 'Contracts & Agreements' },
  { key: 'fs_health', label: 'FS Health (16 Ratios)' },
  { key: 'fraud_consideration', label: 'Fraud Consideration' },
];

const CASE_PRESETS: Record<
  ProcessScopeConfig['case_type'],
  { label: string; processes: string[]; manufacturing: boolean }
> = {
  trading_distribution: {
    label: 'Trading / Distribution (Noordwind)',
    processes: ALL_PROCESS_MODULES.map((m) => m.key),
    manufacturing: false,
  },
  manufacturing_production: {
    label: 'Manufacturing / Production (+ 8-Pillar BOM/WIP)',
    processes: ALL_PROCESS_MODULES.map((m) => m.key),
    manufacturing: true,
  },
  services_saas: {
    label: 'Services / SaaS (No Inventory)',
    processes: [
      'p2p',
      'o2c',
      'cash_bank',
      'low_cpi_sales',
      'low_cpi_purchases',
      'je_close',
      'contracts',
      'fs_health',
      'fraud_consideration',
    ],
    manufacturing: false,
  },
  holding_group: {
    label: 'Holding / Group Consolidation Focus',
    processes: ['cash_bank', 'je_close', 'consolidation', 'contracts', 'fs_health', 'fraud_consideration'],
    manufacturing: false,
  },
  custom: {
    label: 'Custom Case Scope',
    processes: ALL_PROCESS_MODULES.map((m) => m.key),
    manufacturing: false,
  },
};

interface Props {
  scope: ProcessScopeConfig;
  onChange: (next: ProcessScopeConfig) => void;
  onApplyAndRun: () => void;
  disabled?: boolean;
}

export const ProcessScopeSelector: React.FC<Props> = ({
  scope,
  onChange,
  onApplyAndRun,
  disabled,
}) => {
  const [customName, setCustomName] = useState('');
  const [customFocus, setCustomFocus] = useState('');

  const applyPreset = (caseType: ProcessScopeConfig['case_type']) => {
    const preset = CASE_PRESETS[caseType];
    onChange({
      ...scope,
      case_type: caseType,
      selected_processes: [...preset.processes],
      manufacturing_pillar_enabled: preset.manufacturing,
    });
  };

  const toggleProcess = (key: string) => {
    const exists = scope.selected_processes.includes(key);
    const next = exists
      ? scope.selected_processes.filter((k) => k !== key)
      : [...scope.selected_processes, key];
    onChange({ ...scope, case_type: 'custom', selected_processes: next });
  };

  const addCustomProcess = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim() || !customFocus.trim()) return;
    onChange({
      ...scope,
      case_type: 'custom',
      custom_processes: [
        ...scope.custom_processes,
        {
          id: `CUST-${scope.custom_processes.length + 1}`,
          name: customName.trim(),
          focus_instructions: customFocus.trim(),
          priority: 'high',
        },
      ],
    });
    setCustomName('');
    setCustomFocus('');
  };

  return (
    <div className="rounded-2xl border border-cyan-500/35 bg-slate-900/70 p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div>
          <h3 className="text-sm font-extrabold uppercase tracking-wide text-white flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-cyan-400" /> Case-Specific Process Selection
            &amp; Custom Audit Scoping
          </h3>
          <p className="text-xs text-slate-400">
            Tailor active bot+reviewer pairs to the client industry (Trading vs Manufacturing BOM/WIP vs Services/Holding) or add custom case processes
          </p>
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={onApplyAndRun}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#f5c542] to-[#eab308] hover:brightness-110 px-3.5 py-2 text-xs font-extrabold text-[#050b19] disabled:opacity-50"
        >
          <Play className="w-3.5 h-3.5 fill-current" /> Apply Scope &amp; Run Team
        </button>
      </div>

      {/* Industry / Case Type Presets */}
      <div className="flex flex-wrap gap-1.5 text-xs">
        {(Object.keys(CASE_PRESETS) as ProcessScopeConfig['case_type'][]).map((ct) => (
          <button
            key={ct}
            type="button"
            onClick={() => applyPreset(ct)}
            className={`px-3 py-1.5 rounded-lg font-bold border transition ${
              scope.case_type === ct
                ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
            }`}
          >
            {CASE_PRESETS[ct].label}
          </button>
        ))}
      </div>

      {/* Active Audit Cycle Toggles + Manufacturing 8-Pillar Toggle */}
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        {ALL_PROCESS_MODULES.map((m) => {
          const active = scope.selected_processes.includes(m.key);
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => toggleProcess(m.key)}
              className={`px-2.5 py-1 rounded-lg border font-mono transition ${
                active
                  ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200 font-bold'
                  : 'border-slate-800 bg-slate-950 text-slate-500 line-through'
              }`}
            >
              {active ? '✓ ' : '+ '}
              {m.label}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() =>
            onChange({
              ...scope,
              manufacturing_pillar_enabled: !scope.manufacturing_pillar_enabled,
            })
          }
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-mono transition ${
            scope.manufacturing_pillar_enabled
              ? 'border-indigo-400 bg-indigo-500/25 text-indigo-100 font-bold'
              : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
          }`}
        >
          <Factory className="w-3 h-3" />
          Manufacturing Pillar (BOM/WIP/Yield/Overhead):{' '}
          {scope.manufacturing_pillar_enabled ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* Custom Process Focus Input */}
      <form onSubmit={addCustomProcess} className="grid grid-cols-1 md:grid-cols-12 gap-2 text-xs">
        <input
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
          placeholder="Custom process name (e.g. Subcontractor Toll Stock / Rebates)"
          className="md:col-span-4 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white focus:border-cyan-400 focus:outline-none"
        />
        <input
          value={customFocus}
          onChange={(e) => setCustomFocus(e.target.value)}
          placeholder="Specific audit instructions / risks to test..."
          className="md:col-span-6 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white focus:border-cyan-400 focus:outline-none"
        />
        <button
          type="submit"
          className="md:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg border border-cyan-400/50 bg-cyan-500/20 hover:bg-cyan-500/35 px-3 py-1.5 font-bold text-cyan-200"
        >
          <Plus className="w-3.5 h-3.5" /> Add Custom
        </button>
      </form>

      {scope.custom_processes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {scope.custom_processes.map((cp) => (
            <div
              key={cp.id}
              className="inline-flex items-center gap-2 rounded-lg border border-indigo-400/45 bg-indigo-950/35 px-2.5 py-1 text-xs text-indigo-100"
            >
              <span className="font-mono text-[10px] text-amber-300 font-bold">{cp.id}</span>
              <strong>{cp.name}:</strong>
              <span className="text-slate-300">{cp.focus_instructions}</span>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...scope,
                    custom_processes: scope.custom_processes.filter((x) => x.id !== cp.id),
                  })
                }
                className="text-rose-300 hover:text-rose-200"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
