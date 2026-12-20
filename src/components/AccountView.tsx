import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  AccountDetailResponse,
  AccountProfile,
  TimelineTweet,
  VideoPlayerTarget,
  ImagePreviewTarget,
} from "../types";
import {
  ArrowLeft,
  RefreshCw,
  ExternalLink,
  MapPin,
  Link2,
  Calendar,
  BadgeCheck,
  Lock,
  Copy,
  Check,
  Heart,
  Repeat,
  MessageSquare,
  Quote,
  Search,
  Download,
  Play,
  User,
  AlertCircle,
  LayoutGrid,
  List,
  X,
  Star,
  Bookmark,
  EyeOff,
} from "lucide-react";
import { RichTweetText } from "./RichTweetText";
import { useLocalPrefs, isTextMuted } from "../utils/localStore";

interface AccountViewProps {
  screenName: string;
  onClose: () => void;
  onSelectAccount: (screenName: string) => void;
  onSelectKeyword: (keyword: string) => void;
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

type AccountTab = "posts" | "image" | "video" | "mentions";

function formatJoinedDate(raw?: string): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return `${d.getFullYear()}年${d.getMonth() + 1}月に登録`;
}

function formatCompactCount(num?: number): string {
  if (num === undefined || num === null) return "-";
  return num.toLocaleString("ja-JP");
}

