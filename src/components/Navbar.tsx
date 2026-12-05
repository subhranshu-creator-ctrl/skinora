"use client";

import { useState } from "react";
import { MaterialIcon } from "@/components/Icons";
import { MODAL_PRESETS, NAV_LINKS, type ModalContent } from "@/data/homepage";

interface NavbarProps {
  onOpenModal: (content: ModalContent) => void;
}

export function Navbar({ onOpenModal }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleMobileAction = (content: ModalContent) => {
    setMobileOpen(false);
    onOpenModal(content);
  };

  return (
    <header className="sticky top-0 z-40 bg-surface border-b border-outline-variant">
      <div className="max-w-[1280px] mx-auto px-gutter-lg lg:px-gutter-xl h-20 flex items-center justify-between gap-6">
        {/* Brand Logo */}
        <a
          href="#home"
          className="font-display text-headline-sm tracking-widest uppercase text-on-surface hover:opacity-75 transition-opacity duration-[180ms] ease-out"
        >
          SKINORA
        </a>

        {/* Desktop Navigation Links */}
        <nav aria-label="Primary" className="hidden lg:flex items-center gap-10">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className={`font-label text-label-lg transition-colors duration-[180ms] ease-out ${
                link.active
                  ? "text-on-surface hover:text-on-surface-variant"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Desktop Auth / CTA Actions */}
        <div className="hidden lg:flex items-center gap-4">
          <button
            type="button"
            onClick={() => onOpenModal(MODAL_PRESETS.login)}
            className="inline-flex cursor-pointer items-center justify-center rounded-full bg-transparent text-on-surface px-4 py-2 font-label text-label-lg transition-colors duration-[180ms] ease-out hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => onOpenModal(MODAL_PRESETS.getStarted)}
            className="inline-flex cursor-pointer items-center justify-center rounded-full bg-primary text-on-primary px-6 py-2.5 font-label text-label-lg transition-colors duration-[180ms] ease-out hover:bg-on-surface-variant focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90"
          >
            Get Started
          </button>
        </div>

        {/* Mobile Menu Button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
          aria-controls="mobile-menu"
          className="lg:hidden inline-flex cursor-pointer items-center justify-center w-10 h-10 rounded-full border border-outline-variant bg-surface-container-lowest text-on-surface transition-colors duration-[180ms] ease-out hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <MaterialIcon name={mobileOpen ? "close" : "menu"} className="h-5 w-5" />
        </button>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div
          id="mobile-menu"
          className="lg:hidden border-t border-outline-variant bg-surface-container-lowest"
        >
          <nav
            aria-label="Mobile"
            className="max-w-[1280px] mx-auto px-gutter-lg py-6 flex flex-col gap-4"
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className={`font-body text-body-md py-1 ${
                  link.active ? "text-on-surface" : "text-on-surface-variant"
                }`}
              >
                {link.label}
              </a>
            ))}
            <div className="pt-4 border-t border-outline-variant flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => handleMobileAction(MODAL_PRESETS.login)}
                className="inline-flex cursor-pointer items-center justify-center rounded-full border border-outline-variant bg-transparent text-on-surface px-6 py-3 font-label text-label-lg transition-colors duration-[180ms] ease-out hover:bg-surface-container-low"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => handleMobileAction(MODAL_PRESETS.getStarted)}
                className="inline-flex cursor-pointer items-center justify-center rounded-full bg-primary text-on-primary px-6 py-3 font-label text-label-lg transition-colors duration-[180ms] ease-out hover:bg-on-surface-variant"
              >
                Get Started
              </button>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
