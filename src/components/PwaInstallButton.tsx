"use client";

import { useState } from "react";
import { usePwa } from "@/components/PwaRuntimeProvider";

interface PwaInstallButtonProps {
  variant?: "footer" | "settings";
}

export function PwaInstallButton({ variant = "footer" }: PwaInstallButtonProps) {
  const {
    isStandalone,
    canInstallPrompt,
    isIosSafari,
    promptInstall,
    setIosInstructionsOpen,
  } = usePwa();
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleInstallClick = async () => {
    setFeedback(null);
    const result = await promptInstall();
    if (result === "accepted") {
      setFeedback("Skinbeauty4u is being added to your device.");
    } else if (result === "dismissed") {
      setFeedback("Installation cancelled. You can install anytime from here.");
    } else if (result === "unavailable") {
      setFeedback(
        "Use your browser menu (Install app / Add to Home screen) to install Skinbeauty4u."
      );
    }
  };

  if (variant === "footer") {
    if (isStandalone || (!canInstallPrompt && !isIosSafari)) {
      return null;
    }

    return (
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        data-testid="footer-pwa-install-btn"
        className="cursor-pointer font-body text-body-md text-accent hover:text-on-dark-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent text-left"
      >
        Install Skinbeauty4u App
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
            ? "You are currently running Skinbeauty4u in standalone app mode."
            : "Install Skinbeauty4u directly to your home screen or desktop for instant full-screen access without browser toolbars."}
        </p>
      </div>

      {!isStandalone && (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {canInstallPrompt ? (
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              className="cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] border border-[#C5A477]/70 px-5 py-2 font-body text-[13px] font-medium hover:bg-[#3A312A] transition-colors"
            >
              Install Skinbeauty4u
            </button>
          ) : isIosSafari ? (
            <button
              type="button"
              onClick={() => setIosInstructionsOpen(true)}
              className="cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] border border-[#C5A477]/70 px-5 py-2 font-body text-[13px] font-medium hover:bg-[#3A312A] transition-colors"
            >
              Add to iPhone / iPad Home Screen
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
