import React from 'react';
import { BarChart3, CheckCircle2, Clock, FlaskConical, ShieldAlert } from 'lucide-react';
import {
  AccountCaseAnalysis,
  DatasetBenchmarkReport,
  FreezePlanComparison,
} from '../types/mulecourt';
import { verdictBadgeClass } from './AlertQueueView';

interface AblationStressViewProps {
  report: DatasetBenchmarkReport;
  freezePlan: FreezePlanComparison;
  analyses: AccountCaseAnalysis[];
  onOpenCase: (accountId: string) => void;
}

export const AblationStressView: React.FC<AblationStressViewProps> = ({
  report,
  freezePlan,
  analyses,
  onOpenCase,
}) => {
  const { metrics } = report;
  const adversarialCases = [
    {
      scenario: '1. Genuine merchant with repeat customers & supplier payouts',
      accountId: 'ACC-KIRANA-01',
      expected: 'Support explanation when tx-level evidence & GST agree',
    },
    {
      scenario: '2. Mule deliberately imitates merchant behaviour',
      accountId: 'ACC-MULE-B',
      expected: 'Avoid clearing funds based only on behavioural resemblance',
    },
    {
      scenario: '3. Normally legitimate account misused briefly',
      accountId: 'ACC-FREELANCE-01',
      expected: 'Separate historical baseline from suspicious overnight burst',
    },
    {
      scenario: '4. Legitimate and suspicious funds coexist',
      accountId: 'ACC-RENT-01',
      expected: 'Explain only supported rent portion; keep stranger inflow unresolved',
    },
    {
      scenario: '5. Innocent recipient paid by suspicious upstream account',
      accountId: 'ACC-MERCH-INNOCENT',
      expected: 'Retain upstream trace link while avoiding guilt by association',
    },
    {
      scenario: '6. VPN / shared campus Wi-Fi / incomplete cross-bank logs',
      accountId: 'ACC-HOSTEL-01',
      expected: 'Show IP uncertainty & data gaps; do not overstate attribution',
    },
  ];

  const pct = (n: number | null) => (n === null ? '—' : `${Math.round(n * 100)}%`);
  const barWidth = (n: number | null) => (n === null ? '0%' : `${Math.round(n * 100)}%`);

  return (
    <div className="space-y-6">
      {/* 3-Stage Ablation Benchmark */}
      <div className="mc-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-400">
              <BarChart3 className="w-4 h-4" />
              3-Stage Live Ablation Benchmark (Same Synthetic Dataset)
            </div>
            <h2 className="text-lg font-bold text-white mt-0.5">
              Does Adding Money-Level Defence Cut False Alerts Without Losing Mules?
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
            <span className="bg-slate-950 border border-slate-800 px-3 py-1 rounded-lg font-mono">
              {report.splitTimestamp
                ? `Holdout Test Split: ${report.testCount} accounts (trained on ${report.trainCount})`
                : `Full Eval Set: ${report.testCount} accounts`}
            </span>
            <span className="bg-slate-950 border border-slate-800 px-3 py-1 rounded-lg font-mono inline-flex items-center gap-1 text-emerald-300">
              <Clock className="w-3 h-3" />
              Latency: {report.processingLatencyMs.toFixed(1)} ms
            </span>
          </div>
        </div>

        {report.labeledCount === 0 && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 px-4 py-3 text-xs text-amber-200 font-semibold">
            No labels: accuracy not available — this dataset has no evaluation ground-truth labels, so precision, recall, and false-alert rate are withheld instead of reporting 100%.
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/90 text-slate-400 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Pipeline Stage</th>
                <th className="px-4 py-3">Precision</th>
                <th className="px-4 py-3">Recall (Mules Caught)</th>
                <th className="px-4 py-3">False-Alert Rate</th>
                <th className="px-4 py-3">False-Explanation</th>
                <th className="px-4 py-3">Review Workload</th>
                <th className="px-4 py-3">Analyst Effort</th>
                <th className="px-4 py-3">TP / FP / FN / TN</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {metrics.map((m, idx) => (
                <tr
                  key={m.stageName}
                  className={
                    idx === 2
                      ? 'bg-emerald-950/25 font-medium'
                      : 'bg-slate-900/40'
                  }
                >
                  <td className="px-4 py-3 text-slate-100 font-semibold">
                    {m.stageName}
                  </td>
                  <td className="px-4 py-3 font-mono text-emerald-300">
                    {pct(m.precision)}
                  </td>
                  <td className="px-4 py-3 font-mono text-sky-300">
                    {pct(m.recall)}
                  </td>
                  <td className="px-4 py-3 font-mono">
                    <span
                      className={
                        m.falseAlertRate === null
                          ? 'text-slate-400'
                          : m.falseAlertRate <= 0.15
                          ? 'text-emerald-300'
                          : 'text-rose-300'
                      }
                    >
                      {pct(m.falseAlertRate)}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-300">
                    {pct(m.falseExplanationRate)}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-200">
                    {pct(m.reviewWorkloadPct)}
                  </td>
                  <td className="px-4 py-3 font-mono text-amber-300">
                    {m.avgAnalystChecks} checks
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-400">
                    {report.labeledCount === 0
                      ? '—'
                      : `${m.tp} / ${m.fp} / ${m.fn} / ${m.tn}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Visual Bars */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          {metrics.map((m) => (
            <div
              key={m.stageName}
              className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-2.5 text-xs"
            >
              <div className="font-semibold text-slate-200">{m.stageName}</div>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400">Precision</span>
                  <span className="font-mono text-emerald-300">{pct(m.precision)}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: barWidth(m.precision) }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400">Recall</span>
                  <span className="font-mono text-sky-300">{pct(m.recall)}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-sky-500"
                    style={{ width: barWidth(m.recall) }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400">False-Alert Rate (Lower is better)</span>
                  <span className="font-mono text-rose-300">{pct(m.falseAlertRate)}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-rose-500"
                    style={{ width: barWidth(m.falseAlertRate) }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
        {report.labeledCount > 0 && freezePlan.legacyInnocentLocked !== null && (
          <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 px-4 py-3 text-xs text-sky-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Evaluation-only (uses ground-truth labels):</strong> Legacy full-freeze rules would lock an estimated{' '}
              <strong className="font-mono">
                Rs {freezePlan.legacyInnocentLocked.toLocaleString('en-IN')}
              </strong>{' '}
              in innocent/non-traced balances. Total funds not held compared with full freeze:{' '}
              <strong className="font-mono">
                Rs {freezePlan.precisionFundsNotHeld.toLocaleString('en-IN')}
              </strong>
              .
            </span>
          </div>
        )}

      </div>

      {/* 6 Adversarial Stress-Test Matrix */}
      <div className="mc-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <FlaskConical className="w-4 h-4 text-violet-400" />
          <div>
            <h3 className="text-base font-semibold text-white">
              Adversarial &amp; Camouflage Stress-Test Suite (Live Results)
            </h3>
            <p className="text-xs text-slate-400">
              Tests all 6 failure modes from the MuleCourt Solution Review — try toggling proof in Appeal Replay and return here to watch the metrics adapt.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {adversarialCases.map((tc) => {
            const analysis = analyses.find((a) => a.account.id === tc.accountId);
            if (!analysis) return null;
            return (
              <div
                key={tc.accountId}
                onClick={() => onOpenCase(tc.accountId)}
                className="mc-card-hover rounded-xl border border-slate-800/90 hover:border-emerald-500/50 bg-slate-950/75 p-4 cursor-pointer space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-100">
                    {tc.scenario}
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${verdictBadgeClass(
                      analysis.verdict
                    )}`}
                  >
                    {analysis.verdict}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  <strong className="text-slate-300">Required Discipline:</strong>{' '}
                  {tc.expected}
                </div>
                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
                  <span className="font-mono text-slate-300">
                    {analysis.account.displayName}
                  </span>
                  <span className="flex items-center gap-1 font-mono text-emerald-300">
                    {analysis.defence.outcome === 'Supported' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                    )}
                    U={Math.round(analysis.defence.unexplainedShare * 100)}% (
                    {analysis.defence.outcome})
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
