"use client";

import { useEffect, useRef, useState } from "react";
import { AlbaLogoMark, CloseIcon, MenuIcon } from "@/components/Icons";

const NAV_ITEMS = [
  { label: "Home", href: "#home" },
  { label: "Skin", href: "#skin" },
  { label: "Hair", href: "#hair" },
  { label: "AI Care", href: "#ai-care" },
  { label: "About", href: "#about" },
];

export function LandingNavbar() {
  const [scrolled, setScrolled] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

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

  return (
    <header
      id="site-header"
      className={`sticky top-0 z-40 w-full transition-colors duration-300 ease-out ${
        scrolled
          ? "bg-surface/95 border-b border-outline-variant/50"
          : "bg-surface/0"
      }`}
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-5 flex items-center justify-between gap-8">
        {/* LEFT: skinbeauty Brand Logo */}
        <a
          href="#home"
          onClick={() => setDrawerOpen(false)}
          aria-label="skinbeauty Home"
          className="inline-flex items-center gap-3 group focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        >
          <AlbaLogoMark className="text-on-surface transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105" />
          <span className="font-display text-headline-md tracking-tight text-on-surface">
            skinbeauty
          </span>
        </a>

        {/* CENTRE / RIGHT Navigation + Sign In & Sign Up */}
        <div className="hidden md:flex items-center gap-10 lg:gap-14">
          <nav
            aria-label="Primary Navigation"
            className="flex items-center gap-8 lg:gap-10"
          >
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="nav-link font-body text-label-md text-on-surface transition-colors duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-3 lg:gap-4">
            <a
              href="#get-started"
              className="inline-flex items-center justify-center rounded-full px-4 py-2 font-body text-label-md text-on-surface transition-colors duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99]"
            >
              Sign In
            </a>
            <a
              href="#get-started"
              className="inline-flex items-center justify-center rounded-full bg-primary text-on-primary px-6 py-2.5 font-body text-label-md transition-colors duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99]"
            >
              Sign Up
            </a>
          </div>
        </div>

        {/* Compact Mobile Nav Trigger */}
        <div className="flex md:hidden items-center gap-2.5">
          <a
            href="#get-started"
            onClick={() => setDrawerOpen(false)}
            className="inline-flex items-center justify-center rounded-full bg-primary text-on-primary px-4 py-2 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99]"
          >
            Sign Up
          </a>
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            aria-label={
              drawerOpen ? "Close navigation menu" : "Open navigation menu"
            }
            aria-expanded={drawerOpen}
            aria-controls="mobile-drawer"
            className="inline-flex cursor-pointer items-center justify-center w-10 h-10 rounded-full border border-outline-variant text-on-surface transition-colors duration-[220ms] hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.98]"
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
          className="md:hidden px-6 pb-6 pt-2 border-b border-outline-variant bg-surface-container-low"
        >
          <div className="flex flex-col gap-3">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setDrawerOpen(false)}
                className="py-1.5 font-body text-body-lg text-on-surface transition-colors hover:text-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {item.label}
              </a>
            ))}
            <div className="pt-3 mt-1 border-t border-outline-variant/60 flex items-center gap-3">
              <a
                href="#get-started"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex items-center justify-center rounded-full border border-outline-variant px-5 py-2 font-body text-label-md text-on-surface transition-colors duration-[220ms] hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Sign In
              </a>
              <a
                href="#get-started"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex items-center justify-center rounded-full bg-primary text-on-primary px-5 py-2 font-body text-label-md transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Sign Up
              </a>
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
