import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Landmark,
  ShieldAlert,
  ShoppingCart,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import type { RunState } from '@shared/schemas';

interface Props {
  run: RunState | null;
  onOpenEvidence: (ref: string) => void;
}

/**
 * Renders Items 2, 3, and 4:
 * - Separate Low-CPI Sales (O2C) Report + Independent Reviewer Re-Derivation
 * - Separate Low-CPI Purchases (P2P) Report + Independent Reviewer Re-Derivation
 * - Dedicated Cash & Bank Audit Report + Independent Reviewer Re-Derivation
 * - Flexible Evidence ERP Rights Matrix & Derived Needed Logs Planner
 */
export const LowCpiCashAndRightsView: React.FC<Props> = ({ run, onOpenEvidence }) => {
  const salesRep = run?.low_cpi_sales_report ?? null;
  const purchRep = run?.low_cpi_purchases_report ?? null;
  const cashRep = run?.cash_audit_report ?? null;
  const rights = run?.rights_analysis ?? null;
  const extraEvals = run?.extra_doc_evaluations ?? [];

  return (
    <div className="space-y-5">
      {/* EXTRA UPLOADED INFO — INDIVIDUAL CONSISTENCY, ACCURACY & VALUE EVALUATION */}
      {extraEvals.length > 0 && (
        <div className="rounded-2xl border border-indigo-400/50 bg-indigo-950/20 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-500/30 pb-2.5">
            <div>
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-indigo-400" /> Extra Uploaded Information —
                Individual Consistency, Accuracy &amp; Value Evaluation ({extraEvals.length} file
                {extraEvals.length > 1 ? 's' : ''})
              </h3>
              <p className="text-xs text-slate-300">
                Evaluated individually by extra_doc_evaluator &amp; verified independently by reviewer_extra_doc_evaluator
              </p>
            </div>
          </div>
          <div className="space-y-2.5">
            {extraEvals.map((ev) => (
              <div
                key={ev.doc_id}
                className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                  ev.promoted_to_finding
                    ? 'border-rose-500/55 bg-rose-950/25'
                    : 'border-slate-700 bg-slate-950/80'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px]">
                  <span className="font-bold text-white">
                    {ev.doc_id} · {ev.filename}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded font-bold uppercase ${
                        ev.consistency_status === 'contradiction_found' ||
                        ev.consistency_status === 'new_risk_identified'
                          ? 'bg-rose-500/25 text-rose-200'
                          : ev.consistency_status === 'corroborates_finding'
                            ? 'bg-amber-500/25 text-amber-200'
                            : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {ev.consistency_status.replace(/_/g, ' ')}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-indigo-500/25 text-indigo-200 uppercase font-bold">
                      Value: {ev.value_vs_existing_findings.replace(/_/g, ' ')}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-bold uppercase ${
                        ev.promoted_to_finding
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {ev.promoted_to_finding
                        ? `PROMOTED TO FINDING (${ev.promoted_rule_id})`
                        : 'NOT PROMOTED (NO FALSE ALARM)'}
                    </span>
                  </div>
                </div>
                <p className="text-slate-200 leading-relaxed">
                  <strong>Consistency &amp; Accuracy vs Rest:</strong> {ev.consistency_details}
                </p>
                <p className="text-slate-300 text-[11px]">
                  <strong>Value vs Findings:</strong> {ev.value_explanation}
                </p>
                <div className="text-[11px] text-emerald-200 bg-emerald-950/25 border border-emerald-500/30 rounded-lg px-2.5 py-1.5">
                  <strong>Independent Reviewer:</strong> {ev.reviewer_notes}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ev.evidence_refs.map((ref) => (
                    <button
                      key={ref}
                      type="button"
                      onClick={() => onOpenEvidence(ref)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 font-mono text-[10px] text-cyan-200"
                    >
                      Verify {ref} <ExternalLink className="w-2.5 h-2.5" />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* ITEM 2: LOW-CPI SALES & LOW-CPI PURCHASES SEPARATE REPORTS */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {[
          {
            title: 'Low-CPI Sales (O2C) Separate Report',
            botPair: 'low_cpi_sales + reviewer_low_cpi_sales',
            icon: <TrendingUp className="w-4 h-4 text-emerald-400" />,
            rep: salesRep,
          },
          {
            title: 'Low-CPI Purchases (P2P) Separate Report',
            botPair: 'low_cpi_purchases + reviewer_low_cpi_purchases',
            icon: <ShoppingCart className="w-4 h-4 text-sky-400" />,
            rep: purchRep,
          },
        ].map(({ title, botPair, icon, rep }) => (
          <div
            key={title}
            className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div>
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  {icon} {title}
                </h3>
                <p className="font-mono text-[10px] text-slate-400 mt-0.5">{botPair}</p>
              </div>
              {rep?.reviewer_rederivation_verified && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-mono text-[10px] font-bold shrink-0">
                  Reviewer Re-Derived ✓
                </span>
              )}
            </div>

            {!rep ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Awaiting Low-CPI Worker &amp; Reviewer execution...
              </p>
            ) : (
              <>
                <p className="text-xs text-slate-300 leading-relaxed">{rep.scope_summary}</p>
                <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                  <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2">
                    <div className="text-[9px] uppercase text-slate-400">Population</div>
                    <div className="font-bold text-white">{rep.total_transactions} items</div>
                  </div>
                  <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2">
                    <div className="text-[9px] uppercase text-slate-400">Total Value</div>
                    <div className="font-bold text-amber-300">
                      €{Math.round(rep.total_value_eur).toLocaleString('en-US')}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2">
                    <div className="text-[9px] uppercase text-slate-400">CPI Threshold</div>
                    <div className="font-bold text-cyan-300">
                      €{rep.cpi_threshold_eur.toLocaleString('en-US')}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  {rep.tests_executed.map((t) => (
                    <div
                      key={t.test_id}
                      className={`rounded-xl border p-2.5 text-xs space-y-1 ${
                        t.status === 'exception'
                          ? 'border-rose-500/50 bg-rose-950/25'
                          : 'border-slate-800 bg-slate-950/75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                        <span className="font-bold text-white">
                          {t.test_id} · {t.name}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded uppercase font-bold ${
                            t.status === 'exception'
                              ? 'bg-rose-500/25 text-rose-200'
                              : t.status === 'info'
                                ? 'bg-amber-500/20 text-amber-200'
                                : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          {t.status} ({t.exceptions_count}/{t.tested_count})
                        </span>
                      </div>
                      <p className="text-slate-300 text-[11px]">{t.narrative}</p>
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {t.findings_refs.map((ref) => (
                          <button
                            key={ref}
                            type="button"
                            onClick={() => onOpenEvidence(ref)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/40 font-mono text-[10px] text-cyan-200"
                          >
                            {ref} <ExternalLink className="w-2.5 h-2.5" />
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-2.5 text-[11px] text-emerald-200">
                  <strong>Independent Reviewer Re-Derivation:</strong> {rep.reviewer_notes}
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      {/* ITEM 3: DEDICATED CASH & BANK AUDIT REPORT */}
      <div className="rounded-2xl border border-cyan-500/40 bg-slate-900/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Landmark className="w-4 h-4 text-cyan-400" /> Dedicated Cash &amp; Bank Audit Report
              (cash_audit + reviewer_cash_audit)
            </h3>
            <p className="text-xs text-slate-400">
              Bank Statement 07 tie-out to FS Note 7.5 Cash, AP wire IBAN tracing, insider/offshore IBAN screening &amp; cut-off
            </p>
          </div>
          {cashRep && (
            <span
              className={`px-2.5 py-1 rounded-full font-mono text-[10.5px] font-bold border uppercase ${
                cashRep.tie_out_status === 'reconciled'
                  ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                  : 'border-rose-400/60 bg-rose-500/20 text-rose-200'
              }`}
            >
              {cashRep.tie_out_status.replace(/_/g, ' ')}
            </span>
          )}
        </div>

        {!cashRep ? (
          <p className="text-xs text-slate-500 py-4 text-center">Awaiting Cash Audit Bot...</p>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 font-mono text-xs">
              <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
                <div className="text-[9.5px] uppercase text-slate-400">Bank Lines</div>
                <div className="text-base font-extrabold text-white">{cashRep.bank_lines_count}</div>
              </div>
              <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
                <div className="text-[9.5px] uppercase text-slate-400">AP Wires Matched</div>
                <div className="text-base font-extrabold text-emerald-300">{cashRep.ap_matched_count}</div>
              </div>
              <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
                <div className="text-[9.5px] uppercase text-slate-400">FS Cash Note 7.5</div>
                <div className="text-sm font-extrabold text-cyan-300">
                  {cashRep.closing_balance_fs_eur !== null
                    ? `€${cashRep.closing_balance_fs_eur.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                    : '—'}
                </div>
              </div>
              <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
                <div className="text-[9.5px] uppercase text-slate-400">Debits Traced</div>
                <div className="text-sm font-extrabold text-amber-300">
                  €{Math.round(cashRep.total_debits_eur).toLocaleString('en-US')}
                </div>
              </div>
              <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
                <div className="text-[9.5px] uppercase text-slate-400">Suspicious Wires</div>
                <div
                  className={`text-base font-extrabold ${
                    cashRep.unmatched_or_suspicious.length > 0 ? 'text-rose-400' : 'text-emerald-300'
                  }`}
                >
                  {cashRep.unmatched_or_suspicious.length}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-300">{cashRep.cutoff_notes}</p>

            {cashRep.unmatched_or_suspicious.length > 0 && (
              <div className="space-y-2">
                {cashRep.unmatched_or_suspicious.map((u) => (
                  <div
                    key={u.bank_ref}
                    className="rounded-xl border border-rose-500/55 bg-rose-950/30 p-3 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                      <span className="font-bold text-rose-200">
                        {u.bank_ref} · {u.date} · IBAN: {u.payee_iban ?? '—'}
                      </span>
                      <span className="font-extrabold text-amber-300">
                        €{u.amount_eur.toLocaleString('en-US')}
                      </span>
                    </div>
                    <p className="text-rose-100">{u.risk_reason}</p>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {u.linked_refs.map((ref) => (
                        <button
                          key={ref}
                          type="button"
                          onClick={() => onOpenEvidence(ref)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 font-mono text-[10px] text-cyan-200"
                        >
                          Verify {ref} <ExternalLink className="w-2.5 h-2.5" />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-2.5 text-[11px] text-emerald-200">
              <strong>Independent Reviewer Re-Derivation:</strong> {cashRep.reviewer_notes}
            </div>
          </>
        )}
      </div>

      {/* ITEM 4: FLEXIBLE EVIDENCE RIGHTS ANALYSIS & DERIVED NEEDED LOGS */}
      <div className="rounded-2xl border border-amber-400/35 bg-slate-900/70 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-amber-300" /> Flexible Evidence Rights Analysis &amp;
              Derived Needed Logs
            </h3>
            <p className="text-xs text-slate-400">
              Auto-ingests arbitrary user masterfiles, ERP role matrices, or generic logs (CSV/XLSX/JSON) → identifies SoD conflicts → derives required audit logs
            </p>
          </div>
          <span className="font-mono text-[10.5px] px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-amber-200">
            {rights?.detected_sources.length ?? 0} Actor/Rights Sources Analyzed
          </span>
        </div>

        {rights && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* User Rights & SoD Conflicts Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/75">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-slate-900 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="p-2.5">User</th>
                    <th className="p-2.5">Risk</th>
                    <th className="p-2.5">Observed / Configured Rights &amp; SoD Conflicts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {rights.user_rights_matrix.map((u) => (
                    <tr key={u.user} className="text-slate-200 align-top">
                      <td className="p-2.5 font-bold text-white whitespace-nowrap">{u.user}</td>
                      <td className="p-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            u.risk_level === 'HIGH'
                              ? 'bg-rose-500/25 text-rose-200'
                              : u.risk_level === 'MEDIUM'
                                ? 'bg-amber-500/20 text-amber-200'
                                : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          {u.risk_level}
                        </span>
                      </td>
                      <td className="p-2.5 space-y-1">
                        <div className="text-[10.5px] text-slate-300">
                          {u.roles_or_rights.join(', ')}
                        </div>
                        {u.sod_conflicts.map((c) => (
                          <div
                            key={c}
                            className="text-[10.5px] text-rose-300 font-bold flex items-center gap-1"
                          >
                            <ShieldAlert className="w-3 h-3 shrink-0" /> {c}
                          </div>
                        ))}
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {u.source_refs.slice(0, 3).map((ref) => (
                            <button
                              key={ref}
                              type="button"
                              onClick={() => onOpenEvidence(ref)}
                              className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 hover:border-cyan-400 text-[9.5px] text-cyan-300"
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

            {/* Derived Needed Logs Planner */}
            <div className="space-y-2">
              <div className="font-mono text-[10.5px] uppercase text-amber-300 font-bold">
                Derived Audit Logs Required (Based on Rights &amp; Risk Exposure)
              </div>
              {rights.derived_needed_logs.map((l) => (
                <div
                  key={l.log_name}
                  className={`rounded-xl border p-3 text-xs space-y-1 ${
                    l.status === 'missing'
                      ? 'border-rose-500/60 bg-rose-950/30'
                      : 'border-slate-800 bg-slate-950/75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white">{l.log_name}</span>
                    <div className="flex items-center gap-1.5 font-mono text-[10px] shrink-0">
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 uppercase">
                        {l.priority}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-bold uppercase ${
                          l.status === 'present'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/30 text-rose-200'
                        }`}
                      >
                        {l.status === 'present' ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 inline mr-0.5" /> PRESENT
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="w-3 h-3 inline mr-0.5" /> MISSING
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                  <p className="text-slate-300 text-[11px]">{l.reason}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
