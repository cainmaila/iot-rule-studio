import React from 'react';
import {
  Activity,
  BellRing,
  Check,
  Cpu,
  FunctionSquare,
  GitBranch,
  Layers,
  Sparkles,
  ToggleRight,
} from 'lucide-react';
import { formatFormulaSummary } from '../engine/evaluator';
import {
  AlertNodeConfig,
  FlowNode,
  FormulaNodeConfig,
  NodeRuntimeState,
  PointNodeConfig,
  ThresholdZoneColor,
} from '../types/flow';
import { ThresholdBandChart } from './ThresholdBandChart';

export const NODE_WIDTH = 264;
export const SINGLE_PORT_Y = 58;
export const RULE_TRUE_PORT_Y = 48;
export const RULE_FALSE_PORT_Y = 82;

export function getPortOffset(
  node: FlowNode,
  portId: string
): { x: number; y: number } {
  if (portId === 'in') {
    return { x: 0, y: SINGLE_PORT_Y };
  }
  if (node.type === 'formula') {
    const cfg = node.config as FormulaNodeConfig;
    if (cfg.formulaMode === 'compare') {
      return {
        x: NODE_WIDTH,
        y: portId === 'true' ? RULE_TRUE_PORT_Y : RULE_FALSE_PORT_Y,
      };
    }
    return { x: NODE_WIDTH, y: SINGLE_PORT_Y };
  }
  return { x: NODE_WIDTH, y: SINGLE_PORT_Y };
}

const ZONE_TEXT_COLOR: Record<ThresholdZoneColor, string> = {
  critical: 'text-red-700 font-semibold',
  warning: 'text-amber-700 font-semibold',
  normal: 'text-emerald-700 font-semibold',
  info: 'text-blue-700 font-semibold',
  neutral: 'text-slate-700 font-semibold',
};

interface FlowNodeCardProps {
  node: FlowNode;
  runtime?: NodeRuntimeState;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onStartDragNode: (e: React.PointerEvent, id: string) => void;
  onStartWire: (e: React.PointerEvent, nodeId: string, portId: string) => void;
  onCompleteWire: (nodeId: string) => void;
  onUpdateInputValue: (nodeId: string, value: number) => void;
  onAcknowledgeAlertFsm?: (nodeId: string) => void;
  isConnectingWire: boolean;
}

