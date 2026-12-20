import React, { useState, useMemo } from "react";
import { BuzzTrendItem } from "../types";
import {
  TrendingUp,
  ArrowUpRight,
  Search,
  ExternalLink,
  Copy,
  Check,
  LayoutList,
  LayoutGrid,
  TableProperties,
  Filter,
} from "lucide-react";

interface TrendListProps {
  trends: BuzzTrendItem[];
  onSelectKeyword: (keyword: string) => void;
  isLoading: boolean;
}

type ViewMode = "bars" | "grid" | "table";
type SortOption = "rank" | "volume" | "rankUp" | "positive";

export const TrendList: React.FC<TrendListProps> = ({
  trends,
  onSelectKeyword,
  isLoading,
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>("bars");
  const [selectedGenre, setSelectedGenre] = useState<string>("all");
  const [filterText, setFilterText] = useState<string>("");
  const [sortOption, setSortOption] = useState<SortOption>("rank");
  const [copiedKeyword, setCopiedKeyword] = useState<string | null>(null);

  const availableGenres = useMemo(() => {
    const set = new Set<string>();
    for (const t of trends) {
      if (t.genre) set.add(t.genre);
    }
    return Array.from(set);
  }, [trends]);

  const maxTweetCount = useMemo(() => {
    const counts = trends.map((t) => t.tweetCount || 0);
    return Math.max(...counts, 100);
  }, [trends]);

  const processedTrends = useMemo(() => {
    let list = [...trends];

    if (selectedGenre !== "all") {
      list = list.filter((t) => t.genre === selectedGenre);
    }

    if (filterText.trim()) {
      const q = filterText.toLowerCase();
      list = list.filter(
        (t) =>
          t.query.toLowerCase().includes(q) ||
          t.childBuzz?.some((cb) => cb.toLowerCase().includes(q)) ||
          t.genre?.toLowerCase().includes(q)
      );
    }

    if (sortOption === "volume") {
      list.sort((a, b) => (b.tweetCount || 0) - (a.tweetCount || 0));
    } else if (sortOption === "rankUp") {
      list.sort((a, b) => (b.rankDiff || 0) - (a.rankDiff || 0));
    } else if (sortOption === "positive") {
      list.sort((a, b) => (b.positive || 0) - (a.positive || 0));
    } else {
      list.sort((a, b) => a.rank - b.rank);
    }

    return list;
  }, [trends, selectedGenre, filterText, sortOption]);

  const handleCopy = (e: React.MouseEvent, keyword: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(keyword);
    setCopiedKeyword(keyword);
    setTimeout(() => {
      setCopiedKeyword(null);
    }, 1500);
  };

  const getRankStyle = (rank: number) => {
    if (rank === 1) return "text-rose-600 dark:text-rose-400 font-extrabold";
    if (rank === 2 || rank === 3) return "text-slate-900 dark:text-white font-bold";
    return "text-slate-400 dark:text-slate-500 font-medium";
  };

  return (
    <div id="trend-list-container" className="space-y-4">
      {/* Control Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Genre Filter Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900/90 rounded-lg overflow-x-auto scrollbar-none">
          <button
            id="genre-filter-all"
            type="button"
            onClick={() => setSelectedGenre("all")}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              selectedGenre === "all"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            すべて ({trends.length})
          </button>
          {availableGenres.map((g) => (
            <button
              key={g}
              id={`genre-filter-${g}`}
              type="button"
              onClick={() => setSelectedGenre(g)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedGenre === g
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              {g}
            </button>
          ))}
        </div>

        {/* Search, Sort & View Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-48 sm:flex-initial">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              id="filter-trends-input"
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="絞り込み..."
              className="w-full h-9 pl-8 pr-2.5 text-xs bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 focus:border-rose-500 rounded-lg text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition-colors"
            />
          </div>

          <select
            id="sort-trends-select"
            value={sortOption}
            onChange={(e) => setSortOption(e.target.value as SortOption)}
            aria-label="並び替え"
            className="h-9 px-2.5 text-xs font-medium bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 focus:border-rose-500 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
          >
            <option value="rank">順位順</option>
            <option value="volume">ポスト数順</option>
            <option value="rankUp">急上昇度順</option>
            <option value="positive">好感度順</option>
          </select>

          <div
            className="flex items-center p-0.5 bg-slate-200/70 dark:bg-slate-900/90 rounded-lg"
            role="group"
            aria-label="表示形式"
          >
            <button
              id="view-mode-bars-btn"
              type="button"
              onClick={() => setViewMode("bars")}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === "bars"
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
              title="リスト表示"
              aria-label="リスト表示"
            >
              <LayoutList className="w-4 h-4" />
            </button>
            <button
              id="view-mode-grid-btn"
              type="button"
              onClick={() => setViewMode("grid")}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === "grid"
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
              title="グリッド表示"
              aria-label="グリッド表示"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              id="view-mode-table-btn"
              type="button"
              onClick={() => setViewMode("table")}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === "table"
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
              title="テーブル表示"
              aria-label="テーブル表示"
            >
              <TableProperties className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Loading Skeleton */}
      {isLoading && trends.length === 0 && (
        <div className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl divide-y divide-slate-200 dark:divide-slate-800/80 overflow-hidden">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="px-4 py-4 animate-pulse flex items-center gap-4">
              <div className="w-7 h-5 bg-slate-200 dark:bg-slate-800 rounded shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="w-1/3 h-4 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="w-1/2 h-3 bg-slate-100 dark:bg-slate-800/60 rounded" />
              </div>
              <div className="w-24 h-4 bg-slate-200 dark:bg-slate-800 rounded hidden sm:block" />
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && processedTrends.length === 0 && (
        <div className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl p-12 text-center">
          <Filter className="w-7 h-7 mx-auto mb-3 text-slate-400" />
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            条件に一致するトレンドが見つかりませんでした
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            絞り込み条件を変更するかリセットしてください。
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedGenre("all");
              setFilterText("");
            }}
            className="mt-4 px-4 py-2 text-xs font-semibold bg-slate-900 dark:bg-rose-600 hover:bg-slate-800 dark:hover:bg-rose-500 text-white rounded-lg transition-colors cursor-pointer"
          >
            フィルターをリセット
          </button>
        </div>
      )}

      {/* Mode 1: Clean List View with aligned volume & sentiment columns */}
      {viewMode === "bars" && processedTrends.length > 0 && (
        <div
          id="trends-bar-view"
          className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl overflow-hidden divide-y divide-slate-200 dark:divide-slate-800/70"
        >
          {/* Desktop Column Labels */}
          <div className="hidden md:grid grid-cols-[3.5rem_1fr_10rem_11rem_5rem] gap-4 px-5 py-2.5 bg-slate-50 dark:bg-slate-900/50 text-xs font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800/80">
            <div className="text-center">順位</div>
            <div>キーワード</div>
            <div>ポスト数</div>
            <div>好意・否定比率</div>
            <div className="text-right">操作</div>
          </div>

          {processedTrends.map((trend) => {
            const barPercent = Math.min(
              100,
              Math.max(4, Math.round(((trend.tweetCount || 0) / maxTweetCount) * 100))
            );
            const hasSentiment = trend.positive > 0 || trend.negative > 0;

            return (
              <div
                key={`bar-${trend.rank}-${trend.query}`}
                id={`trend-row-${trend.rank}`}
                onClick={() => onSelectKeyword(trend.query)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectKeyword(trend.query);
                  }
                }}
                className="group grid grid-cols-[2.5rem_1fr_auto] md:grid-cols-[3.5rem_1fr_10rem_11rem_5rem] items-center gap-3 md:gap-4 px-4 md:px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/35 transition-colors cursor-pointer"
              >
                {/* Rank */}
                <div
                  className={`text-center font-mono text-base tabular-nums ${getRankStyle(
                    trend.rank
                  )}`}
                >
                  {trend.rank}
                </div>

                {/* Keyword + unboxed metadata + related */}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <h2 className="text-[15px] font-bold text-slate-900 dark:text-slate-50 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors break-words">
                      {trend.query}
                    </h2>
                    {trend.rankUp === 1 && (
                      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        <TrendingUp className="w-3 h-3" />
                        {trend.rankDiff > 0 ? `+${trend.rankDiff.toFixed(1)}` : "急上昇"}
                      </span>
                    )}
                    {trend.rankUp !== 1 && trend.rankDiff > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
                        <ArrowUpRight className="w-3 h-3" />+{trend.rankDiff.toFixed(1)}
                      </span>
                    )}
                  </div>

                  {/* Quiet inline metadata & related keywords */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {trend.genre && <span>{trend.genre}</span>}
                    {trend.childBuzz && trend.childBuzz.length > 0 && (
                      <>
                        {trend.genre && (
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                            ·
                          </span>
                        )}
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {trend.childBuzz.slice(0, 4).map((child, cIdx) => (
                            <button
                              key={cIdx}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectKeyword(child);
                              }}
                              className="text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:underline underline-offset-2 transition-colors cursor-pointer"
                            >
                              {child}
                            </button>
                          ))}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Mobile Compact Volume + Sentiment line */}
                  <div className="flex md:hidden items-center gap-3 mt-2 text-xs tabular-nums">
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                      {trend.tweetCount ? `${trend.tweetCount.toLocaleString()}件` : "話題"}
                    </span>
                    {hasSentiment && (
                      <span className="text-slate-500 dark:text-slate-400">
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                          好 {trend.positive}%
                        </span>
                        <span className="mx-1 text-slate-300 dark:text-slate-700">/</span>
                        <span className="text-rose-600 dark:text-rose-400 font-medium">
                          否 {trend.negative}%
                        </span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Desktop Volume Bar Column */}
                <div className="hidden md:flex flex-col gap-1.5">
                  <div className="text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {trend.tweetCount ? (
                      <>
                        {trend.tweetCount.toLocaleString()}
                        <span className="text-xs font-sans font-normal text-slate-500 dark:text-slate-400 ml-1">
                          件
                        </span>
                      </>
                    ) : (
                      <span className="text-xs font-sans font-medium text-slate-500 dark:text-slate-400">
                        集計中
                      </span>
                    )}
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-rose-500 dark:bg-rose-500 rounded-full transition-all duration-300"
                      style={{ width: `${barPercent}%` }}
                    />
                  </div>
                </div>

                {/* Desktop Sentiment Bar Column (Emerald = Positive, Rose = Negative) */}
                <div className="hidden md:flex flex-col gap-1.5">
                  {hasSentiment ? (
                    <>
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                          好 {trend.positive}%
                        </span>
                        <span className="text-rose-600 dark:text-rose-400 font-medium">
                          否 {trend.negative}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
                        <div
                          className="h-full bg-emerald-500"
                          style={{ width: `${trend.positive}%` }}
                        />
                        <div
                          className="h-full bg-rose-500"
                          style={{ width: `${trend.negative}%` }}
                        />
                      </div>
                    </>
                  ) : (
                    <span className="text-xs text-slate-400 dark:text-slate-600">データなし</span>
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center justify-end gap-1">
                  <button
                    id={`copy-trend-btn-${trend.rank}`}
                    type="button"
                    onClick={(e) => handleCopy(e, trend.query)}
                    className="p-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700/60 transition-colors cursor-pointer"
                    title="キーワードをコピー"
                    aria-label="キーワードをコピー"
                  >
                    {copiedKeyword === trend.query ? (
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                  <a
                    id={`x-trend-link-${trend.rank}`}
                    href={`https://x.com/search?q=${encodeURIComponent(trend.query)}&f=live`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="p-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700/60 transition-colors"
                    title="Xで直接開く"
                    aria-label="Xで直接開く"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Mode 2: Clean Card Grid View */}
      {viewMode === "grid" && processedTrends.length > 0 && (
        <div
          id="trends-grid-view"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {processedTrends.map((trend) => {
            const hasSentiment = trend.positive > 0 || trend.negative > 0;
            return (
              <div
                key={`grid-${trend.rank}-${trend.query}`}
                id={`trend-grid-card-${trend.rank}`}
                onClick={() => onSelectKeyword(trend.query)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectKeyword(trend.query);
                  }
                }}
                className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-600 rounded-xl p-5 transition-colors cursor-pointer flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs mb-2">
                    <span className="flex items-center gap-2">
                      <span className={`font-mono tabular-nums text-sm ${getRankStyle(trend.rank)}`}>
                        {trend.rank}位
                      </span>
                      {trend.genre && (
                        <>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <span className="text-slate-500 dark:text-slate-400">{trend.genre}</span>
                        </>
                      )}
                    </span>
                    {trend.rankUp === 1 && (
                      <span className="text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-0.5">
                        <TrendingUp className="w-3 h-3" /> 急上昇
                      </span>
                    )}
                  </div>

                  <h2 className="text-base font-bold text-slate-900 dark:text-white group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors mb-2">
                    {trend.query}
                  </h2>

                  {trend.childBuzz && trend.childBuzz.length > 0 && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2 mb-4">
                      {trend.childBuzz.slice(0, 4).join(" · ")}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                  {hasSentiment && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                        <span className="text-emerald-700 dark:text-emerald-400">
                          好 {trend.positive}%
                        </span>
                        <span className="text-rose-600 dark:text-rose-400">
                          否 {trend.negative}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
                        <div className="h-full bg-emerald-500" style={{ width: `${trend.positive}%` }} />
                        <div className="h-full bg-rose-500" style={{ width: `${trend.negative}%` }} />
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {trend.tweetCount ? `${trend.tweetCount.toLocaleString()}件` : "急上昇"}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleCopy(e, trend.query)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      title="コピー"
                      aria-label="コピー"
                    >
                      {copiedKeyword === trend.query ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Mode 3: Compact Table View */}
      {viewMode === "table" && processedTrends.length > 0 && (
        <div
          id="trends-table-view"
          className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl overflow-hidden"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/50 text-xs font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800/80">
                <tr>
                  <th className="py-3 px-4 w-14 text-center">順位</th>
                  <th className="py-3 px-4">キーワード</th>
                  <th className="py-3 px-4 w-32">ジャンル</th>
                  <th className="py-3 px-4 text-right w-28">ポスト数</th>
                  <th className="py-3 px-4 w-44">好意・否定比率</th>
                  <th className="py-3 px-4 text-center w-20">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {processedTrends.map((trend) => (
                  <tr
                    key={`table-${trend.rank}-${trend.query}`}
                    onClick={() => onSelectKeyword(trend.query)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/35 cursor-pointer transition-colors"
                  >
                    <td className={`py-3 px-4 text-center font-mono tabular-nums ${getRankStyle(trend.rank)}`}>
                      {trend.rank}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                      <span className="inline-flex items-center gap-2">
                        <span>{trend.query}</span>
                        {trend.rankUp === 1 && (
                          <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                            急上昇
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400">
                      {trend.genre || "—"}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {trend.tweetCount ? trend.tweetCount.toLocaleString() : "—"}
                    </td>
                    <td className="py-3 px-4">
                      {trend.positive > 0 || trend.negative > 0 ? (
                        <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                          <span className="text-emerald-700 dark:text-emerald-400 w-9">
                            {trend.positive}%
                          </span>
                          <div className="w-16 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex shrink-0">
                            <div className="bg-emerald-500 h-full" style={{ width: `${trend.positive}%` }} />
                            <div className="bg-rose-500 h-full" style={{ width: `${trend.negative}%` }} />
                          </div>
                          <span className="text-rose-600 dark:text-rose-400 w-9 text-right">
                            {trend.negative}%
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 dark:text-slate-600">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={(e) => handleCopy(e, trend.query)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700/60 transition-colors cursor-pointer"
                        title="コピー"
                        aria-label="コピー"
                      >
                        {copiedKeyword === trend.query ? (
                          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
