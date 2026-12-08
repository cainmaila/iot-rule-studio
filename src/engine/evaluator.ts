import {
  AlertLogEntry,
  AlertNodeConfig,
  EdgeRuntimeState,
  EvaluationTraceStep,
  FlowEdge,
  FlowEventEntry,
  FlowNode,
  FormulaNodeConfig,
  FsmState,
  MultiInputAggregation,
  NodeRuntimeState,
  PointNodeConfig,
  RuleOperator,
  SignalPayload,
} from '../types/flow';
import { evaluateFormulaExpression } from './formulaParser';

export function getFormulaSlotAlias(idx: number): string {
  const letters = ['a', 'b', 'c', 'd'];
  return idx < letters.length ? letters[idx] : `x${idx + 1}`;
}

export function sanitizeTagVariableName(tag: string): string {
  const cleaned = tag.trim().replace(/[^a-zA-Z0-9_]/g, '_');
  if (!cleaned || /^[0-9]/.test(cleaned)) return '';
  return cleaned;
}

function aggregateMultiInputValues(
  values: number[],
  mode: MultiInputAggregation = 'first'
): number {
  if (values.length === 0) return 0;
  let res = values[0];
  if (mode === 'avg') {
    res = values.reduce((acc, v) => acc + v, 0) / values.length;
  } else if (mode === 'max') {
    res = Math.max(...values);
  } else if (mode === 'min') {
    res = Math.min(...values);
  } else if (mode === 'sum') {
    res = values.reduce((acc, v) => acc + v, 0);
  } else if (mode === 'diff') {
    res = (values[0] ?? 0) - (values[1] ?? 0);
  }
  return Number(res.toFixed(2));
}

export const OPERATOR_LABELS: Record<RuleOperator, string> = {
  gt: '大於 (>)',
  gte: '大於等於 (≥)',
  lt: '小於 (<)',
  lte: '小於等於 (≤)',
  eq: '等於 (=)',
  neq: '不等於 (≠)',
  between: '介於區間',
  outside: '超出區間',
};

export const OPERATOR_SHORT: Record<RuleOperator, string> = {
  gt: '>',
  gte: '≥',
  lt: '<',
  lte: '≤',
  eq: '=',
  neq: '≠',
  between: '∈',
  outside: '∉',
};

export const FSM_STATE_LABELS: Record<FsmState, string> = {
  NORMAL: '正常待機',
  ALARM_UNACK: '告警中 · 未確認',
  ALARM_ACK: '已確認 · 異常中',
  CLEARED_UNACK: '已復歸 · 待確認',
};

export function formatFormulaSummary(cfg: FormulaNodeConfig): string {
  if (cfg.formulaMode === 'bands') {
    return `${cfg.thresholds.length} 條門檻線 · ${cfg.zones.length} 個狀態區域`;
  }
  if (cfg.formulaMode === 'expression') {
    return `y = ${cfg.expression}`;
  }
  if (cfg.compareTarget === 'stateName') {
    return cfg.operator === 'neq'
      ? `狀態 ≠ "${cfg.targetStateName}"`
      : `狀態 = "${cfg.targetStateName}"`;
  }
  const lhs = cfg.compareTarget === 'stateCode' ? '狀態碼' : 'x';
  if (cfg.operator === 'between') {
    return `${cfg.threshold} ≤ ${lhs} ≤ ${cfg.thresholdMax}`;
  }
  if (cfg.operator === 'outside') {
    return `${lhs} < ${cfg.threshold} 或 ${lhs} > ${cfg.thresholdMax}`;
  }
  return `${lhs} ${OPERATOR_SHORT[cfg.operator]} ${cfg.threshold}`;
}

export function resolveZoneIndex(value: number, thresholds: number[]): number {
  const sorted = [...thresholds].sort((a, b) => b - a);
  for (let i = 0; i < sorted.length; i++) {
    if (value >= sorted[i]) {
      return i;
    }
  }
  return sorted.length;
}

export function resolveZoneIndexWithDeadband(
  value: number,
  thresholds: number[],
  hysteresis: number,
  prevZoneIdx?: number
): number {
  const h = Math.max(0, hysteresis || 0);
  if (h <= 0 || prevZoneIdx === undefined || prevZoneIdx < 0) {
    return resolveZoneIndex(value, thresholds);
  }
  const sorted = [...thresholds].sort((a, b) => b - a);
  let idx = Math.min(prevZoneIdx, sorted.length);
  while (idx > 0 && value >= sorted[idx - 1] + h) {
    idx--;
  }
  while (idx < sorted.length && value < sorted[idx] - h) {
    idx++;
  }
  return idx;
}

export function getZoneRangeLabel(
  zoneIdx: number,
  thresholds: number[]
): string {
  const sorted = [...thresholds].sort((a, b) => b - a);
  if (sorted.length === 0) return '全區間';
  if (zoneIdx === 0) return `≥ ${sorted[0]}`;
  if (zoneIdx >= sorted.length) return `< ${sorted[sorted.length - 1]}`;
  return `${sorted[zoneIdx]} ~ ${sorted[zoneIdx - 1]}`;
}

