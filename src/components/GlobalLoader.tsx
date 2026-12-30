import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import { OperonMark } from "@/components/brand/OperonLogo";

interface LoadingContextType {
  isLoading: boolean;
  loadingText: string;
  detailText: string | null;
  progress: number | null; // 0 to 100 or null for indeterminate
  showLoader: (text?: string, detail?: string | null) => void;
  hideLoader: () => void;
  setProgress: (val: number | null) => void;
}

const LoadingContext = createContext<LoadingContextType>({
  isLoading: false,
  loadingText: "Loading...",
  detailText: null,
  progress: null,
  showLoader: () => {},
  hideLoader: () => {},
  setProgress: () => {},
});

export function LoadingProvider({ children }: { children: React.ReactNode }) {
  const [isLoading, setIsLoading] = useState(false);
  const [loadingText, setLoadingText] = useState("Loading operations data...");
  const [detailText, setDetailText] = useState<string | null>("Fetching latest updates from server...");
  const [progress, setProgressState] = useState<number | null>(null);

  const showLoader = useCallback((text = "Loading data...", detail: string | null = "Processing background sync...") => {
    setLoadingText(text);
    setDetailText(detail);
    setIsLoading(true);
  }, []);

  const hideLoader = useCallback(() => {
    setIsLoading(false);
    setProgressState(null);
  }, []);

  const setProgress = useCallback((val: number | null) => {
    setProgressState(val);
  }, []);

  return (
    <LoadingContext.Provider
      value={{
        isLoading,
        loadingText,
        detailText,
        progress,
        showLoader,
        hideLoader,
        setProgress,
      }}
    >
      {children}
      <GlobalLoaderOverlay />
    </LoadingContext.Provider>
  );
}

export function useGlobalLoader() {
  return useContext(LoadingContext);
}

/**
 * Small floating loader for background work
 */
function GlobalLoaderOverlay() {
  const { isLoading, loadingText, detailText, progress } = useGlobalLoader();

  if (!isLoading) return null;

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 pointer-events-none animate-in fade-in slide-in-from-top-4 duration-200">
      <div className="flex items-center gap-3 px-4 py-2.5 bg-card/90 backdrop-blur-xl border border-slate-700/80 rounded-xl shadow-2xl text-slate-100 min-w-[280px] max-w-[480px]">
        <OperonMark motion="loop" className="h-7 w-7 text-foreground" />

        {/* Text Details */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-tight text-slate-100 truncate">
              {loadingText}
            </span>
            {progress !== null && (
              <span className="text-[10px] font-mono text-foreground font-semibold shrink-0">
                {Math.round(progress)}%
              </span>
            )}
          </div>
          {detailText && (
            <p className="text-[11px] text-slate-400 truncate mt-0.5 font-medium">
              {detailText}
            </p>
          )}

          {/* Progress Bar (Determinate or Indeterminate) */}
          <div className="w-full bg-slate-800/80 h-1 rounded-full overflow-hidden mt-1.5 border border-slate-700/50">
            {progress !== null ? (
              <div
                className="bg-foreground h-full transition-all duration-200"
                style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
              />
            ) : (
              <div className="bg-foreground h-full w-1/2 animate-shimmer rounded-full" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
