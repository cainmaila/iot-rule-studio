import React from 'react';
import {
  Activity,
  BellRing,
  Cpu,
  FunctionSquare,
  GitBranch,
  Layers,
  Plus,
  Sparkles,
  ToggleRight,
} from 'lucide-react';
import { CreateNodeOptions } from '../data/presets';
import { FlowNode, NodeType, PointNodeConfig } from '../types/flow';

interface NodePaletteProps {
  nodes: FlowNode[];
  edgeCount: number;
  onAddNode: (type: NodeType, options?: CreateNodeOptions) => void;
}

interface PaletteItem {
  key: string;
  type: NodeType;
  options?: CreateNodeOptions;
  title: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
}

const POINT_ITEMS: PaletteItem[] = [
  {
    key: 'point-ai',
    type: 'point',
    options: { signalType: 'AI' },
    title: 'AI 類比',
    hint: '連續數值點位',
    icon: Activity,
    iconColor: 'text-blue-600',
  },
  {
    key: 'point-di',
    type: 'point',
    options: { signalType: 'DI' },
    title: 'DI 數位',
    hint: '0 / 1 接點',
    icon: ToggleRight,
    iconColor: 'text-indigo-600',
  },
  {
    key: 'point-virtual',
    type: 'point',
    options: { signalType: 'VIRTUAL' },
    title: 'VP 虛擬點',
    hint: '公式狀態結果',
    icon: Sparkles,
    iconColor: 'text-violet-600',
  },
  {
    key: 'point-ao',
    type: 'point',
    options: { signalType: 'AO' },
    title: 'AO 類比出',
    hint: '類比控制輸出',
    icon: Cpu,
    iconColor: 'text-emerald-600',
  },
  {
    key: 'point-do',
    type: 'point',
    options: { signalType: 'DO' },
    title: 'DO 數位出',
    hint: '繼電器開關',
    icon: ToggleRight,
    iconColor: 'text-teal-600',
  },
];

const FORMULA_ITEMS: PaletteItem[] = [
  {
    key: 'formula-bands',
    type: 'formula',
    options: { formulaMode: 'bands' },
    title: '閥值狀態圖表',
    hint: '以橫線劃分 HIHI ~ LOLO 並輸出虛擬點位',
    icon: Layers,
    iconColor: 'text-amber-600',
  },
  {
    key: 'formula-expression',
    type: 'formula',
    options: { formulaMode: 'expression' },
    title: '自訂運算公式',
    hint: '數學或三元邏輯 (如 x >= 1 ? 1 : 0)',
    icon: FunctionSquare,
    iconColor: 'text-amber-600',
  },
  {
    key: 'formula-compare',
    type: 'formula',
    options: { formulaMode: 'compare' },
    title: '條件 / 狀態比對',
    hint: '比對數值或狀態名，分出「符合 / 未符合」',
    icon: GitBranch,
    iconColor: 'text-orange-600',
  },
];

const ALERT_ITEM: PaletteItem = {
  key: 'alert',
  type: 'alert',
  title: 'Alert 狀態機 (FSM)',
  hint: '監視目標點位的狀態變化並追蹤告警確認',
  icon: BellRing,
  iconColor: 'text-red-600',
};

export const NodePalette: React.FC<NodePaletteProps> = ({
  nodes,
  edgeCount,
  onAddNode,
}) => {
  const pointCount = nodes.filter((n) => n.type === 'point').length;
  const vpCount = nodes.filter(
    (n) => n.type === 'point' && (n.config as PointNodeConfig).signalType === 'VIRTUAL'
  ).length;
  const formulaCount = nodes.filter((n) => n.type === 'formula').length;
  const alertCount = nodes.filter((n) => n.type === 'alert').length;

  const handleDragStart = (
    e: React.DragEvent<HTMLButtonElement>,
    item: PaletteItem
  ) => {
    e.dataTransfer.setData('application/iot-node-type', item.type);
    if (item.options) {
      e.dataTransfer.setData('application/iot-node-options', JSON.stringify(item.options));
    }
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <aside className="w-60 shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between overflow-y-auto">
      <div className="p-4 space-y-5">
        {/* Section 1: Points */}
        <section className="space-y-2">
          <div>
            <h2 className="text-xs font-bold text-slate-900">1. 點位 (輸入 / 輸出)</h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              未接上游可手動模擬，接上公式則自動寫入。
            </p>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {POINT_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  draggable
                  onDragStart={(e) => handleDragStart(e, item)}
                  onClick={() => onAddNode(item.type, item.options)}
                  className="text-left p-2 rounded-lg border border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50/30 transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${item.iconColor}`} aria-hidden="true" />
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {item.title}
                      </span>
                    </div>
                    <Plus
                      className="w-3 h-3 text-slate-300 group-hover:text-blue-600 shrink-0"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1 truncate">{item.hint}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Section 2: Formulas */}
        <section className="space-y-2">
          <div>
            <h2 className="text-xs font-bold text-slate-900">2. 公式與規則</h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              將上游點位轉換為新的虛擬點位或條件訊號。
            </p>
          </div>
          <div className="space-y-1.5">
            {FORMULA_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  draggable
                  onDragStart={(e) => handleDragStart(e, item)}
                  onClick={() => onAddNode(item.type, item.options)}
                  className="w-full text-left p-2.5 rounded-lg border border-slate-200 bg-white hover:border-amber-300 hover:bg-amber-50/30 transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${item.iconColor}`} aria-hidden="true" />
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {item.title}
                      </span>
                    </div>
                    <Plus
                      className="w-3.5 h-3.5 text-slate-300 group-hover:text-amber-600 shrink-0"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">{item.hint}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Section 3: Alert FSM */}
        <section className="space-y-2">
          <div>
            <h2 className="text-xs font-bold text-slate-900">3. 告警狀態機</h2>
          </div>
          <button
            type="button"
            draggable
            onDragStart={(e) => handleDragStart(e, ALERT_ITEM)}
            onClick={() => onAddNode(ALERT_ITEM.type)}
            className="w-full text-left p-2.5 rounded-lg border border-slate-200 bg-white hover:border-red-300 hover:bg-red-50/30 transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <BellRing className={`w-3.5 h-3.5 shrink-0 ${ALERT_ITEM.iconColor}`} aria-hidden="true" />
                <span className="text-xs font-semibold text-slate-900 truncate">
                  {ALERT_ITEM.title}
                </span>
              </div>
              <Plus
                className="w-3.5 h-3.5 text-slate-300 group-hover:text-red-600 shrink-0"
                aria-hidden="true"
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-1 leading-snug">{ALERT_ITEM.hint}</p>
          </button>
        </section>
      </div>

      <div className="p-3.5 border-t border-slate-200 bg-slate-50/60 text-[11px] text-slate-500 tabular-nums">
        點位 {pointCount} (虛擬 {vpCount}) · 公式 {formulaCount} · Alert {alertCount} · 連線 {edgeCount}
      </div>
    </aside>
  );
};
