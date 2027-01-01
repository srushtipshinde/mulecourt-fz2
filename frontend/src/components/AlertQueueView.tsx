import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AccountCaseAnalysis, BenchVerdict } from '../types/mulecourt';

interface AlertQueueViewProps {
  analyses: AccountCaseAnalysis[];
  selectedAccountId: string;
  onSelectCase: (accountId: string) => void;
  showGroundTruth: boolean;
}

export function verdictBadgeClass(verdict: BenchVerdict): string {
  switch (verdict) {
    case 'Urgent review':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/40';
    case 'Review':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
    case 'Watch':
      return 'bg-sky-500/15 text-sky-300 border-sky-500/40';
    case 'Clear':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
  }
}

export const AlertQueueView: React.FC<AlertQueueViewProps> = ({
  analyses,
  selectedAccountId,
  onSelectCase,
  showGroundTruth,
}) => {
  const [filterVerdict, setFilterVerdict] = useState<'ALL' | BenchVerdict>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const activeAccounts = analyses.filter(
    (a) =>
      a.account.inDataset &&
      a.account.id !== 'ACC-VICTIM-01' &&
      !a.account.id.startsWith('SIM-VICTIM-')
  );

  const sorted = [...activeAccounts].sort((a, b) => {
    const order: Record<BenchVerdict, number> = {
      'Urgent review': 0,
      Review: 1,
      Watch: 2,
      Clear: 3,
    };
    const diff = order[a.verdict] - order[b.verdict];
    return diff !== 0 ? diff : b.prosecutor.riskScore - a.prosecutor.riskScore;
  });

  const q = searchQuery.trim().toLowerCase();
  const filtered = sorted
    .filter((a) => filterVerdict === 'ALL' || a.verdict === filterVerdict)
    .filter(
      (a) =>
        !q ||
        a.account.id.toLowerCase().includes(q) ||
        a.account.displayName.toLowerCase().includes(q) ||
        a.account.handle.toLowerCase().includes(q) ||
        a.account.claimedRole.toLowerCase().includes(q)
    );

  const kirana = activeAccounts.find((a) => a.account.id === 'ACC-KIRANA-01');
  const chit = activeAccounts.find((a) => a.account.id === 'ACC-CHIT-01');
  const muleB = activeAccounts.find((a) => a.account.id === 'ACC-MULE-B');

  const counts = {
    urgent: activeAccounts.filter((a) => a.verdict === 'Urgent review').length,
    review: activeAccounts.filter((a) => a.verdict === 'Review').length,
    watch: activeAccounts.filter((a) => a.verdict === 'Watch').length,
    clear: activeAccounts.filter((a) => a.verdict === 'Clear').length,
  };

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5">
        <div className="mc-card mc-card-hover rounded-2xl p-4 relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-rose-500/80 to-rose-400/20" />
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Urgent Review</span>
            <ShieldAlert className="w-4 h-4 text-rose-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-rose-300">{counts.urgent}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Complaint-linked / contradicted claims
          </div>
        </div>
        <div className="mc-card mc-card-hover rounded-2xl p-4 relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-amber-500/80 to-amber-400/20" />
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Needs Review / One Question</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-amber-300">{counts.review}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Mixed funds or pending single check
          </div>
        </div>
        <div className="mc-card mc-card-hover rounded-2xl p-4 relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-sky-500/80 to-sky-400/20" />
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Watchlist</span>
            <Eye className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-sky-300">{counts.watch}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Supported but retained provenance link
          </div>
        </div>
        <div className="mc-card mc-card-hover rounded-2xl p-4 relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-emerald-500/80 to-emerald-400/20" />
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Look-Alikes Cleared</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-300">{counts.clear}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Honest money explained at tx-level
          </div>
        </div>
      </div>

      {/* Look-Alike vs Disguised Mule Spotlight */}
      {kirana && muleB && chit && (
        <div className="mc-card rounded-2xl p-5 bg-gradient-to-br from-slate-900/90 via-slate-900/85 to-emerald-950/25">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                <Scale className="w-3.5 h-3.5" />
                Same Surface Alert — Different Money Stories
              </div>
              <h2 className="text-base font-semibold text-white mt-0.5">
                Why Risk Scores Alone Fail: Honest Look-Alikes vs. Camouflage Mule
              </h2>
            </div>
            <span className="text-xs text-slate-400">
              Click any card to open its full 4-stage MuleCourt trial
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {[
              {
                item: kirana,
                tag: 'Correctly Not Flagged (Verified Look-Alike)',
                accent: 'border-emerald-500/30 hover:border-emerald-400/60',
                glow: 'from-emerald-500/10',
                desc: 'High-velocity fan-in from 8 local payers + immediate distributor payout. Cleared because repeat payers, 980d history, and GST invoices explain 100% of funds (U = 0%).',
              },
              {
                item: chit,
                tag: 'Demo Star: "One Question" Look-Alike',
                accent: 'border-amber-500/30 hover:border-amber-400/60',
                glow: 'from-amber-500/10',
                desc: '10 members pay Rs 5,000; Rs 48,000 leaves at once. Looks mule-like until the Chit-Fund Member Roster is checked — flip it live in Appeal Replay to watch U drop to 0%!',
              },
              {
                item: muleB,
                tag: 'Camouflage Mule Caught by Anti-Spoof',
                accent: 'border-rose-500/30 hover:border-rose-400/60',
                glow: 'from-rose-500/10',
                desc: 'Imitates small merchant hours & repeat micro-transfers, but holds Rs 50,000 victim funds, lacks GST corroboration, and shares mule devices.',
              },
            ].map(({ item, tag, accent, glow, desc }) => (
              <button
                key={item.account.id}
                onClick={() => onSelectCase(item.account.id)}
                className={`mc-card-hover text-left rounded-xl border ${accent} bg-gradient-to-b ${glow} to-slate-950/85 p-4 group cursor-pointer`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-400">{tag}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${verdictBadgeClass(
                      item.verdict
                    )}`}
                  >
                    {item.verdict}
                  </span>
                </div>
                <div className="mt-2 font-semibold text-slate-100 flex items-center justify-between">
                  <span>{item.account.displayName}</span>
                  <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all" />
                </div>
                <div className="text-xs font-mono text-slate-400 mt-0.5">
                  {item.account.handle}
                </div>
                <p className="text-xs text-slate-300 mt-2.5 leading-relaxed">{desc}</p>
                <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-xs tabular-nums">
                  <span className="text-slate-400">
                    Prosecutor:{' '}
                    <strong className="text-slate-100">{item.prosecutor.riskScore}/100</strong>
                  </span>
                  <span className="text-slate-400">
                    Unexplained U:{' '}
                    <strong
                      className={
                        item.defence.unexplainedShare <= 0.05
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }
                    >
                      {Math.round(item.defence.unexplainedShare * 100)}%
                    </strong>
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Full Ranked Queue Table */}
      <div className="mc-card rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Prioritised Account-Behaviour & Money-Defence Queue
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Ranked by Bench severity and Prosecutor risk score; outputs are review indicators, never proof of wrongdoing.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search accounts by ID, name, handle, or role"
              placeholder="Search account / handle / role..."
              className="bg-slate-950/80 border border-slate-700/80 rounded-lg px-2.5 py-1 text-xs text-slate-200 w-full sm:w-48 focus:outline-none focus:border-emerald-500/50"
            />
            <div className="flex flex-wrap gap-1.5">
              {(['ALL', 'Urgent review', 'Review', 'Watch', 'Clear'] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setFilterVerdict(v)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                    filterVerdict === v
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                      : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {v === 'ALL' ? `All (${activeAccounts.length})` : v}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/80 text-slate-400 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-4 py-3">Account & Claimed Story</th>
                <th className="px-4 py-3">Prosecutor Risk</th>
                <th className="px-4 py-3">Unexplained Share (U)</th>
                <th className="px-4 py-3">Traced Lien</th>
                <th className="px-4 py-3">Bench Verdict</th>
                <th className="px-4 py-3">Key Reason / One Question</th>
                {showGroundTruth && <th className="px-4 py-3">Eval Truth</th>}
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={showGroundTruth ? 8 : 7}
                    className="px-4 py-8 text-center text-xs text-slate-400"
                  >
                    No accounts match the current verdict filter or search query.{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setFilterVerdict('ALL');
                        setSearchQuery('');
                      }}
                      className="text-emerald-300 underline hover:text-emerald-200 cursor-pointer"
                    >
                      Clear filters
                    </button>
                  </td>
                </tr>
              )}
              {filtered.map((item) => {
                const isSelected = item.account.id === selectedAccountId;
                return (
                  <tr
                    key={item.account.id}
                    onClick={() => onSelectCase(item.account.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-emerald-500/10'
                        : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-100">
                        {item.account.displayName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {item.account.handle} · {item.account.bank}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Claim: {item.account.claimedRole}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-mono font-bold ${
                            item.prosecutor.riskScore >= 70
                              ? 'text-rose-400'
                              : item.prosecutor.riskScore >= 50
                              ? 'text-amber-300'
                              : 'text-emerald-400'
                          }`}
                        >
                          {item.prosecutor.riskScore}
                        </span>
                        <div className="w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full ${
                              item.prosecutor.riskScore >= 70
                                ? 'bg-rose-500'
                                : item.prosecutor.riskScore >= 50
                                ? 'bg-amber-400'
                                : 'bg-emerald-500'
                            }`}
                            style={{ width: `${item.prosecutor.riskScore}%` }}
                          />
                        </div>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        {item.prosecutor.rulesTriggered.length} triggers
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-slate-100">
                        {Math.round(item.defence.unexplainedShare * 100)}%
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {item.defence.outcome}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200">
                      {item.traceRange ? (
                        <div>
                          <div className="text-amber-300">
                            Rs {item.traceRange.suggestedLien.toLocaleString('en-IN')}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            of Rs {item.account.currentBalance.toLocaleString('en-IN')}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${verdictBadgeClass(
                          item.verdict
                        )}`}
                      >
                        {item.verdict === 'Clear' && <CheckCircle2 className="w-3 h-3" />}
                        {item.verdict}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <div className="text-slate-300 line-clamp-2">
                        {item.oneQuestion.hasQuestion ? (
                          <span className="inline-flex items-start gap-1 text-amber-200">
                            <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                            <span>{item.oneQuestion.targetTitle}</span>
                          </span>
                        ) : (
                          item.verdictReason
                        )}
                      </div>
                    </td>
                    {showGroundTruth && (
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-400">
                        {item.account.groundTruth}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectCase(item.account.id);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-emerald-600 text-slate-200 hover:text-white font-medium transition-colors"
                      >
                        Open Trial
                      </button>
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
