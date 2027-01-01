import { AccountCaseAnalysis, TransactionEdge } from '../types/mulecourt';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function exportToGraphML(
  analyses: AccountCaseAnalysis[],
  transactions: TransactionEdge[]
): string {
  const nodesXml = analyses
    .map(
      (a) => `    <node id="${escapeXml(a.account.id)}">
      <data key="d_label">${escapeXml(a.account.displayName)}</data>
      <data key="d_verdict">${escapeXml(a.verdict)}</data>
      <data key="d_risk">${a.prosecutor.riskScore}</data>
      <data key="d_unexplained">${Math.round(a.defence.unexplainedShare * 100)}</data>
      <data key="d_indataset">${a.account.inDataset}</data>
    </node>`
    )
    .join('\n');

  const edgesXml = transactions
    .map(
      (tx) => `    <edge id="${escapeXml(tx.id)}" source="${escapeXml(
        tx.from
      )}" target="${escapeXml(tx.to)}">
      <data key="e_amount">${tx.amount}</data>
      <data key="e_timestamp">${escapeXml(tx.timestamp)}</data>
      <data key="e_complaint">${tx.isComplaintLinked}</data>
    </edge>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
  <key id="d_label" for="node" attr.name="label" attr.type="string"/>
  <key id="d_verdict" for="node" attr.name="verdict" attr.type="string"/>
  <key id="d_risk" for="node" attr.name="prosecutor_risk" attr.type="int"/>
  <key id="d_unexplained" for="node" attr.name="unexplained_pct" attr.type="int"/>
  <key id="d_indataset" for="node" attr.name="in_dataset" attr.type="boolean"/>
  <key id="e_amount" for="edge" attr.name="amount_inr" attr.type="double"/>
  <key id="e_timestamp" for="edge" attr.name="timestamp" attr.type="string"/>
  <key id="e_complaint" for="edge" attr.name="complaint_linked" attr.type="boolean"/>
  <graph id="MuleCourt_FZ2_Network" edgedefault="directed">
${nodesXml}
${edgesXml}
  </graph>
</graphml>`;
}

export function exportToGEXF(
  analyses: AccountCaseAnalysis[],
  transactions: TransactionEdge[]
): string {
  const nodesXml = analyses
    .map(
      (a) => `      <node id="${escapeXml(a.account.id)}" label="${escapeXml(
        a.account.displayName
      )}">
        <attvalues>
          <attvalue for="0" value="${escapeXml(a.verdict)}"/>
          <attvalue for="1" value="${a.prosecutor.riskScore}"/>
          <attvalue for="2" value="${Math.round(a.defence.unexplainedShare * 100)}"/>
        </attvalues>
      </node>`
    )
    .join('\n');

  const edgesXml = transactions
    .map(
      (tx) => `      <edge id="${escapeXml(tx.id)}" source="${escapeXml(
        tx.from
      )}" target="${escapeXml(tx.to)}" weight="${tx.amount}"/>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gexf xmlns="http://gexf.net/1.3" version="1.3">
  <meta lastmodifieddate="2026-12-16">
    <creator>MuleCourt FZ-2 Prototype</creator>
    <description>Synthetic transaction &amp; money-level defence graph</description>
  </meta>
  <graph mode="static" defaultedgetype="directed">
    <attributes class="node">
      <attribute id="0" title="verdict" type="string"/>
      <attribute id="1" title="prosecutor_risk" type="integer"/>
      <attribute id="2" title="unexplained_pct" type="integer"/>
    </attributes>
    <nodes>
${nodesXml}
    </nodes>
    <edges>
${edgesXml}
    </edges>
  </graph>
</gexf>`;
}

export function exportToJSON(
  analyses: AccountCaseAnalysis[],
  transactions: TransactionEdge[]
): string {
  return JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      disclaimer:
        'Synthetic FZ-2 demonstration graph. Outputs are risk indicators for human review, never proof of wrongdoing.',
      nodes: analyses.map((a) => ({
        id: a.account.id,
        handle: a.account.handle,
        displayName: a.account.displayName,
        verdict: a.verdict,
        prosecutorRisk: a.prosecutor.riskScore,
        unexplainedShare: Number(a.defence.unexplainedShare.toFixed(4)),
        defenceOutcome: a.defence.outcome,
        suggestedLienInr: a.traceRange?.suggestedLien ?? 0,
      })),
      edges: transactions,
    },
    null,
    2
  );
}
