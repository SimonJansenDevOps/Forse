import React from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ExternalLink,
  Factory,
  PackageCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { RunState } from '@shared/schemas';

interface Props {
  run: RunState | null;
  onOpenEvidence: (ref: string) => void;
}

export const InventoryAuditView: React.FC<Props> = ({ run, onOpenEvidence }) => {
  const inv = run?.inventory_audit_report ?? null;

  if (!inv) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-8 text-center text-slate-400">
        <Boxes className="w-8 h-8 mx-auto mb-2 text-amber-400/70" />
        <p className="text-sm font-semibold text-slate-200">
          Inventory &amp; Manufacturing Audit Report Awaiting Execution
        </p>
        <p className="text-xs text-slate-400 mt-1">
          Ensure &ldquo;Inventory &amp; Goods Movement&rdquo; is enabled in Case-Specific Process Scope.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* HEADER & TOP KPI STRIP */}
      <div className="rounded-2xl border border-amber-400/40 bg-slate-900/75 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-white flex items-center gap-2">
              <Boxes className="w-4 h-4 text-amber-300" /> Inventory &amp; Manufacturing Audit Report
              (inventory_audit + reviewer_inventory_audit)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Full goods movement (Qty &amp; Value), TB/GL/AP/AR/GRN/Dispatch tie-out, 8 Manufacturing Pillars, Standard Checks &amp; Ratios Explained
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
            <span className="px-2.5 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/50 text-indigo-200 font-bold uppercase">
              Profile: {inv.entity_profile.replace(/_/g, ' ')}
            </span>
            {inv.reviewer_rederivation_verified && (
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-bold">
                Reviewer Re-Derived ✓
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 font-mono text-xs">
          <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
            <div className="text-[9.5px] uppercase text-slate-400">Opening Stock (2024)</div>
            <div className="text-sm font-extrabold text-white">
              €{Math.round(inv.opening_inventory_eur).toLocaleString('en-US')}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
            <div className="text-[9.5px] uppercase text-slate-400">Closing BS / Note 7.2</div>
            <div className="text-sm font-extrabold text-cyan-300">
              €{inv.closing_inventory_bs_eur.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
            <div className="text-[9.5px] uppercase text-slate-400">Valuation (§2 vs N7.2)</div>
            <div
              className={`text-xs font-extrabold ${
                inv.valuation_consistent ? 'text-emerald-300' : 'text-rose-400'
              }`}
            >
              {inv.valuation_method_policy} vs {inv.valuation_method_note}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
            <div className="text-[9.5px] uppercase text-slate-400">Obsolescence Reserve</div>
            <div className="text-sm font-extrabold text-amber-300">
              €{Math.round(inv.obsolescence_provision_eur).toLocaleString('en-US')}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
            <div className="text-[9.5px] uppercase text-slate-400">Exceptions Flagged</div>
            <div
              className={`text-base font-extrabold ${
                inv.exceptions_count > 0 ? 'text-rose-400' : 'text-emerald-300'
              }`}
            >
              {inv.exceptions_count}
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          <strong>TB / GL / AP / AR / GRN / Dispatch Tie-Out:</strong>{' '}
          {inv.tb_gl_ap_ar_grn_dispatch_tie_summary}
        </p>

        <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3 text-xs text-emerald-200">
          <strong>Independent Reviewer Re-Derivation:</strong> {inv.reviewer_notes}
        </div>
      </div>

      {/* 1. FULL GOODS MOVEMENT RECONCILIATION (QUANTITIES & VALUE) */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <PackageCheck className="w-4 h-4 text-cyan-400" /> Full Goods Movement Reconciliation
            (Opening + Purchases/Prod − Sales/Consumption/Scrap ± Adj = Closing)
          </h3>
          <span className="font-mono text-[10px] text-slate-400">
            Per item / location / period · Qty &amp; Value reconciled wherever available
          </span>
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/75">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-900 text-[10px] uppercase text-slate-400">
              <tr>
                <th className="p-2.5">Item / Location / Period</th>
                <th className="p-2.5">Basis</th>
                <th className="p-2.5 text-right">Opening</th>
                <th className="p-2.5 text-right">+ Purch/Prod</th>
                <th className="p-2.5 text-right">− Sales/Scrap</th>
                <th className="p-2.5 text-right">± Adj</th>
                <th className="p-2.5 text-right">Expected Close</th>
                <th className="p-2.5 text-right">Reported Close</th>
                <th className="p-2.5 text-right">Variance</th>
                <th className="p-2.5">Refs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {inv.goods_movement_rows.map((r, i) => (
                <tr key={`${r.item_or_group}-${i}`} className="text-slate-200 align-top">
                  <td className="p-2.5">
                    <div className="font-bold text-white">{r.item_or_group}</div>
                    <div className="text-[10px] text-slate-400">
                      {r.location} · {r.period}
                    </div>
                  </td>
                  <td className="p-2.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase ${
                        r.reconciliation_basis === 'qty_and_value'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-amber-500/20 text-amber-200'
                      }`}
                    >
                      {r.reconciliation_basis === 'qty_and_value' ? 'QTY + VAL' : 'VAL ONLY'}
                    </span>
                  </td>
                  <td className="p-2.5 text-right">
                    {r.opening_qty !== null && <div className="text-cyan-300">{r.opening_qty} u</div>}
                    <div>€{Math.round(r.opening_val_eur).toLocaleString('en-US')}</div>
                  </td>
                  <td className="p-2.5 text-right">
                    {r.additions_qty !== null && <div className="text-cyan-300">+{r.additions_qty} u</div>}
                    <div>+€{Math.round(r.additions_val_eur).toLocaleString('en-US')}</div>
                  </td>
                  <td className="p-2.5 text-right">
                    {r.reductions_qty !== null && <div className="text-cyan-300">−{r.reductions_qty} u</div>}
                    <div>−€{Math.round(r.reductions_val_eur).toLocaleString('en-US')}</div>
                  </td>
                  <td className="p-2.5 text-right">
                    {r.adjustments_qty !== null && <div className="text-cyan-300">{r.adjustments_qty} u</div>}
                    <div>€{Math.round(r.adjustments_val_eur).toLocaleString('en-US')}</div>
                  </td>
                  <td className="p-2.5 text-right font-semibold">
                    {r.expected_closing_qty !== null && (
                      <div className="text-cyan-300">{r.expected_closing_qty} u</div>
                    )}
                    <div>€{Math.round(r.expected_closing_val_eur).toLocaleString('en-US')}</div>
                  </td>
                  <td className="p-2.5 text-right font-bold text-white">
                    {r.reported_closing_qty !== null && (
                      <div className="text-cyan-300">{r.reported_closing_qty} u</div>
                    )}
                    <div>€{Math.round(r.reported_closing_val_eur).toLocaleString('en-US')}</div>
                  </td>
                  <td className="p-2.5 text-right">
                    <span
                      className={`font-bold ${
                        r.tie_out_status === 'variance' ? 'text-rose-400' : 'text-emerald-300'
                      }`}
                    >
                      {r.qty_variance !== null ? `Q:${r.qty_variance} · ` : ''}€{r.val_variance_eur}
                    </span>
                  </td>
                  <td className="p-2.5">
                    <div className="flex flex-wrap gap-1">
                      {r.source_refs.map((ref) => (
                        <button
                          key={ref}
                          type="button"
                          onClick={() => onOpenEvidence(ref)}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/40 text-[9.5px] text-cyan-200"
                        >
                          {ref} <ExternalLink className="w-2.5 h-2.5" />
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. STANDARD CHECKS & 3. PRODUCTION / MANUFACTURING PILLAR (8 CHECKS) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-2.5">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Standard Inventory Audit Checks
            (Counts, Cut-Off, FIFO/WAC, NRV, Obsolescence, Negative/Shrinkage)
          </h3>
          {inv.standard_checks.map((c) => (
            <div
              key={c.check_id}
              className={`rounded-xl border p-3 text-xs space-y-1 ${
                c.status === 'exception'
                  ? 'border-rose-500/55 bg-rose-950/25'
                  : 'border-slate-800 bg-slate-950/75'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                <span className="font-bold text-white">
                  {c.check_id} · {c.name}
                </span>
                <span
                  className={`px-2 py-0.5 rounded uppercase font-bold ${
                    c.status === 'exception'
                      ? 'bg-rose-500/25 text-rose-200'
                      : c.status === 'info'
                        ? 'bg-amber-500/20 text-amber-200'
                        : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {c.status}
                </span>
              </div>
              <p className="text-slate-300 text-[11px]">{c.details}</p>
              <div className="flex flex-wrap gap-1 pt-0.5">
                {c.evidence_refs.map((ref) => (
                  <button
                    key={ref}
                    type="button"
                    onClick={() => onOpenEvidence(ref)}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/40 font-mono text-[9.5px] text-cyan-200"
                  >
                    {ref} <ExternalLink className="w-2.5 h-2.5" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-indigo-400/35 bg-slate-900/70 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Factory className="w-4 h-4 text-indigo-400" /> Production / Manufacturing Pillar (8
              Checks)
            </h3>
            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-200">
              {inv.entity_profile === 'manufacturing_production' ? 'ACTIVE' : 'TRADING (N/A)'}
            </span>
          </div>
          <div className="space-y-2 max-h-[430px] overflow-y-auto pr-1">
            {inv.manufacturing_checks.map((c) => (
              <div
                key={c.check_id}
                className={`rounded-xl border p-2.5 text-xs space-y-1 ${
                  c.status === 'exception'
                    ? 'border-rose-500/55 bg-rose-950/25'
                    : c.status === 'not_applicable_trading'
                      ? 'border-slate-800/70 bg-slate-950/40 opacity-80'
                      : 'border-indigo-500/35 bg-indigo-950/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                  <span className="font-bold text-white">
                    {c.check_id} · {c.name}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded uppercase font-bold ${
                      c.status === 'exception'
                        ? 'bg-rose-500/25 text-rose-200'
                        : c.status === 'not_applicable_trading'
                          ? 'bg-slate-800 text-slate-400'
                          : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {c.status === 'not_applicable_trading' ? 'N/A (Trading)' : c.status}
                  </span>
                </div>
                <p className="text-slate-300 text-[11px]">{c.details}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 4. INVENTORY RATIOS REVEALED & EXPLAINED */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-300" /> Inventory Ratios Revealed &amp;
          Explained (DIO, Turnover, Gross Margin per Product, Stock Cover, Obsolescence)
        </h3>
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/75">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-900 text-[10px] uppercase text-slate-400">
              <tr>
                <th className="p-2.5">Ratio / Product Scope</th>
                <th className="p-2.5 text-right">2025</th>
                <th className="p-2.5 text-right">2024</th>
                <th className="p-2.5">Trend</th>
                <th className="p-2.5">Company Explanation &amp; Source Refs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {inv.ratios.map((r) => (
                <tr key={r.id} className="text-slate-200 align-top">
                  <td className="p-2.5">
                    <div className="font-bold text-white">{r.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {r.product_or_scope} · {r.formula}
                    </div>
                  </td>
                  <td className="p-2.5 text-right font-extrabold text-amber-300">
                    {r.value_2025 !== null ? `${r.value_2025}${r.unit}` : '—'}
                  </td>
                  <td className="p-2.5 text-right text-slate-400">
                    {r.value_2024 !== null ? `${r.value_2024}${r.unit}` : '—'}
                  </td>
                  <td className="p-2.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        r.trend === 'improving'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : r.trend === 'deteriorating'
                            ? 'bg-amber-500/20 text-amber-200'
                            : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {r.trend === 'improving' && <TrendingUp className="w-3 h-3" />}
                      {r.trend === 'deteriorating' && <TrendingDown className="w-3 h-3" />}
                      {r.trend}
                    </span>
                  </td>
                  <td className="p-2.5 font-sans text-xs text-slate-300 space-y-1">
                    <div>{r.explanation}</div>
                    <div className="flex flex-wrap gap-1 font-mono">
                      {r.source_refs.map((ref) => (
                        <button
                          key={ref}
                          type="button"
                          onClick={() => onOpenEvidence(ref)}
                          className="px-1.5 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/40 text-[9.5px] text-cyan-200"
                        >
                          {ref}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
