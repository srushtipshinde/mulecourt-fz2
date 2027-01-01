import React, { useState } from 'react';
import { Lock, ShieldCheck, Unlock } from 'lucide-react';
import { FreezePlanComparison } from '../types/mulecourt';

interface FreezePlannerViewProps {
  plan: FreezePlanComparison;
  onOpenCase: (accountId: string) => void;
}

export const FreezePlannerView: React.FC<FreezePlannerViewProps> = ({
  plan,
  onOpenCase,
}) => {
  const [policyMode, setPolicyMode] = useState<'precision' | 'legacy'>('precision');

  return (
    <div className="space-y-5">
      {/* Header + Policy Toggle */}
      <div className="mc-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            Collateral-Minimizing Lien &amp; Freeze Planner
          </div>
          <h2 className="text-lg font-bold text-white mt-0.5">
            Hold Only What You Can Trace — Penalise Innocent Rupees Locked
          </h2>
          <p className="text-xs text-slate-400 mt-1 max-w-2xl">
            Aligned with MHA SOP (2 Jan 2026) and Allahabad High Court guidance that a cybercrime lien should not exceed the disputed or traced amount. Legacy systems freeze 100% of every flagged account; MuleCourt compares that with targeted holds and reports funds not held compared with full freeze (note: this includes balances on both honest and flagged accounts).
          </p>
        </div>

        <div className="flex rounded-xl border border-slate-700 bg-slate-950 p-1">
          <button
            onClick={() => setPolicyMode('precision')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              policyMode === 'precision'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            MuleCourt Precision Lien
          </button>
          <button
            onClick={() => setPolicyMode('legacy')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              policyMode === 'legacy'
                ? 'bg-rose-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Legacy Full Freeze
          </button>
        </div>
      </div>

      {/* Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="mc-card mc-card-hover rounded-2xl p-4 relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-rose-500/80 to-rose-400/20" />
          <div className="flex items-center justify-between text-xs text-rose-300 font-medium">
            <span>Legacy Full-Freeze Lockup</span>
            <Lock className="w-4 h-4" />
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-rose-200">
            Rs {plan.legacyFullFreezeTotalLocked.toLocaleString('en-IN')}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Total balance locked across all accounts flagged by rules/score
          </div>
        </div>

        <div className="mc-card mc-card-hover rounded-2xl p-4 relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-emerald-500/80 to-emerald-400/20" />
          <div className="flex items-center justify-between text-xs text-emerald-300 font-medium">
            <span>MuleCourt Precision Lien Total</span>
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-200">
            Rs {plan.precisionTotalLien.toLocaleString('en-IN')}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Targeted holds only on traced / unexplained balances
          </div>
        </div>

        <div className="mc-card mc-card-hover rounded-2xl p-4 relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-sky-500/80 to-sky-400/20" />
          <div className="flex items-center justify-between text-xs text-sky-300 font-medium">
            <span>Funds Not Held vs. Full Freeze</span>
            <Unlock className="w-4 h-4" />
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-sky-200">
            Rs {plan.precisionFundsNotHeld.toLocaleString('en-IN')}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Full-freeze lockup minus precision lien (all flagged accounts, not only innocent ones)
          </div>
        </div>
      </div>

      {/* Visual Collateral Savings Bar */}
      <div className="mc-card rounded-2xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between text-xs">
          <span className="font-semibold text-slate-200">
            Collateral Lockup Comparison (Out of Rs {plan.legacyFullFreezeTotalLocked.toLocaleString('en-IN')} Legacy Freeze)
          </span>
          <span className="font-mono text-emerald-300 tabular-nums">
            {plan.legacyFullFreezeTotalLocked > 0
              ? Math.round((plan.precisionFundsNotHeld / plan.legacyFullFreezeTotalLocked) * 100)
              : 0}% of full-freeze total not held
          </span>
        </div>
        <div className="h-3.5 w-full rounded-full bg-slate-950 border border-slate-800 overflow-hidden flex">
          <div
            className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full transition-all duration-300"
            style={{
              width: `${
                plan.legacyFullFreezeTotalLocked > 0
                  ? Math.round((plan.precisionTotalLien / plan.legacyFullFreezeTotalLocked) * 100)
                  : 0
              }%`,
            }}
            title="Targeted Precision Lien"
          />
          <div
            className="bg-sky-500/35 h-full transition-all duration-300"
            style={{
              width: `${
                plan.legacyFullFreezeTotalLocked > 0
                  ? Math.round((plan.precisionFundsNotHeld / plan.legacyFullFreezeTotalLocked) * 100)
                  : 0
              }%`,
            }}
            title="Funds not held compared with full freeze"
          />
        </div>
        <div className="flex flex-wrap gap-4 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Precision Lien Held
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-sky-500/50" /> Funds Not Held vs. Full Freeze
          </span>
        </div>
      </div>

      {/* Per-Account Breakdown Table */}
      <div className="mc-card rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">
            Account-by-Account Hold Plan ({policyMode === 'precision' ? 'MuleCourt Precision Lien' : 'Legacy Full Freeze'})
          </h3>
          <span className="text-[11px] text-slate-400">
            Recommendations only — human reviewer authorizes any lien
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/80 text-slate-400 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">Current Balance</th>
                <th className="px-4 py-3">Legacy Full Freeze</th>
                <th className="px-4 py-3">MuleCourt Lien</th>
                <th className="px-4 py-3">Funds Not Held vs. Full Freeze</th>
                <th className="px-4 py-3">Policy Rationale</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {plan.items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-400">
                    No accounts are currently flagged or traced for hold review.
                  </td>
                </tr>
              )}
              {plan.items.map((item) => {
                const activeHold =
                  policyMode === 'precision'
                    ? item.precisionLien
                    : item.fullFreezeLockup;
                return (
                  <tr
                    key={item.accountId}
                    onClick={() => onOpenCase(item.accountId)}
                    className="hover:bg-slate-800/40 cursor-pointer"
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-100">
                        {item.accountName}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {item.accountId}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300">
                      Rs {item.currentBalance.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 font-mono text-rose-300">
                      Rs {item.fullFreezeLockup.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-emerald-300">
                      Rs {activeHold.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 font-mono text-sky-300">
                      Rs {item.fundsNotHeld.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-slate-300 max-w-md">
                      {item.rationale}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
