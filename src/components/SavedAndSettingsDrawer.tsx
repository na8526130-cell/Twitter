import React, { useState } from "react";
import {
  X,
  Star,
  Bookmark,
  History,
  ShieldBan,
  Trash2,
  User,
  Plus,
  EyeOff,
} from "lucide-react";
import { useLocalPrefs } from "../utils/localStore";

interface SavedAndSettingsDrawerProps {
  onClose: () => void;
  onSelectAccount: (screenName: string) => void;
  onSelectKeyword: (keyword: string) => void;
  onOpenPost: (tweetId: string, screenName?: string) => void;
}

type DrawerTab = "favorites" | "bookmarks" | "history" | "settings";

export const SavedAndSettingsDrawer: React.FC<SavedAndSettingsDrawerProps> = ({
  onClose,
  onSelectAccount,
  onSelectKeyword,
  onOpenPost,
}) => {
  const [tab, setTab] = useState<DrawerTab>("favorites");
  const [muteInput, setMuteInput] = useState("");

  const {
    favorites,
    bookmarks,
    searchHistory,
    mutedWords,
    blurSensitive,
    removeFavoriteAccount,
    removeBookmark,
    removeSearchHistory,
    clearSearchHistory,
    addMutedWord,
    removeMutedWord,
    setBlurSensitive,
  } = useLocalPrefs();

  const handleAddMute = (e: React.FormEvent) => {
    e.preventDefault();
    if (!muteInput.trim()) return;
    addMutedWord(muteInput.trim());
    setMuteInput("");
  };

  return (
    <div
      id="saved-drawer-backdrop"
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[85vh] bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            保存リスト・表示設定
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <nav className="border-b border-slate-200 dark:border-slate-800 px-2 sm:px-4 flex items-center overflow-x-auto scrollbar-none">
          {(
            [
              { id: "favorites", label: "お気に入り", icon: Star, count: favorites.length },
              { id: "bookmarks", label: "保存投稿", icon: Bookmark, count: bookmarks.length },
              { id: "history", label: "検索履歴", icon: History, count: searchHistory.length },
              { id: "settings", label: "ミュート・設定", icon: ShieldBan, count: mutedWords.length },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative px-3 py-3 text-xs sm:text-sm font-semibold whitespace-nowrap flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? "text-slate-900 dark:text-white"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
                {item.count > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {item.count}
                  </span>
                )}
                {active && (
                  <span className="absolute left-2 right-2 bottom-0 h-0.5 bg-rose-600 rounded-full" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {/* Favorites */}
          {tab === "favorites" && (
            <div className="space-y-2">
              {favorites.length === 0 ? (
                <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-10">
                  お気に入りアカウントはまだありません。アカウントページの「お気に入り」から追加できます。
                </p>
              ) : (
                favorites.map((acc) => (
                  <div
                    key={acc.screenName}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectAccount(acc.screenName);
                        onClose();
                      }}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0">
                        {acc.avatarUrl ? (
                          <img
                            src={acc.avatarUrl}
                            alt={acc.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                            <User className="w-4 h-4" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {acc.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                          @{acc.screenName}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFavoriteAccount(acc.screenName)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      title="お気に入り解除"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Bookmarks */}
          {tab === "bookmarks" && (
            <div className="space-y-2">
              {bookmarks.length === 0 ? (
                <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-10">
                  保存した投稿はまだありません。投稿のしおりアイコンから後で見返せます。
                </p>
              ) : (
                bookmarks.map((bm) => (
                  <div
                    key={bm.id}
                    className="flex items-start justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onOpenPost(bm.id, bm.screenName);
                        onClose();
                      }}
                      className="flex items-start gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      {bm.thumbnailUrl ? (
                        <img
                          src={bm.thumbnailUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-lg object-cover shrink-0 bg-slate-200 dark:bg-slate-800"
                        />
                      ) : bm.profileImage ? (
                        <img
                          src={bm.profileImage}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full object-cover shrink-0 bg-slate-200 dark:bg-slate-800"
                        />
                      ) : null}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {bm.name}
                          </span>{" "}
                          @{bm.screenName}
                        </div>
                        <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 line-clamp-2 break-words">
                          {bm.text}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeBookmark(bm.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                      title="削除"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Search History */}
          {tab === "history" && (
            <div className="space-y-3">
              {searchHistory.length > 0 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={clearSearchHistory}
                    className="text-xs text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    履歴をすべて削除
                  </button>
                </div>
              )}
              {searchHistory.length === 0 ? (
                <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-10">
                  検索履歴はまだありません。
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {searchHistory.map((item) => (
                    <div
                      key={item.query}
                      className="flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectKeyword(item.query);
                          onClose();
                        }}
                        className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-200 text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{item.query}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSearchHistory(item.query)}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                        aria-label="削除"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Mute Words & Sensitive Blur Settings */}
          {tab === "settings" && (
            <div className="space-y-5">
              {/* Sensitive Media Toggle */}
              <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <EyeOff className="w-4 h-4 text-amber-500" />
                    <span>センシティブ画像をぼかす</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    センシティブ判定された投稿の画像をタップまで非表示にします
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={blurSensitive}
                  onClick={() => setBlurSensitive(!blurSensitive)}
                  className={`h-7 w-12 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                    blurSensitive ? "bg-rose-600" : "bg-slate-300 dark:bg-slate-700"
                  }`}
                >
                  <span
                    className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${
                      blurSensitive ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* NG Words / Mute */}
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    NGワード・ミュート
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    登録した言葉やユーザーIDを含む投稿を一覧から非表示にします
                  </p>
                </div>

                <form onSubmit={handleAddMute} className="flex gap-2">
                  <input
                    type="text"
                    value={muteInput}
                    onChange={(e) => setMuteInput(e.target.value)}
                    placeholder="NGワードまたは @ID を追加..."
                    className="flex-1 h-9 px-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500"
                  />
                  <button
                    type="submit"
                    className="h-9 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>追加</span>
                  </button>
                </form>

                {mutedWords.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-slate-500 py-2">
                    登録されているNGワードはありません。
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {mutedWords.map((w) => (
                      <span
                        key={w}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200"
                      >
                        <span>{w}</span>
                        <button
                          type="button"
                          onClick={() => removeMutedWord(w)}
                          className="text-slate-400 hover:text-rose-500 cursor-pointer"
                          aria-label={`${w}を削除`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
