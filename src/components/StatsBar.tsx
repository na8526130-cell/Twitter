import React from "react";
import { BuzzTrendItem } from "../types";
import { AlertTriangle, ArrowRight } from "lucide-react";

interface StatsBarProps {
  trends: BuzzTrendItem[];
  totalDelaysCount: number;
  onSelectKeyword: (keyword: string) => void;
  onOpenTrains: () => void;
}

export const StatsBar: React.FC<StatsBarProps> = ({
  trends,
  totalDelaysCount,
  onSelectKeyword,
  onOpenTrains,
}) => {
  if (!trends || trends.length === 0) return null;

  const top1 = trends[0];
  const totalVolume = trends.reduce((acc, curr) => acc + (curr.tweetCount || 0), 0);

  const highestPositive = [...trends]
    .filter((t) => (t.positive || 0) > 0)
    .sort((a, b) => (b.positive || 0) - (a.positive || 0))[0];

  const genreCounts: Record<string, number> = {};
  for (const t of trends) {
    const g = t.genre || "一般";
    genreCounts[g] = (genreCounts[g] || 0) + 1;
  }
  const topGenre = Object.entries(genreCounts).sort((a, b) => b[1] - a[1])[0];

  return (
    <section
      id="stats-overview-grid"
      aria-label="トレンド概要"
      className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800/80 overflow-hidden mb-5"
    >
      {/* Top 1 Trend */}
      <button
        id="stat-card-top1"
        type="button"
        onClick={() => top1 && onSelectKeyword(top1.query)}
        className="text-left p-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer group border-r lg:border-r-0 border-slate-200 dark:border-slate-800/80"
      >
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
          トレンド 1位
        </div>
        <div className="text-base font-bold text-slate-900 dark:text-white truncate group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
          {top1 ? top1.query : "取得中"}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums truncate">
          {top1.tweetCount ? `${top1.tweetCount.toLocaleString()}件` : "急上昇"}
          {top1.genre ? ` · ${top1.genre}` : ""}
        </div>
      </button>

      {/* Total Post Volume */}
      <div id="stat-card-volume" className="p-4">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
          総ポスト数（上位20件）
        </div>
        <div className="text-base font-bold text-slate-900 dark:text-white font-mono tabular-nums">
          {totalVolume > 0 ? totalVolume.toLocaleString() : "—"}
          <span className="text-xs font-sans font-normal text-slate-500 dark:text-slate-400 ml-1">
            件
          </span>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
          最多: {topGenre ? `${topGenre[0]}（${topGenre[1]}件）` : "一般"}
        </div>
      </div>

      {/* Highest Positive */}
      <button
        id="stat-card-positive"
        type="button"
        onClick={() => highestPositive && onSelectKeyword(highestPositive.query)}
        disabled={!highestPositive}
        className="text-left p-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer group border-r lg:border-r-0 border-slate-200 dark:border-slate-800/80 disabled:cursor-default"
      >
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
          好感度トップ
        </div>
        <div className="text-base font-bold text-slate-900 dark:text-white truncate group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
          {highestPositive ? highestPositive.query : "集計中"}
        </div>
        <div className="text-xs mt-1 tabular-nums truncate">
          {highestPositive ? (
            <>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                ポジティブ {highestPositive.positive}%
              </span>
              <span className="text-slate-400 dark:text-slate-600 mx-1.5">·</span>
              <span className="text-slate-500 dark:text-slate-400">{highestPositive.rank}位</span>
            </>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">好意的な話題</span>
          )}
        </div>
      </button>

      {/* Railway Status */}
      <button
        id="stat-card-railway"
        type="button"
        onClick={onOpenTrains}
        className={`text-left p-4 transition-colors cursor-pointer group ${
          totalDelaysCount > 0
            ? "bg-amber-50/70 dark:bg-amber-950/20 hover:bg-amber-50 dark:hover:bg-amber-950/35"
            : "hover:bg-slate-50 dark:hover:bg-slate-800/40"
        }`}
      >
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
          鉄道運行情報
        </div>
        <div
          className={`text-base font-bold flex items-center gap-1.5 truncate ${
            totalDelaysCount > 0
              ? "text-amber-800 dark:text-amber-300"
              : "text-emerald-700 dark:text-emerald-400"
          }`}
        >
          {totalDelaysCount > 0 && <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span className="truncate tabular-nums">
            {totalDelaysCount > 0 ? `${totalDelaysCount}路線に遅延あり` : "全国 平常運転"}
          </span>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1 group-hover:text-slate-900 dark:group-hover:text-slate-200 transition-colors">
          <span>路線一覧を確認</span>
          <ArrowRight className="w-3 h-3" />
        </div>
      </button>
    </section>
  );
};
