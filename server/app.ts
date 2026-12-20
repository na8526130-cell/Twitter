import express from "express";
import { Readable } from "node:stream";

const app = express();

const ALLOWED_MEDIA_DOMAINS = [
  "twimg.com",
  "yimg.jp",
  "yahoo.co.jp",
  "x.com",
  "twitter.com",
  "googlevideo.com",
  "ytimg.com",
  "youtube.com",
];

// In-memory LRU-ish cache for base64 encoded icons/images (20 min TTL, max 400 entries)
const imageBase64Cache = new Map<string, { dataUrl: string; expiresAt: number }>();
const IMAGE_CACHE_TTL_MS = 20 * 60 * 1000;
const IMAGE_CACHE_MAX_ENTRIES = 400;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB safety cap

function getCachedBase64(url: string): string | null {
  const entry = imageBase64Cache.get(url);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    imageBase64Cache.delete(url);
    return null;
  }
  return entry.dataUrl;
}

function setCachedBase64(url: string, dataUrl: string): void {
  if (imageBase64Cache.size >= IMAGE_CACHE_MAX_ENTRIES) {
    const firstKey = imageBase64Cache.keys().next().value;
    if (firstKey) imageBase64Cache.delete(firstKey);
  }
  imageBase64Cache.set(url, { dataUrl, expiresAt: Date.now() + IMAGE_CACHE_TTL_MS });
}

async function fetchImageAsBase64(rawUrl: string): Promise<string> {
  if (!rawUrl) return "";
  if (rawUrl.startsWith("data:image/")) return rawUrl;

  const parsed = isAllowedMediaUrl(rawUrl);
  if (!parsed) return "";

  const normalized = parsed.toString();
  const cached = getCachedBase64(normalized);
  if (cached) return cached;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch(normalized, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Referer: "https://search.yahoo.co.jp/",
      },
      signal: controller.signal,
    });

    if (!res.ok) return "";

    const contentType = (res.headers.get("content-type") || "image/jpeg")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (!contentType.startsWith("image/")) return "";

    const contentLength = Number(res.headers.get("content-length") || "0");
    if (contentLength > MAX_IMAGE_BYTES) return "";

    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) return "";

    const dataUrl = `data:${contentType};base64,${buffer.toString("base64")}`;
    setCachedBase64(normalized, dataUrl);
    return dataUrl;
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;

  const run = async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx], idx);
    }
  };

  const workers = Array.from({ length: Math.min(limit, items.length) }, run);
  await Promise.all(workers);
  return results;
}

function isAllowedMediaUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    const allowed = ALLOWED_MEDIA_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
    return allowed ? parsed : null;
  } catch {
    return null;
  }
}

function toProxyStreamUrl(targetUrl: string): string {
  return `/api/proxy/stream?url=${encodeURIComponent(targetUrl)}`;
}

function rewriteHlsPlaylist(content: string, baseUrl: string): string {
  return content
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      // Rewrite URI="..." inside tags like #EXT-X-MEDIA, #EXT-X-MAP, #EXT-X-KEY
      if (trimmed.startsWith("#")) {
        return line.replace(/URI="([^"]+)"/g, (_match, uriValue: string) => {
          try {
            const absolute = new URL(uriValue, baseUrl).toString();
            if (isAllowedMediaUrl(absolute)) {
              return `URI="${toProxyStreamUrl(absolute)}"`;
            }
          } catch {
            // keep original if unparseable
          }
          return `URI="${uriValue}"`;
        });
      }

      // Rewrite variant playlists and segment lines
      try {
        const absolute = new URL(trimmed, baseUrl).toString();
        if (isAllowedMediaUrl(absolute)) {
          return toProxyStreamUrl(absolute);
        }
      } catch {
        // keep original line
      }
      return line;
    })
    .join("\n");
}

app.use(express.json());

// In-memory cache for realtime trends (15 seconds cache)
let trendsCache: { data: any; timestamp: number } | null = null;
const CACHE_TTL_MS = 15 * 1000;

// Helper to clean Yahoo highlighter tokens (\tSTART\t...\tEND\t)
function cleanYahooTokens(text: string): string {
  if (!text) return "";
  return text.replace(/\tSTART\t/g, "").replace(/\tEND\t/g, "").trim();
}

