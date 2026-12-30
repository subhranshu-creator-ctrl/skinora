"use client";

import { useState } from "react";
import { usePwa } from "@/components/PwaRuntimeProvider";

interface PwaInstallButtonProps {
  variant?: "header-pill" | "menu-item" | "footer" | "settings";
  onAction?: () => void;
}

export function PwaInstallButton({
  variant = "footer",
  onAction,
}: PwaInstallButtonProps) {
  const {
    isStandalone,
    canInstallPrompt,
    isIos,
    isIosSafari,
    promptInstall,
    setIosInstructionsOpen,
  } = usePwa();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);

  const handleInstallClick = async () => {
    setFeedback(null);
    setInstalling(true);
    try {
      const result = await promptInstall();
      if (result === "accepted") {
        setFeedback("Skinbeauty4u is installing on your device.");
      } else if (result === "dismissed") {
        setFeedback("Installation cancelled. You can install anytime from here.");
      } else if (result === "unavailable") {
        setFeedback(
          "Use your browser menu (Install app / Add to Home Screen) to install Skinbeauty4u."
        );
      }
      onAction?.();
    } finally {
      setInstalling(false);
    }
  };

  if (variant === "header-pill") {
    if (isStandalone || (!canInstallPrompt && !isIos)) {
      return null;
    }

    return (
      <button
        type="button"
        disabled={installing}
        onClick={() => void handleInstallClick()}
        data-testid="header-pwa-install-btn"
        className="cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 rounded-full border border-[#C5A47A]/65 bg-[#FAF8F2] px-3.5 py-1.5 font-tagline text-[11.5px] font-medium tracking-[0.04em] text-[#27211C] transition-colors duration-200 hover:border-[#8D6E42] hover:bg-[#F3ECE0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60"
      >
        <span>{installing ? "Installing..." : "Install Skinbeauty4u"}</span>
      </button>
    );
  }

  if (variant === "menu-item") {
    if (isStandalone || (!canInstallPrompt && !isIos)) {
      return null;
    }

    return (
      <button
        type="button"
        disabled={installing}
        onClick={() => void handleInstallClick()}
        data-testid="mobile-menu-pwa-install-btn"
        className="cursor-pointer w-full text-left flex items-center justify-between py-2.5 px-2 rounded-md font-tagline text-[14px] font-medium tracking-[0.05em] text-[#7A6448] hover:text-[#27211C] hover:bg-surface/40 transition-colors disabled:opacity-60"
      >
        <span>{installing ? "Installing Skinbeauty4u..." : "Install Skinbeauty4u"}</span>
      </button>
    );
  }

  if (variant === "footer") {
    if (isStandalone || (!canInstallPrompt && !isIos)) {
      return null;
    }

    return (
      <button
        type="button"
        disabled={installing}
        onClick={() => void handleInstallClick()}
        data-testid="footer-pwa-install-btn"
        className="cursor-pointer font-body text-body-md text-accent hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent text-left disabled:opacity-60"
      >
        {installing ? "Installing..." : "Install Skinbeauty4u"}
      </button>
    );
  }

  return (
    <section
      data-testid="dashboard-pwa-install-card"
      className="rounded-2xl border border-[#DFD1B4] bg-gradient-to-br from-[#FBF8F0] to-[#FFFFFF] p-6 flex flex-col gap-4"
    >
      <div>
        <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#7A6448]">
          Mobile &amp; Desktop App
        </span>
        <h3 className="font-display text-[22px] text-[#27211C] mt-0.5">
          Skinbeauty4u App Experience
        </h3>
        <p className="font-body text-[13.5px] text-[#5D584F] mt-1 leading-relaxed">
          {isStandalone
            ? "Skinbeauty4u is already installed and running in standalone app mode."
            : "Install Skinbeauty4u directly to your home screen or desktop for instant full-screen access without browser toolbars."}
        </p>
      </div>

      {!isStandalone && (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {canInstallPrompt ? (
            <button
              type="button"
              disabled={installing}
              onClick={() => void handleInstallClick()}
              className="cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] border border-[#C5A477]/70 px-5 py-2 font-body text-[13px] font-medium hover:bg-[#3A312A] transition-colors disabled:opacity-60"
            >
              {installing ? "Installing..." : "Install Skinbeauty4u"}
            </button>
          ) : isIos ? (
            <button
              type="button"
              onClick={() => setIosInstructionsOpen(true)}
              className="cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] border border-[#C5A477]/70 px-5 py-2 font-body text-[13px] font-medium hover:bg-[#3A312A] transition-colors"
            >
              {isIosSafari
                ? "Add to iPhone / iPad Home Screen"
                : "How to Install on iPhone / iPad"}
            </button>
          ) : (
            <span className="font-body text-[12.5px] text-[#6B655D]">
              Open your browser&apos;s address bar or menu (&ldquo;Install app&rdquo; / &ldquo;Add to Home Screen&rdquo;) if an automatic prompt is unavailable.
            </span>
          )}
        </div>
      )}

      {feedback && (
        <p className="font-body text-[12.5px] text-[#0F3D2E]">{feedback}</p>
      )}
    </section>
  );
}
