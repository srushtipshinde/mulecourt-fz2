import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileCheck2,
  Gavel,
  GitBranch,
  History,
  Languages,
  MapPin,
  Radio,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wifi,
  XCircle,
} from 'lucide-react';
import { generateCaseSummary } from '../engine/bench';
import { generatePrintableCaseDossierHTML } from '../engine/dossier';
import {
  AccountCaseAnalysis,
  AnalystDisposition,
  AppealAuditEntry,
  CorroborationItem,
  DeviceNode,
  InvestigatorDecision,
  LanguageCode,
  SessionSignal,
} from '../types/mulecourt';
import { verdictBadgeClass } from './AlertQueueView';

interface CaseTrialViewProps {
  analyses: AccountCaseAnalysis[];
  selectedAccountId: string;
  onSelectAccount: (id: string) => void;
  corroborations: CorroborationItem[];
  onToggleCorroboration: (corroborationId: string) => void;
  auditLog: AppealAuditEntry[];
  sessions: SessionSignal[];
  devices: DeviceNode[];
  decisions: Record<string, InvestigatorDecision>;
  onSaveDecision: (decision: InvestigatorDecision) => void;
  onRequestCrossBankSession: (accountId: string) => void;
  sessionRequestMessage?: string | null;
  persistenceEnabled?: boolean;
}

interface ScoreGaugeProps {
  value: number; // 0..100
  label: string;
  colorClass: string;
  strokeColor: string;
}

