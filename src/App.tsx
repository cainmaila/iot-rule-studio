import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createDefaultNode, CreateNodeOptions, FLOW_PRESETS } from './data/presets';
import {
  acknowledgeAlertNodeFsm,
  evaluateFlowGraph,
  stepSimulatedInput,
} from './engine/evaluator';
import {
  AlertLogEntry,
  EdgeRuntimeState,
  EvaluationTraceStep,
  FlowEdge,
  FlowEventEntry,
  FlowNode,
  FlowPreset,
  FormulaNodeConfig,
  NodeRuntimeState,
  NodeType,
  PointNodeConfig,
  WaveformMode,
} from './types/flow';
import { TopBar, WorkspaceTab } from './components/TopBar';
import { NodePalette } from './components/NodePalette';
import { FlowCanvas } from './components/FlowCanvas';
import { NodeInspector } from './components/NodeInspector';
import { SimulationWorkbench } from './components/SimulationWorkbench';
import { AlertHistoryView } from './components/AlertHistoryView';
import { TemplatesView } from './components/TemplatesView';

const STORAGE_KEY = 'iot-node-flow-workspace-v9';

function loadInitialFlow(): { nodes: FlowNode[]; edges: FlowEdge[] } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.nodes) && Array.isArray(parsed.edges)) {
        return { nodes: parsed.nodes, edges: parsed.edges };
      }
    }
  } catch {
    // fallback to default preset
  }
  const initialPreset = FLOW_PRESETS[0];
  return {
    nodes: initialPreset.nodes,
    edges: initialPreset.edges,
  };
}

