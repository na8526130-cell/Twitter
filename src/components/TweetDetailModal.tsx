import React, { useEffect, useState, useCallback, useRef } from "react";
import { KeywordSearchResponse, TimelineTweet, VideoPlayerTarget, ImagePreviewTarget } from "../types";
import {
  ArrowLeft,
  RefreshCw,
  ExternalLink,
  Heart,
  Repeat,
  MessageSquare,
  Search,
  AlertCircle,
  Copy,
  Check,
  User,
  Download,
  Play,
  ArrowUp,
  Pause,
  SlidersHorizontal,
  Bookmark,
  EyeOff,
  History,
  X,
  Calendar,
} from "lucide-react";
import { RichTweetText } from "./RichTweetText";
import { useLocalPrefs, isTextMuted } from "../utils/localStore";

interface TweetDetailModalProps {
  keyword: string;
  onClose: () => void;
  onSelectKeyword: (kw: string) => void;
  onSelectAccount: (screenName: string) => void;
  onOpenPost: (tweetId: string, screenName?: string) => void;
  onPlayVideo: (video: VideoPlayerTarget) => void;
  onPreviewImage: (image: ImagePreviewTarget) => void;
}

function getRelativeDateStr(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86400 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const TweetDetailModal: React.FC<TweetDetailModalProps> = ({
  keyword,
  onClose,
  onSelectKeyword,
  onSelectAccount,
  onOpenPost,
  onPlayVideo,
  onPreviewImage,
}) => {
  const { searchHistory, mutedWords, blurSensitive, isBookmarked, toggleBookmark } = useLocalPrefs();

  const [tweets, setTweets] = useState<TimelineTweet[]>([]);
  const [totalResults, setTotalResults] = useState<number | null>(null);
  const [relatedHashtags, setRelatedHashtags] = useState<string[]>([]);
  const [nextOldestId, setNextOldestId] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [customKeywordInput, setCustomKeywordInput] = useState("");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [revealedSensitive, setRevealedSensitive] = useState<Record<string, boolean>>({});

  const [sortMode, setSortMode] = useState<"t" | "h" | "all">("t");
  const [mediaFilter, setMediaFilter] = useState<"all" | "video" | "image">("all");
  const [infiniteScrollEnabled, setInfiniteScrollEnabled] = useState(true);

  // Advanced search filter states (draft inputs vs applied values)
  const [showFilters, setShowFilters] = useState(false);
  const [sinceInput, setSinceInput] = useState("");
  const [untilInput, setUntilInput] = useState("");
  const [minLikesInput, setMinLikesInput] = useState<number>(0);
  const [excludeInput, setExcludeInput] = useState("");
  const [userInput, setUserInput] = useState("");

  const [appliedFilters, setAppliedFilters] = useState<{
    since: string;
    until: string;
    minLikes: number;
    exclude: string;
    user: string;
  }>({
    since: "",
    until: "",
    minLikes: 0,
    exclude: "",
    user: "",
  });

  const [isLiveActive, setIsLiveActive] = useState(true);
  const [pendingNewTweets, setPendingNewTweets] = useState<TimelineTweet[]>([]);

  const bottomSentinelRef = useRef<HTMLDivElement>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const activeFilterCount =
    (appliedFilters.since ? 1 : 0) +
    (appliedFilters.until ? 1 : 0) +
    (appliedFilters.minLikes > 0 ? 1 : 0) +
    (appliedFilters.exclude ? 1 : 0) +
    (appliedFilters.user ? 1 : 0);

  const hasDateFilter = Boolean(appliedFilters.since || appliedFilters.until);

  const buildSearchParams = useCallback(
    (
      query: string,
      mode: "t" | "h" | "all",
      mtype: "all" | "video" | "image",
      filters: typeof appliedFilters,
      oldestId?: string
    ) => {
      const params = new URLSearchParams({
        p: query,
        md: mode,
        mtype,
      });
      if (filters.since) params.set("since", filters.since);
      if (filters.until) params.set("until", filters.until);
      if (filters.minLikes > 0) params.set("minLikes", String(filters.minLikes));
      if (filters.exclude.trim()) params.set("exclude", filters.exclude.trim());
      if (filters.user.trim()) params.set("user", filters.user.trim().replace(/^@+/, ""));
      if (oldestId) params.set("oldestId", oldestId);
      return params.toString();
    },
    []
  );

  const fetchInitialTweets = useCallback(
    async (
      query: string,
      mode: "t" | "h" | "all" = "t",
      mtype: "all" | "video" | "image" = "all",
      filters = appliedFilters
    ) => {
      if (!query) return;
      setIsLoading(true);
      setError(null);
      setPendingNewTweets([]);

      try {
        const res = await fetch(
          `/api/realtime/search?${buildSearchParams(query, mode, mtype, filters)}`
        );
        const json: KeywordSearchResponse = await res.json();
        if (json.success) {
          const list = json.tweets || [];
          setTweets(list);
          setTotalResults(json.totalResultsAvailable || list.length);
          setRelatedHashtags(json.relatedHashtags || []);
          setNextOldestId(json.nextOldestId);
        } else {
          setError(json.error || "ポストの取得に失敗しました");
        }
      } catch (err: any) {
        setError(err.message || "ネットワークエラーが発生しました");
      } finally {
        setIsLoading(false);
      }
    },
    [appliedFilters, buildSearchParams]
  );

  const handleLoadMore = useCallback(async () => {
    if (!keyword || isLoadingMore || isLoading || !nextOldestId) return;
    setIsLoadingMore(true);

    try {
      const res = await fetch(
        `/api/realtime/search?${buildSearchParams(
          keyword,
          sortMode,
          mediaFilter,
          appliedFilters,
          nextOldestId
        )}`
      );
      const json: KeywordSearchResponse = await res.json();
      if (json.success && json.tweets) {
        setTweets((prev) => {
          const existingIds = new Set(prev.map((t) => t.id));
          const newEntries = json.tweets.filter((t) => !existingIds.has(t.id));
          return [...prev, ...newEntries];
        });
        setNextOldestId(
          json.nextOldestId && json.nextOldestId !== nextOldestId
            ? json.nextOldestId
            : undefined
        );
      } else {
        setNextOldestId(undefined);
      }
    } catch (err) {
      console.error("Failed to load more tweets:", err);
    } finally {
      setIsLoadingMore(false);
    }
  }, [keyword, sortMode, mediaFilter, appliedFilters, nextOldestId, isLoadingMore, isLoading, buildSearchParams]);

  useEffect(() => {
    if (keyword) {
      setCustomKeywordInput(keyword);
      fetchInitialTweets(keyword, sortMode, mediaFilter, appliedFilters);
    }
  }, [keyword, sortMode, mediaFilter, appliedFilters, fetchInitialTweets]);

  useEffect(() => {
    // Pause live polling when browsing historical date ranges
    if (!keyword || !isLiveActive || hasDateFilter) {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      return;
    }

    const pollForNew = async () => {
      try {
        const res = await fetch(
          `/api/realtime/search?${buildSearchParams(keyword, "t", mediaFilter, appliedFilters)}`
        );
        const json: KeywordSearchResponse = await res.json();
        if (json.success && json.tweets && json.tweets.length > 0) {
          setTweets((currentTweets) => {
            const currentIds = new Set(currentTweets.map((t) => t.id));
            const fresh = json.tweets.filter((t) => !currentIds.has(t.id));
            if (fresh.length > 0) {
              setPendingNewTweets((prev) => {
                const prevIds = new Set(prev.map((p) => p.id));
                const strictlyNew = fresh.filter((f) => !prevIds.has(f.id));
                return [...strictlyNew, ...prev];
              });
            }
            return currentTweets;
          });
        }
      } catch {
        // silent background polling
      }
    };

    pollTimerRef.current = setInterval(pollForNew, 10000);
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [keyword, isLiveActive, hasDateFilter, mediaFilter, appliedFilters, buildSearchParams]);

  useEffect(() => {
    if (!infiniteScrollEnabled || isLoading || isLoadingMore || !nextOldestId) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          handleLoadMore();
        }
      },
      { rootMargin: "320px" }
    );

    const target = bottomSentinelRef.current;
    if (target) observer.observe(target);

    return () => {
      if (target) observer.unobserve(target);
    };
  }, [infiniteScrollEnabled, handleLoadMore, isLoading, isLoadingMore, nextOldestId]);

  const handleApplyPendingNewTweets = () => {
    if (pendingNewTweets.length === 0) return;
    setTweets((prev) => {
      const prevIds = new Set(prev.map((t) => t.id));
      const fresh = pendingNewTweets.filter((t) => !prevIds.has(t.id));
      return [...fresh, ...prev];
    });
    setPendingNewTweets([]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(keyword);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleNewSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (customKeywordInput.trim() && customKeywordInput !== keyword) {
      onSelectKeyword(customKeywordInput.trim());
    } else if (customKeywordInput.trim()) {
      fetchInitialTweets(customKeywordInput.trim(), sortMode, mediaFilter, appliedFilters);
    }
  };

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedFilters({
      since: sinceInput,
      until: untilInput,
      minLikes: minLikesInput,
      exclude: excludeInput.trim(),
      user: userInput.trim().replace(/^@+/, ""),
    });
  };

  const handleResetFilters = () => {
    setSinceInput("");
    setUntilInput("");
    setMinLikesInput(0);
    setExcludeInput("");
    setUserInput("");
    setAppliedFilters({ since: "", until: "", minLikes: 0, exclude: "", user: "" });
  };

  const handlePresetUntil = (daysAgo: number) => {
    const dateStr = daysAgo === 0 ? "" : getRelativeDateStr(daysAgo);
    setUntilInput(dateStr);
    setAppliedFilters((prev) => ({ ...prev, until: dateStr }));
  };

  const handleDownloadMedia = async (mediaUrl: string, tweetId: string, type: string) => {
    setDownloadingId(mediaUrl);
    try {
      const ext = type === "video" ? "mp4" : "jpg";
      const filename = `x-${type}-${tweetId || Date.now()}.${ext}`;
      const downloadUrl = mediaUrl.startsWith("data:")
        ? mediaUrl
        : `/api/proxy/download?url=${encodeURIComponent(
            mediaUrl
          )}&filename=${encodeURIComponent(filename)}`;

      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error("Download failed:", err);
    } finally {
      setTimeout(() => setDownloadingId(null), 1500);
    }
  };

  const displayedTweets = tweets.filter((t) => {
    if (mutedWords.length > 0 && isTextMuted(t.displayText || t.displayTextBody || "", t.name, t.screenName, mutedWords)) {
      return false;
    }
    if (mediaFilter === "video") {
      return t.media && t.media.some((m) => m.type === "video" || m.mediaUrl.includes(".m3u8") || m.mediaUrl.includes(".mp4"));
    }
    if (mediaFilter === "image") {
      return (
        t.media &&
        t.media.some((m) => m.type !== "video" && !m.mediaUrl.includes(".m3u8") && !m.mediaUrl.includes(".mp4"))
      );
    }
    return true;
  });

  const mutedHiddenCount = Math.max(0, tweets.length - displayedTweets.length);

  const xSearchParts = [keyword];
  if (appliedFilters.user) xSearchParts.push(`from:${appliedFilters.user}`);
  if (appliedFilters.exclude) {
    appliedFilters.exclude.split(/\s+/).filter(Boolean).forEach((w) => xSearchParts.push(`-${w}`));
  }
  if (appliedFilters.since) xSearchParts.push(`since:${appliedFilters.since}`);
  if (appliedFilters.until) xSearchParts.push(`until:${appliedFilters.until}`);
  if (appliedFilters.minLikes > 0) xSearchParts.push(`min_faves:${appliedFilters.minLikes}`);
  const xSearchUrl = `https://x.com/search?q=${encodeURIComponent(xSearchParts.join(" "))}&f=live`;

  return (
    <div id="search-results-page" className="max-w-3xl mx-auto space-y-4">
      {/* Top navigation & search controls */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <button
            id="close-tweet-modal-btn"
            type="button"
            onClick={onClose}
            className="h-9 px-3 -ml-2 rounded-lg text-sm font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800/80 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>戻る</span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {!hasDateFilter && (
              <button
                id="modal-live-toggle"
                type="button"
                onClick={() => setIsLiveActive(!isLiveActive)}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
                  isLiveActive
                    ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/60"
                    : "bg-white dark:bg-[#131924] text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800"
                }`}
                title={isLiveActive ? "自動受信中（クリックで一時停止）" : "停止中（クリックで再開）"}
              >
                {isLiveActive ? (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                ) : (
                  <Pause className="w-3 h-3 shrink-0" />
                )}
                <span>{isLiveActive ? "自動更新中" : "停止中"}</span>
              </button>
            )}

            <button
              id="refresh-modal-tweets-btn"
              type="button"
              onClick={() => fetchInitialTweets(keyword, sortMode, mediaFilter, appliedFilters)}
              disabled={isLoading}
              className="h-8 w-8 rounded-lg flex items-center justify-center bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              title="再読み込み"
              aria-label="再読み込み"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
            </button>

            <a
              id="modal-x-url"
              href={xSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-8 px-3 rounded-lg bg-slate-900 dark:bg-rose-600 hover:bg-slate-800 dark:hover:bg-rose-500 text-white text-xs font-semibold hidden sm:flex items-center gap-1 whitespace-nowrap transition-colors"
              title="Xで直接開く"
            >
              <span>Xで開く</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Search Input */}
        <form onSubmit={handleNewSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={customKeywordInput}
              onChange={(e) => setCustomKeywordInput(e.target.value)}
              placeholder="キーワード・話題・@IDを検索..."
              className="w-full h-10 pl-9 pr-3 bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 focus:border-rose-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition-colors"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`h-10 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer whitespace-nowrap ${
              showFilters || activeFilterCount > 0
                ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100"
                : "bg-white dark:bg-[#131924] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-600"
            }`}
            title="詳細フィルター"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">フィルター</span>
            {activeFilterCount > 0 && (
              <span className="font-mono tabular-nums">({activeFilterCount})</span>
            )}
          </button>
          <button
            type="submit"
            className="h-10 px-4 bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold rounded-lg transition-colors shrink-0 cursor-pointer whitespace-nowrap"
          >
            検索
          </button>
        </form>

        {/* Collapsible Advanced Search Filters */}
        {showFilters && (
          <form
            onSubmit={handleApplyFilters}
            className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl p-4 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                <span>高度な検索フィルター</span>
              </h2>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="text-xs text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>すべて解除</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400 font-medium block">ユーザー絞り込み（@ID）</span>
                <input
                  type="text"
                  value={userInput}
                  onChange={(e) => setUserInput(e.target.value)}
                  placeholder="例: YahooNewsTopics"
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500"
                />
              </label>

              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400 font-medium block">除外ワード（スペース区切り）</span>
                <input
                  type="text"
                  value={excludeInput}
                  onChange={(e) => setExcludeInput(e.target.value)}
                  placeholder="例: PR 広告 募集"
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500"
                />
              </label>

              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400 font-medium block">開始日（以降）</span>
                <input
                  type="date"
                  value={sinceInput}
                  onChange={(e) => setSinceInput(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500"
                />
              </label>

              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400 font-medium block">終了日（以前・過去ジャンプ）</span>
                <input
                  type="date"
                  value={untilInput}
                  onChange={(e) => setUntilInput(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500"
                />
              </label>

              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400 font-medium block">いいね数（以上）</span>
                <select
                  value={minLikesInput}
                  onChange={(e) => setMinLikesInput(Number(e.target.value))}
                  className="w-full h-9 px-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500 cursor-pointer"
                >
                  <option value={0}>指定なし</option>
                  <option value={10}>10 いいね以上</option>
                  <option value={50}>50 いいね以上</option>
                  <option value={100}>100 いいね以上</option>
                  <option value={500}>500 いいね以上</option>
                  <option value={1000}>1,000 いいね以上</option>
                </select>
              </label>
            </div>

            {/* Quick historical date jump buttons */}
            <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800/70">
              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                <span>時期をさかのぼる</span>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "最新", days: 0 },
                  { label: "1週間前", days: 7 },
                  { label: "1ヶ月前", days: 30 },
                  { label: "3ヶ月前", days: 90 },
                  { label: "1年前", days: 365 },
                  { label: "2年前", days: 730 },
                  { label: "3年前", days: 1095 },
                  { label: "5年前", days: 1825 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => handlePresetUntil(preset.days)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                      (preset.days === 0 && !appliedFilters.until) ||
                      (preset.days > 0 && appliedFilters.until === getRelativeDateStr(preset.days))
                        ? "bg-rose-600 text-white border-rose-600"
                        : "bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-600"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowFilters(false)}
                className="h-8 px-3 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                閉じる
              </button>
              <button
                type="submit"
                className="h-8 px-4 rounded-lg bg-slate-900 dark:bg-rose-600 hover:bg-slate-800 dark:hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
              >
                フィルターを適用
              </button>
            </div>
          </form>
        )}

        {/* Keyword Heading & Count */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight break-words">
                {keyword}
              </h1>
              <button
                type="button"
                onClick={handleCopy}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                title="キーワードをコピー"
                aria-label="キーワードをコピー"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {displayedTweets.length}件表示中
              {totalResults ? ` · 全約${totalResults.toLocaleString()}件` : ""}
              {mutedHiddenCount > 0 ? ` · ミュート非表示 ${mutedHiddenCount}件` : ""}
            </p>
          </div>
        </div>

        {/* Applied filter summary chips */}
        {activeFilterCount > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
            {appliedFilters.user && (
              <span className="font-mono text-rose-600 dark:text-rose-400">@{appliedFilters.user}</span>
            )}
            {appliedFilters.exclude && (
              <span>除外: {appliedFilters.exclude}</span>
            )}
            {appliedFilters.since && <span>{appliedFilters.since} 以降</span>}
            {appliedFilters.until && <span>{appliedFilters.until} 以前</span>}
            {appliedFilters.minLikes > 0 && (
              <span className="tabular-nums">いいね {appliedFilters.minLikes.toLocaleString()}+</span>
            )}
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 underline underline-offset-2 cursor-pointer"
            >
              クリア
            </button>
          </div>
        )}

        {/* Sort & Media filters */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900/90 rounded-lg">
            {(
              [
                { id: "t", label: "最新順" },
                { id: "h", label: "話題順" },
                { id: "all", label: "すべて" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSortMode(opt.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  sortMode === opt.id
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900/90 rounded-lg">
            {(
              [
                { id: "all", label: "全件" },
                { id: "video", label: "動画" },
                { id: "image", label: "画像" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMediaFilter(opt.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  mediaFilter === opt.id
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Related hashtags */}
        {relatedHashtags && relatedHashtags.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="text-slate-400 dark:text-slate-500">関連</span>
            {relatedHashtags.slice(0, 6).map((tag, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectKeyword(tag.replace(/^#/, ""))}
                className="text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:underline underline-offset-2 transition-colors cursor-pointer"
              >
                #{tag.replace(/^#/, "")}
              </button>
            ))}
          </div>
        )}

        {/* Recent search history */}
        {searchHistory.length > 1 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="text-slate-400 dark:text-slate-500 flex items-center gap-1">
              <History className="w-3 h-3" />
              <span>履歴</span>
            </span>
            {searchHistory
              .filter((h) => h.query !== keyword)
              .slice(0, 6)
              .map((item) => (
                <button
                  key={item.query}
                  type="button"
                  onClick={() => onSelectKeyword(item.query)}
                  className="text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:underline underline-offset-2 transition-colors cursor-pointer"
                >
                  {item.query}
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Pending new posts bar */}
      {pendingNewTweets.length > 0 && (
        <div className="sticky top-16 z-20 flex justify-center">
          <button
            id="live-new-tweets-bar"
            type="button"
            onClick={handleApplyPendingNewTweets}
            className="px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-md flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            <span className="tabular-nums">新着 {pendingNewTweets.length} 件を表示</span>
          </button>
        </div>
      )}

      {/* Full-page Timeline Stream */}
      <div className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl overflow-hidden divide-y divide-slate-200 dark:divide-slate-800/80">
        {isLoading && tweets.length === 0 && (
          <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="p-4 sm:p-5 animate-pulse space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-800" />
                  <div className="space-y-1.5 flex-1">
                    <div className="w-32 h-3.5 bg-slate-200 dark:bg-slate-800 rounded" />
                    <div className="w-20 h-3 bg-slate-100 dark:bg-slate-800/60 rounded" />
                  </div>
                </div>
                <div className="space-y-2 pl-13">
                  <div className="w-full h-3.5 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="w-4/5 h-3.5 bg-slate-100 dark:bg-slate-800/60 rounded" />
                </div>
              </div>
            ))}
          </div>
        )}

        {error && (
          <div className="p-5">
            <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 rounded-xl p-4 text-rose-800 dark:text-rose-200 text-sm flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
              <div>
                <p className="font-semibold">データの取得エラー</p>
                <p className="text-xs opacity-80 mt-0.5">{error}</p>
              </div>
            </div>
          </div>
        )}

        {!isLoading && displayedTweets.length === 0 && !error && (
          <div className="text-center py-14 px-5 text-slate-500 dark:text-slate-400">
            <MessageSquare className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-700" />
            <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm">
              該当するポストが見つかりませんでした
            </p>
            <p className="text-xs mt-1">
              別のキーワードやフィルター条件を試してください。
            </p>
          </div>
        )}

        {displayedTweets.map((tweet: TimelineTweet, idx: number) => {
          const tweetDirectUrl =
            tweet.url || (tweet.id ? `https://x.com/i/status/${tweet.id}` : "");
          const isSensitiveBlurred =
            blurSensitive && tweet.possiblySensitive && !revealedSensitive[tweet.id];
          const saved = isBookmarked(tweet.id);

          const imageMediaItems = (tweet.media || []).filter(
            (m) =>
              m.type !== "video" &&
              m.type !== "youTube" &&
              !m.mediaUrl.includes(".m3u8") &&
              !m.mediaUrl.includes(".mp4")
          );
          const gallerySlides = imageMediaItems.map((im, i) => ({
            url: im.mediaUrl,
            title: tweet.displayText.slice(0, 60),
            filename: `x-image-${tweet.id}-${i}.jpg`,
          }));

          return (
            <article
              key={`page-tweet-${tweet.id || idx}`}
              id={`stream-tweet-${idx}`}
              className="p-4 sm:p-5 hover:bg-slate-50/70 dark:hover:bg-slate-800/25 transition-colors"
            >
              <div className="flex gap-3">
                {/* Clickable Avatar */}
                <button
                  type="button"
                  onClick={() => tweet.screenName && onSelectAccount(tweet.screenName)}
                  disabled={!tweet.screenName}
                  className="shrink-0 rounded-full h-10 w-10 cursor-pointer hover:opacity-85 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:cursor-default"
                  title={tweet.screenName ? `@${tweet.screenName} の投稿一覧を表示` : undefined}
                  aria-label={tweet.screenName ? `@${tweet.screenName} のアカウントを開く` : "ユーザー"}
                >
                  {tweet.profileImage ? (
                    <img
                      src={tweet.profileImage}
                      alt={tweet.name}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover bg-slate-200 dark:bg-slate-800"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                      <User className="w-5 h-5" />
                    </div>
                  )}
                </button>

                <div className="flex-1 min-w-0 space-y-2">
                  {/* Author Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => tweet.screenName && onSelectAccount(tweet.screenName)}
                        disabled={!tweet.screenName}
                        className="text-left group cursor-pointer max-w-full block disabled:cursor-default"
                        title={tweet.screenName ? `@${tweet.screenName} の投稿一覧を表示` : undefined}
                      >
                        <div className="font-bold text-slate-900 dark:text-white text-sm truncate group-hover:underline underline-offset-2">
                          {tweet.name || "ユーザー"}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-0">
                          <span className="truncate group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">
                            @{tweet.screenName || "user"}
                          </span>
                          {(tweet.formattedDateTime || tweet.formattedTime) && (
                            <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
                              · {tweet.formattedDateTime || tweet.formattedTime}
                            </span>
                          )}
                        </div>
                      </button>
                    </div>
                    {tweetDirectUrl && (
                      <a
                        href={tweetDirectUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 -mr-1 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                        title="Xで開く"
                        aria-label="Xで開く"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                  </div>

                  {/* Body (click opens detail view unless selecting text) */}
                  <div
                    className={tweet.id ? "cursor-pointer" : undefined}
                    onClick={() => {
                      if (!tweet.id) return;
                      if (window.getSelection()?.toString()) return;
                      onOpenPost(tweet.id, tweet.screenName);
                    }}
                  >
                    <RichTweetText
                      text={tweet.displayText || tweet.displayTextBody || ""}
                      onSelectAccount={onSelectAccount}
                      onSelectKeyword={onSelectKeyword}
                      className="text-[15px] text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words select-text"
                    />
                  </div>

                  {/* Media */}
                  {tweet.media && tweet.media.length > 0 && (
                    <div
                      className={`grid gap-2 pt-1 ${
                        tweet.media.length === 1 ? "grid-cols-1" : "grid-cols-2"
                      }`}
                    >
                      {tweet.media.map((m, mIdx) => {
                        const isYouTube =
                          m.type === "youTube" || m.mediaUrl.includes("youtu");
                        const isVideo =
                          m.type === "video" ||
                          isYouTube ||
                          m.mediaUrl.includes(".m3u8") ||
                          m.mediaUrl.includes(".mp4");
                        const isDl = downloadingId === m.mediaUrl;
                        const slideIndex = imageMediaItems.findIndex((im) => im.mediaUrl === m.mediaUrl);

                        const handleTriggerPlay = (e: React.MouseEvent) => {
                          e.stopPropagation();
                          onPlayVideo({
                            url: m.mediaUrl,
                            streamUrl:
                              !isYouTube &&
                              (m.mediaUrl.includes(".m3u8") || m.mediaUrl.includes(".mp4"))
                                ? `/api/proxy/stream?url=${encodeURIComponent(m.mediaUrl)}`
                                : undefined,
                            title: tweet.displayText.slice(0, 60),
                            authorName: tweet.name,
                            authorHandle: tweet.screenName,
                            poster: m.thumbnailUrl || m.mediaUrl,
                            tweetId: tweet.id,
                            tweetUrl: tweetDirectUrl,
                            videoType: isYouTube
                              ? "youtube"
                              : m.mediaUrl.includes(".m3u8")
                              ? "hls"
                              : "mp4",
                          });
                        };

                        return (
                          <div
                            key={mIdx}
                            className="relative bg-slate-100 dark:bg-slate-900 rounded-xl overflow-hidden max-h-96 flex items-center justify-center border border-slate-200 dark:border-slate-800"
                          >
                            <img
                              src={m.thumbnailUrl || m.mediaUrl}
                              alt="添付メディア"
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              className={`w-full h-full object-cover max-h-96 cursor-pointer transition duration-200 ${
                                isSensitiveBlurred ? "blur-2xl scale-105" : ""
                              }`}
                              onClick={(e) => {
                                if (isSensitiveBlurred) {
                                  setRevealedSensitive((prev) => ({ ...prev, [tweet.id]: true }));
                                  return;
                                }
                                if (isVideo) {
                                  handleTriggerPlay(e);
                                } else {
                                  onPreviewImage({
                                    url: m.mediaUrl,
                                    title: tweet.displayText.slice(0, 60),
                                    authorName: tweet.name,
                                    tweetUrl: tweetDirectUrl,
                                    filename: `x-image-${tweet.id}-${mIdx}.jpg`,
                                    images: gallerySlides.length > 0 ? gallerySlides : undefined,
                                    initialIndex: slideIndex >= 0 ? slideIndex : 0,
                                  });
                                }
                              }}
                            />

                            {isSensitiveBlurred && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRevealedSensitive((prev) => ({ ...prev, [tweet.id]: true }));
                                }}
                                className="absolute inset-0 bg-slate-950/55 flex flex-col items-center justify-center gap-1.5 text-white text-xs font-semibold cursor-pointer"
                              >
                                <EyeOff className="w-5 h-5" />
                                <span>センシティブ内容を表示</span>
                              </button>
                            )}

                            {!isSensitiveBlurred && isVideo && (
                              <button
                                type="button"
                                onClick={handleTriggerPlay}
                                className="absolute inset-0 bg-black/30 hover:bg-black/20 flex items-center justify-center transition-colors cursor-pointer"
                                title="ストリーム再生"
                                aria-label="ストリーム再生"
                              >
                                <span className="w-12 h-12 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-lg">
                                  <Play className="w-5 h-5 fill-current ml-0.5" />
                                </span>
                              </button>
                            )}

                            {!isSensitiveBlurred && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDownloadMedia(
                                    isVideo ? m.rawMediaUrl || m.mediaUrl : m.mediaUrl,
                                    tweet.id,
                                    isVideo ? "video" : "image"
                                  );
                                }}
                                disabled={isDl}
                                className="absolute top-2 right-2 p-1.5 rounded-lg bg-slate-950/70 hover:bg-rose-600 text-white backdrop-blur-xs transition-colors cursor-pointer"
                                title="保存"
                                aria-label="メディアを保存"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Engagement stats & Actions */}
                  <div className="flex items-center justify-between gap-2 pt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-4 sm:gap-5">
                      <span className="flex items-center gap-1.5">
                        <Heart className="w-3.5 h-3.5 text-rose-500" />
                        {tweet.likesCount.toLocaleString()}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Repeat className="w-3.5 h-3.5" />
                        {tweet.rtCount.toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => tweet.id && onOpenPost(tweet.id, tweet.screenName)}
                        className="flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                        title="返信・引用・詳細を見る"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        {tweet.replyCount.toLocaleString()}
                      </button>
                    </div>

                    {tweet.id && (
                      <div className="flex items-center gap-1 font-sans">
                        <button
                          type="button"
                          onClick={() => onOpenPost(tweet.id, tweet.screenName)}
                          className="px-2 py-1 rounded-md text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          詳細
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            toggleBookmark({
                              id: tweet.id,
                              text: tweet.displayText || tweet.displayTextBody || "",
                              name: tweet.name,
                              screenName: tweet.screenName,
                              profileImage: tweet.profileImage,
                              thumbnailUrl: tweet.media?.[0]?.thumbnailUrl || tweet.media?.[0]?.mediaUrl,
                              formattedDateTime: tweet.formattedDateTime || tweet.formattedTime,
                              url: tweetDirectUrl,
                            })
                          }
                          className={`p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer ${
                            saved
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-slate-400 hover:text-slate-900 dark:hover:text-white"
                          }`}
                          title={saved ? "ブックマーク解除" : "ブックマークに保存"}
                          aria-label="ブックマーク"
                        >
                          <Bookmark className={`w-3.5 h-3.5 ${saved ? "fill-current" : ""}`} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Pagination / Infinite Scroll */}
      {displayedTweets.length > 0 && (
        <div className="py-4 flex flex-col items-center justify-center gap-3">
          <div ref={bottomSentinelRef} className="h-1 w-full" />
          {nextOldestId ? (
            <div className="flex flex-wrap items-center justify-center gap-4">
              <button
                id="modal-load-more-btn"
                type="button"
                onClick={handleLoadMore}
                disabled={isLoadingMore}
                className="px-5 py-2 rounded-lg bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-600 text-slate-800 dark:text-slate-200 text-sm font-semibold flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingMore ? "animate-spin" : ""}`} />
                <span>{isLoadingMore ? "過去の投稿を読み込み中..." : "さらに過去の投稿を読み込む"}</span>
              </button>

              <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={infiniteScrollEnabled}
                  onChange={(e) => setInfiniteScrollEnabled(e.target.checked)}
                  className="accent-rose-600 rounded"
                />
                <span>自動読み込み</span>
              </label>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              取得可能な投稿をすべて表示しました
            </p>
          )}
        </div>
      )}
    </div>
  );
};