// Helper to format timestamps to JST time string
function formatJST(timestampSeconds?: number): string {
  const date = timestampSeconds ? new Date(timestampSeconds * 1000) : new Date();
  return date.toLocaleTimeString("ja-JP", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatJSTDateTime(timestampSeconds?: number): string {
  if (!timestampSeconds) return "";
  const date = new Date(timestampSeconds * 1000);
  return date.toLocaleString("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Shared helper to map Yahoo Realtime timeline entries with base64 avatars/images
async function mapYahooTimelineEntries(entries: any[]) {
  return mapWithConcurrency(entries, 12, async (entry: any) => {
    const profilePromise = entry.profileImage
      ? fetchImageAsBase64(entry.profileImage)
      : Promise.resolve("");

    const mediaItems = Array.isArray(entry.media) ? entry.media : [];
    const mediaPromises = mediaItems.map(async (m: any) => {
      const rawMediaUrl = m.item?.mediaUrl || m.metaImageUrl || "";
      const rawThumbUrl = m.item?.thumbnailImageUrl || m.metaImageUrl || "";
      if (!rawMediaUrl) return null;

      const mType = m.type || "image";
      const isVideoLike =
        mType === "video" ||
        mType === "youTube" ||
        rawMediaUrl.includes(".m3u8") ||
        rawMediaUrl.includes(".mp4") ||
        rawMediaUrl.includes("youtu");

      const thumbBase64 = rawThumbUrl ? await fetchImageAsBase64(rawThumbUrl) : "";
      const mediaBase64 =
        !isVideoLike && rawMediaUrl
          ? rawMediaUrl === rawThumbUrl && thumbBase64
            ? thumbBase64
            : await fetchImageAsBase64(rawMediaUrl)
          : "";

      return {
        type: mType,
        mediaUrl: isVideoLike ? rawMediaUrl : mediaBase64 || rawMediaUrl,
        rawMediaUrl,
        thumbnailUrl: thumbBase64 || rawThumbUrl,
        rawThumbnailUrl: rawThumbUrl,
        displayUrl: m.item?.displayUrl || "",
      };
    });

    const [profileBase64, resolvedMedia] = await Promise.all([
      profilePromise,
      Promise.all(mediaPromises),
    ]);

    return {
      id: entry.id || "",
      url: entry.url || "",
      displayText: cleanYahooTokens(entry.displayText || entry.displayTextBody || ""),
      displayTextBody: cleanYahooTokens(entry.displayTextBody || ""),
      createdAt: entry.createdAt || 0,
      formattedTime: formatJST(entry.createdAt),
      formattedDateTime: formatJSTDateTime(entry.createdAt),
      name: entry.name || "",
      screenName: entry.screenName || "",
      profileImage: profileBase64 || entry.profileImage || "",
      rtCount: entry.rtCount ?? 0,
      likesCount: entry.likesCount ?? 0,
      replyCount: entry.replyCount ?? 0,
      qtCount: entry.qtCount ?? 0,
      media: resolvedMedia.filter(Boolean),
      hashtags: Array.isArray(entry.hashtags) ? entry.hashtags : [],
      userUrl: entry.userUrl || (entry.screenName ? `https://x.com/${entry.screenName}` : ""),
      possiblySensitive: Boolean(entry.possiblySensitive),
      inReplyTo: entry.inReplyTo || undefined,
    };
  });
}

// Convert YYYY-MM-DD (interpreted in JST) to Twitter Snowflake ID for deep history pagination
function dateToSnowflakeId(dateStr: string, endOfDay = false): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return "";
  const iso = `${m[1]}-${m[2]}-${m[3]}T${endOfDay ? "23:59:59" : "00:00:00"}+09:00`;
  const msNum = new Date(iso).getTime();
  if (Number.isNaN(msNum)) return "";
  const epochMs = 1288834974657n;
  const diff = BigInt(msNum) - epochMs;
  if (diff <= 0n) return "1";
  return (diff << 22n).toString();
}

function dateToUnixSec(dateStr: string, endOfDay = false): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${endOfDay ? "23:59:59" : "00:00:00"}+09:00`;
  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
}

function computeNextOldestId(tweets: any[], currentOldestId = ""): string | undefined {
  if (tweets.length < 10) return undefined;
  let minId: bigint | null = null;
  for (const t of tweets) {
    if (t.id && /^\d+$/.test(t.id)) {
      const val = BigInt(t.id);
      if (minId === null || val < minId) {
        minId = val;
      }
    }
  }
  if (minId !== null && minId.toString() !== currentOldestId) {
    return minId.toString();
  }
  return undefined;
}

// Fetch rich tweet metadata (OGP card, quote tweet, poll, community note, sensitive flag, parent ref) from FxTwitter
async function fetchFxTweetDetail(screenName: string, tweetId: string): Promise<{ tweet: any; rich: any } | null> {
  if (!/^\d+$/.test(tweetId)) return null;
  const safeUser = /^[A-Za-z0-9_]{1,30}$/.test(screenName) ? screenName : "i";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(
      `https://api.fxtwitter.com/${encodeURIComponent(safeUser)}/status/${encodeURIComponent(tweetId)}`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: "application/json",
        },
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const json: any = await res.json();
    const t = json?.tweet;
    if (!t || !t.id) return null;

    const mapFxMedia = async (fxMedia: any) => {
      const all = Array.isArray(fxMedia?.all) ? fxMedia.all : [];
      const items = await mapWithConcurrency(all, 6, async (m: any) => {
        const type = m.type === "video" || m.type === "gif" ? "video" : "image";
        const rawMediaUrl = String(m.url || "");
        const rawThumb = String(m.thumbnail_url || m.url || "");
        if (!rawMediaUrl) return null;
        const isVideo = type === "video" || rawMediaUrl.includes(".mp4") || rawMediaUrl.includes(".m3u8");
        const thumbB64 = rawThumb ? await fetchImageAsBase64(rawThumb) : "";
        const mediaB64 = !isVideo ? (thumbB64 && rawThumb === rawMediaUrl ? thumbB64 : await fetchImageAsBase64(rawMediaUrl)) : "";
        return {
          type,
          mediaUrl: isVideo ? rawMediaUrl : mediaB64 || rawMediaUrl,
          rawMediaUrl,
          thumbnailUrl: thumbB64 || rawThumb,
          rawThumbnailUrl: rawThumb,
        };
      });
      return items.filter(Boolean);
    };

    const rawAvatar = String(t.author?.avatar_url || "");
    const avatarPromise = rawAvatar ? fetchImageAsBase64(rawAvatar) : Promise.resolve("");
    const mediaPromise = mapFxMedia(t.media);

    const cardPromise = t.card?.url
      ? (async () => {
          const cardImgRaw = String(t.card.image?.url || "");
          const cardImgB64 = cardImgRaw ? await fetchImageAsBase64(cardImgRaw) : "";
          return {
            url: String(t.card.url),
            title: t.card.title ? String(t.card.title) : undefined,
            description: t.card.description ? String(t.card.description) : undefined,
            domain: t.card.domain ? String(t.card.domain) : undefined,
            imageUrl: cardImgB64 || cardImgRaw || undefined,
          };
        })()
      : Promise.resolve(null);

    const quotePromise = t.quote?.id
      ? (async () => {
          const q = t.quote;
          const qAvatarRaw = String(q.author?.avatar_url || "");
          const [qAvatarB64, qMedia] = await Promise.all([
            qAvatarRaw ? fetchImageAsBase64(qAvatarRaw) : Promise.resolve(""),
            mapFxMedia(q.media),
          ]);
          const qTs = Number(q.created_timestamp || 0);
          return {
            id: String(q.id),
            url: String(q.url || `https://x.com/i/status/${q.id}`),
            text: String(q.text || ""),
            name: String(q.author?.name || ""),
            screenName: String(q.author?.screen_name || ""),
            profileImage: qAvatarB64 || qAvatarRaw,
            createdAt: qTs || undefined,
            formattedDateTime: qTs ? formatJSTDateTime(qTs) : undefined,
            media: qMedia,
            possiblySensitive: Boolean(q.possibly_sensitive),
          };
        })()
      : Promise.resolve(null);

    const [avatarB64, media, card, quote] = await Promise.all([
      avatarPromise,
      mediaPromise,
      cardPromise,
      quotePromise,
    ]);

    const poll =
      t.poll && Array.isArray(t.poll.choices)
        ? {
            choices: t.poll.choices.map((c: any) => ({
              label: String(c.label || ""),
              count: Number(c.count || 0),
              percentage: Number(c.percentage || 0),
            })),
            totalVotes: Number(t.poll.total_votes || 0),
            endsAt: t.poll.ends_at ? String(t.poll.ends_at) : undefined,
            timeLeftEn: t.poll.time_left_en ? String(t.poll.time_left_en) : undefined,
          }
        : null;

    const communityNote = t.community_note?.text
      ? {
          text: String(t.community_note.text),
          entities: Array.isArray(t.community_note.entities) ? t.community_note.entities : undefined,
        }
      : null;

    const ts = Number(t.created_timestamp || 0);
    const mappedTweet = {
      id: String(t.id),
      url: String(t.url || `https://x.com/i/status/${t.id}`),
      displayText: String(t.text || ""),
      displayTextBody: String(t.text || ""),
      createdAt: ts,
      formattedTime: ts ? formatJST(ts) : "",
      formattedDateTime: ts ? formatJSTDateTime(ts) : "",
      name: String(t.author?.name || ""),
      screenName: String(t.author?.screen_name || ""),
      profileImage: avatarB64 || rawAvatar,
      rtCount: Number(t.retweets || 0),
      likesCount: Number(t.likes || 0),
      replyCount: Number(t.replies || 0),
      qtCount: Number(t.quotes || 0),
      media,
      userUrl: String(t.author?.url || (t.author?.screen_name ? `https://x.com/${t.author.screen_name}` : "")),
      possiblySensitive: Boolean(t.possibly_sensitive),
      inReplyTo: t.replying_to_status ? String(t.replying_to_status) : undefined,
    };

    const rich = {
      card,
      quote,
      poll,
      communityNote,
      views: typeof t.views === "number" ? t.views : undefined,
      bookmarks: typeof t.bookmarks === "number" ? t.bookmarks : undefined,
      possiblySensitive: Boolean(t.possibly_sensitive),
      replyingToStatus: t.replying_to_status ? String(t.replying_to_status) : null,
    };

    return { tweet: mappedTweet, rich };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// In-memory cache for X account profiles (5 min TTL, max 100 entries)
const accountProfileCache = new Map<string, { profile: any; expiresAt: number }>();
const PROFILE_CACHE_TTL_MS = 5 * 60 * 1000;
const PROFILE_CACHE_MAX = 100;

async function fetchAccountProfile(screenName: string) {
  const key = screenName.toLowerCase();
  const cached = accountProfileCache.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.profile;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(`https://api.fxtwitter.com/${encodeURIComponent(screenName)}`, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "application/json",
      },
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const json: any = await res.json();
    const u = json?.user;
    if (!u || !u.screen_name) return null;

    const rawAvatar = String(u.avatar_url || "");
    const highResAvatar = rawAvatar.includes("pbs.twimg.com/profile_images/")
      ? rawAvatar.replace("_normal.", "_400x400.")
      : rawAvatar;
    const rawBanner = String(u.banner_url || "");

    const [avatarHighB64, bannerB64] = await Promise.all([
      highResAvatar ? fetchImageAsBase64(highResAvatar) : Promise.resolve(""),
      rawBanner ? fetchImageAsBase64(rawBanner) : Promise.resolve(""),
    ]);

    const avatarB64 =
      avatarHighB64 ||
      (rawAvatar && rawAvatar !== highResAvatar ? await fetchImageAsBase64(rawAvatar) : "");

    const profile = {
      screenName: String(u.screen_name),
      name: String(u.name || u.screen_name),
      id: u.id ? String(u.id) : undefined,
      description: String(u.description || ""),
      location: String(u.location || ""),
      avatarUrl: avatarB64 || rawAvatar,
      rawAvatarUrl: highResAvatar || rawAvatar,
      bannerUrl: bannerB64 || rawBanner || "",
      followers: typeof u.followers === "number" ? u.followers : undefined,
      following: typeof u.following === "number" ? u.following : undefined,
      tweetsCount: typeof u.tweets === "number" ? u.tweets : undefined,
      mediaCount: typeof u.media_count === "number" ? u.media_count : undefined,
      likesCount: typeof u.likes === "number" ? u.likes : undefined,
      joined: u.joined ? String(u.joined) : undefined,
      protected: Boolean(u.protected),
      website:
        u.website && u.website.url
          ? {
              url: String(u.website.url),
              displayUrl: String(u.website.display_url || u.website.url),
            }
          : null,
      verified: Boolean(u.verification?.verified),
      verifiedType: u.verification?.type ? String(u.verification.type) : undefined,
      profileUrl: String(u.url || `https://x.com/${u.screen_name}`),
    };

    if (accountProfileCache.size >= PROFILE_CACHE_MAX) {
      const firstKey = accountProfileCache.keys().next().value;
      if (firstKey) accountProfileCache.delete(firstKey);
    }
    accountProfileCache.set(key, { profile, expiresAt: Date.now() + PROFILE_CACHE_TTL_MS });
    return profile;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Fetch Yahoo Realtime Top Page
async function fetchYahooRealtimePage() {
  const now = Date.now();
  if (trendsCache && now - trendsCache.timestamp < CACHE_TTL_MS) {
    return trendsCache.data;
  }

  const response = await fetch("https://search.yahoo.co.jp/realtime", {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
  });

  if (!response.ok) {
    throw new Error(`Yahoo Realtime returned HTTP ${response.status}`);
  }

  const html = await response.text();
  const nextDataMatch = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([^<]+)<\/script>/
  );

  if (!nextDataMatch) {
    throw new Error("Failed to locate __NEXT_DATA__ in Yahoo Realtime HTML");
  }

  const parsed = JSON.parse(nextDataMatch[1]);
  const pageData = parsed.props?.pageProps?.pageData || {};

  const rawTrends = pageData.buzzTrend?.items || [];
  const trends = rawTrends.map((item: any, idx: number) => ({
    rank: idx + 1,
    query: item.query || "",
    url: item.url ? (item.url.startsWith("http") ? item.url : `https://search.yahoo.co.jp${item.url}`) : "",
    rankUp: item.rankUp ?? 0,
    rankDiff: item.rankDiff ?? 0,
    childBuzz: Array.isArray(item.childBuzz) ? item.childBuzz : [],
    tweetCount: item.tweetCount ?? 0,
    genre: item.genre || "一般",
    positive: item.positive ?? 0,
    negative: item.negative ?? 0,
  }));

  const rawHotBuzz = pageData.hotBuzz?.items || [];
  const hotBuzz = rawHotBuzz.map((item: any) => ({
    query: item.query || "",
    url: item.url || "",
  }));

  const rawPopTw = pageData.poptw?.items || [];
  const popularTweets = await mapWithConcurrency(rawPopTw, 16, async (tw: any) => {
    const rawImg = tw.imageUrl || "";
    const base64Img = rawImg ? await fetchImageAsBase64(rawImg) : "";
    return {
      url: tw.url ? (tw.url.startsWith("http") ? tw.url : `https://search.yahoo.co.jp${tw.url}`) : "",
      body: cleanYahooTokens(tw.body || ""),
      imageUrl: base64Img || rawImg,
      rawImageUrl: rawImg,
      tweetId: tw.tweetId || "",
      quote: tw.quote ?? 0,
      reply: tw.reply ?? 0,
      rt: tw.rt ?? 0,
      like: tw.like ?? 0,
      time: tw.time || "",
      mediaType: tw.mediaType || "",
      pos: tw.pos || "",
    };
  });

  const delayRail = pageData.delayRail || {
    tabItems: [],
    areaItems: {},
  };

  const result = {
    success: true,
    timestamp: pageData.buzzTrend?.buzzTimestamp || Math.floor(Date.now() / 1000),
    formattedTime: formatJST(pageData.buzzTrend?.buzzTimestamp),
    trends,
    hotBuzz,
    popularTweets,
    railwayDelays: delayRail,
  };

  trendsCache = {
    data: result,
    timestamp: now,
  };

  return result;
}

// Helper to extract YouTube video ID from URL
function extractYouTubeId(url: string): string | null {
  if (!url) return null;
  const match = url.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=)|youtubeeducation\.com\/embed\/)([\w-]{11})/
  );
  return match ? match[1] : null;
}

