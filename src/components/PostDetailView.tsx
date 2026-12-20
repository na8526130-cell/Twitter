import React, { useEffect, useState, useCallback } from "react";
import {
  ExtendedTweetDetailResponse,
  ImagePreviewTarget,
  TimelineTweet,
  VideoPlayerTarget,
} from "../types";
import {
  ArrowLeft,
  Bookmark,
  ExternalLink,
  Heart,
  Repeat,
  MessageSquare,
  Quote,
  Eye,
  RefreshCw,
  User,
  AlertCircle,
  Play,
  Download,
  BarChart3,
  Info,
  EyeOff,
  Link2,
} from "lucide-react";
import { RichTweetText } from "./RichTweetText";
import { useLocalPrefs, isTextMuted } from "../utils/localStore";

interface PostDetailViewProps {
  tweetId: string;
  screenNameHint?: string;
  onClose: () => void;
  onSelectAccount: (screenName: string) => void;
  onSelectKeyword: (keyword: string) => void;
  onOpenPost: (tweetId: string, screenName?: string) => void;
  onPlayVideo: (video: VideoPlayerTarget) => void;
  onPreviewImage: (image: ImagePreviewTarget) => void;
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

export const PostDetailView: React.FC<PostDetailViewProps> = ({
  tweetId,
  screenNameHint,
  onClose,
  onSelectAccount,
  onSelectKeyword,
  onOpenPost,
  onPlayVideo,
  onPreviewImage,
}) => {
  const [data, setData] = useState<ExtendedTweetDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"replies" | "quotes">("replies");
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const { isBookmarked, toggleBookmark, blurSensitive, mutedWords } = useLocalPrefs();

  const fetchDetail = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ id: tweetId });
      if (screenNameHint) qs.set("u", screenNameHint);
      const res = await fetch(`/api/realtime/tweet-detail?${qs.toString()}`);
      const json: ExtendedTweetDetailResponse = await res.json();
      if (!res.ok || !json.success || !json.tweet) {
        throw new Error(json.error || "投稿詳細の取得に失敗しました");
      }
      setData(json);
    } catch (err: any) {
      setError(err.message || "ネットワークエラーが発生しました");
    } finally {
      setIsLoading(false);
    }
  }, [tweetId, screenNameHint]);

  useEffect(() => {
    setActiveTab("replies");
    setRevealedIds({});
    fetchDetail();
  }, [fetchDetail]);

  const handleDownloadMedia = (mediaUrl: string, id: string, type: string) => {
    setDownloadingId(mediaUrl);
    try {
      const ext = type === "video" ? "mp4" : "jpg";
      const filename = `x-${type}-${id || Date.now()}.${ext}`;
      const href = mediaUrl.startsWith("data:")
        ? mediaUrl
        : `/api/proxy/download?url=${encodeURIComponent(
            mediaUrl
          )}&filename=${encodeURIComponent(filename)}`;
      const link = document.createElement("a");
      link.href = href;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setTimeout(() => setDownloadingId(null), 1200);
    }
  };

  const renderMediaGrid = (tweet: TimelineTweet) => {
    const media = tweet.media || [];
    if (media.length === 0) return null;

    const imageSlides = media
      .filter(
        (m) =>
          m.type !== "video" &&
          m.type !== "youTube" &&
          !m.mediaUrl.includes(".m3u8") &&
          !m.mediaUrl.includes(".mp4")
      )
      .map((m, idx) => ({
        url: m.mediaUrl,
        title: tweet.displayText.slice(0, 60),
        filename: `x-image-${tweet.id}-${idx}.jpg`,
      }));

    const isSensitiveBlurred =
      blurSensitive && Boolean(tweet.possiblySensitive) && !revealedIds[tweet.id];

    return (
      <div className="relative">
        <div
          className={`grid gap-2 pt-1 ${media.length === 1 ? "grid-cols-1" : "grid-cols-2"} ${
            isSensitiveBlurred ? "blur-xl pointer-events-none select-none" : ""
          }`}
        >
          {media.map((m, mIdx) => {
            const isYouTube = m.type === "youTube" || m.mediaUrl.includes("youtu");
            const isVideo =
              m.type === "video" ||
              isYouTube ||
              m.mediaUrl.includes(".m3u8") ||
              m.mediaUrl.includes(".mp4");
            const isDl = downloadingId === m.mediaUrl;
            const tweetDirectUrl =
              tweet.url || (tweet.id ? `https://x.com/i/status/${tweet.id}` : "");

            const handlePlay = (e: React.MouseEvent) => {
              e.stopPropagation();
              onPlayVideo({
                url: m.mediaUrl,
                streamUrl:
                  !isYouTube && (m.mediaUrl.includes(".m3u8") || m.mediaUrl.includes(".mp4"))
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

            const slideIdx = Math.max(
              0,
              imageSlides.findIndex((s) => s.url === m.mediaUrl)
            );

            return (
              <div
                key={mIdx}
                className="relative bg-slate-100 dark:bg-slate-900 rounded-xl overflow-hidden max-h-[480px] flex items-center justify-center border border-slate-200 dark:border-slate-800"
              >
                <img
                  src={m.thumbnailUrl || m.mediaUrl}
                  alt="添付メディア"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover max-h-[480px] cursor-pointer"
                  onClick={(e) => {
                    if (isVideo) {
                      handlePlay(e);
                    } else {
                      onPreviewImage({
                        url: m.mediaUrl,
                        title: tweet.displayText.slice(0, 60),
                        authorName: tweet.name,
                        tweetUrl: tweetDirectUrl,
                        filename: `x-image-${tweet.id}-${mIdx}.jpg`,
                        images: imageSlides,
                        initialIndex: slideIdx,
                      });
                    }
                  }}
                />
                {isVideo && (
                  <button
                    type="button"
                    onClick={handlePlay}
                    className="absolute inset-0 bg-black/30 hover:bg-black/20 flex items-center justify-center transition-colors cursor-pointer"
                    aria-label="ストリーム再生"
                  >
                    <span className="w-12 h-12 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-lg">
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </span>
                  </button>
                )}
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
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>

        {isSensitiveBlurred && (
          <div className="absolute inset-0 flex items-center justify-center">
            <button
              type="button"
              onClick={() => setRevealedIds((prev) => ({ ...prev, [tweet.id]: true }))}
              className="px-4 py-2 rounded-lg bg-slate-950/85 hover:bg-slate-900 border border-slate-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-lg"
            >
              <EyeOff className="w-3.5 h-3.5 text-amber-400" />
              <span>センシティブメディアを表示</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const mainTweet = data?.tweet || null;
  const rich = data?.rich || null;
  const parentTweet = data?.parentTweet || null;
  const replies = (data?.replies || []).filter(
    (t) => !isTextMuted(t.displayText, t.name, t.screenName, mutedWords)
  );
  const quotes = (data?.quotes || []).filter(
    (t) => !isTextMuted(t.displayText, t.name, t.screenName, mutedWords)
  );
  const bookmarked = mainTweet ? isBookmarked(mainTweet.id) : false;

  const cardHref = safeExternalUrl(rich?.card?.url);

  const renderReplyItem = (tweet: TimelineTweet, idx: number) => {
    const directUrl = tweet.url || (tweet.id ? `https://x.com/i/status/${tweet.id}` : "");
    return (
      <article
        key={`reply-${tweet.id || idx}`}
        className="p-4 sm:p-5 hover:bg-slate-50/70 dark:hover:bg-slate-800/25 transition-colors cursor-pointer"
        onClick={() => tweet.id && onOpenPost(tweet.id, tweet.screenName)}
      >
        <div className="flex gap-3">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (tweet.screenName) onSelectAccount(tweet.screenName);
            }}
            className="shrink-0 w-9 h-9 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 cursor-pointer"
          >
            {tweet.profileImage ? (
              <img
                src={tweet.profileImage}
                alt={tweet.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-slate-400">
                <User className="w-4 h-4" />
              </div>
            )}
          </button>

          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (tweet.screenName) onSelectAccount(tweet.screenName);
                }}
                className="text-left min-w-0 group cursor-pointer"
              >
                <div className="text-sm font-bold text-slate-900 dark:text-white truncate group-hover:underline">
                  {tweet.name || tweet.screenName}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <span className="truncate">@{tweet.screenName}</span>
                  {(tweet.formattedDateTime || tweet.formattedTime) && (
                    <span className="font-mono tabular-nums text-slate-400 shrink-0">
                      · {tweet.formattedDateTime || tweet.formattedTime}
                    </span>
                  )}
                </div>
              </button>
              {directUrl && (
                <a
                  href={directUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0"
                  aria-label="Xで開く"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            <RichTweetText
              text={tweet.displayText || tweet.displayTextBody || ""}
              onSelectAccount={onSelectAccount}
              onSelectKeyword={onSelectKeyword}
              className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words"
            />

            <div onClick={(e) => e.stopPropagation()}>{renderMediaGrid(tweet)}</div>

            <div className="flex items-center gap-4 pt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1">
                <Heart className="w-3.5 h-3.5 text-rose-500" />
                {tweet.likesCount.toLocaleString()}
              </span>
              <span className="flex items-center gap-1">
                <Repeat className="w-3.5 h-3.5" />
                {tweet.rtCount.toLocaleString()}
              </span>
              <span className="flex items-center gap-1">
                <MessageSquare className="w-3.5 h-3.5" />
                {tweet.replyCount.toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div id="post-detail-page" className="max-w-3xl mx-auto space-y-4">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          id="post-detail-back-btn"
          type="button"
          onClick={onClose}
          className="h-9 px-3 -ml-2 rounded-lg text-sm font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800/80 flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>戻る</span>
        </button>

        <div className="flex items-center gap-1.5">
          {mainTweet && (
            <button
              type="button"
              onClick={() =>
                toggleBookmark({
                  id: mainTweet.id,
                  text: mainTweet.displayText,
                  name: mainTweet.name,
                  screenName: mainTweet.screenName,
                  profileImage: mainTweet.profileImage,
                  thumbnailUrl: mainTweet.media?.[0]?.thumbnailUrl || mainTweet.media?.[0]?.mediaUrl,
                  formattedDateTime: mainTweet.formattedDateTime || mainTweet.formattedTime,
                  url: mainTweet.url,
                })
              }
              className={`h-8 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 border transition-colors cursor-pointer ${
                bookmarked
                  ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60"
                  : "bg-white dark:bg-[#131924] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${bookmarked ? "fill-current" : ""}`} />
              <span>{bookmarked ? "保存済" : "保存"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={fetchDetail}
            disabled={isLoading}
            className="h-8 w-8 rounded-lg flex items-center justify-center bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            title="再読み込み"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
          {mainTweet?.url && (
            <a
              href={mainTweet.url}
              target="_blank"
              rel="noopener noreferrer"
              className="h-8 px-3 rounded-lg bg-slate-900 dark:bg-rose-600 text-white text-xs font-semibold hidden sm:flex items-center gap-1"
            >
              <span>Xで開く</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {isLoading && (
        <div className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 rounded-xl p-5 animate-pulse space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-slate-200 dark:bg-slate-800" />
            <div className="space-y-2 flex-1">
              <div className="w-40 h-4 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="w-28 h-3 bg-slate-100 dark:bg-slate-800/60 rounded" />
            </div>
          </div>
          <div className="space-y-2">
            <div className="w-full h-4 bg-slate-200 dark:bg-slate-800 rounded" />
            <div className="w-4/5 h-4 bg-slate-100 dark:bg-slate-800/60 rounded" />
          </div>
        </div>
      )}

      {error && (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 rounded-xl p-4 text-rose-800 dark:text-rose-200 text-sm flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!isLoading && mainTweet && (
        <div className="bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800/80 rounded-xl overflow-hidden">
          {/* Parent Tweet (Thread Context) */}
          {parentTweet && (
            <div
              onClick={() => onOpenPost(parentTweet.id, parentTweet.screenName)}
              className="p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-900/40 border-b border-slate-200 dark:border-slate-800/80 cursor-pointer hover:bg-slate-100/70 dark:hover:bg-slate-800/30 transition-colors"
            >
              <div className="flex gap-3">
                <div className="flex flex-col items-center shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (parentTweet.screenName) onSelectAccount(parentTweet.screenName);
                    }}
                    className="w-10 h-10 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 cursor-pointer"
                  >
                    {parentTweet.profileImage ? (
                      <img
                        src={parentTweet.profileImage}
                        alt={parentTweet.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-5 h-5 m-auto text-slate-400" />
                    )}
                  </button>
                  <div className="w-0.5 flex-1 bg-slate-300 dark:bg-slate-700 mt-1.5 min-h-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-xs text-slate-500 dark:text-slate-400">返信元のポスト</div>
                  <div className="flex items-center gap-1.5 text-sm">
                    <span className="font-bold text-slate-900 dark:text-white truncate">
                      {parentTweet.name}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      @{parentTweet.screenName}
                    </span>
                  </div>
                  <RichTweetText
                    text={parentTweet.displayText}
                    onSelectAccount={onSelectAccount}
                    onSelectKeyword={onSelectKeyword}
                    className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Main Post Body */}
          <div className="p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => mainTweet.screenName && onSelectAccount(mainTweet.screenName)}
                className="flex items-center gap-3 min-w-0 text-left group cursor-pointer"
              >
                <div className="w-12 h-12 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0">
                  {mainTweet.profileImage ? (
                    <img
                      src={mainTweet.profileImage}
                      alt={mainTweet.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-400">
                      <User className="w-6 h-6" />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white text-base truncate group-hover:underline">
                    {mainTweet.name || mainTweet.screenName}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                    @{mainTweet.screenName}
                  </div>
                </div>
              </button>
            </div>

            <RichTweetText
              text={mainTweet.displayText || mainTweet.displayTextBody || ""}
              onSelectAccount={onSelectAccount}
              onSelectKeyword={onSelectKeyword}
              className="text-base sm:text-[17px] text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-wrap break-words select-text"
            />

            {/* Media */}
            {renderMediaGrid(mainTweet)}

            {/* Community Note */}
            {rich?.communityNote?.text && (
              <div className="rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 p-3.5 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-sky-800 dark:text-sky-300">
                  <Info className="w-3.5 h-3.5" />
                  <span>コミュニティノート</span>
                </div>
                <p className="text-xs sm:text-sm text-sky-900 dark:text-sky-100 leading-relaxed whitespace-pre-wrap">
                  {rich.communityNote.text}
                </p>
              </div>
            )}

            {/* Poll Results */}
            {rich?.poll && rich.poll.choices.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>アンケート結果</span>
                </div>
                <div className="space-y-2">
                  {rich.poll.choices.map((c, idx) => (
                    <div key={idx} className="space-y-1">
                      <div className="flex items-center justify-between text-xs sm:text-sm gap-2">
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {c.label}
                        </span>
                        <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                          {c.percentage.toFixed(1)}%
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-rose-500 rounded-full transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, c.percentage))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums pt-1">
                  合計 {rich.poll.totalVotes.toLocaleString()} 票
                </div>
              </div>
            )}

            {/* OGP Link Preview Card */}
            {rich?.card && cardHref && (
              <a
                href={cardHref}
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-600 bg-slate-50/70 dark:bg-slate-900/50 transition-colors"
              >
                {rich.card.imageUrl && (
                  <img
                    src={rich.card.imageUrl}
                    alt={rich.card.title || "リンクプレビュー"}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-64 object-cover bg-slate-200 dark:bg-slate-800"
                  />
                )}
                <div className="p-3.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <Link2 className="w-3 h-3 shrink-0" />
                    <span className="truncate">{rich.card.domain || rich.card.url}</span>
                  </div>
                  {rich.card.title && (
                    <div className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2">
                      {rich.card.title}
                    </div>
                  )}
                  {rich.card.description && (
                    <div className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                      {rich.card.description}
                    </div>
                  )}
                </div>
              </a>
            )}

            {/* Embedded Quoted Tweet */}
            {rich?.quote && (
              <div
                onClick={() => onOpenPost(rich.quote!.id, rich.quote!.screenName)}
                className="rounded-xl border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-600 bg-slate-50/50 dark:bg-slate-900/40 p-3.5 space-y-2 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {rich.quote.profileImage ? (
                    <img
                      src={rich.quote.profileImage}
                      alt={rich.quote.name}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <User className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {rich.quote.name}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    @{rich.quote.screenName}
                  </span>
                  {rich.quote.formattedDateTime && (
                    <span className="text-xs text-slate-400 font-mono shrink-0 ml-auto hidden sm:inline">
                      {rich.quote.formattedDateTime}
                    </span>
                  )}
                </div>
                <RichTweetText
                  text={rich.quote.text}
                  onSelectAccount={onSelectAccount}
                  onSelectKeyword={onSelectKeyword}
                  className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words"
                />
                {rich.quote.media && rich.quote.media.length > 0 && (
                  <div
                    className={`grid gap-1.5 ${
                      rich.quote.media.length === 1 ? "grid-cols-1" : "grid-cols-2"
                    }`}
                  >
                    {rich.quote.media.slice(0, 4).map((qm, qIdx) => (
                      <img
                        key={qIdx}
                        src={qm.thumbnailUrl || qm.mediaUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-full max-h-48 object-cover rounded-lg border border-slate-200 dark:border-slate-800"
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Timestamp */}
            {(mainTweet.formattedDateTime || mainTweet.formattedTime) && (
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums pt-1">
                {mainTweet.formattedDateTime || mainTweet.formattedTime}
              </div>
            )}

            {/* Engagement Stats */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800/70 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              {rich?.views !== undefined && rich.views > 0 && (
                <span className="flex items-center gap-1.5">
                  <Eye className="w-4 h-4" />
                  <strong className="text-slate-900 dark:text-white">
                    {rich.views.toLocaleString()}
                  </strong>
                  <span className="font-sans">表示</span>
                </span>
              )}
              <span className="flex items-center gap-1.5">
                <Heart className="w-4 h-4 text-rose-500" />
                <strong className="text-slate-900 dark:text-white">
                  {mainTweet.likesCount.toLocaleString()}
                </strong>
                <span className="font-sans">いいね</span>
              </span>
              <span className="flex items-center gap-1.5">
                <Repeat className="w-4 h-4" />
                <strong className="text-slate-900 dark:text-white">
                  {mainTweet.rtCount.toLocaleString()}
                </strong>
                <span className="font-sans">RT</span>
              </span>
              <span className="flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4" />
                <strong className="text-slate-900 dark:text-white">
                  {mainTweet.replyCount.toLocaleString()}
                </strong>
                <span className="font-sans">返信</span>
              </span>
              {(mainTweet.qtCount ?? 0) > 0 && (
                <span className="flex items-center gap-1.5">
                  <Quote className="w-4 h-4" />
                  <strong className="text-slate-900 dark:text-white">
                    {(mainTweet.qtCount || 0).toLocaleString()}
                  </strong>
                  <span className="font-sans">引用</span>
                </span>
              )}
              {rich?.bookmarks !== undefined && rich.bookmarks > 0 && (
                <span className="flex items-center gap-1.5">
                  <Bookmark className="w-4 h-4" />
                  <strong className="text-slate-900 dark:text-white">
                    {rich.bookmarks.toLocaleString()}
                  </strong>
                  <span className="font-sans">保存</span>
                </span>
              )}
            </div>
          </div>

          {/* Replies / Quotes Tabs */}
          <nav className="border-t border-slate-200 dark:border-slate-800/80 px-2 sm:px-4 flex items-center">
            <button
              type="button"
              onClick={() => setActiveTab("replies")}
              className={`relative px-4 py-3 text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === "replies"
                  ? "text-slate-900 dark:text-white"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              返信・スレッド ({replies.length})
              {activeTab === "replies" && (
                <span className="absolute left-3 right-3 bottom-0 h-0.5 bg-rose-600 rounded-full" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("quotes")}
              className={`relative px-4 py-3 text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === "quotes"
                  ? "text-slate-900 dark:text-white"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              引用・反応 ({quotes.length})
              {activeTab === "quotes" && (
                <span className="absolute left-3 right-3 bottom-0 h-0.5 bg-rose-600 rounded-full" />
              )}
            </button>
          </nav>

          {/* Replies / Quotes List */}
          <div className="divide-y divide-slate-200 dark:divide-slate-800/80 border-t border-slate-200 dark:border-slate-800/80">
            {activeTab === "replies" ? (
              replies.length > 0 ? (
                replies.map((r, i) => renderReplyItem(r, i))
              ) : (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  表示できる返信が見つかりませんでした。
                </div>
              )
            ) : quotes.length > 0 ? (
              quotes.map((q, i) => renderReplyItem(q, i))
            ) : (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                表示できる引用ポストが見つかりませんでした。
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
