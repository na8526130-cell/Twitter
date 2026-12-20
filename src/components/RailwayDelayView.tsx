import React, { useState } from "react";
import { DelayRailData } from "../types";
import { AlertTriangle, CheckCircle2, Search, ExternalLink } from "lucide-react";

interface RailwayDelayViewProps {
  delayData: DelayRailData;
  onSelectKeyword: (keyword: string) => void;
}

export const RailwayDelayView: React.FC<RailwayDelayViewProps> = ({
  delayData,
  onSelectKeyword,
}) => {
  const tabItems = delayData?.tabItems || [];
  const areaItems = delayData?.areaItems || {};

  const [selectedTab, setSelectedTab] = useState<string>(tabItems[0] || "関東");
  const [searchTerm, setSearchTerm] = useState("");

  const currentAreaDelays = areaItems[selectedTab] || [];
  const filteredDelays = currentAreaDelays.filter((d) =>
    d.railName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalDelays = Object.values(areaItems).reduce<number>(
    (acc, list) => acc + (Array.isArray(list) ? list.length : 0),
    0
  );

  return (
    <div id="railway-delay-view" className="space-y-4">
      {/* Status summary + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm">
          {totalDelays > 0 ? (
            <>
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
                全国 {totalDelays}路線に遅延・運休情報があります
              </span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                全国主要路線は平常運転です
              </span>
            </>
          )}
        </div>

        <div className="relative w-full sm:w-60">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            id="search-railway-input"
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="路線名を絞り込み..."
            className="w-full h-9 pl-8 pr-3 text-xs bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 focus:border-rose-500 rounded-lg text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition-colors"
          />
        </div>
      </div>

      {/* Area Tabs */}
      {tabItems.length > 0 && (
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900/90 rounded-lg overflow-x-auto scrollbar-none">
          {tabItems.map((tab) => {
            const count = (areaItems[tab] || []).length;
            const isSelected = selectedTab === tab;

            return (
              <button
                key={tab}
                id={`rail-tab-${tab}`}
                type="button"
                onClick={() => setSelectedTab(tab)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                <span>{tab}</span>
                {count > 0 && (
                  <span
                    className={`font-mono tabular-nums ${
                      isSelected
                        ? "text-amber-700 dark:text-amber-400"
                        : "text-amber-600/80 dark:text-amber-400/80"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Delay List */}
      {filteredDelays.length === 0 ? (
        <div className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl p-12 text-center space-y-2">
          <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400 mx-auto" />
          <p className="font-semibold text-slate-900 dark:text-white text-sm">
            {searchTerm
              ? "該当する路線が見つかりませんでした"
              : `${selectedTab}エリアに大幅な遅延情報はありません`}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            平常通りの運行が見込まれます。
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl overflow-hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0">
          {filteredDelays.map((rail, idx) => (
            <div
              key={`delay-${selectedTab}-${idx}`}
              id={`delay-card-${selectedTab}-${idx}`}
              onClick={() => onSelectKeyword(rail.railName)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectKeyword(rail.railName);
                }
              }}
              className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer border-b border-r border-slate-100 dark:border-slate-800/70 group"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors truncate">
                    {rail.railName}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    最新ポストを表示
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  window.open(
                    `https://x.com/search?q=${encodeURIComponent(rail.railName)}&f=live`,
                    "_blank"
                  );
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700/60 transition-colors shrink-0 cursor-pointer"
                title="Xで直接検索"
                aria-label="Xで直接検索"
              >
                <ExternalLink className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
