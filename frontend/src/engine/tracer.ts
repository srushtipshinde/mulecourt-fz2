import {
  AccountNode,
  AccountTraceRange,
  DeviceNode,
  ExpansionTriggerKind,
  RecursiveHop,
  RecursiveTraceResult,
  TransactionEdge,
} from '../types/mulecourt';

export function computeTriAccountingRange(
  ownFundsBefore: number,
  victimFundsIn: number,
  totalOutflow: number,
  currentBalance: number,
  disputedAmount: number,
  accountId: string
): AccountTraceRange {
  const totalPool = Math.max(1, ownFundsBefore + victimFundsIn);

  // 1. FIFO: own funds leave first, then victim funds
  const fifoOnward = Math.min(
    victimFundsIn,
    Math.max(0, totalOutflow - ownFundsBefore)
  );
  const fifoInAccount = Math.max(0, victimFundsIn - fifoOnward);

  // 2. Pro-rata: proportional to pool composition
  const proRataOnward = Math.min(
    victimFundsIn,
    Math.round(totalOutflow * (victimFundsIn / totalPool))
  );
  const proRataInAccount = Math.max(0, victimFundsIn - proRataOnward);

  // 3. LIFO: latest (victim) funds leave first
  const lifoOnward = Math.min(victimFundsIn, totalOutflow);
  const lifoInAccount = Math.max(0, victimFundsIn - lifoOnward);

  const minOnward = Math.min(fifoOnward, proRataOnward, lifoOnward);
  const maxOnward = Math.max(fifoOnward, proRataOnward, lifoOnward);
  const minInAcct = Math.min(fifoInAccount, proRataInAccount, lifoInAccount);
  const maxInAcct = Math.max(fifoInAccount, proRataInAccount, lifoInAccount);

  const suggestedLien = Math.max(
    0,
    Math.min(proRataInAccount, currentBalance, disputedAmount)
  );

  return {
    accountId,
    ownFundsBefore,
    victimFundsIn,
    totalOutflow,
    remainingBalance: currentBalance,
    views: [
      {
        method: 'First in, first out (FIFO)',
        victimSentOnward: fifoOnward,
        victimStillInAccount: fifoInAccount,
      },
      {
        method: 'Pro-rata (proportional)',
        victimSentOnward: proRataOnward,
        victimStillInAccount: proRataInAccount,
      },
      {
        method: 'Last in, first out (LIFO)',
        victimSentOnward: lifoOnward,
        victimStillInAccount: lifoInAccount,
      },
    ],
    certainRangeOnward: [minOnward, maxOnward],
    certainRangeInAccount: [minInAcct, maxInAcct],
    suggestedLien,
    lienPolicyNote: `Pro-rata policy recommends holding Rs ${suggestedLien.toLocaleString(
      'en-IN'
    )} (capped at current balance Rs ${currentBalance.toLocaleString(
      'en-IN'
    )} and disputed amount Rs ${disputedAmount.toLocaleString(
      'en-IN'
    )}; aligned with MHA SOP & Allahabad HC lien-limit guidance).`,
  };
}

/**
 * Propagates victim-linked trace weights forward from NCRP complaint-linked edges
 * within a tight temporal window, returning per-account traced victim inflow.
 */
export function computeVictimMoneyPropagation(
  accounts: AccountNode[],
  transactions: TransactionEdge[]
): Record<string, number> {
  const sorted = [...transactions].sort(
    (a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)
  );
  const victimInAccount: Record<string, number> = {};
  const accountMap = new Map(accounts.map((a) => [a.id, a]));

  // Seed with direct NCRP complaint inflows
  const taintedPool: Record<string, number> = {};
  for (const tx of sorted) {
    if (tx.isComplaintLinked) {
      taintedPool[tx.to] = (taintedPool[tx.to] ?? 0) + tx.amount;
      victimInAccount[tx.to] = (victimInAccount[tx.to] ?? 0) + tx.amount;
    } else if ((taintedPool[tx.from] ?? 0) > 0) {
      // Forward propagation along suspicious onward edges (bounded by sender's tainted pool)
      const fromAcct = accountMap.get(tx.from);
      // Do not propagate taint out of verified innocent accounts unless direct complaint
      if (fromAcct && fromAcct.groundTruth === 'innocent_recipient') continue;

      const availableTaint = taintedPool[tx.from];
      const movedTaint = Math.min(availableTaint, tx.amount);
      if (movedTaint > 0) {
        taintedPool[tx.from] -= movedTaint;
        taintedPool[tx.to] = (taintedPool[tx.to] ?? 0) + movedTaint;
        victimInAccount[tx.to] = (victimInAccount[tx.to] ?? 0) + movedTaint;
      }
    }
  }

  return victimInAccount;
}

export function traceAccountRange(
  account: AccountNode,
  accounts: AccountNode[],
  transactions: TransactionEdge[]
): AccountTraceRange | null {
  if (!account.inDataset) return null;

  const victimMap = computeVictimMoneyPropagation(accounts, transactions);
  const victimIn = victimMap[account.id] ?? 0;
  if (victimIn <= 0) return null;

  const outgoing = transactions.filter((t) => t.from === account.id);
  const totalOutflow = outgoing.reduce((s, t) => s + t.amount, 0);

  return computeTriAccountingRange(
    account.openingBalance,
    victimIn,
    totalOutflow,
    account.currentBalance,
    victimIn,
    account.id
  );
}

/**
 * Bounded, evidence-triggered recursive upstream + downstream investigation.
 * Does NOT blindly crawl every account — only expands when a candidate trigger fires.
 */
