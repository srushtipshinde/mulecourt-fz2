export type GroundTruthLabel =
  | 'mule'
  | 'legit'
  | 'mixed_hijacked'
  | 'innocent_recipient'
  | 'unknown';

export type ClaimedRole =
  | 'Small Merchant'
  | 'Chit-Fund Organiser'
  | 'Rent / PG Collector'
  | 'Salary / Vendor Payout'
  | 'Family / Hostel Pooling'
  | 'Marketplace / Freelancer'
  | 'Personal Savings'
  | 'Unknown';

export type DefenceOutcome =
  | 'Supported'
  | 'Partially supported'
  | 'Contradicted'
  | 'Insufficient evidence';

export type BenchVerdict = 'Clear' | 'Watch' | 'Review' | 'Urgent review';

export type LanguageCode = 'en' | 'hi' | 'mr';

export type ExpansionTriggerKind =
  | 'Rapid pass-through'
  | 'Velocity or splitting'
  | 'New beneficiary'
  | 'Historical deviation'
  | 'Known fraud association'
  | 'Shared infrastructure';

export type CorroborationKind =
  | 'gst_invoice'
  | 'chit_member_list'
  | 'rent_ledger'
  | 'payroll_register'
  | 'marketplace_settlement'
  | 'family_kyc_link'
  | 'victim_ncrp_complaint'
  | 'cross_bank_ip_record';

export interface AccountBaseline {
  avgDailyInflow: number;
  avgTicketSize: number;
  repeatPayerRatio: number; // 0..1
  businessHourRatio: number; // 0..1
  historicalActiveDays: number;
  dormantDaysBeforeSpike: number;
}

export interface AccountNode {
  id: string;
  handle: string;
  displayName: string;
  bank: string;
  inDataset: boolean;
  accountAgeDays: number;
  openingBalance: number;
  currentBalance: number;
  registeredCity: string;
  claimedRole: ClaimedRole;
  groundTruth: GroundTruthLabel;
  scenarioTag: string;
  summaryContext: string;
  baseline: AccountBaseline;
  deviceIds: string[];
  ipAddresses: string[];
}

export interface DeviceNode {
  id: string;
  label: string;
  os: string;
  firstSeenDaysAgo: number;
  linkedAccountIds: string[];
  note: string;
}

export interface SessionSignal {
  id: string;
  accountId: string;
  txId: string;
  ip: string;
  ipGeoCity: string;
  isVpnOrProxy: boolean;
  deviceId: string;
  gpsCity: string | null;
  sourceInstitution: string;
  timestamp: string;
  provenanceNote: string;
}

export interface TransactionEdge {
  id: string;
  from: string;
  to: string;
  amount: number;
  timestamp: string;
  channel: 'UPI-P2P' | 'UPI-Merchant' | 'IMPS' | 'NEFT';
  note: string;
  isComplaintLinked: boolean;
  complaintId?: string;
  corroborationId?: string;
  inferred?: boolean;
  crossBankGap?: boolean;
}

export interface CorroborationItem {
  id: string;
  accountId: string;
  kind: CorroborationKind;
  title: string;
  description: string;
  supportedAmount: number;
  currentlyVerified: boolean;
  contradictsClaim: boolean;
  provenance: string;
  timestamp: string;
}

export interface ShapReason {
  feature: string;
  impact: number;
  detail: string;
}

export interface ProsecutorResult {
  accountId: string;
  rulesFlagged: boolean;
  rulesTriggered: string[];
  mlScore: number; // 0..100
  riskScore: number; // 0..100 combined
  shapReasons: ShapReason[];
  expansionTriggers: ExpansionTriggerKind[];
}

export interface ProfileAxisCheck {
  axis: 'A / Behaviour' | 'B / Relationships' | 'C / Corroboration';
  passed: boolean;
  score: number; // 0..1
  detail: string;
}

export interface InnocentProfileResult {
  profile: Exclude<ClaimedRole, 'Personal Savings' | 'Unknown'>;
  fitScore: number; // 0..100
  explainedAmount: number;
  axisChecks: ProfileAxisCheck[];
  antiSpoofFailures: string[];
  whatBreaksIt: string;
}

export interface MoneyPoolBreakdown {
  poolLabel: string;
  amount: number;
  status: 'Supported' | 'Unexplained' | 'Contradicted';
  reason: string;
}

export interface DefenceResult {
  accountId: string;
  totalFlaggedValue: number;
  supportedFlaggedValue: number;
  unexplainedShare: number; // U = 1 - supported/total (0..1)
  outcome: DefenceOutcome;
  bestProfile: InnocentProfileResult | null;
  allProfiles: InnocentProfileResult[];
  antiSpoofWarnings: string[];
  moneyPools: MoneyPoolBreakdown[];
  complaintOverrideActive: boolean;
}

