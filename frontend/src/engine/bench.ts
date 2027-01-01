import {
  AccountCaseAnalysis,
  AccountNode,
  BenchVerdict,
  CorroborationItem,
  DefenceResult,
  DeviceNode,
  EvidenceLedgerEntry,
  LanguageCode,
  OneQuestionResult,
  ProsecutorResult,
  SessionSignal,
  TransactionEdge,
} from '../types/mulecourt';
import { evaluateDefence } from './defence';
import { TrainedRiskModel } from './mlModel';
import { evaluateProsecutor } from './prosecutor';
import { runRecursiveTrace, traceAccountRange } from './tracer';

export function computeBenchVerdict(
  prosecutor: ProsecutorResult,
  defence: DefenceResult
): { verdict: BenchVerdict; reason: string } {
  const highRisk = prosecutor.riskScore >= 60 || prosecutor.rulesFlagged;
  const highUnexplained = defence.unexplainedShare >= 0.35;

  // Guard rail: direct NCRP complaint without verified sale proof always goes to Urgent review
  if (defence.complaintOverrideActive && defence.outcome !== 'Supported') {
    return {
      verdict: 'Urgent review',
      reason: `Direct NCRP victim complaint linkage with ${Math.round(
        defence.unexplainedShare * 100
      )}% unexplained value (${defence.outcome}). Human review required immediately.`,
    };
  }

  // Contradicted claims with high risk -> Urgent review
  if (defence.outcome === 'Contradicted' && prosecutor.riskScore >= 55) {
    return {
      verdict: 'Urgent review',
      reason: `Prosecutor risk ${prosecutor.riskScore}/100 and claimed profile is contradicted (${Math.round(
        defence.unexplainedShare * 100
      )}% unexplained).`,
    };
  }

  // High prosecutor risk + low unexplained share (e.g. Verified Kirana Store or Innocent Metro Electronics!)
  if (defence.outcome === 'Supported' && defence.unexplainedShare <= 0.05) {
    if (defence.complaintOverrideActive) {
      return {
        verdict: 'Watch',
        reason: `Transaction-level corroboration explains ${Math.round(
          (1 - defence.unexplainedShare) * 100
        )}% of value, but upstream complaint link remains retained for provenance watch.`,
      };
    }
    return {
      verdict: 'Clear',
      reason: `Money-level Defence explains 100% of flagged inflows via verified ${
        defence.bestProfile?.profile ?? 'honest'
      } records (U = 0%).`,
    };
  }

  // Mixed funds (e.g., Kavita Freelancer or Sharma PG): partially supported
  if (defence.outcome === 'Partially supported') {
    const unexplainedRs = Math.round(
      defence.totalFlaggedValue - defence.supportedFlaggedValue
    );
    return {
      verdict: highUnexplained || highRisk ? 'Review' : 'Watch',
      reason: `Mixed funds: Rs ${defence.supportedFlaggedValue.toLocaleString(
        'en-IN'
      )} is explained, while Rs ${unexplainedRs.toLocaleString(
        'en-IN'
      )} (${Math.round(defence.unexplainedShare * 100)}%) remains unresolved.`,
    };
  }

  // High risk + high unexplained (e.g., Priya Chit-Fund BEFORE member roster is verified, or Mule C1/C2/D1/E1)
  if (highRisk && highUnexplained) {
    const severeMuleSignal =
      prosecutor.riskScore >= 80 ||
      (prosecutor.riskScore >= 70 && defence.antiSpoofWarnings.length > 0);
    return {
      verdict: severeMuleSignal ? 'Urgent review' : 'Review',
      reason: `Prosecutor risk ${prosecutor.riskScore}/100 and ${Math.round(
        defence.unexplainedShare * 100
      )}% unexplained value (${defence.outcome}).`,
    };
  }

  if (highUnexplained) {
    return {
      verdict: 'Watch',
      reason: `${Math.round(
        defence.unexplainedShare * 100
      )}% of value lacks independent corroboration; monitor before action.`,
    };
  }

  return {
    verdict: 'Clear',
    reason: 'Low Prosecutor risk and consistent verified activity.',
  };
}

