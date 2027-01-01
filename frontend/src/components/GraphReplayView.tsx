import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  GitBranch,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Smartphone,
  Users,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { exportToGEXF, exportToGraphML, exportToJSON } from '../engine/exporters';
import { computeDynamicGraphLayout, PositionedNode } from '../engine/graphLayout';
import {
  AccountCaseAnalysis,
  DeviceNode,
  TransactionEdge,
} from '../types/mulecourt';
import { verdictBadgeClass } from './AlertQueueView';

interface GraphReplayViewProps {
  analyses: AccountCaseAnalysis[];
  transactions: TransactionEdge[];
  devices: DeviceNode[];
  selectedAccountId: string;
  onOpenCase: (accountId: string) => void;
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const GraphReplayView: React.FC<GraphReplayViewProps> = ({
  analyses,
  transactions,
  devices,
  selectedAccountId,
  onOpenCase,
}) => {
  const inDatasetAccounts = useMemo(
    () => analyses.filter((a) => a.account.inDataset),
    [analyses]
  );

  const [seedId, setSeedId] = useState<string>(() =>
    analyses.some((a) => a.account.id === selectedAccountId)
      ? selectedAccountId
      : inDatasetAccounts[0]?.account.id ?? ''
  );
  const [includeCounterparties, setIncludeCounterparties] = useState(false);
  const [showDevices, setShowDevices] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [focusedAccountId, setFocusedAccountId] = useState<string>(seedId);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [traceEdgeMode, setTraceEdgeMode] = useState<boolean>(false);

  // Sync seed if user switches dataset packs
  useEffect(() => {
    if (!analyses.some((a) => a.account.id === seedId)) {
      const fallback =
        analyses.find((a) => a.account.id === selectedAccountId)?.account.id ??
        inDatasetAccounts[0]?.account.id ??
        '';
      setSeedId(fallback);
      setFocusedAccountId(fallback);
      setSelectedEdgeId(null);
    }
  }, [analyses, inDatasetAccounts, seedId, selectedAccountId]);

  const layout = useMemo(
    () =>
      computeDynamicGraphLayout(
        seedId || inDatasetAccounts[0]?.account.id || '',
        analyses,
        transactions,
        devices,
        includeCounterparties,
        includeCounterparties ? 32 : 20
      ),
    [seedId, analyses, transactions, devices, includeCounterparties, inDatasetAccounts]
  );

  const [replayStep, setReplayStep] = useState<number>(layout.edges.length);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    setReplayStep(layout.edges.length);
    setIsPlaying(false);
  }, [layout.edges.length, seedId, includeCounterparties]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      setReplayStep((prev) => {
        if (prev >= layout.edges.length) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 850);
    return () => clearInterval(timer);
  }, [isPlaying, layout.edges.length]);

  const activeEdges = layout.edges.slice(0, replayStep);
  const latestEdge = replayStep > 0 ? layout.edges[replayStep - 1] : null;
  const selectedEdge =
    layout.edges.find((e) => e.id === selectedEdgeId) ?? latestEdge;

  // Transfer-first highlight set (upstream funding into A + downstream onward from B)
  const tracedEdgeIds = useMemo(() => {
    const ids = new Set<string>();
    if (!traceEdgeMode || !selectedEdge) return ids;
    ids.add(selectedEdge.id);
    layout.edges.forEach((e) => {
      if (e.to === selectedEdge.from) ids.add(e.id); // upstream funding into A
      if (e.from === selectedEdge.to) ids.add(e.id); // onward flow from B
    });
    return ids;
  }, [traceEdgeMode, selectedEdge, layout.edges]);

  const nodeMap = useMemo(
    () => new Map(layout.nodes.map((n) => [n.id, n])),
    [layout.nodes]
  );

  const focusedAnalysis = analyses.find((a) => a.account.id === focusedAccountId);

  const getNodeColors = (node: PositionedNode) => {
    if (node.kind === 'device') {
      return { fill: '#2e1065', stroke: '#a78bfa' };
    }
    if (node.kind === 'counterparty') {
      return { fill: '#0f172a', stroke: '#475569' };
    }
    if (node.kind === 'gap' || !node.inDataset) {
      return { fill: '#451a03', stroke: '#f59e0b' };
    }
    if (node.id === 'ACC-VICTIM-01' || node.id.startsWith('SIM-VICTIM-')) {
      return { fill: '#172554', stroke: '#60a5fa' };
    }
    switch (node.verdict) {
      case 'Urgent review':
        return { fill: '#4c0519', stroke: '#fb7185' };
      case 'Review':
        return { fill: '#451a03', stroke: '#fbbf24' };
      case 'Watch':
        return { fill: '#082f49', stroke: '#38bdf8' };
      default:
        return { fill: '#022c22', stroke: '#34d399' };
    }
  };

  return (
    <div className="space-y-5">
      {/* Controls & Seed Selector */}
      <div className="mc-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={seedId}
            aria-label="Center graph around account"
            onChange={(e) => {
              setSeedId(e.target.value);
              setFocusedAccountId(e.target.value);
              setSelectedEdgeId(null);
            }}
            className="bg-slate-950/90 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-slate-200 w-full sm:w-auto max-w-[230px]"
            title="Center graph around account"
          >
            {inDatasetAccounts.map((a) => (
              <option key={a.account.id} value={a.account.id}>
                Seed: {a.account.displayName}
              </option>
            ))}
          </select>

          <button
            onClick={() => {
              if (replayStep >= layout.edges.length) setReplayStep(1);
              setIsPlaying((p) => !p);
            }}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? 'Pause' : 'Play Flow'}
          </button>
          <button
            onClick={() => {
              setIsPlaying(false);
              setReplayStep((s) => Math.min(layout.edges.length, s + 1));
            }}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1 cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" /> Step
          </button>
          <button
            onClick={() => {
              setIsPlaying(false);
              setReplayStep(1);
            }}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> T=1
          </button>

          <button
            onClick={() => setIncludeCounterparties((v) => !v)}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border flex items-center gap-1.5 cursor-pointer ${
              includeCounterparties
                ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            {includeCounterparties ? 'Hide Fan-In/Out Peers' : 'Show Fan-In/Out Peers'}
          </button>

          <button
            onClick={() => setShowDevices((d) => !d)}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border flex items-center gap-1.5 cursor-pointer ${
              showDevices
                ? 'bg-violet-500/20 border-violet-500/50 text-violet-300'
                : 'bg-slate-950 border-slate-800 text-slate-400'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            Devices
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
            aria-label="Zoom out graph"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono text-slate-400 px-1 tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
            aria-label="Zoom in graph"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          <span className="text-xs text-slate-500 mx-1">|</span>

          <button
            onClick={() =>
              downloadFile(
                'mulecourt-fz2-network.graphml',
                exportToGraphML(analyses, transactions),
                'application/xml'
              )
            }
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono flex items-center gap-1"
          >
            <Download className="w-3 h-3" /> GraphML
          </button>
          <button
            onClick={() =>
              downloadFile(
                'mulecourt-fz2-network.gexf',
                exportToGEXF(analyses, transactions),
                'application/xml'
              )
            }
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono flex items-center gap-1"
          >
            <Download className="w-3 h-3" /> GEXF
          </button>
          <button
            onClick={() =>
              downloadFile(
                'mulecourt-fz2-network.json',
                exportToJSON(analyses, transactions),
                'application/json'
              )
            }
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono flex items-center gap-1"
          >
            <Download className="w-3 h-3" /> JSON
          </button>
        </div>
      </div>

      {/* Time Slider Bar */}
      <div className="mc-card rounded-2xl px-5 py-3.5 flex flex-wrap items-center gap-4">
        <span className="text-xs font-semibold text-slate-300 shrink-0 tabular-nums">
          Time-Slider ({replayStep}/{layout.edges.length} events):
        </span>
        <input
          type="range"
          min={0}
          max={layout.edges.length}
          value={replayStep}
          aria-label="Replay transfer timeline"
          onChange={(e) => {
            setIsPlaying(false);
            setReplayStep(Number(e.target.value));
          }}
          className="flex-1 min-w-[140px] mc-slider cursor-pointer"
        />
        <div className="text-xs font-mono text-emerald-300 shrink-0">
          {latestEdge
            ? `${latestEdge.id}: ${latestEdge.from} -> ${latestEdge.to} (Rs ${latestEdge.amount.toLocaleString(
                'en-IN'
              )})`
            : 'Initial state'}
        </div>
      </div>

      {/* Dynamic Graph Canvas + Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-5">
        <div className="xl:col-span-3 mc-card rounded-2xl p-3 overflow-auto">
          {/* Legend Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-2 text-[11px] text-slate-400 border-b border-slate-800/80 mb-2">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Urgent / Complaint
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" /> Review / Cross-Bank Gap
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" /> Cleared Look-Alike
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-violet-400" /> Shared Device
              </span>
            </div>
            <span>Click any node or transfer arrow to inspect &amp; trace A → B</span>
          </div>

          <svg
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            style={{ width: `${Math.round(zoom * 100)}%`, minWidth: '760px' }}
            className="h-auto select-none"
          >
            <defs>
              <marker id="arrow-normal" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
              </marker>
              <marker id="arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#fb7185" />
              </marker>
              <marker id="arrow-gap" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" />
              </marker>
            </defs>

            {/* Shared Device Links */}
            {showDevices &&
              layout.nodes
                .filter((n) => n.kind === 'device')
                .map((devNode) => {
                  const dev = devices.find((d) => d.id === devNode.id);
                  if (!dev) return null;
                  return (
                    <g key={`dev-links-${dev.id}`}>
                      {dev.linkedAccountIds.map((accId) => {
                        const target = nodeMap.get(accId);
                        if (!target) return null;
                        return (
                          <line
                            key={`${dev.id}-${accId}`}
                            x1={devNode.x}
                            y1={devNode.y}
                            x2={target.x}
                            y2={target.y}
                            stroke="#8b5cf6"
                            strokeWidth="1.5"
                            strokeDasharray="4 4"
                            opacity="0.7"
                          />
                        );
                      })}
                    </g>
                  );
                })}

            {/* Transaction Edges (clickable!) */}
            {activeEdges.map((edge, idx) => {
              const p1 = nodeMap.get(edge.from);
              const p2 = nodeMap.get(edge.to);
              if (!p1 || !p2) return null;

              const isLatest = idx === activeEdges.length - 1;
              const isSelected = edge.id === selectedEdge?.id;
              const isTraced = tracedEdgeIds.has(edge.id);

              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const dist = Math.hypot(dx, dy) || 1;
              const x1 = p1.x + (dx / dist) * 44;
              const y1 = p1.y + (dy / dist) * 22;
              const x2 = p2.x - (dx / dist) * 44;
              const y2 = p2.y - (dy / dist) * 22;

              // Curve back-edges slightly so cycles remain readable
              const isBackward = p2.x < p1.x;
              const midX = (p1.x + p2.x) / 2;
              const midY = (p1.y + p2.y) / 2 + (isBackward ? 42 : 0);

              const stroke = edge.crossBankGap
                ? '#f59e0b'
                : isSelected || isTraced || edge.isComplaintLinked || isLatest
                ? '#fb7185'
                : '#64748b';
              const marker = edge.crossBankGap
                ? 'url(#arrow-gap)'
                : isSelected || isTraced || edge.isComplaintLinked || isLatest
                ? 'url(#arrow-active)'
                : 'url(#arrow-normal)';

              return (
                <g
                  key={edge.id}
                  onClick={() => {
                    setSelectedEdgeId(edge.id);
                    if (analyses.some((a) => a.account.id === edge.to)) {
                      setFocusedAccountId(edge.to);
                    }
                  }}
                  className="cursor-pointer"
                >
                  {isBackward ? (
                    <path
                      d={`M ${x1} ${y1} Q ${midX} ${midY + 38} ${x2} ${y2}`}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={isSelected || isTraced ? 3.5 : 2}
                      markerEnd={marker}
                    />
                  ) : (
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={stroke}
                      strokeWidth={isSelected || isTraced || isLatest ? 3.2 : 1.9}
                      strokeDasharray={
                        edge.crossBankGap ? '6 4' : edge.inferred ? '2 4' : undefined
                      }
                      markerEnd={marker}
                    />
                  )}
                  <rect
                    x={midX - 28}
                    y={midY - 9}
                    width="56"
                    height="17"
                    rx="4"
                    fill="#020617"
                    stroke={isSelected || isTraced ? '#fb7185' : '#334155'}
                  />
                  <text
                    x={midX}
                    y={midY + 2.5}
                    textAnchor="middle"
                    fill={isSelected || isTraced ? '#fda4af' : '#cbd5e1'}
                    fontSize="9.5"
                    fontFamily="monospace"
                  >
                    ₹{edge.amount >= 1000 ? `${(edge.amount / 1000).toFixed(1).replace(/\.0$/, '')}k` : edge.amount}
                  </text>
                </g>
              );
            })}

            {/* Nodes */}
            {layout.nodes
              .filter((n) => showDevices || n.kind !== 'device')
              .map((node) => {
                const colors = getNodeColors(node);
                const isSelected = node.id === focusedAccountId;
                const w = node.kind === 'device' ? 116 : 136;
                const h = node.kind === 'device' ? 34 : 52;

                return (
                  <g
                    key={node.id}
                    onClick={() => {
                      if (node.kind === 'account') {
                        setFocusedAccountId(node.id);
                      }
                    }}
                    className={node.kind === 'account' ? 'cursor-pointer' : undefined}
                  >
                    <rect
                      x={node.x - w / 2}
                      y={node.y - h / 2}
                      width={w}
                      height={h}
                      rx={node.kind === 'device' ? 8 : 10}
                      fill={colors.fill}
                      stroke={isSelected ? '#ffffff' : colors.stroke}
                      strokeWidth={isSelected ? 2.4 : 1.5}
                      strokeDasharray={node.kind === 'gap' ? '5 3' : undefined}
                    />
                    <text
                      x={node.x}
                      y={node.kind === 'device' ? node.y - 2 : node.y - 8}
                      textAnchor="middle"
                      fill="#f8fafc"
                      fontSize={node.kind === 'device' ? '9.5' : '10.5'}
                      fontWeight="700"
                    >
                      {node.label.slice(0, 19)}
                    </text>
                    <text
                      x={node.x}
                      y={node.kind === 'device' ? node.y + 10 : node.y + 6}
                      textAnchor="middle"
                      fill="#cbd5e1"
                      fontSize="8.5"
                      fontFamily="monospace"
                    >
                      {node.sublabel.slice(0, 20)}
                    </text>
                    {node.kind !== 'device' && (
                      <text
                        x={node.x}
                        y={node.y + 19}
                        textAnchor="middle"
                        fill="#94a3b8"
                        fontSize="8.5"
                      >
                        {node.kind === 'gap'
                          ? 'CROSS-BANK GAP'
                          : node.kind === 'counterparty'
                          ? 'External Peer'
                          : `${node.verdict} · U=${node.uPct}%`}
                      </text>
                    )}
                  </g>
                );
              })}
          </svg>
        </div>

        {/* Right Inspector: Transfer A -> B + Node Details */}
        <div className="mc-card rounded-2xl p-4 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            {/* Selected Edge Transfer-First Inspector */}
            {selectedEdge && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-950/15 p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-rose-300 flex items-center gap-1">
                    <GitBranch className="w-3.5 h-3.5" />
                    Transfer {selectedEdge.id}
                  </span>
                  <span className="font-mono font-bold text-white">
                    Rs {selectedEdge.amount.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-slate-200">
                  {selectedEdge.from} → {selectedEdge.to}
                </div>
                <div className="text-[11px] text-slate-400">
                  {selectedEdge.channel} · {selectedEdge.note}
                  {selectedEdge.crossBankGap ? ' · CROSS-BANK DATA GAP' : ''}
                </div>
                <button
                  onClick={() => setTraceEdgeMode((v) => !v)}
                  className={`w-full py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    traceEdgeMode
                      ? 'bg-rose-600 text-white border-rose-400'
                      : 'bg-slate-900 hover:bg-slate-800 text-rose-200 border-rose-500/40'
                  }`}
                >
                  {traceEdgeMode
                    ? 'Tracing Upstream & Onward (Active)'
                    : 'Trace From This Transfer (A → B)'}
                </button>
              </div>
            )}

            {/* Focused Account Summary */}
            {focusedAnalysis && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-slate-400">
                    {focusedAnalysis.account.id}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${verdictBadgeClass(
                      focusedAnalysis.verdict
                    )}`}
                  >
                    {focusedAnalysis.verdict}
                  </span>
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">
                    {focusedAnalysis.account.displayName}
                  </h4>
                  <p className="text-[11px] font-mono text-slate-400">
                    {focusedAnalysis.account.handle}
                  </p>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {focusedAnalysis.account.summaryContext}
                </p>

                <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                  <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2">
                    <div className="text-[10px] text-slate-400">Prosecutor</div>
                    <div className="font-mono font-bold text-slate-100">
                      {focusedAnalysis.prosecutor.riskScore}/100
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2">
                    <div className="text-[10px] text-slate-400">Unexplained U</div>
                    <div className="font-mono font-bold text-slate-100">
                      {Math.round(focusedAnalysis.defence.unexplainedShare * 100)}%
                    </div>
                  </div>
                </div>

                {focusedAnalysis.traceRange && (
                  <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 p-3 text-xs space-y-1">
                    <div className="font-semibold text-sky-300">
                      Certain Traced Range
                    </div>
                    <div className="text-slate-200 font-mono">
                      Onward: Rs{' '}
                      {focusedAnalysis.traceRange.certainRangeOnward[0].toLocaleString(
                        'en-IN'
                      )}
                      –
                      {focusedAnalysis.traceRange.certainRangeOnward[1].toLocaleString(
                        'en-IN'
                      )}
                    </div>
                    <div className="text-emerald-300 font-mono">
                      Suggested Lien: Rs{' '}
                      {focusedAnalysis.traceRange.suggestedLien.toLocaleString(
                        'en-IN'
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {focusedAnalysis &&
            focusedAnalysis.account.inDataset &&
            focusedAnalysis.account.id !== 'ACC-VICTIM-01' && (
              <div className="space-y-2">
                <button
                  onClick={() => setSeedId(focusedAnalysis.account.id)}
                  className="w-full py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors cursor-pointer"
                >
                  Re-Center Graph on This Account
                </button>
                <button
                  onClick={() => onOpenCase(focusedAnalysis.account.id)}
                  className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Open Full Case Trial →
                </button>
              </div>
            )}
        </div>
      </div>
    </div>
  );
};
