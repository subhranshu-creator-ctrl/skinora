"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

declare global {
  interface Window {
    __sb4uDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
    __sb4uAppInstalled?: boolean;
  }
}

interface PwaContextValue {
  isStandalone: boolean;
  canInstallPrompt: boolean;
  isIos: boolean;
  isIosSafari: boolean;
  isOnline: boolean;
  updateAvailable: boolean;
  iosInstructionsOpen: boolean;
  setIosInstructionsOpen: (open: boolean) => void;
  promptInstall: () => Promise<"accepted" | "dismissed" | "ios" | "unavailable">;
  applyUpdate: () => void;
}

const PwaContext = createContext<PwaContextValue>({
  isStandalone: false,
  canInstallPrompt: false,
  isIos: false,
  isIosSafari: false,
  isOnline: true,
  updateAvailable: false,
  iosInstructionsOpen: false,
  setIosInstructionsOpen: () => {},
  promptInstall: async () => "unavailable",
  applyUpdate: () => {},
});

export function usePwa(): PwaContextValue {
  return useContext(PwaContext);
}

const DISMISS_SESSION_KEY = "sb4u_pwa_install_pill_dismissed";
const PROMPT_CONSUMED_EVENT = "sb4u:install-prompt-consumed";

function detectInstalledOrStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const standaloneMode =
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    window.matchMedia?.("(display-mode: window-controls-overlay)")?.matches ||
    window.matchMedia?.("(display-mode: minimal-ui)")?.matches;
  const iosStandalone = Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone
  );
  const androidTwa =
    typeof document !== "undefined" &&
    document.referrer.startsWith("android-app://");
  return Boolean(
    standaloneMode ||
      iosStandalone ||
      androidTwa ||
      window.__sb4uAppInstalled === true
  );
}

function detectIosDevice(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === "MacIntel" &&
      window.navigator.maxTouchPoints > 1)
  );
}

function detectIosSafari(): boolean {
  if (!detectIosDevice()) return false;
  const ua = window.navigator.userAgent || "";
  const isWebKit = /WebKit/i.test(ua);
  const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return Boolean(isWebKit && !isOtherIosBrowser);
}

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot() {
  return navigator.onLine;
}

function subscribeStandaloneStatus(callback: () => void) {
  const mqStandalone = window.matchMedia?.("(display-mode: standalone)");
  const mqMinimal = window.matchMedia?.("(display-mode: minimal-ui)");
  mqStandalone?.addEventListener?.("change", callback);
  mqMinimal?.addEventListener?.("change", callback);
  window.addEventListener("appinstalled", callback);
  window.addEventListener("sb4u:app-installed", callback);
  return () => {
    mqStandalone?.removeEventListener?.("change", callback);
    mqMinimal?.removeEventListener?.("change", callback);
    window.removeEventListener("appinstalled", callback);
    window.removeEventListener("sb4u:app-installed", callback);
  };
}

function subscribeDeferredPrompt(callback: () => void) {
  const onNativePrompt = (event: Event) => {
    event.preventDefault();
    window.__sb4uDeferredInstallPrompt = event as BeforeInstallPromptEvent;
    callback();
  };
  const onInstalled = () => {
    window.__sb4uDeferredInstallPrompt = null;
    window.__sb4uAppInstalled = true;
    callback();
  };

  window.addEventListener("beforeinstallprompt", onNativePrompt);
  window.addEventListener("sb4u:install-prompt-ready", callback);
  window.addEventListener(PROMPT_CONSUMED_EVENT, callback);
  window.addEventListener("appinstalled", onInstalled);
  window.addEventListener("sb4u:app-installed", callback);
  return () => {
    window.removeEventListener("beforeinstallprompt", onNativePrompt);
    window.removeEventListener("sb4u:install-prompt-ready", callback);
    window.removeEventListener(PROMPT_CONSUMED_EVENT, callback);
    window.removeEventListener("appinstalled", onInstalled);
    window.removeEventListener("sb4u:app-installed", callback);
  };
}

function getDeferredPromptSnapshot(): BeforeInstallPromptEvent | null {
  if (typeof window === "undefined") return null;
  return window.__sb4uDeferredInstallPrompt ?? null;
}