function compareNumeric(
  value: number,
  cfg: FormulaNodeConfig,
  wasActive: boolean
): boolean {
  const h = Math.max(0, cfg.hysteresis || 0);
  switch (cfg.operator) {
    case 'gt':
      return wasActive ? value > cfg.threshold - h : value > cfg.threshold;
    case 'gte':
      return wasActive ? value >= cfg.threshold - h : value >= cfg.threshold;
    case 'lt':
      return wasActive ? value < cfg.threshold + h : value < cfg.threshold;
    case 'lte':
      return wasActive ? value <= cfg.threshold + h : value <= cfg.threshold;
    case 'eq':
      return Math.abs(value - cfg.threshold) < 1e-6;
    case 'neq':
      return Math.abs(value - cfg.threshold) >= 1e-6;
    case 'between':
      return value >= cfg.threshold && value <= cfg.thresholdMax;
    case 'outside':
      return value < cfg.threshold || value > cfg.thresholdMax;
  }
}

function evaluatePayloadAgainstCompare(
  payload: SignalPayload,
  cfg: FormulaNodeConfig,
  wasActive: boolean
): boolean {
  if (cfg.compareTarget === 'stateName') {
    const incomingState = payload.stateName ?? payload.stateLabel ?? '';
    const matched = incomingState.trim() === cfg.targetStateName.trim();
    return cfg.operator === 'neq' ? !matched : matched;
  }
  if (cfg.compareTarget === 'stateCode') {
    const codeVal = payload.stateCode ?? payload.value;
    if (codeVal === null) return false;
    return compareNumeric(codeVal, cfg, wasActive);
  }
  if (payload.value === null) return true;
  return compareNumeric(payload.value, cfg, wasActive);
}

export function stepSimulatedInput(
  cfg: PointNodeConfig,
  tick: number
): number {
  if (cfg.signalType === 'DI' || cfg.signalType === 'DO') {
    if (cfg.waveform === 'sine') return tick % 6 < 3 ? 0 : 1;
    if (cfg.waveform === 'random') return Math.random() > 0.5 ? 1 : 0;
    if (cfg.waveform === 'spike') return tick % 8 >= 5 ? 1 : 0;
    return cfg.value ? 1 : 0;
  }

  const span = Math.max(0.001, cfg.max - cfg.min);
  const precision = cfg.step < 1 ? 1 : 0;
  let next = cfg.value;

  if (cfg.waveform === 'sine') {
    const mid = cfg.min + span * 0.52;
    const amp = span * 0.44;
    next = mid + Math.sin(tick * 0.35) * amp;
  } else if (cfg.waveform === 'random') {
    const delta = (Math.random() - 0.48) * span * 0.16;
    next = cfg.value + delta;
  } else if (cfg.waveform === 'spike') {
    const cycle = tick % 10;
    if (cycle >= 7) {
      next = cfg.min + span * 0.92;
    } else {
      next = cfg.min + span * 0.28 + Math.sin(tick) * span * 0.05;
    }
  } else {
    return cfg.value;
  }

  const clamped = Math.min(cfg.max, Math.max(cfg.min, next));
  return Number(clamped.toFixed(precision));
}

export function acknowledgeAlertNodeFsm(
  prevNodeStates: Record<string, NodeRuntimeState>,
  nodeId: string
): Record<string, NodeRuntimeState> {
  const prev = prevNodeStates[nodeId];
  if (!prev) return prevNodeStates;

  let nextFsm: FsmState = prev.fsmState || 'NORMAL';
  if (nextFsm === 'ALARM_UNACK') {
    nextFsm = 'ALARM_ACK';
  } else if (nextFsm === 'CLEARED_UNACK') {
    nextFsm = 'NORMAL';
  }

  return {
    ...prevNodeStates,
    [nodeId]: {
      ...prev,
      fsmState: nextFsm,
      statusText: FSM_STATE_LABELS[nextFsm],
      lastTransition: `${prev.fsmState || 'NORMAL'} → ${nextFsm} (人工確認)`,
    },
  };
}

export interface GraphEvaluationResult {
  nodeStates: Record<string, NodeRuntimeState>;
  edgeStates: Record<string, EdgeRuntimeState>;
  trace: EvaluationTraceStep[];
  newAlerts: AlertLogEntry[];
  newEvents: FlowEventEntry[];
}

const MAX_HISTORY_POINTS = 32;

