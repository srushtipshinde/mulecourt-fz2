import {
  AccountNode,
  DeviceNode,
  SessionSignal,
  ShapReason,
  TransactionEdge,
} from '../types/mulecourt';
import { computeAccountFlowStats } from './prosecutor';

export const ML_FEATURE_NAMES = [
  'rapid_pass_through',
  'pass_through_ratio',
  'fan_in_out_degree',
  'dormancy_wakeup',
  'off_hour_ratio',
  'shared_device_flag',
  'ncrp_complaint_flag',
  'repeat_payer_ratio',
  'historical_active_log',
] as const;

export type MLFeatureName = (typeof ML_FEATURE_NAMES)[number];

export interface TrainedRiskModel {
  weights: number[];
  bias: number;
  means: number[];
  stds: number[];
  trainSamples: number;
  trainedOnSplit: boolean;
}

export function extractAccountFeatures(
  account: AccountNode,
  transactions: TransactionEdge[],
  devices: DeviceNode[],
  sessions: SessionSignal[]
): number[] {
  const stats = computeAccountFlowStats(account.id, transactions);
  const rapidPass =
    stats.minTurnaroundMinutes !== null && stats.minTurnaroundMinutes <= 30
      ? 1 - stats.minTurnaroundMinutes / 30
      : 0;
  const fanDegree = Math.min(1, (stats.uniqueSenders + stats.uniqueRecipients) / 12);
  const inflowSpike =
    account.baseline.avgDailyInflow > 0
      ? stats.inflowTotal / account.baseline.avgDailyInflow
      : 1;
  const dormancyWakeup =
    account.baseline.dormantDaysBeforeSpike >= 21 && inflowSpike >= 4 ? 1 : 0;
  const sharedDev = devices.some(
    (d) => d.linkedAccountIds.includes(account.id) && d.linkedAccountIds.length > 1
  )
    ? 1
    : 0;
  const proxyFlag = sessions.some((s) => s.accountId === account.id && s.isVpnOrProxy)
    ? 0.25
    : 0;
  const complaintFlag = stats.complaintCount > 0 ? 1 : 0;
  const histLog = Math.min(1, Math.log1p(account.baseline.historicalActiveDays) / Math.log1p(1000));

  return [
    rapidPass,
    stats.passThroughRatio,
    fanDegree,
    dormancyWakeup,
    Math.min(1, stats.offHourRatio + proxyFlag * 0.2),
    sharedDev,
    complaintFlag,
    account.baseline.repeatPayerRatio,
    histLog,
  ];
}

function sigmoid(z: number): number {
  if (z > 20) return 1;
  if (z < -20) return 0;
  return 1 / (1 + Math.exp(-z));
}

/**
 * Trains an L2-regularized Logistic Risk Classifier via batch gradient descent
 * strictly on accounts active inside the training window.
 */
export function trainRiskClassifier(
  trainAccounts: AccountNode[],
  transactions: TransactionEdge[],
  devices: DeviceNode[],
  sessions: SessionSignal[]
): TrainedRiskModel {
  const usable = trainAccounts.filter(
    (a) =>
      a.inDataset &&
      a.id !== 'ACC-VICTIM-01' &&
      !a.id.startsWith('SIM-VICTIM-') &&
      a.groundTruth !== 'unknown'
  );
  if (usable.length < 4) {
    return {
      weights: [1.2, 0.8, 0.9, 1.5, 0.7, 1.4, 2.0, -1.2, -1.0],
      bias: -0.4,
      means: Array(ML_FEATURE_NAMES.length).fill(0.3),
      stds: Array(ML_FEATURE_NAMES.length).fill(0.35),
      trainSamples: usable.length,
      trainedOnSplit: false,
    };
  }

  const X = usable.map((a) =>
    extractAccountFeatures(a, transactions, devices, sessions)
  );
  const y = usable.map((a) =>
    a.groundTruth === 'mule' || a.groundTruth === 'mixed_hijacked' ? 1 : 0
  );

  const d = ML_FEATURE_NAMES.length;
  const n = X.length;
  const means = Array(d).fill(0);
  const stds = Array(d).fill(1);

  for (let j = 0; j < d; j++) {
    means[j] = X.reduce((s, row) => s + row[j], 0) / n;
    const variance =
      X.reduce((s, row) => s + (row[j] - means[j]) ** 2, 0) / Math.max(1, n);
    stds[j] = Math.max(0.05, Math.sqrt(variance));
  }

  const Z = X.map((row) => row.map((v, j) => (v - means[j]) / stds[j]));
  const weights = Array(d).fill(0);
  let bias = 0;
  const lr = 0.22;
  const l2 = 0.03;

  for (let epoch = 0; epoch < 140; epoch++) {
    const gradW = Array(d).fill(0);
    let gradB = 0;
    for (let i = 0; i < n; i++) {
      let z = bias;
      for (let j = 0; j < d; j++) z += weights[j] * Z[i][j];
      const err = sigmoid(z) - y[i];
      gradB += err;
      for (let j = 0; j < d; j++) gradW[j] += err * Z[i][j];
    }
    bias -= (lr * gradB) / n;
    for (let j = 0; j < d; j++) {
      weights[j] -= lr * (gradW[j] / n + l2 * weights[j]);
    }
  }

  return {
    weights,
    bias,
    means,
    stds,
    trainSamples: n,
    trainedOnSplit: true,
  };
}

/**
 * Predicts 0..100 ML risk score + exact linear Shapley feature attributions
 * relative to the training baseline mean.
 */
export function predictWithShap(
  model: TrainedRiskModel,
  account: AccountNode,
  transactions: TransactionEdge[],
  devices: DeviceNode[],
  sessions: SessionSignal[]
): { mlScore: number; shapReasons: ShapReason[] } {
  const raw = extractAccountFeatures(account, transactions, devices, sessions);
  let zTotal = model.bias;
  const contribs: Array<{ name: MLFeatureName; impactPts: number; rawVal: number }> = [];

  for (let j = 0; j < ML_FEATURE_NAMES.length; j++) {
    const standardized = (raw[j] - model.means[j]) / model.stds[j];
    const contribLogit = model.weights[j] * standardized;
    zTotal += contribLogit;
    // Scale logit contribution to approximate percentage-point impact around 50
    contribs.push({
      name: ML_FEATURE_NAMES[j],
      impactPts: Math.round(contribLogit * 14),
      rawVal: raw[j],
    });
  }

  const prob = sigmoid(zTotal);
  const mlScore = Math.max(2, Math.min(99, Math.round(prob * 100)));

  const shapReasons: ShapReason[] = contribs
    .sort((a, b) => Math.abs(b.impactPts) - Math.abs(a.impactPts))
    .slice(0, 6)
    .map((c) => ({
      feature: c.name,
      impact: c.impactPts,
      detail: `Observed feature value ${c.rawVal.toFixed(2)} vs. train mean ${model.means[
        ML_FEATURE_NAMES.indexOf(c.name)
      ].toFixed(2)}.`,
    }));

  return { mlScore, shapReasons };
}
