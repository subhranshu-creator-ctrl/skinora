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

interface GlowAi4UAppShellProps {
  initialData: DashboardPayload | null;
  initialScreen: GlowScreenId;
  hasExplicitScreen?: boolean;
  forceOnboarding?: boolean;
}

function resolveInitialScreen(
  data: DashboardPayload | null,
  requestedScreen: GlowScreenId,
  forceOnboarding: boolean,
  hasExplicitScreen = false
): GlowScreenId {
  if (!data) return 1;
  if (hasExplicitScreen) {
    return requestedScreen;
  }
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

export function GlowAi4UAppShell({
  initialData,
  initialScreen,
  hasExplicitScreen = false,
  forceOnboarding = false,
}: GlowAi4UAppShellProps) {
  const router = useRouter();
  const { isOnline } = usePwa();

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(initialData);
  const [screen, setScreen] = useState<GlowScreenId>(() =>
    resolveInitialScreen(initialData, initialScreen, forceOnboarding, hasExplicitScreen)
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

  // Unauthenticated experience: Screen 01 Welcome + GlowAi4U Sign In / Sign Up
  if (!dashboard) {
    return <AppAuthView onAuthenticated={handleAuthenticated} />;
  }

  const user = dashboard.user;
  const showBottomNav = GLOW_NAV_SCREENS.has(screen);

  return (
    <div
      data-testid="glowai4u-app-shell"
      className="min-h-dvh w-full font-glow-sans text-[#241F1A] flex items-center justify-center lg:p-6 bg-[linear-gradient(145deg,#F3ECE0_0%,#FAF7F1_50%,#EFE7D6_100%)]"
    >
      {/* Desktop Studio Navigator */}
      <aside className="hidden lg:flex flex-col w-72 h-[852px] mr-9 bg-white/90 backdrop-blur-md rounded-[28px] shadow-[0_18px_48px_-16px_rgba(36,31,26,0.12)] border border-[#E6DEC8] overflow-hidden shrink-0">
        <div className="p-5 border-b border-[#E6DEC8] bg-[#FAF6EC]">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/glowai4u-emblem.png"
              alt="GlowAi4U emblem"
              className="w-10 h-10 rounded-full object-contain border border-[#C5A477]/60 bg-[#FAF7F1] p-0.5 shadow-sm"
            />
            <div>
              <p className="font-glow-serif italic font-semibold text-lg leading-tight text-[#241F1A]">
                GlowAi4U
              </p>
              <p className="text-[10px] tracking-[0.12em] uppercase text-[#8D6E42] font-medium">
                Skin Intelligence App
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
                className={`cursor-pointer w-full text-left px-3 py-2 rounded-xl transition flex items-center justify-between border ${
                  active
                    ? "bg-[#FBF6EC] border-[#C5A477]/65 text-[#8D6E42] font-semibold"
                    : "border-transparent text-[#6E6559] hover:bg-[#FAF7F1] hover:text-[#241F1A]"
                }`}
              >
                <span>{item.label}</span>
                <IconChevronRight className="w-3.5 h-3.5 opacity-60" />
              </button>
            );
          })}
        </div>

        <div className="p-3.5 border-t border-[#E6DEC8] bg-[#FAF7F1] text-[11px] text-[#6E6559] flex items-center justify-between">
          <span className="font-medium text-[#241F1A]">
            {user.unlimitedAccess
              ? "Unlimited Access"
              : `B:${user.basicCredits} · A:${user.advancedCredits} Credits`}
          </span>
          <span
            className={`px-2.5 py-0.5 rounded-full font-semibold ${
              isOnline
                ? "bg-[#E9F3EE] text-[#437C63]"
                : "bg-[#F8EDE4] text-[#9E7B42]"
            }`}
          >
            {isOnline ? "Live Sync" : "Offline"}
          </span>
        </div>
      </aside>

      {/* Main Mobile / Tablet App Frame */}
      <main className="relative w-full h-[100dvh] md:max-w-[440px] md:h-[min(868px,calc(100dvh-2rem))] md:rounded-[38px] lg:w-[412px] lg:h-[852px] lg:rounded-[42px] md:shadow-[0_28px_80px_-20px_rgba(36,31,26,0.22),0_0_0_1px_rgba(197,164,119,0.45)] lg:shadow-[0_28px_80px_-20px_rgba(36,31,26,0.25),0_0_0_9px_#241F1A,0_0_0_11px_rgba(197,164,119,0.5)] bg-[#FAF7F1] flex flex-col overflow-hidden">
        {/* Desktop Cosmetic Status Bar */}
        <div className="hidden lg:flex items-center justify-between px-7 pt-3 pb-1 text-[11px] font-semibold text-[#241F1A] shrink-0 z-30">
          <span>9:41</span>
          <div className="w-24 h-6 bg-[#241F1A] rounded-full" />
          <div className="flex items-center gap-1.5">
            <IconWifi className="w-3.5 h-3.5" />
            <IconBatteryFull className="w-4 h-4" />
          </div>
        </div>

        {/* Floating In-App Toast */}
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-50 bg-[#241F1A] text-[#FAF7F1] border border-[#C5A477]/50 text-xs font-medium px-4 py-2 rounded-full shadow-lg whitespace-nowrap transition-all duration-300 ${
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
              className="flex flex-col justify-between min-h-full px-6 py-8 bg-gradient-to-b from-[#F4EDE0]/75 via-[#FAF7F1] to-[#FAF7F1] text-center"
            >
              <div className="flex flex-col items-center gap-2.5 mx-auto">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/glowai4u-logo.png"
                  alt="GlowAi4U official logo"
                  className="h-14 w-auto object-contain"
                />
                <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8D6E42]">
                  YOUR SKIN, YOUR HAIR, OUR SCIENCE
                </span>
              </div>

              <div className="bg-white rounded-3xl p-6 border border-[#E6DEC8] shadow-[0_12px_32px_-14px_rgba(36,31,26,0.08)] space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8D6E42]">
                  Member Studio
                </p>
                <h1 className="font-glow-serif text-[28px] leading-tight font-semibold text-[#241F1A]">
                  Welcome back, {user.name.split(" ")[0] || "Member"}
                </h1>
                <p className="text-xs text-[#6E6559] leading-relaxed">
                  Signed in as {user.email}. Continue to your personalised skin
                  dashboard or revisit your onboarding questionnaire.
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => navigate(13)}
                  className="cursor-pointer w-full py-3.5 rounded-2xl bg-[#241F1A] hover:bg-[#383028] text-[#FAF7F1] border border-[#C5A477]/45 font-semibold text-sm shadow-[0_12px_28px_-10px_rgba(36,31,26,0.35)] transition"
                >
                  Open Skin Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => navigate(2)}
                  className="cursor-pointer w-full py-3 rounded-2xl bg-white border border-[#E6DEC8] hover:border-[#C5A477] text-xs font-semibold text-[#241F1A] transition"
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
            className="absolute bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E6DEC8] px-4 pt-2 pb-[max(14px,env(safe-area-inset-bottom))] lg:pb-4 flex items-center justify-around shadow-[0_-8px_24px_-14px_rgba(36,31,26,0.12)]"
          >
            <button
              type="button"
              data-testid="app-nav-home"
              onClick={() => navigate(13)}
              className={`cursor-pointer flex flex-col items-center gap-1 text-[10px] font-medium transition ${
                screen === 13 || screen === 14 || screen === 15
                  ? "text-[#8D6E42] font-semibold"
                  : "text-[#6E6559]"
              }`}
            >
              <IconHome />
              <span>Home</span>
            </button>

            <button
              type="button"
              data-testid="app-nav-progress"
              onClick={() => navigate(17)}
              className={`cursor-pointer flex flex-col items-center gap-1 text-[10px] font-medium transition ${
                screen === 17 ? "text-[#8D6E42] font-semibold" : "text-[#6E6559]"
              }`}
            >
              <IconLineChart />
              <span>History</span>
            </button>

            {/* Elevated Signature Espresso & Champagne Gold Scan CTA */}
            <button
              type="button"
              data-testid="app-nav-analysis"
              aria-label="Analyse my skin"
              onClick={() => navigate(11)}
              className="cursor-pointer -mt-7 w-14 h-14 rounded-2xl bg-[#241F1A] text-[#E6C896] border-2 border-[#C5A477] shadow-[0_12px_28px_-8px_rgba(36,31,26,0.45)] flex items-center justify-center active:scale-95 transition hover:bg-[#383028]"
            >
              <IconScanFace className="w-6 h-6" />
            </button>

            <button
              type="button"
              data-testid="app-nav-ai"
              onClick={() => navigate(16)}
              className={`cursor-pointer flex flex-col items-center gap-1 text-[10px] font-medium transition ${
                screen === 16 ? "text-[#8D6E42] font-semibold" : "text-[#6E6559]"
              }`}
            >
              <IconMessageCircle />
              <span>EDITH</span>
            </button>

            <button
              type="button"
              data-testid="app-nav-profile"
              onClick={() => navigate(19)}
              className={`cursor-pointer flex flex-col items-center gap-1 text-[10px] font-medium transition ${
                screen === 19 ? "text-[#8D6E42] font-semibold" : "text-[#6E6559]"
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