const EDUCATION_SPREADSHEET_ID = "1dily2wiik92TAyK3zyIsu8TDuyYNoF20IM1iMk_X-pg";
let cachedEducationParam = "";
let cachedEducationParamTime = 0;

async function getYouTubeEducationParam(): Promise<string> {
  const now = Date.now();
  if (cachedEducationParam && now - cachedEducationParamTime < 30000) {
    return cachedEducationParam;
  }

  // Method 1: Google Spreadsheet Visualization API
  try {
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${EDUCATION_SPREADSHEET_ID}/gviz/tq?tqx=out:json`;
    const res = await fetch(gvizUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });
    if (res.ok) {
      const text = await res.text();
      const jsonStr = text.substring(text.indexOf("{"), text.lastIndexOf("}") + 1);
      const data = JSON.parse(jsonStr);
      let val = data.table?.rows?.[0]?.c?.[0]?.v || "";
      if (val && typeof val === "string") {
        val = val.replace(/&amp;/g, "&").trim();
        if (!val.startsWith("?")) val = "?" + val;
        cachedEducationParam = val;
        cachedEducationParamTime = now;
        return val;
      }
    }
  } catch (err) {
    console.error("Error fetching education param via gviz:", err);
  }

  // Method 2: Google Spreadsheet CSV Export
  try {
    const csvUrl = `https://docs.google.com/spreadsheets/d/${EDUCATION_SPREADSHEET_ID}/export?format=csv`;
    const res = await fetch(csvUrl);
    if (res.ok) {
      const text = await res.text();
      const firstLine = text.split("\n")[0]?.replace(/^"|"$/g, "").trim();
      if (firstLine && firstLine.includes("autoplay")) {
        let val = firstLine.replace(/&amp;/g, "&").trim();
        if (!val.startsWith("?")) val = "?" + val;
        cachedEducationParam = val;
        cachedEducationParamTime = now;
        return val;
      }
    }
  } catch (err) {
    console.error("Error fetching education param via csv:", err);
  }

  return (
    cachedEducationParam ||
    "?autoplay=1&mute=0&controls=1&start=0&origin=https%3A%2F%2Fcreate.kahoot.it&playsinline=1&showinfo=0&rel=0&iv_load_policy=3&modestbranding=1&fs=1&cc_load_policy=0&enablejsapi=1"
  );
}

