"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppAuthView } from "@/components/pwa-app/AppAuthView";
import { GlowDashboardScreens } from "@/components/pwa-app/GlowDashboardScreens";
import {
  IconBatteryFull,
  IconChevronRight,
  IconHome,
  IconLineChart,
  IconMessageCircle,
  IconScanFace,
  IconUser,
  IconWifi,
} from "@/components/pwa-app/GlowIcons";
import { GlowOnboardingFlow } from "@/components/pwa-app/GlowOnboardingFlow";
import { GlowProfileScreen } from "@/components/pwa-app/GlowProfileScreen";
import { GlowScannerFlow } from "@/components/pwa-app/GlowScannerFlow";
import { usePwa } from "@/components/PwaRuntimeProvider";
import {
  GLOW_NAV_SCREENS,
  GLOW_SCREENS,
  mapTabToGlowScreen,
  sanitizeAppTab,
  sanitizeGlowScreen,
  type GlowScreenId,
} from "@/lib/appSections";
import type { DashboardPayload } from "@/lib/dashboardData";
import type { PublicUser, StoredAnalysis } from "@/lib/serverStore";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";

interface SkinbeautyAppShellProps {
  initialData: DashboardPayload | null;
  initialScreen: GlowScreenId;
  forceOnboarding?: boolean;
}

function resolveInitialScreen(
  data: DashboardPayload | null,
  requestedScreen: GlowScreenId,
  forceOnboarding: boolean
): GlowScreenId {
  if (!data) return 1;
  if (requestedScreen !== 13 && requestedScreen !== 1) {
    return requestedScreen;
  }
  const c = data.user.concerns;
  if (forceOnboarding) return 2;
  if (c && c.onboardingCompleted === false && typeof c.onboardingStep === "number") {
    return sanitizeGlowScreen(c.onboardingStep, 2);
  }
  if (!c?.onboardingCompleted && data.stats.totalSkinAnalyses === 0 && !c?.primaryGoal) {
    return 2;
  }
  return 13;
}

