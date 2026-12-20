/**
 * Client-side YouTube InnerTube direct stream resolver.
 * Uses a hidden sandboxed iframe (Origin: null) postMessage bridge to issue
 * CORS simple requests directly from the user's browser without server proxying.
 */

export interface YouTubeStreamFormat {
  url: string;
  audioUrl: string;
  label: string;
  height: number;
  hasAudio: boolean;
  codecScore: number;
  clientKey: string;
  mimeType: string;
  contentLength: number;
  bitrate?: number;
  isAudioOnly?: boolean;
  verified?: boolean;
  isHls?: boolean;
}

export interface YouTubeVideoDetails {
  title?: string;
  author?: string;
  lengthSeconds?: string;
  viewCount?: string;
  videoId?: string;
  isLiveContent?: boolean;
  thumbnail?: { thumbnails?: Array<{ url?: string; width?: number; height?: number }> };
}

export interface ResolvedYouTubeStreams {
  clientKey: string;
  videoDetails: YouTubeVideoDetails;
  combined: YouTubeStreamFormat[];
  hqList: YouTubeStreamFormat[];
  audioList: YouTubeStreamFormat[];
  hlsManifestUrl: string;
  diag: string;
}

interface BridgeResponse {
  type: "KT_YT_BRIDGE_RES";
  id: number;
  ok: boolean;
  status?: number;
  text?: string;
  json?: any;
  dataUrl?: string;
  error?: string;
}

interface PendingRequest {
  resolve: (res: BridgeResponse) => void;
  reject: (err: Error) => void;
}

const YT_API_BASES = [
  "https://www.googleapis.com/youtubei/v1",
  "https://youtubei.googleapis.com/youtubei/v1",
];

function getClients(gl: string, hl: string): Record<string, Record<string, any>> {
  return {
    WEB: {
      clientName: "WEB",
      clientVersion: "2.20260708.00.00",
      hl,
      gl,
    },
    ANDROID_VR: {
      clientName: "ANDROID_VR",
      clientVersion: "1.60.19",
      androidSdkVersion: 32,
      osName: "Android",
      osVersion: "12L",
      deviceMake: "Oculus",
      deviceModel: "Quest 3",
      hl,
      gl,
    },
    ANDROID_VR_ALT: {
      clientName: "ANDROID_VR",
      clientVersion: "1.56.21",
      androidSdkVersion: 32,
      osName: "Android",
      osVersion: "12L",
      deviceMake: "Oculus",
      deviceModel: "Quest 3",
      hl,
      gl,
    },
    ANDROID: {
      clientName: "ANDROID",
      clientVersion: "20.03.35",
      osName: "Android",
      osVersion: "14",
      androidSdkVersion: 34,
      hl,
      gl,
    },
    ANDROID_SDKLESS: {
      clientName: "ANDROID",
      clientVersion: "20.10.38",
      osName: "Android",
      osVersion: "15",
      hl,
      gl,
    },
    IOS: {
      clientName: "IOS",
      clientVersion: "20.03.02",
      deviceMake: "Apple",
      deviceModel: "iPhone16,2",
      osName: "iPhone",
      osVersion: "18.2.1.22C161",
      hl,
      gl,
    },
    IOS_ALT: {
      clientName: "IOS",
      clientVersion: "20.11.6",
      deviceMake: "Apple",
      deviceModel: "iPhone16,2",
      osName: "iPhone",
      osVersion: "18.3.2.22D82",
      hl,
      gl,
    },
    VISIONOS: {
      clientName: "VISIONOS",
      clientVersion: "1.02",
      deviceMake: "Apple",
      deviceModel: "RealityDevice17,1",
      osName: "visionOS",
      osVersion: "26.5.23O471",
      hl,
      gl,
    },
    TVHTML5: {
      clientName: "TVHTML5",
      clientVersion: "7.20260707.07.00",
      platform: "TV",
      hl,
      gl,
    },
  };
}