function safeExternalUrl(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const AccountView: React.FC<AccountViewProps> = ({
  screenName,
  onClose,
  onSelectAccount,
  onSelectKeyword,
  onOpenPost,
  onPlayVideo,
  onPreviewImage,
}) => {
  const {
    mutedWords,
    blurSensitive,
    isFavoriteAccount,
    toggleFavoriteAccount,
    isBookmarked,
    toggleBookmark,
  } = useLocalPrefs();

  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [tweets, setTweets] = useState<TimelineTweet[]>([]);
  const [totalResults, setTotalResults] = useState<number>(0);
  const [nextOldestId, setNextOldestId] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AccountTab>("posts");
  const [sortMode, setSortMode] = useState<"t" | "h">("t");
  const [queryInput, setQueryInput] = useState<string>("");
  const [appliedQuery, setAppliedQuery] = useState<string>("");
  const [untilDate, setUntilDate] = useState<string>("");
  const [minLikes, setMinLikes] = useState<number>(0);
  const [imageLayout, setImageLayout] = useState<"list" | "grid">("list");
  const [copiedHandle, setCopiedHandle] = useState<boolean>(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [autoLoadMore, setAutoLoadMore] = useState<boolean>(true);
  const [avatarFailed, setAvatarFailed] = useState<boolean>(false);
  const [bannerFailed, setBannerFailed] = useState<boolean>(false);
  const [revealedSensitive, setRevealedSensitive] = useState<Record<string, boolean>>({});

  const bottomSentinelRef = useRef<HTMLDivElement>(null);

  const buildApiParams = useCallback(
    (
      tab: AccountTab,
      md: "t" | "h",
      q: string,
      until: string,
      likes: number,
      oldestId?: string
    ) => {
      const apiTab = tab === "mentions" ? "mentions" : "posts";
      const apiMtype = tab === "image" ? "image" : tab === "video" ? "video" : "all";
      const params = new URLSearchParams({
        u: screenName,
        tab: apiTab,
        md,
        mtype: apiMtype,
      });
      if (q.trim()) params.set("q", q.trim());
      if (until) params.set("until", until);
      if (likes > 0) params.set("minLikes", String(likes));
      if (oldestId) params.set("oldestId", oldestId);
      return params.toString();
    },
    [screenName]
  );

  const fetchAccountData = useCallback(
    async (tab: AccountTab, md: "t" | "h", q: string, until: string, likes: number) => {
      setIsLoading(true);
      setError(null);

      try {
        const res = await fetch(
          `/api/realtime/account?${buildApiParams(tab, md, q, until, likes)}`
        );
        const json: AccountDetailResponse = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error || "アカウント情報の取得に失敗しました");
        }
        if (json.profile) {
          setProfile(json.profile);
          setAvatarFailed(false);
          setBannerFailed(false);
        }
        setTweets(json.tweets || []);
        setTotalResults(json.totalResultsAvailable || json.tweets?.length || 0);
        setNextOldestId(json.nextOldestId);
      } catch (err: any) {
        setError(err.message || "ネットワークエラーが発生しました");
      } finally {
        setIsLoading(false);
      }
    },
    [buildApiParams]
  );

  const handleLoadMore = useCallback(async () => {
    if (!nextOldestId || isLoadingMore || isLoading) return;
    setIsLoadingMore(true);

    try {
      const res = await fetch(
        `/api/realtime/account?${buildApiParams(
          activeTab,
          sortMode,
          appliedQuery,
          untilDate,
          minLikes,
          nextOldestId
        )}`
      );
      const json: AccountDetailResponse = await res.json();
      if (json.success && json.tweets) {
        const incoming = json.tweets;
        setTweets((prev) => {
          const seen = new Set(prev.map((t) => t.id));
          const unique = incoming.filter((t) => !seen.has(t.id));
          return [...prev, ...unique];
        });
        setNextOldestId(
          json.nextOldestId && json.nextOldestId !== nextOldestId
            ? json.nextOldestId
            : undefined
        );
      } else {
        setNextOldestId(undefined);
      }
    } catch {
      // keep existing posts on load-more error
    } finally {
      setIsLoadingMore(false);
    }
  }, [
    nextOldestId,
    isLoadingMore,
    isLoading,
    activeTab,
    sortMode,
    appliedQuery,
    untilDate,
    minLikes,
    buildApiParams,
  ]);

  // Reset state when switching to a different account
  useEffect(() => {
    setProfile(null);
    setTweets([]);
    setNextOldestId(undefined);
    setActiveTab("posts");
    setSortMode("t");
    setQueryInput("");
    setAppliedQuery("");
    setUntilDate("");
    setMinLikes(0);
    setImageLayout("list");
    setAvatarFailed(false);
    setBannerFailed(false);
    setRevealedSensitive({});
  }, [screenName]);

  useEffect(() => {
    fetchAccountData(activeTab, sortMode, appliedQuery, untilDate, minLikes);
  }, [screenName, activeTab, sortMode, appliedQuery, untilDate, minLikes, fetchAccountData]);

  // Natural infinite scroll for older posts
  useEffect(() => {
    if (!autoLoadMore || !nextOldestId || isLoading || isLoadingMore) return;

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
  }, [autoLoadMore, nextOldestId, isLoading, isLoadingMore, handleLoadMore]);

  const handleCopyHandle = () => {
    navigator.clipboard.writeText(`@${profile?.screenName || screenName}`);
    setCopiedHandle(true);
    setTimeout(() => setCopiedHandle(false), 1500);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedQuery(queryInput.trim());
  };

  const handleClearSearch = () => {
    setQueryInput("");
    setAppliedQuery("");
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

  const displayName = profile?.name || `@${screenName}`;
  const displayHandle = profile?.screenName || screenName;
  const profileUrl = profile?.profileUrl || `https://x.com/${displayHandle}`;
  const websiteHref = safeExternalUrl(profile?.website?.url);
  const joinedLabel = formatJoinedDate(profile?.joined);

  const displayedTweets = tweets.filter((t) => {
    if (
      mutedWords.length > 0 &&
      isTextMuted(t.displayText || t.displayTextBody || "", t.name, t.screenName, mutedWords)
    ) {
      return false;
    }
    return true;
  });
  const mutedHiddenCount = Math.max(0, tweets.length - displayedTweets.length);
  const isFavorited = isFavoriteAccount(displayHandle);

  // Flatten images when viewing image grid layout
  const imageGridItems =
    activeTab === "image" && imageLayout === "grid"
      ? displayedTweets.flatMap((tweet) => {
          const imgs = (tweet.media || []).filter(
            (m) =>
              m.type !== "video" &&
              m.type !== "youTube" &&
              !m.mediaUrl.includes(".m3u8") &&
              !m.mediaUrl.includes(".mp4")
          );
          const slides = imgs.map((im, sIdx) => ({
            url: im.mediaUrl,
            title: tweet.displayText.slice(0, 60),
            filename: `x-image-${tweet.id}-${sIdx}.jpg`,
          }));
          return imgs.map((m, idx) => ({
            key: `${tweet.id}-${idx}`,
            tweet,
            media: m,
            idx,
            slides,
          }));
        })
      : [];

  return (
    <div id="account-profile-page" className="max-w-3xl mx-auto space-y-4">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          id="account-back-btn"
          type="button"
          onClick={onClose}
          className="h-9 px-3 -ml-2 rounded-lg text-sm font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800/80 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>戻る</span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            id="account-refresh-btn"
            type="button"
            onClick={() => fetchAccountData(activeTab, sortMode, appliedQuery, untilDate, minLikes)}
            disabled={isLoading}
            className="h-8 w-8 rounded-lg flex items-center justify-center bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            title="再読み込み"
            aria-label="再読み込み"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>

          <a
            href={profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-8 px-3 rounded-lg bg-slate-900 dark:bg-rose-600 hover:bg-slate-800 dark:hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <span>Xで開く</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Profile Hero Card */}
      <section className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl overflow-hidden">
        {/* Banner */}
        <div className="relative h-32 sm:h-44 bg-gradient-to-r from-slate-200 via-slate-100 to-slate-200 dark:from-slate-800 dark:via-slate-900 dark:to-slate-800 overflow-hidden">
          {profile?.bannerUrl && !bannerFailed && (
            <img
              src={profile.bannerUrl}
              alt={`${displayName}のヘッダー`}
              referrerPolicy="no-referrer"
              onError={() => setBannerFailed(true)}
              onClick={() =>
                onPreviewImage({
                  url: profile.bannerUrl!,
                  title: `${displayName} のヘッダー画像`,
                  authorName: displayName,
                  tweetUrl: profileUrl,
                  filename: `x-banner-${displayHandle}.jpg`,
                })
              }
              className="w-full h-full object-cover cursor-pointer"
            />
          )}
        </div>

        {/* Avatar & Meta */}
        <div className="px-4 sm:px-6 pb-5">
          <div className="flex items-end justify-between gap-3 -mt-11 sm:-mt-12 mb-3 relative z-10">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full ring-4 ring-white dark:ring-[#131924] bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0">
              {profile?.avatarUrl && !avatarFailed ? (
                <img
                  src={profile.avatarUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  onClick={() =>
                    onPreviewImage({
                      url: profile.avatarUrl,
                      title: `${displayName} のアイコン`,
                      authorName: displayName,
                      tweetUrl: profileUrl,
                      filename: `x-avatar-${displayHandle}.jpg`,
                    })
                  }
                  className="w-full h-full object-cover cursor-pointer"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-400">
                  <User className="w-9 h-9" />
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                id="account-favorite-btn"
                type="button"
                onClick={() =>
                  toggleFavoriteAccount({
                    screenName: displayHandle,
                    name: displayName,
                    avatarUrl: profile?.avatarUrl,
                  })
                }
                className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap border ${
                  isFavorited
                    ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700"
                    : "bg-slate-900 dark:bg-rose-600 hover:bg-slate-800 dark:hover:bg-rose-500 text-white border-transparent"
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${isFavorited ? "fill-current" : ""}`} />
                <span>{isFavorited ? "お気に入り済" : "お気に入り"}</span>
              </button>

              <button
                type="button"
                onClick={handleCopyHandle}
                className="h-8 px-3 rounded-lg bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedHandle ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>コピー済</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>IDコピー</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-1.5 flex-wrap">
                <span className="break-words">{displayName}</span>
                {profile?.verified && (
                  <BadgeCheck
                    className={`w-5 h-5 shrink-0 ${
                      profile.verifiedType === "organization"
                        ? "text-amber-500"
                        : "text-sky-500"
                    }`}
                  />
                )}
                {profile?.protected && (
                  <Lock className="w-4 h-4 text-slate-500 shrink-0" aria-label="非公開アカウント" />
                )}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 font-mono">
                @{displayHandle}
              </p>
            </div>

            {profile?.description && (
              <RichTweetText
                text={profile.description}
                onSelectAccount={onSelectAccount}
                onSelectKeyword={onSelectKeyword}
                className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words select-text"
              />
            )}

            {(profile?.location || websiteHref || joinedLabel) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                {profile?.location && (
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{profile.location}</span>
                  </span>
                )}
                {websiteHref && profile?.website && (
                  <a
                    href={websiteHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline underline-offset-2"
                  >
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate max-w-[220px]">
                      {profile.website.displayUrl}
                    </span>
                  </a>
                )}
                {joinedLabel && (
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    <span>{joinedLabel}</span>
                  </span>
                )}
              </div>
            )}

            {/* Stats Row */}
            {(profile?.following !== undefined ||
              profile?.followers !== undefined ||
              profile?.tweetsCount !== undefined) && (
              <div className="pt-3 mt-1 border-t border-slate-100 dark:border-slate-800/70 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div>
                  <span className="block text-slate-500 dark:text-slate-400">フォロー中</span>
                  <span className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                    {formatCompactCount(profile?.following)}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-500 dark:text-slate-400">フォロワー</span>
                  <span className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                    {formatCompactCount(profile?.followers)}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-500 dark:text-slate-400">投稿数</span>
                  <span className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                    {formatCompactCount(profile?.tweetsCount)}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-500 dark:text-slate-400">メディア</span>
                  <span className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                    {formatCompactCount(profile?.mediaCount)}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-500 dark:text-slate-400">いいね</span>
                  <span className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                    {formatCompactCount(profile?.likesCount)}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Underline Tabs */}
        <nav
          aria-label="アカウント投稿フィルター"
          className="border-t border-slate-200 dark:border-slate-800/80 px-2 sm:px-4 flex items-center overflow-x-auto scrollbar-none"
        >
          {(
            [
              { id: "posts", label: "投稿" },
              { id: "image", label: "画像" },
              { id: "video", label: "動画" },
              { id: "mentions", label: "言及・返信" },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`account-tab-${tab.id}`}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-4 py-3 text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? "text-slate-900 dark:text-white"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                <span>{tab.label}</span>
                {active && (
                  <span className="absolute left-3 right-3 bottom-0 h-0.5 bg-rose-600 rounded-full" />
                )}
              </button>
            );
          })}
        </nav>
      </section>

      {/* Filter & In-Account Search Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 flex-1">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder={
                activeTab === "mentions"
                  ? `@${displayHandle} への言及内を検索...`
                  : `@${displayHandle} の過去投稿を検索...`
              }
              className="w-full h-9 pl-8 pr-8 text-xs bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 focus:border-rose-500 rounded-lg text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition-colors"
            />
            {queryInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="検索をクリア"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="h-9 px-3 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold shrink-0 cursor-pointer transition-colors"
          >
            絞込
          </button>
        </form>

        <div className="flex items-center justify-between sm:justify-end gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900/90 rounded-lg">
            <button
              type="button"
              onClick={() => setSortMode("t")}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                sortMode === "t"
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              最新順
            </button>
            <button
              type="button"
              onClick={() => setSortMode("h")}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                sortMode === "h"
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              話題順
            </button>
          </div>

          {activeTab === "image" && (
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900/90 rounded-lg">
              <button
                type="button"
                onClick={() => setImageLayout("list")}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  imageLayout === "list"
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-500 dark:text-slate-400"
                }`}
                title="タイムライン表示"
                aria-label="タイムライン表示"
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setImageLayout("grid")}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  imageLayout === "grid"
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-500 dark:text-slate-400"
                }`}
                title="グリッド表示"
                aria-label="グリッド表示"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Full-period Time Jump & Min Likes Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 mr-1 flex items-center gap-1">
            <Calendar className="w-3 h-3" />
            <span>期間ジャンプ</span>
          </span>
          {[
            { label: "最新", days: 0 },
            { label: "1ヶ月前", days: 30 },
            { label: "3ヶ月前", days: 90 },
            { label: "1年前", days: 365 },
            { label: "2年前", days: 730 },
            { label: "3年前", days: 1095 },
            { label: "5年前", days: 1825 },
          ].map((preset) => {
            const presetVal = preset.days === 0 ? "" : getRelativeDateStr(preset.days);
            const active = untilDate === presetVal;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => setUntilDate(presetVal)}
                className={`px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-rose-600 text-white"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            type="date"
            value={untilDate}
            onChange={(e) => setUntilDate(e.target.value)}
            aria-label="指定日以前の投稿を表示"
            className="h-8 px-2 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-rose-500"
          />
          <select
            value={minLikes}
            onChange={(e) => setMinLikes(Number(e.target.value))}
            aria-label="最小いいね数"
            className="h-8 px-2 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-rose-500 cursor-pointer"
          >
            <option value={0}>いいね指定なし</option>
            <option value={10}>10+</option>
            <option value={100}>100+</option>
            <option value={500}>500+</option>
            <option value={1000}>1,000+</option>
          </select>
        </div>
      </div>

      {/* Count line */}
      {!isLoading && !error && (
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums px-0.5">
          <span>
            {displayedTweets.length}件表示中
            {totalResults > displayedTweets.length ? ` · 取得可能約${totalResults.toLocaleString()}件` : ""}
            {untilDate ? ` · ${untilDate} 以前` : ""}
            {appliedQuery ? ` · 「${appliedQuery}」で絞り込み中` : ""}
            {mutedHiddenCount > 0 ? ` · ミュート非表示 ${mutedHiddenCount}件` : ""}
          </span>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 rounded-xl p-4 text-rose-800 dark:text-rose-200 text-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
            <p className="text-xs sm:text-sm truncate">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => fetchAccountData(activeTab, sortMode, appliedQuery, untilDate, minLikes)}
            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shrink-0 cursor-pointer"
          >
            再試行
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading && (
        <div className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl overflow-hidden divide-y divide-slate-200 dark:divide-slate-800/80">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="p-4 sm:p-5 animate-pulse space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-800" />
                <div className="space-y-1.5 flex-1">
                  <div className="w-32 h-3.5 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="w-24 h-3 bg-slate-100 dark:bg-slate-800/60 rounded" />
                </div>
              </div>
              <div className="space-y-2 pl-13">
                <div className="w-full h-3.5 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="w-3/4 h-3.5 bg-slate-100 dark:bg-slate-800/60 rounded" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && displayedTweets.length === 0 && (
        <div className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl py-14 px-5 text-center text-slate-500 dark:text-slate-400 space-y-2">
          {profile?.protected ? (
            <>
              <Lock className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm">
                非公開アカウントのため投稿を表示できません
              </p>
              <a
                href={profileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 mt-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-rose-600 text-white text-xs font-semibold"
              >
                <span>Xで確認する</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </>
          ) : (
            <>
              <MessageSquare className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-700" />
              <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm">
                表示できる投稿が見つかりませんでした
              </p>
              <p className="text-xs">
                {appliedQuery || untilDate || minLikes > 0
                  ? "別の期間や条件でお試しください。"
                  : "X公式ページでも過去の投稿を確認できます。"}
              </p>
            </>
          )}
        </div>
      )}

      {/* Image Grid Mode */}
      {!isLoading && activeTab === "image" && imageLayout === "grid" && imageGridItems.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {imageGridItems.map(({ key, tweet, media, idx, slides }) => {
            const tweetDirectUrl =
              tweet.url || (tweet.id ? `https://x.com/i/status/${tweet.id}` : "");
            const isSensitiveBlurred =
              blurSensitive && tweet.possiblySensitive && !revealedSensitive[tweet.id];
            return (
              <div
                key={key}
                className="relative aspect-square bg-slate-100 dark:bg-slate-900 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 group"
              >
                <img
                  src={media.thumbnailUrl || media.mediaUrl}
                  alt={tweet.displayText.slice(0, 40) || "投稿画像"}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  onClick={() => {
                    if (isSensitiveBlurred) {
                      setRevealedSensitive((prev) => ({ ...prev, [tweet.id]: true }));
                      return;
                    }
                    onPreviewImage({
                      url: media.mediaUrl,
                      title: tweet.displayText.slice(0, 60),
                      authorName: tweet.name,
                      tweetUrl: tweetDirectUrl,
                      filename: `x-image-${tweet.id}-${idx}.jpg`,
                      images: slides,
                      initialIndex: idx,
                    });
                  }}
                  className={`w-full h-full object-cover cursor-pointer transition-transform duration-200 ${
                    isSensitiveBlurred ? "blur-2xl scale-105" : "group-hover:scale-105"
                  }`}
                />
                {isSensitiveBlurred ? (
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedSensitive((prev) => ({ ...prev, [tweet.id]: true }))
                    }
                    className="absolute inset-0 bg-slate-950/55 flex flex-col items-center justify-center gap-1 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    <EyeOff className="w-4 h-4" />
                    <span>表示する</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDownloadMedia(media.mediaUrl, tweet.id, "image");
                    }}
                    className="absolute top-2 right-2 p-1.5 rounded-lg bg-slate-950/70 hover:bg-rose-600 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
                    title="保存"
                    aria-label="画像を保存"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Posts Timeline */}
      {!isLoading &&
        displayedTweets.length > 0 &&
        !(activeTab === "image" && imageLayout === "grid") && (
          <div className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl overflow-hidden divide-y divide-slate-200 dark:divide-slate-800/80">
            {displayedTweets.map((tweet, idx) => {
              const tweetDirectUrl =
                tweet.url || (tweet.id ? `https://x.com/i/status/${tweet.id}` : "");
              const isOtherAccount =
                tweet.screenName &&
                tweet.screenName.toLowerCase() !== displayHandle.toLowerCase();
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
                  key={`acc-tweet-${tweet.id || idx}`}
                  className="p-4 sm:p-5 hover:bg-slate-50/70 dark:hover:bg-slate-800/25 transition-colors"
                >
                  <div className="flex gap-3">
                    {tweet.profileImage ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (tweet.screenName && isOtherAccount) {
                            onSelectAccount(tweet.screenName);
                          }
                        }}
                        className={`shrink-0 rounded-full ${
                          isOtherAccount ? "cursor-pointer hover:opacity-85" : "cursor-default"
                        }`}
                      >
                        <img
                          src={tweet.profileImage}
                          alt={tweet.name}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover bg-slate-200 dark:bg-slate-800"
                        />
                      </button>
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                        <User className="w-5 h-5" />
                      </div>
                    )}

                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          {isOtherAccount ? (
                            <button
                              type="button"
                              onClick={() => onSelectAccount(tweet.screenName)}
                              className="text-left group cursor-pointer max-w-full"
                            >
                              <div className="font-bold text-slate-900 dark:text-white text-sm truncate group-hover:underline underline-offset-2">
                                {tweet.name || tweet.screenName}
                              </div>
                            </button>
                          ) : (
                            <div className="font-bold text-slate-900 dark:text-white text-sm truncate">
                              {tweet.name || displayName}
                            </div>
                          )}
                          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-0">
                            <span className="truncate">@{tweet.screenName || displayHandle}</span>
                            {(tweet.formattedDateTime || tweet.formattedTime) && (
                              <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
                                · {tweet.formattedDateTime || tweet.formattedTime}
                              </span>
                            )}
                          </div>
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

                      <div
                        className={tweet.id ? "cursor-pointer" : undefined}
                        onClick={() => {
                          if (!tweet.id) return;
                          if (window.getSelection()?.toString()) return;
                          onOpenPost(tweet.id, tweet.screenName || displayHandle);
                        }}
                      >
                        <RichTweetText
                          text={tweet.displayText || tweet.displayTextBody || ""}
                          onSelectAccount={onSelectAccount}
                          onSelectKeyword={onSelectKeyword}
                          className="text-[15px] text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words select-text"
                        />
                      </div>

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
                            onClick={() => tweet.id && onOpenPost(tweet.id, tweet.screenName || displayHandle)}
                            className="flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                            title="返信・引用・詳細を見る"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            {tweet.replyCount.toLocaleString()}
                          </button>
                          {tweet.qtCount !== undefined && tweet.qtCount > 0 && (
                            <span className="flex items-center gap-1.5">
                              <Quote className="w-3.5 h-3.5" />
                              {tweet.qtCount.toLocaleString()}
                            </span>
                          )}
                        </div>

                        {tweet.id && (
                          <div className="flex items-center gap-1 font-sans">
                            <button
                              type="button"
                              onClick={() => onOpenPost(tweet.id, tweet.screenName || displayHandle)}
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
                                  name: tweet.name || displayName,
                                  screenName: tweet.screenName || displayHandle,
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
        )}

      {/* Pagination for older posts */}
      {!isLoading && tweets.length > 0 && (
        <div className="py-4 flex flex-col items-center justify-center gap-3">
          <div ref={bottomSentinelRef} className="h-1 w-full" />
          {nextOldestId ? (
            <div className="flex flex-wrap items-center justify-center gap-4">
              <button
                id="account-load-more-btn"
                type="button"
                onClick={handleLoadMore}
                disabled={isLoadingMore}
                className="px-5 py-2 rounded-lg bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-600 text-slate-800 dark:text-slate-200 text-sm font-semibold flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingMore ? "animate-spin" : ""}`} />
                <span>
                  {isLoadingMore ? "過去の投稿を読み込み中..." : "さらに過去の投稿を読み込む"}
                </span>
              </button>

              <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoLoadMore}
                  onChange={(e) => setAutoLoadMore(e.target.checked)}
                  className="accent-rose-600 rounded"
                />
                <span>自動読み込み</span>
              </label>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              取得可能な過去の投稿をすべて表示しました
            </p>
          )}
        </div>
      )}
    </div>
  );
};
