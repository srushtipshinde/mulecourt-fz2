import {
  AccountNode,
  ClaimedRole,
  CorroborationItem,
  CorroborationKind,
  DefenceOutcome,
  DefenceResult,
  DeviceNode,
  InnocentProfileResult,
  MoneyPoolBreakdown,
  ProfileAxisCheck,
  TransactionEdge,
} from '../types/mulecourt';
import { computeAccountFlowStats } from './prosecutor';

type TestableProfile = Exclude<ClaimedRole, 'Personal Savings' | 'Unknown'>;

interface ProfileSpec {
  profile: TestableProfile;
  expectedCorroborationKinds: CorroborationKind[];
  minRepeatPayerRatio: number;
  minBusinessHourRatio: number;
  minHistoryDays: number;
  whatBreaksIt: string;
}

const PROFILE_SPECS: ProfileSpec[] = [
  {
    profile: 'Small Merchant',
    expectedCorroborationKinds: ['gst_invoice'],
    minRepeatPayerRatio: 0.55,
    minBusinessHourRatio: 0.7,
    minHistoryDays: 90,
    whatBreaksIt:
      'Mostly first-time senders, short history (<90d), shared device, or missing GST/POS invoices.',
  },
  {
    profile: 'Chit-Fund Organiser',
    expectedCorroborationKinds: ['chit_member_list'],
    minRepeatPayerRatio: 0.8,
    minBusinessHourRatio: 0.55,
    minHistoryDays: 120,
    whatBreaksIt:
      'Payout goes to a non-member, or verified member roster does not match senders.',
  },
  {
    profile: 'Rent / PG Collector',
    expectedCorroborationKinds: ['rent_ledger'],
    minRepeatPayerRatio: 0.75,
    minBusinessHourRatio: 0.5,
    minHistoryDays: 90,
    whatBreaksIt:
      'Sudden unrelated amounts from strangers outside verified tenant deeds.',
  },
  {
    profile: 'Salary / Vendor Payout',
    expectedCorroborationKinds: ['payroll_register'],
    minRepeatPayerRatio: 0.8,
    minBusinessHourRatio: 0.7,
    minHistoryDays: 90,
    whatBreaksIt:
      'New recipients each cycle, one-off funding source, or missing payroll register.',
  },
  {
    profile: 'Family / Hostel Pooling',
    expectedCorroborationKinds: ['family_kyc_link'],
    minRepeatPayerRatio: 0.85,
    minBusinessHourRatio: 0.4,
    minHistoryDays: 60,
    whatBreaksIt:
      'No shared history before the incident or unknown external recipients.',
  },
  {
    profile: 'Marketplace / Freelancer',
    expectedCorroborationKinds: ['marketplace_settlement'],
    minRepeatPayerRatio: 0.65,
    minBusinessHourRatio: 0.6,
    minHistoryDays: 90,
    whatBreaksIt:
      'Dormant account jumping to overnight high-volume pass-through without client contracts.',
  },
];