export function SkinbeautyAppShell({
  initialData,
  initialScreen,
  forceOnboarding = false,
}: SkinbeautyAppShellProps) {
  const router = useRouter();
  const { isOnline } = usePwa();

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(initialData);
  const [screen, setScreen] = useState<GlowScreenId>(() =>
    resolveInitialScreen(initialData, initialScreen, forceOnboarding)
  );
  const [selectedReportId, setSelectedReportId] = useState<string>(() => {
    const firstSkin = initialData?.history.find((h) => h.domain === "skin");
    return firstSkin?.id ?? "";
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const rawScreen = params.get("screen");
      const rawTab = params.get("tab");
      if (rawScreen) {
        setScreen(sanitizeGlowScreen(rawScreen, 13));
      } else if (rawTab) {
        setScreen(mapTabToGlowScreen(sanitizeAppTab(rawTab)));
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback((nextScreen: GlowScreenId) => {
    setScreen(nextScreen);
    if (viewportRef.current) {
      viewportRef.current.scrollTop = 0;
    }
    if (typeof window !== "undefined") {
      const url = nextScreen === 13 ? "/app" : `/app?screen=${nextScreen}`;
      window.history.pushState({ screen: nextScreen }, "", url);
    }
  }, []);

  const refreshDashboard = useCallback(async (): Promise<DashboardPayload | null> => {
    try {
      const res = await fetch("/api/dashboard", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return null;
      const payload = (await res.json()) as DashboardPayload;
      setDashboard(payload);
      return payload;
    } catch {
      return null;
    }
  }, []);

  const handleAuthenticated = useCallback(
    async (isNewRegistration: boolean) => {
      const fresh = await refreshDashboard();
      if (!fresh) {
        router.refresh();
        return;
      }
      if (isNewRegistration) {
        navigate(2);
      } else {
        navigate(resolveInitialScreen(fresh, 13, false));
      }
    },
    [navigate, refreshDashboard, router]
  );

  const handleUserUpdated = useCallback((updatedUser: PublicUser) => {
    setDashboard((prev) => (prev ? { ...prev, user: updatedUser } : prev));
  }, []);

  const handleAnalysisCompleted = useCallback(
    (saved: StoredAnalysis, updatedUser: PublicUser) => {
      setDashboard((prev) => (prev ? { ...prev, user: updatedUser } : prev));
      if (saved?.id) {
        setSelectedReportId(saved.id);
      }
      void refreshDashboard();
    },
    [refreshDashboard]
  );

  const handleSignOut = useCallback(async () => {
    const cfg = getSupabaseConfig();
    if (cfg.configured) {
      const supabase = createClient();
      await supabase.auth.signOut().catch(() => undefined);
    }
    await fetch("/api/auth/signout", {
      method: "POST",
      credentials: "same-origin",
    });
    setDashboard(null);
    setScreen(1);
    if (typeof window !== "undefined") {
      window.history.replaceState({}, "", "/app");
    }
    router.refresh();
  }, [router]);

  // Unauthenticated experience: Prototype Screen 01 Welcome + GlowAi4U Sign In / Sign Up
  if (!dashboard) {
    return <AppAuthView onAuthenticated={handleAuthenticated} />;
  }

  const user = dashboard.user;
  const showBottomNav = GLOW_NAV_SCREENS.has(screen);

  return (
    <div
      data-testid="skinbeauty-app-shell"
      className="min-h-dvh w-full font-glow-sans text-[#1C1A17] flex items-center justify-center lg:p-6 bg-[linear-gradient(135deg,#F5ECE3_0%,#FAF6F0_50%,#FDECE5_100%)]"
    >
      {/* Desktop Sidebar Quick-Jump Drawer matching attached HTML prototype */}
      <aside className="hidden lg:flex flex-col w-72 h-[844px] mr-10 bg-white/85 backdrop-blur-md rounded-3xl shadow-[0_8px_30px_-6px_rgba(28,26,23,0.05)] border border-[#EDE5DC] overflow-hidden shrink-0">
        <div className="p-5 border-b border-[#EDE5DC] bg-[#FDECE5]/40">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#D95D39] flex items-center justify-center text-white font-glow-serif font-bold text-lg shadow-sm">
              G
            </div>
            <div>
              <p className="font-glow-serif font-semibold text-base leading-tight text-[#1C1A17]">
                GlowAi4U
              </p>
              <p className="text-[11px] text-[#6E655F]">
                19-Screen Interactive PWA
              </p>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto no-scrollbar p-3 space-y-1 text-xs">
          {GLOW_SCREENS.map((item) => {
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`cursor-pointer w-full text-left px-3 py-2 rounded-xl transition flex items-center justify-between ${
                  active
                    ? "bg-[#FDECE5] text-[#D95D39] font-semibold"
                    : "text-[#6E655F] hover:bg-[#FAF6F0]"
                }`}
              >
                <span>{item.label}</span>
                <IconChevronRight className="w-3.5 h-3.5 opacity-60" />
              </button>
            );
          })}
        </div>

        <div className="p-3.5 border-t border-[#EDE5DC] bg-[#FAF6F0]/70 text-[11px] text-[#6E655F] flex items-center justify-between">
          <span>
            {user.unlimitedAccess
              ? "Unlimited Access"
              : `B:${user.basicCredits} · A:${user.advancedCredits} Credits`}
          </span>
          <span
            className={`px-2 py-0.5 rounded-full font-medium ${
              isOnline
                ? "bg-[#E8F3EE] text-[#4A8C6F]"
                : "bg-[#FDECE5] text-[#D95D39]"
            }`}
          >
            {isOnline ? "Live Sync" : "Offline"}
          </span>
        </div>
      </aside>

      {/* Main Mobile App Container */}
      <main className="relative w-full h-[100dvh] lg:w-[393px] lg:h-[844px] lg:rounded-[44px] lg:shadow-[0_28px_80px_-20px_rgba(28,26,23,0.22),0_0_0_10px_#1C1A17,0_0_0_12px_#3A3531] bg-[#FAF6F0] flex flex-col overflow-hidden">
        {/* Desktop Cosmetic Status Bar */}
        <div className="hidden lg:flex items-center justify-between px-7 pt-3 pb-1 text-[11px] font-semibold text-[#1C1A17] shrink-0 z-30">
          <span>9:41</span>
          <div className="w-24 h-6 bg-[#1C1A17] rounded-full" />
          <div className="flex items-center gap-1.5">
            <IconWifi className="w-3.5 h-3.5" />
            <IconBatteryFull className="w-4 h-4" />
          </div>
        </div>

        {/* Floating In-App Toast */}
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-50 bg-[#1C1A17] text-white text-xs font-medium px-4 py-2 rounded-full shadow-lg whitespace-nowrap transition-all duration-300 ${
            toastMsg ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-4"
          }`}
        >
          {toastMsg || ""}
        </div>

        {/* Scrollable Screen Viewport */}
        <div
          ref={viewportRef}
          className="relative flex-1 overflow-y-auto no-scrollbar flex flex-col"
        >
          {/* Screen 01 shortcut when authenticated */}
          {screen === 1 && (
            <section
              data-testid="glow-screen-1"
              className="flex flex-col justify-between min-h-full px-6 py-8 bg-gradient-to-b from-[#FDECE5] via-[#FAF6F0] to-[#FAF6F0] text-center"
            >
              <div className="flex items-center gap-2 mx-auto">
                <div className="w-8 h-8 rounded-xl bg-[#D95D39] flex items-center justify-center text-white font-glow-serif font-bold text-lg">
                  G
                </div>
                <span className="font-glow-serif font-semibold text-xl text-[#1C1A17]">
                  GlowAi4U
                </span>
              </div>
              <div className="space-y-2">
                <h1 className="font-glow-serif text-[30px] leading-tight font-semibold text-[#1C1A17]">
                  Welcome, {user.name.split(" ")[0] || "Member"}
                </h1>
                <p className="text-xs text-[#6E655F]">
                  Signed in as {user.email}. Continue to your dashboard or update
                  your onboarding answers.
                </p>
              </div>
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => navigate(13)}
                  className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#D95D39] text-white font-semibold text-sm shadow-[0_12px_32px_-4px_rgba(217,93,57,0.35)]"
                >
                  Open Skin Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => navigate(2)}
                  className="cursor-pointer w-full py-3 rounded-2xl bg-white border border-[#EDE5DC] text-xs font-semibold text-[#1C1A17]"
                >
                  Update Skin Questionnaire
                </button>
              </div>
            </section>
          )}

          {screen >= 2 && screen <= 10 && (
            <GlowOnboardingFlow
              screen={screen}
              user={user}
              onNavigate={navigate}
              onUserUpdated={handleUserUpdated}
              onToast={showToast}
            />
          )}

          {(screen === 11 || screen === 12) && (
            <GlowScannerFlow
              screen={screen}
              user={user}
              onNavigate={navigate}
              onAnalysisCompleted={handleAnalysisCompleted}
              onToast={showToast}
            />
          )}

          {screen >= 13 && screen <= 18 && (
            <GlowDashboardScreens
              screen={screen}
              dashboard={dashboard}
              selectedReportId={selectedReportId}
              onSelectReport={setSelectedReportId}
              onNavigate={navigate}
              onRefreshDashboard={refreshDashboard}
              onToast={showToast}
            />
          )}

          {screen === 19 && (
            <GlowProfileScreen
              user={user}
              onNavigate={navigate}
              onUserUpdated={handleUserUpdated}
              onSignOut={handleSignOut}
              onToast={showToast}
            />
          )}
        </div>

        {/* Bottom Navigation Bar (Visible on main app screens 13-17 & 19) */}
        {showBottomNav && (
          <nav
            aria-label="GlowAi4U App Navigation"
            data-testid="app-bottom-nav"
            className="absolute bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#EDE5DC] px-4 pt-2 pb-[max(16px,env(safe-area-inset-bottom))] lg:pb-5 flex items-center justify-around"
          >
            <button
              type="button"
              data-testid="app-nav-home"
              onClick={() => navigate(13)}
              className={`cursor-pointer flex flex-col items-center gap-1 text-[10px] font-medium ${
                screen === 13 || screen === 14 || screen === 15
                  ? "text-[#D95D39]"
                  : "text-[#6E655F]"
              }`}
            >
              <IconHome />
              <span>Home</span>
            </button>

            <button
              type="button"
              data-testid="app-nav-progress"
              onClick={() => navigate(17)}
              className={`cursor-pointer flex flex-col items-center gap-1 text-[10px] font-medium ${
                screen === 17 ? "text-[#D95D39]" : "text-[#6E655F]"
              }`}
            >
              <IconLineChart />
              <span>History</span>
            </button>

            {/* Prominent Center Analyse CTA matching attached prototype */}
            <button
              type="button"
              data-testid="app-nav-analysis"
              aria-label="Analyse my skin"
              onClick={() => navigate(11)}
              className="cursor-pointer -mt-7 w-14 h-14 rounded-2xl bg-[#D95D39] text-white shadow-[0_12px_32px_-4px_rgba(217,93,57,0.45)] flex items-center justify-center active:scale-95 transition"
            >
              <IconScanFace className="w-6 h-6" />
            </button>

            <button
              type="button"
              data-testid="app-nav-ai"
              onClick={() => navigate(16)}
              className={`cursor-pointer flex flex-col items-center gap-1 text-[10px] font-medium ${
                screen === 16 ? "text-[#D95D39]" : "text-[#6E655F]"
              }`}
            >
              <IconMessageCircle />
              <span>AI Assistant</span>
            </button>

            <button
              type="button"
              data-testid="app-nav-profile"
              onClick={() => navigate(19)}
              className={`cursor-pointer flex flex-col items-center gap-1 text-[10px] font-medium ${
                screen === 19 ? "text-[#D95D39]" : "text-[#6E655F]"
              }`}
            >
              <IconUser />
              <span>Profile</span>
            </button>
          </nav>
        )}
      </main>
    </div>
  );
}