export function computeOneQuestion(
  account: AccountNode,
  transactions: TransactionEdge[],
  corroborations: CorroborationItem[],
  devices: DeviceNode[],
  prosecutor: ProsecutorResult,
  currentDefence: DefenceResult,
  currentVerdict: BenchVerdict
): OneQuestionResult {
  const candidates = corroborations.filter(
    (c) => c.accountId === account.id && !c.contradictsClaim
  );

  if (candidates.length === 0) {
    return {
      hasQuestion: false,
      questionText:
        'No missing corroboration toggle available — collect cross-bank records or GST/identity proof for manual review.',
      targetCorroborationId: null,
      targetTitle: 'None',
      currentU: currentDefence.unexplainedShare,
      currentVerdict,
      ifTrueU: currentDefence.unexplainedShare,
      ifTrueVerdict: currentVerdict,
      ifFalseU: currentDefence.unexplainedShare,
      ifFalseVerdict: currentVerdict,
      leverageDeltaU: 0,
    };
  }

  let best: OneQuestionResult | null = null;

  for (const cand of candidates) {
    // Simulate ifTrue
    const corrsTrue = corroborations.map((c) =>
      c.id === cand.id ? { ...c, currentlyVerified: true } : c
    );
    const defTrue = evaluateDefence(account, transactions, corrsTrue, devices);
    const verdTrue = computeBenchVerdict(prosecutor, defTrue).verdict;

    // Simulate ifFalse
    const corrsFalse = corroborations.map((c) =>
      c.id === cand.id ? { ...c, currentlyVerified: false } : c
    );
    const defFalse = evaluateDefence(account, transactions, corrsFalse, devices);
    const verdFalse = computeBenchVerdict(prosecutor, defFalse).verdict;

    const deltaU = Math.abs(defFalse.unexplainedShare - defTrue.unexplainedShare);
    const flipsVerdict = verdTrue !== verdFalse;
    const score = deltaU + (flipsVerdict ? 0.5 : 0) + (!cand.currentlyVerified ? 0.25 : 0);

    const candidateResult: OneQuestionResult & { _rank: number } = {
      hasQuestion: deltaU > 0.01 || flipsVerdict,
      questionText: !cand.currentlyVerified
        ? `Verify "${cand.title}": if confirmed, unexplained share U drops from ${Math.round(
            currentDefence.unexplainedShare * 100
          )}% to ${Math.round(defTrue.unexplainedShare * 100)}% and verdict moves from "${currentVerdict}" to "${verdTrue}".`
        : `Audit sensitivity on "${cand.title}": if this record fails verification, unexplained share U rises from ${Math.round(
            currentDefence.unexplainedShare * 100
          )}% to ${Math.round(defFalse.unexplainedShare * 100)}% (${verdFalse}).`,
      targetCorroborationId: cand.id,
      targetTitle: cand.title,
      currentU: currentDefence.unexplainedShare,
      currentVerdict,
      ifTrueU: defTrue.unexplainedShare,
      ifTrueVerdict: verdTrue,
      ifFalseU: defFalse.unexplainedShare,
      ifFalseVerdict: verdFalse,
      leverageDeltaU: deltaU,
      _rank: score,
    };

    if (!best || score > (best as OneQuestionResult & { _rank: number })._rank) {
      best = candidateResult;
    }
  }

  if (!best) {
    return {
      hasQuestion: false,
      questionText: 'No decisive single check identified.',
      targetCorroborationId: null,
      targetTitle: 'None',
      currentU: currentDefence.unexplainedShare,
      currentVerdict,
      ifTrueU: currentDefence.unexplainedShare,
      ifTrueVerdict: currentVerdict,
      ifFalseU: currentDefence.unexplainedShare,
      ifFalseVerdict: currentVerdict,
      leverageDeltaU: 0,
    };
  }

  // Strip internal _rank
  const {
    hasQuestion,
    questionText,
    targetCorroborationId,
    targetTitle,
    currentU,
    currentVerdict: cv,
    ifTrueU,
    ifTrueVerdict,
    ifFalseU,
    ifFalseVerdict,
    leverageDeltaU,
  } = best;

  return {
    hasQuestion,
    questionText,
    targetCorroborationId,
    targetTitle,
    currentU,
    currentVerdict: cv,
    ifTrueU,
    ifTrueVerdict,
    ifFalseU,
    ifFalseVerdict,
    leverageDeltaU,
  };
}