export const FlowNodeCard: React.FC<FlowNodeCardProps> = ({
  node,
  runtime,
  isSelected,
  onSelect,
  onStartDragNode,
  onStartWire,
  onCompleteWire,
  onUpdateInputValue,
  onAcknowledgeAlertFsm,
  isConnectingWire,
}) => {
  const isActive = Boolean(runtime?.active);
  const formulaCfg = node.type === 'formula' ? (node.config as FormulaNodeConfig) : null;
  const isBandsFormula = formulaCfg?.formulaMode === 'bands';
  const isCompareFormula = formulaCfg?.formulaMode === 'compare';
  const isExpressionFormula = formulaCfg?.formulaMode === 'expression';

  let typeLabel = '節點';
  let accentText = 'text-slate-600';
  let Icon: React.ComponentType<{ className?: string }> = Activity;

  if (node.type === 'point') {
    const cfg = node.config as PointNodeConfig;
    if (cfg.signalType === 'DI') {
      typeLabel = 'DI · 數位點位';
      accentText = 'text-indigo-600';
      Icon = ToggleRight;
    } else if (cfg.signalType === 'DO') {
      typeLabel = 'DO · 數位輸出';
      accentText = 'text-teal-600';
      Icon = ToggleRight;
    } else if (cfg.signalType === 'AO') {
      typeLabel = 'AO · 類比輸出';
      accentText = 'text-emerald-600';
      Icon = Cpu;
    } else if (cfg.signalType === 'VIRTUAL') {
      typeLabel = 'VP · 虛擬點位';
      accentText = 'text-violet-600';
      Icon = Sparkles;
    } else {
      typeLabel = 'AI · 類比點位';
      accentText = 'text-blue-600';
      Icon = Activity;
    }
  } else if (node.type === 'formula') {
    if (isBandsFormula) {
      typeLabel = '閥值狀態公式';
      accentText = 'text-amber-600';
      Icon = Layers;
    } else if (isExpressionFormula) {
      typeLabel = '自訂運算公式';
      accentText = 'text-amber-600';
      Icon = FunctionSquare;
    } else {
      typeLabel = '條件規則公式';
      accentText = 'text-amber-600';
      Icon = GitBranch;
    }
  } else if (node.type === 'alert') {
    typeLabel = 'Alert · 狀態監視 FSM';
    accentText = 'text-red-600';
    Icon = BellRing;
  }

  let statusColorClass = 'text-slate-500';
  if (runtime?.pendingSinceMs !== undefined) {
    statusColorClass = 'text-amber-700 font-semibold';
  } else if (node.type === 'alert') {
    const fsm = runtime?.fsmState || 'NORMAL';
    statusColorClass =
      fsm === 'ALARM_UNACK'
        ? 'text-red-600 font-semibold'
        : fsm === 'ALARM_ACK'
        ? 'text-amber-700 font-semibold'
        : fsm === 'CLEARED_UNACK'
        ? 'text-blue-600 font-semibold'
        : 'text-slate-500';
  } else if (node.type === 'formula') {
    statusColorClass = runtime?.formulaError
      ? 'text-red-600 font-semibold'
      : isActive
      ? 'text-emerald-600 font-semibold'
      : 'text-slate-500';
  } else if (node.type === 'point') {
    const cfg = node.config as PointNodeConfig;
    const val = runtime?.value ?? cfg.value;
    if (cfg.signalType === 'VIRTUAL') {
      statusColorClass = val !== 0 ? 'text-violet-700 font-semibold' : 'text-slate-500';
    } else if (cfg.signalType === 'DI' || cfg.signalType === 'DO') {
      statusColorClass = val >= 1 ? 'text-indigo-600 font-semibold' : 'text-slate-500';
    } else {
      statusColorClass = runtime?.isDriven ? 'text-emerald-700 font-semibold' : 'text-blue-600 font-medium';
    }
  }

  const borderClass = isSelected
    ? 'border-blue-600 ring-2 ring-blue-600/15'
    : node.type === 'alert' && runtime?.fsmState === 'ALARM_UNACK'
    ? 'border-red-400'
    : node.type === 'alert' && runtime?.fsmState === 'ALARM_ACK'
    ? 'border-amber-400'
    : 'border-slate-200 hover:border-slate-300';

  let headerBgClass = 'bg-slate-50/80';
  if (node.type === 'point') {
    const sig = (node.config as PointNodeConfig).signalType;
    if (sig === 'VIRTUAL') headerBgClass = 'bg-violet-50/70';
    else if (sig === 'DI') headerBgClass = 'bg-indigo-50/60';
    else if (sig === 'DO') headerBgClass = 'bg-teal-50/60';
    else if (sig === 'AO') headerBgClass = 'bg-emerald-50/60';
    else headerBgClass = 'bg-blue-50/60';
  } else if (node.type === 'formula') {
    headerBgClass = 'bg-amber-50/70';
  } else if (node.type === 'alert') {
    const fsm = runtime?.fsmState || 'NORMAL';
    headerBgClass =
      fsm === 'ALARM_UNACK'
        ? 'bg-red-50/80'
        : fsm === 'ALARM_ACK'
        ? 'bg-amber-50/70'
        : fsm === 'CLEARED_UNACK'
        ? 'bg-blue-50/60'
        : 'bg-slate-50/80';
  }

  return (
    <div
      style={{
        width: NODE_WIDTH,
        transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
        onSelect(node.id);
        onStartDragNode(e, node.id);
      }}
      className={`absolute top-0 left-0 select-none bg-white rounded-xl border transition-shadow duration-150 shadow-sm cursor-grab active:cursor-grabbing ${borderClass}`}
    >
      {/* Left Input Port — present on ALL node types (unified Point, Formula, Alert) */}
      <button
        type="button"
        title="輸入連接埠"
        aria-label={`${node.label} 輸入埠`}
        style={{ top: SINGLE_PORT_Y - 12, left: -12 }}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => {
          e.stopPropagation();
          if (isConnectingWire) {
            onCompleteWire(node.id);
          }
        }}
        className={`absolute w-6 h-6 flex items-center justify-center rounded-full z-20 transition-transform ${
          isConnectingWire ? 'scale-125' : 'hover:scale-110'
        }`}
      >
        <span
          className={`w-3.5 h-3.5 rounded-full border-2 bg-white shadow-xs ${
            isConnectingWire
              ? 'border-blue-600 ring-2 ring-blue-200'
              : 'border-slate-400'
          }`}
        />
      </button>

      {/* Right Output Port(s) */}
      {isCompareFormula ? (
        <>
          <div
            style={{ top: RULE_TRUE_PORT_Y - 12, right: -12 }}
            className="absolute flex items-center gap-1 z-20"
          >
            <span className="text-[10px] font-medium text-emerald-700 bg-white/95 px-1 rounded pointer-events-none mr-0.5">
              符合
            </span>
            <button
              type="button"
              title="條件符合輸出埠"
              aria-label={`${node.label} 符合輸出埠`}
              onPointerDown={(e) => {
                e.stopPropagation();
                onStartWire(e, node.id, 'true');
              }}
              className="w-6 h-6 flex items-center justify-center rounded-full hover:scale-125 transition-transform cursor-crosshair"
            >
              <span className="w-3.5 h-3.5 rounded-full border-2 border-emerald-600 bg-white shadow-xs" />
            </button>
          </div>
          <div
            style={{ top: RULE_FALSE_PORT_Y - 12, right: -12 }}
            className="absolute flex items-center gap-1 z-20"
          >
            <span className="text-[10px] font-medium text-slate-500 bg-white/95 px-1 rounded pointer-events-none mr-0.5">
              未符合
            </span>
            <button
              type="button"
              title="條件未符合輸出埠"
              aria-label={`${node.label} 未符合輸出埠`}
              onPointerDown={(e) => {
                e.stopPropagation();
                onStartWire(e, node.id, 'false');
              }}
              className="w-6 h-6 flex items-center justify-center rounded-full hover:scale-125 transition-transform cursor-crosshair"
            >
              <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-400 bg-white shadow-xs" />
            </button>
          </div>
        </>
      ) : node.type === 'point' || isExpressionFormula || isBandsFormula ? (
        <button
          type="button"
          title="拖曳至下一節點左側圓點進行連線"
          aria-label={`${node.label} 輸出埠`}
          style={{ top: SINGLE_PORT_Y - 12, right: -12 }}
          onPointerDown={(e) => {
            e.stopPropagation();
            onStartWire(e, node.id, 'out');
          }}
          className="absolute w-6 h-6 flex items-center justify-center rounded-full z-20 hover:scale-125 transition-transform cursor-crosshair"
        >
          <span
            className={`w-3.5 h-3.5 rounded-full border-2 bg-white shadow-xs ${
              node.type === 'point'
                ? (node.config as PointNodeConfig).signalType === 'VIRTUAL'
                  ? 'border-violet-600'
                  : 'border-blue-600'
                : 'border-amber-600'
            }`}
          />
        </button>
      ) : null}

      {/* Card Header */}
      <div
        className={`h-[38px] box-border px-4 rounded-t-xl border-b border-slate-100 flex items-center justify-between gap-2 ${headerBgClass}`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Icon className={`w-3.5 h-3.5 shrink-0 ${accentText}`} aria-hidden="true" />
          <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
            {typeLabel}
          </span>
        </div>
        <span className={`text-xs whitespace-nowrap truncate max-w-[116px] tabular-nums ${statusColorClass}`}>
          {runtime?.statusText || '待機中'}
        </span>
      </div>

      {/* Card Body */}
      {isBandsFormula && formulaCfg ? (
        <div className="p-4 space-y-2.5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 truncate" title={node.label}>
              {node.label}
            </h3>
            <p className="text-xs text-slate-500 truncate mt-0.5 tabular-nums">
              {runtime?.inputSummary
                ? `多點輸入：${runtime.inputSummary}`
                : runtime?.detailText || formatFormulaSummary(formulaCfg)}
            </p>
          </div>

          <ThresholdBandChart
            thresholds={formulaCfg.thresholds}
            zones={formulaCfg.zones}
            chartMin={formulaCfg.chartMin}
            chartMax={formulaCfg.chartMax}
            history={runtime?.history || []}
            currentValue={runtime?.value ?? null}
            activeZoneId={runtime?.activeZoneId}
            hysteresis={formulaCfg.hysteresis}
            compact
          />

          <div className="flex items-center justify-between text-xs pt-0.5">
            <span className="text-slate-500">輸出虛擬點</span>
            <span
              className={`font-mono tabular-nums ${
                runtime?.activeZoneId
                  ? ZONE_TEXT_COLOR[
                      formulaCfg.zones.find((z) => z.id === runtime.activeZoneId)?.color || 'neutral'
                    ]
                  : 'text-slate-500'
              }`}
            >
              {runtime?.activeZoneName
                ? `${runtime.activeZoneName} (${runtime.activeZoneCode})`
                : '等待上游'}
            </span>
          </div>

          <div className="text-[11px] text-slate-400 truncate tabular-nums">
            {formulaCfg.hysteresis > 0 || formulaCfg.delaySec > 0
              ? `${formulaCfg.hysteresis > 0 ? `濾噪 ±${formulaCfg.hysteresis}` : ''}${
                  formulaCfg.hysteresis > 0 && formulaCfg.delaySec > 0 ? ' · ' : ''
                }${formulaCfg.delaySec > 0 ? `延遲 ${formulaCfg.delaySec}s` : ''} · `
              : ''}
            {formulaCfg.zones.map((z) => `${z.name}=${z.code}`).join(' · ')}
          </div>
        </div>
      ) : (
        <div className="p-4 space-y-2.5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 truncate" title={node.label}>
              {node.label}
            </h3>
            {node.description && (
              <p className="text-xs text-slate-500 truncate mt-0.5" title={node.description}>
                {node.description}
              </p>
            )}
          </div>

          {/* UNIFIED POINT NODE */}
          {node.type === 'point' && (() => {
            const cfg = node.config as PointNodeConfig;
            const isDigital = cfg.signalType === 'DI' || cfg.signalType === 'DO';
            const isDriven = Boolean(runtime?.isDriven);
            const liveVal = runtime?.value ?? cfg.value;

            if (isDriven) {
              return (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-mono text-slate-500 truncate">{cfg.tagId}</span>
                    <span
                      className={`text-base font-semibold font-mono tabular-nums ${
                        cfg.signalType === 'VIRTUAL'
                          ? 'text-violet-700'
                          : isDigital
                          ? liveVal >= 1
                            ? 'text-teal-700'
                            : 'text-slate-600'
                          : 'text-slate-900'
                      }`}
                    >
                      {isDigital
                        ? liveVal >= 1
                          ? cfg.onLabel
                          : cfg.offLabel
                        : runtime?.stateLabel
                        ? `${runtime.stateLabel}${cfg.unit ? ` ${cfg.unit}` : ''}`
                        : `${liveVal} ${cfg.unit}`.trim()}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    上游公式即時寫入
                  </div>
                </div>
              );
            }

            if (isDigital) {
              const isOn = cfg.value >= 1;
              return (
                <div className="space-y-2 pt-1" onPointerDown={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono text-slate-500 truncate">{cfg.tagId}</span>
                    <span className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                      {isOn ? cfg.onLabel : cfg.offLabel}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => onUpdateInputValue(node.id, 0)}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        !isOn
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      0 · {cfg.offLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateInputValue(node.id, 1)}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        isOn
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      1 · {cfg.onLabel}
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div className="space-y-2 pt-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-mono text-slate-500 truncate">{cfg.tagId}</span>
                  <span className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {cfg.value} <span className="text-xs font-normal text-slate-500">{cfg.unit}</span>
                  </span>
                </div>
                <div onPointerDown={(e) => e.stopPropagation()} className="pt-0.5">
                  <input
                    type="range"
                    min={cfg.min}
                    max={cfg.max}
                    step={cfg.step}
                    value={cfg.value}
                    aria-label={`${node.label} 數值調整`}
                    onChange={(e) => onUpdateInputValue(node.id, Number(e.target.value))}
                    className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                  <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-400 mt-1">
                    <span>{cfg.min}</span>
                    <span>
                      {cfg.waveform === 'manual'
                        ? '手動模式'
                        : cfg.waveform === 'sine'
                        ? '正弦波動'
                        : cfg.waveform === 'random'
                        ? '隨機漂移'
                        : '週期突波'}
                    </span>
                    <span>{cfg.max}</span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* FORMULA: EXPRESSION MODE */}
          {isExpressionFormula && formulaCfg && (
            <div className="space-y-1.5 pt-1">
              <div className="text-xs font-mono tabular-nums text-slate-800 bg-slate-50 px-2.5 py-1.5 rounded-md border border-slate-100 truncate">
                y = {formulaCfg.expression}
              </div>
              {runtime?.formulaError ? (
                <div className="text-[11px] text-red-600 truncate">{runtime.formulaError}</div>
              ) : (
                <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                  {runtime?.value !== null && runtime?.value !== undefined
                    ? `${runtime.inputSummary ? runtime.inputSummary : '輸入'} → 輸出 ${runtime.value}${
                        formulaCfg.outputStateLabel ? ` (${formulaCfg.outputStateLabel})` : ''
                      }`
                    : '等待上游點位接線'}
                  {formulaCfg.delaySec > 0 ? ` · 延遲 ${formulaCfg.delaySec}s` : ''}
                </div>
              )}
            </div>
          )}

          {/* FORMULA: COMPARE MODE */}
          {isCompareFormula && formulaCfg && (
            <div className="space-y-1.5 pt-1 pr-10">
              <div className="text-xs font-mono tabular-nums text-slate-800 bg-slate-50 px-2.5 py-1.5 rounded-md border border-slate-100">
                {formatFormulaSummary(formulaCfg)}
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                邏輯 {formulaCfg.combinator}
                {formulaCfg.hysteresis > 0 ? ` · 遲滯 ±${formulaCfg.hysteresis}` : ''}
                {formulaCfg.delaySec > 0 ? ` · 延遲 ${formulaCfg.delaySec}s` : ''}
                {formulaCfg.consecutiveRequired > 1 ? ` · 連續 ${formulaCfg.consecutiveRequired} 次` : ''}
              </div>
            </div>
          )}

          {/* ALERT (FINITE STATE MACHINE WATCHING A POINT'S STATE) */}
          {node.type === 'alert' && (() => {
            const cfg = node.config as AlertNodeConfig;
            const fsm = runtime?.fsmState || 'NORMAL';
            const needsAck = fsm === 'ALARM_UNACK' || fsm === 'CLEARED_UNACK';
            const fsmSteps = [
              { id: 'NORMAL', label: '正常' },
              { id: 'ALARM_UNACK', label: '未確認' },
              { id: 'ALARM_ACK', label: '已確認' },
              { id: 'CLEARED_UNACK', label: '待復歸' },
            ] as const;

            return (
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-4 gap-1 text-center">
                  {fsmSteps.map((step) => {
                    const active = fsm === step.id;
                    let cls = 'bg-slate-100 text-slate-400';
                    if (active) {
                      cls =
                        step.id === 'ALARM_UNACK'
                          ? 'bg-red-600 text-white font-semibold'
                          : step.id === 'ALARM_ACK'
                          ? 'bg-amber-500 text-white font-semibold'
                          : step.id === 'CLEARED_UNACK'
                          ? 'bg-blue-600 text-white font-semibold'
                          : 'bg-emerald-600 text-white font-semibold';
                    }
                    return (
                      <div
                        key={step.id}
                        className={`py-1 px-1 rounded text-[10px] leading-none truncate ${cls}`}
                      >
                        {step.label}
                      </div>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 gap-2">
                  <span className="truncate">{runtime?.lastTransition || '尚未發生轉移'}</span>
                  <span className="shrink-0">{cfg.latching ? '鎖定' : '自動復歸'}</span>
                </div>
                {needsAck && onAcknowledgeAlertFsm && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAcknowledgeAlertFsm(node.id);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>確認狀態轉移 (ACK)</span>
                  </button>
                )}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
};
