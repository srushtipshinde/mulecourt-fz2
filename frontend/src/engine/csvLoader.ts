import {
  AccountNode,
  ClaimedRole,
  CorroborationItem,
  DatasetPack,
  DeviceNode,
  GroundTruthLabel,
  SessionSignal,
  TransactionEdge,
} from '../types/mulecourt';

/**
 * Lightweight RFC-4180-compatible CSV parser (supports quoted fields & commas).
 */
export function parseCSVText(text: string): Array<Record<string, string>> {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const splitRow = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  const rows: Array<Record<string, string>> = [];
  for (let r = 1; r < lines.length; r++) {
    const cols = splitRow(lines[r]);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? '';
    });
    rows.push(row);
  }
  return rows;
}

function pickField(row: Record<string, string>, keys: string[]): string {
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== '') return row[k];
  }
  return '';
}

function normalizeTruth(raw: string): GroundTruthLabel {
  const v = raw.trim().toLowerCase();
  if (v === '1' || v === 'true' || v === 'mule' || v === 'fraud') return 'mule';
  if (v === 'mixed' || v === 'mixed_hijacked') return 'mixed_hijacked';
  if (v === 'innocent_recipient') return 'innocent_recipient';
  if (v === '0' || v === 'false' || v === 'legit' || v === 'honest') return 'legit';
  return 'unknown';
}

function normalizeRole(raw: string): ClaimedRole {
  const v = raw.toLowerCase();
  if (v.includes('merchant') || v.includes('kirana')) return 'Small Merchant';
  if (v.includes('chit')) return 'Chit-Fund Organiser';
  if (v.includes('rent') || v.includes('pg')) return 'Rent / PG Collector';
  if (v.includes('salary') || v.includes('payroll')) return 'Salary / Vendor Payout';
  if (v.includes('family') || v.includes('hostel')) return 'Family / Hostel Pooling';
  if (v.includes('market') || v.includes('freelance')) return 'Marketplace / Freelancer';
  if (v.includes('personal')) return 'Personal Savings';
  return 'Unknown';
}

/**
 * Parses an Organizer / Custom Dataset from either JSON or CSV text.
 * Supports:
 *  - Full DatasetPack JSON ({ accounts, transactions, devices?, corroborations?, sessions? })
 *  - Transfers-only CSV (auto-builds AccountNodes & DeviceNodes from transfer columns)
 *  - Optional accompanying accounts CSV text
 */