function subscribeNoop() {
  return () => {};
}

function getSessionPillDismissedSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(DISMISS_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function DownloadInstallIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M10 3v9.5" />
      <path d="M6.25 9.25L10 13l3.75-3.75" />
      <path d="M4 14.5v1a1.5 1.5 0 0 0 1.5 1.5h9a1.5 1.5 0 0 0 1.5-1.5v-1" />
    </svg>
  );
}

export function PwaRuntimeProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const deferredPrompt = useSyncExternalStore(
    subscribeDeferredPrompt,
    getDeferredPromptSnapshot,
    () => null
  );
  const isStandalone = useSyncExternalStore(
    subscribeStandaloneStatus,
    detectInstalledOrStandalone,
    () => false
  );
  const isIos = useSyncExternalStore(
    subscribeNoop,
    detectIosDevice,
    () => false
  );
  const isIosSafari = useSyncExternalStore(
    subscribeNoop,
    detectIosSafari,
    () => false
  );
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    () => true
  );
  const initialDismissed = useSyncExternalStore(
    subscribeNoop,
    getSessionPillDismissedSnapshot,
    () => false
  );

  const [installPillDismissed, setInstallPillDismissed] = useState(false);
  const [promptInProgress, setPromptInProgress] = useState(false);
  const [retryingConnection, setRetryingConnection] = useState(false);
  const [dismissedOfflineState, setDismissedOfflineState] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [iosInstructionsOpen, setIosInstructionsOpen] = useState(false);
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);
  const controllerChangedRef = useRef(false);

  const offlineDismissed = isOnline ? false : dismissedOfflineState;
  const pillHiddenForSession = installPillDismissed || initialDismissed;

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    let cancelled = false;

    const handleControllerChange = () => {
      if (controllerChangedRef.current) return;
      controllerChangedRef.current = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener(
      "controllerchange",
      handleControllerChange
    );

    const registerSw = async () => {
      try {
        const registration = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });
        if (cancelled) return;

        if (registration.waiting && navigator.serviceWorker.controller) {
          waitingWorkerRef.current = registration.waiting;
          setUpdateAvailable(true);
        }

        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          if (!installing) return;

          installing.addEventListener("statechange", () => {
            if (
              installing.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              waitingWorkerRef.current = installing;
              setUpdateAvailable(true);
              setUpdateDismissed(false);
            }
          });
        });

        void registration.update().catch(() => {});
      } catch {
        // Silent failure: website works normally if SW is unavailable
      }
    };

    void registerSw();

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        handleControllerChange
      );
    };
  }, []);

  const dismissInstallPill = useCallback(() => {
    setInstallPillDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_SESSION_KEY, "1");
    } catch {
      // Ignore storage unavailability
    }
  }, []);

  const promptInstall = useCallback(async () => {
    if (isStandalone) {
      return "unavailable" as const;
    }
    if (isIos) {
      setIosInstructionsOpen(true);
      return "ios" as const;
    }
    const currentPrompt =
      window.__sb4uDeferredInstallPrompt ?? deferredPrompt;
    if (currentPrompt) {
      setPromptInProgress(true);
      try {
        await currentPrompt.prompt();
        const choice = await currentPrompt.userChoice;
        window.__sb4uDeferredInstallPrompt = null;
        window.dispatchEvent(new CustomEvent(PROMPT_CONSUMED_EVENT));
        if (choice.outcome === "accepted") {
          setIosInstructionsOpen(false);
        } else {
          dismissInstallPill();
        }
        return choice.outcome;
      } catch {
        return "unavailable" as const;
      } finally {
        setPromptInProgress(false);
      }
    }
    return "unavailable" as const;
  }, [deferredPrompt, dismissInstallPill, isIos, isStandalone]);

  const applyUpdate = useCallback(() => {
    const waiting = waitingWorkerRef.current;
    if (waiting) {
      waiting.postMessage({ type: "SKIP_WAITING" });
    } else {
      window.location.reload();
    }
  }, []);

  const handleRetryConnectivity = useCallback(async () => {
    setRetryingConnection(true);
    try {
      const response = await fetch("/manifest.webmanifest", {
        method: "GET",
        cache: "no-store",
      });
      if (response.ok) {
        setDismissedOfflineState(true);
        window.dispatchEvent(new Event("online"));
      }
    } catch {
      // Remain offline until connectivity returns
    } finally {
      setRetryingConnection(false);
    }
  }, []);

  const inDedicatedApp = pathname?.startsWith("/app") ?? false;
  const showFloatingInstallPill =
    !inDedicatedApp &&
    !isStandalone &&
    !pillHiddenForSession &&
    isOnline &&
    !updateAvailable &&
    pathname !== "/offline" &&
    (Boolean(deferredPrompt) || isIos);

  const value = useMemo<PwaContextValue>(
    () => ({
      isStandalone,
      canInstallPrompt: Boolean(deferredPrompt),
      isIos,
      isIosSafari,
      isOnline,
      updateAvailable,
      iosInstructionsOpen,
      setIosInstructionsOpen,
      promptInstall,
      applyUpdate,
    }),
    [
      applyUpdate,
      deferredPrompt,
      iosInstructionsOpen,
      isIos,
      isIosSafari,
      isOnline,
      isStandalone,
      promptInstall,
      updateAvailable,
    ]
  );

  return (
    <PwaContext.Provider value={value}>
      {children}

      {/* Visible yet subtle Install Skinbeauty4u pill (never overlaps bottom-right ARIA) */}
      {showFloatingInstallPill && (
        <div
          data-testid="pwa-floating-install-pill"
          className="fixed bottom-[76px] left-4 sm:bottom-6 sm:left-6 z-40 inline-flex items-center rounded-full border border-[#C5A477]/80 bg-[#FAF8F2]/95 text-[#27211C] shadow-[0_12px_30px_-10px_rgba(39,33,28,0.28)] backdrop-blur-md transition-transform duration-200 hover:-translate-y-0.5"
        >
          <button
            type="button"
            disabled={promptInProgress}
            onClick={() => void promptInstall()}
            aria-label="Install Skinbeauty4u"
            className="cursor-pointer inline-flex items-center gap-2 pl-3.5 pr-2 py-2 font-body text-[12px] sm:text-[12.5px] font-medium text-[#27211C] hover:text-[#0F3D2E] disabled:opacity-60"
          >
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#27211C] text-[#FAF8F2]">
              <DownloadInstallIcon className="h-3 w-3" />
            </span>
            <span className="sm:hidden whitespace-nowrap">
              {promptInProgress ? "Installing..." : "Install App"}
            </span>
            <span className="hidden sm:inline whitespace-nowrap">
              {promptInProgress ? "Installing..." : "Install Skinbeauty4u"}
            </span>
          </button>
          <button
            type="button"
            onClick={dismissInstallPill}
            aria-label="Dismiss Install Skinbeauty4u option"
            className="cursor-pointer pr-3 pl-1 py-2 text-[11px] text-[#7A6448] hover:text-[#27211C] transition-colors"
          >
            ✕
          </button>
        </div>
      )}

      {/* Calm offline connectivity notice (never overlaps bottom-right ARIA button) */}
      {!isOnline && !offlineDismissed && pathname !== "/offline" && (
        <aside
          role="status"
          aria-live="polite"
          data-testid="pwa-offline-notice"
          className="fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-[380px] z-40 rounded-2xl border border-[#DFD1B4] bg-[#27211C] text-[#FAF8F2] px-4 py-3 shadow-xl flex flex-col gap-2"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-label text-[10px] uppercase tracking-[0.14em] text-[#D7BA89]">
                Offline Mode
              </p>
              <p className="font-body text-[12.5px] leading-snug text-[#FAF8F2]/90 mt-0.5">
                You are offline. Cached pages remain readable; live AI analysis and sync require internet.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDismissedOfflineState(true)}
              aria-label="Dismiss offline notice"
              className="cursor-pointer shrink-0 rounded-full px-2 py-0.5 text-[12px] text-[#FAF8F2]/70 hover:text-[#FAF8F2]"
            >
              ✕
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={retryingConnection}
              onClick={() => void handleRetryConnectivity()}
              className="cursor-pointer rounded-full bg-[#C5A477] text-[#1B1916] px-3.5 py-1 font-body text-[12px] font-medium hover:bg-[#D5B78E] disabled:opacity-60"
            >
              {retryingConnection ? "Checking..." : "Retry"}
            </button>
          </div>
        </aside>
      )}

      {/* Subtle App Update Prompt when new Service Worker version waits */}
      {updateAvailable && !updateDismissed && (
        <aside
          role="status"
          aria-live="polite"
          data-testid="pwa-update-notice"
          className="fixed bottom-4 left-4 sm:bottom-6 sm:left-6 z-40 max-w-[340px] rounded-2xl border border-[#C5A477]/70 bg-[#FAF8F2] text-[#27211C] px-4 py-3 shadow-xl flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="font-label text-[10px] uppercase tracking-[0.12em] text-[#0F3D2E]">
              App Update Ready
            </p>
            <p className="font-body text-[12.5px] text-[#4D4840] truncate">
              Refresh to load the latest Skinbeauty4u update.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={applyUpdate}
              className="cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] px-3 py-1 font-body text-[12px] font-medium hover:bg-[#3A312A]"
            >
              Update
            </button>
            <button
              type="button"
              onClick={() => setUpdateDismissed(true)}
              aria-label="Later"
              className="cursor-pointer rounded-full px-2 py-1 text-[12px] text-[#6B655D] hover:text-[#27211C]"
            >
              ✕
            </button>
          </div>
        </aside>
      )}

      {/* iOS Add to Home Screen Instructions Modal */}
      {iosInstructionsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          data-testid="pwa-ios-install-modal"
          className="fixed inset-0 z-50 bg-[#1B1916]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
        >
          <div className="w-full max-w-[440px] rounded-3xl border border-[#DFD1B4] bg-[#FAF8F2] p-6 text-[#27211C] shadow-2xl flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#E4DFD4] pb-3">
              <div>
                <span className="font-label text-[10px] uppercase tracking-[0.14em] text-[#7A6448]">
                  Install on iPhone or iPad
                </span>
                <h2
                  id="ios-install-title"
                  className="font-display text-[24px] text-[#27211C] leading-tight mt-0.5"
                >
                  Add Skinbeauty4u to Home Screen
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIosInstructionsOpen(false)}
                aria-label="Close installation guide"
                className="cursor-pointer rounded-full border border-[#D7D1C5] bg-[#FFFFFF] px-3 py-1 font-body text-[12px] text-[#27211C]"
              >
                Close
              </button>
            </div>

            {!isIosSafari && (
              <p className="rounded-xl border border-[#C5A477]/60 bg-[#F7F1E2] px-3.5 py-2.5 font-body text-[13px] text-[#5C4932]">
                For full-screen installation on iPhone or iPad, open this page in{" "}
                <strong className="text-[#27211C]">Safari</strong> first, then follow the steps below.
              </p>
            )}

            <ol className="flex flex-col gap-3 font-body text-[13.5px] text-[#4D4840]">
              <li className="rounded-xl border border-[#EAE5DA] bg-[#FFFFFF] p-3">
                <strong className="text-[#27211C]">1. Tap the Share button</strong>{" "}
                (square with upward arrow) in Safari&apos;s toolbar.
              </li>
              <li className="rounded-xl border border-[#EAE5DA] bg-[#FFFFFF] p-3">
                <strong className="text-[#27211C]">2. Tap &ldquo;Add to Home Screen&rdquo;</strong>{" "}
                from the share menu.
              </li>
              <li className="rounded-xl border border-[#EAE5DA] bg-[#FFFFFF] p-3">
                <strong className="text-[#27211C]">3. Tap &ldquo;Add&rdquo;</strong>{" "}
                in the top corner to install Skinbeauty4u as an app.
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setIosInstructionsOpen(false)}
              className="cursor-pointer w-full rounded-full bg-[#27211C] text-[#FAF8F2] py-2.5 font-body text-[13.5px] font-medium hover:bg-[#3A312A]"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </PwaContext.Provider>
  );
}
