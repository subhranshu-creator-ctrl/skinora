"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CloseIcon } from "@/components/Icons";
import { getPrefersReducedMotion } from "@/lib/scrollMotion";

type PanelState = "closed" | "open" | "minimized";
type ServiceStatus = "checking" | "online" | "unavailable";

interface ChatMessage {
  id: string;
  role: "user" | "aria";
  text: string;
}

interface AriaStatusResponse {
  available?: boolean;
  authenticated?: boolean;
  userName?: string | null;
}

const WELCOME_MESSAGE =
  "Hi! I'm Glow Ai, your personal AI skincare assistant. I can help you understand your skin analysis, explain skincare ingredients and guide you towards a personalised skincare routine.";

const SUGGESTED_QUESTIONS = [
  "Explain my skin analysis.",
  "Help me understand my skin type.",
  "Create a personalised skincare routine.",
  "Explain common skincare ingredients.",
  "What should I avoid for sensitive skin?",
] as const;

function AriaSparkIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 3l1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7L12 3z" />
      <path d="M19 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" />
    </svg>
  );
}

function MinimizeIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M4.5 10h11" />
    </svg>
  );
}

function SendIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M17.5 2.5L9 11" />
      <path d="M17.5 2.5L12 17.5l-3-6.5-6.5-3 15-5.5z" />
    </svg>
  );
}

