import { describe, expect, it } from 'vitest';
import snap from '../../../../backend/tests/fixtures/scale_parity_snapshot.json';
import {
  SYNTHETIC_ACCOUNTS,
  SYNTHETIC_CORROBORATIONS,
  SYNTHETIC_DEVICES,
  SYNTHETIC_SESSIONS,
  SYNTHETIC_TRANSACTIONS,
} from '../../data/syntheticDataset';
import { analyzeAccountCase } from '../bench';
import { getSampleOrganizerCSV, loadOrganizerDataset } from '../csvLoader';
import { generatePrintableCaseDossierHTML } from '../dossier';
import { exportToGEXF, exportToGraphML, exportToJSON } from '../exporters';
import { computeDynamicGraphLayout } from '../graphLayout';
import { trainRiskClassifier } from '../mlModel';
import {
  buildDatasetBenchmarkReport,
  computeAblationBenchmarks,
  computeFreezePlan,
  splitAnalysesByTime,
} from '../planner';
import { generateScaleScenarioPack } from '../scenarioGenerator';

function analyzeAll(corrs = SYNTHETIC_CORROBORATIONS) {
  return SYNTHETIC_ACCOUNTS.map((acc) =>
    analyzeAccountCase(
      acc,
      SYNTHETIC_ACCOUNTS,
      SYNTHETIC_TRANSACTIONS,
      corrs,
      SYNTHETIC_DEVICES,
      SYNTHETIC_SESSIONS
    )
  );
}