export interface AccountingView {
  method: 'First in, first out (FIFO)' | 'Pro-rata (proportional)' | 'Last in, first out (LIFO)';
  victimSentOnward: number;
  victimStillInAccount: number;
}

export interface AccountTraceRange {
  accountId: string;
  ownFundsBefore: number;
  victimFundsIn: number;
  totalOutflow: number;
  remainingBalance: number;
  views: AccountingView[];
  certainRangeOnward: [number, number];
  certainRangeInAccount: [number, number];
  suggestedLien: number;
  lienPolicyNote: string;
}

export interface RecursiveHop {
  step: number;
  direction: 'upstream' | 'downstream';
  txId: string;
  fromId: string;
  toId: string;
  amount: number;
  timestamp: string;
  trigger: ExpansionTriggerKind;
  confirmed: boolean;
  crossBankGap: boolean;
  gapReason?: string;
}

export interface RecursiveTraceResult {
  seedAccountId: string;
  seedTxId: string | null;
  maxDepthReached: number;
  hops: RecursiveHop[];
  dataGaps: string[];
  traceCoveragePct: number;
}

export interface OneQuestionResult {
  hasQuestion: boolean;
  questionText: string;
  targetCorroborationId: string | null;
  targetTitle: string;
  currentU: number;
  currentVerdict: BenchVerdict;
  ifTrueU: number;
  ifTrueVerdict: BenchVerdict;
  ifFalseU: number;
  ifFalseVerdict: BenchVerdict;
  leverageDeltaU: number;
}

export interface EvidenceLedgerEntry {
  id: string;
  category: 'Transaction Fact' | 'Network / Session Signal' | 'Corroboration' | 'Data Gap';
  title: string;
  whatItTells: string;
  whatItCannotProve: string;
  provenance: string;
  timestamp: string;
  status: 'Confirmed' | 'Supporting Signal' | 'Gap / Missing' | 'Contradiction';
}

export interface AccountCaseAnalysis {
  account: AccountNode;
  prosecutor: ProsecutorResult;
  defence: DefenceResult;
  traceRange: AccountTraceRange | null;
  recursiveTrace: RecursiveTraceResult;
  verdict: BenchVerdict;
  verdictReason: string;
  oneQuestion: OneQuestionResult;
  evidenceLedger: EvidenceLedgerEntry[];
  missingEvidenceList: string[];
}

export interface AppealAuditEntry {
  id: string;
  timestamp: string;
  accountId: string;
  corroborationId: string;
  action: 'VERIFIED' | 'REVOKED';
  beforeU: number;
  afterU: number;
  beforeVerdict: BenchVerdict;
  afterVerdict: BenchVerdict;
}

export interface FreezePlanItem {
  accountId: string;
  accountName: string;
  currentBalance: number;
  fullFreezeLockup: number;
  precisionLien: number;
  victimFundsCovered: number;
  fundsNotHeld: number;
  rationale: string;
}

export interface FreezePlanComparison {
  totalVictimAtRisk: number;
  hasEvaluationLabels: boolean;
  legacyFullFreezeTotalLocked: number;
  legacyInnocentLocked: number | null;
  precisionTotalLien: number;
  precisionVictimCovered: number;
  precisionFundsNotHeld: number;
  items: FreezePlanItem[];
}

export interface AblationModelMetrics {
  stageName: string;
  precision: number | null;
  recall: number | null;
  falseAlertRate: number | null;
  falseExplanationRate: number | null;
  falseExpansionRate: number | null;
  reviewWorkloadPct: number;
  avgAnalystChecks: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
}

export interface DatasetPack {
  id: string;
  name: string;
  description: string;
  accounts: AccountNode[];
  transactions: TransactionEdge[];
  devices: DeviceNode[];
  corroborations: CorroborationItem[];
  sessions: SessionSignal[];
  isTimeSplit: boolean;
  splitTimestamp?: string;
}

export type AnalystDisposition =
  | 'Pending Review'
  | 'Approve Clear'
  | 'Place Precision Lien'
  | 'Escalate to NCRP / LEA';

export interface InvestigatorDecision {
  accountId: string;
  disposition: AnalystDisposition;
  analystNote: string;
  decidedAt: string;
  reviewerName: string;
}

export interface DatasetBenchmarkReport {
  trainCount: number;
  testCount: number;
  labeledCount: number;
  splitTimestamp: string | null;
  processingLatencyMs: number;
  metrics: AblationModelMetrics[];
}

