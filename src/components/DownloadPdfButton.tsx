"use client";

interface DownloadPdfButtonProps {
  loading: boolean;
  onClick: () => void;
  label?: string;
  loadingLabel?: string;
  variant?: "dark" | "emerald";
  className?: string;
}

/**
 * Stable, non-vibrating PDF download button:
 * - Fixed minimum dimensions prevent width/height shifts between idle and loading text.
 * - Uses flat color transitions instead of 3D perspective/scale transforms so disabled states
 *   never jump under the pointer or cause click-flicker.
 */
export function DownloadPdfButton({
  loading,
  onClick,
  label = "Download Official PDF Report",
  loadingLabel = "Preparing PDF...",
  variant = "dark",
  className = "",
}: DownloadPdfButtonProps) {
  const toneClasses =
    variant === "emerald"
      ? "bg-[#0F3D2E] text-[#FAF8F2] hover:bg-[#174F3D]"
      : "bg-[#292721] text-[#F5F1E8] hover:bg-[#3B382F]";

  return (
    <button
      type="button"
      disabled={loading}
      aria-busy={loading}
      onClick={onClick}
      className={`min-w-[238px] h-[42px] inline-flex items-center justify-center gap-2 rounded-full px-5 font-body text-[13.5px] font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#292721] ${
        loading ? "cursor-wait opacity-75" : "cursor-pointer"
      } ${toneClasses} ${className}`}
    >
      {loading ? (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          className="h-4 w-4 animate-spin shrink-0 motion-reduce:animate-none"
        >
          <circle
            cx="12"
            cy="12"
            r="9"
            stroke="currentColor"
            strokeWidth="2.2"
            className="opacity-25"
          />
          <path
            d="M21 12a9 9 0 00-9-9"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-4 w-4 shrink-0"
        >
          <path d="M12 4v11" />
          <path d="M7.5 11.5L12 16l4.5-4.5" />
          <path d="M5 19.5h14" />
        </svg>
      )}
      <span>{loading ? loadingLabel : label}</span>
    </button>
  );
}
