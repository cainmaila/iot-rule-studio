import React, { useMemo, useState } from 'react';
import { Check, Download, Search, Trash2 } from 'lucide-react';
import { AlertLogEntry, AlertSeverity } from '../types/flow';

interface AlertHistoryViewProps {
  alerts: AlertLogEntry[];
  onAcknowledge: (id: string) => void;
  onAcknowledgeAll: () => void;
  onClearAll: () => void;
}

const SEVERITY_LABELS: Record<AlertSeverity, string> = {
  critical: '緊急嚴重',
  warning: '警告通知',
  info: '一般資訊',
};

const SEVERITY_TEXT_CLASS: Record<AlertSeverity, string> = {
  critical: 'text-red-600 font-semibold',
  warning: 'text-amber-700 font-semibold',
  info: 'text-blue-600 font-medium',
};

export const AlertHistoryView: React.FC<AlertHistoryViewProps> = ({
  alerts,
  onAcknowledge,
  onAcknowledgeAll,
  onClearAll,
}) => {
  const [filterSeverity, setFilterSeverity] = useState<'all' | AlertSeverity>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return alerts.filter((a) => {
      if (filterSeverity !== 'all' && a.severity !== filterSeverity) return false;
      if (!q) return true;
      return (
        a.alertTitle.toLowerCase().includes(q) ||
        a.message.toLowerCase().includes(q) ||
        a.sourceTag.toLowerCase().includes(q)
      );
    });
  }, [alerts, filterSeverity, query]);

  const handleExportCsv = () => {
    const header = ['時間', '等級', '標題', '來源點位', '數值', '內容', '通知管道', '狀態'];
    const rows = filtered.map((a) => [
      new Date(a.timestamp).toLocaleString('zh-TW'),
      SEVERITY_LABELS[a.severity],
      a.alertTitle,
      a.sourceTag,
      a.valueDisplay,
      a.message.replace(/"/g, '""'),
      a.channels.join(' / '),
      a.acknowledged ? '已確認' : '未處理',
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${cell}"`).join(','))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `iot-alerts-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-6">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">告警事件紀錄</h1>
            <p className="text-sm text-slate-600 mt-1">
              檢視由規則與輸出節點串接觸發的所有歷史告警、觸發數值與通知管道。
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onAcknowledgeAll}
              disabled={alerts.every((a) => a.acknowledged)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>全部標記已確認</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>匯出 CSV</span>
            </button>
            <button
              type="button"
              onClick={onClearAll}
              disabled={alerts.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-600 bg-white border border-red-200 hover:bg-red-50 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>清空紀錄</span>
            </button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: '全部等級' },
                { id: 'critical', label: '緊急嚴重' },
                { id: 'warning', label: '警告通知' },
                { id: 'info', label: '一般資訊' },
              ] as { id: 'all' | AlertSeverity; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterSeverity(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filterSeverity === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋標題、來源點位或訊息..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {/* Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <div className="text-sm font-semibold text-slate-900">目前沒有符合的告警紀錄</div>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                在流程畫布調高感測器數值或點擊上方「啟動即時模擬」，當訊號通過規則與輸出節點並抵達告警節點時，將即時記錄於此。
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 whitespace-nowrap">觸發時間</th>
                    <th className="py-3 px-4 whitespace-nowrap">等級</th>
                    <th className="py-3 px-4">告警標題與詳細內容</th>
                    <th className="py-3 px-4 whitespace-nowrap">來源點位</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">觸發數值</th>
                    <th className="py-3 px-4 whitespace-nowrap">通知管道</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">狀態</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.map((entry) => (
                    <tr
                      key={entry.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        entry.acknowledged ? 'opacity-65' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {new Date(entry.timestamp).toLocaleTimeString('zh-TW', {
                          hour12: false,
                        })}
                      </td>
                      <td
                        className={`py-3 px-4 whitespace-nowrap ${
                          SEVERITY_TEXT_CLASS[entry.severity]
                        }`}
                      >
                        {SEVERITY_LABELS[entry.severity]}
                      </td>
                      <td className="py-3 px-4 min-w-[260px]">
                        <div className="font-semibold text-slate-900">{entry.alertTitle}</div>
                        <div className="text-slate-600 mt-0.5 leading-relaxed">{entry.message}</div>
                        {entry.fsmTransition && (
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                            FSM 轉移：{entry.fsmTransition}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                        {entry.sourceTag}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-900 text-right whitespace-nowrap">
                        {entry.valueDisplay}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {entry.channels.join(' · ') || '系統看板'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {entry.acknowledged ? (
                          <span className="text-slate-400">已確認</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onAcknowledge(entry.id)}
                            className="px-2.5 py-1 text-xs font-medium text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors"
                          >
                            標記已讀
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