export function evaluateFlowGraph(
  nodes: FlowNode[],
  edges: FlowEdge[],
  prevNodeStates: Record<string, NodeRuntimeState>,
  nowMs: number,
  emitAlerts: boolean,
  recordHistory = true
): GraphEvaluationResult {
  const nodeMap = new Map<string, FlowNode>();
  nodes.forEach((n) => nodeMap.set(n.id, n));

  const incomingEdgesMap = new Map<string, FlowEdge[]>();
  const outgoingEdgesMap = new Map<string, FlowEdge[]>();
  const inDegree = new Map<string, number>();

  nodes.forEach((n) => {
    incomingEdgesMap.set(n.id, []);
    outgoingEdgesMap.set(n.id, []);
    inDegree.set(n.id, 0);
  });

  edges.forEach((e) => {
    if (nodeMap.has(e.sourceId) && nodeMap.has(e.targetId)) {
      incomingEdgesMap.get(e.targetId)!.push(e);
      outgoingEdgesMap.get(e.sourceId)!.push(e);
      inDegree.set(e.targetId, (inDegree.get(e.targetId) || 0) + 1);
    }
  });

  const queue: string[] = [];
  inDegree.forEach((deg, id) => {
    if (deg === 0) queue.push(id);
  });

  const sortedIds: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    sortedIds.push(id);
    for (const edge of outgoingEdgesMap.get(id) || []) {
      const nextDeg = (inDegree.get(edge.targetId) || 0) - 1;
      inDegree.set(edge.targetId, nextDeg);
      if (nextDeg === 0) {
        queue.push(edge.targetId);
      }
    }
  }

  nodes.forEach((n) => {
    if (!sortedIds.includes(n.id)) {
      sortedIds.push(n.id);
    }
  });

  const nodeStates: Record<string, NodeRuntimeState> = {};
  const edgeStates: Record<string, EdgeRuntimeState> = {};
  const trace: EvaluationTraceStep[] = [];
  const newAlerts: AlertLogEntry[] = [];
  const newEvents: FlowEventEntry[] = [];

  for (const nodeId of sortedIds) {
    const node = nodeMap.get(nodeId);
    if (!node) continue;

    const prev = prevNodeStates[nodeId];
    const prevHistory = prev?.history ?? [];
    const incomingEdges = incomingEdgesMap.get(nodeId) || [];
    const incomingPayloads: SignalPayload[] = incomingEdges
      .map((edge) => {
        const srcState = nodeStates[edge.sourceId];
        if (!srcState) return null;
        return srcState.outputs[edge.sourcePort] || null;
      })
      .filter((p): p is SignalPayload => p !== null);

    // 1. UNIFIED POINT NODE (can be root source OR driven by upstream formula)
    if (node.type === 'point') {
      const cfg = node.config as PointNodeConfig;
      const isDigital = cfg.signalType === 'DI' || cfg.signalType === 'DO';
      const isDriven = incomingEdges.length > 0;

      let numericVal = isDigital ? (cfg.value >= 1 ? 1 : 0) : cfg.value;
      let stateName: string | undefined;

      if (isDriven) {
        const activePayload = incomingPayloads.find((p) => p.active);
        const leadPayload = activePayload || incomingPayloads[0];
        if (leadPayload) {
          if (isDigital) {
            numericVal =
              leadPayload.active && (leadPayload.value === null || leadPayload.value !== 0)
                ? 1
                : 0;
          } else {
            numericVal =
              leadPayload.active && leadPayload.value !== null
                ? leadPayload.value
                : leadPayload.value ?? 0;
          }
          stateName = leadPayload.stateName ?? leadPayload.stateLabel;
        }
      }

      const stateLabel = isDigital
        ? numericVal >= 1
          ? cfg.onLabel || 'ON (1)'
          : cfg.offLabel || 'OFF (0)'
        : cfg.signalType === 'VIRTUAL'
        ? stateName
          ? `${stateName} (${numericVal})`
          : `${numericVal}`
        : undefined;

      const resolvedStateName = isDigital
        ? stateLabel
        : stateName || (numericVal !== 0 ? cfg.onLabel || `${numericVal}` : cfg.offLabel || '0');

      const displayStr = isDigital
        ? stateLabel!
        : cfg.signalType === 'VIRTUAL'
        ? stateName
          ? `${stateName} = ${numericVal}${cfg.unit}`
          : `${numericVal}${cfg.unit}`
        : `${numericVal} ${cfg.unit}`.trim();

      const nextHistory = recordHistory
        ? [...prevHistory, numericVal].slice(-MAX_HISTORY_POINTS)
        : prevHistory.length > 0
        ? prevHistory
        : [numericVal];

      if (
        emitAlerts &&
        prev &&
        (prev.value !== numericVal || prev.stateLabel !== stateLabel)
      ) {
        newEvents.push({
          id: `evt-${nowMs}-${nodeId}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowMs,
          sourceTag: cfg.tagId,
          nodeLabel: node.label,
          eventType: 'POINT_EVENT',
          summary: `${cfg.signalType} 點位${isDriven ? '更新' : '發送 Event'}：${
            prev.value ?? '—'
          } → ${displayStr}`,
        });
      }

      const payload: SignalPayload = {
        active: true,
        value: numericVal,
        unit: isDigital ? '' : cfg.unit,
        signalType: cfg.signalType,
        stateLabel,
        stateName: resolvedStateName,
        stateCode: numericVal,
        sourceTag: cfg.tagId,
        sourceLabel: node.label,
      };

      nodeStates[nodeId] = {
        nodeId,
        active: isDigital ? numericVal >= 1 : cfg.signalType === 'VIRTUAL' ? numericVal !== 0 : true,
        isDriven,
        value: numericVal,
        unit: isDigital ? '' : cfg.unit,
        stateLabel,
        history: nextHistory,
        statusText: isDigital
          ? stateLabel!
          : isDriven
          ? `值：${numericVal}${cfg.unit}`
          : '發送 Event',
        detailText: `${cfg.tagId} · ${displayStr}`,
        consecutiveHits: 1,
        lastTriggeredAt: prev?.lastTriggeredAt ?? null,
        outputs: { out: payload },
      };

      trace.push({
        nodeId,
        nodeLabel: node.label,
        nodeType: 'point',
        active: true,
        valueDisplay: displayStr,
        summary: `${cfg.signalType} 點位 ${cfg.tagId}${isDriven ? ' (上游驅動)' : ' (輸入源)'} = ${displayStr}`,
      });
    }

    // 2. FORMULA / RULE NODE (bands / expression / compare)
    else if (node.type === 'formula') {
      const cfg = node.config as FormulaNodeConfig;
      const validPayloads = incomingPayloads.filter((p) => p.active && p.value !== null);

      if (cfg.formulaMode === 'bands') {
        const refPayload = validPayloads[0] || incomingPayloads.find((p) => p.value !== null);
        if (!refPayload || refPayload.value === null) {
          const emptyOut: SignalPayload = {
            active: false,
            value: null,
            unit: '',
            sourceTag: node.label,
            sourceLabel: node.label,
          };
          const outputs: Record<string, SignalPayload> = {
            out: emptyOut,
            state: emptyOut,
          };

          nodeStates[nodeId] = {
            nodeId,
            active: false,
            value: null,
            unit: '',
            history: prevHistory,
            statusText: '未接線',
            detailText: '請連接上游點位',
            consecutiveHits: 0,
            lastTriggeredAt: prev?.lastTriggeredAt ?? null,
            outputs,
          };
          trace.push({
            nodeId,
            nodeLabel: node.label,
            nodeType: 'formula',
            active: false,
            valueDisplay: '—',
            summary: '尚未連接上游點位，無法計算狀態區域',
          });
        } else {
          const numericInputs = validPayloads.map((p) => p.value as number);
          const val =
            numericInputs.length > 1
              ? aggregateMultiInputValues(numericInputs, cfg.multiInputAgg || 'first')
              : refPayload.value;
          const multiInputSummary =
            validPayloads.length > 1
              ? validPayloads
                  .map((p, idx) => `${getFormulaSlotAlias(idx)}=${p.value}`)
                  .join(' · ')
              : undefined;
          const nextHistory = recordHistory
            ? [...prevHistory, val].slice(-MAX_HISTORY_POINTS)
            : prevHistory.length > 0
            ? prevHistory
            : [val];

          const prevCommittedIdx = prev?.activeZoneId
            ? cfg.zones.findIndex((z) => z.id === prev.activeZoneId)
            : -1;

          const candidateIdx = resolveZoneIndexWithDeadband(
            val,
            cfg.thresholds,
            cfg.hysteresis || 0,
            prevCommittedIdx >= 0 ? prevCommittedIdx : undefined
          );

          const delayMs = Math.max(0, cfg.delaySec || 0) * 1000;
          let committedIdx = candidateIdx;
          let pendingKey: string | undefined;
          let pendingSinceMs: number | undefined;
          let pendingLabel: string | undefined;

          if (delayMs > 0 && prevCommittedIdx >= 0 && candidateIdx !== prevCommittedIdx) {
            const candKey = String(candidateIdx);
            const since = prev?.pendingKey === candKey && prev.pendingSinceMs !== undefined
              ? prev.pendingSinceMs
              : nowMs;
            const elapsed = nowMs - since;
            if (elapsed < delayMs) {
              committedIdx = prevCommittedIdx;
              pendingKey = candKey;
              pendingSinceMs = since;
              const targetZoneName = cfg.zones[candidateIdx]?.name || `區間${candidateIdx + 1}`;
              pendingLabel = `確認中 ${(elapsed / 1000).toFixed(1)}/${cfg.delaySec}s → ${targetZoneName}`;
            }
          }

          const matchedZone = cfg.zones[committedIdx] || cfg.zones[cfg.zones.length - 1];

          const unifiedOut: SignalPayload = {
            active: true,
            value: matchedZone?.code ?? val,
            unit: '',
            signalType: 'VIRTUAL',
            stateName: matchedZone?.name,
            stateCode: matchedZone?.code,
            stateLabel: matchedZone?.name,
            sourceTag: refPayload.sourceTag || node.label,
            sourceLabel: node.label,
          };

          const outputs: Record<string, SignalPayload> = {
            out: unifiedOut,
            state: unifiedOut,
          };

          if (emitAlerts && prev?.activeZoneId && matchedZone && prev.activeZoneId !== matchedZone.id) {
            newEvents.push({
              id: `evt-${nowMs}-${nodeId}-${Math.random().toString(36).slice(2, 6)}`,
              timestamp: nowMs,
              sourceTag: refPayload.sourceTag || node.label,
              nodeLabel: node.label,
              eventType: 'FORMULA_EVAL',
              summary: `閥值狀態切換：${prev.activeZoneName || '—'} → ${matchedZone.name} (輸出代碼 ${matchedZone.code})`,
            });
          }

          const valStr = `${val} ${refPayload.unit}`.trim();
          nodeStates[nodeId] = {
            nodeId,
            active: true,
            value: val,
            unit: refPayload.unit,
            stateLabel: matchedZone?.name,
            activeZoneId: matchedZone?.id,
            activeZoneName: matchedZone?.name,
            activeZoneCode: matchedZone?.code,
            history: nextHistory,
            statusText: pendingLabel
              ? pendingLabel
              : matchedZone
              ? `${matchedZone.name} (${matchedZone.code})`
              : '已計算',
            detailText: `${valStr} · 區間 ${getZoneRangeLabel(committedIdx, cfg.thresholds)}${
              cfg.hysteresis > 0 ? ` · 濾噪 ±${cfg.hysteresis}` : ''
            }`,
            inputSummary: multiInputSummary,
            consecutiveHits: 1,
            lastTriggeredAt: nowMs,
            pendingKey,
            pendingSinceMs,
            pendingLabel,
            outputs,
          };

          trace.push({
            nodeId,
            nodeLabel: node.label,
            nodeType: 'formula',
            active: true,
            valueDisplay: `${matchedZone?.name || '—'} (${matchedZone?.code ?? ''})`,
            summary: pendingLabel
              ? `輸入 ${valStr} 進入延遲確認 (${pendingLabel})，暫維持「${matchedZone?.name}」`
              : `輸入 ${valStr} 落入「${matchedZone?.name}」，輸出狀態代碼 ${matchedZone?.code}`,
          });
        }
      } else if (cfg.formulaMode === 'expression') {
        if (incomingPayloads.length === 0) {
          nodeStates[nodeId] = {
            nodeId,
            active: false,
            value: null,
            unit: '',
            history: prevHistory,
            statusText: '未接線',
            detailText: cfg.expression,
            consecutiveHits: 0,
            lastTriggeredAt: prev?.lastTriggeredAt ?? null,
            outputs: {
              out: { active: false, value: null, unit: '', sourceTag: node.label, sourceLabel: node.label },
            },
          };
          trace.push({
            nodeId,
            nodeLabel: node.label,
            nodeType: 'formula',
            active: false,
            valueDisplay: '—',
            summary: `公式 y = ${cfg.expression} (等待上游點位接線)`,
          });
        } else {
          const vars: Record<string, number> = {};
          const nums = incomingPayloads.map((p) => p.value ?? 0);
          vars.x = nums[0] ?? 0;
          vars.a = nums[0] ?? 0;
          vars.b = nums[1] ?? 0;
          vars.c = nums[2] ?? 0;
          vars.d = nums[3] ?? 0;
          nums.forEach((nVal, i) => {
            vars[`x${i + 1}`] = nVal;
          });
          incomingPayloads.forEach((payload, i) => {
            const safeTag = sanitizeTagVariableName(payload.sourceTag || '');
            if (safeTag && !(safeTag in vars)) {
              vars[safeTag] = nums[i] ?? 0;
            }
          });

          const inputSummary = incomingPayloads
            .map((p, idx) => `${getFormulaSlotAlias(idx)}=${p.value ?? 0}`)
            .join(' · ');

          const evalRes = evaluateFormulaExpression(cfg.expression, vars);
          if (!evalRes.ok) {
            nodeStates[nodeId] = {
              nodeId,
              active: false,
              value: null,
              unit: '',
              history: prevHistory,
              statusText: '公式錯誤',
              detailText: evalRes.error,
              inputSummary,
              formulaError: evalRes.error,
              consecutiveHits: 0,
              lastTriggeredAt: prev?.lastTriggeredAt ?? null,
              outputs: {
                out: { active: false, value: null, unit: '', sourceTag: node.label, sourceLabel: node.label },
              },
            };
            trace.push({
              nodeId,
              nodeLabel: node.label,
              nodeType: 'formula',
              active: false,
              valueDisplay: '錯誤',
              summary: `公式語法錯誤：${evalRes.error}`,
            });
          } else {
            const candidateVal = evalRes.value;
            const delayMs = Math.max(0, cfg.delaySec || 0) * 1000;
            let outVal = candidateVal;
            let pendingKey: string | undefined;
            let pendingSinceMs: number | undefined;
            let pendingLabel: string | undefined;

            if (
              delayMs > 0 &&
              prev &&
              prev.value !== null &&
              Math.abs(candidateVal - prev.value) >= 1e-6
            ) {
              const candKey = String(candidateVal);
              const since = prev.pendingKey === candKey && prev.pendingSinceMs !== undefined
                ? prev.pendingSinceMs
                : nowMs;
              const elapsed = nowMs - since;
              if (elapsed < delayMs) {
                outVal = prev.value;
                pendingKey = candKey;
                pendingSinceMs = since;
                pendingLabel = `延遲確認 ${(elapsed / 1000).toFixed(1)}/${cfg.delaySec}s`;
              }
            }

            const lead = incomingPayloads[0];
            const outStateName = cfg.outputStateLabel.trim() || lead?.stateName;

            if (emitAlerts && prev && prev.value !== outVal) {
              newEvents.push({
                id: `evt-${nowMs}-${nodeId}-${Math.random().toString(36).slice(2, 6)}`,
                timestamp: nowMs,
                sourceTag: lead?.sourceTag || node.label,
                nodeLabel: node.label,
                eventType: 'FORMULA_EVAL',
                summary: `公式 (${cfg.expression}) 計算結果：${prev.value ?? '—'} → ${outVal}`,
              });
            }

            nodeStates[nodeId] = {
              nodeId,
              active: outVal !== 0,
              value: outVal,
              unit: '',
              stateLabel: outStateName,
              history: prevHistory,
              statusText: pendingLabel || `結果：${outVal}`,
              detailText: `${cfg.expression} = ${outVal}`,
              inputSummary,
              consecutiveHits: 1,
              lastTriggeredAt: nowMs,
              pendingKey,
              pendingSinceMs,
              pendingLabel,
              outputs: {
                out: {
                  active: true,
                  value: outVal,
                  unit: '',
                  stateName: outStateName,
                  stateCode: outVal,
                  stateLabel: outStateName,
                  sourceTag: lead?.sourceTag || node.label,
                  sourceLabel: node.label,
                },
              },
            };

            trace.push({
              nodeId,
              nodeLabel: node.label,
              nodeType: 'formula',
              active: outVal !== 0,
              valueDisplay: `${outVal}`,
              summary: pendingLabel
                ? `計算 ${cfg.expression} (${inputSummary}) → ${candidateVal} (${pendingLabel})`
                : `計算 ${cfg.expression} (${inputSummary}) → 輸出 ${outVal}`,
            });
          }
        }
      } else {
        // 'compare' mode
        if (incomingPayloads.length === 0) {
          nodeStates[nodeId] = {
            nodeId,
            active: false,
            value: null,
            unit: '',
            history: prevHistory,
            statusText: '未接線',
            detailText: '請連接上游點位',
            consecutiveHits: 0,
            lastTriggeredAt: prev?.lastTriggeredAt ?? null,
            outputs: {
              true: { active: false, value: cfg.falseValue, unit: '', sourceTag: '', sourceLabel: node.label },
              false: { active: false, value: cfg.falseValue, unit: '', sourceTag: '', sourceLabel: node.label },
            },
          };
          trace.push({
            nodeId,
            nodeLabel: node.label,
            nodeType: 'formula',
            active: false,
            valueDisplay: '—',
            summary: '尚未連接上游輸入點位',
          });
        } else {
          const activeInputs = incomingPayloads.filter((p) => p.active);
          const refPayload = validPayloads[0] || incomingPayloads[0];
          let rawMatched = false;

          if (activeInputs.length > 0) {
            const evaluations = activeInputs.map((p) =>
              evaluatePayloadAgainstCompare(p, cfg, Boolean(prev?.active))
            );
            rawMatched =
              cfg.combinator === 'AND'
                ? evaluations.every(Boolean) && activeInputs.length === incomingPayloads.length
                : evaluations.some(Boolean);
          }

          const hits = rawMatched ? (prev?.consecutiveHits ?? 0) + 1 : 0;
          const required = Math.max(1, cfg.consecutiveRequired || 1);
          const delayMs = Math.max(0, cfg.delaySec || 0) * 1000;
          let passed = rawMatched && hits >= required;
          let pendingKey: string | undefined;
          let pendingSinceMs: number | undefined;
          let pendingLabel: string | undefined;

          if (passed && !prev?.active && delayMs > 0) {
            const since = prev?.pendingKey === 'true' && prev.pendingSinceMs !== undefined
              ? prev.pendingSinceMs
              : nowMs;
            const elapsed = nowMs - since;
            if (elapsed < delayMs) {
              passed = false;
              pendingKey = 'true';
              pendingSinceMs = since;
              pendingLabel = `延遲 ${(elapsed / 1000).toFixed(1)}/${cfg.delaySec}s`;
            }
          }

          const valStr = refPayload.stateName
            ? `${refPayload.stateName}${refPayload.value !== null ? ` (${refPayload.value})` : ''}`
            : refPayload.value !== null
            ? `${refPayload.value} ${refPayload.unit}`.trim()
            : '—';

          nodeStates[nodeId] = {
            nodeId,
            active: passed,
            value: refPayload.value,
            unit: refPayload.unit,
            stateLabel: refPayload.stateName ?? refPayload.stateLabel,
            history: prevHistory,
            statusText: passed
              ? '符合條件'
              : pendingLabel
              ? pendingLabel
              : rawMatched
              ? `累計中 (${hits}/${required})`
              : '未觸發',
            detailText: formatFormulaSummary(cfg),
            consecutiveHits: hits,
            lastTriggeredAt: passed ? nowMs : (prev?.lastTriggeredAt ?? null),
            pendingKey,
            pendingSinceMs,
            pendingLabel,
            outputs: {
              true: {
                active: passed,
                value: passed ? cfg.trueValue : cfg.falseValue,
                unit: refPayload.unit,
                signalType: refPayload.signalType,
                stateLabel: refPayload.stateLabel,
                stateName: refPayload.stateName,
                stateCode: passed ? cfg.trueValue : cfg.falseValue,
                sourceTag: refPayload.sourceTag || node.label,
                sourceLabel: node.label,
              },
              false: {
                active: !passed && activeInputs.length > 0,
                value: !passed ? cfg.trueValue : cfg.falseValue,
                unit: refPayload.unit,
                signalType: refPayload.signalType,
                stateLabel: refPayload.stateLabel,
                stateName: refPayload.stateName,
                stateCode: !passed ? cfg.trueValue : cfg.falseValue,
                sourceTag: refPayload.sourceTag || node.label,
                sourceLabel: node.label,
              },
            },
          };

          trace.push({
            nodeId,
            nodeLabel: node.label,
            nodeType: 'formula',
            active: passed,
            valueDisplay: valStr,
            summary: `${formatFormulaSummary(cfg)} → ${
              passed ? '符合 (True)' : pendingLabel ? `${pendingLabel} 確認中` : '未符合 (False)'
            }`,
          });
        }
      }
    }

    // 3. ALERT (FINITE STATE MACHINE MONITORING A POINT'S STATE)
    else if (node.type === 'alert') {
      const cfg = node.config as AlertNodeConfig;
      const leadPayload = incomingPayloads.find((p) => p.active) || incomingPayloads[0];

      const prevFsm: FsmState = prev?.fsmState || 'NORMAL';
      const prevVal = prev?.prevObservedValue ?? null;
      const prevState = prev?.prevObservedState;

      const currentVal = leadPayload?.value ?? null;
      const currentStateName =
        leadPayload?.stateName ||
        leadPayload?.stateLabel ||
        (currentVal !== null ? `${currentVal}` : '待機');
      const sourceStr = leadPayload?.sourceTag || leadPayload?.sourceLabel || '監視點位';
      const unitStr =
        leadPayload?.signalType === 'DI' || leadPayload?.signalType === 'DO'
          ? ''
          : leadPayload?.unit || '';

      let isConditionAbnormal = false;
      if (leadPayload && leadPayload.active) {
        if (cfg.watchMode === 'nonzero') {
          isConditionAbnormal = currentVal !== null && currentVal !== 0;
        } else if (cfg.watchMode === 'equals_code') {
          isConditionAbnormal = currentVal !== null && Math.abs(currentVal - cfg.targetCode) < 1e-6;
        } else if (cfg.watchMode === 'equals_state') {
          isConditionAbnormal = currentStateName.trim() === cfg.targetStateName.trim();
        } else if (cfg.watchMode === 'any_change') {
          isConditionAbnormal = currentVal !== null && currentVal !== 0;
        }
      }

      const hasChanged =
        prev !== undefined &&
        (prevVal !== currentVal || prevState !== currentStateName);

      let nextFsm: FsmState = prevFsm;
      let shouldEmitAlert = false;
      let transitionNote = prev?.lastTransition || '尚未發生轉移';
      const delayMs = Math.max(0, cfg.delaySec || 0) * 1000;
      let pendingKey: string | undefined;
      let pendingSinceMs: number | undefined;
      let pendingLabel: string | undefined;

      if (incomingPayloads.length === 0) {
        nextFsm = 'NORMAL';
      } else if (cfg.watchMode === 'any_change') {
        if (hasChanged) {
          if (isConditionAbnormal) {
            if (delayMs > 0) {
              const since = prev?.pendingKey === 'alarm' && prev.pendingSinceMs !== undefined
                ? prev.pendingSinceMs
                : nowMs;
              const elapsed = nowMs - since;
              if (elapsed < delayMs) {
                pendingKey = 'alarm';
                pendingSinceMs = since;
                pendingLabel = `延遲觸發 ${(elapsed / 1000).toFixed(1)}/${cfg.delaySec}s`;
              } else {
                nextFsm = 'ALARM_UNACK';
                shouldEmitAlert = true;
                transitionNote = `${prevState ?? '初始'}(${prevVal ?? '—'}) → ${currentStateName}(${currentVal ?? '—'})`;
              }
            } else {
              nextFsm = 'ALARM_UNACK';
              shouldEmitAlert = true;
              transitionNote = `${prevState ?? '初始'}(${prevVal ?? '—'}) → ${currentStateName}(${currentVal ?? '—'})`;
            }
          } else {
            nextFsm =
              cfg.latching && (prevFsm === 'ALARM_UNACK' || prevFsm === 'ALARM_ACK')
                ? 'CLEARED_UNACK'
                : 'NORMAL';
            transitionNote = `${prevState ?? '異常'} → ${currentStateName} (復歸)`;
          }
        } else if (prevFsm === 'NORMAL' && isConditionAbnormal) {
          if (delayMs > 0) {
            const since = prev?.pendingKey === 'alarm' && prev.pendingSinceMs !== undefined
              ? prev.pendingSinceMs
              : nowMs;
            const elapsed = nowMs - since;
            if (elapsed < delayMs) {
              pendingKey = 'alarm';
              pendingSinceMs = since;
              pendingLabel = `延遲觸發 ${(elapsed / 1000).toFixed(1)}/${cfg.delaySec}s`;
            } else if (emitAlerts) {
              nextFsm = 'ALARM_UNACK';
              shouldEmitAlert = true;
              transitionNote = `NORMAL → ${currentStateName}(${currentVal ?? '—'})`;
            }
          } else if (emitAlerts) {
            nextFsm = 'ALARM_UNACK';
            shouldEmitAlert = true;
            transitionNote = `NORMAL → ${currentStateName}(${currentVal ?? '—'})`;
          }
        }
      } else {
        // Watch specific point state / non-zero condition
        if (isConditionAbnormal) {
          if (prevFsm === 'NORMAL' || prevFsm === 'CLEARED_UNACK') {
            if (delayMs > 0) {
              const since = prev?.pendingKey === 'alarm' && prev.pendingSinceMs !== undefined
                ? prev.pendingSinceMs
                : nowMs;
              const elapsed = nowMs - since;
              if (elapsed < delayMs) {
                pendingKey = 'alarm';
                pendingSinceMs = since;
                pendingLabel = `延遲觸發 ${(elapsed / 1000).toFixed(1)}/${cfg.delaySec}s`;
              } else {
                nextFsm = 'ALARM_UNACK';
                shouldEmitAlert = true;
                transitionNote = `${prevFsm} → ALARM_UNACK (${currentStateName})`;
              }
            } else {
              nextFsm = 'ALARM_UNACK';
              shouldEmitAlert = true;
              transitionNote = `${prevFsm} → ALARM_UNACK (${currentStateName})`;
            }
          } else if (hasChanged) {
            transitionNote = `${prevState ?? '—'} → ${currentStateName}`;
          }
        } else {
          if (prevFsm === 'ALARM_UNACK' || prevFsm === 'ALARM_ACK') {
            nextFsm = cfg.latching ? 'CLEARED_UNACK' : 'NORMAL';
            transitionNote = `${prevFsm} → ${nextFsm}`;
          }
        }
      }

      const valueStr =
        leadPayload?.stateLabel &&
        (leadPayload.signalType === 'DI' || leadPayload.signalType === 'DO')
          ? leadPayload.stateLabel
          : currentVal !== null
          ? `${currentVal}`
          : '—';

      const renderedMessage = cfg.messageTemplate
        .replace(/\{\{value\}\}/g, valueStr)
        .replace(/\{\{unit\}\}/g, unitStr)
        .replace(/\{\{source\}\}/g, sourceStr)
        .replace(/\{\{state\}\}/g, currentStateName);

      let lastTriggeredAt = prev?.lastTriggeredAt ?? null;
      const cooldownMs = Math.max(0, cfg.cooldownSec || 0) * 1000;

      if (emitAlerts && prevFsm !== nextFsm) {
        newEvents.push({
          id: `evt-${nowMs}-${nodeId}-fsm`,
          timestamp: nowMs,
          sourceTag: sourceStr,
          nodeLabel: node.label,
          eventType: 'FSM_TRANSITION',
          summary: `點位 ${sourceStr} 狀態機轉移：${prevFsm} → ${nextFsm} (${transitionNote})`,
        });
      }

      if (shouldEmitAlert && emitAlerts) {
        const cooldownElapsed =
          lastTriggeredAt === null || nowMs - lastTriggeredAt >= cooldownMs;
        if (cooldownElapsed || prevFsm !== nextFsm) {
          lastTriggeredAt = nowMs;
          newAlerts.push({
            id: `alert-${nowMs}-${nodeId}-${Math.random().toString(36).slice(2, 6)}`,
            nodeId,
            alertTitle: cfg.alertTitle || node.label,
            severity: cfg.severity,
            message: renderedMessage,
            sourceTag: sourceStr,
            valueDisplay: `${valueStr} ${unitStr}`.trim(),
            fsmTransition: transitionNote,
            channels: cfg.channels,
            timestamp: nowMs,
            acknowledged: false,
          });
        }
      }

      const isAlarmActive = nextFsm !== 'NORMAL';
      nodeStates[nodeId] = {
        nodeId,
        active: isAlarmActive,
        value: currentVal,
        unit: unitStr,
        stateLabel: currentStateName,
        history: prevHistory,
        fsmState: nextFsm,
        prevObservedValue: currentVal,
        prevObservedState: currentStateName,
        lastTransition: transitionNote,
        statusText:
          incomingPayloads.length === 0
            ? '未接線'
            : pendingLabel || FSM_STATE_LABELS[nextFsm],
        detailText: isAlarmActive
          ? renderedMessage
          : pendingLabel
          ? `監視點位 ${sourceStr} · ${pendingLabel}`
          : `監視點位 ${sourceStr} · ${FSM_STATE_LABELS[nextFsm]}`,
        consecutiveHits: isAlarmActive ? (prev?.consecutiveHits ?? 0) + 1 : 0,
        lastTriggeredAt,
        pendingKey,
        pendingSinceMs,
        pendingLabel,
        outputs: {},
      };

      trace.push({
        nodeId,
        nodeLabel: node.label,
        nodeType: 'alert',
        active: isAlarmActive,
        valueDisplay: nextFsm,
        summary: `監視點位 ${sourceStr} [${FSM_STATE_LABELS[nextFsm]}] · ${transitionNote}`,
      });
    }
  }

  for (const edge of edges) {
    const srcState = nodeStates[edge.sourceId];
    const tgtNode = nodeMap.get(edge.targetId);
    const payload = srcState?.outputs[edge.sourcePort];
    let displayText = '';
    if (payload) {
      if (payload.signalType === 'VIRTUAL' && payload.stateName) {
        displayText = `${payload.stateName}=${payload.value ?? ''}`;
      } else if (payload.stateLabel && (payload.signalType === 'DI' || payload.signalType === 'DO')) {
        displayText = payload.stateLabel;
      } else if (payload.value !== null && payload.value !== undefined) {
        displayText = `${payload.value}${payload.unit}`;
      }
      if (tgtNode?.type === 'formula') {
        const tgtInEdges = incomingEdgesMap.get(edge.targetId) || [];
        if (tgtInEdges.length > 1) {
          const slotIdx = tgtInEdges.findIndex((e) => e.id === edge.id);
          if (slotIdx >= 0) {
            displayText = `${getFormulaSlotAlias(slotIdx)} = ${displayText}`;
          }
        }
      }
    }
    edgeStates[edge.id] = {
      edgeId: edge.id,
      active: Boolean(payload?.active),
      value: payload?.value ?? null,
      unit: payload?.unit ?? '',
      displayText,
    };
  }

  return { nodeStates, edgeStates, trace, newAlerts, newEvents };
}