export function evaluateDefence(
  account: AccountNode,
  transactions: TransactionEdge[],
  corroborations: CorroborationItem[],
  devices: DeviceNode[]
): DefenceResult {
  if (!account.inDataset) {
    return {
      accountId: account.id,
      totalFlaggedValue: 0,
      supportedFlaggedValue: 0,
      unexplainedShare: 1,
      outcome: 'Insufficient evidence',
      bestProfile: null,
      allProfiles: [],
      antiSpoofWarnings: ['Account lies outside dataset boundary (cross-bank gap).'],
      moneyPools: [],
      complaintOverrideActive: false,
    };
  }

  const stats = computeAccountFlowStats(account.id, transactions);
  const accountCorrs = corroborations.filter((c) => c.accountId === account.id);
  const sharedDevices = devices.filter(
    (d) => d.linkedAccountIds.includes(account.id) && d.linkedAccountIds.length > 1
  );

  // Total money under review for this account (inflows, or outflows if pure payout account with no inflows)
  const incomingPoolTx = stats.incoming;
  const totalFlaggedValue =
    stats.inflowTotal > 0 ? stats.inflowTotal : stats.outflowTotal;

  // Check for direct NCRP complaint override on this account
  const directComplaintCorr = accountCorrs.some(
    (c) =>
      c.kind === 'victim_ncrp_complaint' && c.currentlyVerified && c.contradictsClaim
  );
  const incomingComplaintTx = incomingPoolTx.filter((t) => t.isComplaintLinked);
  const complaintOverrideActive =
    directComplaintCorr || incomingComplaintTx.length > 0;

  // Evaluate each transaction pool at the money level (each rupee counted at most once)
  const moneyPools: MoneyPoolBreakdown[] = [];
  let supportedFlaggedValue = 0;
  let contradictedValue = 0;

  if (incomingPoolTx.length > 0) {
    for (const tx of incomingPoolTx) {
      const linkedCorr = tx.corroborationId
        ? accountCorrs.find((c) => c.id === tx.corroborationId)
        : undefined;

      if (tx.isComplaintLinked && (!linkedCorr || !linkedCorr.currentlyVerified)) {
        contradictedValue += tx.amount;
        moneyPools.push({
          poolLabel: `${tx.id} (${tx.from} -> Rs ${tx.amount.toLocaleString('en-IN')})`,
          amount: tx.amount,
          status: 'Contradicted',
          reason: `Linked to NCRP complaint ${tx.complaintId ?? ''} with no verified innocent explanation.`,
        });
      } else if (
        linkedCorr &&
        linkedCorr.currentlyVerified &&
        !linkedCorr.contradictsClaim
      ) {
        supportedFlaggedValue += tx.amount;
        moneyPools.push({
          poolLabel: `${tx.id} (${tx.from} -> Rs ${tx.amount.toLocaleString('en-IN')})`,
          amount: tx.amount,
          status: 'Supported',
          reason: `Backed by verified record: ${linkedCorr.title}.`,
        });
      } else {
        // Unexplained pool — even if the account has other verified money!
        moneyPools.push({
          poolLabel: `${tx.id} (${tx.from} -> Rs ${tx.amount.toLocaleString('en-IN')})`,
          amount: tx.amount,
          status: 'Unexplained',
          reason: linkedCorr
            ? `Supporting record "${linkedCorr.title}" is NOT yet verified.`
            : 'No independent corroboration or verified counterparty relationship for this transfer.',
        });
      }
    }
  }

  // Cap supported value at totalFlaggedValue (prevent over-counting)
  supportedFlaggedValue = Math.min(supportedFlaggedValue, totalFlaggedValue);
  const unexplainedShare =
    totalFlaggedValue > 0
      ? Math.max(0, Math.min(1, 1 - supportedFlaggedValue / totalFlaggedValue))
      : 0;

  // Evaluate all 6 innocent profiles across A (Behaviour), B (Relationships), C (Corroboration)
  const allProfiles: InnocentProfileResult[] = PROFILE_SPECS.map((spec) => {
    const antiSpoofFailures: string[] = [];

    const behaviourOk =
      account.baseline.businessHourRatio >= spec.minBusinessHourRatio &&
      account.baseline.dormantDaysBeforeSpike < 21;
    const behaviourScore =
      (account.baseline.businessHourRatio >= spec.minBusinessHourRatio ? 0.6 : 0.2) +
      (account.baseline.dormantDaysBeforeSpike < 21 ? 0.4 : 0);

    if (account.baseline.dormantDaysBeforeSpike >= 21) {
      antiSpoofFailures.push(
        `Dormant ${account.baseline.dormantDaysBeforeSpike}d before spike — sudden wake-up cannot rely on merchant camouflage.`
      );
    }

    const historyOk = account.baseline.historicalActiveDays >= spec.minHistoryDays;
    const repeatOk = account.baseline.repeatPayerRatio >= spec.minRepeatPayerRatio;
    const noSharedMuleDevice = sharedDevices.length === 0;
    const relationshipOk = historyOk && repeatOk && noSharedMuleDevice;

    const relationshipScore =
      (historyOk ? 0.35 : 0.1) +
      (repeatOk ? 0.35 : 0.1) +
      (noSharedMuleDevice ? 0.3 : 0);

    if (!historyOk) {
      antiSpoofFailures.push(
        `Insufficient historical baseline (${account.baseline.historicalActiveDays}d active vs ${spec.minHistoryDays}d required).`
      );
    }
    if (!noSharedMuleDevice) {
      antiSpoofFailures.push(
        `Shared mule device (${sharedDevices.map((d) => d.id).join(', ')}) breaks genuine single-owner relationship test.`
      );
    }

    const matchingCorrs = accountCorrs.filter((c) =>
      spec.expectedCorroborationKinds.includes(c.kind)
    );
    const verifiedMatching = matchingCorrs.filter(
      (c) => c.currentlyVerified && !c.contradictsClaim
    );
    const contradictedMatching = matchingCorrs.filter((c) => c.contradictsClaim);

    const corroborationOk =
      verifiedMatching.length > 0 && contradictedMatching.length === 0;
    const corroborationScore = corroborationOk
      ? Math.min(1, supportedFlaggedValue / Math.max(totalFlaggedValue, 1))
      : 0;

    if (contradictedMatching.length > 0) {
      antiSpoofFailures.push(contradictedMatching[0].description);
    }

    const axisChecks: ProfileAxisCheck[] = [
      {
        axis: 'A / Behaviour',
        passed: behaviourOk,
        score: behaviourScore,
        detail: `Business-hour ratio ${Math.round(
          account.baseline.businessHourRatio * 100
        )}% (min ${Math.round(spec.minBusinessHourRatio * 100)}%), dormancy ${
          account.baseline.dormantDaysBeforeSpike
        }d.`,
      },
      {
        axis: 'B / Relationships',
        passed: relationshipOk,
        score: relationshipScore,
        detail: `Repeat payers ${Math.round(
          account.baseline.repeatPayerRatio * 100
        )}% (min ${Math.round(spec.minRepeatPayerRatio * 100)}%), active history ${
          account.baseline.historicalActiveDays
        }d, shared devices: ${sharedDevices.length}.`,
      },
      {
        axis: 'C / Corroboration',
        passed: corroborationOk,
        score: corroborationScore,
        detail: corroborationOk
          ? `Verified: ${verifiedMatching.map((c) => c.title).join('; ')}.`
          : contradictedMatching.length > 0
          ? `Contradicted: ${contradictedMatching[0].title}.`
          : matchingCorrs.length > 0
          ? `Pending verification: ${matchingCorrs[0].title}.`
          : `No ${spec.profile} corroboration record on file.`,
      },
    ];

    // Penalise profiles heavily if corroboration is missing or anti-spoof triggers fire (pattern is NOT proof!)
    const weightedFit =
      (behaviourScore * 0.25 + relationshipScore * 0.3 + corroborationScore * 0.45) *
      100;
    const penalty = antiSpoofFailures.length * 14;
    const fitScore = Math.max(0, Math.min(100, Math.round(weightedFit - penalty)));

    return {
      profile: spec.profile,
      fitScore,
      explainedAmount: corroborationOk ? supportedFlaggedValue : 0,
      axisChecks,
      antiSpoofFailures,
      whatBreaksIt: spec.whatBreaksIt,
    };
  });

  allProfiles.sort((a, b) => b.fitScore - a.fitScore);
  const bestProfile = allProfiles[0] ?? null;

  // Determine overall Defence Outcome
  const hasContradiction =
    contradictedValue > 0 ||
    accountCorrs.some((c) => c.contradictsClaim && c.currentlyVerified) ||
    (account.claimedRole === 'Small Merchant' &&
      accountCorrs.some((c) => c.contradictsClaim));

  let outcome: DefenceOutcome;
  if (totalFlaggedValue === 0) {
    outcome = 'Insufficient evidence';
  } else if (hasContradiction && supportedFlaggedValue === 0) {
    outcome = 'Contradicted';
  } else if (unexplainedShare <= 0.05 && !hasContradiction) {
    outcome = 'Supported';
  } else if (supportedFlaggedValue > 0 && unexplainedShare < 0.95) {
    outcome = 'Partially supported';
  } else if (hasContradiction) {
    outcome = 'Contradicted';
  } else {
    outcome = 'Insufficient evidence';
  }

  const antiSpoofWarnings = Array.from(
    new Set(
      bestProfile && account.claimedRole === bestProfile.profile
        ? bestProfile.antiSpoofFailures
        : allProfiles
            .filter((p) => p.profile === account.claimedRole)
            .flatMap((p) => p.antiSpoofFailures)
    )
  );

  return {
    accountId: account.id,
    totalFlaggedValue,
    supportedFlaggedValue,
    unexplainedShare,
    outcome,
    bestProfile,
    allProfiles,
    antiSpoofWarnings,
    moneyPools,
    complaintOverrideActive,
  };
}
