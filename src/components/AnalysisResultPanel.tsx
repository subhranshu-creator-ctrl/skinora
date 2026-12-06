import type { StructuredAnalysisResult } from "@/lib/ai/types";

interface AnalysisResultPanelProps {
  result: StructuredAnalysisResult;
  variant: "light" | "dark";
}

export function AnalysisResultPanel({
  result,
  variant,
}: AnalysisResultPanelProps) {
  const isDark = variant === "dark";
  const labelAccent = isDark ? "text-accent" : "text-on-surface-variant";
  const headingColor = isDark ? "text-on-dark-surface" : "text-on-surface";
  const bodyColor = isDark ? "text-on-dark-surface/80" : "text-on-surface-variant";
  const dividerColor = isDark
    ? "border-on-dark-surface/15"
    : "border-outline-variant/60";
  const boxBg = isDark
    ? "bg-on-dark-surface/5 border-on-dark-surface/15"
    : "bg-surface border-outline-variant/60";

  return (
    <div className="flex flex-col gap-6 pt-5" aria-live="polite">
      {/* 1. Summary */}
      <div className="flex flex-col gap-1.5">
        <span className={`font-label text-mono-xs uppercase ${labelAccent}`}>
          01 / Summary
        </span>
        <p className={`font-body text-body-md ${headingColor} text-pretty`}>
          {result.summary}
        </p>
      </div>

      {/* 2. Observed Characteristics */}
      <div className={`flex flex-col gap-3 pt-4 border-t ${dividerColor}`}>
        <span className={`font-label text-mono-xs uppercase ${labelAccent}`}>
          02 / Observed Characteristics
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {result.observedCharacteristics.map((item, idx) => (
            <div key={`${item.area}-${idx}`} className="flex flex-col gap-1">
              <span className={`font-body text-label-md ${headingColor}`}>
                {item.area} · {item.status}
              </span>
              <span className={`font-body text-body-md ${bodyColor}`}>
                {item.observation}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 3 & 4. Potential Concerns + Personalised Recommendations */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t ${dividerColor}`}
      >
        <div className="flex flex-col gap-2">
          <span className={`font-label text-mono-xs uppercase ${labelAccent}`}>
            03 / Potential Concerns
          </span>
          <ul className={`flex flex-col gap-1.5 font-body text-body-md ${bodyColor}`}>
            {result.potentialConcerns.map((concern) => (
              <li key={concern}>• {concern}</li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-2">
          <span className={`font-label text-mono-xs uppercase ${labelAccent}`}>
            04 / Personalised Recommendations
          </span>
          <ul className={`flex flex-col gap-1.5 font-body text-body-md ${bodyColor}`}>
            {result.personalisedRecommendations.map((rec) => (
              <li key={rec}>• {rec}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* 5. Suggested Routine */}
      <div className={`flex flex-col gap-3 pt-4 border-t ${dividerColor}`}>
        <span className={`font-label text-mono-xs uppercase ${labelAccent}`}>
          05 / Suggested Routine
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <span className={`font-label text-mono-xs uppercase ${labelAccent} block mb-1`}>
              Morning
            </span>
            <ul className={`flex flex-col gap-1 font-body text-body-md ${bodyColor}`}>
              {result.suggestedRoutine.morning.map((s) => (
                <li key={s}>• {s}</li>
              ))}
            </ul>
          </div>
          <div>
            <span className={`font-label text-mono-xs uppercase ${labelAccent} block mb-1`}>
              Evening
            </span>
            <ul className={`flex flex-col gap-1 font-body text-body-md ${bodyColor}`}>
              {result.suggestedRoutine.evening.map((s) => (
                <li key={s}>• {s}</li>
              ))}
            </ul>
          </div>
          <div>
            <span className={`font-label text-mono-xs uppercase ${labelAccent} block mb-1`}>
              Weekly
            </span>
            <ul className={`flex flex-col gap-1 font-body text-body-md ${bodyColor}`}>
              {result.suggestedRoutine.weekly.map((s) => (
                <li key={s}>• {s}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* 6. Ingredients to Consider */}
      <div className={`flex flex-col gap-2.5 pt-4 border-t ${dividerColor}`}>
        <span className={`font-label text-mono-xs uppercase ${labelAccent}`}>
          06 / Ingredients to Consider
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {result.ingredientsToConsider.map((ing) => (
            <div key={ing.name} className={`rounded-md border p-3 ${boxBg}`}>
              <span className={`font-body text-label-md block ${headingColor}`}>
                {ing.name}
              </span>
              <span className={`font-body text-body-md ${bodyColor}`}>
                {ing.purpose}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 7 & 8. Precautions & Limitations */}
      <div className={`flex flex-col gap-3 pt-4 border-t ${dividerColor}`}>
        <div>
          <span className={`font-label text-mono-xs uppercase ${labelAccent} block mb-1`}>
            07 / Important Precautions
          </span>
          <ul className={`flex flex-col gap-1 font-body text-body-md ${bodyColor}`}>
            {result.importantPrecautions.map((p) => (
              <li key={p}>• {p}</li>
            ))}
          </ul>
        </div>
        <div className={`rounded-md border p-3.5 ${boxBg}`}>
          <span className={`font-label text-mono-xs uppercase ${labelAccent} block mb-1`}>
            08 / Limitations &amp; Non-Medical Notice
          </span>
          <p className={`font-body text-body-md ${bodyColor}`}>
            {result.limitations}
          </p>
        </div>
      </div>
    </div>
  );
}
