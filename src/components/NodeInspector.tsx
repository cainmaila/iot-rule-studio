import React, { useState } from 'react';
import { Copy, Maximize2, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import {
  DEFAULT_FIVE_BAND_THRESHOLDS,
  DEFAULT_FIVE_BAND_ZONES,
} from '../data/presets';
import {
  formatFormulaSummary,
  getFormulaSlotAlias,
  getZoneRangeLabel,
  OPERATOR_LABELS,
  sanitizeTagVariableName,
} from '../engine/evaluator';
import {
  AlertNodeConfig,
  AlertSeverity,
  AlertWatchMode,
  FlowEdge,
  FlowNode,
  FormulaMode,
  FormulaNodeConfig,
  LogicCombinator,
  MultiInputAggregation,
  NodeRuntimeState,
  PointNodeConfig,
  PointSignalType,
  RuleCompareTarget,
  RuleOperator,
  ThresholdZone,
  ThresholdZoneColor,
  WaveformMode,
} from '../types/flow';
import { ThresholdBandChart } from './ThresholdBandChart';

interface NodeInspectorProps {
  selectedNode: FlowNode | null;
  selectedEdge: FlowEdge | null;
  nodes: FlowNode[];
  edges: FlowEdge[];
  nodeStates: Record<string, NodeRuntimeState>;
  onUpdateNode: (nodeId: string, updater: (node: FlowNode) => FlowNode) => void;
  onDeleteNode: (nodeId: string) => void;
  onDuplicateNode: (nodeId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
  onConnectNodes?: (sourceId: string, sourcePort: string, targetId: string) => void;
  onCreateOutputPointForFormula?: (formulaNodeId: string) => void;
  onAcknowledgeAlertFsm?: (nodeId: string) => void;
}

const ALERT_CHANNELS = ['系統看板', 'Email', 'LINE Notify', 'Webhook', 'MQTT'];

const ZONE_COLOR_OPTIONS: { id: ThresholdZoneColor; label: string }[] = [
  { id: 'critical', label: '嚴重紅' },
  { id: 'warning', label: '警告橘' },
  { id: 'normal', label: '正常綠' },
  { id: 'info', label: '注意藍' },
  { id: 'neutral', label: '中性灰' },
];

const FORMULA_EXAMPLES = [
  { label: '兩點差值', expr: 'abs(a - b)' },
  { label: '多點平均', expr: 'avg(a, b)' },
  { label: '多點總和', expr: 'sum(a, b)' },
  { label: '取最大值', expr: 'max(a, b)' },
  { label: '雙點聯鎖', expr: 'a >= 20 && b == 1 ? 1 : 0' },
  { label: '線性縮放', expr: 'a * 1.15 + 2' },
];

export const NodeInspector: React.FC<NodeInspectorProps> = ({
  selectedNode,
  selectedEdge,
  nodes,
  edges,
  nodeStates,
  onUpdateNode,
  onDeleteNode,
  onDuplicateNode,
  onDeleteEdge,
  onConnectNodes,
  onCreateOutputPointForFormula,
  onAcknowledgeAlertFsm,
}) => {
  const [addLineMode, setAddLineMode] = useState(false);
  const [expandedChartOpen, setExpandedChartOpen] = useState(false);

  if (selectedEdge) {
    const src = nodes.find((n) => n.id === selectedEdge.sourceId);
    const tgt = nodes.find((n) => n.id === selectedEdge.targetId);
    let portLabel = selectedEdge.sourcePort;
    if (selectedEdge.sourcePort === 'true') portLabel = '符合條件 (True)';
    else if (selectedEdge.sourcePort === 'false') portLabel = '未符合 (False)';
    else if (selectedEdge.sourcePort === 'out' || selectedEdge.sourcePort === 'state') {
      portLabel = src?.type === 'formula' ? '虛擬點位 / 公式輸出' : '訊號輸出';
    }

    return (
      <aside className="w-[360px] shrink-0 bg-white border-l border-slate-200 p-5 flex flex-col justify-between overflow-y-auto">
        <div className="space-y-4">
          <div className="pb-3 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">連線屬性</h2>
            <p className="text-xs text-slate-500 mt-1">檢視或移除節點之間的訊號傳遞路徑。</p>
          </div>
          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <div className="text-slate-500">來源節點</div>
              <div className="font-semibold text-slate-900">{src?.label || selectedEdge.sourceId}</div>
              <div className="text-slate-500">連接埠：{portLabel}</div>
            </div>
            <div className="space-y-1 pt-2 border-t border-slate-100">
              <div className="text-slate-500">目標節點</div>
              <div className="font-semibold text-slate-900">{tgt?.label || selectedEdge.targetId}</div>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onDeleteEdge(selectedEdge.id)}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>移除此連線</span>
        </button>
      </aside>
    );
  }

  if (!selectedNode) {
    return (
      <aside className="w-[360px] shrink-0 bg-white border-l border-slate-200 p-5 flex flex-col justify-between overflow-y-auto">
        <div className="space-y-4">
          <div className="pb-3 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">點位、公式與 Alert 編輯器</h2>
            <p className="text-xs text-slate-500 mt-1">
              點選畫布上的節點即可設定 AI / DI / VP / AO / DO 點位、定義圖表閥值與數學公式，或配置 Alert 狀態機。
            </p>
          </div>

          <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
            <div className="font-semibold text-slate-800">統一流程架構</div>
            <p>
              輸入與輸出皆為「點位 (Point)」概念：點位經過公式運算後產生新的點位定義，新點位可再接往下一道公式無限串接；Alert 則專門監視目標點位的狀態變化。
            </p>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 text-xs text-slate-400">
          按 Delete / Backspace 可快速刪除選取中的節點或連線。
        </div>
      </aside>
    );
  }

  const runtime = nodeStates[selectedNode.id];
  const incomingEdges = edges.filter((e) => e.targetId === selectedNode.id);
  const outgoingEdges = edges.filter((e) => e.sourceId === selectedNode.id);
  const incomingCount = incomingEdges.length;

  const upstreamNames = incomingEdges
    .map((e) => nodes.find((n) => n.id === e.sourceId)?.label)
    .filter((v): v is string => Boolean(v));
  const downstreamNames = outgoingEdges
    .map((e) => nodes.find((n) => n.id === e.targetId)?.label)
    .filter((v): v is string => Boolean(v));

  const updateConfig = <T extends FlowNode['config']>(patch: Partial<T>) => {
    onUpdateNode(selectedNode.id, (n) => ({
      ...n,
      config: { ...(n.config as T), ...patch },
    }));
  };

  // Helpers for Formula 'bands' manipulation
  const handleAddThresholdLine = (cfg: FormulaNodeConfig, rawValue?: number) => {
    const sorted = [...cfg.thresholds].sort((a, b) => b - a);
    const minVal = cfg.chartMin;
    const maxVal = cfg.chartMax > cfg.chartMin ? cfg.chartMax : cfg.chartMin + 100;
    const val =
      rawValue !== undefined
        ? Number(Math.max(minVal + 0.5, Math.min(maxVal - 0.5, rawValue)).toFixed(1))
        : Number(((minVal + maxVal) / 2).toFixed(1));

    if (sorted.some((t) => Math.abs(t - val) < 0.2)) return;

    let insertIdx = sorted.findIndex((t) => val > t);
    if (insertIdx === -1) insertIdx = sorted.length;

    const nextThresholds = [...sorted];
    nextThresholds.splice(insertIdx, 0, val);

    const newZone: ThresholdZone = {
      id: `zone-${Date.now().toString(36).slice(-4)}-${Math.random().toString(36).slice(2, 5)}`,
      name: `狀態_${nextThresholds.length + 1}`,
      code: nextThresholds.length + 1,
      color: 'info',
    };
    const nextZones = [...cfg.zones];
    nextZones.splice(insertIdx + 1, 0, newZone);

    updateConfig<FormulaNodeConfig>({
      thresholds: nextThresholds,
      zones: nextZones,
    });
    setAddLineMode(false);
  };

  const handleRemoveThresholdLine = (cfg: FormulaNodeConfig, lineIdx: number) => {
    if (cfg.thresholds.length <= 1) return;
    const sorted = [...cfg.thresholds].sort((a, b) => b - a);
    const nextThresholds = sorted.filter((_, idx) => idx !== lineIdx);
    const nextZones = cfg.zones.filter((_, idx) => idx !== lineIdx + 1);
    updateConfig<FormulaNodeConfig>({
      thresholds: nextThresholds,
      zones: nextZones,
    });
  };

  const handleResetFiveBands = () => {
    updateConfig<FormulaNodeConfig>({
      thresholds: [...DEFAULT_FIVE_BAND_THRESHOLDS],
      zones: DEFAULT_FIVE_BAND_ZONES.map((z) => ({ ...z })),
      chartMin: 0,
      chartMax: 100,
    });
  };

  return (
    <>
      <aside className="w-[360px] shrink-0 bg-white border-l border-slate-200 flex flex-col overflow-hidden">
        <div className="p-5 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">節點屬性設定</h2>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {runtime?.statusText || '待機中'}
            </span>
          </div>

          <div className="space-y-2.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                節點名稱
              </label>
              <input
                type="text"
                value={selectedNode.label}
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, (n) => ({ ...n, label: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                節點說明
              </label>
              <input
                type="text"
                value={selectedNode.description || ''}
                placeholder="輸入用途備註..."
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, (n) => ({
                    ...n,
                    description: e.target.value,
                  }))
                }
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
              />
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* SIGNAL FLOW SUMMARY */}
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-[11px]">
            <div className="font-semibold text-slate-700">訊號流向摘要</div>
            <div className="flex items-start gap-2 text-slate-600">
              <span className="shrink-0 text-slate-400">來源：</span>
              <span className="font-medium text-slate-800 break-words">
                {upstreamNames.length > 0
                  ? upstreamNames.join('、')
                  : selectedNode.type === 'point'
                  ? '尚未接線（獨立來源）'
                  : '尚未接線'}
              </span>
            </div>
            {selectedNode.type !== 'alert' && (
              <div className="flex items-start gap-2 text-slate-600">
                <span className="shrink-0 text-slate-400">去向：</span>
                <span className="font-medium text-slate-800 break-words">
                  {downstreamNames.length > 0 ? downstreamNames.join('、') : '尚未接線'}
                </span>
              </div>
            )}
          </div>

          {/* UNIFIED POINT NODE CONFIG (AI / DI / VIRTUAL / AO / DO) */}
          {selectedNode.type === 'point' && (() => {
            const cfg = selectedNode.config as PointNodeConfig;
            const isDigital = cfg.signalType === 'DI' || cfg.signalType === 'DO';
            const isDriven = incomingCount > 0;

            const switchSignalType = (nextSig: PointSignalType) => {
              if (nextSig === cfg.signalType) return;
              if (nextSig === 'DI' || nextSig === 'DO') {
                updateConfig<PointNodeConfig>({
                  signalType: nextSig,
                  value: cfg.value >= 1 ? 1 : 0,
                  min: 0,
                  max: 1,
                  step: 1,
                  unit: '',
                  onLabel: cfg.onLabel || 'ON (1)',
                  offLabel: cfg.offLabel || 'OFF (0)',
                });
              } else if (nextSig === 'VIRTUAL') {
                updateConfig<PointNodeConfig>({
                  signalType: 'VIRTUAL',
                  unit: '',
                  min: -10,
                  max: 100,
                  step: 1,
                });
              } else {
                updateConfig<PointNodeConfig>({
                  signalType: nextSig,
                  min: 0,
                  max: 100,
                  step: 0.5,
                  unit: cfg.unit || '%',
                });
              }
            };

            return (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    點位訊號類型
                  </label>
                  <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 rounded-lg">
                    {(['AI', 'DI', 'VIRTUAL', 'AO', 'DO'] as PointSignalType[]).map((sig) => (
                      <button
                        key={sig}
                        type="button"
                        onClick={() => switchSignalType(sig)}
                        className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                          cfg.signalType === sig
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {sig === 'VIRTUAL' ? 'VP' : sig}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    {isDriven
                      ? '受控點位模式（由上游公式即時寫入，並可繼續往下串接）'
                      : '來源點位模式（未接線時可手動拉桿或使用波形模擬測試）'}
                  </p>
                </div>

                {isDriven && (
                  <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-200 space-y-1">
                    <div className="flex items-center justify-between text-xs font-semibold text-emerald-900">
                      <span>由上游公式驅動中</span>
                      <span className="font-mono tabular-nums">
                        {runtime?.stateLabel || (runtime?.value ?? '—')} {cfg.unit}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      此點位已連接上游輸入，數值由公式計算結果即時寫入，並可繼續往下一道公式或 Alert 輸出。
                    </p>
                  </div>
                )}

                <div className={`grid ${!isDigital ? 'grid-cols-2' : 'grid-cols-1'} gap-3`}>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      點位代碼 (Tag ID)
                    </label>
                    <input
                      type="text"
                      value={cfg.tagId}
                      onChange={(e) => updateConfig<PointNodeConfig>({ tagId: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  {!isDigital && (
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        工程單位 (可留空)
                      </label>
                      <input
                        type="text"
                        value={cfg.unit}
                        placeholder="例: mA, V, %, °C"
                        onChange={(e) => updateConfig<PointNodeConfig>({ unit: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  )}
                </div>

                {isDigital ? (
                  <>
                    {!isDriven && (
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          目前數位接點狀態
                        </label>
                        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                          <button
                            type="button"
                            onClick={() => updateConfig<PointNodeConfig>({ value: 0 })}
                            className={`py-2 text-xs font-medium rounded-md transition-colors ${
                              cfg.value < 1
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            0 · {cfg.offLabel}
                          </button>
                          <button
                            type="button"
                            onClick={() => updateConfig<PointNodeConfig>({ value: 1 })}
                            className={`py-2 text-xs font-medium rounded-md transition-colors ${
                              cfg.value >= 1
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            1 · {cfg.onLabel}
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          狀態 1 顯示文字
                        </label>
                        <input
                          type="text"
                          value={cfg.onLabel}
                          onChange={(e) => updateConfig<PointNodeConfig>({ onLabel: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          狀態 0 顯示文字
                        </label>
                        <input
                          type="text"
                          value={cfg.offLabel}
                          onChange={(e) => updateConfig<PointNodeConfig>({ offLabel: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {!isDriven && (
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-medium text-slate-600">目前數值</label>
                          <span className="text-xs font-mono tabular-nums font-semibold text-blue-600">
                            {cfg.value} {cfg.unit}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={cfg.min}
                          max={cfg.max}
                          step={cfg.step}
                          value={cfg.value}
                          onChange={(e) =>
                            updateConfig<PointNodeConfig>({ value: Number(e.target.value) })
                          }
                          className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                        />
                        <input
                          type="number"
                          step={cfg.step}
                          value={cfg.value}
                          onChange={(e) =>
                            updateConfig<PointNodeConfig>({ value: Number(e.target.value) })
                          }
                          className="mt-2 w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          量程下限
                        </label>
                        <input
                          type="number"
                          value={cfg.min}
                          onChange={(e) =>
                            updateConfig<PointNodeConfig>({ min: Number(e.target.value) })
                          }
                          className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          量程上限
                        </label>
                        <input
                          type="number"
                          value={cfg.max}
                          onChange={(e) =>
                            updateConfig<PointNodeConfig>({ max: Number(e.target.value) })
                          }
                          className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          步進值
                        </label>
                        <input
                          type="number"
                          min={0.01}
                          step={0.1}
                          value={cfg.step}
                          onChange={(e) =>
                            updateConfig<PointNodeConfig>({
                              step: Math.max(0.01, Number(e.target.value)),
                            })
                          }
                          className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                  </>
                )}

                {!isDriven && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      即時模擬波形
                    </label>
                    <select
                      value={cfg.waveform}
                      onChange={(e) =>
                        updateConfig<PointNodeConfig>({
                          waveform: e.target.value as WaveformMode,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="manual">手動固定數值</option>
                      <option value="sine">
                        {isDigital ? '週期方波切換 (0 / 1)' : '正弦波平滑波動'}
                      </option>
                      <option value="random">
                        {isDigital ? '隨機狀態切換' : '隨機微小漂移'}
                      </option>
                      <option value="spike">
                        {isDigital ? '週期脈衝觸發' : '週期突波衝擊'}
                      </option>
                    </select>
                  </div>
                )}
              </div>
            );
          })()}

          {/* FORMULA / RULE NODE CONFIG (BANDS vs EXPRESSION vs COMPARE) */}
          {selectedNode.type === 'formula' && (() => {
            const cfg = selectedNode.config as FormulaNodeConfig;
            const isRange = cfg.operator === 'between' || cfg.operator === 'outside';

            const upstreamEntries = incomingEdges.map((edge, idx) => {
              const srcNode = nodes.find((n) => n.id === edge.sourceId);
              const srcState = nodeStates[edge.sourceId];
              const srcPointCfg =
                srcNode?.type === 'point' ? (srcNode.config as PointNodeConfig) : null;
              const alias = getFormulaSlotAlias(idx);
              const safeTag = srcPointCfg ? sanitizeTagVariableName(srcPointCfg.tagId) : '';
              return {
                edgeId: edge.id,
                alias,
                tagVar: safeTag,
                label: srcNode?.label || edge.sourceId,
                liveVal: srcState?.value ?? (srcPointCfg ? srcPointCfg.value : null),
                unit: srcState?.unit ?? srcPointCfg?.unit ?? '',
              };
            });

            const connectedSourceIds = new Set(incomingEdges.map((e) => e.sourceId));
            const availableInputPoints = nodes.filter(
              (n) =>
                n.id !== selectedNode.id &&
                n.type === 'point' &&
                !connectedSourceIds.has(n.id)
            );

            return (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    公式類型
                  </label>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                    {(
                      [
                        { id: 'bands', label: '閥值圖表' },
                        { id: 'expression', label: '運算公式' },
                        { id: 'compare', label: '條件比對' },
                      ] as { id: FormulaMode; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => updateConfig<FormulaNodeConfig>({ formulaMode: m.id })}
                        className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                          cfg.formulaMode === m.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    {cfg.formulaMode === 'bands'
                      ? '畫出水平門檻線，將數值區間轉換成單一虛擬點狀態輸出（如 HIHI=2、正常=0）。'
                      : cfg.formulaMode === 'expression'
                      ? '用數學或三元運算式把 1 個或多個上游點位算成新的點位輸出。'
                      : '比對數值或狀態名稱是否符合條件，分別從「符合 / 未符合」埠輸出。'}
                  </p>
                </div>

                {/* MULTI-POINT INPUT & OUTPUT POINT WIRING HELPER */}
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      匯入點位變數 ({upstreamEntries.length})
                    </span>
                    {onConnectNodes && availableInputPoints.length > 0 && (
                      <select
                        value=""
                        aria-label="新增匯入點位到此公式"
                        onChange={(e) => {
                          if (e.target.value) {
                            onConnectNodes(e.target.value, 'out', selectedNode.id);
                          }
                        }}
                        className="px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md cursor-pointer focus:outline-none"
                      >
                        <option value="">+ 加入點位...</option>
                        {availableInputPoints.map((pt) => (
                          <option key={pt.id} value={pt.id}>
                            {pt.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {upstreamEntries.length === 0 ? (
                    <div className="text-[11px] text-slate-500">
                      尚未連接輸入點位。可從畫布拖線或點擊上方「+ 加入點位...」匯入多個點位。
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {upstreamEntries.map((entry) => (
                        <div
                          key={entry.edgeId}
                          className="flex items-center justify-between gap-2 px-2 py-1 bg-white border border-slate-200 rounded text-[11px]"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono font-bold text-amber-700 shrink-0">
                              {entry.alias}
                            </span>
                            <span className="text-slate-700 truncate">{entry.label}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono tabular-nums text-slate-500">
                              {entry.liveVal !== null ? `${entry.liveVal}${entry.unit}` : '—'}
                            </span>
                            <button
                              type="button"
                              title="移除此輸入連線"
                              onClick={() => onDeleteEdge(entry.edgeId)}
                              className="p-0.5 text-slate-400 hover:text-red-600 transition-colors"
                            >
                              <X className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {outgoingEdges.length === 0 && onCreateOutputPointForFormula && (
                    <button
                      type="button"
                      onClick={() => onCreateOutputPointForFormula(selectedNode.id)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-violet-700 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-md transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>建立並接線新虛擬點位 (VP)</span>
                    </button>
                  )}
                </div>

                {cfg.formulaMode === 'bands' && (
                  <div className="space-y-4">
                    {upstreamEntries.length > 1 && (
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          多點位數值合併方式 ({upstreamEntries.length} 點輸入)
                        </label>
                        <select
                          value={cfg.multiInputAgg || 'first'}
                          onChange={(e) =>
                            updateConfig<FormulaNodeConfig>({
                              multiInputAgg: e.target.value as MultiInputAggregation,
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                        >
                          <option value="avg">多點平均值 avg(a, b, ...)</option>
                          <option value="max">取最大值 max(a, b, ...)</option>
                          <option value="min">取最小值 min(a, b, ...)</option>
                          <option value="sum">多點總和 sum(a, b, ...)</option>
                          <option value="diff">兩點差值 (a - b)</option>
                          <option value="first">僅取第一條輸入 (a)</option>
                        </select>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setAddLineMode((v) => !v)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                          addLineMode
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{addLineMode ? '請點擊圖表畫線' : '點擊圖表加線'}</span>
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={handleResetFiveBands}
                          title="重設為 HIHI / HI / 正常 / LO / LOLO"
                          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedChartOpen(true)}
                          title="展開大圖編輯"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Maximize2 className="w-3 h-3" aria-hidden="true" />
                          <span>大圖編輯</span>
                        </button>
                      </div>
                    </div>

                    <ThresholdBandChart
                      thresholds={cfg.thresholds}
                      zones={cfg.zones}
                      chartMin={cfg.chartMin}
                      chartMax={cfg.chartMax}
                      history={runtime?.history || []}
                      currentValue={runtime?.value ?? null}
                      activeZoneId={runtime?.activeZoneId}
                      height={210}
                      hysteresis={cfg.hysteresis}
                      addLineMode={addLineMode}
                      onChangeThresholds={(next) =>
                        updateConfig<FormulaNodeConfig>({ thresholds: next })
                      }
                      onAddThresholdAt={(v) => handleAddThresholdLine(cfg, v)}
                    />

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          濾雜訊閥值區間 (±)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={cfg.hysteresis}
                          title="門檻線上下 ± 寬度內維持原狀態，避免訊號微幅震盪跳動"
                          onChange={(e) =>
                            updateConfig<FormulaNodeConfig>({
                              hysteresis: Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="w-full px-2.5 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          狀態切換延遲 (Delay 秒)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={cfg.delaySec}
                          title="數值需在新區間持續穩定維持 N 秒才正式切換輸出"
                          onChange={(e) =>
                            updateConfig<FormulaNodeConfig>({
                              delaySec: Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="w-full px-2.5 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          圖表數值下限
                        </label>
                        <input
                          type="number"
                          value={cfg.chartMin}
                          onChange={(e) =>
                            updateConfig<FormulaNodeConfig>({ chartMin: Number(e.target.value) })
                          }
                          className="w-full px-2.5 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          圖表數值上限
                        </label>
                        <input
                          type="number"
                          value={cfg.chartMax}
                          onChange={(e) =>
                            updateConfig<FormulaNodeConfig>({ chartMax: Number(e.target.value) })
                          }
                          className="w-full px-2.5 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-800">
                          狀態區域與門檻線定義 ({cfg.zones.length} 區)
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAddThresholdLine(cfg)}
                          className="text-xs font-medium text-blue-600 hover:text-blue-700"
                        >
                          + 新增門檻線
                        </button>
                      </div>

                      <div className="space-y-2">
                        {cfg.zones.map((zone, idx) => {
                          const sorted = [...cfg.thresholds].sort((a, b) => b - a);
                          const hasLineBelow = idx < sorted.length;
                          const isCurrent = runtime?.activeZoneId === zone.id;

                          return (
                            <React.Fragment key={zone.id}>
                              <div
                                className={`p-2.5 rounded-lg border space-y-2 ${
                                  isCurrent
                                    ? 'border-blue-400 bg-blue-50/40'
                                    : 'border-slate-200 bg-slate-50/50'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                                    區間 {getZoneRangeLabel(idx, sorted)}
                                  </span>
                                  {isCurrent && (
                                    <span className="text-[11px] font-semibold text-blue-600">
                                      目前狀態
                                    </span>
                                  )}
                                </div>
                                <div className="grid grid-cols-12 gap-1.5">
                                  <input
                                    type="text"
                                    value={zone.name}
                                    aria-label="狀態名稱"
                                    onChange={(e) => {
                                      const nextZones = cfg.zones.map((z, i) =>
                                        i === idx ? { ...z, name: e.target.value } : z
                                      );
                                      updateConfig<FormulaNodeConfig>({ zones: nextZones });
                                    }}
                                    className="col-span-5 px-2 py-1 text-xs font-semibold bg-white border border-slate-200 rounded"
                                  />
                                  <input
                                    type="number"
                                    value={zone.code}
                                    aria-label="狀態代碼"
                                    title="狀態代碼 (傳遞給下游點位)"
                                    onChange={(e) => {
                                      const nextZones = cfg.zones.map((z, i) =>
                                        i === idx ? { ...z, code: Number(e.target.value) } : z
                                      );
                                      updateConfig<FormulaNodeConfig>({ zones: nextZones });
                                    }}
                                    className="col-span-3 px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded"
                                  />
                                  <select
                                    value={zone.color}
                                    aria-label="區域語意色"
                                    onChange={(e) => {
                                      const nextZones = cfg.zones.map((z, i) =>
                                        i === idx
                                          ? { ...z, color: e.target.value as ThresholdZoneColor }
                                          : z
                                      );
                                      updateConfig<FormulaNodeConfig>({ zones: nextZones });
                                    }}
                                    className="col-span-4 px-1.5 py-1 text-xs bg-white border border-slate-200 rounded"
                                  >
                                    {ZONE_COLOR_OPTIONS.map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              {hasLineBelow && (
                                <div className="flex items-center gap-2 px-2">
                                  <div className="flex-1 h-px border-t border-dashed border-slate-300" />
                                  <span className="text-[11px] text-slate-500">門檻線</span>
                                  <input
                                    type="number"
                                    step="0.5"
                                    value={sorted[idx]}
                                    onChange={(e) => {
                                      const next = [...sorted];
                                      next[idx] = Number(e.target.value);
                                      next.sort((a, b) => b - a);
                                      updateConfig<FormulaNodeConfig>({ thresholds: next });
                                    }}
                                    className="w-16 px-1.5 py-0.5 text-xs font-mono tabular-nums text-center border border-slate-200 rounded bg-white"
                                  />
                                  {sorted.length > 1 && (
                                    <button
                                      type="button"
                                      title="刪除此門檻線"
                                      onClick={() => handleRemoveThresholdLine(cfg, idx)}
                                      className="p-0.5 text-slate-400 hover:text-red-600 transition-colors"
                                    >
                                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                  )}
                                  <div className="flex-1 h-px border-t border-dashed border-slate-300" />
                                </div>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {cfg.formulaMode === 'expression' && (
                  <div className="space-y-4">
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>公式即時預覽</span>
                        <span className="font-mono font-semibold text-slate-800 tabular-nums">
                          {runtime?.formulaError
                            ? '語法錯誤'
                            : runtime?.value !== null && runtime?.value !== undefined
                            ? `結果 = ${runtime.value}`
                            : '未接線'}
                        </span>
                      </div>
                      {runtime?.formulaError ? (
                        <div className="text-xs text-red-600">{runtime.formulaError}</div>
                      ) : upstreamEntries.length > 0 ? (
                        <div className="space-y-1">
                          <div className="text-[11px] text-slate-500">點擊變數代入公式：</div>
                          <div className="flex flex-wrap gap-1.5">
                            {upstreamEntries.map((entry) => (
                              <React.Fragment key={entry.edgeId}>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateConfig<FormulaNodeConfig>({
                                      expression: cfg.expression
                                        ? `${cfg.expression} ${entry.alias}`
                                        : entry.alias,
                                    })
                                  }
                                  className="px-2 py-0.5 text-[11px] font-mono bg-white border border-slate-200 hover:border-blue-400 text-slate-800 rounded transition-colors"
                                >
                                  + {entry.alias}
                                </button>
                                {entry.tagVar && entry.tagVar !== entry.alias && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateConfig<FormulaNodeConfig>({
                                        expression: cfg.expression
                                          ? `${cfg.expression} ${entry.tagVar}`
                                          : entry.tagVar,
                                      })
                                    }
                                    className="px-2 py-0.5 text-[11px] font-mono bg-white border border-slate-200 hover:border-blue-400 text-blue-700 rounded transition-colors"
                                  >
                                    + {entry.tagVar}
                                  </button>
                                )}
                              </React.Fragment>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-500">
                          可用變數：a / x (第1點)、b (第2點)、c (第3點) 或直接寫入點位代碼 (Tag ID)
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        數學 / 條件運算式 (y = ...)
                      </label>
                      <textarea
                        rows={3}
                        value={cfg.expression}
                        onChange={(e) =>
                          updateConfig<FormulaNodeConfig>({ expression: e.target.value })
                        }
                        placeholder="例：abs(a - b) 或 a >= 70 && b == 1 ? 1 : 0"
                        className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <p className="text-[11px] text-slate-400 mt-1">
                        支援 + - * / %、&gt; &gt;= &lt; &lt;= == !=、&& || !、? :、avg/sum/min/max/abs/round/clamp
                      </p>
                    </div>

                    <div>
                      <div className="text-[11px] font-medium text-slate-500 mb-1.5">常用公式範例</div>
                      <div className="flex flex-wrap gap-1.5">
                        {FORMULA_EXAMPLES.map((ex) => (
                          <button
                            key={ex.label}
                            type="button"
                            onClick={() =>
                              updateConfig<FormulaNodeConfig>({ expression: ex.expr })
                            }
                            className="px-2 py-1 text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors"
                          >
                            {ex.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          輸出狀態標籤 (選填)
                        </label>
                        <input
                          type="text"
                          value={cfg.outputStateLabel}
                          placeholder="留空則顯示數值"
                          onChange={(e) =>
                            updateConfig<FormulaNodeConfig>({ outputStateLabel: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          防抖延遲時間 (秒)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={cfg.delaySec}
                          onChange={(e) =>
                            updateConfig<FormulaNodeConfig>({
                              delaySec: Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {cfg.formulaMode === 'compare' && (
                  <div className="space-y-4">
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                      <div className="text-[11px] font-medium text-slate-500">判斷運算式預覽</div>
                      <div className="text-xs font-mono font-semibold text-slate-900">
                        {formatFormulaSummary(cfg)}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        上游連線數：{incomingCount} · 當前輸入：
                        {runtime?.stateLabel
                          ? runtime.stateLabel
                          : runtime?.value !== null && runtime?.value !== undefined
                          ? `${runtime.value} ${runtime.unit}`
                          : '尚無訊號'}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        比對目標欄位
                      </label>
                      <select
                        value={cfg.compareTarget}
                        onChange={(e) =>
                          updateConfig<FormulaNodeConfig>({
                            compareTarget: e.target.value as RuleCompareTarget,
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="value">點位數值 (AI / AO / DI / DO / VP)</option>
                        <option value="stateName">點位狀態名稱 (例: HIHI, HI, 正常)</option>
                        <option value="stateCode">點位狀態代碼 (例: 2, 1, 0, -1, -2)</option>
                      </select>
                    </div>

                    {cfg.compareTarget === 'stateName' ? (
                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">
                            比對方式
                          </label>
                          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                            <button
                              type="button"
                              onClick={() => updateConfig<FormulaNodeConfig>({ operator: 'eq' })}
                              className={`py-1.5 text-xs font-medium rounded-md ${
                                cfg.operator !== 'neq'
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-600'
                              }`}
                            >
                              狀態等於 (=)
                            </button>
                            <button
                              type="button"
                              onClick={() => updateConfig<FormulaNodeConfig>({ operator: 'neq' })}
                              className={`py-1.5 text-xs font-medium rounded-md ${
                                cfg.operator === 'neq'
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-600'
                              }`}
                            >
                              狀態不等於 (≠)
                            </button>
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">
                            目標狀態名稱
                          </label>
                          <input
                            type="text"
                            value={cfg.targetStateName}
                            onChange={(e) =>
                              updateConfig<FormulaNodeConfig>({ targetStateName: e.target.value })
                            }
                            placeholder="例如：HIHI 或 LOLO"
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                          />
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateConfig<FormulaNodeConfig>({ operator: 'eq', threshold: 1 })
                            }
                            className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors"
                          >
                            點位為 1 (ON)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateConfig<FormulaNodeConfig>({ operator: 'eq', threshold: 0 })
                            }
                            className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors"
                          >
                            點位為 0 (OFF)
                          </button>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">
                            比較運算子
                          </label>
                          <select
                            value={cfg.operator}
                            onChange={(e) =>
                              updateConfig<FormulaNodeConfig>({
                                operator: e.target.value as RuleOperator,
                              })
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                          >
                            {Object.entries(OPERATOR_LABELS).map(([key, label]) => (
                              <option key={key} value={key}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className={`grid ${isRange ? 'grid-cols-2' : 'grid-cols-1'} gap-3`}>
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">
                              {isRange ? '下限門檻值' : '門檻數值'}
                            </label>
                            <input
                              type="number"
                              step="0.1"
                              value={cfg.threshold}
                              onChange={(e) =>
                                updateConfig<FormulaNodeConfig>({
                                  threshold: Number(e.target.value),
                                })
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                          {isRange && (
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                上限門檻值
                              </label>
                              <input
                                type="number"
                                step="0.1"
                                value={cfg.thresholdMax}
                                onChange={(e) =>
                                  updateConfig<FormulaNodeConfig>({
                                    thresholdMax: Number(e.target.value),
                                  })
                                }
                                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                            </div>
                          )}
                        </div>
                      </>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          符合時輸出值
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={cfg.trueValue}
                          onChange={(e) =>
                            updateConfig<FormulaNodeConfig>({
                              trueValue: Number(e.target.value),
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          未符合時輸出值
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={cfg.falseValue}
                          onChange={(e) =>
                            updateConfig<FormulaNodeConfig>({
                              falseValue: Number(e.target.value),
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          濾噪遲滯 (±)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.1"
                          value={cfg.hysteresis}
                          onChange={(e) =>
                            updateConfig<FormulaNodeConfig>({
                              hysteresis: Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          延遲時間 (秒)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={cfg.delaySec}
                          onChange={(e) =>
                            updateConfig<FormulaNodeConfig>({
                              delaySec: Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          連續次數
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={cfg.consecutiveRequired}
                          onChange={(e) =>
                            updateConfig<FormulaNodeConfig>({
                              consecutiveRequired: Math.max(
                                1,
                                Math.round(Number(e.target.value))
                              ),
                            })
                          }
                          className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        多點位匯入邏輯
                      </label>
                      <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                        {(['AND', 'OR'] as LogicCombinator[]).map((comb) => (
                          <button
                            key={comb}
                            type="button"
                            onClick={() => updateConfig<FormulaNodeConfig>({ combinator: comb })}
                            className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                              cfg.combinator === comb
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {comb === 'AND' ? '全部符合 (AND)' : '任一符合 (OR)'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* ALERT NODE CONFIG (POINT STATE MONITOR FSM) */}
          {selectedNode.type === 'alert' && (() => {
            const cfg = selectedNode.config as AlertNodeConfig;
            const fsm = runtime?.fsmState || 'NORMAL';
            const fsmSteps = [
              { id: 'NORMAL', label: '正常', sub: 'NORMAL' },
              { id: 'ALARM_UNACK', label: '未確認', sub: 'ALARM' },
              { id: 'ALARM_ACK', label: '已確認', sub: 'ACK' },
              { id: 'CLEARED_UNACK', label: '待復歸', sub: 'CLEAR' },
            ] as const;

            const toggleChannel = (ch: string) => {
              const exists = cfg.channels.includes(ch);
              const next = exists
                ? cfg.channels.filter((c) => c !== ch)
                : [...cfg.channels, ch];
              updateConfig<AlertNodeConfig>({ channels: next });
            };
            return (
              <div className="space-y-4">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">有限狀態機 (FSM)</span>
                    <span className="font-mono text-[11px] font-semibold text-slate-700">{fsm}</span>
                  </div>

                  <div className="grid grid-cols-4 gap-1 text-center">
                    {fsmSteps.map((step) => {
                      const active = fsm === step.id;
                      let cls = 'bg-white border border-slate-200 text-slate-400';
                      if (active) {
                        cls =
                          step.id === 'ALARM_UNACK'
                            ? 'bg-red-600 border-red-600 text-white font-semibold'
                            : step.id === 'ALARM_ACK'
                            ? 'bg-amber-500 border-amber-500 text-white font-semibold'
                            : step.id === 'CLEARED_UNACK'
                            ? 'bg-blue-600 border-blue-600 text-white font-semibold'
                            : 'bg-emerald-600 border-emerald-600 text-white font-semibold';
                      }
                      return (
                        <div key={step.id} className={`py-1.5 px-1 rounded ${cls}`}>
                          <div className="text-[11px] leading-tight">{step.label}</div>
                          <div className="text-[9px] font-mono opacity-85 mt-0.5">{step.sub}</div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="text-[11px] text-slate-600">
                    最近轉移：{runtime?.lastTransition || '尚未發生轉移'}
                  </div>
                  {(fsm === 'ALARM_UNACK' || fsm === 'CLEARED_UNACK') && onAcknowledgeAlertFsm && (
                    <button
                      type="button"
                      onClick={() => onAcknowledgeAlertFsm(selectedNode.id)}
                      className="w-full py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors"
                    >
                      人工確認狀態轉移 (ACK)
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    點位狀態監視條件
                  </label>
                  <select
                    value={cfg.watchMode}
                    onChange={(e) =>
                      updateConfig<AlertNodeConfig>({
                        watchMode: e.target.value as AlertWatchMode,
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="nonzero">點位值 ≠ 0 時進入告警狀態</option>
                    <option value="equals_code">點位值等於指定狀態代碼時告警</option>
                    <option value="equals_state">點位狀態名稱符合指定字串時告警</option>
                    <option value="any_change">監視任何狀態變化即觸發轉移</option>
                  </select>
                </div>

                {cfg.watchMode === 'equals_code' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      目標告警狀態代碼
                    </label>
                    <input
                      type="number"
                      step="1"
                      value={cfg.targetCode}
                      onChange={(e) =>
                        updateConfig<AlertNodeConfig>({ targetCode: Number(e.target.value) })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                )}

                {cfg.watchMode === 'equals_state' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      目標告警狀態名稱
                    </label>
                    <input
                      type="text"
                      value={cfg.targetStateName}
                      onChange={(e) =>
                        updateConfig<AlertNodeConfig>({ targetStateName: e.target.value })
                      }
                      placeholder="例：HIHI 或 LOLO"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      延遲觸發 (Delay 秒)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={3600}
                      step="0.5"
                      value={cfg.delaySec}
                      onChange={(e) =>
                        updateConfig<AlertNodeConfig>({
                          delaySec: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      重複告警冷卻 (秒)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={3600}
                      value={cfg.cooldownSec}
                      onChange={(e) =>
                        updateConfig<AlertNodeConfig>({
                          cooldownSec: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    告警嚴重等級
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
                    {(
                      [
                        { id: 'info', label: '資訊' },
                        { id: 'warning', label: '警告' },
                        { id: 'critical', label: '緊急' },
                      ] as { id: AlertSeverity; label: string }[]
                    ).map((lvl) => (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => updateConfig<AlertNodeConfig>({ severity: lvl.id })}
                        className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                          cfg.severity === lvl.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.latching}
                    onChange={(e) =>
                      updateConfig<AlertNodeConfig>({ latching: e.target.checked })
                    }
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span>鎖定復歸（恢復正常時先進入待確認 CLEARED_UNACK）</span>
                </label>

                <details className="group border border-slate-200 rounded-lg bg-slate-50/40">
                  <summary className="px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer select-none flex items-center justify-between">
                    <span>訊息範本與通知管道設定</span>
                    <span className="text-[11px] font-normal text-slate-400 group-open:hidden">
                      展開編輯
                    </span>
                  </summary>
                  <div className="p-3 pt-2 border-t border-slate-200 space-y-3 bg-white rounded-b-lg">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        告警標題
                      </label>
                      <input
                        type="text"
                        value={cfg.alertTitle}
                        onChange={(e) =>
                          updateConfig<AlertNodeConfig>({ alertTitle: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-medium text-slate-600">訊息內容範本</label>
                        <span className="text-[11px] text-slate-400">支援動態變數</span>
                      </div>
                      <textarea
                        rows={3}
                        value={cfg.messageTemplate}
                        onChange={(e) =>
                          updateConfig<AlertNodeConfig>({ messageTemplate: e.target.value })
                        }
                        className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
                      />
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {['{{source}}', '{{state}}', '{{value}}', '{{unit}}'].map((token) => (
                          <button
                            key={token}
                            type="button"
                            onClick={() =>
                              updateConfig<AlertNodeConfig>({
                                messageTemplate: `${cfg.messageTemplate}${token}`,
                              })
                            }
                            className="px-2 py-0.5 text-[11px] font-mono bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors"
                          >
                            + {token}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1.5">
                        通知發送管道
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {ALERT_CHANNELS.map((ch) => {
                          const checked = cfg.channels.includes(ch);
                          return (
                            <label
                              key={ch}
                              className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleChannel(ch)}
                                className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                              />
                              <span>{ch}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </details>
              </div>
            );
          })()}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-200 bg-slate-50/70 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onDuplicateNode(selectedNode.id)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>複製節點</span>
          </button>
          <button
            type="button"
            onClick={() => onDeleteNode(selectedNode.id)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-red-600 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>刪除節點</span>
          </button>
        </div>
      </aside>

      {/* Expanded Interactive Threshold Chart Modal */}
      {expandedChartOpen &&
        selectedNode.type === 'formula' &&
        (selectedNode.config as FormulaNodeConfig).formulaMode === 'bands' &&
        (() => {
          const cfg = selectedNode.config as FormulaNodeConfig;
          const sorted = [...cfg.thresholds].sort((a, b) => b - a);
          return (
            <div
              className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-6"
              onClick={() => setExpandedChartOpen(false)}
            >
              <div
                className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl p-6 space-y-5 shadow-lg max-h-[90vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-200">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {selectedNode.label} — 閥值水平線與狀態區域定義
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      直接在圖表上下拖曳水平門檻線，或點擊新增線條，中間區域將即時成為可接線的新狀態定義。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpandedChartOpen(false)}
                    className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                    aria-label="關閉大圖編輯視窗"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAddLineMode((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        addLineMode
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{addLineMode ? '請點擊圖表插入水平線' : '點擊圖表新增門檻線'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddThresholdLine(cfg)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                    >
                      + 於中線新增一條
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetFiveBands}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg"
                  >
                    重設為 HIHI / HI / 正常 / LO / LOLO
                  </button>
                </div>

                <ThresholdBandChart
                  thresholds={cfg.thresholds}
                  zones={cfg.zones}
                  chartMin={cfg.chartMin}
                  chartMax={cfg.chartMax}
                  history={runtime?.history || []}
                  currentValue={runtime?.value ?? null}
                  activeZoneId={runtime?.activeZoneId}
                  height={320}
                  hysteresis={cfg.hysteresis}
                  addLineMode={addLineMode}
                  onChangeThresholds={(next) =>
                    updateConfig<FormulaNodeConfig>({ thresholds: next })
                  }
                  onAddThresholdAt={(v) => handleAddThresholdLine(cfg, v)}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {cfg.zones.map((zone, idx) => (
                    <div
                      key={zone.id}
                      className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2"
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                        <span>區間 {getZoneRangeLabel(idx, sorted)}</span>
                        <span>代碼 {zone.code}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={zone.name}
                          onChange={(e) => {
                            const nextZones = cfg.zones.map((z, i) =>
                              i === idx ? { ...z, name: e.target.value } : z
                            );
                            updateConfig<FormulaNodeConfig>({ zones: nextZones });
                          }}
                          className="flex-1 px-2 py-1 text-xs font-semibold bg-white border border-slate-200 rounded"
                        />
                        <select
                          value={zone.color}
                          onChange={(e) => {
                            const nextZones = cfg.zones.map((z, i) =>
                              i === idx
                                ? { ...z, color: e.target.value as ThresholdZoneColor }
                                : z
                            );
                            updateConfig<FormulaNodeConfig>({ zones: nextZones });
                          }}
                          className="px-2 py-1 text-xs bg-white border border-slate-200 rounded"
                        >
                          {ZONE_COLOR_OPTIONS.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })()}
    </>
  );
};