describe('MuleCourt FZ-2 Core Engine', () => {
  it('computes exact Tri-Accounting Certain Range and Pro-rata lien for ACC-MULE-B', () => {
    const all = analyzeAll();
    const muleB = all.find((a) => a.account.id === 'ACC-MULE-B')!;
    expect(muleB.traceRange).not.toBeNull();
    expect(muleB.traceRange!.certainRangeOnward).toEqual([40000, 50000]);
    expect(muleB.traceRange!.certainRangeInAccount).toEqual([0, 10000]);
    expect(muleB.traceRange!.suggestedLien).toBe(7143);
  });

  it('catches disguised camouflage mule (ACC-MULE-B) via anti-spoof guards', () => {
    const all = analyzeAll();
    const muleB = all.find((a) => a.account.id === 'ACC-MULE-B')!;
    expect(muleB.verdict).toBe('Urgent review');
    expect(muleB.defence.antiSpoofWarnings.length).toBeGreaterThan(0);
    expect(muleB.defence.outcome).not.toBe('Supported');
  });

  it('clears genuine look-alike Kirana store (ACC-KIRANA-01)', () => {
    const all = analyzeAll();
    const kirana = all.find((a) => a.account.id === 'ACC-KIRANA-01')!;
    expect(kirana.defence.outcome).toBe('Supported');
    expect(kirana.defence.unexplainedShare).toBe(0);
    expect(kirana.verdict).toBe('Clear');
  });

  it('protects innocent merchant paid by suspicious upstream (Guilt-by-Association Shield)', () => {
    const all = analyzeAll();
    const metro = all.find((a) => a.account.id === 'ACC-MERCH-INNOCENT')!;
    expect(metro.defence.outcome).toBe('Supported');
    expect(metro.verdict).toBe('Clear');
  });

  it('isolates mixed funds on Kavita Freelancer without letting clean money clear unexplained burst', () => {
    const all = analyzeAll();
    const kavita = all.find((a) => a.account.id === 'ACC-FREELANCE-01')!;
    expect(kavita.defence.outcome).toBe('Partially supported');
    expect(kavita.defence.supportedFlaggedValue).toBe(45000);
    expect(kavita.defence.totalFlaggedValue).toBe(77000);
    expect(kavita.defence.unexplainedShare).toBeCloseTo(32000 / 77000, 3);
    expect(kavita.verdict).toBe('Review');
  });

  it('computes counterfactual One Question and flips Chit-Fund verdict on Appeal Replay', () => {
    const beforeAll = analyzeAll();
    const chitBefore = beforeAll.find((a) => a.account.id === 'ACC-CHIT-01')!;
    expect(chitBefore.verdict).toBe('Review');
    expect(chitBefore.oneQuestion.hasQuestion).toBe(true);
    expect(chitBefore.oneQuestion.targetCorroborationId).toBe('CORR-CHIT-ROSTER');
    expect(chitBefore.oneQuestion.ifTrueU).toBe(0);
    expect(chitBefore.oneQuestion.ifTrueVerdict).toBe('Clear');

    const updatedCorrs = SYNTHETIC_CORROBORATIONS.map((c) =>
      c.id === 'CORR-CHIT-ROSTER' ? { ...c, currentlyVerified: true } : c
    );
    const afterAll = analyzeAll(updatedCorrs);
    const chitAfter = afterAll.find((a) => a.account.id === 'ACC-CHIT-01')!;
    expect(chitAfter.defence.unexplainedShare).toBe(0);
    expect(chitAfter.verdict).toBe('Clear');
  });

  it('surfaces cross-bank data gap in bounded recursive trace', () => {
    const all = analyzeAll();
    const muleD1 = all.find((a) => a.account.id === 'ACC-MULE-D1')!;
    expect(muleD1.recursiveTrace.dataGaps.length).toBeGreaterThan(0);
    expect(
      muleD1.recursiveTrace.hops.some((h) => h.crossBankGap && h.toId === 'EXT-BANK-GAP')
    ).toBe(true);
  });

  it('reports funds not held compared with full freeze and eval-only innocent balance', () => {
    const all = analyzeAll();
    const plan = computeFreezePlan(all);
    expect(plan.precisionFundsNotHeld).toBeGreaterThan(0);
    expect(plan.hasEvaluationLabels).toBe(true);
    expect(plan.legacyInnocentLocked).not.toBeNull();
    expect(plan.precisionTotalLien).toBeLessThan(plan.legacyFullFreezeTotalLocked);
    const byId = new Map(all.map((a) => [a.account.id, a]));
    for (const item of plan.items) {
      expect(item.fundsNotHeld).toBe(Math.max(0, item.fullFreezeLockup - item.precisionLien));
      expect(item.precisionLien).toBeLessThanOrEqual(item.currentBalance);
      const analysis = byId.get(item.accountId)!;
      if (analysis.traceRange) {
        expect(item.precisionLien).toBeLessThanOrEqual(analysis.traceRange.victimFundsIn);
      } else {
        expect(item.precisionLien).toBe(0);
      }
    }
  });

  it('reduces false-alert rate in MuleCourt ablation stage vs Rules Baseline', () => {
    const all = analyzeAll();
    const metrics = computeAblationBenchmarks(all);
    const rules = metrics[0];
    const muleCourt = metrics[2];
    expect(muleCourt.falseAlertRate).not.toBeNull();
    expect(rules.falseAlertRate).not.toBeNull();
    expect(muleCourt.precision).not.toBeNull();
    expect(rules.precision).not.toBeNull();
    expect(muleCourt.falseAlertRate!).toBeLessThan(rules.falseAlertRate!);
    expect(muleCourt.precision!).toBeGreaterThanOrEqual(rules.precision!);
  });

  it('exports valid GraphML, GEXF, and JSON strings', () => {
    const all = analyzeAll();
    const gml = exportToGraphML(all, SYNTHETIC_TRANSACTIONS);
    const gexf = exportToGEXF(all, SYNTHETIC_TRANSACTIONS);
    const json = exportToJSON(all, SYNTHETIC_TRANSACTIONS);
    expect(gml).toContain('<graphml');
    expect(gexf).toContain('<gexf');
    expect(JSON.parse(json).nodes.length).toBe(SYNTHETIC_ACCOUNTS.length);
  });

  it('generates 180-account time-split scenario pack, trains ML model, and cuts false alerts on holdout test split', () => {
    const pack = generateScaleScenarioPack();
    expect(pack.accounts.filter((a) => a.inDataset).length).toBeGreaterThanOrEqual(170);
    expect(pack.isTimeSplit).toBe(true);

    const trainAccts = splitAnalysesByTime(
      pack.accounts.map((account) => ({ account })) as never[],
      pack.transactions,
      pack.splitTimestamp
    ).trainAnalyses.map((x) => x.account);

    const model = trainRiskClassifier(
      trainAccts,
      pack.transactions,
      pack.devices,
      pack.sessions
    );
    expect(model.trainedOnSplit).toBe(true);
    expect(model.trainSamples).toBeGreaterThan(50);

    const analyses = pack.accounts.map((acc) =>
      analyzeAccountCase(
        acc,
        pack.accounts,
        pack.transactions,
        pack.corroborations,
        pack.devices,
        pack.sessions,
        model
      )
    );
    const report = buildDatasetBenchmarkReport(
      analyses,
      pack.transactions,
      12.5,
      pack.splitTimestamp
    );
    expect(report.trainCount).toBeGreaterThan(50);
    expect(report.testCount).toBeGreaterThan(50);
    const rules = report.metrics[0];
    const muleCourt = report.metrics[2];
    expect(muleCourt.falseAlertRate).not.toBeNull();
    expect(rules.falseAlertRate).not.toBeNull();
    expect(muleCourt.falseAlertRate!).toBeLessThan(rules.falseAlertRate!);
    expect(muleCourt.recall).toBeGreaterThanOrEqual(0.85);
  });

  it('loads organizer CSV transfers and computes dynamic graph layout', () => {
    const csv = getSampleOrganizerCSV();
    const pack = loadOrganizerDataset(csv, 'organizer-sample.csv');
    expect(pack.transactions.length).toBe(9);
    expect(pack.accounts.length).toBeGreaterThanOrEqual(6);

    const analyses = pack.accounts.map((acc) =>
      analyzeAccountCase(
        acc,
        pack.accounts,
        pack.transactions,
        pack.corroborations,
        pack.devices,
        pack.sessions
      )
    );
    const layout = computeDynamicGraphLayout(
      'MULE-RING-1',
      analyses,
      pack.transactions,
      pack.devices,
      true
    );
    expect(layout.nodes.length).toBeGreaterThanOrEqual(4);
    expect(layout.edges.length).toBeGreaterThanOrEqual(4);
  });

  it('exports printable HTML Case Dossier with disposition and Certain Range', () => {
    const all = analyzeAll();
    const muleB = all.find((a) => a.account.id === 'ACC-MULE-B')!;
    const html = generatePrintableCaseDossierHTML(
      muleB,
      {
        accountId: 'ACC-MULE-B',
        disposition: 'Place Precision Lien',
        analystNote: 'Verified pro-rata hold Rs 7,143.',
        decidedAt: '2026-12-31 18:35',
        reviewerName: 'Analyst-01',
      },
      []
    );
    expect(html).toContain('MuleCourt Case Dossier');
    expect(html).toContain('Place Precision Lien');
    expect(html).toContain('7,143');
  });

  it('keeps verdicts, traces, and liens unchanged when groundTruth labels are shuffled after training', () => {
    const txs = [
      ...SYNTHETIC_TRANSACTIONS,
      {
        id: 'TX-METRO-OUT-LEAKCHECK',
        from: 'ACC-MERCH-INNOCENT',
        to: 'ACC-MULE-D1',
        amount: 5000,
        timestamp: '2026-12-15T11:45:00+05:30',
        channel: 'IMPS' as const,
        note: 'Synthetic onward hop for label-leak test',
        isComplaintLinked: false,
      },
    ];
    // Train before shuffling groundTruth (training legitimately uses labels).
    const model = trainRiskClassifier(
      SYNTHETIC_ACCOUNTS,
      txs,
      SYNTHETIC_DEVICES,
      SYNTHETIC_SESSIONS
    );

    const runWith = (accounts: typeof SYNTHETIC_ACCOUNTS) =>
      accounts.map((acc) => {
        const res = analyzeAccountCase(
          acc,
          accounts,
          txs,
          SYNTHETIC_CORROBORATIONS,
          SYNTHETIC_DEVICES,
          SYNTHETIC_SESSIONS,
          model
        );
        return {
          id: acc.id,
          verdict: res.verdict,
          riskScore: res.prosecutor.riskScore,
          unexplainedShare: res.defence.unexplainedShare,
          suggestedLien: res.traceRange?.suggestedLien ?? 0,
          certainRangeOnward: res.traceRange?.certainRangeOnward ?? null,
          hops: res.recursiveTrace.hops.map((h) => [h.txId, h.fromId, h.toId, h.amount]),
        };
      });

    const baseline = runWith(SYNTHETIC_ACCOUNTS);
    const shuffled = SYNTHETIC_ACCOUNTS.map((acc, i) => ({
      ...acc,
      groundTruth:
        SYNTHETIC_ACCOUNTS[(i + 1) % SYNTHETIC_ACCOUNTS.length].groundTruth,
    }));
    const after = runWith(shuffled);
    expect(after).toEqual(baseline);
  });

  it('labels unlabelled one-purchase CSV with device_id as unknown and withholds accuracy metrics', () => {
    const csv = [
      'id,from,to,amount,timestamp,channel,is_complaint,device_id',
      'T1,BUYER-1,SHOP-1,500,2026-12-15T12:00:00+05:30,UPI-Merchant,false,DEV-BUYER-1',
    ].join('\n');
    const pack = loadOrganizerDataset(csv, 'one-purchase.csv');
    expect(pack.accounts.every((a) => a.groundTruth === 'unknown')).toBe(true);

    const model = trainRiskClassifier(
      pack.accounts,
      pack.transactions,
      pack.devices,
      pack.sessions
    );
    expect(model.trainedOnSplit).toBe(false);
    expect(model.trainSamples).toBe(0);

    const analyses = pack.accounts.map((acc) =>
      analyzeAccountCase(
        acc,
        pack.accounts,
        pack.transactions,
        pack.corroborations,
        pack.devices,
        pack.sessions,
        model
      )
    );
    const report = buildDatasetBenchmarkReport(analyses, pack.transactions, 1.0);
    expect(report.labeledCount).toBe(0);
    const plan = computeFreezePlan(analyses);
    expect(plan.hasEvaluationLabels).toBe(false);
    expect(plan.legacyInnocentLocked).toBeNull();
    for (const m of report.metrics) {
      expect(m.precision).toBeNull();
      expect(m.recall).toBeNull();
      expect(m.falseAlertRate).toBeNull();
    }
  });

  it('matches Python scale-180 parity snapshot with zero differences and matching upload split', () => {
    const pack = generateScaleScenarioPack(snap.seed);
    const trainAccts = splitAnalysesByTime(
      pack.accounts.map((account) => ({ account })) as never[],
      pack.transactions,
      pack.splitTimestamp
    ).trainAnalyses.map((x) => x.account);
    const model = trainRiskClassifier(
      trainAccts,
      pack.transactions,
      pack.devices,
      pack.sessions
    );
    const analyses = pack.accounts.map((acc) =>
      analyzeAccountCase(
        acc,
        pack.accounts,
        pack.transactions,
        pack.corroborations,
        pack.devices,
        pack.sessions,
        model
      )
    );
    const actualAccounts: Record<string, unknown> = {};
    for (const a of analyses) {
      actualAccounts[a.account.id] = {
        verdict: a.verdict,
        riskScore: a.prosecutor.riskScore,
        mlScore: a.prosecutor.mlScore,
        unexplainedShare: Number(a.defence.unexplainedShare.toFixed(6)),
      };
    }
    expect(actualAccounts).toEqual(snap.accounts);

    const fp = computeFreezePlan(analyses);
    expect({
      legacyFullFreezeTotalLocked: fp.legacyFullFreezeTotalLocked,
      legacyInnocentLocked: fp.legacyInnocentLocked,
      precisionTotalLien: fp.precisionTotalLien,
      precisionFundsNotHeld: fp.precisionFundsNotHeld,
    }).toEqual(snap.freezePlan);

    const report = buildDatasetBenchmarkReport(
      analyses,
      pack.transactions,
      1.0,
      pack.splitTimestamp
    );
    expect(
      report.metrics.map((m) => ({
        stageName: m.stageName,
        tp: m.tp,
        fp: m.fp,
        fn: m.fn,
        tn: m.tn,
      }))
    ).toEqual(snap.confusion);

    // Upload parser parity: >=10 transfers triggers 60/40 time split; cross_bank_gap from column.
    const rows = ['id,from,to,amount,timestamp,channel,cross_bank_gap'];
    for (let i = 0; i < 10; i++) {
      rows.push(
        `T${i},A${i},B${i},100,2026-12-${String(1 + i).padStart(2, '0')}T10:00:00+05:30,UPI-P2P,${
          i === 9 ? 'true' : 'false'
        }`
      );
    }
    const up = loadOrganizerDataset(rows.join('\n'), 'split.csv');
    expect(up.isTimeSplit).toBe(true);
    expect(up.splitTimestamp).toBe('2026-12-07T10:00:00+05:30');
    expect(up.transactions[9].crossBankGap).toBe(true);
    expect(up.transactions[0].crossBankGap).toBe(false);
  });
});
