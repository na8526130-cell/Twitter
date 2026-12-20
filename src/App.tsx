import React, { useState, useEffect, useCallback } from "react";
import { RealtimeTrendsResponse, VideoPlayerTarget, ImagePreviewTarget } from "./types";
import { Navbar } from "./components/Navbar";
import { StatsBar } from "./components/StatsBar";
import { HotBuzzPills } from "./components/HotBuzzPills";
import { TrendList } from "./components/TrendList";
import { PopularTweetsView } from "./components/PopularTweetsView";
import { RailwayDelayView } from "./components/RailwayDelayView";
import { TweetDetailModal } from "./components/TweetDetailModal";
import { AccountView } from "./components/AccountView";
import { PostDetailView } from "./components/PostDetailView";
import { SavedAndSettingsDrawer } from "./components/SavedAndSettingsDrawer";
import { GoogleVideoPlayer } from "./components/GoogleVideoPlayer";
import { ImageModal } from "./components/ImageModal";
import { useLocalPrefs } from "./utils/localStore";
import { AlertCircle, RefreshCw, Search, Sun, Moon, Clock, ExternalLink, Star, History } from "lucide-react";

export default function App() {
  const [trendsData, setTrendsData] = useState<RealtimeTrendsResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [autoRefreshInterval, setAutoRefreshInterval] = useState<number>(30);
  const [countdown, setCountdown] = useState<number>(30);
  const [selectedKeyword, setSelectedKeyword] = useState<string | null>(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("q") || null;
    }
    return null;
  });
  const [selectedAccount, setSelectedAccount] = useState<string | null>(() => {
    if (typeof window !== "undefined") {
      const u = new URLSearchParams(window.location.search).get("u");
      return u ? u.replace(/^@+/, "") : null;
    }
    return null;
  });
  const [selectedPostId, setSelectedPostId] = useState<string | null>(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("p") || null;
    }
    return null;
  });
  const [selectedPostUser, setSelectedPostUser] = useState<string | undefined>(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("pu") || undefined;
    }
    return undefined;
  });
  const [savedPanelOpen, setSavedPanelOpen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"trends" | "buzz" | "trains">("trends");
  const [globalSearch, setGlobalSearch] = useState<string>("");

  const { favorites, searchHistory, addSearchHistory } = useLocalPrefs();

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document !== "undefined") {
      return document.documentElement.classList.contains("dark");
    }
    return true;
  });

  const [activeVideo, setActiveVideo] = useState<VideoPlayerTarget | null>(null);
  const [activeImage, setActiveImage] = useState<ImagePreviewTarget | null>(null);

  const openPost = useCallback((tweetId: string, screenName?: string) => {
    const cleanId = tweetId.trim();
    if (!cleanId) return;
    const cleanUser = screenName ? screenName.trim().replace(/^@+/, "") : undefined;
    setSelectedPostId(cleanId);
    setSelectedPostUser(cleanUser || undefined);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("p", cleanId);
      if (cleanUser) {
        url.searchParams.set("pu", cleanUser);
      } else {
        url.searchParams.delete("pu");
      }
      window.history.pushState(
        { p: cleanId, pu: cleanUser, u: url.searchParams.get("u"), q: url.searchParams.get("q") },
        "",
        url.toString()
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  const closePost = useCallback(() => {
    setSelectedPostId(null);
    setSelectedPostUser(undefined);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("p");
      url.searchParams.delete("pu");
      window.history.pushState(
        { u: url.searchParams.get("u"), q: url.searchParams.get("q") },
        "",
        url.toString()
      );
      window.scrollTo({ top: 0 });
    }
  }, []);

  const openAccount = useCallback((rawHandle: string) => {
    const clean = rawHandle.trim().replace(/^@+/, "");
    if (!clean) return;
    setSelectedPostId(null);
    setSelectedPostUser(undefined);
    setSelectedAccount(clean);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("p");
      url.searchParams.delete("pu");
      url.searchParams.set("u", clean);
      window.history.pushState({ u: clean, q: url.searchParams.get("q") }, "", url.toString());
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  const closeAccount = useCallback(() => {
    setSelectedAccount(null);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("u");
      url.searchParams.delete("p");
      url.searchParams.delete("pu");
      window.history.pushState({ q: url.searchParams.get("q") }, "", url.toString());
      window.scrollTo({ top: 0 });
    }
  }, []);

  const openSearch = useCallback((kw: string) => {
    const trimmed = kw.trim();
    if (!trimmed) return;
    if (/^@[A-Za-z0-9_]{1,30}$/.test(trimmed)) {
      openAccount(trimmed.slice(1));
      return;
    }
    addSearchHistory(trimmed);
    setSelectedPostId(null);
    setSelectedPostUser(undefined);
    setSelectedAccount(null);
    setSelectedKeyword(trimmed);
    setGlobalSearch(trimmed);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("u");
      url.searchParams.delete("p");
      url.searchParams.delete("pu");
      url.searchParams.set("q", trimmed);
      window.history.pushState({ q: trimmed }, "", url.toString());
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [openAccount, addSearchHistory]);

  const closeSearch = useCallback(() => {
    setSelectedKeyword(null);
    setSelectedAccount(null);
    setSelectedPostId(null);
    setSelectedPostUser(undefined);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("q");
      url.searchParams.delete("u");
      url.searchParams.delete("p");
      url.searchParams.delete("pu");
      window.history.pushState({}, "", url.toString());
      window.scrollTo({ top: 0 });
    }
  }, []);

  const handleTabChange = useCallback((tab: "trends" | "buzz" | "trains") => {
    setActiveTab(tab);
    if (selectedKeyword || selectedAccount || selectedPostId) {
      setSelectedKeyword(null);
      setSelectedAccount(null);
      setSelectedPostId(null);
      setSelectedPostUser(undefined);
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.delete("q");
        url.searchParams.delete("u");
        url.searchParams.delete("p");
        url.searchParams.delete("pu");
        window.history.pushState({}, "", url.toString());
      }
    }
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0 });
    }
  }, [selectedKeyword, selectedAccount, selectedPostId]);

  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const q = params.get("q");
      const u = params.get("u");
      const p = params.get("p");
      const pu = params.get("pu");
      setSelectedPostId(p || null);
      setSelectedPostUser(pu || undefined);
      setSelectedAccount(u ? u.replace(/^@+/, "") : null);
      setSelectedKeyword(q || null);
      if (q) setGlobalSearch(q);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    if (next) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    try {
      localStorage.setItem("x-viewer-theme", next ? "dark" : "light");
    } catch {
      // ignore storage errors
    }
  };

  const fetchTrends = useCallback(async (isFresh = false) => {
    setIsLoading(true);
    setError(null);

    try {
      const url = isFresh ? "/api/realtime/trends?fresh=true" : "/api/realtime/trends";
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json: RealtimeTrendsResponse = await res.json();
      if (json.success) {
        setTrendsData(json);
      } else {
        setError(json.error || "データの取得に失敗しました");
      }
    } catch (err: any) {
      console.error("Failed to fetch trends:", err);
      setError(err.message || "リアルタイムデータの取得に失敗しました");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTrends(true);
  }, [fetchTrends]);

  useEffect(() => {
    if (autoRefreshInterval <= 0) {
      setCountdown(0);
      return;
    }

    setCountdown(autoRefreshInterval);
    const intervalTimer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          fetchTrends(true);
          return autoRefreshInterval;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(intervalTimer);
  }, [autoRefreshInterval, fetchTrends]);

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = globalSearch.trim();
    if (q) {
      openSearch(q);
    }
  };

  const areaItems = trendsData?.railwayDelays?.areaItems || {};
  const totalDelaysCount = Object.keys(areaItems).reduce(
    (acc, key) => acc + (areaItems[key]?.length || 0),
    0
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100 flex flex-col selection:bg-rose-600 selection:text-white">
      <Navbar
        isLoading={isLoading}
        onRefresh={() => fetchTrends(true)}
        activeTab={activeTab}
        setActiveTab={handleTabChange}
        totalDelaysCount={totalDelaysCount}
        onOpenSavedPanel={() => setSavedPanelOpen(true)}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-8">
        {selectedPostId ? (
          <PostDetailView
            tweetId={selectedPostId}
            screenNameHint={selectedPostUser}
            onClose={closePost}
            onSelectAccount={openAccount}
            onSelectKeyword={openSearch}
            onOpenPost={openPost}
            onPlayVideo={(v) => setActiveVideo(v)}
            onPreviewImage={(img) => setActiveImage(img)}
          />
        ) : selectedAccount ? (
          <AccountView
            screenName={selectedAccount}
            onClose={closeAccount}
            onSelectAccount={openAccount}
            onSelectKeyword={openSearch}
            onOpenPost={openPost}
            onPlayVideo={(v) => setActiveVideo(v)}
            onPreviewImage={(img) => setActiveImage(img)}
          />
        ) : selectedKeyword ? (
          <TweetDetailModal
            keyword={selectedKeyword}
            onClose={closeSearch}
            onSelectKeyword={openSearch}
            onSelectAccount={openAccount}
            onOpenPost={openPost}
            onPlayVideo={(v) => setActiveVideo(v)}
            onPreviewImage={(img) => setActiveImage(img)}
          />
        ) : (
          <>
            {/* Workspace Toolbar: Search, Update Time, Auto-Refresh, Theme Toggle */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-6">
              <form
                id="navbar-search-form"
                onSubmit={handleGlobalSearchSubmit}
                className="flex items-center gap-2 flex-1 max-w-lg"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 pointer-events-none" />
                  <input
                    id="navbar-search-input"
                    type="text"
                    value={globalSearch}
                    onChange={(e) => setGlobalSearch(e.target.value)}
                    placeholder="キーワード・話題・@アカウントIDを検索..."
                    className="w-full h-10 pl-9 pr-3 text-sm bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 focus:border-rose-500 dark:focus:border-rose-500 rounded-lg text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition-colors"
                  />
                </div>
                <button
                  id="navbar-search-submit-btn"
                  type="submit"
                  className="h-10 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  検索
                </button>
              </form>

              <div className="flex items-center flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-400">
                <div className="flex items-center gap-1.5 tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>更新 {trendsData?.formattedTime || "取得中..."}</span>
                  {autoRefreshInterval > 0 && (
                    <>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        次回 {countdown}秒
                      </span>
                    </>
                  )}
                </div>

                <select
                  id="auto-refresh-select"
                  value={autoRefreshInterval}
                  onChange={(e) => setAutoRefreshInterval(Number(e.target.value))}
                  aria-label="自動更新間隔"
                  className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium focus:outline-none focus:border-rose-500 cursor-pointer"
                >
                  <option value={0}>自動更新 OFF</option>
                  <option value={15}>15秒ごと</option>
                  <option value={30}>30秒ごと</option>
                  <option value={60}>60秒ごと</option>
                </select>

                <button
                  id="theme-toggle-btn"
                  type="button"
                  onClick={toggleTheme}
                  className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
                  title={isDark ? "ライトモードに切り替え" : "ダークモードに切り替え"}
                >
                  {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  <span>{isDark ? "ライト" : "ダーク"}</span>
                </button>
              </div>
            </div>

            {/* Quick Access: Favorite Accounts & Recent Search History */}
            {(favorites.length > 0 || searchHistory.length > 0) && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-5 text-xs">
                {favorites.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="flex items-center gap-1 text-slate-400 dark:text-slate-500 font-medium">
                      <Star className="w-3.5 h-3.5 text-amber-500" />
                      <span>お気に入り</span>
                    </span>
                    {favorites.slice(0, 6).map((acc) => (
                      <button
                        key={acc.screenName}
                        type="button"
                        onClick={() => openAccount(acc.screenName)}
                        className="text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 font-medium hover:underline underline-offset-2 transition-colors cursor-pointer"
                      >
                        @{acc.screenName}
                      </button>
                    ))}
                  </div>
                )}
                {searchHistory.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="flex items-center gap-1 text-slate-400 dark:text-slate-500 font-medium">
                      <History className="w-3.5 h-3.5" />
                      <span>履歴</span>
                    </span>
                    {searchHistory.slice(0, 5).map((item) => (
                      <button
                        key={item.query}
                        type="button"
                        onClick={() => openSearch(item.query)}
                        className="text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:underline underline-offset-2 transition-colors cursor-pointer"
                      >
                        {item.query}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Error Banner */}
            {error && (
              <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 rounded-xl p-4 mb-6 text-rose-800 dark:text-rose-200 text-sm flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold">データの取得に失敗しました</p>
                    <p className="text-xs text-rose-700/80 dark:text-rose-300/80 mt-0.5 truncate">
                      {error}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fetchTrends(true)}
                  className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shrink-0 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>再試行</span>
                </button>
              </div>
            )}

            {/* Summary Overview */}
            {trendsData && trendsData.trends.length > 0 && (
              <StatsBar
                trends={trendsData.trends}
                totalDelaysCount={totalDelaysCount}
                onSelectKeyword={openSearch}
                onOpenTrains={() => handleTabChange("trains")}
              />
            )}

            {/* Quick Hot Keywords */}
            {trendsData?.hotBuzz && trendsData.hotBuzz.length > 0 && (
              <HotBuzzPills
                items={trendsData.hotBuzz}
                onSelectKeyword={openSearch}
              />
            )}

            {/* Tab 1: Trends */}
            {activeTab === "trends" && (
              <section id="section-trends">
                <div className="flex items-baseline justify-between gap-4 mb-4">
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                    トレンドランキング
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block">
                    項目をクリックすると最新ポストを表示します
                  </p>
                </div>

                <TrendList
                  trends={trendsData?.trends || []}
                  onSelectKeyword={openSearch}
                  isLoading={isLoading}
                />
              </section>
            )}

            {/* Tab 2: Popular Buzz Posts */}
            {activeTab === "buzz" && (
              <section id="section-buzz">
                <div className="flex items-baseline justify-between gap-4 mb-4">
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                    話題のバズ投稿
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block">
                    画像・動画のプレビューと保存ができます
                  </p>
                </div>

                <PopularTweetsView
                  tweets={trendsData?.popularTweets || []}
                  onSelectKeyword={openSearch}
                  onSelectAccount={openAccount}
                  onOpenPost={openPost}
                  onPlayVideo={(v) => setActiveVideo(v)}
                  onPreviewImage={(img) => setActiveImage(img)}
                />
              </section>
            )}

            {/* Tab 3: Railway Delays */}
            {activeTab === "trains" && (
              <section id="section-trains">
                <div className="flex items-baseline justify-between gap-4 mb-4">
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                    鉄道遅延・運行状況
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block">
                    路線名をクリックして最新の投稿を確認できます
                  </p>
                </div>

                <RailwayDelayView
                  delayData={trendsData?.railwayDelays || { tabItems: [], areaItems: {} }}
                  onSelectKeyword={openSearch}
                />
              </section>
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800/80 py-6 mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>kaito-Twitter</span>
          <div className="flex items-center gap-5">
            <a
              href="https://search.yahoo.co.jp/realtime"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 dark:hover:text-white flex items-center gap-1 transition-colors"
            >
              <span>Yahoo!リアルタイム検索</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://x.com"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 dark:hover:text-white flex items-center gap-1 transition-colors"
            >
              <span>X 公式</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </footer>

      {activeVideo && (
        <GoogleVideoPlayer
          video={activeVideo}
          onClose={() => setActiveVideo(null)}
        />
      )}

      {activeImage && (
        <ImageModal
          image={activeImage}
          onClose={() => setActiveImage(null)}
        />
      )}

      {savedPanelOpen && (
        <SavedAndSettingsDrawer
          onClose={() => setSavedPanelOpen(false)}
          onSelectAccount={(handle) => {
            setSavedPanelOpen(false);
            openAccount(handle);
          }}
          onSelectKeyword={(kw) => {
            setSavedPanelOpen(false);
            openSearch(kw);
          }}
          onOpenPost={(id, user) => {
            setSavedPanelOpen(false);
            openPost(id, user);
          }}
        />
      )}
    </div>
  );
}