export function buildEvidenceLedger(
  account: AccountNode,
  transactions: TransactionEdge[],
  corroborations: CorroborationItem[],
  sessions: SessionSignal[],
  recursiveGaps: string[]
): EvidenceLedgerEntry[] {
  const entries: EvidenceLedgerEntry[] = [];

  // 1. Transaction facts
  const relatedTx = transactions
    .filter((t) => t.from === account.id || t.to === account.id)
    .slice(0, 6);
  for (const tx of relatedTx) {
    entries.push({
      id: `LEDGER-TX-${tx.id}`,
      category: 'Transaction Fact',
      title: `${tx.id}: ${tx.from} -> ${tx.to} (Rs ${tx.amount.toLocaleString('en-IN')})`,
      whatItTells: `Confirmed ${tx.channel} transfer (${tx.note})${
        tx.isComplaintLinked ? ` linked to complaint ${tx.complaintId}` : ''
      }.`,
      whatItCannotProve:
        'A credit or debit record alone does not prove whether the counterparty or recipient knew of any fraud.',
      provenance: `${account.bank} Transaction Ledger (SIM)`,
      timestamp: tx.timestamp,
      status: tx.isComplaintLinked ? 'Contradiction' : 'Confirmed',
    });
  }

  // 2. Network & Location Intelligence (keeping facts & boundaries separated!)
  const acctSessions = sessions.filter((s) => s.accountId === account.id);
  for (const ses of acctSessions) {
    entries.push({
      id: `LEDGER-SES-${ses.id}`,
      category: 'Network / Session Signal',
      title: `Session IP ${ses.ip} (${ses.ipGeoCity}) on Device ${ses.deviceId}`,
      whatItTells: `${ses.provenanceNote} Approximate endpoint: ${ses.ipGeoCity}; GPS: ${
        ses.gpsCity ?? 'Unavailable'
      }.`,
      whatItCannotProve:
        'Cannot prove who physically held the phone, intent, or exact street location (VPN/carrier NAT/shared devices can overlap).',
      provenance: ses.sourceInstitution,
      timestamp: ses.timestamp,
      status: 'Supporting Signal',
    });
  }

  // 3. Corroboration records
  const acctCorrs = corroborations.filter((c) => c.accountId === account.id);
  for (const corr of acctCorrs) {
    entries.push({
      id: `LEDGER-CORR-${corr.id}`,
      category: 'Corroboration',
      title: corr.title,
      whatItTells: corr.description,
      whatItCannotProve: corr.currentlyVerified
        ? 'Supports consistency with the claimed honest story; does not clear unrelated unexplained transactions.'
        : 'Currently unverified — cannot reduce unexplained share U until checked.',
      provenance: corr.provenance,
      timestamp: corr.timestamp,
      status: corr.contradictsClaim
        ? 'Contradiction'
        : corr.currentlyVerified
        ? 'Confirmed'
        : 'Gap / Missing',
    });
  }

  // 4. Cross-bank data gaps
  for (let i = 0; i < recursiveGaps.length; i++) {
    entries.push({
      id: `LEDGER-GAP-${i}`,
      category: 'Data Gap',
      title: 'Cross-Bank Visibility Boundary',
      whatItTells: recursiveGaps[i],
      whatItCannotProve:
        'Absence of cross-bank records is NOT proof that funds stopped moving or remained legitimate.',
      provenance: 'Dataset Boundary Guard',
      timestamp: '2026-12-15T12:00:00+05:30',
      status: 'Gap / Missing',
    });
  }

  return entries;
}

export function analyzeAccountCase(
  account: AccountNode,
  accounts: AccountNode[],
  transactions: TransactionEdge[],
  corroborations: CorroborationItem[],
  devices: DeviceNode[],
  sessions: SessionSignal[],
  trainedModel?: TrainedRiskModel
): AccountCaseAnalysis {
  const prosecutor = evaluateProsecutor(
    account,
    transactions,
    devices,
    sessions,
    trainedModel
  );
  const defence = evaluateDefence(account, transactions, corroborations, devices);
  const traceRange = traceAccountRange(account, accounts, transactions);
  const recursiveTrace = runRecursiveTrace(
    account.id,
    accounts,
    transactions,
    devices
  );
  const { verdict, reason } = computeBenchVerdict(prosecutor, defence);
  const oneQuestion = computeOneQuestion(
    account,
    transactions,
    corroborations,
    devices,
    prosecutor,
    defence,
    verdict
  );
  const evidenceLedger = buildEvidenceLedger(
    account,
    transactions,
    corroborations,
    sessions,
    recursiveTrace.dataGaps
  );

  const missingEvidenceList: string[] = [];
  for (const c of corroborations.filter(
    (x) => x.accountId === account.id && !x.currentlyVerified && !x.contradictsClaim
  )) {
    missingEvidenceList.push(`Verify ${c.title} (${c.provenance})`);
  }
  for (const gap of recursiveTrace.dataGaps) {
    missingEvidenceList.push(gap);
  }
  if (missingEvidenceList.length === 0 && defence.unexplainedShare > 0.05) {
    missingEvidenceList.push(
      'Obtain sender/recipient invoice, delivery proof, or cross-bank session provenance for unexplained inflows.'
    );
  }

  return {
    account,
    prosecutor,
    defence,
    traceRange,
    recursiveTrace,
    verdict,
    verdictReason: reason,
    oneQuestion,
    evidenceLedger,
    missingEvidenceList,
  };
}