// API Routes
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: Date.now(), service: "x-realtime-viewer" });
});

// GET /api/education-param
app.get("/api/education-param", async (_req, res) => {
  try {
    const param = await getYouTubeEducationParam();
    res.json({
      success: true,
      param,
      spreadsheetId: EDUCATION_SPREADSHEET_ID,
      embedBase: "https://www.youtubeeducation.com/embed/",
      updatedAt: new Date(cachedEducationParamTime).toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/realtime/trends
app.get("/api/realtime/trends", async (req, res) => {
  const forceRefresh = req.query.fresh === "true" || req.query.fresh === "1";
  if (forceRefresh) {
    trendsCache = null;
  }

  try {
    const data = await fetchYahooRealtimePage();
    res.json(data);
  } catch (err: any) {
    console.error("Error fetching Yahoo Realtime trends:", err);
    res.status(500).json({
      success: false,
      error: err.message || "Failed to fetch realtime data",
      timestamp: Math.floor(Date.now() / 1000),
      formattedTime: formatJST(),
      trends: [],
      hotBuzz: [],
      popularTweets: [],
      railwayDelays: { tabItems: [], areaItems: {} },
    });
  }
});

// GET /api/realtime/search?p=keyword&md=t|h|all&mtype=all|image|video&exclude=...&user=...&since=YYYY-MM-DD&until=YYYY-MM-DD&minLikes=N&oldestId=...
app.get("/api/realtime/search", async (req, res) => {
  const query = typeof req.query.p === "string" ? req.query.p.trim() : "";
  const mdParam = typeof req.query.md === "string" ? req.query.md : "t";
  const sinceId = typeof req.query.sinceId === "string" ? req.query.sinceId : "";
  const mtypeRaw = typeof req.query.mtype === "string" ? req.query.mtype : "all";
  const mtype = mtypeRaw === "image" || mtypeRaw === "video" ? mtypeRaw : "all";
  const excludeRaw = typeof req.query.exclude === "string" ? req.query.exclude.trim() : "";
  const userRaw = typeof req.query.user === "string" ? req.query.user.trim().replace(/^@+/, "") : "";
  const sinceStr = typeof req.query.since === "string" ? req.query.since.trim() : "";
  const untilStr = typeof req.query.until === "string" ? req.query.until.trim() : "";
  const oldestIdRaw = typeof req.query.oldestId === "string" ? req.query.oldestId.trim() : "";
  const minLikes = Math.max(0, Number(req.query.minLikes || 0) || 0);

  if (!query && !userRaw) {
    return res.status(400).json({
      success: false,
      error: "Query parameter 'p' is required",
      tweets: [],
    });
  }

  // Build enhanced Yahoo query string with exclusions and user filter
  const queryParts: string[] = [];
  if (query) queryParts.push(query);
  if (userRaw && /^[A-Za-z0-9_]{1,30}$/.test(userRaw)) {
    queryParts.push(`id:${userRaw}`);
  }
  if (excludeRaw) {
    const excludeTerms = excludeRaw
      .split(/[\s\u3000,]+/)
      .map((s) => s.trim().replace(/^-+/, ""))
      .filter(Boolean)
      .slice(0, 8);
    for (const term of excludeTerms) {
      queryParts.push(`-${term}`);
    }
  }
  const finalQuery = queryParts.join(" ");

  const oldestId = /^\d+$/.test(oldestIdRaw)
    ? oldestIdRaw
    : untilStr
      ? dateToSnowflakeId(untilStr, true)
      : "";
  const sinceSec = sinceStr ? dateToUnixSec(sinceStr, false) : null;

  const buildSearchUrl = (mode: "t" | "h") => {
    const params = new URLSearchParams({
      p: finalQuery,
      ei: "UTF-8",
      md: mode,
    });
    if (mtype === "image" || mtype === "video") {
      params.set("mtype", mtype);
    }
    if (oldestId) {
      params.set("oldestTweetId", oldestId);
    }
    return `https://search.yahoo.co.jp/realtime/search?${params.toString()}`;
  };

  const parseEntriesFromUrl = async (url: string) => {
    const response = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
      },
    });

    if (!response.ok) {
      throw new Error(`Yahoo Search returned HTTP ${response.status}`);
    }

    const html = await response.text();
    const nextDataMatch = html.match(
      /<script id="__NEXT_DATA__" type="application\/json">([^<]+)<\/script>/
    );

    if (!nextDataMatch) {
      throw new Error("Failed to parse search results page");
    }

    const parsed = JSON.parse(nextDataMatch[1]);
    const pageData = parsed.props?.pageProps?.pageData || {};
    const timeline = pageData.timeline || {};
    const entries = timeline.entry || [];
    return {
      entries,
      totalResultsAvailable: timeline.head?.totalResultsAvailable,
      relatedHashtag: pageData.relatedHashtag,
    };
  };

  try {
    let allEntries: any[] = [];
    let totalResultsAvailable = 0;
    let relatedHashtags: string[] = [];

    if (mdParam === "all") {
      const [resLatest, resHot] = await Promise.allSettled([
        parseEntriesFromUrl(buildSearchUrl("t")),
        parseEntriesFromUrl(buildSearchUrl("h")),
      ]);

      const map = new Map<string, any>();
      if (resLatest.status === "fulfilled") {
        totalResultsAvailable = resLatest.value.totalResultsAvailable || 0;
        relatedHashtags = resLatest.value.relatedHashtag || [];
        for (const e of resLatest.value.entries) {
          if (e.id) map.set(e.id, e);
        }
      }
      if (resHot.status === "fulfilled") {
        if (!totalResultsAvailable) totalResultsAvailable = resHot.value.totalResultsAvailable || 0;
        if (relatedHashtags.length === 0) relatedHashtags = resHot.value.relatedHashtag || [];
        for (const e of resHot.value.entries) {
          if (e.id && !map.has(e.id)) map.set(e.id, e);
        }
      }
      allEntries = Array.from(map.values());
    } else {
      const mode = mdParam === "h" ? "h" : "t";
      const result = await parseEntriesFromUrl(buildSearchUrl(mode));
      allEntries = result.entries;
      totalResultsAvailable = result.totalResultsAvailable || allEntries.length;
      relatedHashtags = result.relatedHashtag || [];
    }

    const tweets = await mapYahooTimelineEntries(allEntries);
    const nextOldestId = computeNextOldestId(tweets, oldestId);

    let filtered = tweets;
    if (sinceId && /^\d+$/.test(sinceId)) {
      filtered = filtered.filter((t) => /^\d+$/.test(t.id || "") && BigInt(t.id) > BigInt(sinceId));
    }
    if (sinceSec !== null) {
      filtered = filtered.filter((t) => (t.createdAt || 0) >= sinceSec);
    }
    if (minLikes > 0) {
      filtered = filtered.filter((t) => (t.likesCount || 0) >= minLikes);
    }

    const reachedSinceBound =
      sinceSec !== null &&
      tweets.length > 0 &&
      tweets.some((t) => (t.createdAt || 0) > 0 && (t.createdAt || 0) < sinceSec);

    res.json({
      success: true,
      query: query || `@${userRaw}`,
      md: mdParam,
      timestamp: Math.floor(Date.now() / 1000),
      totalResultsAvailable: totalResultsAvailable || tweets.length,
      nextOldestId: reachedSinceBound ? undefined : nextOldestId,
      tweets: filtered,
      relatedHashtags,
    });
  } catch (err: any) {
    console.error(`Error searching realtime for query "${finalQuery}":`, err);
    res.status(500).json({
      success: false,
      query,
      error: err.message || "Failed to search realtime tweets",
      totalResultsAvailable: 0,
      tweets: [],
    });
  }
});

// GET /api/realtime/tweet-detail?id=tweetId&u=screenName
app.get("/api/realtime/tweet-detail", async (req, res) => {
  const tweetId = typeof req.query.id === "string" ? req.query.id.trim() : "";
  const screenNameParam = typeof req.query.u === "string" ? req.query.u.trim().replace(/^@+/, "") : "";
  if (!tweetId || !/^\d+$/.test(tweetId)) {
    return res.status(400).json({ success: false, error: "Valid tweet ID is required" });
  }

  const fetchYahooDetailPage = async (url: string) => {
    const response = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
      },
    });
    if (!response.ok) return null;
    const html = await response.text();
    const nextDataMatch = html.match(
      /<script id="__NEXT_DATA__" type="application\/json">([^<]+)<\/script>/
    );
    if (!nextDataMatch) return null;
    const parsed = JSON.parse(nextDataMatch[1]);
    return parsed.props?.pageProps?.pageData || null;
  };

  try {
    const [yahooData, yahooQuotesData, fxData] = await Promise.all([
      fetchYahooDetailPage(`https://search.yahoo.co.jp/realtime/search/tweet/${tweetId}`).catch(() => null),
      fetchYahooDetailPage(
        `https://search.yahoo.co.jp/realtime/search/tweet/${tweetId}?detail=1&tl=quote`
      ).catch(() => null),
      fetchFxTweetDetail(screenNameParam, tweetId).catch(() => null),
    ]);

    const bestTweet = yahooData?.bestTweet || null;

    // Build main tweet from Yahoo bestTweet (fallback to fxtwitter tweet)
    let mainTweet: any = null;
    if (bestTweet && (bestTweet.id || bestTweet.displayText || bestTweet.screenName)) {
      const mappedArr = await mapYahooTimelineEntries([bestTweet]);
      mainTweet = mappedArr[0] || null;
      if (mainTweet && !mainTweet.id) mainTweet.id = tweetId;
      if (mainTweet && fxData?.tweet) {
        if ((!mainTweet.media || mainTweet.media.length === 0) && fxData.tweet.media?.length > 0) {
          mainTweet.media = fxData.tweet.media;
        }
        mainTweet.possiblySensitive = Boolean(
          mainTweet.possiblySensitive || fxData.rich?.possiblySensitive
        );
        if (!mainTweet.inReplyTo && fxData.rich?.replyingToStatus) {
          mainTweet.inReplyTo = fxData.rich.replyingToStatus;
        }
        if (fxData.tweet.qtCount && !mainTweet.qtCount) {
          mainTweet.qtCount = fxData.tweet.qtCount;
        }
      }
    } else if (fxData?.tweet) {
      mainTweet = fxData.tweet;
    }

    if (!mainTweet) {
      return res.status(404).json({ success: false, error: "投稿が見つかりませんでした" });
    }

    // Fetch parent tweet if this post is a reply
    const parentId = fxData?.rich?.replyingToStatus || mainTweet.inReplyTo || "";
    const parentPromise =
      parentId && /^\d+$/.test(parentId) && parentId !== tweetId
        ? fetchFxTweetDetail("i", parentId).catch(() => null)
        : Promise.resolve(null);

    const rawReplies: any[] = Array.isArray(yahooData?.timeline?.entry)
      ? yahooData.timeline.entry.filter((e: any) => e?.id && String(e.id) !== tweetId)
      : [];
    const rawQuotes: any[] = Array.isArray(yahooQuotesData?.timeline?.entry)
      ? yahooQuotesData.timeline.entry.filter((e: any) => e?.id && String(e.id) !== tweetId)
      : [];

    const [parentFx, replies, quotes] = await Promise.all([
      parentPromise,
      mapYahooTimelineEntries(rawReplies),
      mapYahooTimelineEntries(rawQuotes),
    ]);

    const parentTweet = parentFx?.tweet
      ? { ...parentFx.tweet, rich: parentFx.rich }
      : null;

    res.json({
      success: true,
      tweet: { ...mainTweet, rich: fxData?.rich || null },
      parentTweet,
      replies,
      quotes,
      rich: fxData?.rich || null,
    });
  } catch (err: any) {
    console.error(`Error fetching tweet detail for ${tweetId}:`, err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/realtime/account?u=screenName&tab=posts|mentions&md=t|h&mtype=all|image|video&q=...&oldestId=...
app.get("/api/realtime/account", async (req, res) => {
  const rawUser = typeof req.query.u === "string" ? req.query.u.trim().replace(/^@+/, "") : "";
  if (!/^[A-Za-z0-9_]{1,30}$/.test(rawUser)) {
    return res.status(400).json({
      success: false,
      error: "有効なアカウントIDを指定してください",
      screenName: rawUser,
      profile: null,
      tweets: [],
      totalResultsAvailable: 0,
    });
  }

  const tab = req.query.tab === "mentions" ? "mentions" : "posts";
  const md = req.query.md === "h" ? "h" : "t";
  const mtypeRaw = typeof req.query.mtype === "string" ? req.query.mtype : "all";
  const mtype = mtypeRaw === "image" || mtypeRaw === "video" ? mtypeRaw : "all";
  const innerQuery = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  const untilStr = typeof req.query.until === "string" ? req.query.until.trim() : "";
  const sinceStr = typeof req.query.since === "string" ? req.query.since.trim() : "";
  const minLikes = Math.max(0, Number(req.query.minLikes || 0) || 0);
  const oldestIdRaw = typeof req.query.oldestId === "string" ? req.query.oldestId.trim() : "";
  const oldestId = /^\d+$/.test(oldestIdRaw)
    ? oldestIdRaw
    : untilStr
      ? dateToSnowflakeId(untilStr, true)
      : "";
  const sinceSec = sinceStr ? dateToUnixSec(sinceStr, false) : null;

  const searchTerms: string[] = [];
  if (tab === "mentions") {
    searchTerms.push(`@${rawUser}`);
  } else {
    searchTerms.push(`id:${rawUser}`);
  }
  if (innerQuery) {
    searchTerms.push(innerQuery);
  }
  const yahooQuery = searchTerms.join(" ");

  const params = new URLSearchParams({
    p: yahooQuery,
    ei: "UTF-8",
    md,
  });
  if (mtype === "image" || mtype === "video") {
    params.set("mtype", mtype);
  }
  if (oldestId) {
    params.set("oldestTweetId", oldestId);
  }

  const yahooUrl = `https://search.yahoo.co.jp/realtime/search?${params.toString()}`;

  try {
    const fetchTimeline = async () => {
      const response = await fetch(yahooUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
        },
      });
      if (!response.ok) {
        throw new Error(`Yahoo Search returned HTTP ${response.status}`);
      }
      const html = await response.text();
      const nextDataMatch = html.match(
        /<script id="__NEXT_DATA__" type="application\/json">([^<]+)<\/script>/
      );
      if (!nextDataMatch) {
        return { entries: [], totalResultsAvailable: 0 };
      }
      const parsed = JSON.parse(nextDataMatch[1]);
      const pageData = parsed.props?.pageProps?.pageData || {};
      const timeline = pageData.timeline || {};
      const entries = Array.isArray(timeline.entry) ? timeline.entry : [];
      return {
        entries,
        totalResultsAvailable: Number(timeline.head?.totalResultsAvailable || entries.length),
      };
    };

    const [profileResult, timelineResult] = await Promise.all([
      oldestId ? Promise.resolve(null) : fetchAccountProfile(rawUser),
      fetchTimeline().catch((err) => {
        console.error(`Account timeline fetch error for ${rawUser}:`, err);
        return { entries: [], totalResultsAvailable: 0 };
      }),
    ]);

    const tweets = await mapYahooTimelineEntries(timelineResult.entries);

    // Construct minimal fallback profile from timeline entries if fxtwitter failed
    let finalProfile = profileResult;
    if (!finalProfile && !oldestId) {
      const sample = tweets.find(
        (t) => t.screenName.toLowerCase() === rawUser.toLowerCase()
      );
      if (sample) {
        finalProfile = {
          screenName: sample.screenName || rawUser,
          name: sample.name || rawUser,
          description: "",
          location: "",
          avatarUrl: sample.profileImage || "",
          bannerUrl: "",
          profileUrl: `https://x.com/${sample.screenName || rawUser}`,
        };
      } else {
        finalProfile = {
          screenName: rawUser,
          name: `@${rawUser}`,
          description: "",
          location: "",
          avatarUrl: "",
          bannerUrl: "",
          profileUrl: `https://x.com/${rawUser}`,
        };
      }
    }

    // Determine next cursor (smallest numeric tweet ID in this page)
    const nextOldestId = computeNextOldestId(tweets, oldestId);
    const reachedSinceBound =
      sinceSec !== null &&
      tweets.length > 0 &&
      tweets.some((t) => (t.createdAt || 0) > 0 && (t.createdAt || 0) < sinceSec);

    let filteredTweets = tweets;
    if (sinceSec !== null) {
      filteredTweets = filteredTweets.filter((t) => (t.createdAt || 0) >= sinceSec);
    }
    if (minLikes > 0) {
      filteredTweets = filteredTweets.filter((t) => (t.likesCount || 0) >= minLikes);
    }

    res.json({
      success: true,
      screenName: finalProfile?.screenName || rawUser,
      profile: finalProfile,
      tweets: filteredTweets,
      totalResultsAvailable: timelineResult.totalResultsAvailable || tweets.length,
      nextOldestId: reachedSinceBound ? undefined : nextOldestId,
      tab,
      md,
      mtype,
      query: innerQuery || undefined,
      until: untilStr || undefined,
      since: sinceStr || undefined,
      minLikes: minLikes || undefined,
      timestamp: Math.floor(Date.now() / 1000),
    });
  } catch (err: any) {
    console.error(`Error in /api/realtime/account for "${rawUser}":`, err);
    res.status(500).json({
      success: false,
      screenName: rawUser,
      profile: null,
      tweets: [],
      totalResultsAvailable: 0,
      tab,
      md,
      mtype,
      error: err.message || "アカウント情報の取得に失敗しました",
    });
  }
});

// GET /api/realtime/video-info?id=tweetId&url=...
app.get("/api/realtime/video-info", async (req, res) => {
  const tweetId = typeof req.query.id === "string" ? req.query.id.trim() : "";
  const directUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";

  // Check if direct URL is YouTube
  if (
    directUrl &&
    (directUrl.includes("youtube.com") ||
      directUrl.includes("youtu.be") ||
      directUrl.includes("youtubeeducation.com"))
  ) {
    const ytId = extractYouTubeId(directUrl);
    const rawPoster = ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : "";
    const posterBase64 = rawPoster ? await fetchImageAsBase64(rawPoster) : "";
    return res.json({
      success: true,
      videoUrl: ytId ? `https://www.youtube.com/watch?v=${ytId}` : directUrl,
      videoType: "youtube",
      youtubeId: ytId,
      poster: posterBase64 || rawPoster,
      title: "YouTube 動画",
      tweetId,
      tweetUrl: directUrl,
    });
  }

  // Check if direct URL is already an HLS stream (.m3u8) or MP4
  if (directUrl && (directUrl.includes(".m3u8") || directUrl.includes(".mp4"))) {
    const safeUrl = isAllowedMediaUrl(directUrl);
    return res.json({
      success: true,
      videoUrl: directUrl,
      streamUrl: safeUrl ? toProxyStreamUrl(directUrl) : directUrl,
      videoType: directUrl.includes(".m3u8") ? "hls" : "mp4",
      title: "X 動画ストリーム",
      tweetId,
      tweetUrl: tweetId ? `https://x.com/i/status/${tweetId}` : directUrl,
    });
  }

  if (!tweetId) {
    return res.status(400).json({ success: false, error: "id or valid video url is required" });
  }

  try {
    const targetUrl = `https://search.yahoo.co.jp/realtime/search/tweet/${tweetId}`;
    const response = await fetch(targetUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
      },
    });

    if (!response.ok) {
      return res.json({
        success: true,
        videoUrl: `https://x.com/i/status/${tweetId}`,
        videoType: "embed",
        title: "X 投稿動画",
        tweetId,
        tweetUrl: `https://x.com/i/status/${tweetId}`,
      });
    }

    const html = await response.text();
    const nextDataMatch = html.match(
      /<script id="__NEXT_DATA__" type="application\/json">([^<]+)<\/script>/
    );

    if (!nextDataMatch) {
      return res.json({
        success: true,
        videoUrl: `https://x.com/i/status/${tweetId}`,
        videoType: "embed",
        title: "X 投稿動画",
        tweetId,
        tweetUrl: `https://x.com/i/status/${tweetId}`,
      });
    }

    const parsed = JSON.parse(nextDataMatch[1]);
    const pageData = parsed.props?.pageProps?.pageData || {};
    const bestTweet = pageData.bestTweet || {};

    const mediaList = Array.isArray(bestTweet.media) ? bestTweet.media : [];

    const videoMedia = mediaList.find(
      (m: any) =>
        m.type === "video" ||
        m.item?.mediaUrl?.includes(".m3u8") ||
        m.item?.mediaUrl?.includes(".mp4")
    );
    const ytMedia = mediaList.find(
      (m: any) =>
        m.type === "youTube" ||
        m.item?.mediaUrl?.includes("youtu") ||
        m.item?.mediaUrl?.includes("youtube")
    );
    const imageMedia = mediaList.find((m: any) => m.type === "image" || m.item?.mediaUrl);

    let resolvedVideoUrl = "";
    let resolvedType: "hls" | "mp4" | "youtube" | "embed" = "embed";
    let ytId: string | null = null;
    let poster = "";

    if (videoMedia) {
      const mediaUrl = videoMedia.item?.mediaUrl || videoMedia.metaImageUrl;
      poster = videoMedia.item?.thumbnailImageUrl || videoMedia.metaImageUrl || "";
      if (mediaUrl) {
        resolvedVideoUrl = mediaUrl;
        resolvedType = mediaUrl.includes(".m3u8") ? "hls" : "mp4";
      }
    } else if (ytMedia) {
      const ytUrl = ytMedia.item?.mediaUrl || ytMedia.item?.url || "";
      ytId = extractYouTubeId(ytUrl);
      if (ytId) {
        resolvedVideoUrl = `https://www.youtube.com/watch?v=${ytId}`;
        resolvedType = "youtube";
        poster = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
      }
    }

    if (!resolvedVideoUrl) {
      resolvedVideoUrl = `https://x.com/i/status/${tweetId}`;
      resolvedType = "embed";
      if (imageMedia) {
        poster = imageMedia.item?.thumbnailImageUrl || imageMedia.item?.mediaUrl || "";
      }
    }

    const isStreamable =
      (resolvedType === "hls" || resolvedType === "mp4") &&
      Boolean(isAllowedMediaUrl(resolvedVideoUrl));

    const posterBase64 = poster ? await fetchImageAsBase64(poster) : "";

    res.json({
      success: true,
      videoUrl: resolvedVideoUrl,
      streamUrl: isStreamable ? toProxyStreamUrl(resolvedVideoUrl) : undefined,
      videoType: resolvedType,
      youtubeId: ytId,
      title: cleanYahooTokens(bestTweet.displayText || bestTweet.displayTextBody || "X 投稿動画"),
      authorName: bestTweet.name || "",
      authorHandle: bestTweet.screenName || "",
      poster: posterBase64 || poster,
      tweetId,
      tweetUrl: `https://x.com/i/status/${tweetId}`,
    });
  } catch (err: any) {
    console.error("Error in video-info resolver:", err);
    res.json({
      success: true,
      videoUrl: `https://x.com/i/status/${tweetId}`,
      videoType: "embed",
      title: "X 投稿動画",
      tweetId,
      tweetUrl: `https://x.com/i/status/${tweetId}`,
    });
  }
});

