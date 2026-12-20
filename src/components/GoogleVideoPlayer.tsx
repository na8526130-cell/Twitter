import React, { useEffect, useRef, useState, useCallback } from "react";
import Hls from "hls.js";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Download,
  ExternalLink,
  X,
  Sliders,
  Tv,
  Check,
  Video as VideoIcon,
  AlertTriangle,
  RefreshCw,
  Headphones,
  GraduationCap,
} from "lucide-react";
import { VideoPlayerTarget } from "../types";
import {
  extractYouTubeId,
  fetchYouTubePosterBase64,
  resolveYouTubeStreams,
  supportsNativeHls,
  type ResolvedYouTubeStreams,
  type YouTubeStreamFormat,
} from "../utils/youtubeStream";

interface GoogleVideoPlayerProps {
  video: VideoPlayerTarget;
  onClose: () => void;
}

type YouTubePlayMode = "normal" | "hq" | "audio";

const SPREADSHEET_ID = "1dily2wiik92TAyK3zyIsu8TDuyYNoF20IM1iMk_X-pg";
const DEFAULT_EDU_PARAM =
  "?autoplay=1&mute=0&controls=1&start=0&origin=https%3A%2F%2Fcreate.kahoot.it&playsinline=1&showinfo=0&rel=0&iv_load_policy=3&modestbranding=1&fs=1&cc_load_policy=0&enablejsapi=1";

function safeSetMediaTime(el: HTMLMediaElement | null, time: number) {
  if (!el || !(time > 0.5)) return;
  const apply = () => {
    try {
      el.currentTime = time;
    } catch {
      // ignore seek failure before metadata
    }
  };
  if (el.readyState >= 1) apply();
  else el.addEventListener("loadedmetadata", apply, { once: true });
}

