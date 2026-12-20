import React, { useState, useEffect, useCallback, useRef } from "react";
import { ImagePreviewTarget } from "../types";
import {
  X,
  Download,
  ExternalLink,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

interface ImageModalProps {
  image: ImagePreviewTarget;
  onClose: () => void;
}

export const ImageModal: React.FC<ImageModalProps> = ({ image, onClose }) => {
  const slides =
    image.images && image.images.length > 0
      ? image.images
      : [{ url: image.url, title: image.title, filename: image.filename }];

  const [currentIndex, setCurrentIndex] = useState<number>(() =>
    Math.max(0, Math.min(slides.length - 1, image.initialIndex ?? 0))
  );
  const [isZoomed, setIsZoomed] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  const hasMultiple = slides.length > 1;
  const activeSlide = slides[currentIndex] || slides[0];

  const goPrev = useCallback(() => {
    if (!hasMultiple) return;
    setIsZoomed(false);
    setCurrentIndex((prev) => (prev - 1 + slides.length) % slides.length);
  }, [hasMultiple, slides.length]);

  const goNext = useCallback(() => {
    if (!hasMultiple) return;
    setIsZoomed(false);
    setCurrentIndex((prev) => (prev + 1) % slides.length);
  }, [hasMultiple, slides.length]);

  useEffect(() => {
    setCurrentIndex(Math.max(0, Math.min(slides.length - 1, image.initialIndex ?? 0)));
    setIsZoomed(false);
  }, [image, slides.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") goPrev();
      else if (e.key === "ArrowRight") goNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, goPrev, goNext]);

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const filename = activeSlide.filename || image.filename || `x-image-${Date.now()}.jpg`;
      const downloadUrl = activeSlide.url.startsWith("data:")
        ? activeSlide.url
        : `/api/proxy/download?url=${encodeURIComponent(
            activeSlide.url
          )}&filename=${encodeURIComponent(filename)}`;

      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error("Image download failed:", err);
    } finally {
      setTimeout(() => setIsDownloading(false), 1200);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (isZoomed || !hasMultiple) return;
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (isZoomed || !hasMultiple || touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const diff = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(diff) > 48) {
      if (diff > 0) goPrev();
      else goNext();
    }
  };

  return (
    <div
      id="image-modal-backdrop"
      className="fixed inset-0 z-50 bg-slate-950/92 backdrop-blur-xs flex flex-col justify-between p-3 sm:p-5 select-none"
      onClick={onClose}
    >
      {/* Top Action Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl mx-auto flex items-center justify-between gap-3 px-4 py-2.5 bg-slate-900/90 border border-slate-800 rounded-xl"
      >
        <div className="min-w-0 flex items-center gap-2.5">
          {hasMultiple && (
            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-xs font-mono tabular-nums shrink-0">
              {currentIndex + 1} / {slides.length}
            </span>
          )}
          <div className="min-w-0">
            {image.authorName && (
              <div className="text-xs font-semibold text-white truncate">
                {image.authorName}
              </div>
            )}
            {(activeSlide.title || image.title) && (
              <div className="text-xs text-slate-400 truncate max-w-[200px] sm:max-w-md">
                {activeSlide.title || image.title}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsZoomed(!isZoomed)}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            title={isZoomed ? "縮小" : "拡大"}
            aria-label={isZoomed ? "縮小" : "拡大"}
          >
            {isZoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
          </button>

          <button
            id="img-modal-download-btn"
            type="button"
            onClick={handleDownload}
            disabled={isDownloading}
            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            title="画像を保存"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {isDownloading ? "保存中..." : "保存"}
            </span>
          </button>

          {image.tweetUrl && (
            <a
              href={image.tweetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
              title="Xで元のポストを開く"
              aria-label="Xで元のポストを開く"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          )}

          <button
            id="img-modal-close-btn"
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            title="閉じる (Esc)"
            aria-label="閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Image Stage with Prev/Next Slide Controls */}
      <div
        className="relative flex-1 flex items-center justify-center overflow-auto my-3"
        onClick={onClose}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {hasMultiple && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            className="absolute left-1 sm:left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-white flex items-center justify-center transition-colors cursor-pointer"
            title="前の画像 (←)"
            aria-label="前の画像"
          >
            <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
        )}

        <img
          src={activeSlide.url}
          alt={activeSlide.title || image.title || "画像プレビュー"}
          referrerPolicy="no-referrer"
          onClick={(e) => {
            e.stopPropagation();
            setIsZoomed(!isZoomed);
          }}
          className={`transition-transform duration-200 rounded-lg shadow-2xl ${
            isZoomed
              ? "scale-150 cursor-zoom-out"
              : "max-w-[92vw] sm:max-w-[82vw] max-h-[75vh] object-contain cursor-zoom-in"
          }`}
        />

        {hasMultiple && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            className="absolute right-1 sm:right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-white flex items-center justify-center transition-colors cursor-pointer"
            title="次の画像 (→)"
            aria-label="次の画像"
          >
            <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
        )}
      </div>

      {/* Bottom Thumbnail Strip for multi-image galleries */}
      {hasMultiple ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex items-center justify-center gap-2 pb-1 overflow-x-auto"
        >
          {slides.map((slide, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setIsZoomed(false);
                setCurrentIndex(idx);
              }}
              className={`w-12 h-12 sm:w-14 sm:h-14 rounded-lg overflow-hidden border-2 shrink-0 transition-all cursor-pointer ${
                idx === currentIndex
                  ? "border-rose-500 opacity-100 scale-105"
                  : "border-transparent opacity-50 hover:opacity-90"
              }`}
              aria-label={`画像 ${idx + 1}`}
            >
              <img
                src={slide.url}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </button>
          ))}
        </div>
      ) : (
        <div className="h-2" />
      )}
    </div>
  );
};
