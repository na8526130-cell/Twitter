import React, { useState, useMemo, useEffect, useRef } from "react";
import { PopularTweet, VideoPlayerTarget, ImagePreviewTarget } from "../types";
import {
  Heart,
  Repeat,
  ExternalLink,
  Search,
  Download,
  Play,
  ChevronDown,
  Image as ImageIcon,
  User,
  Loader2,
  Bookmark,
  MessageSquare,
} from "lucide-react";
import { RichTweetText } from "./RichTweetText";
import { useLocalPrefs, isTextMuted } from "../utils/localStore";

interface PopularTweetsViewProps {
  tweets: PopularTweet[];
  onSelectKeyword?: (keyword: string) => void;
  onSelectAccount?: (screenName: string) => void;
  onOpenPost?: (tweetId: string, screenName?: string) => void;
  onPlayVideo: (video: VideoPlayerTarget) => void;
  onPreviewImage: (image: ImagePreviewTarget) => void;
}

export const PopularTweetsView: React.FC<PopularTweetsViewProps> = ({
  tweets,
  onSelectKeyword,
  onSelectAccount,
  onOpenPost,
  onPlayVideo,
  onPreviewImage,
}) => {
  const { mutedWords, isBookmarked, toggleBookmark } = useLocalPrefs();
  const [filterType, setFilterType] = useState<"all" | "photo" | "video">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [resolvingAuthorId, setResolvingAuthorId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(18);
  const [infiniteScroll, setInfiniteScroll] = useState<boolean>(true);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const sentinelRef = useRef<HTMLDivElement>(null);

  const handleOpenAuthor = async (e: React.MouseEvent, tweet: PopularTweet) => {
    e.stopPropagation();
    if (!onSelectAccount) return;

    // Extract handle directly if present in URL
    const urlMatch = tweet.url.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,30})\/status\//);
    if (urlMatch?.[1] && urlMatch[1].toLowerCase() !== "i") {
      onSelectAccount(urlMatch[1]);
      return;
    }

    if (!tweet.tweetId) return;
    setResolvingAuthorId(tweet.tweetId);
    try {
      const res = await fetch(`/api/realtime/tweet-detail?id=${encodeURIComponent(tweet.tweetId)}`);
      const json = await res.json();
      const handle = json?.tweet?.screenName;
      if (handle) {
        onSelectAccount(handle);
      }
    } catch (err) {
      console.error("Failed to resolve author:", err);
    } finally {
      setResolvingAuthorId(null);
    }
  };

  const filteredTweets = useMemo(() => {
    let list = [...tweets];
    if (filterType === "photo") {
      list = list.filter((t) => t.mediaType === "photo" || (t.imageUrl && t.mediaType !== "video"));
    } else if (filterType === "video") {
      list = list.filter((t) => t.mediaType === "video");
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((t) => t.body.toLowerCase().includes(q));
    }

    if (mutedWords.length > 0) {
      list = list.filter((t) => !isTextMuted(t.body, "", "", mutedWords));
    }

    return list;
  }, [tweets, filterType, searchQuery, mutedWords]);

  const displayedTweets = useMemo(() => {
    return filteredTweets.slice(0, visibleCount);
  }, [filteredTweets, visibleCount]);

  const hasMore = visibleCount < filteredTweets.length;

  const handleLoadMore = () => {
    setVisibleCount((prev) => Math.min(prev + 18, filteredTweets.length));
  };

  useEffect(() => {
    if (!infiniteScroll || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          handleLoadMore();
        }
      },
      { rootMargin: "300px" }
    );

    const target = sentinelRef.current;
    if (target) observer.observe(target);

    return () => {
      if (target) observer.unobserve(target);
    };
  }, [infiniteScroll, hasMore, filteredTweets.length]);

  const handleDownloadMedia = async (e: React.MouseEvent, tweet: PopularTweet) => {
    e.stopPropagation();
    if (!tweet.imageUrl && !tweet.tweetId) return;

    setDownloadingId(tweet.tweetId || tweet.url);

    try {
      if (tweet.mediaType === "video") {
        const res = await fetch(`/api/realtime/tweet-detail?id=${tweet.tweetId}`);
        const json = await res.json();
        const videoMedia = json.tweet?.media?.find((m: any) => m.type === "video");
        const videoUrl = videoMedia?.mediaUrl || tweet.imageUrl;

        const filename = `x-video-${tweet.tweetId || Date.now()}.mp4`;
        const downloadUrl = `/api/proxy/download?url=${encodeURIComponent(
          videoUrl
        )}&filename=${encodeURIComponent(filename)}`;

        const link = document.createElement("a");
        link.href = downloadUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else if (tweet.imageUrl) {
        const filename = `x-image-${tweet.tweetId || Date.now()}.jpg`;
        const sourceUrl = tweet.rawImageUrl || tweet.imageUrl;
        const downloadUrl = tweet.imageUrl.startsWith("data:")
          ? tweet.imageUrl
          : `/api/proxy/download?url=${encodeURIComponent(
              sourceUrl
            )}&filename=${encodeURIComponent(filename)}`;

        const link = document.createElement("a");
        link.href = downloadUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    } catch (err) {
      console.error("Direct download failed:", err);
    } finally {
      setTimeout(() => setDownloadingId(null), 1500);
    }
  };

  const handlePlayClick = (e: React.MouseEvent, tweet: PopularTweet) => {
    e.stopPropagation();
    onPlayVideo({
      url: tweet.imageUrl || tweet.url,
      title: tweet.body.slice(0, 80),
      poster: tweet.imageUrl,
      tweetId: tweet.tweetId,
      tweetUrl: tweet.tweetId ? `https://x.com/i/status/${tweet.tweetId}` : tweet.url,
    });
  };

  if (!tweets || tweets.length === 0) {
    return (
      <div className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl p-12 text-center text-sm text-slate-500 dark:text-slate-400">
        話題のポストデータを取得中またはデータがありません。
      </div>
    );
  }

  return (
    <div id="popular-tweets-view" className="space-y-4">
      {/* Clean Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900/90 rounded-lg self-start">
          <button
            id="pop-filter-all"
            type="button"
            onClick={() => {
              setFilterType("all");
              setVisibleCount(18);
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              filterType === "all"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            すべて ({tweets.length})
          </button>
          <button
            id="pop-filter-video"
            type="button"
            onClick={() => {
              setFilterType("video");
              setVisibleCount(18);
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              filterType === "video"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            動画付き
          </button>
          <button
            id="pop-filter-photo"
            type="button"
            onClick={() => {
              setFilterType("photo");
              setVisibleCount(18);
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              filterType === "photo"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            画像付き
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            id="search-pop-tweets"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="本文を検索..."
            className="w-full h-9 pl-8 pr-3 text-xs bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 focus:border-rose-500 rounded-lg text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition-colors"
          />
        </div>
      </div>

      {/* Cards Grid */}
      {displayedTweets.length === 0 ? (
        <div className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl p-12 text-center text-sm text-slate-500 dark:text-slate-400">
          条件に一致する投稿がありません。
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {displayedTweets.map((tweet, idx) => {
            const directUrl = tweet.tweetId
              ? `https://x.com/i/status/${tweet.tweetId}`
              : tweet.url;

            const isVideo = tweet.mediaType === "video";
            const isDl = downloadingId === (tweet.tweetId || tweet.url);
            const keyId = tweet.tweetId || `${idx}`;
            const imgFailed = brokenImages[keyId];

            return (
              <article
                key={`poptw-${keyId}`}
                id={`popular-tweet-card-${idx}`}
                className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl overflow-hidden flex flex-col justify-between transition-colors"
              >
                <div>
                  {/* Media Area */}
                  {tweet.imageUrl && (
                    <div className="relative bg-slate-100 dark:bg-slate-900 aspect-video overflow-hidden">
                      {imgFailed ? (
                        <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 dark:text-slate-600 gap-1.5">
                          <ImageIcon className="w-6 h-6" />
                          <span className="text-xs">画像を読み込めません</span>
                        </div>
                      ) : (
                        <img
                          src={tweet.imageUrl}
                          alt={tweet.body.slice(0, 40) || "添付メディア"}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [keyId]: true }))
                          }
                          onClick={(e) => {
                            if (isVideo) {
                              handlePlayClick(e, tweet);
                            } else {
                              onPreviewImage({
                                url: tweet.imageUrl!,
                                title: tweet.body.slice(0, 60),
                                tweetUrl: directUrl,
                                filename: `x-image-${tweet.tweetId || idx}.jpg`,
                              });
                            }
                          }}
                          className="w-full h-full object-cover cursor-pointer hover:scale-[1.02] transition-transform duration-200"
                        />
                      )}

                      {isVideo && !imgFailed && (
                        <button
                          type="button"
                          onClick={(e) => handlePlayClick(e, tweet)}
                          className="absolute inset-0 bg-black/30 hover:bg-black/20 flex items-center justify-center transition-colors cursor-pointer"
                          title="動画を再生"
                          aria-label="動画を再生"
                        >
                          <span className="w-12 h-12 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg transition-transform hover:scale-105">
                            <Play className="w-5 h-5 fill-current ml-0.5" />
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Body text with auto-hyperlinked URLs */}
                  <div
                    className={`p-4 ${onOpenPost && tweet.tweetId ? "cursor-pointer" : ""}`}
                    onClick={() => {
                      if (!onOpenPost || !tweet.tweetId) return;
                      if (window.getSelection()?.toString()) return;
                      const urlMatch = tweet.url.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,30})\/status\//);
                      const handle = urlMatch?.[1] && urlMatch[1].toLowerCase() !== "i" ? urlMatch[1] : undefined;
                      onOpenPost(tweet.tweetId, handle);
                    }}
                  >
                    <RichTweetText
                      text={tweet.body}
                      onSelectAccount={onSelectAccount}
                      onSelectKeyword={onSelectKeyword}
                      className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed line-clamp-5 select-text break-words"
                    />
                  </div>
                </div>

                {/* Footer metrics & actions */}
                <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800/70 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-3 tabular-nums font-mono min-w-0">
                    {tweet.like !== undefined && tweet.like > 0 && (
                      <span className="flex items-center gap-1 text-slate-700 dark:text-slate-300">
                        <Heart className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        {tweet.like.toLocaleString()}
                      </span>
                    )}
                    {tweet.rt !== undefined && tweet.rt > 0 && (
                      <span className="flex items-center gap-1">
                        <Repeat className="w-3.5 h-3.5 shrink-0" />
                        {tweet.rt.toLocaleString()}
                      </span>
                    )}
                    {tweet.time && (
                      <span className="font-sans text-slate-400 dark:text-slate-500 truncate">
                        {tweet.time}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {onOpenPost && tweet.tweetId && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const urlMatch = tweet.url.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,30})\/status\//);
                          const handle = urlMatch?.[1] && urlMatch[1].toLowerCase() !== "i" ? urlMatch[1] : undefined;
                          onOpenPost(tweet.tweetId, handle);
                        }}
                        className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                        title="詳細・返信スレッドを見る"
                        aria-label="詳細を見る"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {tweet.tweetId && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const urlMatch = tweet.url.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,30})\/status\//);
                          const handle = urlMatch?.[1] && urlMatch[1].toLowerCase() !== "i" ? urlMatch[1] : "";
                          toggleBookmark({
                            id: tweet.tweetId,
                            text: tweet.body,
                            name: handle ? `@${handle}` : "バズ投稿",
                            screenName: handle,
                            thumbnailUrl: tweet.imageUrl,
                            formattedDateTime: tweet.time,
                            url: directUrl,
                          });
                        }}
                        className={`p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer ${
                          isBookmarked(tweet.tweetId)
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                        }`}
                        title={isBookmarked(tweet.tweetId) ? "ブックマーク解除" : "ブックマークに保存"}
                        aria-label="ブックマーク"
                      >
                        <Bookmark className={`w-3.5 h-3.5 ${isBookmarked(tweet.tweetId) ? "fill-current" : ""}`} />
                      </button>
                    )}
                    {onSelectAccount && tweet.tweetId && (
                      <button
                        type="button"
                        onClick={(e) => handleOpenAuthor(e, tweet)}
                        disabled={resolvingAuthorId === tweet.tweetId}
                        className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer disabled:opacity-60"
                        title="投稿者のアカウント・過去投稿を見る"
                        aria-label="投稿者を見る"
                      >
                        {resolvingAuthorId === tweet.tweetId ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <User className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                    {(tweet.imageUrl || isVideo) && (
                      <button
                        type="button"
                        onClick={(e) => handleDownloadMedia(e, tweet)}
                        disabled={isDl}
                        className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                        title={isVideo ? "動画を保存" : "画像を保存"}
                        aria-label="保存"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <a
                      id={`open-pop-tweet-${idx}`}
                      href={directUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      title="Xで開く"
                      aria-label="Xで開く"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {filteredTweets.length > 0 && (
        <div className="pt-4 pb-2 flex flex-col items-center justify-center gap-3">
          <div ref={sentinelRef} className="h-1 w-full" />

          {hasMore ? (
            <div className="flex flex-wrap items-center justify-center gap-4">
              <button
                id="pop-load-more-btn"
                type="button"
                onClick={handleLoadMore}
                className="px-5 py-2 rounded-lg bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-600 text-slate-800 dark:text-slate-200 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
              >
                <ChevronDown className="w-4 h-4" />
                <span>さらに表示 (+18件)</span>
              </button>

              <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={infiniteScroll}
                  onChange={(e) => setInfiniteScroll(e.target.checked)}
                  className="accent-rose-600 rounded"
                />
                <span>自動読み込み</span>
              </label>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              全 {filteredTweets.length} 件を表示しました
            </p>
          )}
        </div>
      )}
    </div>
  );
};