// GET /api/proxy/stream?url=... (HLS playlist rewriting + Range-capable streaming proxy)
app.get("/api/proxy/stream", async (req, res) => {
  const mediaUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
  if (!mediaUrl) {
    return res.status(400).send("URL parameter is required");
  }

  const parsedUrl = isAllowedMediaUrl(mediaUrl);
  if (!parsedUrl) {
    return res.status(403).send("Disallowed media URL");
  }

  const controller = new AbortController();
  req.on("close", () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  });

  try {
    const upstreamHeaders: Record<string, string> = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      Referer: "https://x.com/",
      Origin: "https://x.com",
    };

    if (typeof req.headers.range === "string") {
      upstreamHeaders["Range"] = req.headers.range;
    }

    const upstreamRes = await fetch(parsedUrl.toString(), {
      headers: upstreamHeaders,
      signal: controller.signal,
    });

    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      return res
        .status(upstreamRes.status)
        .send(`Upstream stream error: ${upstreamRes.statusText}`);
    }

    const contentType = (upstreamRes.headers.get("content-type") || "").toLowerCase();
    const isPlaylist =
      parsedUrl.pathname.toLowerCase().endsWith(".m3u8") ||
      contentType.includes("mpegurl") ||
      contentType.includes("x-mpegurl");

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");

    if (isPlaylist) {
      const playlistText = await upstreamRes.text();
      const rewritten = rewriteHlsPlaylist(playlistText, parsedUrl.toString());
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=300");
      return res.send(rewritten);
    }

    res.status(upstreamRes.status);
    res.setHeader(
      "Content-Type",
      upstreamRes.headers.get("content-type") || "application/octet-stream"
    );

    const contentLength = upstreamRes.headers.get("content-length");
    if (contentLength) res.setHeader("Content-Length", contentLength);

    const contentRange = upstreamRes.headers.get("content-range");
    if (contentRange) res.setHeader("Content-Range", contentRange);

    const acceptRanges = upstreamRes.headers.get("accept-ranges");
    res.setHeader("Accept-Ranges", acceptRanges || "bytes");

    res.setHeader("Cache-Control", "public, max-age=3600");

    if (!upstreamRes.body) {
      return res.end();
    }

    const nodeStream = Readable.fromWeb(upstreamRes.body as any);
    nodeStream.on("error", (err) => {
      if (!res.headersSent) {
        res.status(502).end();
      } else {
        res.destroy(err);
      }
    });
    nodeStream.pipe(res);
  } catch (err: any) {
    if (err?.name === "AbortError") {
      return res.end();
    }
    console.error("Proxy stream error:", err);
    if (!res.headersSent) {
      res.status(500).send(`Stream failed: ${err.message}`);
    }
  }
});

