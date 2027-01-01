import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Eye,
  EyeOff,
  Gavel,
  GitFork,
  ListChecks,
  RotateCcw,
  Server,
  Shield,
  Snowflake,
} from 'lucide-react';
import { AblationStressView } from './components/AblationStressView';
import { AlertQueueView } from './components/AlertQueueView';
import { CaseTrialView } from './components/CaseTrialView';
import { DatasetSwitcherBar } from './components/DatasetSwitcherBar';
import { FreezePlannerView } from './components/FreezePlannerView';
import { GraphReplayView } from './components/GraphReplayView';
import { GuidedDemoBar } from './components/GuidedDemoBar';
import {
  SYNTHETIC_ACCOUNTS,
  SYNTHETIC_CORROBORATIONS,
  SYNTHETIC_DEVICES,
  SYNTHETIC_SESSIONS,
  SYNTHETIC_TRANSACTIONS,
} from './data/syntheticDataset';
import {
  checkBackendHealth,
  fetchBackendAuditLog,
  fetchBackendDecisions,
  saveBackendDecision,
  switchBackendPack,
  toggleBackendAppeal,
  uploadToBackend,
} from './engine/apiClient';
import { analyzeAccountCase } from './engine/bench';
import { trainRiskClassifier } from './engine/mlModel';
import {
  buildDatasetBenchmarkReport,
  computeFreezePlan,
  splitAnalysesByTime,
} from './engine/planner';
import { generateScaleScenarioPack } from './engine/scenarioGenerator';
import {
  AppealAuditEntry,
  CorroborationItem,
  DatasetPack,
  InvestigatorDecision,
  SessionSignal,
} from './types/mulecourt';

type ActiveTab = 'queue' | 'trial' | 'graph' | 'freeze' | 'ablation';

// Fixed, label-independent simulated cross-bank session fixtures (never derived from groundTruth).
const SIMULATED_CROSS_BANK_SESSION_FIXTURES: Record<
  string,
  Omit<SessionSignal, 'id' | 'accountId' | 'txId' | 'timestamp'>
> = {
  'ACC-MULE-D1': {
    ip: '185.220.101.44',
    ipGeoCity: 'Proxy / Exit Node (simulated)',
    isVpnOrProxy: true,
    deviceId: 'DEV-MULE-103',
    gpsCity: null,
    sourceInstitution: 'SBI-SIM (simulated cross-bank fixture)',
    provenanceNote:
      'Simulated cross-bank fixture: VPN/proxy exit IP with unavailable GPS (supporting signal only).',
  },
  'ACC-MULE-E1': {
    ip: '103.88.45.201',
    ipGeoCity: 'Delhi NCR (Carrier NAT, simulated)',
    isVpnOrProxy: false,
    deviceId: 'DEV-MULE-103',
    gpsCity: 'Nuh',
    sourceInstitution: 'SBI-SIM (simulated cross-bank fixture)',
    provenanceNote:
      'Simulated cross-bank fixture: carrier-NAT IP and Nuh GPS (supporting signal only).',
  },
  'ACC-KIRANA-01': {
    ip: '49.35.91.12',
    ipGeoCity: 'Nagpur (simulated)',
    isVpnOrProxy: false,
    deviceId: 'DEV-KIRANA-01',
    gpsCity: 'Nagpur',
    sourceInstitution: 'AXIS-SIM (simulated cross-bank fixture)',
    provenanceNote:
      'Simulated cross-bank fixture: local ISP and GPS match registered city.',
  },
  'ACC-FREELANCE-01': {
    ip: '49.207.18.63',
    ipGeoCity: 'Bengaluru (simulated)',
    isVpnOrProxy: false,
    deviceId: 'DEV-KAVITA-01',
    gpsCity: 'Bengaluru',
    sourceInstitution: 'ICICI-SIM (simulated cross-bank fixture)',
    provenanceNote:
      'Simulated cross-bank fixture: local ISP and GPS match registered city.',
  },
  'ACC-MERCH-INNOCENT': {
    ip: '122.176.84.19',
    ipGeoCity: 'Delhi (simulated)',
    isVpnOrProxy: false,
    deviceId: 'DEV-METRO-POS',
    gpsCity: 'Delhi',
    sourceInstitution: 'HDFC-SIM (simulated cross-bank fixture)',
    provenanceNote:
      'Simulated cross-bank fixture: store POS ISP and GPS match registered city.',
  },
  'ACC-RENT-01': {
    ip: '106.210.77.9',
    ipGeoCity: 'Pune (simulated)',
    isVpnOrProxy: false,
    deviceId: 'DEV-RENT-01',
    gpsCity: 'Pune',
    sourceInstitution: 'SBI-SIM (simulated cross-bank fixture)',
    provenanceNote:
      'Simulated cross-bank fixture: local ISP and GPS match registered city.',
  },
};

