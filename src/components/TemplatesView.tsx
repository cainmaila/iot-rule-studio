import React, { useState } from 'react';
import { Check, Copy, Download, Upload } from 'lucide-react';
import { FLOW_PRESETS } from '../data/presets';
import { FlowEdge, FlowNode, FlowPreset, PointNodeConfig } from '../types/flow';

interface TemplatesViewProps {
  nodes: FlowNode[];
  edges: FlowEdge[];
  onLoadPreset: (preset: FlowPreset) => void;
  onImportJson: (nodes: FlowNode[], edges: FlowEdge[]) => void;
}

export const TemplatesView: React.FC<TemplatesViewProps> = ({
  nodes,
  edges,
  onLoadPreset,
  onImportJson,
}) => {
  const [importText, setImportText] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const exportedJson = JSON.stringify({ nodes, edges }, null, 2);

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(exportedJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setFeedback({ ok: false, msg: '瀏覽器不允許自動複製，請手動選取下方 JSON 內容。' });
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([exportedJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `iot-flow-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSubmit = () => {
    try {
      const parsed = JSON.parse(importText);
      if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
        setFeedback({ ok: false, msg: 'JSON 格式不正確，必須包含 nodes 與 edges 陣列。' });
        return;
      }
      onImportJson(parsed.nodes, parsed.edges);
      setFeedback({ ok: true, msg: '已成功匯入流程並切換至畫布。' });
      setImportText('');
    } catch {
      setFeedback({ ok: false, msg: '無法解析 JSON 內容，請確認語法格式是否正確。' });
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-6">
      <div className="max-w-6xl mx-auto space-y-8">
        <div>
          <h1 className="text-xl font-bold text-slate-900">流程範本與設定匯出入</h1>
          <p className="text-sm text-slate-600 mt-1">
            快速切換內建的「點位 → 公式 → 點位 → Alert」串接範例，或將自訂好的節點定義匯出為 JSON 備份與共享。
          </p>
        </div>

        {/* Presets Grid */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">內建流程範本</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {FLOW_PRESETS.map((preset) => {
              const aiCount = preset.nodes.filter(
                (n) => n.type === 'point' && (n.config as PointNodeConfig).signalType === 'AI'
              ).length;
              const diCount = preset.nodes.filter(
                (n) => n.type === 'point' && (n.config as PointNodeConfig).signalType === 'DI'
              ).length;
              const vpCount = preset.nodes.filter(
                (n) => n.type === 'point' && (n.config as PointNodeConfig).signalType === 'VIRTUAL'
              ).length;
              const outIoCount = preset.nodes.filter((n) => {
                if (n.type !== 'point') return false;
                const sig = (n.config as PointNodeConfig).signalType;
                return sig === 'AO' || sig === 'DO';
              }).length;
              const formulaCount = preset.nodes.filter((n) => n.type === 'formula').length;
              const alertCount = preset.nodes.filter((n) => n.type === 'alert').length;

              return (
                <div
                  key={preset.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <h3 className="text-base font-semibold text-slate-900">{preset.name}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{preset.summary}</p>
                    <div className="text-xs text-slate-500 tabular-nums pt-1">
                      AI {aiCount} · DI {diCount} · 虛擬點 {vpCount} · AO/DO {outIoCount} · 公式{' '}
                      {formulaCount} · Alert {alertCount}
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100 flex justify-end">
                    <button
                      type="button"
                      onClick={() => onLoadPreset(preset)}
                      className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      載入至畫布
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* JSON Export / Import */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">匯出目前流程定義 (JSON)</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      <span>已複製</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>複製</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>下載檔案</span>
                </button>
              </div>
            </div>
            <textarea
              readOnly
              rows={11}
              value={exportedJson}
              className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">匯入流程 JSON</h2>
                <button
                  type="button"
                  onClick={handleImportSubmit}
                  disabled={!importText.trim()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>解析並套用</span>
                </button>
              </div>
              <textarea
                rows={11}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder='在此貼上包含 "nodes" 與 "edges" 的 JSON 定義...'
                className="w-full p-3 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {feedback && (
              <div
                className={`text-xs font-medium ${
                  feedback.ok ? 'text-emerald-600' : 'text-red-600'
                }`}
              >
                {feedback.msg}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
