"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function OfflineRetryActions() {
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleRetry = async () => {
    setChecking(true);
    setStatusMessage(null);

    try {
      const response = await fetch("/manifest.webmanifest", {
        method: "GET",
        cache: "no-store",
      });
      if (response.ok) {
        if (window.history.length > 1 && document.referrer.startsWith(window.location.origin)) {
          window.history.back();
        } else {
          router.push("/");
        }
        return;
      }
      setStatusMessage("Still offline. Please check Wi-Fi or mobile data and try again.");
    } catch {
      setStatusMessage("Still offline. Please check Wi-Fi or mobile data and try again.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-3 w-full">
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => void handleRetry()}
          disabled={checking}
          className="cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] border border-[#C5A477]/65 px-6 py-2.5 font-body text-[13.5px] font-medium hover:bg-[#3A312A] transition-colors disabled:opacity-60"
        >
          {checking ? "Checking connection..." : "Retry Connection"}
        </button>
        <Link
          href="/"
          className="rounded-full border border-[#D7D1C5] bg-[#FFFFFF] text-[#27211C] px-6 py-2.5 font-body text-[13.5px] font-medium hover:border-[#C5A477] transition-colors"
        >
          Return Home
        </Link>
      </div>

      {statusMessage && (
        <p
          role="status"
          className="font-body text-[12.5px] text-[#7A6448] text-center"
        >
          {statusMessage}
        </p>
      )}
    </div>
  );
}