export function loadOrganizerDataset(
  primaryText: string,
  fileName: string,
  accountsCsvText?: string
): DatasetPack {
  const trimmed = primaryText.trim();

  // 1. JSON format
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    const rawAccounts: AccountNode[] = Array.isArray(parsed)
      ? []
      : parsed.accounts ?? [];
    const rawTx: TransactionEdge[] = Array.isArray(parsed)
      ? parsed
      : parsed.transactions ?? parsed.edges ?? [];
    const rawDevices: DeviceNode[] = parsed.devices ?? [];
    const rawCorrs: CorroborationItem[] = parsed.corroborations ?? [];
    const rawSessions: SessionSignal[] = parsed.sessions ?? [];

    const accounts =
      rawAccounts.length > 0
        ? rawAccounts
        : synthesizeAccountsFromTransactions(rawTx);

    const sortedTx = [...rawTx].sort(
      (a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)
    );
    const splitIdx = Math.floor(sortedTx.length * 0.6);

    return {
      id: `upload-${Date.now()}`,
      name: `Uploaded Graph: ${fileName}`,
      description: `Custom organizer JSON loaded (${accounts.length} accounts, ${rawTx.length} transfers).`,
      accounts,
      transactions: rawTx,
      devices: rawDevices,
      corroborations: rawCorrs,
      sessions: rawSessions,
      isTimeSplit: sortedTx.length >= 10,
      splitTimestamp: sortedTx[splitIdx]?.timestamp,
    };
  }

  // 2. CSV format (transactions CSV + optional accounts CSV)
  const txRows = parseCSVText(trimmed);
  if (txRows.length === 0) {
    throw new Error('Could not parse any rows from the uploaded CSV/JSON file.');
  }

  const transactions: TransactionEdge[] = txRows.map((row, idx) => {
    const from = pickField(row, ['from', 'sender', 'source', 'src', 'from_account']) || `SRC-${idx}`;
    const to = pickField(row, ['to', 'receiver', 'target', 'dst', 'to_account']) || `DST-${idx}`;
    const amount = Number(pickField(row, ['amount', 'amt', 'value', 'inr'])) || 0;
    const rawTs = pickField(row, ['timestamp', 'time', 'date', 'datetime']);
    const timestamp =
      rawTs && !Number.isNaN(Date.parse(rawTs))
        ? rawTs
        : `2026-12-${String(1 + (idx % 15)).padStart(2, '0')}T${String(
            9 + (idx % 12)
          ).padStart(2, '0')}:15:00+05:30`;
    const complaintRaw = pickField(row, ['is_complaint', 'iscomplaintlinked', 'complaint', 'is_fraud', 'fraud']);
    const isComplaintLinked = ['1', 'true', 'yes'].includes(complaintRaw.toLowerCase());
    const channelRaw = pickField(row, ['channel', 'mode', 'type']).toUpperCase();
    const channel: TransactionEdge['channel'] =
      channelRaw === 'IMPS' || channelRaw === 'NEFT' || channelRaw === 'UPI-MERCHANT'
        ? (channelRaw === 'UPI-MERCHANT' ? 'UPI-Merchant' : (channelRaw as 'IMPS' | 'NEFT'))
        : 'UPI-P2P';

    return {
      id: pickField(row, ['id', 'tx_id', 'txid']) || `CSV-TX-${idx + 1}`,
      from,
      to,
      amount,
      timestamp,
      channel,
      note: pickField(row, ['note', 'memo', 'remark']) || 'Uploaded transfer',
      isComplaintLinked,
      complaintId: isComplaintLinked ? `CSV-CMP-${idx + 1}` : undefined,
      crossBankGap: ['1', 'true'].includes(
        pickField(row, ['cross_bank_gap', 'crossbankgap', 'external']).toLowerCase()
      ),
    };
  });

  // Optional device links extracted from transactions CSV
  const deviceAccountMap = new Map<string, Set<string>>();
  txRows.forEach((row, idx) => {
    const dev = pickField(row, ['device_id', 'device']);
    if (dev) {
      if (!deviceAccountMap.has(dev)) deviceAccountMap.set(dev, new Set());
      deviceAccountMap.get(dev)!.add(transactions[idx].from);
    }
  });

  const devices: DeviceNode[] = Array.from(deviceAccountMap.entries()).map(
    ([id, set]) => ({
      id,
      label: `Uploaded Device ${id}`,
      os: 'Android',
      firstSeenDaysAgo: 30,
      linkedAccountIds: Array.from(set),
      note: set.size > 1 ? `Shared across ${set.size} accounts in uploaded file.` : 'Single account device.',
    })
  );

  let accounts: AccountNode[];
  if (accountsCsvText && accountsCsvText.trim().length > 0) {
    const accRows = parseCSVText(accountsCsvText);
    accounts = accRows.map((row, idx) => {
      const id = pickField(row, ['id', 'account_id', 'account']) || `ACC-CSV-${idx + 1}`;
      const devList = Array.from(deviceAccountMap.entries())
        .filter(([, s]) => s.has(id))
        .map(([d]) => d);
      const truth = normalizeTruth(pickField(row, ['ground_truth', 'label', 'is_mule', 'fraud']));
      return {
        id,
        handle: pickField(row, ['handle', 'upi_id', 'vpa']) || `${id.toLowerCase()}@okaxis`,
        displayName: pickField(row, ['display_name', 'name', 'holder']) || id,
        bank: pickField(row, ['bank', 'ifsc_bank']) || 'AXIS-SIM',
        inDataset: !['0', 'false'].includes(
          pickField(row, ['in_dataset', 'indataset']).toLowerCase()
        ),
        accountAgeDays: Number(pickField(row, ['account_age_days', 'age_days'])) || (truth === 'mule' ? 60 : 480),
        openingBalance: Number(pickField(row, ['opening_balance', 'open_bal'])) || 5000,
        currentBalance: Number(pickField(row, ['current_balance', 'balance'])) || 8500,
        registeredCity: pickField(row, ['city', 'registered_city']) || 'Pune',
        claimedRole: normalizeRole(pickField(row, ['claimed_role', 'role', 'category'])),
        groundTruth: truth,
        scenarioTag: 'Uploaded Organizer Account',
        summaryContext: 'Imported from organizer CSV dataset.',
        baseline: {
          avgDailyInflow: Number(pickField(row, ['avg_daily_inflow'])) || (truth === 'mule' ? 300 : 2500),
          avgTicketSize: Number(pickField(row, ['avg_ticket_size'])) || 1500,
          repeatPayerRatio: Number(pickField(row, ['repeat_payer_ratio'])) || (truth === 'mule' ? 0.15 : 0.85),
          businessHourRatio: Number(pickField(row, ['business_hour_ratio'])) || (truth === 'mule' ? 0.3 : 0.85),
          historicalActiveDays: Number(pickField(row, ['historical_active_days'])) || (truth === 'mule' ? 12 : 350),
          dormantDaysBeforeSpike: Number(pickField(row, ['dormant_days'])) || (truth === 'mule' ? 30 : 0),
        },
        deviceIds: devList,
        ipAddresses: [],
      };
    });
  } else {
    accounts = synthesizeAccountsFromTransactions(transactions, deviceAccountMap);
  }

  const sortedTx = [...transactions].sort(
    (a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)
  );
  const splitIdx = Math.floor(sortedTx.length * 0.6);

  return {
    id: `csv-${Date.now()}`,
    name: `Uploaded CSV: ${fileName}`,
    description: `Parsed ${accounts.length} accounts and ${transactions.length} transfers from organizer CSV.`,
    accounts,
    transactions,
    devices,
    corroborations: [],
    sessions: [],
    isTimeSplit: sortedTx.length >= 10,
    splitTimestamp: sortedTx[splitIdx]?.timestamp,
  };
}