// Singleton Origin: null sandboxed iframe bridge state
let bridgeFrame: HTMLIFrameElement | null = null;
let bridgeReady = false;
let listenerAttached = false;
let reqIdCounter = 0;
const bridgeQueue: any[] = [];
const pendingReqs = new Map<number, PendingRequest>();
const visitorDataByClient: Record<string, string> = {};

const BRIDGE_SRCDOC = [
  "<!DOCTYPE html><html><head><meta name='referrer' content='no-referrer'></head><body><script>",
  "function abToDataUrl(buf, ctRaw) {",
  "  var bytes = new Uint8Array(buf);",
  "  var bin = '';",
  "  for (var i = 0; i < bytes.length; i += 8192) {",
  "    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));",
  "  }",
  "  var ctClean = String(ctRaw || 'image/jpeg').split(';')[0].trim().toLowerCase();",
  "  var ct = ctClean.indexOf('image/') === 0 ? ctClean : 'image/jpeg';",
  "  return 'data:' + ct + ';base64,' + btoa(bin);",
  "}",
  "window.addEventListener('message', async function(ev) {",
  "  var d = ev.data;",
  "  if (!d || d.type !== 'KT_YT_BRIDGE_FETCH') return;",
  "  try {",
  "    var opts = { method: d.method || 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store' };",
  "    if (d.body) {",
  "      opts.headers = { 'Content-Type': 'text/plain;charset=UTF-8' };",
  "      opts.body = typeof d.body === 'string' ? d.body : JSON.stringify(d.body);",
  "    }",
  "    var r = await fetch(d.url, opts);",
  "    if (d.asDataUrl) {",
  "      if (!r.ok) { ev.source.postMessage({ type: 'KT_YT_BRIDGE_RES', id: d.id, ok: false, status: r.status, error: 'HTTP ' + r.status }, '*'); return; }",
  "      var ab = await r.arrayBuffer();",
  "      var dataUrl = abToDataUrl(ab, r.headers.get('content-type'));",
  "      ev.source.postMessage({ type: 'KT_YT_BRIDGE_RES', id: d.id, ok: true, status: r.status, dataUrl: dataUrl }, '*');",
  "      return;",
  "    }",
  "    var text = await r.text();",
  "    var json = null;",
  "    try { json = JSON.parse(text); } catch (_) {}",
  "    ev.source.postMessage({ type: 'KT_YT_BRIDGE_RES', id: d.id, ok: r.ok, status: r.status, text: text, json: json }, '*');",
  "  } catch (err) {",
  "    ev.source.postMessage({ type: 'KT_YT_BRIDGE_RES', id: d.id, ok: false, error: String((err && err.message) || err) }, '*');",
  "  }",
  "});",
  "window.parent.postMessage({ type: 'KT_YT_BRIDGE_READY' }, '*');",
  "</script></body></html>",
].join("");

function ensureBridge(): HTMLIFrameElement {
  if (!listenerAttached) {
    listenerAttached = true;
    window.addEventListener("message", (ev) => {
      if (!bridgeFrame || ev.source !== bridgeFrame.contentWindow) return;
      const d = ev.data;
      if (!d || typeof d !== "object") return;
      if (d.type === "KT_YT_BRIDGE_READY") {
        bridgeReady = true;
        while (bridgeQueue.length > 0 && bridgeFrame?.contentWindow) {
          bridgeFrame.contentWindow.postMessage(bridgeQueue.shift(), "*");
        }
        return;
      }
      if (d.type === "KT_YT_BRIDGE_RES") {
        const p = pendingReqs.get(d.id);
        if (!p) return;
        pendingReqs.delete(d.id);
        if (d.ok) p.resolve(d as BridgeResponse);
        else p.reject(new Error(d.error || `HTTP ${d.status ?? 0}`));
      }
    });
  }

  if (!bridgeFrame || !bridgeFrame.isConnected) {
    bridgeReady = false;
    const iframe = document.createElement("iframe");
    iframe.id = "kt-yt-null-bridge";
    iframe.setAttribute("sandbox", "allow-scripts");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.display = "none";
    iframe.srcdoc = BRIDGE_SRCDOC;
    document.body.appendChild(iframe);
    bridgeFrame = iframe;
  }

  return bridgeFrame;
}

