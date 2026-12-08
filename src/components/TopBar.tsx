import React from 'react';
import { Play, Pause } from 'lucide-react';

export type WorkspaceTab = 'canvas' | 'simulator' | 'alerts' | 'templates';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  isSimulating: boolean;
  onToggleSimulation: () => void;
  unreadAlertCount: number;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  isSimulating,
  onToggleSimulation,
  unreadAlertCount,
}) => {
  const navItems: { id: WorkspaceTab; label: string }[] = [
    { id: 'canvas', label: '流程畫布' },
    { id: 'simulator', label: '模擬測試台' },
    {
      id: 'alerts',
      label: unreadAlertCount > 0 ? `告警紀錄 (${unreadAlertCount})` : '告警紀錄',
    },
    { id: 'templates', label: '範本與匯出入' },
  ];

  return (
    <header className="h-14 px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-8 shrink-0 z-30">
      {/* Zone 1: Single-line Brand Title */}
      <button
        type="button"
        onClick={() => onSelectTab('canvas')}
        className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
      >
        智聯節點編排
      </button>

      {/* Zone 2: Clean single-line nav links */}
      <nav className="flex items-center gap-6 overflow-x-auto" aria-label="主要工作區切換">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-4 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                isActive
                  ? 'text-blue-600'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single Primary Action */}
      <div className="shrink-0">
        <button
          type="button"
          onClick={onToggleSimulation}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-600 ${
            isSimulating
              ? 'bg-slate-900 text-white hover:bg-slate-800'
              : 'bg-blue-600 text-white hover:bg-blue-700'
          }`}
        >
          {isSimulating ? (
            <>
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              <span>停止模擬</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>啟動即時模擬</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
