import React, { useCallback, useRef, useState } from 'react';
import { Maximize2, Minus, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { CreateNodeOptions } from '../data/presets';
import {
  EdgeRuntimeState,
  FlowEdge,
  FlowNode,
  NodeRuntimeState,
  NodeType,
} from '../types/flow';
import { FlowNodeCard, getPortOffset, NODE_WIDTH } from './FlowNodeCard';

interface FlowCanvasProps {
  nodes: FlowNode[];
  edges: FlowEdge[];
  nodeStates: Record<string, NodeRuntimeState>;
  edgeStates: Record<string, EdgeRuntimeState>;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectNode: (id: string | null) => void;
  onSelectEdge: (id: string | null) => void;
  onMoveNode: (id: string, x: number, y: number) => void;
  onDropNewNode: (type: NodeType, x: number, y: number, options?: CreateNodeOptions) => void;
  onConnectEdge: (
    sourceId: string,
    sourcePort: string,
    targetId: string
  ) => void;
  onDeleteEdge: (edgeId: string) => void;
  onUpdateInputValue: (nodeId: string, value: number) => void;
  onAcknowledgeAlertFsm?: (nodeId: string) => void;
  fitTrigger?: number;
}

interface WireDraft {
  sourceId: string;
  sourcePort: string;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

function buildBezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = x2 - x1;
  if (dx < 24) {
    // Wraparound S-curve routing through the horizontal gutter between rows
    const gutterY = (y1 + y2) / 2;
    const midX = (x1 + x2) / 2;
    const swing = 68;
    return `M ${x1} ${y1} C ${x1 + swing} ${y1}, ${x1 + swing} ${gutterY}, ${midX} ${gutterY} C ${x2 - swing} ${gutterY}, ${x2 - swing} ${y2}, ${x2} ${y2}`;
  }
  const controlOffset = Math.max(48, Math.min(160, dx * 0.48));
  return `M ${x1} ${y1} C ${x1 + controlOffset} ${y1}, ${x2 - controlOffset} ${y2}, ${x2} ${y2}`;
}

export const FlowCanvas: React.FC<FlowCanvasProps> = ({
  nodes,
  edges,
  nodeStates,
  edgeStates,
  selectedNodeId,
  selectedEdgeId,
  onSelectNode,
  onSelectEdge,
  onMoveNode,
  onDropNewNode,
  onConnectEdge,
  onDeleteEdge,
  onUpdateInputValue,
  onAcknowledgeAlertFsm,
  fitTrigger = 0,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState({ x: 32, y: 24 });
  const [zoom, setZoom] = useState(0.85);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [showGuide, setShowGuide] = useState(true);

  const [draggingNode, setDraggingNode] = useState<{
    id: string;
    startPointerX: number;
    startPointerY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const [panning, setPanning] = useState<{
    startPointerX: number;
    startPointerY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  const [wireDraft, setWireDraft] = useState<WireDraft | null>(null);

  const clientToCanvas = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom]
  );

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    onSelectNode(null);
    onSelectEdge(null);
    setPanning({
      startPointerX: e.clientX,
      startPointerY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    });
  };

  const handleStartDragNode = (e: React.PointerEvent, id: string) => {
    const node = nodes.find((n) => n.id === id);
    if (!node) return;
    setDraggingNode({
      id,
      startPointerX: e.clientX,
      startPointerY: e.clientY,
      origX: node.x,
      origY: node.y,
    });
  };

  const handleStartWire = (
    e: React.PointerEvent,
    nodeId: string,
    portId: string
  ) => {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const offset = getPortOffset(node, portId);
    const startX = node.x + offset.x;
    const startY = node.y + offset.y;
    const cursor = clientToCanvas(e.clientX, e.clientY);
    setWireDraft({
      sourceId: nodeId,
      sourcePort: portId,
      startX,
      startY,
      currentX: cursor.x,
      currentY: cursor.y,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingNode) {
      const dx = (e.clientX - draggingNode.startPointerX) / zoom;
      const dy = (e.clientY - draggingNode.startPointerY) / zoom;
      let nextX = draggingNode.origX + dx;
      let nextY = draggingNode.origY + dy;
      if (snapToGrid) {
        nextX = Math.round(nextX / 16) * 16;
        nextY = Math.round(nextY / 16) * 16;
      }
      onMoveNode(draggingNode.id, nextX, nextY);
    } else if (panning) {
      setPan({
        x: panning.origPanX + (e.clientX - panning.startPointerX),
        y: panning.origPanY + (e.clientY - panning.startPointerY),
      });
    } else if (wireDraft) {
      const cursor = clientToCanvas(e.clientX, e.clientY);
      setWireDraft((prev) =>
        prev ? { ...prev, currentX: cursor.x, currentY: cursor.y } : null
      );
    }
  };

  const handlePointerUp = () => {
    setDraggingNode(null);
    setPanning(null);
    setWireDraft(null);
  };

  const handleCompleteWire = (targetId: string) => {
    if (wireDraft && wireDraft.sourceId !== targetId) {
      onConnectEdge(wireDraft.sourceId, wireDraft.sourcePort, targetId);
    }
    setWireDraft(null);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      const factor = e.deltaY < 0 ? 1.07 : 0.93;
      const nextZoom = Math.min(1.6, Math.max(0.45, Number((zoom * factor).toFixed(2))));
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const ratio = nextZoom / zoom;
        setPan({
          x: mx - (mx - pan.x) * ratio,
          y: my - (my - pan.y) * ratio,
        });
      }
      setZoom(nextZoom);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const type = e.dataTransfer.getData('application/iot-node-type') as NodeType;
    if (!type) return;
    let options: CreateNodeOptions | undefined;
    const rawOptions = e.dataTransfer.getData('application/iot-node-options');
    if (rawOptions) {
      try {
        options = JSON.parse(rawOptions) as CreateNodeOptions;
      } catch {
        options = undefined;
      }
    }
    const pos = clientToCanvas(e.clientX, e.clientY);
    onDropNewNode(type, Math.round(pos.x - NODE_WIDTH / 2), Math.round(pos.y - 40), options);
  };

  const handleFitView = useCallback(() => {
    if (nodes.length === 0) {
      setPan({ x: 32, y: 24 });
      setZoom(1);
      return;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));
    const maxX = Math.max(...nodes.map((n) => n.x + NODE_WIDTH));
    const maxY = Math.max(...nodes.map((n) => n.y + 235));
    const contentW = Math.max(300, maxX - minX);
    const contentH = Math.max(200, maxY - minY);
    const fitZoom = Math.min(
      1.0,
      Math.max(0.5, Math.min((rect.width - 72) / contentW, (rect.height - 96) / contentH))
    );
    setZoom(Number(fitZoom.toFixed(2)));
    setPan({
      x: (rect.width - contentW * fitZoom) / 2 - minX * fitZoom,
      y: Math.max(48, (rect.height - contentH * fitZoom) / 2 - minY * fitZoom + 14),
    });
  }, [nodes]);

  React.useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      handleFitView();
    });
    return () => window.cancelAnimationFrame(id);
    // Only auto-fit on initial mount or explicit fitTrigger change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitTrigger]);

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  return (
    <div
      ref={containerRef}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onWheel={handleWheel}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      className="relative flex-1 h-full overflow-hidden canvas-grid cursor-default"
    >
      {/* Transformed Canvas Layer */}
      <div
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
        className="absolute inset-0 pointer-events-none"
      >
        {/* SVG Edges Layer */}
        <svg
          className="overflow-visible absolute top-0 left-0 w-1 h-1 pointer-events-auto"
          aria-label="節點連線圖層"
        >
          {edges.map((edge) => {
            const srcNode = nodeMap.get(edge.sourceId);
            const tgtNode = nodeMap.get(edge.targetId);
            if (!srcNode || !tgtNode) return null;

            const srcPort = getPortOffset(srcNode, edge.sourcePort);
            const tgtPort = getPortOffset(tgtNode, 'in');
            const x1 = srcNode.x + srcPort.x;
            const y1 = srcNode.y + srcPort.y;
            const x2 = tgtNode.x + tgtPort.x;
            const y2 = tgtNode.y + tgtPort.y;
            const path = buildBezierPath(x1, y1, x2, y2);

            const edgeState = edgeStates[edge.id];
            const isActive = Boolean(edgeState?.active);
            const isSelected = selectedEdgeId === edge.id;
            const isAlertTarget = tgtNode.type === 'alert' && isActive;

            const strokeColor = isSelected
              ? '#2563eb'
              : isAlertTarget
              ? '#dc2626'
              : isActive
              ? '#16a34a'
              : '#cbd5e1';

            const midX = (x1 + x2) / 2;
            const midY = (y1 + y2) / 2;

            return (
              <g key={edge.id} className="group">
                {/* Invisible wider hit target for easy selection */}
                <path
                  d={path}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={16}
                  className="cursor-pointer"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectEdge(edge.id);
                    onSelectNode(null);
                  }}
                />
                {/* Visible Wire */}
                <path
                  d={path}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isSelected ? 3 : isActive ? 2.5 : 2}
                  className={isActive ? 'animate-edge-flow' : ''}
                />
                {/* Midpoint Signal Value or Delete Button */}
                {isSelected ? (
                  <foreignObject
                    x={midX - 16}
                    y={midY - 16}
                    width={32}
                    height={32}
                    className="overflow-visible"
                  >
                    <button
                      type="button"
                      title="刪除此連線"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteEdge(edge.id);
                      }}
                      className="w-8 h-8 rounded-full bg-white border border-red-300 text-red-600 shadow-sm hover:bg-red-50 flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </foreignObject>
                ) : isActive && edgeState?.displayText ? (
                  <foreignObject
                    x={midX - 44}
                    y={midY - 12}
                    width={88}
                    height={24}
                    className="pointer-events-none overflow-visible"
                  >
                    <div className="flex justify-center">
                      <span className="px-1.5 py-0.5 text-[11px] font-mono tabular-nums bg-white/95 border border-slate-200 rounded text-slate-700 shadow-xs whitespace-nowrap">
                        {edgeState.displayText}
                      </span>
                    </div>
                  </foreignObject>
                ) : null}
              </g>
            );
          })}

          {/* Active Wire Draft Preview */}
          {wireDraft && (
            <path
              d={buildBezierPath(
                wireDraft.startX,
                wireDraft.startY,
                wireDraft.currentX,
                wireDraft.currentY
              )}
              fill="none"
              stroke="#2563eb"
              strokeWidth={2.5}
              strokeDasharray="6 4"
            />
          )}
        </svg>

        {/* Nodes Layer */}
        <div className="pointer-events-auto">
          {nodes.map((node) => (
            <FlowNodeCard
              key={node.id}
              node={node}
              runtime={nodeStates[node.id]}
              isSelected={selectedNodeId === node.id}
              onSelect={(id) => {
                onSelectNode(id);
                onSelectEdge(null);
              }}
              onStartDragNode={handleStartDragNode}
              onStartWire={handleStartWire}
              onCompleteWire={handleCompleteWire}
              onUpdateInputValue={onUpdateInputValue}
              onAcknowledgeAlertFsm={onAcknowledgeAlertFsm}
              isConnectingWire={Boolean(wireDraft)}
            />
          ))}
        </div>
      </div>

      {/* Subtle Top Guide Bar */}
      {showGuide && nodes.length > 0 && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-3 left-4 right-4 flex items-center justify-between gap-3 bg-white/95 border border-slate-200 rounded-lg px-3.5 py-2 shadow-xs z-20 pointer-events-auto"
        >
          <p className="text-xs text-slate-600 truncate">
            <span className="font-semibold text-slate-800">資料流：單／多點位 → 公式 → 新點位 → Alert</span>
            <span className="mx-2 text-slate-300" aria-hidden="true">|</span>
            <span>可同時將多個點位連進同一道公式（變數 a, b, c 或 Tag ID）產生新虛擬點位。</span>
          </p>
          <button
            type="button"
            onClick={() => setShowGuide(false)}
            className="text-xs text-slate-400 hover:text-slate-700 shrink-0 px-1"
            aria-label="關閉操作提示"
          >
            隱藏
          </button>
        </div>
      )}

      {/* Empty Canvas Prompt */}
      {nodes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-sm text-center space-y-2 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-900">畫布目前為空</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              請從左側元件庫拖曳或點擊新增「點位 (AI/DI/VP/AO/DO)」、「公式 (閥值/運算/條件)」與「Alert 狀態監視 FSM」，開始無限串接您的物聯網流程。
            </p>
          </div>
        </div>
      )}

      {/* Floating Bottom-Left Canvas Controls */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-4 left-4 flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-1 shadow-sm z-20"
      >
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.1).toFixed(2))))}
          title="縮小畫布"
          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
        >
          <Minus className="w-4 h-4" aria-hidden="true" />
        </button>
        <span className="px-2 text-xs font-mono tabular-nums text-slate-700 min-w-[48px] text-center">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))}
          title="放大畫布"
          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
        </button>
        <div className="w-px h-4 bg-slate-200 mx-1" aria-hidden="true" />
        <button
          type="button"
          onClick={handleFitView}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors whitespace-nowrap"
        >
          <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>自動置中</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setPan({ x: 32, y: 24 });
          }}
          title="重設視角"
          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <div className="w-px h-4 bg-slate-200 mx-1" aria-hidden="true" />
        <button
          type="button"
          onClick={() => setSnapToGrid((s) => !s)}
          className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
            snapToGrid
              ? 'bg-slate-100 text-slate-900'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          格線對齊
        </button>
      </div>
    </div>
  );
};
