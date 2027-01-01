import {
  AccountNode,
  ClaimedRole,
  CorroborationItem,
  CorroborationKind,
  DatasetPack,
  DeviceNode,
  SessionSignal,
  TransactionEdge,
} from '../types/mulecourt';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CITIES = ['Pune', 'Delhi', 'Jaipur', 'Nagpur', 'Bengaluru', 'Noida', 'Surat', 'Kolkata'];
const BANKS = ['AXIS-SIM', 'SBI-SIM', 'HDFC-SIM', 'ICICI-SIM'];

function isoAt(dayOffset: number, hour: number, min: number): string {
  const day = 1 + dayOffset; // Dec 1..15, 2026
  return `2026-12-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(
    min
  ).padStart(2, '0')}:00+05:30`;
}

/**
 * Deterministic 180-account synthetic Indian UPI-style benchmark with documented
 * scenarios (rings, fan-out, fan-in, rapid pass-through, camouflage mules, mixed funds,
 * and honest look-alikes) across a 15-day time-split window (Days 1-9 train, Days 10-15 test).
 */
export function generateScaleScenarioPack(seed = 202702): DatasetPack {
  const rng = mulberry32(seed);
  const accounts: AccountNode[] = [];
  const transactions: TransactionEdge[] = [];
  const devices: DeviceNode[] = [];
  const corroborations: CorroborationItem[] = [];
  const sessions: SessionSignal[] = [];

  let txSeq = 1;
  const nextTxId = () => `SIM-TX-${txSeq++}`;

  // Off-dataset external boundary node
  accounts.push({
    id: 'SIM-EXT-GAP',
    handle: 'offdataset.exit@extbank',
    displayName: 'External Bank Exit [Off-Dataset Boundary]',
    bank: 'OFF-DATASET-EXT',
    inDataset: false,
    accountAgeDays: 0,
    openingBalance: 0,
    currentBalance: 0,
    registeredCity: 'Unknown',
    claimedRole: 'Unknown',
    groundTruth: 'mule',
    scenarioTag: 'Cross-Bank Data Gap',
    summaryContext: 'Dataset visibility boundary; external bank transfers stop here.',
    baseline: {
      avgDailyInflow: 0,
      avgTicketSize: 0,
      repeatPayerRatio: 0,
      businessHourRatio: 0,
      historicalActiveDays: 0,
      dormantDaysBeforeSpike: 0,
    },
    deviceIds: [],
    ipAddresses: [],
  });

  // 1. 9 Mule Rings & Rapid Pass-Through Chains (5 accounts per ring = 45 mules; 5 in train, 4 in test)
  for (let r = 0; r < 9; r++) {
    const day = r < 5 ? 2 + r : 10 + (r - 5); // Days 2..6 (train) vs Days 10..13 (test)
    const devId = `SIM-DEV-RING-${r + 1}`;
    const ringMembers: string[] = [];

    for (let m = 0; m < 5; m++) {
      const id = `SIM-RING-${r + 1}-M${m + 1}`;
      ringMembers.push(id);
      const isCamouflage = m === 2;
      const camoEstablished = isCamouflage && r % 2 === 0;
      accounts.push({
        id,
        handle: `ring${r + 1}.node${m + 1}@okaxis`,
        displayName: `Ring-${r + 1} ${isCamouflage ? 'Traders (Camouflage)' : `Node-${m + 1}`}`,
        bank: BANKS[(r + m) % BANKS.length],
        inDataset: true,
        accountAgeDays: camoEstablished ? 180 + Math.floor(rng() * 120) : 40 + Math.floor(rng() * 80),
        openingBalance: 1000 + Math.floor(rng() * 4000),
        currentBalance: 1500 + Math.floor(rng() * 8000),
        registeredCity: CITIES[(r + m) % CITIES.length],
        claimedRole: isCamouflage ? 'Small Merchant' : 'Unknown',
        groundTruth: 'mule',
        scenarioTag: isCamouflage
          ? 'Generated Scenario: Camouflage Mule in Ring'
          : 'Generated Scenario: Multi-Hop Mule Ring',
        summaryContext: `Part of 5-node mule ring #${r + 1} executing rapid split/cycle on Day ${day}.`,
        baseline: {
          avgDailyInflow: isCamouflage ? 1400 : 220,
          avgTicketSize: 500,
          repeatPayerRatio: camoEstablished ? 0.62 + rng() * 0.14 : isCamouflage ? 0.42 : 0.1 + rng() * 0.12,
          businessHourRatio: camoEstablished ? 0.8 + rng() * 0.1 : isCamouflage ? 0.72 : 0.25,
          historicalActiveDays: camoEstablished ? 120 + Math.floor(rng() * 90) : isCamouflage ? 18 : 7,
          dormantDaysBeforeSpike: camoEstablished ? Math.floor(rng() * 10) : 26 + Math.floor(rng() * 60),
        },
        deviceIds: [devId],
        ipAddresses: [`185.220.10${r}.${20 + m}`],
      });
    }

    devices.push({
      id: devId,
      label: `Shared Ring Phone #${r + 1}`,
      os: 'Android 13',
      firstSeenDaysAgo: 25,
      linkedAccountIds: ringMembers,
      note: `Shared device across 5 accounts in Ring #${r + 1}.`,
    });

    const victimAmt = 30000 + Math.floor(rng() * 35000);
    const victimId = `SIM-VICTIM-${r + 1}`;
    transactions.push({
      id: nextTxId(),
      from: victimId,
      to: ringMembers[0],
      amount: victimAmt,
      timestamp: isoAt(day, 10, 5),
      channel: 'UPI-P2P',
      note: 'Scam task payment',
      isComplaintLinked: true,
      complaintId: `NCRP-SIM-${100 + r}`,
    });
    // Rapid split M1 -> M2 & M3
    const split1 = Math.round(victimAmt * 0.6);
    const split2 = victimAmt - split1 - 1000;
    transactions.push({
      id: nextTxId(),
      from: ringMembers[0],
      to: ringMembers[1],
      amount: split1,
      timestamp: isoAt(day, 10, 11),
      channel: 'IMPS',
      note: 'Layer split A',
      isComplaintLinked: true,
      complaintId: `NCRP-SIM-${100 + r}`,
    });
    transactions.push({
      id: nextTxId(),
      from: ringMembers[0],
      to: ringMembers[2],
      amount: split2,
      timestamp: isoAt(day, 10, 14),
      channel: 'UPI-P2P',
      note: 'Layer split B',
      isComplaintLinked: false,
    });
    // Cycle M2 -> M3 -> M4 -> M5 -> M2 + Cross-bank gap
    transactions.push({
      id: nextTxId(),
      from: ringMembers[1],
      to: ringMembers[2],
      amount: Math.round(split1 * 0.85),
      timestamp: isoAt(day, 10, 20),
      channel: 'IMPS',
      note: 'Cycle hop 1',
      isComplaintLinked: false,
    });
    transactions.push({
      id: nextTxId(),
      from: ringMembers[2],
      to: ringMembers[3],
      amount: Math.round(victimAmt * 0.72),
      timestamp: isoAt(day, 10, 26),
      channel: 'IMPS',
      note: 'Cycle hop 2',
      isComplaintLinked: false,
    });
    transactions.push({
      id: nextTxId(),
      from: ringMembers[3],
      to: ringMembers[4],
      amount: Math.round(victimAmt * 0.68),
      timestamp: isoAt(day, 10, 32),
      channel: 'UPI-P2P',
      note: 'Aggregator sweep',
      isComplaintLinked: false,
    });
    transactions.push({
      id: nextTxId(),
      from: ringMembers[4],
      to: ringMembers[1],
      amount: 2500,
      timestamp: isoAt(day, 10, 36),
      channel: 'UPI-P2P',
      note: 'Ring commission return',
      isComplaintLinked: false,
    });
    transactions.push({
      id: nextTxId(),
      from: ringMembers[4],
      to: 'SIM-EXT-GAP',
      amount: Math.round(victimAmt * 0.6),
      timestamp: isoAt(day, 10, 42),
      channel: 'NEFT',
      note: 'Cross-bank exit',
      isComplaintLinked: false,
      crossBankGap: true,
    });

    sessions.push({
      id: `SIM-SES-${r + 1}`,
      accountId: ringMembers[2],
      txId: transactions[transactions.length - 4].id,
      ip: `185.220.10${r}.22`,
      ipGeoCity: 'Proxy / Exit Node',
      isVpnOrProxy: true,
      deviceId: devId,
      gpsCity: null,
      sourceInstitution: `${BANKS[(r + 2) % BANKS.length]} (Sender Session)`,
      timestamp: isoAt(day, 10, 26),
      provenanceNote: 'Proxy IP shared across ring accounts; GPS unavailable.',
    });
  }

  // 2. 15 Standalone Camouflage / Midnight Fan-In Mules (8 train, 7 test)
  for (let i = 0; i < 15; i++) {
    const day = i < 8 ? 1 + i : 10 + (i - 8) % 5;
    const id = `SIM-CAMO-${i + 1}`;
    const mimicsEstablished = i % 3 === 0;
    accounts.push({
      id,
      handle: `camo.biz${i + 1}@oksbi`,
      displayName: `QuickMart Camouflage #${i + 1}`,
      bank: BANKS[i % BANKS.length],
      inDataset: true,
      accountAgeDays: mimicsEstablished ? 180 + Math.floor(rng() * 140) : 45 + Math.floor(rng() * 60),
      openingBalance: 4000,
      currentBalance: 3200 + Math.floor(rng() * 4000),
      registeredCity: CITIES[i % CITIES.length],
      claimedRole: 'Small Merchant',
      groundTruth: 'mule',
      scenarioTag: 'Generated Scenario: Midnight Fan-In / Merchant Camouflage',
      summaryContext: `Short-history account claiming merchant sales but receiving late-night stranger fan-in without GST invoices.`,
      baseline: {
        avgDailyInflow: mimicsEstablished ? 2200 : 900,
        avgTicketSize: 1200,
        repeatPayerRatio: mimicsEstablished ? 0.68 + rng() * 0.14 : 0.22 + rng() * 0.15,
        businessHourRatio: mimicsEstablished ? 0.78 + rng() * 0.1 : 0.35,
        historicalActiveDays: mimicsEstablished ? 140 + Math.floor(rng() * 120) : 14,
        dormantDaysBeforeSpike: mimicsEstablished ? 0 : 30,
      },
      deviceIds: [`SIM-DEV-CAMO-${i + 1}`],
      ipAddresses: [`103.88.12.${30 + i}`],
    });

    for (let k = 0; k < 4; k++) {
      transactions.push({
        id: nextTxId(),
        from: `STRANGER-${i}-${k}`,
        to: id,
        amount: 3500 + k * 500,
        timestamp: isoAt(day, 1 + (k % 2), 10 + k * 6),
        channel: 'UPI-P2P',
        note: 'KYC / deposit',
        isComplaintLinked: k === 0 && i % 2 === 0,
        complaintId: k === 0 && i % 2 === 0 ? `NCRP-CAMO-${i}` : undefined,
      });
    }
    transactions.push({
      id: nextTxId(),
      from: id,
      to: `EXT-MULE-SWEEP-${i + 1}`,
      amount: 16500,
      timestamp: isoAt(day, 2, 12),
      channel: 'IMPS',
      note: 'Rapid sweep',
      isComplaintLinked: false,
    });
  }

  // 3. 15 Mixed-Fund / Briefly Hijacked Accounts (8 train, 7 test)
  for (let i = 0; i < 15; i++) {
    const day = i < 8 ? 2 + (i % 7) : 10 + (i - 8) % 5;
    const id = `SIM-MIXED-${i + 1}`;
    const corrId = `SIM-CORR-MIX-${i + 1}`;
    accounts.push({
      id,
      handle: `studio.mix${i + 1}@okicici`,
      displayName: `Freelance / PG Mixed #${i + 1}`,
      bank: BANKS[i % BANKS.length],
      inDataset: true,
      accountAgeDays: 420 + Math.floor(rng() * 300),
      openingBalance: 12000,
      currentBalance: 18000,
      registeredCity: CITIES[i % CITIES.length],
      claimedRole: i % 2 === 0 ? 'Marketplace / Freelancer' : 'Rent / PG Collector',
      groundTruth: 'mixed_hijacked',
      scenarioTag: 'Generated Scenario: Mixed Legit + Unexplained Burst',
      summaryContext: `Long-standing account with verified income plus an unexplained late-night pass-through burst.`,
      baseline: {
        avgDailyInflow: 2200,
        avgTicketSize: 8000,
        repeatPayerRatio: 0.82,
        businessHourRatio: 0.85,
        historicalActiveDays: 320,
        dormantDaysBeforeSpike: 0,
      },
      deviceIds: [`SIM-DEV-MIX-${i + 1}`],
      ipAddresses: [`49.36.50.${10 + i}`],
    });

    corroborations.push({
      id: corrId,
      accountId: id,
      kind: i % 2 === 0 ? 'marketplace_settlement' : 'rent_ledger',
      title: `Verified Base Ledger #${i + 1}`,
      description: 'Covers legitimate recurring earnings; does not explain overnight stranger transfer.',
      supportedAmount: 30000,
      currentlyVerified: true,
      contradictsClaim: false,
      provenance: 'Verified Registry (SIM)',
      timestamp: isoAt(day, 10, 0),
    });

    transactions.push({
      id: nextTxId(),
      from: `CLIENT-LEGIT-${i + 1}`,
      to: id,
      amount: 30000,
      timestamp: isoAt(day, 11, 30),
      channel: 'NEFT',
      note: 'Verified settlement',
      isComplaintLinked: false,
      corroborationId: corrId,
    });
    transactions.push({
      id: nextTxId(),
      from: `UNKNOWN-SRC-${i + 1}`,
      to: id,
      amount: 26000,
      timestamp: isoAt(day, 23, 40),
      channel: 'UPI-P2P',
      note: 'Unexplained overnight credit',
      isComplaintLinked: false,
    });
    transactions.push({
      id: nextTxId(),
      from: id,
      to: `NEW-DEST-${i + 1}`,
      amount: 25000,
      timestamp: isoAt(day, 23, 47),
      channel: 'IMPS',
      note: 'Immediate onward transfer',
      isComplaintLinked: false,
    });
  }

  // 4. 104 Honest Look-Alike Accounts (55 train, 49 test) across all honest profiles
  const honestTemplates: Array<{
    role: ClaimedRole;
    kind: CorroborationKind;
    prefix: string;
  }> = [
    { role: 'Small Merchant', kind: 'gst_invoice', prefix: 'Kirana Store' },
    { role: 'Chit-Fund Organiser', kind: 'chit_member_list', prefix: 'Mahila Chit Committee' },
    { role: 'Rent / PG Collector', kind: 'rent_ledger', prefix: 'Hostel & PG Rent' },
    { role: 'Salary / Vendor Payout', kind: 'payroll_register', prefix: 'Rider Payroll' },
    { role: 'Family / Hostel Pooling', kind: 'family_kyc_link', prefix: 'Wing Mess Pool' },
    { role: 'Marketplace / Freelancer', kind: 'marketplace_settlement', prefix: 'Design & Craft Studio' },
  ];

  for (let i = 0; i < 104; i++) {
    const tpl = honestTemplates[i % honestTemplates.length];
    const day = i < 55 ? 1 + (i % 8) : 10 + ((i - 55) % 5);
    const id = `SIM-LEGIT-${i + 1}`;
    const corrId = `SIM-CORR-LEG-${i + 1}`;
    const pendingCheck = i % 15 === 0; // a few pending "One Question" checks
    const shortHistory = i % 4 === 0;
    const burstyDormant = i % 5 === 0;
    const sharesFamilyDevice = i % 12 === 0 || i % 12 === 1;
    const lowRepeat = i % 7 === 0;
    const devId = sharesFamilyDevice
      ? `SIM-DEV-LEG-SHARED-${Math.floor(i / 12)}`
      : `SIM-DEV-LEG-${i + 1}`;

    if (sharesFamilyDevice && i % 12 === 1) {
      devices.push({
        id: devId,
        label: `Shared Family / Shop Tablet #${Math.floor(i / 12) + 1}`,
        os: 'Android 14',
        firstSeenDaysAgo: 280,
        linkedAccountIds: [`SIM-LEGIT-${i}`, id],
        note: 'Legitimate household / shop tablet shared between two honest accounts.',
      });
    }

    accounts.push({
      id,
      handle: `honest${i + 1}@okhdfcbank`,
      displayName: `${tpl.prefix} #${i + 1}`,
      bank: BANKS[i % BANKS.length],
      inDataset: true,
      accountAgeDays: shortHistory ? 45 + Math.floor(rng() * 40) : 360 + Math.floor(rng() * 900),
      openingBalance: 10000 + Math.floor(rng() * 35000),
      currentBalance: 12000 + Math.floor(rng() * 25000),
      registeredCity: CITIES[i % CITIES.length],
      claimedRole: tpl.role,
      groundTruth: 'legit',
      scenarioTag: `Generated Scenario: Honest ${tpl.role} Look-Alike`,
      summaryContext: `High-velocity legitimate ${tpl.role} with repeat counterparties and ${
        pendingCheck ? 'pending roster check' : 'verified corroboration'
      }.`,
      baseline: {
        avgDailyInflow: 3500,
        avgTicketSize: 2000,
        repeatPayerRatio: lowRepeat ? 0.35 + rng() * 0.18 : 0.84 + rng() * 0.12,
        businessHourRatio: burstyDormant ? 0.42 + rng() * 0.18 : 0.8 + rng() * 0.15,
        historicalActiveDays: shortHistory ? 30 + Math.floor(rng() * 50) : 320 + Math.floor(rng() * 500),
        dormantDaysBeforeSpike: burstyDormant ? 24 + Math.floor(rng() * 14) : 0,
      },
      deviceIds: [devId],
      ipAddresses: [`106.210.88.${1 + (i % 200)}`],
    });

    corroborations.push({
      id: corrId,
      accountId: id,
      kind: tpl.kind,
      title: `Verified ${tpl.role} Record #${i + 1}`,
      description: `Independent ledger / invoice supporting all fan-in/fan-out flows for ${tpl.prefix} #${i + 1}.`,
      supportedAmount: 24000,
      currentlyVerified: !pendingCheck,
      contradictsClaim: false,
      provenance: 'Verified Registry (SIM)',
      timestamp: isoAt(day, 9, 30),
    });

    for (let k = 0; k < 5; k++) {
      transactions.push({
        id: nextTxId(),
        from: `REPEAT-PEER-${i}-${k}`,
        to: id,
        amount: 4800,
        timestamp: isoAt(day, 10, 5 + k * 4),
        channel: tpl.role === 'Small Merchant' ? 'UPI-Merchant' : 'UPI-P2P',
        note: `${tpl.role} receipt #${k + 1}`,
        isComplaintLinked: false,
        corroborationId: corrId,
      });
    }
    transactions.push({
      id: nextTxId(),
      from: id,
      to: `SUPPLIER-OR-POT-${i + 1}`,
      amount: 22000,
      timestamp: isoAt(day, 10, 32),
      channel: 'IMPS',
      note: 'Scheduled disbursement',
      isComplaintLinked: false,
      corroborationId: corrId,
    });
  }

  return {
    id: 'scale-180-split',
    name: '180-Account Time-Split Benchmark (Train Days 1-9 / Test Days 10-15)',
    description:
      'Seeded Indian UPI-style simulation with 9 multi-hop mule rings, 15 camouflage mules, 15 mixed-fund accounts, 104 honest look-alikes, and cross-bank boundaries.',
    accounts,
    transactions,
    devices,
    corroborations,
    sessions,
    isTimeSplit: true,
    splitTimestamp: isoAt(9, 0, 0), // Day 10 onward is holdout test split!
  };
}