export function generateCaseSummary(
  analysis: AccountCaseAnalysis,
  lang: LanguageCode
): string {
  const { account, prosecutor, defence, traceRange, verdict, oneQuestion } = analysis;
  const totalRs = `Rs ${defence.totalFlaggedValue.toLocaleString('en-IN')}`;
  const supRs = `Rs ${defence.supportedFlaggedValue.toLocaleString('en-IN')}`;
  const uPct = `${Math.round(defence.unexplainedShare * 100)}%`;
  const rangeStr = traceRange
    ? `Rs ${traceRange.certainRangeOnward[0].toLocaleString(
        'en-IN'
      )}-${traceRange.certainRangeOnward[1].toLocaleString(
        'en-IN'
      )} onward; Rs ${traceRange.certainRangeInAccount[0].toLocaleString(
        'en-IN'
      )}-${traceRange.certainRangeInAccount[1].toLocaleString(
        'en-IN'
      )} in account (suggested lien: Rs ${traceRange.suggestedLien.toLocaleString(
        'en-IN'
      )})`
    : 'No victim-complaint funds traced to this account';

  if (lang === 'hi') {
    return [
      `खाता: ${account.displayName} (${account.handle}) | बैंक: ${account.bank}`,
      `निर्णय (संकेतक मात्र): ${verdict} | अभियोजन जोखिम स्कोर: ${prosecutor.riskScore}/100`,
      `धन-स्तरीय जाँच: कुल समीक्षा राशि ${totalRs}, प्रमाणित राशि ${supRs}, अस्पष्ट हिस्सा (U) = ${uPct} (${defence.outcome})।`,
      `अग्रिम ट्रेस सीमा: ${rangeStr}।`,
      oneQuestion.hasQuestion
        ? `मुख्य एक-प्रश्न जाँच: ${oneQuestion.targetTitle} की पुष्टि होने पर अस्पष्ट हिस्सा ${Math.round(
            oneQuestion.ifTrueU * 100
          )}% (${oneQuestion.ifTrueVerdict}) हो सकता है।`
        : `अधूरे साक्ष्य: ${analysis.missingEvidenceList[0] ?? 'कोई लंबित दस्तावेज़ नहीं'}।`,
      `अस्वीकरण: ये निष्कर्ष केवल मानव समीक्षा हेतु जोखिम संकेतक हैं, किसी खाताधारक के दोष का प्रमाण नहीं।`,
    ].join('\n');
  }

  if (lang === 'mr') {
    return [
      `खाते: ${account.displayName} (${account.handle}) | बँक: ${account.bank}`,
      `शिफारस (फक्त सूचक): ${verdict} | प्रॉसिक्युटर जोखीम गुण: ${prosecutor.riskScore}/100`,
      `पैसा-स्तरीय तपासणी: एकूण रक्कम ${totalRs}, पुराव्यासह स्पष्ट रक्कम ${supRs}, अस्पष्ट भाग (U) = ${uPct} (${defence.outcome}).`,
      `निधी ट्रेस मर्यादा: ${rangeStr}.`,
      oneQuestion.hasQuestion
        ? `महत्त्वाचा एक प्रश्न: ${oneQuestion.targetTitle} तपासल्यास अस्पष्ट भाग ${Math.round(
            oneQuestion.ifTrueU * 100
          )}% (${oneQuestion.ifTrueVerdict}) होऊ शकतो.`
        : `उपलब्ध नसलेले पुरावे: ${analysis.missingEvidenceList[0] ?? 'कोणताही प्रलंबित दस्तऐवज नाही'}.`,
      `सूचना: हे आउटपुट केवळ मानवी समीक्षेसाठी जोखीम निर्देशक आहेत; दोष सिद्ध करण्याचा पुरावा नाहीत.`,
    ].join('\n');
  }

  return [
    `ACCOUNT: ${account.displayName} (${account.handle}) | Bank: ${account.bank} | Claimed Role: ${account.claimedRole}`,
    `BENCH RECOMMENDATION: ${verdict} | Prosecutor Risk: ${prosecutor.riskScore}/100 (ML: ${prosecutor.mlScore}/100)`,
    `MONEY-LEVEL DEFENCE: Total reviewed ${totalRs} | Supported ${supRs} | Unexplained Share (U) = ${uPct} (${defence.outcome})`,
    `CERTAIN TRACED RANGE: ${rangeStr}`,
    oneQuestion.hasQuestion
      ? `THE "ONE QUESTION": ${oneQuestion.questionText}`
      : `MISSING EVIDENCE: ${analysis.missingEvidenceList[0] ?? 'None pending.'}`,
    `SAFEGUARD NOTICE: Computed purely from transaction & corroboration records. Outputs are risk indicators for human review, never proof of wrongdoing.`,
  ].join('\n');
}
