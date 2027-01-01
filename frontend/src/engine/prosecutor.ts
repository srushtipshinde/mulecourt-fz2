import {
  AccountNode,
  DeviceNode,
  ExpansionTriggerKind,
  ProsecutorResult,
  SessionSignal,
  ShapReason,
  TransactionEdge,
} from '../types/mulecourt';
import { predictWithShap, TrainedRiskModel } from './mlModel';

export interface AccountFlowStats {
  incoming: TransactionEdge[];
  outgoing: TransactionEdge[];
  inflowTotal: number;
  outflowTotal: number;
  uniqueSenders: number;
  uniqueRecipients: number;
  passThroughRatio: number;
  minTurnaroundMinutes: number | null;
  offHourRatio: number;
  complaintCount: number;
}

export function computeAccountFlowStats(
  accountId: string,
  transactions: TransactionEdge[]
): AccountFlowStats {
  const incoming = transactions
    .filter((t) => t.to === accountId)
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  const outgoing = transactions
    .filter((t) => t.from === accountId)
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  const inflowTotal = incoming.reduce((s, t) => s + t.amount, 0);
  const outflowTotal = outgoing.reduce((s, t) => s + t.amount, 0);
  const uniqueSenders = new Set(incoming.map((t) => t.from)).size;
  const uniqueRecipients = new Set(outgoing.map((t) => t.to)).size;

  const passThroughRatio =
    inflowTotal > 0 ? Math.min(1, outflowTotal / inflowTotal) : 0;

  let minTurnaroundMinutes: number | null = null;
  for (const inc of incoming) {
    const tIn = Date.parse(inc.timestamp);
    for (const out of outgoing) {
      const tOut = Date.parse(out.timestamp);
      if (tOut >= tIn) {
        const diffMin = (tOut - tIn) / 60000;
        if (minTurnaroundMinutes === null || diffMin < minTurnaroundMinutes) {
          minTurnaroundMinutes = diffMin;
        }
      }
    }
  }

  const allTx = [...incoming, ...outgoing];
  const offHourCount = allTx.filter((t) => {
    const match = t.timestamp.match(/T(\d{2}):/);
    const hr = match ? parseInt(match[1], 10) : 12;
    return hr < 8 || hr >= 21;
  }).length;
  const offHourRatio = allTx.length > 0 ? offHourCount / allTx.length : 0;

  const complaintCount = allTx.filter((t) => t.isComplaintLinked).length;

  return {
    incoming,
    outgoing,
    inflowTotal,
    outflowTotal,
    uniqueSenders,
    uniqueRecipients,
    passThroughRatio,
    minTurnaroundMinutes,
    offHourRatio,
    complaintCount,
  };
}

