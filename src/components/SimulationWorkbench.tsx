import React from 'react';
import { ArrowDown, Play, RotateCw, Trash2 } from 'lucide-react';
import {
  EvaluationTraceStep,
  FlowEdge,
  FlowEventEntry,
  FlowNode,
  NodeType,
  PointNodeConfig,
  WaveformMode,
} from '../types/flow';

interface SimulationWorkbenchProps {
  nodes: FlowNode[];
  edges: FlowEdge[];
  trace: EvaluationTraceStep[];
  events: FlowEventEntry[];
  isSimulating: boolean;
  onUpdateInputValue: (nodeId: string, value: number) => void;
  onUpdateInputWaveform: (nodeId: string, waveform: WaveformMode) => void;
  onStepSimulation: () => void;
  onToggleSimulation: () => void;
  onClearEvents: () => void;
  onGoToCanvas: () => void;
}

const TYPE_LABEL: Record<NodeType, string> = {
  point: '點位',
  formula: '公式 / 規則',
  alert: 'Alert FSM',
};

const EVENT_TYPE_LABEL: Record<FlowEventEntry['eventType'], string> = {
  POINT_EVENT: '點位 Event',
  FORMULA_EVAL: '公式計算',
  FSM_TRANSITION: 'FSM 狀態轉移',
};

const EVENT_TYPE_COLOR: Record<FlowEventEntry['eventType'], string> = {
  POINT_EVENT: 'text-blue-600',
  FORMULA_EVAL: 'text-amber-700',
  FSM_TRANSITION: 'text-red-600 font-semibold',
};

