"use client";

import Image from "next/image";
import { useState } from "react";
import { ArrowForwardIcon, ArrowUpwardIcon } from "@/components/Icons";
import { AI_PROMPT_CHIPS } from "@/data/alba";
import { requestAssistantChat } from "@/lib/ai/client";
import type {
  CareProfileInput,
  ChatMessageItem,
  StructuredAnalysisResult,
} from "@/lib/ai/types";

interface AiCompanionSectionProps {
  skinAnalysis: StructuredAnalysisResult | null;
  hairAnalysis: StructuredAnalysisResult | null;
  profile: CareProfileInput;
}

export function AiCompanionSection({
  skinAnalysis,
  hairAnalysis,
  profile,
}: AiCompanionSectionProps) {
  const [selectedPrompt, setSelectedPrompt] = useState("");
  const [customInput, setCustomInput] = useState("");
  const [inputHint, setInputHint] = useState("");
  const [authorizeContext, setAuthorizeContext] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [lastFailedQuestion, setLastFailedQuestion] = useState("");

  const [history, setHistory] = useState<ChatMessageItem[]>([]);
  const [activeTurn, setActiveTurn] = useState<{
    question: string;
    answer: string;
    suggestions: string[];
    ingredients: string[];
    disclaimer: string;
  }>({
    question: AI_PROMPT_CHIPS[0],
    answer:
      "Ask any question about your skin, scalp, ingredients, or routine suitability—or select a prompt below to query the live Gemini assistant.",
    suggestions: [],
    ingredients: [],
    disclaimer:
      "Educational guidance only; consult a dermatologist for persistent or severe symptoms.",
  });

  const hasInput = customInput.trim().length > 0;

  const sendQuestion = async (questionText: string) => {
    setIsLoading(true);
    setErrorMsg("");
    setLastFailedQuestion("");

    try {
      const response = await requestAssistantChat({
        message: questionText,
        history,
        authorizedContext: authorizeContext
          ? {
              skinSummary: skinAnalysis?.summary,
              hairSummary: hairAnalysis?.summary,
              profile,
            }
          : undefined,
      });

      setHistory((prev) =>
        [
          ...prev,
          { role: "user" as const, content: questionText },
          { role: "assistant" as const, content: response.reply },
        ].slice(-10)
      );

      setActiveTurn({
        question: questionText,
        answer: response.reply,
        suggestions: response.practicalSuggestions,
        ingredients: response.ingredientsMentioned,
        disclaimer: response.disclaimer,
      });
    } catch (err) {
      setLastFailedQuestion(questionText);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Assistant could not respond right now."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleChipClick = (prompt: string) => {
    setSelectedPrompt(prompt);
    setInputHint("");
    void sendQuestion(prompt);
  };

  const handleCustomSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = customInput.trim();
    if (!trimmed) {
      setInputHint(
        "Enter a skin or hair question to ask skinbeauty Companion."
      );
      return;
    }
    setInputHint("");
    setSelectedPrompt("");
    setCustomInput("");
    void sendQuestion(trimmed);
  };

  return (
    <section
      id="ai-care"
      aria-label="AI Companion"
      className="scroll-mt-16 w-full bg-surface text-on-surface"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-32 grid grid-cols-1 lg:grid-cols-12 items-center gap-12 lg:gap-16">
        {/* LEFT SIDE: Editorial Copy */}
        <div className="lg:col-span-5 flex flex-col items-start gap-6">
          <span className="font-label text-label-sm uppercase text-on-surface-variant">
            03 / AI COMPANION
          </span>
          <h2 className="font-display text-headline-lg lg:text-display-lg text-on-surface text-balance">
            Intelligence That Understands You.
          </h2>
          <p className="font-body text-body-lg text-on-surface-variant text-pretty max-w-[42ch]">
            Your personal AI companion for understanding skin and hair concerns,
            exploring care routines, and discovering informed guidance.
          </p>
          <div className="pt-2">
            <a
              href="#get-started"
              className="inline-flex items-center justify-center gap-2.5 rounded-full bg-primary text-on-primary px-7 py-3.5 transition-colors duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99] group"
            >
              <span className="font-body text-label-md">
                Meet Your AI Companion
              </span>
              <ArrowForwardIcon className="h-4 w-4 transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5" />
            </a>
          </div>
        </div>

        {/* RIGHT SIDE: Live Gemini Conversational Interface */}
        <div className="lg:col-span-7 relative">
          <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-lg p-6 lg:p-10 flex flex-col gap-7">
            {/* Top bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-outline-variant/60">
              <div className="flex items-center gap-3.5">
                <div className="relative w-11 h-11 rounded-full overflow-hidden border border-outline-variant/70 bg-surface">
                  <Image
                    src="/images/hero-sculpture.jpg"
                    alt="Translucent 3D AI intelligence orb"
                    fill
                    sizes="44px"
                    className="object-cover"
                  />
                </div>
                <div className="flex flex-col">
                  <span className="font-body text-label-md text-on-surface">
                    skinbeauty Companion
                  </span>
                  <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                    Contextual Skin &amp; Hair Guidance
                  </span>
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 font-label text-mono-xs uppercase text-on-surface-variant px-3 py-1 rounded-full border border-outline-variant/70">
                <input
                  type="checkbox"
                  checked={authorizeContext}
                  onChange={(e) => setAuthorizeContext(e.target.checked)}
                  className="accent-primary"
                />
                <span>
                  {authorizeContext
                    ? "Context Authorised"
                    : "Context Private"}
                </span>
              </label>
            </div>

            {/* Conversation Bubbles */}
            <div
              aria-live="polite"
              className="flex flex-col gap-5 min-h-[200px]"
            >
              <div className="self-end max-w-[82%] bg-surface-container px-5 py-3.5 rounded-lg">
                <p className="font-body text-body-md text-on-surface">
                  {activeTurn.question}
                </p>
              </div>

              <div className="self-start max-w-[92%] flex flex-col gap-3 bg-surface px-5 py-4 rounded-lg border border-outline-variant/60">
                <div className="flex items-center gap-2">
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-primary"
                    aria-hidden="true"
                  />
                  <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                    {isLoading
                      ? "Generating Gemini response..."
                      : history.length > 0
                        ? "Gemini AI Guidance"
                        : "Ready for your question"}
                  </span>
                </div>

                <p className="font-body text-body-md text-on-surface text-pretty">
                  {isLoading
                    ? "Analysing your question and care context..."
                    : activeTurn.answer}
                </p>

                {!isLoading && activeTurn.suggestions.length > 0 && (
                  <ul className="flex flex-col gap-1 pt-2 border-t border-outline-variant/50 font-body text-body-md text-on-surface-variant">
                    {activeTurn.suggestions.map((item) => (
                      <li key={item}>• {item}</li>
                    ))}
                  </ul>
                )}

                {!isLoading && activeTurn.ingredients.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {activeTurn.ingredients.map((ing) => (
                      <span
                        key={ing}
                        className="font-label text-mono-xs uppercase px-2.5 py-0.5 rounded-full border border-outline-variant/70 text-on-surface-variant"
                      >
                        {ing}
                      </span>
                    ))}
                  </div>
                )}

                <p className="font-label text-mono-xs text-on-surface-variant/85 pt-1">
                  {activeTurn.disclaimer}
                </p>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-md border border-[#8E2A2A]/35 bg-surface px-4 py-3 flex items-center justify-between gap-4"
              >
                <p className="font-body text-body-md text-[#8E2A2A]">
                  {errorMsg}
                </p>
                {lastFailedQuestion && (
                  <button
                    type="button"
                    onClick={() => void sendQuestion(lastFailedQuestion)}
                    className="cursor-pointer shrink-0 font-label text-mono-xs uppercase underline underline-offset-4 text-on-surface"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {/* Example Prompt Selectors */}
            <div className="flex flex-col gap-2.5">
              <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                Explore a question
              </span>
              <div className="flex flex-wrap gap-2.5">
                {AI_PROMPT_CHIPS.map((prompt) => {
                  const isActive = selectedPrompt === prompt;
                  return (
                    <button
                      key={prompt}
                      type="button"
                      disabled={isLoading}
                      aria-pressed={isActive}
                      onClick={() => handleChipClick(prompt)}
                      className={`cursor-pointer px-4 py-2 rounded-full border font-body text-label-md transition-colors duration-[220ms] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99] disabled:opacity-50 ${
                        isActive
                          ? "border-primary bg-primary text-on-primary"
                          : "border-outline-variant bg-transparent text-on-surface hover:bg-surface-container"
                      }`}
                    >
                      {prompt}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Minimal Input Field */}
            <div className="flex flex-col gap-1.5">
              <form
                onSubmit={handleCustomSubmit}
                className="flex items-center justify-between gap-4 pt-3 border-t border-outline-variant/60 focus-within:border-primary transition-colors"
              >
                <label htmlFor="companion-input" className="sr-only">
                  Ask your AI companion
                </label>
                <input
                  id="companion-input"
                  type="text"
                  value={customInput}
                  disabled={isLoading}
                  aria-invalid={Boolean(inputHint)}
                  aria-describedby={
                    inputHint ? "companion-input-hint" : undefined
                  }
                  onChange={(event) => {
                    setCustomInput(event.target.value);
                    if (inputHint) setInputHint("");
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !hasInput) {
                      event.preventDefault();
                      setInputHint(
                        "Enter a skin or hair question to ask skinbeauty Companion."
                      );
                    }
                  }}
                  placeholder="Ask about your skin, hair, ingredients, or daily routine..."
                  className="w-full bg-transparent border-0 outline-none focus-visible:outline-none font-body text-body-md text-on-surface placeholder:text-on-surface-variant/70 px-0"
                />
                <button
                  type="submit"
                  disabled={!hasInput || isLoading}
                  aria-label="Send question"
                  className="inline-flex cursor-pointer items-center justify-center w-10 h-10 rounded-full bg-primary text-on-primary shrink-0 transition-colors duration-[220ms] hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-primary"
                >
                  <ArrowUpwardIcon className="h-4 w-4" />
                </button>
              </form>
              {inputHint && (
                <p
                  id="companion-input-hint"
                  role="status"
                  className="font-body text-body-md text-[#8E2A2A]"
                >
                  {inputHint}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