function synthesizeAccountsFromTransactions(
  transactions: TransactionEdge[],
  deviceMap?: Map<string, Set<string>>
): AccountNode[] {
  const ids = new Set<string>();
  transactions.forEach((t) => {
    ids.add(t.from);
    ids.add(t.to);
  });

  return Array.from(ids).map((id) => {
    const incoming = transactions.filter((t) => t.to === id);
    const outgoing = transactions.filter((t) => t.from === id);
    const hasComplaint = incoming.some((t) => t.isComplaintLinked);
    const uniqueSenders = new Set(incoming.map((t) => t.from)).size;
    const repeatRatio =
      incoming.length > 0 ? Math.max(0.1, 1 - uniqueSenders / incoming.length) : 0.5;
    const devList = deviceMap
      ? Array.from(deviceMap.entries())
          .filter(([, s]) => s.has(id))
          .map(([d]) => d)
      : [];
    const isExt = id.toLowerCase().includes('ext');

    return {
      id,
      handle: `${id.toLowerCase()}@okaxis`,
      displayName: id,
      bank: isExt ? 'OFF-DATASET-EXT' : 'ORG-SIM',
      inDataset: !isExt,
      accountAgeDays: hasComplaint ? 60 : 320,
      openingBalance: 5000,
      currentBalance: Math.max(
        1000,
        incoming.reduce((s, t) => s + t.amount, 0) -
          outgoing.reduce((s, t) => s + t.amount, 0) +
          5000
      ),
      registeredCity: 'Synthetic',
      claimedRole: incoming.some((t) => t.channel === 'UPI-Merchant')
        ? 'Small Merchant'
        : 'Unknown',
      groundTruth: 'unknown',
      scenarioTag: 'Synthesized from Uploaded Transfers',
      summaryContext: `Auto-profiled from ${incoming.length} incoming and ${outgoing.length} outgoing uploaded transfers.`,
      baseline: {
        avgDailyInflow: 1200,
        avgTicketSize: 1000,
        repeatPayerRatio: repeatRatio,
        businessHourRatio: 0.7,
        historicalActiveDays: hasComplaint ? 12 : 180,
        dormantDaysBeforeSpike: hasComplaint ? 30 : 0,
      },
      deviceIds: devList,
      ipAddresses: [],
    };
  });
}

export function getSampleOrganizerCSV(): string {
  return [
    'id,from,to,amount,timestamp,channel,is_complaint,device_id,note',
    'ORG-1,VICTIM-901,MULE-RING-1,45000,2026-12-02T10:05:00+05:30,UPI-P2P,true,DEV-ORG-99,Task scam deposit',
    'ORG-2,MULE-RING-1,MULE-RING-2,25000,2026-12-02T10:11:00+05:30,IMPS,true,DEV-ORG-99,Rapid split 1',
    'ORG-3,MULE-RING-1,MULE-RING-3,19000,2026-12-02T10:14:00+05:30,UPI-P2P,false,DEV-ORG-99,Rapid split 2',
    'ORG-4,MULE-RING-2,MULE-RING-3,18000,2026-12-02T10:22:00+05:30,IMPS,false,DEV-ORG-99,Ring hop',
    'ORG-5,MULE-RING-3,EXT-OFFDATASET,34000,2026-12-02T10:29:00+05:30,NEFT,false,DEV-ORG-99,External exit',
    'ORG-6,LOCAL-BUYER-1,HONEST-SHOP-1,650,2026-12-12T11:10:00+05:30,UPI-Merchant,false,DEV-SHOP-1,Grocery sale',
    'ORG-7,LOCAL-BUYER-1,HONEST-SHOP-1,480,2026-12-12T14:20:00+05:30,UPI-Merchant,false,DEV-SHOP-1,Grocery sale',
    'ORG-8,LOCAL-BUYER-2,HONEST-SHOP-1,920,2026-12-12T16:40:00+05:30,UPI-Merchant,false,DEV-SHOP-1,Grocery sale',
    'ORG-9,HONEST-SHOP-1,WHOLESALER-1,1800,2026-12-12T18:05:00+05:30,UPI-Merchant,false,DEV-SHOP-1,Restock',
  ].join('\n');
}