export const SimulationWorkbench: React.FC<SimulationWorkbenchProps> = ({
  nodes,
  edges,
  trace,
  events,
  isSimulating,
  onUpdateInputValue,
  onUpdateInputWaveform,
  onStepSimulation,
  onToggleSimulation,
  onClearEvents,
  onGoToCanvas,
}) => {
  // Only root points (without incoming edge) act as independent signal sources;
  // downstream points driven by a formula appear in the execution trace.
  const drivenNodeIds = new Set(edges.map((e) => e.targetId));
  const rootPointNodes = nodes.filter(
    (n) => n.type === 'point' && !drivenNodeIds.has(n.id)
  );

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">即時模擬、事件流與 FSM 追蹤台</h1>
            <p className="text-sm text-slate-600 mt-1">
              調整來源點位產生 Event，即時追蹤「點位 → 公式 → 點位 → ... → Alert (有限狀態機)」的完整串接狀態。
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onStepSimulation}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>單步評估</span>
            </button>
            <button
              type="button"
              onClick={onToggleSimulation}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isSimulating ? '暫停連續模擬' : '啟動連續模擬'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Root Point Controls */}
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">來源點位輸入模擬</h2>
              <span className="text-xs text-slate-500 tabular-nums">
                共 {rootPointNodes.length} 個來源點位
              </span>
            </div>

            {rootPointNodes.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-xs text-slate-500">
                  目前畫布沒有獨立的來源點位（所有點位皆由上游公式驅動或畫布為空）。
                </p>
                <button
                  type="button"
                  onClick={onGoToCanvas}
                  className="px-4 py-2 text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                >
                  前往流程畫布新增
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {rootPointNodes.map((node) => {
                  const cfg = node.config as PointNodeConfig;
                  const isDigital = cfg.signalType === 'DI' || cfg.signalType === 'DO';
                  const isOn = cfg.value >= 1;
                  const lowTest = Number((cfg.min + (cfg.max - cfg.min) * 0.1).toFixed(1));
                  const highTest = Number((cfg.min + (cfg.max - cfg.min) * 0.92).toFixed(1));

                  return (
                    <div key={node.id} className="p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-xs font-mono font-semibold ${
                                isDigital ? 'text-indigo-600' : 'text-blue-600'
                              }`}
                            >
                              {cfg.signalType}
                            </span>
                            <span className="text-sm font-semibold text-slate-900">{node.label}</span>
                          </div>
                          <div className="text-xs font-mono text-slate-500 mt-0.5">
                            {cfg.tagId}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                            {isDigital ? (
                              isOn ? cfg.onLabel : cfg.offLabel
                            ) : (
                              <>
                                {cfg.value}{' '}
                                <span className="text-xs font-normal text-slate-500">{cfg.unit}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {isDigital ? (
                        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                          <button
                            type="button"
                            onClick={() => onUpdateInputValue(node.id, 0)}
                            className={`py-2 text-xs font-medium rounded-md transition-colors ${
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
                            className={`py-2 text-xs font-medium rounded-md transition-colors ${
                              isOn
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            1 · {cfg.onLabel}
                          </button>
                        </div>
                      ) : (
                        <input
                          type="range"
                          min={cfg.min}
                          max={cfg.max}
                          step={cfg.step}
                          value={cfg.value}
                          onChange={(e) => onUpdateInputValue(node.id, Number(e.target.value))}
                          className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                        />
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        {isDigital ? (
                          <span className="text-xs text-slate-500">數位接點切換</span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onUpdateInputValue(node.id, lowTest)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap"
                            >
                              低限測試 ({lowTest})
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateInputValue(node.id, highTest)}
                              className="px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded transition-colors whitespace-nowrap"
                            >
                              高限突波 ({highTest})
                            </button>
                          </div>
                        )}

                        <select
                          value={cfg.waveform}
                          onChange={(e) =>
                            onUpdateInputWaveform(node.id, e.target.value as WaveformMode)
                          }
                          aria-label={`${node.label} 模擬波形`}
                          className="px-2 py-1 text-xs border border-slate-200 rounded bg-white text-slate-700"
                        >
                          <option value="manual">手動固定</option>
                          <option value="sine">{isDigital ? '週期切換' : '正弦波動'}</option>
                          <option value="random">{isDigital ? '隨機切換' : '隨機漂移'}</option>
                          <option value="spike">{isDigital ? '週期脈衝' : '週期突波'}</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right: Topological Execution Trace & Live Event Stream */}
          <div className="lg:col-span-7 space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">節點鏈路與狀態執行追蹤</h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  依拓樸相依順序 · {trace.length} 個節點
                </span>
              </div>

              {trace.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  尚無可評估的節點流程。
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {trace.map((step, index) => {
                    const stateLabel =
                      step.nodeType === 'alert'
                        ? step.active
                          ? 'FSM 警報中'
                          : 'FSM 待機'
                        : step.nodeType === 'formula'
                        ? step.active
                          ? '計算有效'
                          : '未觸發'
                        : '點位值';

                    const stateColor =
                      step.nodeType === 'alert' && step.active
                        ? 'text-red-600'
                        : step.active
                        ? 'text-emerald-600'
                        : 'text-slate-500';

                    return (
                      <div key={step.nodeId} className="px-5 py-3 flex items-center gap-4">
                        <div className="w-6 text-xs font-mono tabular-nums text-slate-400 shrink-0">
                          {String(index + 1).padStart(2, '0')}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span>{TYPE_LABEL[step.nodeType]}</span>
                            <span aria-hidden="true">·</span>
                            <span className={`font-semibold ${stateColor}`}>{stateLabel}</span>
                          </div>
                          <div className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                            {step.nodeLabel}
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5">{step.summary}</div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-sm font-mono font-semibold tabular-nums text-slate-900">
                            {step.valueDisplay}
                          </div>
                          {index < trace.length - 1 && (
                            <ArrowDown
                              className="w-3.5 h-3.5 text-slate-300 ml-auto mt-1"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Real-time Event Stream */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">事件流紀錄 (Event Stream)</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    即時記錄點位更新事件、公式運算變更與 FSM 有限狀態機轉移。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClearEvents}
                  disabled={events.length === 0}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors"
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                  <span>清除</span>
                </button>
              </div>

              {events.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  調整左側來源點位或啟動模擬，系統產生狀態變化時將會顯示事件流。
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {events.map((evt) => (
                    <div key={evt.id} className="px-5 py-2.5 flex items-start gap-3 text-xs">
                      <span className="font-mono tabular-nums text-slate-400 shrink-0 pt-0.5">
                        {new Date(evt.timestamp).toLocaleTimeString('zh-TW', {
                          hour12: false,
                        })}
                      </span>
                      <span className={`shrink-0 pt-0.5 ${EVENT_TYPE_COLOR[evt.eventType]}`}>
                        {EVENT_TYPE_LABEL[evt.eventType]}
                      </span>
                      <span className="font-mono text-slate-500 shrink-0 pt-0.5">
                        {evt.sourceTag}
                      </span>
                      <span className="text-slate-700 leading-relaxed flex-1">{evt.summary}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