export function AriaAssistant() {
  const pathname = usePathname();
  const [panelState, setPanelState] = useState<PanelState>("closed");
  const [serviceStatus, setServiceStatus] = useState<ServiceStatus>("checking");
  const [authenticated, setAuthenticated] = useState(false);
  const [userName, setUserName] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [sending, setSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const msgCounterRef = useRef(0);

  const checkServiceStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/aria", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) {
        setServiceStatus("unavailable");
        return;
      }
      const data = (await res.json()) as AriaStatusResponse;
      setServiceStatus(data.available ? "online" : "unavailable");
      setAuthenticated(Boolean(data.authenticated));
      setUserName(data.userName ?? null);
    } catch {
      setServiceStatus("unavailable");
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/aria", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AriaStatusResponse | null) => {
        if (!active) return;
        if (!data) {
          setServiceStatus("unavailable");
          return;
        }
        setServiceStatus(data.available ? "online" : "unavailable");
        setAuthenticated(Boolean(data.authenticated));
        setUserName(data.userName ?? null);
      })
      .catch(() => {
        if (active) {
          setServiceStatus("unavailable");
        }
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  useEffect(() => {
    if (panelState !== "open") return;
    const reduced = getPrefersReducedMotion();
    messagesEndRef.current?.scrollIntoView({
      behavior: reduced ? "auto" : "smooth",
    });
  }, [messages, sending, panelState]);

  useEffect(() => {
    if (panelState !== "open") return;
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 120);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPanelState("minimized");
        launcherRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [panelState]);

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending || serviceStatus === "unavailable") return;

    msgCounterRef.current += 1;
    const userTurn: ChatMessage = {
      id: `user-${msgCounterRef.current}`,
      role: "user",
      text: trimmed,
    };

    const priorHistory = messages.slice(-10).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userTurn]);
    setInputValue("");
    setErrorMessage("");
    setSending(true);

    try {
      const res = await fetch("/api/aria", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          message: trimmed,
          history: priorHistory,
        }),
      });

      const data = (await res.json()) as {
        reply?: string;
        error?: string;
        code?: string;
        authenticated?: boolean;
      };

      if (res.status === 503 || data.code === "AI_PROVIDER_UNCONFIGURED") {
        setServiceStatus("unavailable");
        setErrorMessage(
          data.error ??
            "Glow Ai's live AI service is not currently configured on this server."
        );
        setSending(false);
        return;
      }

      if (!res.ok || typeof data.reply !== "string" || !data.reply.trim()) {
        setErrorMessage(
          data.error ??
            "Glow Ai could not respond right now. Please try again in a moment."
        );
        setSending(false);
        return;
      }

      if (typeof data.authenticated === "boolean") {
        setAuthenticated(data.authenticated);
      }

      msgCounterRef.current += 1;
      const ariaTurn: ChatMessage = {
        id: `aria-${msgCounterRef.current}`,
        role: "aria",
        text: data.reply.trim(),
      };
      setMessages((prev) => [...prev, ariaTurn]);
    } catch {
      setErrorMessage(
        "Unable to reach Glow Ai right now. Please check your connection and try again."
      );
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage(inputValue);
  };

  const isOpen = panelState === "open";
  const hasMessages = messages.length > 0;

  if (pathname?.startsWith("/app")) {
    return null;
  }

  return (
    <>
      {/* FLOATING ARIA LAUNCHER BUTTON */}
      {!isOpen && (
        <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-[45]">
          <button
            ref={launcherRef}
            type="button"
            onClick={() => {
              setPanelState("open");
              void checkServiceStatus();
            }}
            aria-label="Open Glow Ai, your personal AI skincare assistant"
            className="animate-gentle-float btn-3d-tactile cursor-pointer inline-flex items-center gap-2.5 sm:gap-3 rounded-full bg-[#FBF9F3]/95 backdrop-blur-md text-[#292721] border border-[#C5A477]/85 pl-2.5 pr-4 py-2 sm:pl-3 sm:pr-5 sm:py-2.5 shadow-[0_18px_42px_-12px_rgba(39,33,28,0.34),0_6px_18px_-6px_rgba(182,154,105,0.28)] hover:border-[#8D6E42] hover:bg-[#F5F1E8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27211C] group"
          >
            <span className="relative flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#D95D39] text-[#FFFFFF] border border-[#FCD5C5]/80 shadow-sm transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
              <AriaSparkIcon className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
              {serviceStatus === "online" && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#5EA779] ring-2 ring-[#FBF9F3]"
                />
              )}
            </span>

            <span className="flex flex-col items-start text-left">
              <span className="font-display text-[19px] sm:text-[21px] leading-none font-medium tracking-[0.04em] text-[#292721]">
                Glow Ai
              </span>
              <span className="mt-0.5 font-label text-[9px] sm:text-[9.5px] uppercase tracking-[0.11em] text-[#7A6448] leading-none whitespace-nowrap">
                {panelState === "minimized" && hasMessages
                  ? "Resume Glow Ai Chat"
                  : "AI Skincare Assistant"}
              </span>
            </span>
          </button>
        </div>
      )}

      {/* FLOATING GLOW AI CHAT WINDOW */}
      <div
        role="dialog"
        aria-modal="false"
        aria-label="Glow Ai Skincare Assistant"
        aria-hidden={!isOpen}
        className={`fixed inset-x-3 bottom-3 sm:inset-x-auto sm:bottom-6 sm:right-6 z-[45] sm:w-[400px] md:w-[416px] h-[min(600px,calc(100dvh-5.25rem))] flex flex-col rounded-2xl border border-[#C5A477]/75 bg-[#FBF9F3] text-[#292721] shadow-[0_28px_72px_-18px_rgba(39,33,28,0.38),0_12px_30px_-10px_rgba(145,121,88,0.24)] overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-bottom-right motion-reduce:transition-none ${
          isOpen
            ? "visible opacity-100 translate-y-0 scale-100 pointer-events-auto"
            : "invisible opacity-0 translate-y-4 scale-[0.96] pointer-events-none"
        }`}
      >
        {/* HEADER */}
        <header className="shrink-0 bg-[#27211C] text-[#F5F3ED] border-b border-[#C5A477]/40 px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="shrink-0 w-9 h-9 rounded-full bg-[#D95D39] border border-[#FCD5C5]/65 flex items-center justify-center text-white">
              <AriaSparkIcon className="h-4 w-4" />
            </div>

            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-[21px] leading-none font-medium tracking-[0.04em] text-[#F5F3ED]">
                  Glow Ai
                </h2>

                {serviceStatus === "online" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#352D26] border border-[#C5A477]/40 px-2 py-0.5 font-label text-[9px] uppercase tracking-[0.1em] text-[#D8C2A0]">
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-[#66B884]"
                    />
                    Online
                  </span>
                )}

                {serviceStatus === "unavailable" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#352D26] border border-[#C5A477]/35 px-2 py-0.5 font-label text-[9px] uppercase tracking-[0.1em] text-[#CBB9A9]">
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-[#C5A477]/70"
                    />
                    Unavailable
                  </span>
                )}
              </div>

              <p className="mt-1 font-label text-[10px] uppercase tracking-[0.1em] text-[#D8C2A0]/80 truncate">
                Your Personal AI Skincare Assistant
              </p>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPanelState("minimized");
                launcherRef.current?.focus();
              }}
              aria-label="Minimize Glow Ai chat"
              className="cursor-pointer inline-flex items-center justify-center w-8 h-8 rounded-full border border-[#C5A477]/35 text-[#F5F3ED]/85 hover:bg-[#352D26] hover:text-[#F5F3ED] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C5A477]"
            >
              <MinimizeIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setPanelState("closed");
                launcherRef.current?.focus();
              }}
              aria-label="Close Glow Ai chat"
              className="cursor-pointer inline-flex items-center justify-center w-8 h-8 rounded-full border border-[#C5A477]/35 text-[#F5F3ED]/85 hover:bg-[#352D26] hover:text-[#F5F3ED] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C5A477]"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* PERSONALIZATION CONTEXT BAR */}
        <div className="shrink-0 bg-[#EDE5D8]/70 border-b border-[#C5A477]/35 px-4 py-1.5 flex items-center justify-between gap-2">
          <span className="font-label text-[9.5px] uppercase tracking-[0.11em] text-[#6E5634]">
            {authenticated
              ? `Personalized${userName ? ` for ${userName}` : ""}`
              : "Guest Guidance Mode"}
          </span>
          <span className="font-label text-[9.5px] uppercase tracking-[0.1em] text-[#777267]">
            Skin &amp; Hair Care
          </span>
        </div>

        {/* MESSAGES & SUGGESTED QUESTIONS */}
        <div
          aria-live="polite"
          className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3.5 bg-[#F5F1E8]/60"
        >
          {/* Welcome Message */}
          <div className="flex flex-col items-start gap-1 max-w-[88%]">
            <span className="font-label text-[9.5px] uppercase tracking-[0.12em] text-[#D95D39] px-1">
              Glow Ai
            </span>
            <div className="rounded-2xl rounded-tl-sm bg-[#EDE5D8]/90 border border-[#C5A477]/55 px-4 py-3 font-inter text-[13.5px] leading-[1.55] text-[#292721] shadow-[0_6px_18px_-10px_rgba(145,121,88,0.25)]">
              {WELCOME_MESSAGE}
            </div>
          </div>

          {/* Suggested Questions (before first user turn) */}
          {!hasMessages && (
            <div className="flex flex-col gap-2 pt-1">
              <span className="font-label text-[9.5px] uppercase tracking-[0.12em] text-[#777267] px-1">
                Suggested Questions
              </span>
              <div className="flex flex-wrap gap-2">
                {SUGGESTED_QUESTIONS.map((question) => (
                  <button
                    key={question}
                    type="button"
                    disabled={sending || serviceStatus === "unavailable"}
                    onClick={() => void sendMessage(question)}
                    className="cursor-pointer text-left rounded-full border border-[#C5A477]/70 bg-[#FBF9F3] px-3.5 py-1.5 font-inter text-[12px] leading-snug text-[#292721] transition-all duration-200 hover:bg-[#EDE5D8] hover:border-[#8D6E42] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27211C] motion-reduce:transition-none"
                  >
                    {question}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Conversation History */}
          {messages.map((msg) =>
            msg.role === "user" ? (
              <div
                key={msg.id}
                className="flex flex-col items-end gap-1 self-end max-w-[85%]"
              >
                <span className="font-label text-[9.5px] uppercase tracking-[0.12em] text-[#777267] px-1">
                  You
                </span>
                <div className="rounded-2xl rounded-tr-sm bg-[#27211C] text-[#F5F3ED] px-4 py-2.5 font-inter text-[13.5px] leading-[1.55] shadow-[0_8px_20px_-10px_rgba(39,33,28,0.4)] whitespace-pre-wrap">
                  {msg.text}
                </div>
              </div>
            ) : (
              <div
                key={msg.id}
                className="flex flex-col items-start gap-1 max-w-[88%]"
              >
                <span className="font-label text-[9.5px] uppercase tracking-[0.12em] text-[#D95D39] px-1">
                  Glow Ai
                </span>
                <div className="rounded-2xl rounded-tl-sm bg-[#EDE5D8]/90 border border-[#C5A477]/55 px-4 py-3 font-inter text-[13.5px] leading-[1.6] text-[#292721] shadow-[0_6px_18px_-10px_rgba(145,121,88,0.22)] whitespace-pre-wrap">
                  {msg.text}
                </div>
              </div>
            )
          )}

          {/* Loading Indicator */}
          {sending && (
            <div className="flex flex-col items-start gap-1 max-w-[75%]">
              <span className="font-label text-[9.5px] uppercase tracking-[0.12em] text-[#D95D39] px-1">
                Glow Ai
              </span>
              <div className="rounded-2xl rounded-tl-sm bg-[#EDE5D8]/85 border border-[#C5A477]/50 px-4 py-3 inline-flex items-center gap-2">
                <span className="font-inter text-[12.5px] text-[#5D5F58]">
                  Thinking
                </span>
                <span className="inline-flex items-center gap-1" aria-hidden="true">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8D6E42] animate-pulse motion-reduce:animate-none" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8D6E42]/80 animate-pulse [animation-delay:150ms] motion-reduce:animate-none" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8D6E42]/60 animate-pulse [animation-delay:300ms] motion-reduce:animate-none" />
                </span>
              </div>
            </div>
          )}

          {/* Service Unavailable State (when GEMINI_API_KEY is not configured) */}
          {serviceStatus === "unavailable" && (
            <div
              role="status"
              className="rounded-xl border border-[#C5A477]/75 bg-[#EDE5D8] p-3.5 flex flex-col gap-2"
            >
              <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#6E5634]">
                Live AI Service Unavailable
              </span>
              <p className="font-inter text-[12.5px] leading-relaxed text-[#292721]/85">
                {errorMessage ||
                  "Glow Ai's live AI service is currently unavailable because GEMINI_API_KEY is not configured on this server."}
              </p>
              <button
                type="button"
                onClick={() => void checkServiceStatus()}
                className="self-start cursor-pointer rounded-full border border-[#8D6E42]/60 bg-[#FBF9F3] px-3 py-1 font-label text-[10px] uppercase tracking-[0.1em] text-[#292721] hover:bg-[#F5F1E8]"
              >
                Check Availability
              </button>
            </div>
          )}

          {/* Transient Request Error */}
          {serviceStatus !== "unavailable" && errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-[#8E2A2A]/30 bg-[#8E2A2A]/8 px-3.5 py-2.5 font-inter text-[12.5px] leading-snug text-[#8E2A2A]"
            >
              {errorMessage}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* INPUT AREA & SAFETY DISCLAIMER */}
        <div className="shrink-0 bg-[#FBF9F3] border-t border-[#C5A477]/45 px-3.5 py-3 flex flex-col gap-2">
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              disabled={sending || serviceStatus === "unavailable"}
              maxLength={1500}
              aria-label="Message Glow Ai"
              placeholder={
                serviceStatus === "unavailable"
                  ? "Live AI service unavailable..."
                  : "Ask about skin, ingredients, or routines..."
              }
              className="flex-1 min-w-0 rounded-full border border-[#C5A477]/65 bg-[#F5F1E8]/80 px-4 py-2.5 font-inter text-[13px] text-[#292721] placeholder:text-[#777267] focus:border-[#27211C] focus:bg-[#FBF9F3] focus:outline-none disabled:opacity-55"
            />
            <button
              type="submit"
              disabled={
                sending ||
                serviceStatus === "unavailable" ||
                inputValue.trim().length === 0
              }
              aria-label="Send message to Glow Ai"
              className="btn-3d-tactile shrink-0 cursor-pointer inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#27211C] text-[#F5F3ED] hover:bg-[#3B382F] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#27211C]"
            >
              <SendIcon className="h-4 w-4" />
            </button>
          </form>

          <p className="font-label text-[9.5px] leading-snug text-[#777267] text-center px-1">
            Beauty guidance only, not a medical diagnosis. Consult a dermatologist for persistent symptoms.
          </p>
        </div>
      </div>
    </>
  );
}