function bridgeFetch(
  url: string,
  method: "GET" | "POST" = "POST",
  body: any = null,
  timeoutMs = 15000,
  asDataUrl = false
): Promise<BridgeResponse> {
  const frame = ensureBridge();
  return new Promise((resolve, reject) => {
    const id = ++reqIdCounter;
    const timer = window.setTimeout(() => {
      if (pendingReqs.has(id)) {
        pendingReqs.delete(id);
        reject(new Error("通信タイムアウト"));
      }
    }, timeoutMs);

    pendingReqs.set(id, {
      resolve: (res) => {
        window.clearTimeout(timer);
        resolve(res);
      },
      reject: (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    });

    const msg = { type: "KT_YT_BRIDGE_FETCH", id, url, method, body, asDataUrl };
    if (bridgeReady && frame.contentWindow) {
      frame.contentWindow.postMessage(msg, "*");
    } else {
      bridgeQueue.push(msg);
    }
  });
}

export function extractYouTubeId(url: string): string | null {
  if (!url) return null;
  const match = url.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|shorts\/|live\/|watch\?v=|watch\?.+&v=)|youtubeeducation\.com\/embed\/)([\w-]{11})/
  );
  return match ? match[1] : null;
}

let cachedVideoProbeEl: HTMLVideoElement | null = null;
let cachedAudioProbeEl: HTMLAudioElement | null = null;

function getCodecPriority(mime: string): number {
  const m = String(mime || "").toLowerCase();
  if (m.includes("avc1")) return 3;
  if (m.includes("mp4") && !m.includes("av01")) return 2;
  if (m.includes("av01")) return 1;
  return 0;
}

function canBrowserPlayVideo(mime: string): boolean {
  try {
    if (!cachedVideoProbeEl) cachedVideoProbeEl = document.createElement("video");
    const m = String(mime || "");
    if (!m) return true;
    return cachedVideoProbeEl.canPlayType(m) !== "";
  } catch {
    return true;
  }
}

function canBrowserPlayAudio(mime: string): boolean {
  try {
    if (!cachedAudioProbeEl) cachedAudioProbeEl = document.createElement("audio");
    const m = String(mime || "");
    if (!m) return true;
    return cachedAudioProbeEl.canPlayType(m) !== "";
  } catch {
    return true;
  }
}

export function supportsNativeHls(): boolean {
  try {
    if (!cachedVideoProbeEl) cachedVideoProbeEl = document.createElement("video");
    return cachedVideoProbeEl.canPlayType("application/vnd.apple.mpegurl") !== "";
  } catch {
    return false;
  }
}

function extractClenFromUrl(rawUrl: string): number {
  const m = String(rawUrl || "").match(/[?&]clen=(\d+)/);
  return m ? Number(m[1]) || 0 : 0;
}

function cleanMimeType(rawMime: string): string {
  return String(rawMime || "").split(";")[0].trim().toLowerCase();
}