export const GoogleVideoPlayer: React.FC<GoogleVideoPlayerProps> = ({ video, onClose }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ytSyncAudioRef = useRef<HTMLAudioElement | null>(null);
  const ytAudioOnlyRef = useRef<HTMLAudioElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  const [currentVideo, setCurrentVideo] = useState<VideoPlayerTarget>(video);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedPercent, setBufferedPercent] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [qualityLevels, setQualityLevels] = useState<{ height: number; index: number }[]>([]);
  const [currentQuality, setCurrentQuality] = useState<number>(-1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverX, setHoverX] = useState<number>(0);
  const [isHoveringBar, setIsHoveringBar] = useState(false);
  const [isLoadingStream, setIsLoadingStream] = useState(true);
  const [hasError, setHasError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [autoplayMutedNotice, setAutoplayMutedNotice] = useState(false);

  // YouTube direct InnerTube stream state
  const [ytStreamInfo, setYtStreamInfo] = useState<ResolvedYouTubeStreams | null>(null);
  const [ytMode, setYtMode] = useState<YouTubePlayMode>("normal");
  const [ytFormatIdx, setYtFormatIdx] = useState(0);
  const [ytReloadTick, setYtReloadTick] = useState(0);
  const [ytResolving, setYtResolving] = useState(false);
  const [ytPoster, setYtPoster] = useState<string>(video.poster || "");
  const [ytTriedHlsFallback, setYtTriedHlsFallback] = useState(false);
  const [ytUseEduFallback, setYtUseEduFallback] = useState(false);

  // Lazy YouTube Education fallback parameter state
  const [educationParam, setEducationParam] = useState<string>(DEFAULT_EDU_PARAM);
  const [isFetchingEduParam, setIsFetchingEduParam] = useState(false);

  const hlsRef = useRef<Hls | null>(null);
  const controlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ytResumeTimeRef = useRef<number>(-1);
  const ytActiveAudioUrlRef = useRef<string>("");

  const isYouTube =
    currentVideo.videoType === "youtube" ||
    currentVideo.url.includes("youtube.com") ||
    currentVideo.url.includes("youtu.be") ||
    currentVideo.url.includes("youtubeeducation.com") ||
    Boolean(currentVideo.youtubeId);

  const resolvedYtId = currentVideo.youtubeId || extractYouTubeId(currentVideo.url);

  const ytActiveList: YouTubeStreamFormat[] = ytStreamInfo
    ? ytMode === "normal"
      ? ytStreamInfo.combined
      : ytMode === "hq"
        ? ytStreamInfo.hqList
        : ytStreamInfo.audioList
    : [];

  const ytActiveFormat: YouTubeStreamFormat | null =
    ytActiveList[ytFormatIdx] || ytActiveList[0] || null;

  // Lazy fetch YouTube Education parameters only if user chooses fallback embed
  const fetchEducationParam = useCallback(async () => {
    setIsFetchingEduParam(true);
    try {
      const res = await fetch("/api/education-param");
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.param) {
          setEducationParam(json.param);
          setIsFetchingEduParam(false);
          return json.param;
        }
      }
    } catch {
      // ignore and fall back
    }

    try {
      const gvizUrl = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:json`;
      const res = await fetch(gvizUrl);
      if (res.ok) {
        const text = await res.text();
        const jsonStr = text.substring(text.indexOf("{"), text.lastIndexOf("}") + 1);
        const data = JSON.parse(jsonStr);
        let val = data.table?.rows?.[0]?.c?.[0]?.v;
        if (val && typeof val === "string") {
          val = val.replace(/&amp;/g, "&").trim();
          if (!val.startsWith("?")) val = "?" + val;
          setEducationParam(val);
          setIsFetchingEduParam(false);
          return val;
        }
      }
    } catch {
      // ignore
    }

    setIsFetchingEduParam(false);
    return DEFAULT_EDU_PARAM;
  }, []);

  const formatTime = (secs: number) => {
    if (isNaN(secs) || secs <= 0) return "00:00";
    const mins = Math.floor(secs / 60);
    const remSecs = Math.floor(secs % 60);
    return `${mins < 10 ? "0" : ""}${mins}:${remSecs < 10 ? "0" : ""}${remSecs}`;
  };

  // Resolve initial video info (tweetId -> X stream / YouTube ID)
  useEffect(() => {
    let isCancelled = false;
    setYtUseEduFallback(false);
    setYtStreamInfo(null);
    setYtFormatIdx(0);
    setYtTriedHlsFallback(false);
    setYtPoster(video.poster || "");
    ytResumeTimeRef.current = -1;

    const resolveStream = async () => {
      const ytId = video.youtubeId || extractYouTubeId(video.url);
      if (ytId) {
        setCurrentVideo({
          ...video,
          videoType: "youtube",
          youtubeId: ytId,
        });
        return;
      }

      const isDirectMediaUrl =
        Boolean(video.url) &&
        (video.url.includes(".m3u8") ||
          video.url.includes(".mp4") ||
          video.url.includes("video.twimg.com"));

      if (isDirectMediaUrl) {
        const inferredType = video.url.includes(".m3u8") ? "hls" : "mp4";
        const proxied =
          video.streamUrl || `/api/proxy/stream?url=${encodeURIComponent(video.url)}`;
        setCurrentVideo({
          ...video,
          videoType: video.videoType || inferredType,
          streamUrl: proxied,
        });
        return;
      }

      if (video.tweetId || video.url) {
        setIsLoadingStream(true);
        setHasError(null);
        try {
          const res = await fetch(
            `/api/realtime/video-info?id=${encodeURIComponent(
              video.tweetId || ""
            )}&url=${encodeURIComponent(video.url || "")}`
          );
          const json = await res.json();
          if (!isCancelled && json.success) {
            if (json.poster) setYtPoster(json.poster);
            setCurrentVideo({
              url: json.videoUrl || video.url,
              streamUrl: json.streamUrl,
              title: json.title || video.title,
              authorName: json.authorName || video.authorName,
              authorHandle: json.authorHandle || video.authorHandle,
              poster: json.poster || video.poster,
              tweetId: json.tweetId || video.tweetId,
              tweetUrl: json.tweetUrl || video.tweetUrl,
              videoType: json.videoType || "embed",
              youtubeId: json.youtubeId,
            });
          }
        } catch (err) {
          console.error("Failed to resolve video stream:", err);
          if (!isCancelled) {
            setIsLoadingStream(false);
            setHasError("動画ストリームの取得に失敗しました");
          }
        }
      }
    };

    resolveStream();
    return () => {
      isCancelled = true;
    };
  }, [video]);

  // Resolve YouTube direct streams via Origin: null sandboxed iframe InnerTube bridge
  useEffect(() => {
    if (!isYouTube || !resolvedYtId || ytUseEduFallback) return;
    let cancelled = false;

    const run = async () => {
      setYtResolving(true);
      setIsLoadingStream(true);
      setHasError(null);
      setYtTriedHlsFallback(false);
      setQualityLevels([]);

      // Fetch base64 poster in parallel if not already a data URL
      if (!ytPoster || !ytPoster.startsWith("data:image/")) {
        fetchYouTubePosterBase64(resolvedYtId).then((dataUrl) => {
          if (!cancelled && dataUrl) {
            setYtPoster(dataUrl);
          }
        });
      }

      try {
        const info = await resolveYouTubeStreams(resolvedYtId, {
          gl: "JP",
          hl: "ja",
          hlsSupported: Hls.isSupported(),
        });
        if (cancelled) return;

        setYtStreamInfo(info);
        setYtResolving(false);

        if (info.videoDetails?.title || info.videoDetails?.author) {
          setCurrentVideo((prev) => ({
            ...prev,
            title:
              prev.title && prev.title !== "YouTube 動画"
                ? prev.title
                : info.videoDetails.title || prev.title,
            authorName: prev.authorName || info.videoDetails.author || prev.authorName,
          }));
        }

        const canNormal = info.combined.length > 0;
        const canHq = info.hqList.length > 0;
        const canAudio = info.audioList.length > 0;

        if (canNormal) {
          setYtMode("normal");
          setYtFormatIdx(0);
        } else if (canHq) {
          setYtMode("hq");
          setYtFormatIdx(0);
        } else if (canAudio) {
          setYtMode("audio");
          setYtFormatIdx(0);
        } else {
          setIsLoadingStream(false);
          setHasError(
            `ストリームを取得できませんでした。再取得または埋め込み再生をお試しください。${
              info.diag ? ` [${info.diag}]` : ""
            }`
          );
        }
      } catch (err) {
        if (cancelled) return;
        setYtResolving(false);
        setIsLoadingStream(false);
        setHasError(
          err instanceof Error
            ? `YouTubeストリームの取得に失敗しました (${err.message})`
            : "YouTubeストリームの取得に失敗しました"
        );
      }
    };

    run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isYouTube, resolvedYtId, ytReloadTick, ytUseEduFallback]);

  const destroyHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
  }, []);

  const attemptVideoAutoplay = useCallback((videoEl: HTMLVideoElement, audioEl?: HTMLAudioElement | null) => {
    videoEl
      .play()
      .then(() => {
        setIsPlaying(true);
        if (audioEl && ytActiveAudioUrlRef.current) {
          if (Math.abs(audioEl.currentTime - videoEl.currentTime) > 0.25) {
            try {
              audioEl.currentTime = videoEl.currentTime;
            } catch {
              // ignore
            }
          }
          audioEl.volume = videoEl.volume;
          audioEl.muted = videoEl.muted;
          audioEl.playbackRate = videoEl.playbackRate;
          audioEl.play().catch(() => {});
        }
      })
      .catch((err) => {
        if (err?.name === "NotAllowedError") {
          videoEl.muted = true;
          setIsMuted(true);
          setAutoplayMutedNotice(true);
          if (audioEl && ytActiveAudioUrlRef.current) {
            audioEl.muted = true;
          }
          videoEl
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => setIsPlaying(false));
        } else {
          setIsPlaying(false);
        }
      });
  }, []);

  const tryNextYouTubeTrack = useCallback(() => {
    if (!ytStreamInfo) return;
    if (ytMode === "audio") {
      if (ytFormatIdx + 1 < ytStreamInfo.audioList.length) {
        ytResumeTimeRef.current = ytAudioOnlyRef.current?.currentTime || -1;
        setYtFormatIdx((prev) => prev + 1);
      } else {
        setIsLoadingStream(false);
        setHasError(
          `音声ストリームの読み込みに失敗しました。再取得をお試しください。${
            ytStreamInfo.diag ? ` [${ytStreamInfo.diag}]` : ""
          }`
        );
      }
      return;
    }

    const activeList = ytMode === "normal" ? ytStreamInfo.combined : ytStreamInfo.hqList;
    if (ytFormatIdx + 1 < activeList.length) {
      ytResumeTimeRef.current = videoRef.current?.currentTime || -1;
      setYtFormatIdx((prev) => prev + 1);
      return;
    }

    if (
      !ytTriedHlsFallback &&
      ytStreamInfo.hlsManifestUrl &&
      (supportsNativeHls() || Hls.isSupported())
    ) {
      setYtTriedHlsFallback(true);
      const videoEl = videoRef.current;
      if (videoEl) {
        ytActiveAudioUrlRef.current = "";
        destroyHls();
        if (supportsNativeHls()) {
          videoEl.src = ytStreamInfo.hlsManifestUrl;
          videoEl.load();
          attemptVideoAutoplay(videoEl, null);
        } else if (Hls.isSupported()) {
          const hls = new Hls({ enableWorker: true, lowLatencyMode: true });
          hlsRef.current = hls;
          hls.loadSource(ytStreamInfo.hlsManifestUrl);
          hls.attachMedia(videoEl);
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            setIsLoadingStream(false);
            attemptVideoAutoplay(videoEl, null);
          });
        }
        return;
      }
    }

    setIsLoadingStream(false);
    setHasError(
      `ストリームの読み込みに失敗しました。再取得または埋め込み再生をお試しください。${
        ytStreamInfo.diag ? ` [${ytStreamInfo.diag}]` : ""
      }`
    );
  }, [ytStreamInfo, ytMode, ytFormatIdx, ytTriedHlsFallback, destroyHls, attemptVideoAutoplay]);

  // Play active YouTube direct stream format
  useEffect(() => {
    if (!isYouTube || ytUseEduFallback || !ytActiveFormat) return;

    const resumeTime = ytResumeTimeRef.current;
    ytResumeTimeRef.current = -1;

    destroyHls();
    setHasError(null);
    setIsLoadingStream(true);

    if (ytMode === "audio") {
      ytActiveAudioUrlRef.current = "";
      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.removeAttribute("src");
        videoRef.current.load();
      }
      if (ytSyncAudioRef.current) {
        ytSyncAudioRef.current.pause();
        ytSyncAudioRef.current.removeAttribute("src");
      }

      const audioOnlyEl = ytAudioOnlyRef.current;
      if (!audioOnlyEl) return;

      const isM3u8 = Boolean(ytActiveFormat.isHls || ytActiveFormat.url.includes(".m3u8"));
      if (isM3u8 && !supportsNativeHls() && Hls.isSupported()) {
        const hls = new Hls({ enableWorker: true });
        hlsRef.current = hls;
        hls.loadSource(ytActiveFormat.url);
        hls.attachMedia(audioOnlyEl);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          setIsLoadingStream(false);
          safeSetMediaTime(audioOnlyEl, resumeTime);
          audioOnlyEl.play().catch(() => {});
        });
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) {
            destroyHls();
            tryNextYouTubeTrack();
          }
        });
        return () => destroyHls();
      }

      audioOnlyEl.src = ytActiveFormat.url;
      safeSetMediaTime(audioOnlyEl, resumeTime);
      const onCanPlay = () => {
        setIsLoadingStream(false);
        audioOnlyEl.play().catch(() => {});
      };
      const onErr = () => tryNextYouTubeTrack();

      audioOnlyEl.addEventListener("loadedmetadata", onCanPlay, { once: true });
      audioOnlyEl.addEventListener("error", onErr);
      return () => {
        audioOnlyEl.removeEventListener("loadedmetadata", onCanPlay);
        audioOnlyEl.removeEventListener("error", onErr);
      };
    }

    // Video mode ("normal" | "hq")
    if (ytAudioOnlyRef.current) {
      ytAudioOnlyRef.current.pause();
      ytAudioOnlyRef.current.removeAttribute("src");
    }

    const videoEl = videoRef.current;
    const syncAudioEl = ytSyncAudioRef.current;
    if (!videoEl) return;

    const audioUrl = ytActiveFormat.audioUrl || "";
    ytActiveAudioUrlRef.current = audioUrl;

    if (syncAudioEl) {
      if (audioUrl) {
        syncAudioEl.src = audioUrl;
        syncAudioEl.volume = videoEl.volume;
        syncAudioEl.muted = videoEl.muted;
        syncAudioEl.playbackRate = videoEl.playbackRate;
        safeSetMediaTime(syncAudioEl, resumeTime);
      } else {
        syncAudioEl.pause();
        syncAudioEl.removeAttribute("src");
      }
    }

    const isM3u8 = Boolean(ytActiveFormat.isHls || ytActiveFormat.url.includes(".m3u8"));
    if (isM3u8 && !supportsNativeHls() && Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true, lowLatencyMode: true, backBufferLength: 90 });
      hlsRef.current = hls;
      hls.loadSource(ytActiveFormat.url);
      hls.attachMedia(videoEl);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setIsLoadingStream(false);
        safeSetMediaTime(videoEl, resumeTime);
        attemptVideoAutoplay(videoEl, syncAudioEl);
      });
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            destroyHls();
            tryNextYouTubeTrack();
          }
        }
      });
      return () => destroyHls();
    }

    videoEl.src = ytActiveFormat.url;
    safeSetMediaTime(videoEl, resumeTime);

    const onLoaded = () => {
      setIsLoadingStream(false);
      attemptVideoAutoplay(videoEl, syncAudioEl);
    };
    const onErr = () => tryNextYouTubeTrack();
    const onAudioErr = () => {
      if (ytActiveAudioUrlRef.current) {
        tryNextYouTubeTrack();
      }
    };

    videoEl.addEventListener("loadedmetadata", onLoaded, { once: true });
    videoEl.addEventListener("error", onErr);
    if (syncAudioEl) {
      syncAudioEl.addEventListener("error", onAudioErr);
    }

    return () => {
      videoEl.removeEventListener("loadedmetadata", onLoaded);
      videoEl.removeEventListener("error", onErr);
      if (syncAudioEl) {
        syncAudioEl.removeEventListener("error", onAudioErr);
      }
    };
  }, [
    isYouTube,
    ytUseEduFallback,
    ytMode,
    ytFormatIdx,
    ytActiveFormat,
    destroyHls,
    attemptVideoAutoplay,
    tryNextYouTubeTrack,
  ]);

  // Keep YouTube adaptive video + hidden audio in sync on media events
  useEffect(() => {
    if (!isYouTube || ytUseEduFallback || ytMode === "audio") return;
    const videoEl = videoRef.current;
    const audioEl = ytSyncAudioRef.current;
    if (!videoEl || !audioEl) return;

    const onPlay = () => {
      if (ytActiveAudioUrlRef.current && audioEl.src) {
        if (Math.abs(audioEl.currentTime - videoEl.currentTime) > 0.2) {
          try {
            audioEl.currentTime = videoEl.currentTime;
          } catch {
            // ignore
          }
        }
        audioEl.play().catch(() => {});
      }
    };
    const onPause = () => {
      if (ytActiveAudioUrlRef.current) audioEl.pause();
    };
    const onSeeking = () => {
      if (ytActiveAudioUrlRef.current && audioEl.src) {
        try {
          audioEl.currentTime = videoEl.currentTime;
        } catch {
          // ignore
        }
      }
    };
    const onRateChange = () => {
      if (ytActiveAudioUrlRef.current) audioEl.playbackRate = videoEl.playbackRate;
    };
    const onVolumeChange = () => {
      if (ytActiveAudioUrlRef.current) {
        audioEl.volume = videoEl.volume;
        audioEl.muted = videoEl.muted;
      }
    };

    videoEl.addEventListener("play", onPlay);
    videoEl.addEventListener("pause", onPause);
    videoEl.addEventListener("seeking", onSeeking);
    videoEl.addEventListener("ratechange", onRateChange);
    videoEl.addEventListener("volumechange", onVolumeChange);

    return () => {
      videoEl.removeEventListener("play", onPlay);
      videoEl.removeEventListener("pause", onPause);
      videoEl.removeEventListener("seeking", onSeeking);
      videoEl.removeEventListener("ratechange", onRateChange);
      videoEl.removeEventListener("volumechange", onVolumeChange);
    };
  }, [isYouTube, ytUseEduFallback, ytMode]);

  // X Video playback initialization (HLS / MP4 via /api/proxy/stream)
  useEffect(() => {
    const videoEl = videoRef.current;
    if (isYouTube) return;
    if (!videoEl || !currentVideo.url) return;

    const isDirectPlayable =
      currentVideo.url.includes(".m3u8") ||
      currentVideo.url.includes(".mp4") ||
      currentVideo.url.includes("video.twimg.com");

    if (!isDirectPlayable) {
      if (currentVideo.videoType === "embed") {
        setIsLoadingStream(false);
      }
      return;
    }

    const playbackUrl =
      currentVideo.streamUrl ||
      (currentVideo.url.startsWith("https://")
        ? `/api/proxy/stream?url=${encodeURIComponent(currentVideo.url)}`
        : currentVideo.url);

    setIsLoadingStream(true);
    setHasError(null);

    const isM3u8 = currentVideo.url.includes(".m3u8") || currentVideo.videoType === "hls";

    if (isM3u8 && Hls.isSupported()) {
      destroyHls();
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 90,
      });
      hlsRef.current = hls;

      let usedDirectFallback = false;
      hls.loadSource(playbackUrl);
      hls.attachMedia(videoEl);

      hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
        setIsLoadingStream(false);
        const levels = data.levels.map((lvl, index) => ({
          height: lvl.height,
          index,
        }));
        setQualityLevels(levels);
        attemptVideoAutoplay(videoEl, null);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
        setCurrentQuality(data.level);
      });

      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) {
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              if (!usedDirectFallback && playbackUrl !== currentVideo.url) {
                usedDirectFallback = true;
                hls.loadSource(currentVideo.url);
                hls.startLoad();
              } else {
                hls.startLoad();
              }
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              hls.recoverMediaError();
              break;
            default:
              hls.destroy();
              setIsLoadingStream(false);
              setHasError("動画ストリームの読み込みに失敗しました");
              break;
          }
        }
      });
    } else {
      let triedDirect = false;
      videoEl.src = playbackUrl;
      const onLoaded = () => {
        setIsLoadingStream(false);
        attemptVideoAutoplay(videoEl, null);
      };
      const onError = () => {
        if (!triedDirect && playbackUrl !== currentVideo.url) {
          triedDirect = true;
          videoEl.src = currentVideo.url;
          videoEl.load();
          return;
        }
        setIsLoadingStream(false);
        setHasError("動画ストリームの読み込みに失敗しました");
      };

      videoEl.addEventListener("loadedmetadata", onLoaded);
      videoEl.addEventListener("error", onError);

      return () => {
        videoEl.removeEventListener("loadedmetadata", onLoaded);
        videoEl.removeEventListener("error", onError);
      };
    }

    return () => {
      destroyHls();
    };
  }, [
    isYouTube,
    currentVideo.url,
    currentVideo.streamUrl,
    currentVideo.videoType,
    destroyHls,
    attemptVideoAutoplay,
  ]);

  // Set referrerpolicy="no-referrer" on media elements for direct YouTube playback
  useEffect(() => {
    if (ytSyncAudioRef.current) {
      ytSyncAudioRef.current.setAttribute("referrerpolicy", "no-referrer");
    }
    if (ytAudioOnlyRef.current) {
      ytAudioOnlyRef.current.setAttribute("referrerpolicy", "no-referrer");
    }
    if (videoRef.current) {
      if (isYouTube) {
        videoRef.current.setAttribute("referrerpolicy", "no-referrer");
      } else {
        videoRef.current.removeAttribute("referrerpolicy");
      }
    }
  }, [isYouTube, ytMode, ytUseEduFallback]);

  // Cleanup HLS on unmount
  useEffect(() => {
    return () => {
      destroyHls();
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    };
  }, [destroyHls]);

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    setCurrentTime(el.currentTime);
    setDuration(el.duration || 0);

    if (el.buffered.length > 0 && el.duration > 0) {
      const bufferedEnd = el.buffered.end(el.buffered.length - 1);
      setBufferedPercent((bufferedEnd / el.duration) * 100);
    }
  };

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().then(() => setIsPlaying(true)).catch(console.error);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }, []);

  const toggleMute = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setIsMuted(el.muted);
    setAutoplayMutedNotice(false);
  }, []);

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVol = parseFloat(e.target.value);
    const el = videoRef.current;
    if (!el) return;
    el.volume = newVol;
    setVolume(newVol);
    if (newVol > 0 && isMuted) {
      el.muted = false;
      setIsMuted(false);
    }
    setAutoplayMutedNotice(false);
  };

  const handleSpeedChange = (speed: number) => {
    const el = videoRef.current;
    if (!el) return;
    el.playbackRate = speed;
    setPlaybackRate(speed);
    setShowSpeedMenu(false);
  };

  const handleQualityChange = (levelIdx: number) => {
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIdx;
      setCurrentQuality(levelIdx);
    }
    setShowQualityMenu(false);
  };

  const toggleFullscreen = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    if (!document.fullscreenElement) {
      container.requestFullscreen().then(() => setIsFullscreen(true)).catch(console.error);
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(console.error);
    }
  }, []);

  const togglePiP = async () => {
    const el = videoRef.current;
    if (!el) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await el.requestPictureInPicture();
      }
    } catch (err) {
      console.error("PiP failed:", err);
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const bar = progressBarRef.current;
    const el = videoRef.current;
    if (!bar || !el || !duration) return;

    const rect = bar.getBoundingClientRect();
    const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    el.currentTime = pos * duration;
    setCurrentTime(pos * duration);
  };

  const handleMouseMoveProgress = (e: React.MouseEvent<HTMLDivElement>) => {
    const bar = progressBarRef.current;
    if (!bar || !duration) return;
    const rect = bar.getBoundingClientRect();
    const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverTime(pos * duration);
    setHoverX(e.clientX - rect.left);
  };

  const handleActivity = useCallback(() => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);

    if (isPlaying) {
      controlsTimeoutRef.current = setTimeout(() => {
        setShowControls(false);
      }, 3000);
    }
  }, [isPlaying]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName)) return;

      if (e.key === "Escape") {
        if (isFullscreen) {
          document.exitFullscreen();
        } else {
          onClose();
        }
      } else if (ytUseEduFallback || (isYouTube && ytMode === "audio")) {
        return;
      } else if (e.key === " " || e.key === "k") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "f") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === "m") {
        e.preventDefault();
        toggleMute();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (videoRef.current) {
          videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 5);
        }
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (videoRef.current) {
          videoRef.current.currentTime = Math.min(duration, videoRef.current.currentTime + 5);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [togglePlay, toggleFullscreen, toggleMute, isFullscreen, onClose, duration, ytUseEduFallback, isYouTube, ytMode]);

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const filename = `x-video-${currentVideo.tweetId || Date.now()}.mp4`;
      const downloadUrl = `/api/proxy/download?url=${encodeURIComponent(
        currentVideo.url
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
      setTimeout(() => setIsDownloading(false), 2000);
    }
  };

  const handleYtModeSwitch = (nextMode: YouTubePlayMode) => {
    if (!ytStreamInfo) return;
    const list =
      nextMode === "normal"
        ? ytStreamInfo.combined
        : nextMode === "hq"
          ? ytStreamInfo.hqList
          : ytStreamInfo.audioList;
    if (list.length === 0) return;

    const currentPos =
      ytMode === "audio"
        ? ytAudioOnlyRef.current?.currentTime || 0
        : videoRef.current?.currentTime || 0;
    ytResumeTimeRef.current = currentPos;
    setYtUseEduFallback(false);
    setYtTriedHlsFallback(false);
    setYtMode(nextMode);
    setYtFormatIdx(0);
    setHasError(null);
  };

  const handleYtQualitySelect = (idx: number) => {
    const currentPos =
      ytMode === "audio"
        ? ytAudioOnlyRef.current?.currentTime || 0
        : videoRef.current?.currentTime || 0;
    ytResumeTimeRef.current = currentPos;
    setYtFormatIdx(idx);
    setHasError(null);
  };

  const handleYtReload = () => {
    setYtUseEduFallback(false);
    setHasError(null);
    setYtReloadTick((t) => t + 1);
  };

  const handleOpenEduFallback = () => {
    destroyHls();
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.removeAttribute("src");
    }
    if (ytSyncAudioRef.current) {
      ytSyncAudioRef.current.pause();
      ytSyncAudioRef.current.removeAttribute("src");
    }
    if (ytAudioOnlyRef.current) {
      ytAudioOnlyRef.current.pause();
      ytAudioOnlyRef.current.removeAttribute("src");
    }
    setYtUseEduFallback(true);
    setHasError(null);
    setIsLoadingStream(false);
    fetchEducationParam();
  };

  const currentPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  const youtubeEducationEmbedUrl = resolvedYtId
    ? `https://www.youtubeeducation.com/embed/${resolvedYtId}${educationParam}`
    : currentVideo.url;

  const isEmbedFallback =
    currentVideo.videoType === "embed" &&
    !currentVideo.url.includes(".m3u8") &&
    !currentVideo.url.includes(".mp4") &&
    !isYouTube;

  const showCustomBottomBar =
    !isEmbedFallback && !ytUseEduFallback && !(isYouTube && ytMode === "audio");

  const effectivePoster = isYouTube ? ytPoster || currentVideo.poster : currentVideo.poster;

  return (
    <div
      id="google-video-player-backdrop"
      className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        id="google-video-player-container"
        onClick={(e) => e.stopPropagation()}
        onMouseMove={handleActivity}
        onMouseLeave={() => isPlaying && setShowControls(false)}
        className="relative w-full max-w-4xl bg-black rounded-2xl overflow-hidden border border-slate-800 shadow-2xl flex flex-col group select-none"
      >
        {/* Top Header bar */}
        <div
          className={`absolute top-0 left-0 right-0 z-30 p-3 sm:p-4 bg-gradient-to-b from-black/90 via-black/60 to-transparent flex items-center justify-between gap-3 transition-opacity duration-200 ${
            showControls || (isYouTube && (ytMode === "audio" || ytUseEduFallback))
              ? "opacity-100"
              : "opacity-0 pointer-events-none"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-rose-600 text-white font-semibold text-xs shrink-0 whitespace-nowrap">
              {ytUseEduFallback ? (
                <GraduationCap className="w-3.5 h-3.5" />
              ) : isYouTube && ytMode === "audio" ? (
                <Headphones className="w-3.5 h-3.5" />
              ) : (
                <VideoIcon className="w-3.5 h-3.5" />
              )}
              <span>
                {ytUseEduFallback
                  ? "YouTube 埋め込み"
                  : isYouTube
                    ? ytMode === "hq"
                      ? "高画質ストリーム"
                      : ytMode === "audio"
                        ? "音声ストリーム"
                        : "YouTube ストリーム"
                    : "ストリーム再生"}
              </span>
            </span>

            <div className="min-w-0">
              <h3 className="text-white font-semibold text-xs sm:text-sm truncate">
                {currentVideo.title || (isYouTube ? "YouTube 動画" : "X 動画")}
              </h3>
              {currentVideo.authorName && (
                <p className="text-xs text-slate-300 truncate">
                  {currentVideo.authorName}
                  {currentVideo.authorHandle ? ` · @${currentVideo.authorHandle}` : ""}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isYouTube && !isEmbedFallback && (
              <button
                id="gplayer-download-btn"
                onClick={handleDownload}
                disabled={isDownloading}
                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-all shadow-md shadow-red-600/20 active:scale-95"
                title="動画をダウンロード"
              >
                <Download className={`w-3.5 h-3.5 ${isDownloading ? "animate-bounce" : ""}`} />
                <span className="hidden sm:inline">
                  {isDownloading ? "保存中..." : "保存・DL"}
                </span>
              </button>
            )}

            {isYouTube && resolvedYtId ? (
              <a
                href={`https://www.youtube.com/watch?v=${resolvedYtId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors"
                title="YouTube公式で開く"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            ) : currentVideo.tweetUrl ? (
              <a
                href={currentVideo.tweetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors"
                title="Xでポストを開く"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            ) : null}

            <button
              id="gplayer-close-btn"
              onClick={onClose}
              className="p-2 rounded-lg bg-zinc-800/80 hover:bg-red-600 text-zinc-300 hover:text-white transition-colors"
              title="閉じる (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Player Stage */}
        <div className="relative w-full aspect-video bg-black flex items-center justify-center overflow-hidden">
          {/* Hidden synced audio element for YouTube adaptive HQ tracks */}
          <audio ref={ytSyncAudioRef} className="hidden" />

          {isYouTube && ytUseEduFallback ? (
            <div className="relative w-full h-full bg-black">
              <iframe
                src={youtubeEducationEmbedUrl}
                title={currentVideo.title || "YouTube Player"}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="w-full h-full border-0"
              />
            </div>
          ) : isEmbedFallback ? (
            <div className="relative w-full h-full flex flex-col items-center justify-center p-6 text-center bg-zinc-950/80">
              {effectivePoster && (
                <img
                  src={effectivePoster}
                  alt="Video thumbnail"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-25 filter blur-sm"
                />
              )}
              <div className="relative z-10 max-w-md p-6 rounded-2xl bg-black/80 border border-zinc-800 shadow-2xl space-y-4">
                <div className="w-12 h-12 rounded-full bg-red-600/20 text-red-400 border border-red-600/40 flex items-center justify-center mx-auto">
                  <VideoIcon className="w-6 h-6 text-red-500" />
                </div>
                <div>
                  <h4 className="text-white font-bold text-sm sm:text-base">
                    {currentVideo.authorName
                      ? `${currentVideo.authorName} の動画ポスト`
                      : "𝕏 動画ポスト"}
                  </h4>
                  <p className="text-xs text-zinc-400 mt-1 line-clamp-2">
                    {currentVideo.title}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 justify-center pt-2">
                  <a
                    href={
                      currentVideo.tweetUrl ||
                      (currentVideo.tweetId
                        ? `https://x.com/i/status/${currentVideo.tweetId}`
                        : currentVideo.url)
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-red-600/40 transition-all active:scale-95"
                  >
                    <span>𝕏 で動画を見る</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>
            </div>
          ) : isYouTube && ytMode === "audio" ? (
            /* YouTube Audio-Only Stream Stage */
            <div className="relative w-full h-full flex flex-col items-center justify-center gap-4 p-6 bg-slate-950">
              {effectivePoster && (
                <img
                  src={effectivePoster}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-20 blur-xl scale-110 pointer-events-none"
                />
              )}
              <div className="relative z-10 flex flex-col items-center gap-3 w-full max-w-md text-center">
                {effectivePoster ? (
                  <img
                    src={effectivePoster}
                    alt={currentVideo.title || "YouTube thumbnail"}
                    referrerPolicy="no-referrer"
                    className="w-48 sm:w-56 aspect-video object-cover rounded-xl border border-white/15 shadow-2xl"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-2xl bg-rose-600/20 border border-rose-500/40 flex items-center justify-center">
                    <Headphones className="w-10 h-10 text-rose-400" />
                  </div>
                )}
                <div className="space-y-0.5 max-w-full px-2">
                  <p className="text-sm font-semibold text-white truncate">
                    {currentVideo.title || "YouTube 音声ストリーム"}
                  </p>
                  <p className="text-xs text-slate-300">
                    {ytActiveFormat?.label || "音声トラック"}
                    {ytActiveFormat?.clientKey ? ` · ${ytActiveFormat.clientKey}` : ""}
                  </p>
                </div>
                <audio
                  ref={ytAudioOnlyRef}
                  controls
                  playsInline
                  className="w-full mt-1"
                />
              </div>

              {isLoadingStream && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 gap-3 z-20">
                  <div className="w-10 h-10 border-4 border-rose-600/20 border-t-rose-600 rounded-full animate-spin" />
                  <span className="text-xs font-semibold text-zinc-300">
                    音声ストリームを読み込み中...
                  </span>
                </div>
              )}

              {hasError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 p-6 text-center z-20 gap-3">
                  <AlertTriangle className="w-8 h-8 text-rose-500" />
                  <p className="text-rose-300 text-xs sm:text-sm font-medium max-w-md break-all">
                    {hasError}
                  </p>
                  <div className="flex flex-wrap gap-2 justify-center">
                    <button
                      onClick={handleYtReload}
                      className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>再取得</span>
                    </button>
                    <button
                      onClick={handleOpenEduFallback}
                      className="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold"
                    >
                      埋め込み再生
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Video Stage (YouTube Direct / X HLS / MP4) */
            <div
              className="relative w-full h-full flex items-center justify-center cursor-pointer"
              onClick={togglePlay}
            >
              <video
                ref={videoRef}
                id="gplayer-video-element"
                className="w-full h-full object-contain"
                playsInline
                poster={effectivePoster}
                onTimeUpdate={handleTimeUpdate}
                onEnded={() => setIsPlaying(false)}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
              />

              {autoplayMutedNotice && isPlaying && (
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleMute();
                  }}
                  className="absolute top-16 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-lg bg-slate-900/90 border border-slate-700 text-white text-xs font-semibold shadow-lg flex items-center gap-2 cursor-pointer"
                >
                  <VolumeX className="w-4 h-4 text-rose-400" />
                  <span>消音中・タップして音声をオン</span>
                </div>
              )}

              {(isLoadingStream || ytResolving) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 gap-3 z-20">
                  <div className="w-12 h-12 border-4 border-red-600/20 border-t-red-600 rounded-full animate-spin" />
                  <span className="text-xs font-semibold text-zinc-300 tracking-wider">
                    {ytResolving
                      ? "YouTube ストリームを取得中..."
                      : "ストリームを読み込み中..."}
                  </span>
                </div>
              )}

              {hasError && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 p-6 text-center z-20"
                >
                  <AlertTriangle className="w-8 h-8 text-red-500 mb-2" />
                  <p className="text-red-300 text-xs sm:text-sm font-medium mb-3 max-w-md break-all">
                    {hasError}
                  </p>
                  <div className="flex flex-wrap gap-2 justify-center">
                    {isYouTube ? (
                      <>
                        <button
                          onClick={handleYtReload}
                          className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>再取得</span>
                        </button>
                        <button
                          onClick={handleOpenEduFallback}
                          className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold flex items-center gap-1.5"
                        >
                          <GraduationCap className="w-3.5 h-3.5" />
                          <span>埋め込みで再生</span>
                        </button>
                        {resolvedYtId && (
                          <a
                            href={`https://www.youtube.com/watch?v=${resolvedYtId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold flex items-center gap-1"
                          >
                            <span>YouTube で開く</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </>
                    ) : (
                      <>
                        <button
                          onClick={handleDownload}
                          className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold"
                        >
                          直接ダウンロード
                        </button>
                        {currentVideo.tweetUrl && (
                          <a
                            href={currentVideo.tweetUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1"
                          >
                            <span>𝕏 で開く</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}

              {!isPlaying && !isLoadingStream && !ytResolving && !hasError && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                  <div className="w-16 h-16 rounded-full bg-red-600/90 text-white flex items-center justify-center shadow-lg shadow-red-600/40 transform scale-100 group-hover:scale-110 transition-transform">
                    <Play className="w-8 h-8 fill-current ml-1" />
                  </div>
                </div>
              )}

              {/* Bottom Custom Control Bar (overlays inside video frame) */}
              {showCustomBottomBar && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`absolute bottom-0 left-0 right-0 z-30 p-3 bg-gradient-to-t from-black/95 via-black/75 to-transparent flex flex-col gap-2 transition-opacity duration-300 ${
                    showControls ? "opacity-100" : "opacity-0 pointer-events-none"
                  }`}
                >
                  <div
                    ref={progressBarRef}
                    id="gplayer-progress-bar"
                    onClick={handleSeek}
                    onMouseMove={handleMouseMoveProgress}
                    onMouseEnter={() => setIsHoveringBar(true)}
                    onMouseLeave={() => setIsHoveringBar(false)}
                    className="relative w-full h-2 hover:h-3.5 bg-zinc-800/80 rounded-full cursor-pointer transition-all duration-150 group/bar flex items-center"
                  >
                    <div
                      className="absolute left-0 top-0 bottom-0 bg-zinc-600/50 rounded-full pointer-events-none"
                      style={{ width: `${bufferedPercent}%` }}
                    />
                    <div
                      className="absolute left-0 top-0 bottom-0 bg-red-600 rounded-full pointer-events-none shadow-sm shadow-red-600"
                      style={{ width: `${currentPercent}%` }}
                    />
                    <div
                      className="absolute w-3.5 h-3.5 bg-white rounded-full shadow-md -translate-x-1/2 pointer-events-none opacity-0 group-hover/bar:opacity-100 transition-opacity"
                      style={{ left: `${currentPercent}%` }}
                    />
                    {isHoveringBar && hoverTime !== null && (
                      <div
                        className="absolute bottom-5 -translate-x-1/2 px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-[10px] text-white font-mono pointer-events-none shadow-md"
                        style={{ left: `${hoverX}px` }}
                      >
                        {formatTime(hoverTime)}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3 text-white">
                    <div className="flex items-center gap-3">
                      <button
                        id="gplayer-play-toggle-btn"
                        onClick={togglePlay}
                        className="p-1.5 rounded-lg hover:bg-zinc-800/80 text-white transition-colors"
                        title={isPlaying ? "一時停止 (Space)" : "再生 (Space)"}
                      >
                        {isPlaying ? (
                          <Pause className="w-5 h-5 fill-current" />
                        ) : (
                          <Play className="w-5 h-5 fill-current" />
                        )}
                      </button>

                      <div className="flex items-center gap-1.5 group/vol">
                        <button
                          onClick={toggleMute}
                          className="p-1.5 rounded-lg hover:bg-zinc-800/80 text-white transition-colors"
                          title={isMuted ? "ミュート解除 (M)" : "ミュート (M)"}
                        >
                          {isMuted || volume === 0 ? (
                            <VolumeX className="w-5 h-5 text-red-500" />
                          ) : (
                            <Volume2 className="w-5 h-5" />
                          )}
                        </button>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={isMuted ? 0 : volume}
                          onChange={handleVolumeChange}
                          className="w-16 sm:w-20 h-1 accent-red-600 bg-zinc-700 rounded-lg cursor-pointer"
                        />
                      </div>

                      <div className="text-xs font-mono text-zinc-300 tabular-nums">
                        <span>{formatTime(currentTime)}</span>
                        <span className="text-zinc-500 mx-1">/</span>
                        <span className="text-zinc-400">{formatTime(duration)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 relative">
                      <div className="relative">
                        <button
                          onClick={() => setShowSpeedMenu(!showSpeedMenu)}
                          className={`px-2 py-1 rounded-lg text-xs font-bold transition-colors ${
                            playbackRate !== 1
                              ? "bg-red-600 text-white"
                              : "bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300"
                          }`}
                          title="再生速度"
                        >
                          {playbackRate}x
                        </button>

                        {showSpeedMenu && (
                          <div className="absolute bottom-8 right-0 bg-zinc-900 border border-zinc-800 rounded-xl p-1 shadow-2xl flex flex-col gap-0.5 z-40 min-w-[70px]">
                            {[0.5, 0.75, 1, 1.25, 1.5, 2].map((spd) => (
                              <button
                                key={spd}
                                onClick={() => handleSpeedChange(spd)}
                                className={`px-2.5 py-1 text-xs rounded-lg text-left font-medium transition-colors ${
                                  playbackRate === spd
                                    ? "bg-red-600 text-white font-bold"
                                    : "text-zinc-300 hover:bg-zinc-800"
                                }`}
                              >
                                {spd}x
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {!isYouTube && qualityLevels.length > 0 && (
                        <div className="relative">
                          <button
                            onClick={() => setShowQualityMenu(!showQualityMenu)}
                            className={`p-1.5 rounded-lg text-xs font-bold transition-colors ${
                              currentQuality !== -1
                                ? "bg-red-600 text-white"
                                : "bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300"
                            }`}
                            title="画質設定"
                          >
                            <Sliders className="w-4 h-4" />
                          </button>

                          {showQualityMenu && (
                            <div className="absolute bottom-8 right-0 bg-zinc-900 border border-zinc-800 rounded-xl p-1 shadow-2xl flex flex-col gap-0.5 z-40 min-w-[90px]">
                              <button
                                onClick={() => handleQualityChange(-1)}
                                className={`px-2.5 py-1 text-xs rounded-lg text-left font-medium flex items-center justify-between ${
                                  currentQuality === -1
                                    ? "bg-red-600 text-white font-bold"
                                    : "text-zinc-300 hover:bg-zinc-800"
                                }`}
                              >
                                <span>自動</span>
                                {currentQuality === -1 && <Check className="w-3 h-3" />}
                              </button>
                              {qualityLevels.map((lvl) => (
                                <button
                                  key={lvl.index}
                                  onClick={() => handleQualityChange(lvl.index)}
                                  className={`px-2.5 py-1 text-xs rounded-lg text-left font-medium flex items-center justify-between ${
                                    currentQuality === lvl.index
                                      ? "bg-red-600 text-white font-bold"
                                      : "text-zinc-300 hover:bg-zinc-800"
                                  }`}
                                >
                                  <span>{lvl.height}p</span>
                                  {currentQuality === lvl.index && <Check className="w-3 h-3" />}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      <button
                        onClick={togglePiP}
                        className="p-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors"
                        title="ピクチャー・イン・ピクチャー"
                      >
                        <Tv className="w-4 h-4" />
                      </button>

                      <button
                        onClick={toggleFullscreen}
                        className="p-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors"
                        title="全画面表示 (F)"
                      >
                        {isFullscreen ? (
                          <Minimize2 className="w-4 h-4" />
                        ) : (
                          <Maximize2 className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* YouTube Direct Stream Toolbar (outside video frame so controls are always reachable) */}
        {isYouTube && (
          <div className="bg-slate-950 border-t border-slate-800 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!ytStreamInfo?.combined.length}
                onClick={() => handleYtModeSwitch("normal")}
                className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors ${
                  !ytUseEduFallback && ytMode === "normal"
                    ? "bg-rose-600 text-white"
                    : "bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"
                }`}
              >
                通常
              </button>
              <button
                type="button"
                disabled={!ytStreamInfo?.hqList.length}
                onClick={() => handleYtModeSwitch("hq")}
                className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors ${
                  !ytUseEduFallback && ytMode === "hq"
                    ? "bg-rose-600 text-white"
                    : "bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"
                }`}
              >
                高画質
              </button>
              <button
                type="button"
                disabled={!ytStreamInfo?.audioList.length}
                onClick={() => handleYtModeSwitch("audio")}
                className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors flex items-center gap-1 ${
                  !ytUseEduFallback && ytMode === "audio"
                    ? "bg-rose-600 text-white"
                    : "bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"
                }`}
              >
                <Headphones className="w-3.5 h-3.5" />
                <span>音声</span>
              </button>

              {!ytUseEduFallback && ytActiveList.length > 0 && (
                <select
                  aria-label="ストリーム画質・音質"
                  value={ytFormatIdx}
                  onChange={(e) => handleYtQualitySelect(Number(e.target.value))}
                  className="ml-1 h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-xs font-medium outline-none focus:border-rose-500 cursor-pointer max-w-[200px]"
                >
                  {ytActiveList.map((f, idx) => (
                    <option key={`${f.url}-${idx}`} value={idx}>
                      {f.label}
                      {f.audioUrl ? " (映像+音声同期)" : ""}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {ytStreamInfo?.clientKey && !ytUseEduFallback && (
                <span className="hidden sm:inline text-[11px] font-mono text-slate-400 mr-1">
                  {ytStreamInfo.clientKey}
                </span>
              )}
              <button
                type="button"
                onClick={handleYtReload}
                disabled={ytResolving}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold flex items-center gap-1 transition-colors disabled:opacity-50"
                title="ストリームを再取得"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${ytResolving ? "animate-spin" : ""}`} />
                <span>再取得</span>
              </button>
              {ytUseEduFallback ? (
                <button
                  type="button"
                  onClick={() => {
                    setYtUseEduFallback(false);
                    if (!ytStreamInfo) setYtReloadTick((t) => t + 1);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 font-semibold transition-colors"
                >
                  ストリームへ戻る
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleOpenEduFallback}
                  disabled={isFetchingEduParam}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-medium flex items-center gap-1 transition-colors"
                  title="再生できない場合に埋め込み再生へ切替"
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">埋め込み</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
