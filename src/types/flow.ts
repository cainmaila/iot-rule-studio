export type NodeType = 'point' | 'formula' | 'alert';

export type PortId = string;

export type PointSignalType = 'AI' | 'DI' | 'VIRTUAL' | 'AO' | 'DO';

export type WaveformMode = 'manual' | 'sine' | 'random' | 'spike';

export type FormulaMode = 'bands' | 'expression' | 'compare';

export type MultiInputAggregation = 'first' | 'avg' | 'max' | 'min' | 'sum' | 'diff';

export type ThresholdZoneColor = 'critical' | 'warning' | 'normal' | 'info' | 'neutral';

export interface ThresholdZone {
  id: string;
  name: string;
  code: number;
  color: ThresholdZoneColor;
}

export type RuleCompareTarget = 'value' | 'stateName' | 'stateCode';

export type RuleOperator =
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'eq'
  | 'neq'
  | 'between'
  | 'outside';

export type LogicCombinator = 'AND' | 'OR';

export type AlertSeverity = 'info' | 'warning' | 'critical';

export type FsmState = 'NORMAL' | 'ALARM_UNACK' | 'ALARM_ACK' | 'CLEARED_UNACK';

export type AlertWatchMode =
  | 'nonzero'
  | 'equals_code'
  | 'equals_state'
  | 'any_change';

export interface PointNodeConfig {
  signalType: PointSignalType;
  tagId: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onLabel: string;
  offLabel: string;
  waveform: WaveformMode;
}

export interface FormulaNodeConfig {
  formulaMode: FormulaMode;
  // 1) 'bands' mode: horizontal threshold lines on chart
  thresholds: number[];
  zones: ThresholdZone[];
  chartMin: number;
  chartMax: number;
  multiInputAgg?: MultiInputAggregation;
  // 2) 'expression' mode: custom formula like "a - b" or "avg(a, b)"
  expression: string;
  outputStateLabel: string;
  // 3) 'compare' mode: condition / state match
  compareTarget: RuleCompareTarget;
  operator: RuleOperator;
  threshold: number;
  thresholdMax: number;
  targetStateName: string;
  hysteresis: number;
  delaySec: number;
  combinator: LogicCombinator;
  consecutiveRequired: number;
  trueValue: number;
  falseValue: number;
}

export interface AlertNodeConfig {
  severity: AlertSeverity;
  alertTitle: string;
  messageTemplate: string;
  channels: string[];
  cooldownSec: number;
  delaySec: number;
  watchMode: AlertWatchMode;
  targetCode: number;
  targetStateName: string;
  latching: boolean;
}

export interface FlowNode {
  id: string;
  type: NodeType;
  label: string;
  description?: string;
  x: number;
  y: number;
  config: PointNodeConfig | FormulaNodeConfig | AlertNodeConfig;
}

export interface FlowEdge {
  id: string;
  sourceId: string;
  sourcePort: string;
  targetId: string;
  targetPort: 'in';
}

export interface SignalPayload {
  active: boolean;
  value: number | null;
  unit: string;
  signalType?: PointSignalType;
  stateLabel?: string;
  stateName?: string;
  stateCode?: number;
  sourceTag: string;
  sourceLabel: string;
}

export interface NodeRuntimeState {
  nodeId: string;
  active: boolean;
  isDriven?: boolean;
  value: number | null;
  unit: string;
  stateLabel?: string;
  activeZoneId?: string;
  activeZoneName?: string;
  activeZoneCode?: number;
  history: number[];
  statusText: string;
  detailText: string;
  inputSummary?: string;
  formulaError?: string;
  consecutiveHits: number;
  lastTriggeredAt: number | null;
  pendingKey?: string;
  pendingSinceMs?: number;
  pendingLabel?: string;
  fsmState?: FsmState;
  prevObservedValue?: number | null;
  prevObservedState?: string;
  lastTransition?: string;
  outputs: Record<string, SignalPayload>;
}

export interface EdgeRuntimeState {
  edgeId: string;
  active: boolean;
  value: number | null;
  unit: string;
  displayText: string;
}

export interface AlertLogEntry {
  id: string;
  nodeId: string;
  alertTitle: string;
  severity: AlertSeverity;
  message: string;
  sourceTag: string;
  valueDisplay: string;
  fsmTransition?: string;
  channels: string[];
  timestamp: number;
  acknowledged: boolean;
}

export interface FlowEventEntry {
  id: string;
  timestamp: number;
  sourceTag: string;
  nodeLabel: string;
  eventType: 'POINT_EVENT' | 'FORMULA_EVAL' | 'FSM_TRANSITION';
  summary: string;
}

export interface EvaluationTraceStep {
  nodeId: string;
  nodeLabel: string;
  nodeType: NodeType;
  active: boolean;
  valueDisplay: string;
  summary: string;
}

export interface FlowPreset {
  id: string;
  name: string;
  summary: string;
  nodes: FlowNode[];
  edges: FlowEdge[];
}