async function ytInnerTube(
  endpoint: string,
  payload: Record<string, any>,
  clientKey: string,
  opts: { gl: string; hl: string; skipVisitorData?: boolean }
): Promise<any> {
  const clients = getClients(opts.gl, opts.hl);
  const client: Record<string, any> = { ...(clients[clientKey] || clients.WEB) };

  if (!opts.skipVisitorData) {
    const vdSeed = visitorDataByClient[clientKey] || visitorDataByClient.WEB || "";
    if (vdSeed && !client.visitorData) {
      client.visitorData = vdSeed;
    }
  }

  const extraPayload: Record<string, any> = { ...payload };
  if (
    endpoint === "player" &&
    !extraPayload.playbackContext &&
    (clientKey === "WEB" || clientKey === "TVHTML5")
  ) {
    extraPayload.playbackContext = { contentPlaybackContext: { signatureTimestamp: 20795 } };
  }

  const body = { context: { client }, ...extraPayload };

  let lastErr: Error | null = null;
  for (const base of YT_API_BASES) {
    try {
      const res = await bridgeFetch(`${base}/${endpoint}?prettyPrint=false`, "POST", body, 12000);
      if (res && res.json) {
        if (res.json.error) {
          throw new Error(
            `HTTP ${res.json.error.code || ""} ${res.json.error.message || "InnerTube Error"}`
          );
        }
        const vd = res.json.responseContext?.visitorData;
        if (vd && typeof vd === "string") {
          visitorDataByClient[clientKey] = vd;
        }
        return res.json;
      }
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastErr || new Error("InnerTube API通信エラー");
}

interface ParsedClientResult {
  clientKey: string;
  videoDetails: YouTubeVideoDetails;
  combined: YouTubeStreamFormat[];
  hqList: YouTubeStreamFormat[];
  audioList: YouTubeStreamFormat[];
  hlsManifestUrl: string;
  status?: string;
  combinedOk?: boolean;
  hqTopOk?: boolean;
  hqLowOk?: boolean;
  hqAudioOk?: boolean;
  hlsOk?: boolean;
}

function parseClientPlayer(p: any, clientKey: string): ParsedClientResult | null {
  const sd = p?.streamingData;
  if (!sd) return null;

  const combined: YouTubeStreamFormat[] = [];
  for (const f of sd.formats || []) {
    if (f?.url && canBrowserPlayVideo(f.mimeType)) {
      combined.push({
        url: String(f.url),
        audioUrl: "",
        label: f.qualityLabel || (f.height ? `${f.height}p` : "360p"),
        height: Number(f.height || 360),
        hasAudio: true,
        codecScore: getCodecPriority(f.mimeType),
        clientKey,
        mimeType: cleanMimeType(f.mimeType) || "video/mp4",
        contentLength: Number(f.contentLength || 0) || extractClenFromUrl(String(f.url)),
      });
    }
  }
  combined.sort((a, b) => (b.height || 0) - (a.height || 0));

  const adaptive = (sd.adaptiveFormats || []).filter((f: any) => f && f.url);
  const audioTracks = adaptive.filter((f: any) => {
    const m = String(f.mimeType || "");
    return m.startsWith("audio/") && canBrowserPlayAudio(m);
  });

  const rankedAudioRaw: YouTubeStreamFormat[] = audioTracks
    .map((f: any) => {
      const m = String(f.mimeType || "").toLowerCase();
      const bitrate = Number(f.bitrate || f.averageBitrate || 0);
      const kbps = bitrate > 0 ? Math.round(bitrate / 1000) : 0;
      const isMp4 = m.includes("mp4a") || m.includes("mp4");
      const codecLabel = m.includes("mp4a")
        ? "AAC"
        : m.includes("opus")
          ? "Opus"
          : isMp4
            ? "M4A"
            : "Audio";
      const label = kbps > 0 ? `${kbps}kbps (${codecLabel})` : codecLabel;
      const score = bitrate + (isMp4 ? 1000000 : 0);
      return {
        url: String(f.url),
        audioUrl: "",
        label,
        height: 0,
        hasAudio: true,
        codecScore: score,
        bitrate: kbps,
        isAudioOnly: true,
        clientKey,
        mimeType: cleanMimeType(f.mimeType) || (isMp4 ? "audio/mp4" : "audio/webm"),
        contentLength: Number(f.contentLength || 0) || extractClenFromUrl(String(f.url)),
      };
    })
    .sort((a: YouTubeStreamFormat, b: YouTubeStreamFormat) => (b.codecScore || 0) - (a.codecScore || 0));

  const audioByLabel = new Map<string, YouTubeStreamFormat>();
  for (const track of rankedAudioRaw) {
    if (!audioByLabel.has(track.label)) {
      audioByLabel.set(track.label, track);
    }
  }
  const audioList = Array.from(audioByLabel.values());

  const bestAudio =
    audioTracks.find((f: any) => String(f.mimeType || "").includes("mp4a")) ||
    audioTracks.find((f: any) => String(f.mimeType || "").includes("mp4")) ||
    audioTracks[0] ||
    null;

  const byLabel = new Map<string, YouTubeStreamFormat>();
  for (const f of adaptive) {
    const mime = String(f.mimeType || "");
    if (mime.startsWith("video/") && canBrowserPlayVideo(mime)) {
      const label = f.qualityLabel || (f.height ? `${f.height}p` : "");
      if (!label) continue;
      const score = getCodecPriority(mime);
      const prev = byLabel.get(label);
      if (!prev || score > prev.codecScore) {
        byLabel.set(label, {
          url: String(f.url),
          audioUrl: bestAudio ? String(bestAudio.url) : "",
          label,
          height: Number(f.height || 0),
          hasAudio: false,
          codecScore: score,
          clientKey,
          mimeType: cleanMimeType(mime) || "video/mp4",
          contentLength: Number(f.contentLength || 0) || extractClenFromUrl(String(f.url)),
        });
      }
    }
  }
  const hqList = Array.from(byLabel.values()).sort((a, b) => (b.height || 0) - (a.height || 0));

  return {
    clientKey,
    videoDetails: (p.videoDetails || {}) as YouTubeVideoDetails,
    combined,
    hqList,
    audioList,
    hlsManifestUrl: String(sd.hlsManifestUrl || ""),
  };
}

function dedupeFormats(list: YouTubeStreamFormat[]): YouTubeStreamFormat[] {
  const out: YouTubeStreamFormat[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (!item?.url || seen.has(item.url)) continue;
    seen.add(item.url);
    out.push(item);
  }
  return out;
}

async function probeRangeUrl(rawUrl: string): Promise<boolean> {
  if (!rawUrl) return false;
  try {
    const target = rawUrl.includes("range=")
      ? rawUrl
      : `${rawUrl}${rawUrl.includes("?") ? "&" : "?"}range=0-1023`;
    await bridgeFetch(target, "GET", null, 4500);
    return true;
  } catch {
    return false;
  }
}

async function probeHlsManifest(manifestUrl: string): Promise<boolean> {
  if (!manifestUrl) return false;
  try {
    const extractFirstUri = (txt: string, base: string): string => {
      const lines = String(txt || "").split(/\r?\n/);
      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        if (line.startsWith("#")) {
          const m = line.match(/URI="([^"]+)"/i);
          if (m?.[1]) {
            try {
              return new URL(m[1], base).href;
            } catch {
              return m[1];
            }
          }
          continue;
        }
        try {
          return new URL(line, base).href;
        } catch {
          return line;
        }
      }
      return "";
    };

    const res1 = await bridgeFetch(manifestUrl, "GET", null, 4500);
    const firstUri = extractFirstUri(res1?.text || "", manifestUrl);
    if (!firstUri) return true;
    if (firstUri.includes(".m3u8")) {
      const res2 = await bridgeFetch(firstUri, "GET", null, 4500);
      const segUri = extractFirstUri(res2?.text || "", firstUri);
      if (!segUri) return true;
      return await probeRangeUrl(segUri);
    }
    return await probeRangeUrl(firstUri);
  } catch {
    return false;
  }
}