function buildDefaultDemoPack(): DatasetPack {
  return {
    id: 'demo-16',
    name: 'Core Demo Graph (16 Accounts)',
    description:
      'Curated Indian UPI-style narrative graph featuring Priya Chit-Fund, Rajesh Kirana, Suresh Camouflage Mule, Kavita Mixed Funds, Metro Electronics Innocent Shield, and Cross-Bank Boundary.',
    accounts: SYNTHETIC_ACCOUNTS,
    transactions: SYNTHETIC_TRANSACTIONS,
    devices: SYNTHETIC_DEVICES,
    corroborations: SYNTHETIC_CORROBORATIONS.map((c) => ({ ...c })),
    sessions: SYNTHETIC_SESSIONS.map((s) => ({ ...s })),
    isTimeSplit: false,
  };
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('queue');
  const [activePack, setActivePack] = useState<DatasetPack>(() =>
    buildDefaultDemoPack()
  );
  const [selectedAccountId, setSelectedAccountId] = useState<string>('ACC-CHIT-01');
  const [corroborations, setCorroborations] = useState<CorroborationItem[]>(() =>
    SYNTHETIC_CORROBORATIONS.map((c) => ({ ...c }))
  );
  const [sessions, setSessions] = useState<SessionSignal[]>(() =>
    SYNTHETIC_SESSIONS.map((s) => ({ ...s }))
  );
  const [auditLog, setAuditLog] = useState<AppealAuditEntry[]>([]);
  const [decisions, setDecisions] = useState<Record<string, InvestigatorDecision>>(
    {}
  );
  const [showGroundTruth, setShowGroundTruth] = useState(false);
  const [backendConnected, setBackendConnected] = useState(false);
  const [backendChecking, setBackendChecking] = useState(true);
  const [backendOutOfSync, setBackendOutOfSync] = useState(false);
  const [sessionRequestMessage, setSessionRequestMessage] = useState<
    Record<string, string>
  >({});
  const [demoStep, setDemoStep] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    checkBackendHealth().then((res) => {
      if (active && res?.status === 'ok') {
        setBackendConnected(true);
        fetchBackendDecisions()
          .then((data) => {
            if (!active || !Array.isArray(data?.decisions)) return;
            const mapped: Record<string, InvestigatorDecision> = {};
            for (const d of data.decisions as InvestigatorDecision[]) {
              mapped[d.accountId] = d;
            }
            if (Object.keys(mapped).length > 0) setDecisions(mapped);
          })
          .catch(() => {});
        fetchBackendAuditLog()
          .then((data) => {
            if (!active || !Array.isArray(data?.auditLog)) return;
            if (data.auditLog.length > 0) setAuditLog(data.auditLog);
          })
          .catch(() => {});
      }
    }).finally(() => {
      if (active) setBackendChecking(false);
    });
    return () => {
      active = false;
    };
  }, []);

  // Train ML classifier strictly on the training split when time-split is active
  const trainedModel = useMemo(() => {
    const trainAccounts = activePack.isTimeSplit && activePack.splitTimestamp
      ? splitAnalysesByTime(
          activePack.accounts.map((acc) => ({
            account: acc,
          })) as never[],
          activePack.transactions,
          activePack.splitTimestamp
        ).trainAnalyses.map((x) => x.account)
      : activePack.accounts;

    return trainRiskClassifier(
      trainAccounts,
      activePack.transactions,
      activePack.devices,
      sessions
    );
  }, [activePack, sessions]);

  const { analyses, processingLatencyMs } = useMemo(() => {
    const t0 = performance.now();
    const res = activePack.accounts.map((acc) =>
      analyzeAccountCase(
        acc,
        activePack.accounts,
        activePack.transactions,
        corroborations,
        activePack.devices,
        sessions,
        trainedModel
      )
    );
    const t1 = performance.now();
    return {
      analyses: res,
      processingLatencyMs: Math.max(0.4, t1 - t0),
    };
  }, [activePack, corroborations, sessions, trainedModel]);

  const freezePlan = useMemo(() => computeFreezePlan(analyses), [analyses]);
  const benchmarkReport = useMemo(
    () =>
      buildDatasetBenchmarkReport(
        analyses,
        activePack.transactions,
        processingLatencyMs,
        activePack.splitTimestamp
      ),
    [analyses, activePack.transactions, processingLatencyMs, activePack.splitTimestamp]
  );

  const applyPack = (pack: DatasetPack) => {
    setActivePack(pack);
    setCorroborations(pack.corroborations.map((c) => ({ ...c })));
    setSessions(pack.sessions.map((s) => ({ ...s })));
    setAuditLog([]);
    setDecisions({});
    setSessionRequestMessage({});
    const firstCandidate =
      pack.accounts.find((a) => a.id === 'ACC-CHIT-01')?.id ??
      pack.accounts.find(
        (a) =>
          a.inDataset &&
          a.id !== 'ACC-VICTIM-01' &&
          !a.id.startsWith('SIM-VICTIM-')
      )?.id ??
      pack.accounts[0]?.id ??
      '';
    setSelectedAccountId(firstCandidate);
  };

  const syncWithBackend = (promise: Promise<unknown>) => {
    promise
      .then(() => setBackendOutOfSync(false))
      .catch(() => setBackendOutOfSync(true));
  };

  const handleSelectBuiltinPack = (packId: 'demo-16' | 'scale-180-split') => {
    if (packId === 'demo-16') {
      applyPack(buildDefaultDemoPack());
    } else {
      applyPack(generateScaleScenarioPack());
    }
    if (backendConnected) {
      syncWithBackend(switchBackendPack(packId));
    }
  };

  const handleLoadCustomPack = (
    pack: DatasetPack,
    rawFile?: { filename: string; content: string }
  ) => {
    applyPack(pack);
    if (backendConnected && rawFile) {
      syncWithBackend(uploadToBackend(rawFile.filename, rawFile.content));
    }
  };

  const handleOpenCase = (accountId: string) => {
    setSelectedAccountId(accountId);
    setActiveTab('trial');
  };

  const handleToggleCorroboration = (corroborationId: string) => {
    const target = corroborations.find((c) => c.id === corroborationId);
    if (!target) return;

    const beforeCase = analyses.find((a) => a.account.id === target.accountId);
    const nextCorrs = corroborations.map((c) =>
      c.id === corroborationId
        ? { ...c, currentlyVerified: !c.currentlyVerified }
        : c
    );

    const acc = activePack.accounts.find((a) => a.id === target.accountId)!;
    const afterCase = analyzeAccountCase(
      acc,
      activePack.accounts,
      activePack.transactions,
      nextCorrs,
      activePack.devices,
      sessions,
      trainedModel
    );

    setCorroborations(nextCorrs);
    if (backendConnected) {
      syncWithBackend(toggleBackendAppeal(corroborationId));
    }
    if (beforeCase) {
      setAuditLog((prev) => [
        {
          id: `AUD-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString('en-IN', { hour12: false }),
          accountId: target.accountId,
          corroborationId,
          action: target.currentlyVerified ? 'REVOKED' : 'VERIFIED',
          beforeU: beforeCase.defence.unexplainedShare,
          afterU: afterCase.defence.unexplainedShare,
          beforeVerdict: beforeCase.verdict,
          afterVerdict: afterCase.verdict,
        },
        ...prev,
      ]);
    }
  };

  const handleRequestCrossBankSession = (accountId: string) => {
    const acct = activePack.accounts.find((a) => a.id === accountId);
    if (!acct) return;
    const alreadyAdded = sessions.some(
      (s) => s.accountId === accountId && s.id.startsWith('REQ-SES-')
    );
    if (alreadyAdded) return;

    const fixture = SIMULATED_CROSS_BANK_SESSION_FIXTURES[accountId];
    if (!fixture) {
      setSessionRequestMessage((prev) => ({
        ...prev,
        [accountId]: 'No session data available for this account (simulated cross-bank boundary).',
      }));
      return;
    }

    setSessionRequestMessage((prev) => {
      const next = { ...prev };
      delete next[accountId];
      return next;
    });
    setSessions((prev) => [
      ...prev,
      {
        id: `REQ-SES-${Date.now()}`,
        accountId,
        txId:
          activePack.transactions.find(
            (t) => t.from === accountId || t.to === accountId
          )?.id ?? 'TX-REQ',
        timestamp: new Date().toISOString(),
        ...fixture,
      },
    ]);
  };

  const handleSaveDecision = (decision: InvestigatorDecision) => {
    setDecisions((prev) => ({ ...prev, [decision.accountId]: decision }));
    if (backendConnected) {
      syncWithBackend(saveBackendDecision(decision));
    }
  };

  const handleResetDemo = () => {
    setCorroborations(activePack.corroborations.map((c) => ({ ...c })));
    setSessions(activePack.sessions.map((s) => ({ ...s })));
    setAuditLog([]);
    setDecisions({});
    setSessionRequestMessage({});
    if (backendConnected && (activePack.id === 'demo-16' || activePack.id === 'scale-180-split')) {
      syncWithBackend(switchBackendPack(activePack.id));
    }
  };

  const applyGuidedDemoStep = (stepIndex: number) => {
    setDemoStep(stepIndex);
    if (activePack.id !== 'demo-16') {
      handleSelectBuiltinPack('demo-16');
    }
    if (stepIndex === 0) {
      setActiveTab('queue');
    } else if (stepIndex === 1) {
      setSelectedAccountId('ACC-MULE-B');
      setActiveTab('graph');
    } else if (stepIndex === 2) {
      setSelectedAccountId('ACC-MULE-B');
      setActiveTab('trial');
    } else if (stepIndex === 3) {
      setSelectedAccountId('ACC-CHIT-01');
      setActiveTab('trial');
    } else if (stepIndex === 4) {
      setSelectedAccountId('ACC-CHIT-01');
      setActiveTab('trial');
      const chitRoster = corroborations.find((c) => c.id === 'CORR-CHIT-ROSTER');
      if (chitRoster && !chitRoster.currentlyVerified) {
        handleToggleCorroboration('CORR-CHIT-ROSTER');
      }
    } else if (stepIndex === 5) {
      setActiveTab('freeze');
    }
  };

  const tabs: Array<{ id: ActiveTab; label: string; icon: typeof ListChecks }> = [
    { id: 'queue', label: 'Alert Queue & Look-Alikes', icon: ListChecks },
    { id: 'trial', label: 'Case Trial Bench', icon: Gavel },
    { id: 'graph', label: 'Graph & Time-Slider', icon: GitFork },
    { id: 'freeze', label: 'Precision Freeze Planner', icon: Snowflake },
    { id: 'ablation', label: 'Adversarial & Metrics Lab', icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip text-slate-100 flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-1.5 focus:rounded-lg focus:bg-emerald-600 focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>
      {/* Top Navigation & Brand Header */}
      <header className="w-full max-w-full border-b border-slate-800/80 bg-slate-950/75 backdrop-blur-xl sticky top-0 z-30 shadow-[0_8px_30px_rgba(0,0,0,0.45)]">
        <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3 min-w-0 flex-1 basis-[240px]">
            <div className="w-10 h-10 shrink-0 rounded-xl bg-gradient-to-br from-emerald-400 via-emerald-500 to-teal-700 flex items-center justify-center shadow-lg shadow-emerald-950/80 ring-1 ring-white/20">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white">
                  MuleCourt
                </h1>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  FZ-2 MuleTrace India
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5 break-words">
                &ldquo;Detectors accuse. MuleCourt also defends, then holds only what it can trace.&rdquo;
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 ${
                backendConnected && backendOutOfSync
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : backendConnected
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700/80 bg-slate-900/80 text-slate-400'
              }`}
              title={
                backendConnected && backendOutOfSync
                  ? 'Browser engine computes displayed results; latest sync to Python API failed (backend out of sync)'
                  : backendConnected
                  ? 'Browser engine computes displayed results; pack switches, uploads, and appeal toggles are mirrored to Python API (/api/*)'
                  : 'Browser engine computes all results offline (Python API not connected)'
              }
            >
              <Server className="w-3.5 h-3.5" />
              {backendChecking
                ? 'Checking API...'
                : backendConnected && backendOutOfSync
                ? 'Browser Engine · Backend Out of Sync'
                : backendConnected
                ? 'Browser Engine · API Synced'
                : 'Browser Engine (Offline)'}
            </span>
            <button
              onClick={() => setShowGroundTruth((v) => !v)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                showGroundTruth
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                  : 'border-slate-700/80 bg-slate-900/80 hover:bg-slate-800 text-slate-300'
              }`}
            >
              {showGroundTruth ? (
                <EyeOff className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Eye className="w-3.5 h-3.5 text-slate-400" />
              )}
              {showGroundTruth ? 'Hide Eval Truth' : 'Show Eval Truth'}
            </button>
            <button
              onClick={handleResetDemo}
              className="px-3 py-1.5 rounded-xl border border-slate-700/80 bg-slate-900/80 hover:bg-slate-800 hover:border-emerald-500/40 text-xs font-medium text-slate-300 flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
              Reset Appeal State
            </button>
          </div>
        </div>

        {/* Segmented Tab Bar */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-2.5">
          <div
            role="tablist"
            aria-label="MuleCourt workspace sections"
            className="inline-flex overflow-x-auto max-w-full gap-1 p-1 rounded-2xl bg-slate-900/80 border border-slate-800/90"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-emerald-500/20 to-teal-500/15 text-emerald-200 border border-emerald-400/40 shadow-sm shadow-emerald-950/60'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-emerald-300' : ''}`} />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="main-content" className="flex-1 min-w-0 max-w-7xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-6 overflow-x-clip">
        <GuidedDemoBar
          activeStep={demoStep}
          onStart={() => {
            handleResetDemo();
            applyGuidedDemoStep(0);
          }}
          onStepChange={applyGuidedDemoStep}
          onReset={() => {
            handleResetDemo();
            applyGuidedDemoStep(0);
          }}
          onClose={() => setDemoStep(null)}
        />
        <DatasetSwitcherBar
          activePack={activePack}
          onSelectBuiltinPack={handleSelectBuiltinPack}
          onLoadCustomPack={handleLoadCustomPack}
        />

        <div key={activeTab} className="mc-animate-in">
          {activeTab === 'queue' && (
            <AlertQueueView
              analyses={analyses}
              selectedAccountId={selectedAccountId}
              onSelectCase={handleOpenCase}
              showGroundTruth={showGroundTruth}
            />
          )}
          {activeTab === 'trial' && (
            <CaseTrialView
              analyses={analyses}
              selectedAccountId={selectedAccountId}
              onSelectAccount={setSelectedAccountId}
              corroborations={corroborations}
              onToggleCorroboration={handleToggleCorroboration}
              auditLog={auditLog}
              sessions={sessions}
              devices={activePack.devices}
              decisions={decisions}
              onSaveDecision={handleSaveDecision}
              onRequestCrossBankSession={handleRequestCrossBankSession}
              sessionRequestMessage={sessionRequestMessage[selectedAccountId] ?? null}
              persistenceEnabled={backendConnected}
            />
          )}
          {activeTab === 'graph' && (
            <GraphReplayView
              analyses={analyses}
              transactions={activePack.transactions}
              devices={activePack.devices}
              selectedAccountId={selectedAccountId}
              onOpenCase={handleOpenCase}
            />
          )}
          {activeTab === 'freeze' && (
            <FreezePlannerView plan={freezePlan} onOpenCase={handleOpenCase} />
          )}
          {activeTab === 'ablation' && (
            <AblationStressView
              report={benchmarkReport}
              freezePlan={freezePlan}
              analyses={analyses}
              onOpenCase={handleOpenCase}
            />
          )}
        </div>
      </main>

      {/* Safeguard Footer */}
      <footer className="border-t border-slate-800/70 bg-slate-950/70 backdrop-blur py-3.5 px-4 text-center text-[11px] text-slate-500">
        100% synthetic demonstration dataset · PaySim, IEEE-CIS &amp; Elliptic are cited only as method benchmarks, not Indian UPI data · Outputs are risk indicators for human review, never proof of wrongdoing or legal advice.
      </footer>
    </div>
  );
}

export default App;
