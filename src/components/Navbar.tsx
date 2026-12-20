import React from "react";
import { RefreshCw, Bookmark } from "lucide-react";

interface NavbarProps {
  isLoading: boolean;
  onRefresh: () => void;
  activeTab: "trends" | "buzz" | "trains";
  setActiveTab: (tab: "trends" | "buzz" | "trains") => void;
  totalDelaysCount: number;
  onOpenSavedPanel: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  isLoading,
  onRefresh,
  activeTab,
  setActiveTab,
  totalDelaysCount,
  onOpenSavedPanel,
}) => {
  const navItems: { id: "trends" | "buzz" | "trains"; label: string; count?: number }[] = [
    { id: "trends", label: "トレンド" },
    { id: "buzz", label: "バズ投稿" },
    { id: "trains", label: "鉄道遅延", count: totalDelaysCount > 0 ? totalDelaysCount : undefined },
  ];

  return (
    <header
      id="main-header"
      className="sticky top-0 z-40 h-14 bg-white/95 dark:bg-[#0B0F17]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/80"
    >
      <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-6">
        {/* Zone 1: Single-line Brand wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab("trends")}
          className="flex items-center gap-2 text-slate-900 dark:text-white font-extrabold text-lg tracking-tight whitespace-nowrap shrink-0 cursor-pointer"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="w-4 h-4 fill-rose-600 dark:fill-rose-500 shrink-0"
          >
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
          <span>kaito-Twitter</span>
        </button>

        {/* Zone 2: Clean typographic tab navigation */}
        <nav className="flex items-center gap-4 sm:gap-7 h-full overflow-x-auto scrollbar-none">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                id={`tab-${item.id}-btn`}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative h-full flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? "text-slate-900 dark:text-white"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                }`}
              >
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span className="text-xs font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                    ({item.count})
                  </span>
                )}
                {isActive && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-rose-600 dark:bg-rose-500" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            id="open-saved-panel-btn"
            type="button"
            onClick={onOpenSavedPanel}
            className="h-8 px-2.5 sm:px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            title="お気に入り・ブックマーク・検索履歴・ミュート設定"
            aria-label="保存・設定を開く"
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">保存・設定</span>
          </button>

          <button
            id="manual-refresh-button"
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="h-8 px-3 sm:px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-rose-600 dark:hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-60 cursor-pointer"
            title="今すぐ最新データを取得"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">更新</span>
          </button>
        </div>
      </div>
    </header>
  );
};
