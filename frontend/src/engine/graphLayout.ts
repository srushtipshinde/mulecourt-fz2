import {
  AccountCaseAnalysis,
  DeviceNode,
  TransactionEdge,
} from '../types/mulecourt';

export interface PositionedNode {
  id: string;
  label: string;
  sublabel: string;
  kind: 'account' | 'counterparty' | 'device' | 'gap';
  x: number;
  y: number;
  verdict?: string;
  uPct?: number;
  inDataset?: boolean;
}

export interface GraphLayoutResult {
  nodes: PositionedNode[];
  edges: TransactionEdge[];
  width: number;
  height: number;
}

/**
 * Dynamically lays out ANY transaction subgraph (fixed demo pack, 180-account
 * scale pack, or uploaded organizer CSV/JSON) around a seed account or core trail.
 */
export function computeDynamicGraphLayout(
  seedAccountId: string,
  analyses: AccountCaseAnalysis[],
  transactions: TransactionEdge[],
  devices: DeviceNode[],
  includeCounterparties: boolean,
  maxNodes = 26
): GraphLayoutResult {
  const analysisMap = new Map(analyses.map((a) => [a.account.id, a]));
  const selectedIds = new Set<string>();

  // BFS up to 3 hops out from seedAccountId to gather connected component
  const queue: Array<{ id: string; depth: number }> = [{ id: seedAccountId, depth: 0 }];
  selectedIds.add(seedAccountId);

  while (queue.length > 0 && selectedIds.size < maxNodes) {
    const { id, depth } = queue.shift()!;
    if (depth >= 3) continue;

    const adjTx = transactions.filter((t) => t.from === id || t.to === id);
    for (const tx of adjTx) {
      if (selectedIds.size >= maxNodes) break;
      const peer = tx.from === id ? tx.to : tx.from;
      const isKnownAcct = analysisMap.has(peer);
      if (!includeCounterparties && !isKnownAcct) continue;
      if (!selectedIds.has(peer)) {
        selectedIds.add(peer);
        if (isKnownAcct || depth < 1) {
          queue.push({ id: peer, depth: depth + 1 });
        }
      }
    }
  }

  // Also include any complaint-linked core nodes if seed was isolated
  if (selectedIds.size < 4) {
    for (const tx of transactions.slice(0, 12)) {
      if (selectedIds.size >= maxNodes) break;
      selectedIds.add(tx.from);
      selectedIds.add(tx.to);
    }
  }

  const subEdges = transactions
    .filter((t) => selectedIds.has(t.from) && selectedIds.has(t.to))
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  // Assign topological column (layer) using longest-path / BFS from zero-indegree sources
  const inDeg = new Map<string, number>();
  selectedIds.forEach((id) => inDeg.set(id, 0));
  subEdges.forEach((e) => {
    if (e.from !== e.to) inDeg.set(e.to, (inDeg.get(e.to) ?? 0) + 1);
  });

  const colMap = new Map<string, number>();
  const layerQueue: string[] = [];
  selectedIds.forEach((id) => {
    if ((inDeg.get(id) ?? 0) === 0) {
      colMap.set(id, 0);
      layerQueue.push(id);
    }
  });
  if (layerQueue.length === 0) {
    const first = Array.from(selectedIds)[0];
    colMap.set(first, 0);
    layerQueue.push(first);
  }

  const visitedForLayer = new Set<string>(layerQueue);
  while (layerQueue.length > 0) {
    const u = layerQueue.shift()!;
    const uCol = colMap.get(u) ?? 0;
    for (const e of subEdges) {
      if (e.from === u && !visitedForLayer.has(e.to)) {
        visitedForLayer.add(e.to);
        colMap.set(e.to, Math.min(5, uCol + 1));
        layerQueue.push(e.to);
      }
    }
  }
  selectedIds.forEach((id) => {
    if (!colMap.has(id)) colMap.set(id, 1);
    const analysis = analysisMap.get(id);
    if (analysis && !analysis.account.inDataset) {
      const maxCol = Math.max(2, ...Array.from(colMap.values()));
      colMap.set(id, maxCol);
    }
  });

  // Group nodes by column and compute crisp coordinates
  const byCol = new Map<number, string[]>();
  colMap.forEach((col, id) => {
    if (!byCol.has(col)) byCol.set(col, []);
    byCol.get(col)!.push(id);
  });

  const colKeys = Array.from(byCol.keys()).sort((a, b) => a - b);
  const colSpacing = 220;
  const rowSpacing = 88;
  const maxRows = Math.max(1, ...Array.from(byCol.values()).map((arr) => arr.length));
  const width = Math.max(960, 180 + colKeys.length * colSpacing);
  const height = Math.max(480, 160 + maxRows * rowSpacing);

  const nodes: PositionedNode[] = [];
  colKeys.forEach((col, cIdx) => {
    const ids = byCol.get(col)!;
    const totalColH = (ids.length - 1) * rowSpacing;
    const startY = (height + 40) / 2 - totalColH / 2;
    const x = 110 + cIdx * colSpacing;

    ids.forEach((id, rIdx) => {
      const y = startY + rIdx * rowSpacing;
      const a = analysisMap.get(id);
      if (a) {
        nodes.push({
          id,
          label: a.account.displayName,
          sublabel: a.account.id,
          kind: !a.account.inDataset ? 'gap' : 'account',
          x,
          y,
          verdict: a.verdict,
          uPct: Math.round(a.defence.unexplainedShare * 100),
          inDataset: a.account.inDataset,
        });
      } else {
        nodes.push({
          id,
          label: id,
          sublabel: 'Counterparty',
          kind: 'counterparty',
          x,
          y,
        });
      }
    });
  });

  // Position shared devices near the centroid of their visible linked accounts
  const nodePosMap = new Map(nodes.map((n) => [n.id, n]));
  devices.forEach((dev) => {
    const linkedVisible = dev.linkedAccountIds.filter((id) => nodePosMap.has(id));
    if (linkedVisible.length >= 2 || (linkedVisible.length === 1 && dev.linkedAccountIds.length > 1)) {
      const avgX =
        linkedVisible.reduce((s, id) => s + nodePosMap.get(id)!.x, 0) /
        linkedVisible.length;
      const minY = Math.min(...linkedVisible.map((id) => nodePosMap.get(id)!.y));
      nodes.push({
        id: dev.id,
        label: dev.id,
        sublabel: `${dev.linkedAccountIds.length} shared accts`,
        kind: 'device',
        x: avgX,
        y: Math.max(46, minY - 68),
      });
    }
  });

  return { nodes, edges: subEdges, width, height };
}