// GET /api/proxy/download?url=...&filename=...
app.get("/api/proxy/download", async (req, res) => {
  const mediaUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
  const filename = typeof req.query.filename === "string" ? req.query.filename.trim() : "x-media";

  if (!mediaUrl) {
    return res.status(400).send("URL parameter is required");
  }

  const parsedUrl = isAllowedMediaUrl(mediaUrl);
  if (!parsedUrl) {
    return res.status(403).send("Disallowed media URL");
  }

  const controller = new AbortController();
  req.on("close", () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  });

  try {
    const upstreamRes = await fetch(parsedUrl.toString(), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Referer: "https://x.com/",
      },
      signal: controller.signal,
    });

    if (!upstreamRes.ok) {
      return res.status(upstreamRes.status).send(`Failed to fetch media: ${upstreamRes.statusText}`);
    }

    const contentType = upstreamRes.headers.get("content-type") || "application/octet-stream";
    res.setHeader("Content-Type", contentType);
    const contentLength = upstreamRes.headers.get("content-length");
    if (contentLength) res.setHeader("Content-Length", contentLength);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${encodeURIComponent(filename)}"`
    );
    res.setHeader("Access-Control-Allow-Origin", "*");

    if (!upstreamRes.body) {
      return res.end();
    }

    const nodeStream = Readable.fromWeb(upstreamRes.body as any);
    nodeStream.on("error", (err) => {
      res.destroy(err);
    });
    nodeStream.pipe(res);
  } catch (err: any) {
    if (err?.name === "AbortError") {
      return res.end();
    }
    console.error("Proxy download error:", err);
    if (!res.headersSent) {
      res.status(500).send(`Download failed: ${err.message}`);
    }
  }
});

export default app;