export function evaluateProsecutor(
  account: AccountNode,
  transactions: TransactionEdge[],
  devices: DeviceNode[],
  sessions: SessionSignal[],
  trainedModel?: TrainedRiskModel
): ProsecutorResult {
  if (!account.inDataset) {
    return {
      accountId: account.id,
      rulesFlagged: false,
      rulesTriggered: [],
      mlScore: 0,
      riskScore: 0,
      shapReasons: [],
      expansionTriggers: [],
    };
  }

  const stats = computeAccountFlowStats(account.id, transactions);
  const rulesTriggered: string[] = [];
  const expansionTriggers = new Set<ExpansionTriggerKind>();
  const shapReasons: ShapReason[] = [];

  // 1. Rapid pass-through
  if (
    stats.minTurnaroundMinutes !== null &&
    stats.minTurnaroundMinutes <= 30 &&
    stats.passThroughRatio >= 0.7
  ) {
    rulesTriggered.push(
      `Rapid pass-through (${Math.round(stats.minTurnaroundMinutes)}m turnaround, ${Math.round(
        stats.passThroughRatio * 100
      )}% moved onward)`
    );
    expansionTriggers.add('Rapid pass-through');
    shapReasons.push({
      feature: 'min_turnaround_minutes',
      impact: 22,
      detail: `Funds forwarded in ${Math.round(stats.minTurnaroundMinutes)} min with ${Math.round(
        stats.passThroughRatio * 100
      )}% pass-through ratio.`,
    });
  } else {
    shapReasons.push({
      feature: 'min_turnaround_minutes',
      impact: -6,
      detail: 'No sub-30 minute pass-through spike detected.',
    });
  }

  // 2. High Fan-In or Fan-Out velocity
  if (stats.uniqueSenders >= 5 || stats.uniqueRecipients >= 4) {
    rulesTriggered.push(
      `High counterparty fan (${stats.uniqueSenders} senders -> ${stats.uniqueRecipients} recipients)`
    );
    expansionTriggers.add('Velocity or splitting');
    shapReasons.push({
      feature: 'fan_in_out_degree',
      impact: 18,
      detail: `${stats.uniqueSenders} unique senders and ${stats.uniqueRecipients} unique recipients in current window.`,
    });
  }

  // 3. Dormancy wake-up / historical deviation
  const inflowSpikeRatio =
    account.baseline.avgDailyInflow > 0
      ? stats.inflowTotal / account.baseline.avgDailyInflow
      : 1;
  if (account.baseline.dormantDaysBeforeSpike >= 21 && inflowSpikeRatio >= 4) {
    rulesTriggered.push(
      `Dormancy break (${account.baseline.dormantDaysBeforeSpike}d idle -> ${inflowSpikeRatio.toFixed(
        1
      )}x daily inflow)`
    );
    expansionTriggers.add('Historical deviation');
    shapReasons.push({
      feature: 'dormancy_spike_ratio',
      impact: 24,
      detail: `Account was idle ${account.baseline.dormantDaysBeforeSpike} days before ${inflowSpikeRatio.toFixed(
        1
      )}x baseline inflow surge.`,
    });
  } else if (inflowSpikeRatio >= 10 && account.baseline.historicalActiveDays > 60) {
    rulesTriggered.push(
      `Sharp baseline deviation (${inflowSpikeRatio.toFixed(1)}x historical daily inflow)`
    );
    expansionTriggers.add('Historical deviation');
    shapReasons.push({
      feature: 'baseline_inflow_zscore',
      impact: 16,
      detail: `Inflow is ${inflowSpikeRatio.toFixed(1)}x historical baseline average.`,
    });
  } else {
    shapReasons.push({
      feature: 'historical_stability',
      impact: -8,
      detail: `${account.baseline.historicalActiveDays} active historical days without dormancy wake-up.`,
    });
  }

  // 4. Shared device / network proxy cluster
  const sharedDevices = devices.filter(
    (d) =>
      d.linkedAccountIds.includes(account.id) && d.linkedAccountIds.length > 1
  );
  const proxySessions = sessions.filter(
    (s) => s.accountId === account.id && s.isVpnOrProxy
  );
  if (sharedDevices.length > 0) {
    rulesTriggered.push(
      `Shared device fingerprint (${sharedDevices
        .map((d) => `${d.id} across ${d.linkedAccountIds.length} accounts`)
        .join(', ')})`
    );
    expansionTriggers.add('Shared infrastructure');
    shapReasons.push({
      feature: 'shared_device_degree',
      impact: 20,
      detail: `Device ${sharedDevices[0].id} shared across ${sharedDevices[0].linkedAccountIds.length} distinct accounts.`,
    });
  }
  if (proxySessions.length > 0) {
    rulesTriggered.push(
      `VPN / Proxy session IP (${proxySessions[0].ip}) — supporting signal only`
    );
    expansionTriggers.add('Shared infrastructure');
    shapReasons.push({
      feature: 'proxy_ip_signal',
      impact: 9,
      detail: `Session routed via VPN/proxy node ${proxySessions[0].ip} (requires corroboration, not proof).`,
    });
  }

  // 5. Off-hour burst
  if (stats.offHourRatio >= 0.45 && stats.inflowTotal > 0) {
    rulesTriggered.push(
      `Off-hour transaction burst (${Math.round(stats.offHourRatio * 100)}% outside 08:00-21:00)`
    );
    expansionTriggers.add('New beneficiary');
    shapReasons.push({
      feature: 'off_hour_ratio',
      impact: 14,
      detail: `${Math.round(stats.offHourRatio * 100)}% of transfers occurred late night / early morning.`,
    });
  }

  // 6. Complaint linkage
  if (stats.complaintCount > 0) {
    rulesTriggered.push(
      `Direct NCRP victim complaint link (${stats.complaintCount} transfer${
        stats.complaintCount > 1 ? 's' : ''
      })`
    );
    expansionTriggers.add('Known fraud association');
    shapReasons.push({
      feature: 'ncrp_complaint_link',
      impact: 28,
      detail: `Linked directly to NCRP complaint transaction.`,
    });
  }

  // 7. Repeat payer ratio protective/risk SHAP signal
  if (account.baseline.repeatPayerRatio < 0.3) {
    shapReasons.push({
      feature: 'repeat_payer_ratio',
      impact: 11,
      detail: `Low repeat payer ratio (${Math.round(
        account.baseline.repeatPayerRatio * 100
      )}%) indicates first-time strangers.`,
    });
  } else if (account.baseline.repeatPayerRatio >= 0.75) {
    shapReasons.push({
      feature: 'repeat_payer_ratio',
      impact: -9,
      detail: `High repeat payer ratio (${Math.round(
        account.baseline.repeatPayerRatio * 100
      )}%).`,
    });
  }

  // Combine into calibrated 0-100 ML score (using real trained model if provided)
  let mlScore: number;
  let finalShapReasons: ShapReason[];
  if (trainedModel && trainedModel.trainedOnSplit) {
    const pred = predictWithShap(
      trainedModel,
      account,
      transactions,
      devices,
      sessions
    );
    mlScore = pred.mlScore;
    finalShapReasons = pred.shapReasons;
  } else {
    const rawScore = 26 + shapReasons.reduce((sum, r) => sum + r.impact, 0);
    mlScore = Math.max(2, Math.min(99, Math.round(rawScore)));
    finalShapReasons = shapReasons.sort(
      (a, b) => Math.abs(b.impact) - Math.abs(a.impact)
    );
  }

  const rulesFlagged =
    rulesTriggered.length >= 2 ||
    stats.complaintCount > 0 ||
    sharedDevices.length > 0 ||
    (stats.minTurnaroundMinutes !== null &&
      stats.minTurnaroundMinutes <= 30 &&
      stats.uniqueSenders >= 4);

  const riskScore = Math.max(
    mlScore,
    rulesFlagged ? Math.min(98, mlScore + 6) : mlScore
  );

  return {
    accountId: account.id,
    rulesFlagged,
    rulesTriggered,
    mlScore,
    riskScore,
    shapReasons: finalShapReasons,
    expansionTriggers: Array.from(expansionTriggers),
  };
}