const ScoreGauge: React.FC<ScoreGaugeProps> = ({
  value,
  label,
  colorClass,
  strokeColor,
}) => {
  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.max(0, Math.min(100, value)) / 100);

  return (
    <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
      <svg className="w-16 h-16 -rotate-90" viewBox="0 0 60 60">
        <circle
          cx="30"
          cy="30"
          r={radius}
          fill="none"
          stroke="rgba(148,163,184,0.16)"
          strokeWidth="5"
        />
        <circle
          cx="30"
          cy="30"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 350ms ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-sm font-bold font-mono leading-none ${colorClass}`}>
          {label}
        </span>
      </div>
    </div>
  );
};

export const CaseTrialView: React.FC<CaseTrialViewProps> = ({
  analyses,
  selectedAccountId,
  onSelectAccount,
  corroborations,
  onToggleCorroboration,
  auditLog,
  sessions,
  devices,
  decisions,
  onSaveDecision,
  onRequestCrossBankSession,
  sessionRequestMessage,
  persistenceEnabled = false,
}) => {
  const [summaryLang, setSummaryLang] = useState<LanguageCode>('en');
  const [copied, setCopied] = useState(false);
  const [draftDisposition, setDraftDisposition] =
    useState<AnalystDisposition>('Pending Review');
  const [draftNote, setDraftNote] = useState('');
  const [reviewerName, setReviewerName] = useState('Analyst-01 (NCRP Desk)');
  const [savedBanner, setSavedBanner] = useState(false);

  const inDatasetCases = analyses.filter(
    (a) => a.account.inDataset && a.account.id !== 'ACC-VICTIM-01'
  );
  const current =
    inDatasetCases.find((a) => a.account.id === selectedAccountId) ??
    inDatasetCases[0];

  if (!current) return null;

  const {
    account,
    prosecutor,
    defence,
    traceRange,
    recursiveTrace,
    verdict,
    verdictReason,
    oneQuestion,
    evidenceLedger,
  } = current;

  const accountCorrs = corroborations.filter((c) => c.accountId === account.id);
  const accountAudit = auditLog.filter((a) => a.accountId === account.id);
  const summaryText = generateCaseSummary(current, summaryLang);

  const supportedPct =
    defence.totalFlaggedValue > 0
      ? Math.round((defence.supportedFlaggedValue / defence.totalFlaggedValue) * 100)
      : 0;
  const unexplainedPct = Math.round(defence.unexplainedShare * 100);

  const handleCopySummary = () => {
    navigator.clipboard?.writeText(summaryText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const quickPicks = [
    { id: 'ACC-CHIT-01', label: 'Priya Chit-Fund (One Question)' },
    { id: 'ACC-MULE-B', label: 'Suresh Ent. (Camouflage Mule)' },
    { id: 'ACC-FREELANCE-01', label: 'Kavita Studio (Mixed Funds)' },
    { id: 'ACC-MERCH-INNOCENT', label: 'Metro Elec. (Innocent Shield)' },
    { id: 'ACC-KIRANA-01', label: 'Rajesh Kirana (Cleared)' },
    { id: 'ACC-HOSTEL-01', label: 'Ananya Hostel (VPN Noise)' },
  ];

  return (
    <div className="space-y-5">
      {/* Case Selector Strip */}
      <div className="mc-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 mr-1">
            Quick Demo Cases:
          </span>
          {quickPicks.map((qp) => (
            <button
              key={qp.id}
              onClick={() => onSelectAccount(qp.id)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                account.id === qp.id
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50 shadow-sm shadow-emerald-950/40'
                  : 'bg-slate-950/70 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              {qp.label}
            </button>
          ))}
        </div>
        <select
          value={account.id}
          aria-label="Select account case to inspect"
          onChange={(e) => onSelectAccount(e.target.value)}
          className="bg-slate-950/90 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-slate-200 w-full sm:w-auto max-w-full focus:outline-none focus:border-emerald-500/60"
        >
          {inDatasetCases.map((c) => (
            <option key={c.account.id} value={c.account.id}>
              {c.account.displayName} ({c.verdict})
            </option>
          ))}
        </select>
      </div>

      {/* Stage 4 Bench Verdict Header */}
      <div className="mc-card rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-slate-800/90 border border-slate-700/70 text-slate-200">
                {account.id}
              </span>
              <span className="text-xs text-slate-400">{account.scenarioTag}</span>
            </div>
            <h2 className="text-xl font-bold text-white mt-1.5 tracking-tight">
              {account.displayName}
            </h2>
            <p className="text-xs font-mono text-slate-400 mt-0.5">
              {account.handle} · {account.bank} · City: {account.registeredCity} ·
              Age: {account.accountAgeDays}d · Claimed Role: {account.claimedRole}
            </p>
            <p className="text-xs text-slate-300 mt-2.5 max-w-3xl leading-relaxed">
              {account.summaryContext}
            </p>
          </div>

          <div className="flex flex-col items-end gap-2">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              4. Bench Recommendation
            </div>
            <div
              className={`px-4 py-1.5 rounded-full text-sm font-bold border shadow-sm ${verdictBadgeClass(
                verdict
              )}`}
            >
              {verdict}
            </div>
            <div className="text-xs text-slate-400 max-w-xs text-right leading-relaxed">
              {verdictReason}
            </div>
          </div>
        </div>
      </div>

      {/* The "One Question" & Live Appeal Replay */}
      <div className="mc-panel-oneq rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <Sparkles className="w-4 h-4" />
              Counterfactual &ldquo;One Question&rdquo; Triage + Live Appeal Replay
            </div>
            <p className="text-sm font-medium text-slate-100">
              {oneQuestion.questionText}
            </p>
            {oneQuestion.hasQuestion && (
              <div className="flex flex-wrap gap-3 text-xs pt-1">
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                  Current U: <strong>{Math.round(oneQuestion.currentU * 100)}%</strong> (
                  {oneQuestion.currentVerdict})
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/40 text-emerald-300">
                  If Verified: U = <strong>{Math.round(oneQuestion.ifTrueU * 100)}%</strong> (
                  {oneQuestion.ifTrueVerdict})
                </span>
                <span className="px-2 py-0.5 rounded bg-rose-950/70 border border-rose-500/40 text-rose-300">
                  If Unverified: U = <strong>{Math.round(oneQuestion.ifFalseU * 100)}%</strong> (
                  {oneQuestion.ifFalseVerdict})
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Interactive Corroboration Toggles (Appeal Replay) */}
        {accountCorrs.length > 0 && (
          <div className="mt-4 pt-4 border-t border-amber-500/20">
            <div className="text-xs font-semibold text-slate-300 mb-2">
              Attach / Verify Account Holder Evidence (Live Appeal Replay):
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {accountCorrs.map((corr) => (
                <div
                  key={corr.id}
                  className={`rounded-xl border p-3 flex items-start justify-between gap-3 ${
                    corr.contradictsClaim
                      ? 'border-rose-500/40 bg-rose-950/20'
                      : corr.currentlyVerified
                      ? 'border-emerald-500/40 bg-emerald-950/20'
                      : 'border-slate-700 bg-slate-950/70'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                      {corr.contradictsClaim ? (
                        <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      ) : corr.currentlyVerified ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      )}
                      {corr.title}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {corr.description}
                    </p>
                    <div className="text-[10px] font-mono text-slate-500 mt-1">
                      Supports Rs {corr.supportedAmount.toLocaleString('en-IN')} ·{' '}
                      {corr.provenance}
                    </div>
                  </div>
                  {!corr.contradictsClaim && (
                    <button
                      onClick={() => onToggleCorroboration(corr.id)}
                      className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        corr.currentlyVerified
                          ? 'bg-slate-800 hover:bg-rose-600/80 text-slate-200'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      }`}
                    >
                      {corr.currentlyVerified ? 'Revoke Proof' : 'Verify Proof'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {accountAudit.length > 0 && (
          <div className="mt-3 pt-3 border-t border-amber-500/20">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 mb-1.5">
              <History className="w-3.5 h-3.5 text-amber-400" />
              Appeal Replay Audit Log
            </div>
            <div className="space-y-1">
              {accountAudit.map((entry) => (
                <div
                  key={entry.id}
                  className="text-[11px] font-mono text-slate-300 bg-slate-950/60 px-2.5 py-1 rounded border border-slate-800"
                >
                  [{entry.timestamp}] {entry.action} {entry.corroborationId} → U:{' '}
                  {Math.round(entry.beforeU * 100)}% → {Math.round(entry.afterU * 100)}% |
                  Verdict: {entry.beforeVerdict} → {entry.afterVerdict}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Stage 1 (Prosecutor) & Stage 2 (Money-Level Defence) Side-by-Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. PROSECUTOR */}
        <div className="mc-panel-prosecutor rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-400">
                1. Prosecutor Engine
              </div>
              <h3 className="text-base font-semibold text-white">
                Why This Looks Suspicious
              </h3>
              <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                ML Score: {prosecutor.mlScore}/100 · Rules:{' '}
                <span className={prosecutor.rulesFlagged ? 'text-rose-300 font-semibold' : 'text-emerald-300'}>
                  {prosecutor.rulesFlagged ? 'Flagged' : 'Clean'}
                </span>
              </div>
            </div>
            <ScoreGauge
              value={prosecutor.riskScore}
              label={`${prosecutor.riskScore}`}
              colorClass="text-rose-300"
              strokeColor={prosecutor.riskScore >= 70 ? '#fb7185' : prosecutor.riskScore >= 45 ? '#fbbf24' : '#34d399'}
            />
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-300 mb-1.5">
              Triggered Behavioural &amp; Graph Rules
            </div>
            {prosecutor.rulesTriggered.length > 0 ? (
              <ul className="space-y-1.5">
                {prosecutor.rulesTriggered.map((r, i) => (
                  <li
                    key={i}
                    className="text-xs text-rose-200 bg-rose-950/35 border border-rose-500/25 rounded-xl px-3 py-2 flex items-start gap-2"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-xs text-slate-400 bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2">
                No threshold rule violations triggered.
              </div>
            )}
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-300 mb-2">
              SHAP Feature Attributions (Directional Impact)
            </div>
            <div className="space-y-2.5">
              {prosecutor.shapReasons.map((s) => {
                const barWidth = Math.min(100, Math.round((Math.abs(s.impact) / 30) * 100));
                return (
                  <div key={s.feature} className="text-xs rounded-xl bg-slate-950/55 border border-slate-800/80 p-2.5">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-mono text-slate-200">{s.feature}</span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          s.impact > 0 ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {s.impact > 0 ? `+${s.impact}` : s.impact} pts
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden mb-1">
                      <div
                        className={`h-full rounded-full ${s.impact > 0 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                    <div className="text-[11px] text-slate-400">{s.detail}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* 2. MONEY-LEVEL DEFENCE */}
        <div className="mc-panel-defence rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                2. Money-Level Defence Engine
              </div>
              <h3 className="text-base font-semibold text-white">
                Explain the Money, Not the Whole Account
              </h3>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Status: <strong className="text-slate-200">{defence.outcome}</strong>
              </div>
            </div>
            <ScoreGauge
              value={unexplainedPct}
              label={`${unexplainedPct}%`}
              colorClass={
                unexplainedPct <= 5
                  ? 'text-emerald-300'
                  : unexplainedPct < 50
                  ? 'text-amber-300'
                  : 'text-rose-300'
              }
              strokeColor={
                unexplainedPct <= 5
                  ? '#34d399'
                  : unexplainedPct < 50
                  ? '#fbbf24'
                  : '#fb7185'
              }
            />
          </div>

          {/* Money Split Visual */}
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-slate-400">
                Supported: Rs {defence.supportedFlaggedValue.toLocaleString('en-IN')} (
                {supportedPct}%)
              </span>
              <span className="text-slate-400">
                Total Under Review: Rs{' '}
                {defence.totalFlaggedValue.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-rose-500/40 overflow-hidden flex">
              <div
                className="bg-emerald-500 h-full transition-all duration-300"
                style={{ width: `${supportedPct}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-400 font-mono">
              U = 1 − ({defence.supportedFlaggedValue.toLocaleString('en-IN')} ÷{' '}
              {defence.totalFlaggedValue.toLocaleString('en-IN')}) ={' '}
              {defence.unexplainedShare.toFixed(2)}
            </div>
          </div>

          {/* Anti-Spoof Warnings */}
          {defence.antiSpoofWarnings.length > 0 && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/25 p-3 space-y-1">
              <div className="text-xs font-semibold text-rose-300">
                Anti-Spoof Camouflage Guards Fired:
              </div>
              {defence.antiSpoofWarnings.map((w, idx) => (
                <div key={idx} className="text-xs text-rose-200">
                  • {w}
                </div>
              ))}
            </div>
          )}

          {/* Money Pools Breakdown */}
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-1.5">
              Transaction-Level Pool Accounting (Coexisting Funds Separated)
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
              {defence.moneyPools.map((pool, i) => (
                <div
                  key={i}
                  className="text-xs rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 flex items-start justify-between gap-2"
                >
                  <div>
                    <div className="font-mono text-slate-200">{pool.poolLabel}</div>
                    <div className="text-[11px] text-slate-400">{pool.reason}</div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-semibold ${
                      pool.status === 'Supported'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : pool.status === 'Contradicted'
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {pool.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Best-Fitting Profile 3-Axis Check */}
          {defence.bestProfile && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Best Innocent Profile Fit: {defence.bestProfile.profile}
                </span>
                <span className="font-mono text-slate-300">
                  Fit {defence.bestProfile.fitScore}/100
                </span>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {defence.bestProfile.axisChecks.map((ax) => (
                  <div
                    key={ax.axis}
                    className="text-[11px] flex items-start gap-2 text-slate-300"
                  >
                    {ax.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <span className="font-semibold">{ax.axis}:</span> {ax.detail}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Stage 3: Money Accountant + Bounded Recursive Tracer */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Tri-Accounting Certain Range */}
        <div className="mc-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-sky-400" />
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
                3. Money Accountant (Honest Mixed-Funds Bounds)
              </div>
              <h3 className="text-base font-semibold text-slate-100">
                Tri-Accounting Certain Range & Suggested Lien
              </h3>
            </div>
          </div>

          {traceRange ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
                  <div className="text-slate-400 text-[10px]">Own Funds Before</div>
                  <div className="font-mono font-semibold text-slate-100 mt-0.5">
                    Rs {traceRange.ownFundsBefore.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
                  <div className="text-slate-400 text-[10px]">Victim Money In</div>
                  <div className="font-mono font-semibold text-rose-300 mt-0.5">
                    Rs {traceRange.victimFundsIn.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
                  <div className="text-slate-400 text-[10px]">Sent Onward</div>
                  <div className="font-mono font-semibold text-slate-100 mt-0.5">
                    Rs {traceRange.totalOutflow.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
                  <div className="text-slate-400 text-[10px]">Balance Left</div>
                  <div className="font-mono font-semibold text-emerald-300 mt-0.5">
                    Rs {traceRange.remainingBalance.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              <table className="w-full text-xs text-left border border-slate-800 rounded-xl overflow-hidden">
                <thead className="bg-slate-950 text-slate-400 text-[11px]">
                  <tr>
                    <th className="px-3 py-2">Accounting View</th>
                    <th className="px-3 py-2">Victim Money Sent Onward</th>
                    <th className="px-3 py-2">Victim Money Still in Account</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {traceRange.views.map((v) => (
                    <tr key={v.method} className="bg-slate-900/40">
                      <td className="px-3 py-2 text-slate-200">{v.method}</td>
                      <td className="px-3 py-2 font-mono text-slate-100">
                        Rs {v.victimSentOnward.toLocaleString('en-IN')}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-100">
                        Rs {v.victimStillInAccount.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-sky-950/40 font-semibold">
                    <td className="px-3 py-2 text-sky-300">Certain Range</td>
                    <td className="px-3 py-2 font-mono text-sky-200">
                      Rs {traceRange.certainRangeOnward[0].toLocaleString('en-IN')} –{' '}
                      {traceRange.certainRangeOnward[1].toLocaleString('en-IN')}
                    </td>
                    <td className="px-3 py-2 font-mono text-sky-200">
                      Rs {traceRange.certainRangeInAccount[0].toLocaleString('en-IN')} –{' '}
                      {traceRange.certainRangeInAccount[1].toLocaleString('en-IN')}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs text-emerald-200">
                <strong>Policy-Capped Lien Recommendation:</strong>{' '}
                {traceRange.lienPolicyNote}
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-400">
              No NCRP victim-complaint funds have been traced into this account.
              Suggested lien: <strong>Rs 0</strong>.
            </div>
          )}
        </div>

        {/* Bounded Recursive Source & Onward Tracer */}
        <div className="mc-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-violet-400" />
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-400">
                  Bounded Recursive Investigation
                </div>
                <h3 className="text-base font-semibold text-slate-100">
                  Evidence-Triggered Upstream & Onward Hops
                </h3>
              </div>
            </div>
            <span className="text-xs font-mono text-slate-400">
              Coverage: {recursiveTrace.traceCoveragePct}%
            </span>
          </div>

          {recursiveTrace.hops.length > 0 ? (
            <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
              {recursiveTrace.hops.map((hop) => (
                <div
                  key={`${hop.direction}-${hop.txId}-${hop.step}`}
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    hop.crossBankGap
                      ? 'border-amber-500/40 bg-amber-950/20'
                      : 'border-slate-800 bg-slate-950/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-slate-200">
                      [{hop.direction.toUpperCase()}] {hop.fromId} → {hop.toId}
                    </span>
                    <span className="font-mono font-semibold text-slate-100">
                      Rs {hop.amount.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mt-1 text-[11px]">
                    <span className="text-violet-300">Trigger: {hop.trigger}</span>
                    <span className="text-slate-500 font-mono">
                      {hop.txId} · {hop.crossBankGap ? 'CROSS-BANK DATA GAP' : 'Confirmed'}
                    </span>
                  </div>
                  {hop.gapReason && (
                    <div className="text-[11px] text-amber-300 mt-1">
                      ⚠ {hop.gapReason}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-400">
              No expansion triggers fired beyond direct transactions (bounded search stopped cleanly to avoid pulling innocent accounts into unnecessary investigation).
            </div>
          )}
        </div>
      </div>

      {/* Evidence Ledger + Multilingual Case Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 mc-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Trustworthy Evidence Ledger (Facts vs. Supporting Signals vs. Data Gaps)
              </h3>
              <p className="text-xs text-slate-400">
                Explicitly records provenance and what each IP/device/location signal CANNOT prove.
              </p>
            </div>
          </div>
          <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
            {evidenceLedger.map((e) => (
              <div
                key={e.id}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-200">
                    [{e.category}] {e.title}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      e.status === 'Confirmed'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : e.status === 'Contradiction'
                        ? 'bg-rose-500/20 text-rose-300'
                        : e.status === 'Gap / Missing'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-sky-500/20 text-sky-300'
                    }`}
                  >
                    {e.status}
                  </span>
                </div>
                <div className="text-slate-300">
                  <strong className="text-slate-400">What it tells us:</strong>{' '}
                  {e.whatItTells}
                </div>
                <div className="text-slate-400">
                  <strong>What it cannot prove:</strong> {e.whatItCannotProve}
                </div>
                <div className="text-[10px] font-mono text-slate-500">
                  Provenance: {e.provenance} · {e.timestamp}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Auto-Generated Multilingual Investigator Case Summary */}
        <div className="mc-card rounded-2xl p-5 space-y-3 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
              <Languages className="w-4 h-4 text-emerald-400" />
              Fact-Only Case Summary
            </div>
            <div className="flex gap-1">
              {(['en', 'hi', 'mr'] as const).map((l) => (
                <button
                  key={l}
                  onClick={() => setSummaryLang(l)}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase ${
                    summaryLang === l
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {l === 'en' ? 'EN' : l === 'hi' ? 'हिन्दी' : 'मराठी'}
                </button>
              ))}
            </div>
          </div>
          <pre className="flex-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-200 bg-slate-950/80 border border-slate-800 rounded-xl p-3 font-sans">
            {summaryText}
          </pre>
          <button
            onClick={handleCopySummary}
            className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <ClipboardCopy className="w-3.5 h-3.5" />
            {copied ? 'Copied Case Summary!' : 'Copy Computed Case Summary'}
          </button>
        </div>
      </div>

      {/* Network & Location Intelligence + Human Investigator Sign-Off & Printable Dossier */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Network & Location Intelligence */}
        <div className="mc-card rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wifi className="w-4 h-4 text-sky-400" />
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
                  Network, Device &amp; Location Intelligence
                </div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Supporting Session Signals (Non-Conclusive Guardrail)
                </h3>
              </div>
            </div>
            <button
              onClick={() => onRequestCrossBankSession(account.id)}
              className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-[11px] font-semibold text-sky-200 flex items-center gap-1 cursor-pointer"
            >
              <Radio className="w-3 h-3" />
              Simulate Cross-Bank Session Request
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
              <div className="text-[10px] text-slate-400">Registered City</div>
              <div className="font-semibold text-slate-100 flex items-center gap-1 mt-0.5">
                <MapPin className="w-3 h-3 text-slate-400" />
                {account.registeredCity}
              </div>
            </div>
            <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
              <div className="text-[10px] text-slate-400">Linked Devices</div>
              <div className="font-mono text-slate-100 mt-0.5">
                {devices.filter((d) => d.linkedAccountIds.includes(account.id)).length ||
                  account.deviceIds.length}{' '}
                device(s)
              </div>
            </div>
          </div>

          {sessionRequestMessage && (
            <div className="rounded-xl border border-slate-700 bg-slate-950/70 p-3 text-xs text-slate-300">
              {sessionRequestMessage}
            </div>
          )}

          {sessions.filter((s) => s.accountId === account.id).length > 0 ? (
            <div className="space-y-2">
              {sessions
                .filter((s) => s.accountId === account.id)
                .map((ses) => (
                  <div
                    key={ses.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-slate-200">
                        IP {ses.ip} · {ses.ipGeoCity}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          ses.isVpnOrProxy
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {ses.isVpnOrProxy ? 'VPN / Proxy Signal' : 'Direct Carrier/ISP'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      GPS: {ses.gpsCity ?? 'Unavailable'} · Device: {ses.deviceId} · Source:{' '}
                      {ses.sourceInstitution}
                    </div>
                    <div className="text-[11px] text-slate-300">{ses.provenanceNote}</div>
                  </div>
                ))}
            </div>
          ) : (
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/15 p-3 text-xs text-amber-200">
              Data Boundary: Receiving institution does not hold sender IP logs for this account without an authorised cross-bank request.
            </div>
          )}
        </div>

        {/* Human Investigator Disposition & Printable Dossier */}
        <div className="mc-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gavel className="w-4 h-4 text-emerald-400" />
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                  Human Reviewer Sign-Off
                </div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Final Disposition &amp; Printable Compliance Dossier
                </h3>
              </div>
            </div>
            {decisions[account.id] && (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-semibold text-emerald-300">
                Saved: {decisions[account.id].disposition}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Reviewer Disposition
              </label>
              <select
                value={decisions[account.id]?.disposition ?? draftDisposition}
                onChange={(e) =>
                  setDraftDisposition(e.target.value as AnalystDisposition)
                }
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
              >
                <option value="Pending Review">Pending Review</option>
                <option value="Approve Clear">Approve Clear (No Lien)</option>
                <option value="Place Precision Lien">
                  Place Precision Lien (Rs{' '}
                  {(traceRange?.suggestedLien ?? 0).toLocaleString('en-IN')})
                </option>
                <option value="Escalate to NCRP / LEA">
                  Escalate to NCRP / LEA
                </option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Reviewer Identity
              </label>
              <input
                type="text"
                value={reviewerName}
                onChange={(e) => setReviewerName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Investigator Notes / Missing Evidence Follow-Up
            </label>
            <textarea
              rows={2}
              value={draftNote || decisions[account.id]?.analystNote || ''}
              onChange={(e) => setDraftNote(e.target.value)}
              placeholder="Record rationale, verified invoices, or cross-bank subpoena reference..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => {
                onSaveDecision({
                  accountId: account.id,
                  disposition: draftDisposition,
                  analystNote: draftNote,
                  decidedAt: new Date().toLocaleString('en-IN'),
                  reviewerName,
                });
                setSavedBanner(true);
                setTimeout(() => setSavedBanner(false), 1800);
              }}
              className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {savedBanner ? 'Disposition Saved!' : 'Record Human Decision'}
            </button>
            <button
              onClick={() => {
                const html = generatePrintableCaseDossierHTML(
                  current,
                  decisions[account.id],
                  auditLog
                );
                const blob = new Blob([html], { type: 'text/html' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `MuleCourt-Dossier-${account.id}.html`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="py-2 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              Export Case Dossier (.html)
            </button>
          </div>
          {!persistenceEnabled && (
            <p className="text-[11px] text-amber-300/90 bg-amber-950/20 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
              Standalone mode: nothing is saved after reloading or closing this page (run the Python server for SQLite persistence).
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
