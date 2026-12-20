import React from "react";
import { HotBuzzItem } from "../types";

interface HotBuzzPillsProps {
  items: HotBuzzItem[];
  onSelectKeyword: (keyword: string) => void;
}

export const HotBuzzPills: React.FC<HotBuzzPillsProps> = ({ items, onSelectKeyword }) => {
  if (!items || items.length === 0) return null;

  return (
    <div
      id="hot-buzz-section"
      className="flex items-start sm:items-center gap-3 pb-4 mb-5 border-b border-slate-200 dark:border-slate-800/80"
    >
      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 pt-1 sm:pt-0">
        急上昇
      </span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {items.map((item, idx) => (
          <button
            key={`hot-${idx}-${item.query}`}
            id={`hot-buzz-pill-${idx}`}
            type="button"
            onClick={() => onSelectKeyword(item.query)}
            className="text-sm font-medium text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="text-slate-400 dark:text-slate-500 mr-0.5">#</span>
            {item.query}
          </button>
        ))}
      </div>
    </div>
  );
};