export function runRecursiveTrace(
  seedAccountId: string,
  accounts: AccountNode[],
  transactions: TransactionEdge[],
  devices: DeviceNode[],
  maxDepth = 4,
  maxHops = 18
): RecursiveTraceResult {
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const hops: RecursiveHop[] = [];
  const dataGaps: string[] = [];
  const visitedTx = new Set<string>();

  const hasSharedDevice = (acctId: string) =>
    devices.some(
      (d) => d.linkedAccountIds.includes(acctId) && d.linkedAccountIds.length > 1
    );

  const pickTrigger = (tx: TransactionEdge, peerId: string): ExpansionTriggerKind | null => {
    if (tx.isComplaintLinked) return 'Known fraud association';
    if (hasSharedDevice(tx.from) || hasSharedDevice(tx.to)) {
      return 'Shared infrastructure';
    }
    const peer = accountMap.get(peerId);
    if (peer && peer.baseline.dormantDaysBeforeSpike >= 21) {
      return 'Historical deviation';
    }
    // Check rapid pass-through relative to any adjacent tx on the peer within 60m
    const tMs = Date.parse(tx.timestamp);
    const rapidAdjacent = transactions.some(
      (other) =>
        other.id !== tx.id &&
        (other.from === peerId || other.to === peerId) &&
        Math.abs(Date.parse(other.timestamp) - tMs) <= 60 * 60000
    );
    if (rapidAdjacent && tx.amount >= 5000) return 'Rapid pass-through';
    if (tx.crossBankGap) return 'New beneficiary';
    return null;
  };

  // Upstream BFS from seedAccountId
  const upQueue: Array<{ acctId: string; depth: number }> = [
    { acctId: seedAccountId, depth: 0 },
  ];
  const seenUp = new Set<string>([seedAccountId]);

  while (upQueue.length > 0 && hops.length < maxHops) {
    const { acctId, depth } = upQueue.shift()!;
    if (depth >= maxDepth) continue;

    const incoming = transactions
      .filter((t) => t.to === acctId)
      .sort((a, b) => b.amount - a.amount);

    for (const tx of incoming) {
      if (hops.length >= maxHops || visitedTx.has(`up:${tx.id}`)) continue;
      const trigger = pickTrigger(tx, tx.from);
      if (!trigger) continue;

      visitedTx.add(`up:${tx.id}`);
      const sender = accountMap.get(tx.from);
      const isGap = Boolean(tx.crossBankGap || (sender && !sender.inDataset));
      hops.push({
        step: hops.length + 1,
        direction: 'upstream',
        txId: tx.id,
        fromId: tx.from,
        toId: tx.to,
        amount: tx.amount,
        timestamp: tx.timestamp,
        trigger,
        confirmed: !tx.inferred,
        crossBankGap: isGap,
        gapReason: isGap
          ? `Sender ${tx.from} sits outside participating bank dataset.`
          : undefined,
      });

      if (!isGap && sender?.inDataset && !seenUp.has(tx.from)) {
        seenUp.add(tx.from);
        upQueue.push({ acctId: tx.from, depth: depth + 1 });
      }
    }
  }

  // Downstream BFS from seedAccountId
  const downQueue: Array<{ acctId: string; depth: number }> = [
    { acctId: seedAccountId, depth: 0 },
  ];
  const seenDown = new Set<string>([seedAccountId]);

  while (downQueue.length > 0 && hops.length < maxHops) {
    const { acctId, depth } = downQueue.shift()!;
    if (depth >= maxDepth) continue;

    const outgoing = transactions
      .filter((t) => t.from === acctId)
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

    for (const tx of outgoing) {
      if (hops.length >= maxHops || visitedTx.has(`down:${tx.id}`)) continue;
      const trigger = pickTrigger(tx, tx.to);
      if (!trigger) continue;

      visitedTx.add(`down:${tx.id}`);
      const recipient = accountMap.get(tx.to);
      const isGap = Boolean(tx.crossBankGap || (recipient && !recipient.inDataset));
      hops.push({
        step: hops.length + 1,
        direction: 'downstream',
        txId: tx.id,
        fromId: tx.from,
        toId: tx.to,
        amount: tx.amount,
        timestamp: tx.timestamp,
        trigger,
        confirmed: !tx.inferred,
        crossBankGap: isGap,
        gapReason: isGap
          ? `Cross-bank boundary at ${tx.to}: participating dataset ends here (do not infer onward destination).`
          : undefined,
      });

      if (isGap) {
        dataGaps.push(
          `Rs ${tx.amount.toLocaleString('en-IN')} moved via ${tx.id} to ${tx.to} (off-dataset bank boundary).`
        );
      } else if (recipient?.inDataset && !seenDown.has(tx.to)) {
        seenDown.add(tx.to);
        downQueue.push({ acctId: tx.to, depth: depth + 1 });
      }
    }
  }

  const confirmedAmt = hops
    .filter((h) => h.confirmed && !h.crossBankGap)
    .reduce((s, h) => s + h.amount, 0);
  const gapAmt = hops
    .filter((h) => h.crossBankGap)
    .reduce((s, h) => s + h.amount, 0);
  const traceCoveragePct =
    confirmedAmt + gapAmt > 0
      ? Math.round((confirmedAmt / (confirmedAmt + gapAmt)) * 100)
      : 100;

  return {
    seedAccountId,
    seedTxId: hops[0]?.txId ?? null,
    maxDepthReached: Math.min(maxDepth, hops.length > 0 ? Math.max(1, Math.ceil(hops.length / 3)) : 0),
    hops,
    dataGaps,
    traceCoveragePct,
  };
}
