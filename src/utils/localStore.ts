import { useState, useEffect, useCallback } from "react";
import { BookmarkedTweet, SavedAccount, SearchHistoryItem } from "../types";

const STORAGE_KEYS = {
  favorites: "kaito_tw_favorites_v1",
  bookmarks: "kaito_tw_bookmarks_v1",
  history: "kaito_tw_search_history_v1",
  mutedWords: "kaito_tw_muted_words_v1",
  blurSensitive: "kaito_tw_blur_sensitive_v1",
};

const SYNC_EVENT = "kaito-tw-prefs-updated";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT));
  } catch {
    // ignore quota errors
  }
}

export function isTextMuted(text: string, authorName: string, screenName: string, mutedWords: string[]): boolean {
  if (!mutedWords || mutedWords.length === 0) return false;
  const hay = `${text || ""}\n${authorName || ""}\n@${screenName || ""}`.toLowerCase();
  return mutedWords.some((w) => {
    const clean = w.trim().toLowerCase();
    return clean.length > 0 && hay.includes(clean);
  });
}

export function useLocalPrefs() {
  const [favorites, setFavorites] = useState<SavedAccount[]>(() =>
    readJson<SavedAccount[]>(STORAGE_KEYS.favorites, [])
  );
  const [bookmarks, setBookmarks] = useState<BookmarkedTweet[]>(() =>
    readJson<BookmarkedTweet[]>(STORAGE_KEYS.bookmarks, [])
  );
  const [searchHistory, setSearchHistory] = useState<SearchHistoryItem[]>(() =>
    readJson<SearchHistoryItem[]>(STORAGE_KEYS.history, [])
  );
  const [mutedWords, setMutedWords] = useState<string[]>(() =>
    readJson<string[]>(STORAGE_KEYS.mutedWords, [])
  );
  const [blurSensitive, setBlurSensitiveState] = useState<boolean>(() =>
    readJson<boolean>(STORAGE_KEYS.blurSensitive, true)
  );

  useEffect(() => {
    const sync = () => {
      setFavorites(readJson<SavedAccount[]>(STORAGE_KEYS.favorites, []));
      setBookmarks(readJson<BookmarkedTweet[]>(STORAGE_KEYS.bookmarks, []));
      setSearchHistory(readJson<SearchHistoryItem[]>(STORAGE_KEYS.history, []));
      setMutedWords(readJson<string[]>(STORAGE_KEYS.mutedWords, []));
      setBlurSensitiveState(readJson<boolean>(STORAGE_KEYS.blurSensitive, true));
    };
    window.addEventListener(SYNC_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SYNC_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const isFavoriteAccount = useCallback(
    (screenName: string) =>
      favorites.some((f) => f.screenName.toLowerCase() === screenName.toLowerCase()),
    [favorites]
  );

  const toggleFavoriteAccount = useCallback((account: Omit<SavedAccount, "savedAt">) => {
    const current = readJson<SavedAccount[]>(STORAGE_KEYS.favorites, []);
    const exists = current.some(
      (f) => f.screenName.toLowerCase() === account.screenName.toLowerCase()
    );
    const next = exists
      ? current.filter((f) => f.screenName.toLowerCase() !== account.screenName.toLowerCase())
      : [{ ...account, savedAt: Date.now() }, ...current].slice(0, 100);
    writeJson(STORAGE_KEYS.favorites, next);
  }, []);

  const removeFavoriteAccount = useCallback((screenName: string) => {
    const current = readJson<SavedAccount[]>(STORAGE_KEYS.favorites, []);
    const next = current.filter(
      (f) => f.screenName.toLowerCase() !== screenName.toLowerCase()
    );
    writeJson(STORAGE_KEYS.favorites, next);
  }, []);

  const isBookmarked = useCallback(
    (tweetId: string) => Boolean(tweetId) && bookmarks.some((b) => b.id === tweetId),
    [bookmarks]
  );

  const toggleBookmark = useCallback((tweet: Omit<BookmarkedTweet, "savedAt">) => {
    if (!tweet.id) return;
    const current = readJson<BookmarkedTweet[]>(STORAGE_KEYS.bookmarks, []);
    const exists = current.some((b) => b.id === tweet.id);
    const next = exists
      ? current.filter((b) => b.id !== tweet.id)
      : [{ ...tweet, savedAt: Date.now() }, ...current].slice(0, 200);
    writeJson(STORAGE_KEYS.bookmarks, next);
  }, []);

  const removeBookmark = useCallback((tweetId: string) => {
    const current = readJson<BookmarkedTweet[]>(STORAGE_KEYS.bookmarks, []);
    writeJson(
      STORAGE_KEYS.bookmarks,
      current.filter((b) => b.id !== tweetId)
    );
  }, []);

  const addSearchHistory = useCallback((query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    const current = readJson<SearchHistoryItem[]>(STORAGE_KEYS.history, []);
    const filtered = current.filter((item) => item.query !== trimmed);
    const next = [{ query: trimmed, searchedAt: Date.now() }, ...filtered].slice(0, 30);
    writeJson(STORAGE_KEYS.history, next);
  }, []);

  const removeSearchHistory = useCallback((query: string) => {
    const current = readJson<SearchHistoryItem[]>(STORAGE_KEYS.history, []);
    writeJson(
      STORAGE_KEYS.history,
      current.filter((item) => item.query !== query)
    );
  }, []);

  const clearSearchHistory = useCallback(() => {
    writeJson(STORAGE_KEYS.history, []);
  }, []);

  const addMutedWord = useCallback((word: string) => {
    const clean = word.trim();
    if (!clean) return;
    const current = readJson<string[]>(STORAGE_KEYS.mutedWords, []);
    if (current.some((w) => w.toLowerCase() === clean.toLowerCase())) return;
    writeJson(STORAGE_KEYS.mutedWords, [clean, ...current].slice(0, 100));
  }, []);

  const removeMutedWord = useCallback((word: string) => {
    const current = readJson<string[]>(STORAGE_KEYS.mutedWords, []);
    writeJson(
      STORAGE_KEYS.mutedWords,
      current.filter((w) => w !== word)
    );
  }, []);

  const setBlurSensitive = useCallback((val: boolean) => {
    writeJson(STORAGE_KEYS.blurSensitive, val);
  }, []);

  return {
    favorites,
    bookmarks,
    searchHistory,
    mutedWords,
    blurSensitive,
    isFavoriteAccount,
    toggleFavoriteAccount,
    removeFavoriteAccount,
    isBookmarked,
    toggleBookmark,
    removeBookmark,
    addSearchHistory,
    removeSearchHistory,
    clearSearchHistory,
    addMutedWord,
    removeMutedWord,
    setBlurSensitive,
  };
}