export default function App() {
  const [initial] = useState(loadInitialFlow);
  const [nodes, setNodes] = useState<FlowNode[]>(initial.nodes);
  const [edges, setEdges] = useState<FlowEdge[]>(initial.edges);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('canvas');

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    initial.nodes[0]?.id ?? null
  );
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [fitTrigger, setFitTrigger] = useState<number>(0);
  const tickRef = useRef<number>(0);

  const [nodeStates, setNodeStates] = useState<Record<string, NodeRuntimeState>>(() => {
    const drivenIds = new Set(initial.edges.map((e) => e.targetId));
    const baseMs = Date.now();
    let states: Record<string, NodeRuntimeState> = {};
    for (let t = 1; t <= 14; t++) {
      const stepped = initial.nodes.map((n) => {
        if (n.type !== 'point' || drivenIds.has(n.id)) return n;
        const cfg = n.config as PointNodeConfig;
        if (cfg.waveform === 'manual') return n;
        return { ...n, config: { ...cfg, value: stepSimulatedInput(cfg, t) } };
      });
      states = evaluateFlowGraph(
        stepped,
        initial.edges,
        states,
        baseMs - (15 - t) * 1000,
        false,
        true
      ).nodeStates;
    }
    return evaluateFlowGraph(initial.nodes, initial.edges, states, baseMs, false, true).nodeStates;
  });
  const [edgeStates, setEdgeStates] = useState<Record<string, EdgeRuntimeState>>(() =>
    evaluateFlowGraph(initial.nodes, initial.edges, {}, Date.now(), false, false).edgeStates
  );
  const [trace, setTrace] = useState<EvaluationTraceStep[]>(() =>
    evaluateFlowGraph(initial.nodes, initial.edges, {}, Date.now(), false, false).trace
  );
  const [alerts, setAlerts] = useState<AlertLogEntry[]>([]);
  const [events, setEvents] = useState<FlowEventEntry[]>([]);

  const nodeStatesRef = useRef(nodeStates);
  nodeStatesRef.current = nodeStates;

  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  const edgesRef = useRef(edges);
  edgesRef.current = edges;

  const runGraphEvaluation = useCallback(
    (
      nextNodes: FlowNode[],
      nextEdges: FlowEdge[],
      emitAlerts: boolean,
      recordHistory = true
    ) => {
      const result = evaluateFlowGraph(
        nextNodes,
        nextEdges,
        nodeStatesRef.current,
        Date.now(),
        emitAlerts,
        recordHistory
      );
      nodeStatesRef.current = result.nodeStates;
      setNodeStates(result.nodeStates);
      setEdgeStates(result.edgeStates);
      setTrace(result.trace);
      if (result.newAlerts.length > 0) {
        setAlerts((prev) => [...result.newAlerts, ...prev].slice(0, 200));
      }
      if (result.newEvents.length > 0) {
        setEvents((prev) => [...result.newEvents, ...prev].slice(0, 120));
      }
    },
    []
  );

  // Persist flow structure to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ nodes, edges }));
    } catch {
      // ignore storage quota issues
    }
  }, [nodes, edges]);

  // Continuous simulation timer (only steps un-driven root point nodes)
  const stepSimulation = useCallback(() => {
    tickRef.current += 1;
    const tick = tickRef.current;
    const drivenIds = new Set(edgesRef.current.map((e) => e.targetId));
    const nextNodes = nodesRef.current.map((node) => {
      if (node.type !== 'point' || drivenIds.has(node.id)) return node;
      const cfg = node.config as PointNodeConfig;
      if (cfg.waveform === 'manual') return node;
      const nextVal = stepSimulatedInput(cfg, tick);
      return {
        ...node,
        config: { ...cfg, value: nextVal },
      };
    });
    setNodes(nextNodes);
    runGraphEvaluation(nextNodes, edgesRef.current, true);
  }, [runGraphEvaluation]);

  useEffect(() => {
    if (!isSimulating) return;
    const timer = window.setInterval(stepSimulation, 1000);
    return () => window.clearInterval(timer);
  }, [isSimulating, stepSimulation]);

  // Countdown timer when any node has an active Delay Time confirmation while simulation is paused
  const hasPendingDelay = Object.values(nodeStates).some(
    (s) => s.pendingSinceMs !== undefined
  );
  useEffect(() => {
    if (isSimulating || !hasPendingDelay) return;
    const timer = window.setInterval(() => {
      runGraphEvaluation(nodesRef.current, edgesRef.current, true, false);
    }, 250);
    return () => window.clearInterval(timer);
  }, [isSimulating, hasPendingDelay, runGraphEvaluation]);

  // Node & Edge Mutations
  const handleAddNode = useCallback(
    (type: NodeType, x?: number, y?: number, options?: CreateNodeOptions) => {
      const idx = nodesRef.current.length + 1;
      const offsetX = x ?? 120 + ((nodesRef.current.length * 42) % 320);
      const offsetY = y ?? 120 + ((nodesRef.current.length * 36) % 240);
      const newNode = createDefaultNode(type, offsetX, offsetY, idx, options);
      const nextNodes = [...nodesRef.current, newNode];
      setNodes(nextNodes);
      setSelectedNodeId(newNode.id);
      setSelectedEdgeId(null);
      runGraphEvaluation(nextNodes, edgesRef.current, false);
    },
    [runGraphEvaluation]
  );

  const handleMoveNode = useCallback((id: string, x: number, y: number) => {
    setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, x, y } : n)));
  }, []);

  const handleUpdateNode = useCallback(
    (nodeId: string, updater: (node: FlowNode) => FlowNode) => {
      const target = nodesRef.current.find((n) => n.id === nodeId);
      const nextNodes = nodesRef.current.map((n) => (n.id === nodeId ? updater(n) : n));
      setNodes(nextNodes);
      runGraphEvaluation(nextNodes, edgesRef.current, true, target?.type === 'point');
    },
    [runGraphEvaluation]
  );

  const handleUpdateInputValue = useCallback(
    (nodeId: string, value: number) => {
      const nextNodes = nodesRef.current.map((n) => {
        if (n.id !== nodeId || n.type !== 'point') return n;
        const cfg = n.config as PointNodeConfig;
        return { ...n, config: { ...cfg, value } };
      });
      setNodes(nextNodes);
      runGraphEvaluation(nextNodes, edgesRef.current, true);
    },
    [runGraphEvaluation]
  );

  const handleUpdateInputWaveform = useCallback(
    (nodeId: string, waveform: WaveformMode) => {
      const nextNodes = nodesRef.current.map((n) => {
        if (n.id !== nodeId || n.type !== 'point') return n;
        const cfg = n.config as PointNodeConfig;
        return { ...n, config: { ...cfg, waveform } };
      });
      setNodes(nextNodes);
    },
    []
  );

  const handleConnectEdge = useCallback(
    (sourceId: string, sourcePort: string, targetId: string) => {
      const duplicate = edgesRef.current.some(
        (e) =>
          e.sourceId === sourceId &&
          e.sourcePort === sourcePort &&
          e.targetId === targetId
      );
      if (duplicate || sourceId === targetId) return;

      const newEdge: FlowEdge = {
        id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sourceId,
        sourcePort,
        targetId,
        targetPort: 'in',
      };
      const nextEdges = [...edgesRef.current, newEdge];
      setEdges(nextEdges);
      runGraphEvaluation(nodesRef.current, nextEdges, true, false);
    },
    [runGraphEvaluation]
  );

  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      const nextEdges = edgesRef.current.filter((e) => e.id !== edgeId);
      setEdges(nextEdges);
      if (selectedEdgeId === edgeId) setSelectedEdgeId(null);
      runGraphEvaluation(nodesRef.current, nextEdges, false);
    },
    [runGraphEvaluation, selectedEdgeId]
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      const nextNodes = nodesRef.current.filter((n) => n.id !== nodeId);
      const nextEdges = edgesRef.current.filter(
        (e) => e.sourceId !== nodeId && e.targetId !== nodeId
      );
      setNodes(nextNodes);
      setEdges(nextEdges);
      if (selectedNodeId === nodeId) setSelectedNodeId(null);
      runGraphEvaluation(nextNodes, nextEdges, false);
    },
    [runGraphEvaluation, selectedNodeId]
  );

  const handleDuplicateNode = useCallback(
    (nodeId: string) => {
      const original = nodesRef.current.find((n) => n.id === nodeId);
      if (!original) return;
      const cloned: FlowNode = {
        ...original,
        id: `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: `${original.label} (複本)`,
        x: original.x + 36,
        y: original.y + 44,
        config: JSON.parse(JSON.stringify(original.config)),
      };
      const nextNodes = [...nodesRef.current, cloned];
      setNodes(nextNodes);
      setSelectedNodeId(cloned.id);
      runGraphEvaluation(nextNodes, edgesRef.current, false);
    },
    [runGraphEvaluation]
  );

  const handleCreateOutputPointForFormula = useCallback(
    (formulaNodeId: string) => {
      const formulaNode = nodesRef.current.find((n) => n.id === formulaNodeId);
      if (!formulaNode || formulaNode.type !== 'formula') return;
      const cfg = formulaNode.config as FormulaNodeConfig;
      const idx = nodesRef.current.length + 1;
      const newPoint = createDefaultNode(
        'point',
        formulaNode.x + 312,
        formulaNode.y,
        idx,
        { signalType: 'VIRTUAL' }
      );
      if (cfg.outputStateLabel.trim()) {
        newPoint.label = `新點位 ${cfg.outputStateLabel.trim()}`;
      }
      const sourcePort = cfg.formulaMode === 'compare' ? 'true' : 'out';
      const newEdge: FlowEdge = {
        id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sourceId: formulaNode.id,
        sourcePort,
        targetId: newPoint.id,
        targetPort: 'in',
      };
      const nextNodes = [...nodesRef.current, newPoint];
      const nextEdges = [...edgesRef.current, newEdge];
      setNodes(nextNodes);
      setEdges(nextEdges);
      setSelectedNodeId(newPoint.id);
      setSelectedEdgeId(null);
      runGraphEvaluation(nextNodes, nextEdges, false);
    },
    [runGraphEvaluation]
  );

  const handleLoadPreset = useCallback(
    (preset: FlowPreset) => {
      const clonedNodes: FlowNode[] = JSON.parse(JSON.stringify(preset.nodes));
      const clonedEdges: FlowEdge[] = JSON.parse(JSON.stringify(preset.edges));
      setNodes(clonedNodes);
      setEdges(clonedEdges);
      setSelectedNodeId(clonedNodes[0]?.id ?? null);
      setSelectedEdgeId(null);
      nodeStatesRef.current = {};
      runGraphEvaluation(clonedNodes, clonedEdges, false);
      setFitTrigger((v) => v + 1);
      setActiveTab('canvas');
    },
    [runGraphEvaluation]
  );

  const handleImportJson = useCallback(
    (importedNodes: FlowNode[], importedEdges: FlowEdge[]) => {
      setNodes(importedNodes);
      setEdges(importedEdges);
      setSelectedNodeId(importedNodes[0]?.id ?? null);
      setSelectedEdgeId(null);
      nodeStatesRef.current = {};
      runGraphEvaluation(importedNodes, importedEdges, false);
      setFitTrigger((v) => v + 1);
      setActiveTab('canvas');
    },
    [runGraphEvaluation]
  );

  const handleAcknowledgeAlertFsm = useCallback((nodeId: string) => {
    const nextStates = acknowledgeAlertNodeFsm(nodeStatesRef.current, nodeId);
    nodeStatesRef.current = nextStates;
    setNodeStates(nextStates);
    const updated = nextStates[nodeId];
    if (updated) {
      const ackEvent: FlowEventEntry = {
        id: `evt-${Date.now()}-${nodeId}-ack`,
        timestamp: Date.now(),
        sourceTag: nodeId,
        nodeLabel: 'Alert FSM',
        eventType: 'FSM_TRANSITION',
        summary: `人工確認 (ACK)：${updated.lastTransition || updated.statusText}`,
      };
      setEvents((prev) => [ackEvent, ...prev].slice(0, 120));
    }
    setAlerts((prev) =>
      prev.map((a) => (a.nodeId === nodeId ? { ...a, acknowledged: true } : a))
    );
  }, []);

  // Keyboard Delete/Backspace shortcut when editing on canvas
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeTab !== 'canvas') return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedEdgeId) {
          e.preventDefault();
          handleDeleteEdge(selectedEdgeId);
        } else if (selectedNodeId) {
          e.preventDefault();
          handleDeleteNode(selectedNodeId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, selectedEdgeId, selectedNodeId, handleDeleteEdge, handleDeleteNode]);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;
  const selectedEdge = edges.find((e) => e.id === selectedEdgeId) || null;
  const unreadAlertCount = alerts.filter((a) => !a.acknowledged).length;

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isSimulating={isSimulating}
        onToggleSimulation={() => setIsSimulating((s) => !s)}
        unreadAlertCount={unreadAlertCount}
      />

      {activeTab === 'canvas' && (
        <main className="flex-1 flex overflow-hidden">
          <NodePalette
            nodes={nodes}
            edgeCount={edges.length}
            onAddNode={(type, options) => handleAddNode(type, undefined, undefined, options)}
          />
          <FlowCanvas
            nodes={nodes}
            edges={edges}
            nodeStates={nodeStates}
            edgeStates={edgeStates}
            selectedNodeId={selectedNodeId}
            selectedEdgeId={selectedEdgeId}
            onSelectNode={setSelectedNodeId}
            onSelectEdge={setSelectedEdgeId}
            onMoveNode={handleMoveNode}
            onDropNewNode={(type, x, y, options) => handleAddNode(type, x, y, options)}
            onConnectEdge={handleConnectEdge}
            onDeleteEdge={handleDeleteEdge}
            onUpdateInputValue={handleUpdateInputValue}
            onAcknowledgeAlertFsm={handleAcknowledgeAlertFsm}
            fitTrigger={fitTrigger}
          />
          <NodeInspector
            selectedNode={selectedNode}
            selectedEdge={selectedEdge}
            nodes={nodes}
            edges={edges}
            nodeStates={nodeStates}
            onUpdateNode={handleUpdateNode}
            onDeleteNode={handleDeleteNode}
            onDuplicateNode={handleDuplicateNode}
            onDeleteEdge={handleDeleteEdge}
            onConnectNodes={handleConnectEdge}
            onCreateOutputPointForFormula={handleCreateOutputPointForFormula}
            onAcknowledgeAlertFsm={handleAcknowledgeAlertFsm}
          />
        </main>
      )}

      {activeTab === 'simulator' && (
        <SimulationWorkbench
          nodes={nodes}
          edges={edges}
          trace={trace}
          events={events}
          isSimulating={isSimulating}
          onUpdateInputValue={handleUpdateInputValue}
          onUpdateInputWaveform={handleUpdateInputWaveform}
          onStepSimulation={stepSimulation}
          onToggleSimulation={() => setIsSimulating((s) => !s)}
          onClearEvents={() => setEvents([])}
          onGoToCanvas={() => setActiveTab('canvas')}
        />
      )}

      {activeTab === 'alerts' && (
        <AlertHistoryView
          alerts={alerts}
          onAcknowledge={(id) =>
            setAlerts((prev) =>
              prev.map((a) => (a.id === id ? { ...a, acknowledged: true } : a))
            )
          }
          onAcknowledgeAll={() =>
            setAlerts((prev) => prev.map((a) => ({ ...a, acknowledged: true })))
          }
          onClearAll={() => setAlerts([])}
        />
      )}

      {activeTab === 'templates' && (
        <TemplatesView
          nodes={nodes}
          edges={edges}
          onLoadPreset={handleLoadPreset}
          onImportJson={handleImportJson}
        />
      )}
    </div>
  );
}
