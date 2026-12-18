"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AlbaModal } from "@/components/AlbaModal";
import { CloseIcon, MenuIcon } from "@/components/Icons";
import { getPrefersReducedMotion, subscribeScroll } from "@/lib/scrollMotion";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";

interface NavItem {
  label: string;
  href: string;
  sectionId?: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Home", href: "/#home", sectionId: "home" },
  { label: "AI Analysis", href: "/#skin", sectionId: "skin" },
  { label: "Pricing", href: "/#pricing", sectionId: "pricing" },
  { label: "Products", href: "/#products", sectionId: "products" },
  { label: "Consult", href: "/#consult", sectionId: "consult" },
];

const ABOUT_NAV_ITEM: NavItem = { label: "About Us", href: "/about" };

export function LandingNavbar() {
  const pathname = usePathname();
  const router = useRouter();
  const isHome = pathname === "/";

  const [scrolled, setScrolled] = useState(false);
  const [activeHref, setActiveHref] = useState<string>(
    pathname === "/about"
      ? "/about"
      : pathname.startsWith("/ai-analysis")
        ? "/#skin"
        : "/#home"
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [userDisplay, setUserDisplay] = useState<string>("");

  const headerRef = useRef<HTMLElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const scrollLockRef = useRef<{ href: string; until: number } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { authenticated?: boolean; user?: { name?: string; email?: string } | null } | null) => {
        if (active) {
          setAuthenticated(Boolean(data?.authenticated));
          setUserDisplay(data?.user?.name || data?.user?.email || "");
        }
      })
      .catch(() => {});

    let unsubscribeAuth: (() => void) | null = null;
    if (getSupabaseConfig().configured) {
      try {
        const supabase = createClient();
        const {
          data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, session) => {
          if (!active) return;
          setAuthenticated(Boolean(session?.user));
          const metaName =
            typeof session?.user?.user_metadata?.full_name === "string"
              ? session.user.user_metadata.full_name
              : "";
          setUserDisplay(metaName || session?.user?.email || "");
        });
        unsubscribeAuth = () => subscription.unsubscribe();
      } catch {
        // Ignore if browser env unavailable
      }
    }

    return () => {
      active = false;
      unsubscribeAuth?.();
    };
  }, [pathname]);

  useEffect(() => {
    const updateHeaderState = () => {
      setScrolled(window.scrollY > 24);

      if (!isHome) {
        if (pathname === "/about") {
          setActiveHref("/about");
        } else if (pathname.startsWith("/ai-analysis")) {
          setActiveHref("/#skin");
        } else {
          setActiveHref("");
        }
        return;
      }

      if (scrollLockRef.current) {
        if (Date.now() < scrollLockRef.current.until) {
          setActiveHref(scrollLockRef.current.href);
          return;
        }
        scrollLockRef.current = null;
      }

      const headerHeight = headerRef.current?.getBoundingClientRect().height ?? 80;
      const triggerLine = headerHeight + Math.min(110, window.innerHeight * 0.16);

      const sections = NAV_ITEMS.flatMap((item) => {
        if (!item.sectionId) return [];
        const el = document.getElementById(item.sectionId);
        if (!el) return [];
        return [{ href: item.href as string, top: el.getBoundingClientRect().top }];
      }).sort((a, b) => a.top - b.top);

      if (sections.length === 0) return;

      const atPageBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 24;

      if (atPageBottom) {
        setActiveHref(sections[sections.length - 1].href);
        return;
      }

      const passed = sections.filter((section) => section.top <= triggerLine);
      if (passed.length > 0) {
        setActiveHref(passed[passed.length - 1].href);
      } else {
        setActiveHref("/#home");
      }
    };

    updateHeaderState();
    const unsubscribe = subscribeScroll(updateHeaderState);
    return () => unsubscribe();
  }, [isHome, pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  const handleNavClick = (
    item: NavItem,
    event: React.MouseEvent<HTMLAnchorElement>
  ) => {
    setDrawerOpen(false);

    if (!item.sectionId) {
      return;
    }

    if (!isHome) {
      return;
    }

    const targetEl = document.getElementById(item.sectionId);
    if (!targetEl) return;

    event.preventDefault();
    const reduced = getPrefersReducedMotion();
    const headerHeight = headerRef.current?.getBoundingClientRect().height ?? 80;
    const targetTop =
      item.sectionId === "home"
        ? 0
        : Math.max(
            0,
            targetEl.getBoundingClientRect().top + window.scrollY - headerHeight + 2
          );

    setActiveHref(item.href);
    scrollLockRef.current = reduced
      ? null
      : { href: item.href, until: Date.now() + 850 };

    window.scrollTo({
      top: targetTop,
      behavior: reduced ? "auto" : "smooth",
    });

    const nextHash = `#${item.sectionId}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, "", nextHash);
    }
  };

  const handleSignOut = async () => {
    setDrawerOpen(false);
    if (getSupabaseConfig().configured) {
      try {
        const supabase = createClient();
        await supabase.auth.signOut();
      } catch {
        // Fallback to server cookie clear
      }
    }
    await fetch("/api/auth/signout", {
      method: "POST",
      credentials: "same-origin",
    });
    setAuthenticated(false);
    setUserDisplay("");
    if (pathname.startsWith("/ai-analysis/dashboard")) {
      router.push("/ai-analysis");
    }
    router.refresh();
  };

  return (
    <>
    <header
      ref={headerRef}
      id="site-header"
      className={`sticky top-0 z-40 w-full transition-all duration-300 ease-out backdrop-blur-md ${
        scrolled
          ? "bg-surface/95 border-b border-[#C5A47A]/45 shadow-[0_2px_18px_-8px_rgba(41,43,37,0.12)]"
          : "bg-surface/95 border-b border-outline-variant/35"
      }`}
    >
      <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-8 xl:px-10 2xl:px-16 py-3.5 lg:py-4 flex items-center justify-between gap-4 lg:gap-6">
        {/* LEFT: SKINBEAUTY Emblem, Wordmark & Tagline */}
        <Link
          href="/#home"
          onClick={(e) => handleNavClick(NAV_ITEMS[0], e)}
          aria-label="SKINBEAUTY — Your Glow, Your Journey, Our Care"
          className="inline-flex items-center gap-2.5 sm:gap-3.5 shrink-0 group focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        >
          <Image
            src="/images/skinbeauty-emblem.png"
            alt=""
            width={512}
            height={444}
            priority
            aria-hidden="true"
            className="h-10 w-auto sm:h-11 lg:h-[50px] shrink-0 object-contain select-none transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]"
          />
          <span className="flex flex-col justify-center">
            <span className="font-display uppercase text-[21px] sm:text-[25px] lg:text-[28px] font-medium tracking-[0.14em] leading-none text-on-surface">
              SKINBEAUTY
            </span>
            <span className="mt-1 sm:mt-1.5 font-tagline uppercase text-[7.5px] min-[360px]:text-[8px] sm:text-[9px] lg:text-[9.5px] font-medium tracking-[0.12em] min-[360px]:tracking-[0.15em] sm:tracking-[0.2em] leading-none text-[#7A6448] whitespace-nowrap">
              YOUR GLOW, YOUR JOURNEY, OUR CARE
            </span>
          </span>
        </Link>

        {/* RIGHT: Desktop Navigation + Auth Actions */}
        <div className="hidden lg:flex items-center gap-4 xl:gap-6 2xl:gap-9">
          <nav
            aria-label="Primary Navigation"
            className="flex items-center gap-4 xl:gap-5 2xl:gap-7"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeHref === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={(e) => handleNavClick(item, e)}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative inline-flex items-center py-1 whitespace-nowrap font-tagline text-[12.5px] tracking-[0.06em] transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary after:content-[''] after:absolute after:left-0 after:bottom-0 after:h-[1.5px] after:w-full after:bg-[#B89566] after:origin-left after:transition-transform after:duration-200 after:ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isActive
                      ? "font-medium text-on-surface after:scale-x-100"
                      : "font-normal text-on-surface/80 hover:text-[#7E6342] after:scale-x-0 hover:after:scale-x-100 focus-visible:after:scale-x-100"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setContactOpen(true);
              }}
              aria-expanded={contactOpen}
              className={`cursor-pointer relative inline-flex items-center py-1 whitespace-nowrap font-tagline text-[12.5px] tracking-[0.06em] transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary after:content-[''] after:absolute after:left-0 after:bottom-0 after:h-[1.5px] after:w-full after:bg-[#B89566] after:origin-left after:transition-transform after:duration-200 after:ease-[cubic-bezier(0.22,1,0.36,1)] ${
                contactOpen
                  ? "font-medium text-on-surface after:scale-x-100"
                  : "font-normal text-on-surface/80 hover:text-[#7E6342] after:scale-x-0 hover:after:scale-x-100 focus-visible:after:scale-x-100"
              }`}
            >
              Contact Us
            </button>
            <Link
              href={ABOUT_NAV_ITEM.href}
              onClick={(e) => handleNavClick(ABOUT_NAV_ITEM, e)}
              aria-current={activeHref === "/about" ? "page" : undefined}
              className={`relative inline-flex items-center py-1 whitespace-nowrap font-tagline text-[12.5px] tracking-[0.06em] transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary after:content-[''] after:absolute after:left-0 after:bottom-0 after:h-[1.5px] after:w-full after:bg-[#B89566] after:origin-left after:transition-transform after:duration-200 after:ease-[cubic-bezier(0.22,1,0.36,1)] ${
                activeHref === "/about"
                  ? "font-medium text-on-surface after:scale-x-100"
                  : "font-normal text-on-surface/80 hover:text-[#7E6342] after:scale-x-0 hover:after:scale-x-100 focus-visible:after:scale-x-100"
              }`}
            >
              {ABOUT_NAV_ITEM.label}
            </Link>
          </nav>

          <div className="flex items-center gap-3 xl:gap-4 pl-2 border-l border-[#C5A47A]/35">
            {authenticated ? (
              <>
                {userDisplay && (
                  <span className="max-w-[140px] truncate font-tagline text-[12px] font-medium text-[#7A6448]">
                    {userDisplay}
                  </span>
                )}
                <Link
                  href="/ai-analysis/dashboard"
                  className="whitespace-nowrap inline-flex items-center justify-center rounded-full px-4 py-2 font-tagline text-[12.5px] font-medium tracking-[0.05em] text-on-surface transition-colors duration-200 hover:text-[#7E6342] hover:bg-surface-container-low"
                >
                  Dashboard
                </Link>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="cursor-pointer whitespace-nowrap inline-flex items-center justify-center rounded-full bg-primary text-on-primary px-6 py-2.5 font-tagline text-[12.5px] font-medium tracking-[0.06em] border border-primary transition-all duration-200 hover:bg-[#3A3C34] hover:border-[#B89566]/60"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/signin"
                  onClick={() => setDrawerOpen(false)}
                  className="whitespace-nowrap inline-flex items-center justify-center rounded-full px-4 py-2 font-tagline text-[12.5px] font-medium tracking-[0.05em] text-on-surface transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#7E6342] hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99]"
                >
                  Sign In
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setDrawerOpen(false)}
                  className="whitespace-nowrap inline-flex items-center justify-center rounded-full bg-primary text-on-primary px-6 py-2.5 font-tagline text-[12.5px] font-medium tracking-[0.06em] border border-primary transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#3A3C34] hover:border-[#B89566]/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99]"
                >
                  Sign Up
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Compact Mobile Nav Trigger */}
        <div className="flex lg:hidden items-center gap-2.5 shrink-0">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            aria-label={
              drawerOpen ? "Close navigation menu" : "Open navigation menu"
            }
            aria-expanded={drawerOpen}
            aria-controls="mobile-drawer"
            className="inline-flex cursor-pointer items-center justify-center w-10 h-10 rounded-full border border-[#C5A47A]/55 bg-surface-container-lowest/60 text-on-surface transition-colors duration-200 hover:bg-surface-container hover:border-[#B89566] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.98]"
          >
            {drawerOpen ? (
              <CloseIcon className="h-[18px] w-[18px]" />
            ) : (
              <MenuIcon className="h-[18px] w-[18px]" />
            )}
          </button>
        </div>
      </div>

      {/* Collapsible Mobile Nav Drawer */}
      {drawerOpen && (
        <nav
          id="mobile-drawer"
          aria-label="Mobile Navigation"
          className="lg:hidden px-5 sm:px-8 pb-6 pt-3 border-b border-[#C5A47A]/40 bg-surface-container-low"
        >
          <div className="flex flex-col gap-1.5">
            {NAV_ITEMS.map((item) => {
              const isActive = activeHref === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={(e) => handleNavClick(item, e)}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex items-center justify-between py-2.5 px-2 rounded-md font-tagline text-[14px] tracking-[0.05em] transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                    isActive
                      ? "font-medium text-on-surface bg-surface/70"
                      : "text-on-surface/85 hover:text-[#7E6342] hover:bg-surface/40"
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-[#B89566]"
                    />
                  )}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setContactOpen(true);
              }}
              aria-expanded={contactOpen}
              className={`cursor-pointer w-full text-left flex items-center justify-between py-2.5 px-2 rounded-md font-tagline text-[14px] tracking-[0.05em] transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                contactOpen
                  ? "font-medium text-on-surface bg-surface/70"
                  : "text-on-surface/85 hover:text-[#7E6342] hover:bg-surface/40"
              }`}
            >
              <span>Contact Us</span>
            </button>
            <Link
              href={ABOUT_NAV_ITEM.href}
              onClick={(e) => handleNavClick(ABOUT_NAV_ITEM, e)}
              aria-current={activeHref === "/about" ? "page" : undefined}
              className={`flex items-center justify-between py-2.5 px-2 rounded-md font-tagline text-[14px] tracking-[0.05em] transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                activeHref === "/about"
                  ? "font-medium text-on-surface bg-surface/70"
                  : "text-on-surface/85 hover:text-[#7E6342] hover:bg-surface/40"
              }`}
            >
              <span>{ABOUT_NAV_ITEM.label}</span>
              {activeHref === "/about" && (
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-[#B89566]"
                />
              )}
            </Link>
            <div className="pt-4 mt-2 border-t border-[#C5A47A]/35 flex flex-col gap-2.5">
              {authenticated && userDisplay && (
                <span className="px-2 font-tagline text-[12px] text-[#7A6448] truncate">
                  Signed in as {userDisplay}
                </span>
              )}
              <div className="flex items-center gap-3">
              {authenticated ? (
                <>
                  <Link
                    href="/ai-analysis/dashboard"
                    onClick={() => setDrawerOpen(false)}
                    className="inline-flex flex-1 items-center justify-center rounded-full border border-[#C5A47A]/60 px-5 py-2.5 font-tagline text-[13px] font-medium tracking-[0.05em] text-on-surface hover:bg-surface-container"
                  >
                    Dashboard
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="cursor-pointer inline-flex flex-1 items-center justify-center rounded-full bg-primary text-on-primary px-5 py-2.5 font-tagline text-[13px] font-medium tracking-[0.06em] hover:bg-[#3A3C34]"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/signin"
                    onClick={() => setDrawerOpen(false)}
                    className="inline-flex flex-1 items-center justify-center rounded-full border border-[#C5A47A]/60 px-5 py-2.5 font-tagline text-[13px] font-medium tracking-[0.05em] text-on-surface transition-colors duration-200 hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    Sign In
                  </Link>
                  <Link
                    href="/signup"
                    onClick={() => setDrawerOpen(false)}
                    className="inline-flex flex-1 items-center justify-center rounded-full bg-primary text-on-primary px-5 py-2.5 font-tagline text-[13px] font-medium tracking-[0.06em] transition-colors duration-200 hover:bg-[#3A3C34] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    Sign Up
                  </Link>
                </>
              )}
              </div>
            </div>
          </div>
        </nav>
      )}
    </header>
    <AlbaModal
      dialog={contactOpen ? { type: "contact" } : null}
      onClose={() => setContactOpen(false)}
    />
    </>
  );
}
