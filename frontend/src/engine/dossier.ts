import {
  AccountCaseAnalysis,
  AppealAuditEntry,
  InvestigatorDecision,
} from '../types/mulecourt';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates a self-contained, printable HTML Case Dossier from computed facts,
 * Tri-Accounting bounds, Evidence Ledger, Appeal Audit Log, and Analyst Sign-off.
 */
export function generatePrintableCaseDossierHTML(
  analysis: AccountCaseAnalysis,
  decision: InvestigatorDecision | undefined,
  auditLog: AppealAuditEntry[]
): string {
  const { account, prosecutor, defence, traceRange, recursiveTrace, verdict, verdictReason, oneQuestion, evidenceLedger } =
    analysis;

  const acctAudit = auditLog.filter((a) => a.accountId === account.id);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>MuleCourt Case Dossier — ${esc(account.id)}</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0f172a; max-width: 920px; margin: 32px auto; padding: 0 20px; line-height: 1.5; }
    h1, h2, h3 { margin: 0 0 8px; }
    .banner { border: 1px solid #cbd5e1; background: #f8fafc; padding: 16px; border-radius: 10px; margin-bottom: 18px; }
    .pill { display: inline-block; padding: 4px 12px; border-radius: 999px; font-weight: 700; font-size: 13px; border: 1px solid #94a3b8; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 18px; }
    .card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
    th { background: #f1f5f9; }
    .warn { background: #fffbeb; border: 1px solid #fcd34d; padding: 12px; border-radius: 8px; font-size: 12px; margin-top: 18px; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom:14px;">
    <button onclick="window.print()" style="padding:8px 14px;background:#059669;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:600;">Print / Save as PDF</button>
  </div>
  <div class="banner">
    <div style="font-size:12px;color:#475569;text-transform:uppercase;letter-spacing:.06em;">MuleCourt FZ-2 · Investigator Case Dossier</div>
    <h1>${esc(account.displayName)} (${esc(account.id)})</h1>
    <div><strong>Handle:</strong> ${esc(account.handle)} · <strong>Bank:</strong> ${esc(account.bank)} · <strong>Claimed Role:</strong> ${esc(account.claimedRole)}</div>
    <div style="margin-top:8px;"><span class="pill">Bench Recommendation: ${esc(verdict)}</span> &nbsp; ${esc(verdictReason)}</div>
  </div>

  <div class="grid">
    <div class="card">
      <h3>1. Prosecutor Risk (${prosecutor.riskScore}/100)</h3>
      <p style="font-size:13px;">ML Score: ${prosecutor.mlScore}/100 | Rules Flagged: ${prosecutor.rulesFlagged ? 'Yes' : 'No'}</p>
      <ul style="font-size:13px;padding-left:18px;">
        ${prosecutor.rulesTriggered.map((r) => `<li>${esc(r)}</li>`).join('') || '<li>No threshold rules triggered.</li>'}
      </ul>
    </div>
    <div class="card">
      <h3>2. Money-Level Defence (U = ${Math.round(defence.unexplainedShare * 100)}%)</h3>
      <p style="font-size:13px;">Outcome: <strong>${esc(defence.outcome)}</strong><br/>
      Supported: Rs ${defence.supportedFlaggedValue.toLocaleString('en-IN')} / Total Under Review: Rs ${defence.totalFlaggedValue.toLocaleString('en-IN')}</p>
      <p style="font-size:12px;color:#475569;"><strong>One Question:</strong> ${esc(oneQuestion.questionText)}</p>
    </div>
  </div>

  <div class="card" style="margin-bottom:18px;">
    <h3>3. Tri-Accounting Certain Range &amp; Policy Lien</h3>
    ${
      traceRange
        ? `<p style="font-size:13px;">Own Before: Rs ${traceRange.ownFundsBefore.toLocaleString('en-IN')} | Victim In: Rs ${traceRange.victimFundsIn.toLocaleString('en-IN')} | Sent Onward: Rs ${traceRange.totalOutflow.toLocaleString('en-IN')} | Balance Left: Rs ${traceRange.remainingBalance.toLocaleString('en-IN')}</p>
           <table>
             <tr><th>View</th><th>Victim Sent Onward</th><th>Victim Still in Account</th></tr>
             ${traceRange.views.map((v) => `<tr><td>${esc(v.method)}</td><td>Rs ${v.victimSentOnward.toLocaleString('en-IN')}</td><td>Rs ${v.victimStillInAccount.toLocaleString('en-IN')}</td></tr>`).join('')}
             <tr><th>Certain Range</th><th>Rs ${traceRange.certainRangeOnward[0].toLocaleString('en-IN')} – ${traceRange.certainRangeOnward[1].toLocaleString('en-IN')}</th><th>Rs ${traceRange.certainRangeInAccount[0].toLocaleString('en-IN')} – ${traceRange.certainRangeInAccount[1].toLocaleString('en-IN')}</th></tr>
           </table>
           <p style="font-size:13px;margin-top:8px;"><strong>Recommended Lien:</strong> ${esc(traceRange.lienPolicyNote)}</p>`
        : '<p style="font-size:13px;">No victim-complaint funds traced to this account (Suggested Lien: Rs 0).</p>'
    }
  </div>

  <div class="card" style="margin-bottom:18px;">
    <h3>4. Bounded Recursive Hops (${recursiveTrace.hops.length}) &amp; Evidence Ledger (${evidenceLedger.length})</h3>
    <table>
      <tr><th>Category</th><th>Title</th><th>What It Tells Us</th><th>What It Cannot Prove</th></tr>
      ${evidenceLedger
        .map(
          (e) =>
            `<tr><td>${esc(e.category)}</td><td>${esc(e.title)}</td><td>${esc(e.whatItTells)}</td><td>${esc(e.whatItCannotProve)}</td></tr>`
        )
        .join('')}
    </table>
  </div>

  <div class="card">
    <h3>5. Human Investigator Disposition &amp; Audit Log</h3>
    <p style="font-size:13px;">
      <strong>Disposition:</strong> ${esc(decision?.disposition ?? 'Pending Review')} |
      <strong>Reviewer:</strong> ${esc(decision?.reviewerName || 'Unassigned')} |
      <strong>Timestamp:</strong> ${esc(decision?.decidedAt || '—')}<br/>
      <strong>Analyst Notes:</strong> ${esc(decision?.analystNote || 'No manual notes recorded.')}
    </p>
    ${
      acctAudit.length > 0
        ? `<ul style="font-size:12px;">${acctAudit
            .map(
              (a) =>
                `<li>[${esc(a.timestamp)}] ${a.action} ${esc(a.corroborationId)}: U ${Math.round(a.beforeU * 100)}% → ${Math.round(a.afterU * 100)}% (${esc(a.beforeVerdict)} → ${esc(a.afterVerdict)})</li>`
            )
            .join('')}</ul>`
        : ''
    }
  </div>

  <div class="warn">
    <strong>Safeguard &amp; Limitation Notice:</strong> Computed on a 100% synthetic dataset. Outputs are investigative risk indicators for human review, never proof of wrongdoing or legal advice. Cross-bank gaps mark where dataset visibility ends.
  </div>
</body>
</html>`;
}