export async function fetchYouTubePosterBase64(videoId: string): Promise<string> {
  if (!videoId) return "";
  const url = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
  try {
    const res = await bridgeFetch(url, "GET", null, 8000, true);
    if (res?.dataUrl && res.dataUrl.startsWith("data:image/")) {
      return res.dataUrl;
    }
  } catch {
    // ignore fallback error
  }
  return "";
}

export async function resolveYouTubeStreams(
  videoId: string,
  opts: { gl?: string; hl?: string; hlsSupported?: boolean } = {}
): Promise<ResolvedYouTubeStreams> {
  const gl = opts.gl || "JP";
  const hl = opts.hl || "ja";
  const nativeHls = supportsNativeHls();
  const canUseHls = nativeHls || Boolean(opts.hlsSupported);
  const results: ParsedClientResult[] = [];
  const diag: string[] = [];

  async function fetchClient(clientKey: string, forceVisitorId = false): Promise<ParsedClientResult | null> {
    const tag = forceVisitorId ? `${clientKey}*` : clientKey;
    try {
      const needsDedicatedVisitor =
        clientKey === "ANDROID_VR" ||
        clientKey === "ANDROID_VR_ALT" ||
        clientKey === "VISIONOS";
      if (forceVisitorId || (needsDedicatedVisitor && !visitorDataByClient[clientKey])) {
        await ytInnerTube("visitor_id", {}, clientKey, { gl, hl, skipVisitorData: true }).catch(
          () => null
        );
      }

      let p = await ytInnerTube(
        "player",
        { videoId, contentCheckOk: true, racyCheckOk: true },
        clientKey,
        { gl, hl }
      );
      let status: string = p?.playabilityStatus?.status || "NO_STATUS";

      if (!forceVisitorId && (status === "LOGIN_REQUIRED" || status === "UNPLAYABLE")) {
        const vRes = await ytInnerTube("visitor_id", {}, clientKey, {
          gl,
          hl,
          skipVisitorData: true,
        }).catch(() => null);
        if (vRes?.responseContext?.visitorData) {
          p = await ytInnerTube(
            "player",
            { videoId, contentCheckOk: true, racyCheckOk: true },
            clientKey,
            { gl, hl }
          );
          status = p?.playabilityStatus?.status || "NO_STATUS";
        }
      }

      const parsed = parseClientPlayer(p, clientKey);
      if (
        !parsed ||
        (parsed.combined.length === 0 &&
          parsed.hqList.length === 0 &&
          parsed.audioList.length === 0 &&
          !parsed.hlsManifestUrl)
      ) {
        diag.push(`${tag}:${status}`);
        return null;
      }

      let combinedOk = false;
      let hqTopOk = false;
      let hqLowOk = false;
      let hqAudioOk = true;
      let hlsOk = false;
      const probes: Promise<void>[] = [];

      if (parsed.combined.length > 0) {
        probes.push(
          probeRangeUrl(parsed.combined[0].url).then((ok) => {
            combinedOk = ok;
          })
        );
      }

      const audioProbeUrl =
        parsed.audioList[0]?.url || parsed.hqList[0]?.audioUrl || "";

      if (parsed.hqList.length > 0) {
        probes.push(
          probeRangeUrl(parsed.hqList[0].url).then((ok) => {
            hqTopOk = ok;
          })
        );
        const lowTrack = parsed.hqList.find((f) => f.height > 0 && f.height <= 360);
        if (lowTrack && lowTrack.url !== parsed.hqList[0].url) {
          probes.push(
            probeRangeUrl(lowTrack.url).then((ok) => {
              hqLowOk = ok;
            })
          );
        }
      }

      if (audioProbeUrl) {
        probes.push(
          probeRangeUrl(audioProbeUrl).then((ok) => {
            hqAudioOk = ok;
          })
        );
      } else if (parsed.audioList.length === 0) {
        hqAudioOk = false;
      }

      if (canUseHls && parsed.hlsManifestUrl) {
        probes.push(
          probeHlsManifest(parsed.hlsManifestUrl).then((ok) => {
            hlsOk = ok;
          })
        );
      }

      await Promise.all(probes);

      parsed.status = status;
      parsed.combinedOk = combinedOk;
      parsed.hqTopOk = hqTopOk && hqAudioOk;
      parsed.hqLowOk = (hqTopOk || hqLowOk) && hqAudioOk;
      parsed.hqAudioOk = hqAudioOk;
      parsed.hlsOk = hlsOk;

      const anyHqOk = parsed.hqTopOk || parsed.hqLowOk;
      diag.push(
        `${tag}:${status}` +
          (parsed.combined.length ? `(mux:${combinedOk ? "OK" : "403"})` : "") +
          (parsed.hlsManifestUrl ? `(hls:${hlsOk ? "OK" : "403"})` : "") +
          (parsed.hqList.length ? `(hq:${anyHqOk ? "OK" : hqAudioOk ? "403" : "a403"})` : "")
      );
      return parsed;
    } catch {
      diag.push(`${tag}:ERR`);
      return null;
    }
  }

  const hasVerifiedVideo = () =>
    results.some((r) => r.combinedOk || r.hqTopOk || r.hqLowOk || (canUseHls && r.hlsOk));
  const hasVerifiedAudio = () =>
    results.some((r) => r.hqAudioOk || r.combinedOk || (canUseHls && r.hlsOk));

  // Step 1: Primary PO-token-free client (ANDROID_VR 1.60.19)
  const vrPrimary = await fetchClient("ANDROID_VR", false);
  if (vrPrimary) results.push(vrPrimary);

  // Step 2: Sequential fallback clients only if video or audio not yet verified
  if (!hasVerifiedVideo() || !hasVerifiedAudio()) {
    for (const k of ["ANDROID", "ANDROID_VR_ALT", "IOS", "VISIONOS"]) {
      const r = await fetchClient(k, false);
      if (r) results.push(r);
      if (
        results.some(
          (x) => (x.combinedOk || x.hqTopOk || (canUseHls && x.hlsOk)) && x.hqAudioOk
        )
      ) {
        break;
      }
    }
  }

  // Step 3: Extended fallbacks only if still missing verified playable audio/video
  if (!hasVerifiedVideo() || !hasVerifiedAudio()) {
    for (const k of ["ANDROID_SDKLESS", "IOS_ALT", "TVHTML5"]) {
      const r = await fetchClient(k, false);
      if (r) results.push(r);
      if (hasVerifiedVideo() && hasVerifiedAudio()) break;
    }
  }

  if (results.length === 0) {
    return {
      clientKey: "",
      videoDetails: {},
      combined: [],
      hqList: [],
      audioList: [],
      hlsManifestUrl: "",
      diag: diag.join(" / "),
    };
  }

  let bestDetails: YouTubeVideoDetails = {};
  for (const r of results) {
    if (r.videoDetails && r.videoDetails.title) {
      bestDetails = r.videoDetails;
      break;
    }
  }

  const clientOrder = [
    "ANDROID_VR",
    "ANDROID_VR_ALT",
    "ANDROID",
    "ANDROID_SDKLESS",
    "IOS",
    "IOS_ALT",
    "VISIONOS",
    "TVHTML5",
  ];
  results.sort((a, b) => clientOrder.indexOf(a.clientKey) - clientOrder.indexOf(b.clientKey));

  const verifiedCombined: YouTubeStreamFormat[] = [];
  const unverifiedCombined: YouTubeStreamFormat[] = [];
  for (const r of results) {
    if (r.combinedOk) {
      verifiedCombined.push(...r.combined.map((f) => ({ ...f, verified: true })));
    } else {
      unverifiedCombined.push(...r.combined);
    }
  }

  const verifiedHlsRes = results.find((r) => r.hlsManifestUrl && r.hlsOk);
  const anyHlsRes = results.find((r) => r.hlsManifestUrl);
  const bestHls = verifiedHlsRes?.hlsManifestUrl || anyHlsRes?.hlsManifestUrl || "";

  const verifiedHq: YouTubeStreamFormat[] = [];
  const unverifiedHq: YouTubeStreamFormat[] = [];
  for (const r of results) {
    if (r.hqTopOk) {
      verifiedHq.push(...r.hqList.map((f) => ({ ...f, verified: true })));
    } else if (r.hqLowOk) {
      for (const f of r.hqList) {
        if ((f.height || 0) <= 360) verifiedHq.push({ ...f, verified: true });
        else unverifiedHq.push(f);
      }
    } else {
      unverifiedHq.push(...r.hqList);
    }
  }

  const normalRaw: YouTubeStreamFormat[] = [...verifiedCombined];
  if (canUseHls && bestHls && verifiedHlsRes) {
    const hlsTrack: YouTubeStreamFormat = {
      url: bestHls,
      audioUrl: "",
      label: verifiedCombined.length === 0 ? "自動 (HLS)" : "自動 (HLS高画質)",
      height: 720,
      hasAudio: true,
      codecScore: 4,
      clientKey: verifiedHlsRes.clientKey,
      mimeType: "application/vnd.apple.mpegurl",
      contentLength: 0,
      verified: true,
      isHls: true,
    };
    if (verifiedCombined.length === 0) normalRaw.unshift(hlsTrack);
    else normalRaw.push(hlsTrack);
  }
  const verifiedUpTo720 = verifiedHq.filter((f) => (f.height || 0) <= 720);
  normalRaw.push(...verifiedUpTo720, ...verifiedHq);
  normalRaw.push(...unverifiedCombined);
  if (canUseHls && bestHls && !verifiedHlsRes) {
    normalRaw.push({
      url: bestHls,
      audioUrl: "",
      label: "自動 (HLS)",
      height: 720,
      hasAudio: true,
      codecScore: 4,
      clientKey: anyHlsRes?.clientKey || "IOS",
      mimeType: "application/vnd.apple.mpegurl",
      contentLength: 0,
      isHls: true,
    });
  }
  const unverifiedUpTo720 = unverifiedHq.filter((f) => (f.height || 0) <= 720);
  normalRaw.push(...unverifiedUpTo720, ...unverifiedHq);

  const hqRaw: YouTubeStreamFormat[] = [...verifiedHq];
  if (canUseHls && bestHls && verifiedHlsRes) {
    hqRaw.push({
      url: bestHls,
      audioUrl: "",
      label: "自動 (HLS高画質)",
      height: 1080,
      hasAudio: true,
      codecScore: 4,
      clientKey: verifiedHlsRes.clientKey,
      mimeType: "application/vnd.apple.mpegurl",
      contentLength: 0,
      verified: true,
      isHls: true,
    });
  }
  hqRaw.push(...verifiedCombined, ...unverifiedHq, ...unverifiedCombined);

  const verifiedAudio: YouTubeStreamFormat[] = [];
  const unverifiedAudio: YouTubeStreamFormat[] = [];
  for (const r of results) {
    if (r.hqAudioOk) {
      verifiedAudio.push(...r.audioList.map((f) => ({ ...f, verified: true })));
    } else {
      unverifiedAudio.push(...r.audioList);
    }
  }

  const verifiedMuxAsAudio: YouTubeStreamFormat[] = verifiedCombined.map((f) => ({
    ...f,
    audioUrl: "",
    label: `標準音声 (${f.label} MP4)`,
    isAudioOnly: true,
  }));
  const unverifiedMuxAsAudio: YouTubeStreamFormat[] = unverifiedCombined.map((f) => ({
    ...f,
    audioUrl: "",
    label: `標準音声 (${f.label} MP4)`,
    isAudioOnly: true,
  }));
  const verifiedHlsAudio: YouTubeStreamFormat[] =
    canUseHls && bestHls && verifiedHlsRes
      ? [
          {
            url: bestHls,
            audioUrl: "",
            label: "自動音声 (HLS)",
            height: 0,
            hasAudio: true,
            codecScore: 4,
            isAudioOnly: true,
            clientKey: verifiedHlsRes.clientKey,
            mimeType: "application/vnd.apple.mpegurl",
            contentLength: 0,
            verified: true,
            isHls: true,
          },
        ]
      : [];
  const unverifiedHlsAudio: YouTubeStreamFormat[] =
    canUseHls && bestHls && !verifiedHlsRes
      ? [
          {
            url: bestHls,
            audioUrl: "",
            label: "自動音声 (HLS)",
            height: 0,
            hasAudio: true,
            codecScore: 4,
            isAudioOnly: true,
            clientKey: anyHlsRes?.clientKey || "IOS",
            mimeType: "application/vnd.apple.mpegurl",
            contentLength: 0,
            isHls: true,
          },
        ]
      : [];

  return {
    clientKey:
      (
        results.find((r) => r.combinedOk || r.hqTopOk || r.hqLowOk || r.hqAudioOk || r.hlsOk) ||
        results[0]
      ).clientKey || "ANDROID_VR",
    videoDetails: bestDetails,
    combined: dedupeFormats(normalRaw),
    hqList: dedupeFormats(hqRaw),
    audioList: dedupeFormats([
      ...verifiedAudio,
      ...verifiedMuxAsAudio,
      ...verifiedHlsAudio,
      ...unverifiedAudio,
      ...unverifiedMuxAsAudio,
      ...unverifiedHlsAudio,
    ]),
    hlsManifestUrl: bestHls,
    diag: diag.join(" / "),
  };
}
