"use client";

import type { MouseEvent } from "react";
import { buildSignInRedirectHref, sanitizeNextPath } from "@/lib/safeRedirect";

export const SKIN_ANALYSIS_DASHBOARD_PATH = "/dashboard?tab=skin-analysis";
export const HAIR_ANALYSIS_DASHBOARD_PATH = "/dashboard?tab=hair-analysis";

export async function fetchAuthStatus(): Promise<boolean> {
  try {
    const res = await fetch("/api/auth/me", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { authenticated?: boolean } | null;
    return Boolean(data?.authenticated);
  } catch {
    return false;
  }
}

export async function handleAnalysisCtaClick(
  event: MouseEvent<HTMLAnchorElement>,
  destination: string,
  push: (href: string) => void
): Promise<void> {
  if (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.button !== 0
  ) {
    return;
  }

  event.preventDefault();
  const safeDest = sanitizeNextPath(destination, "/dashboard");
  const isAuthed = await fetchAuthStatus();
  push(isAuthed ? safeDest : buildSignInRedirectHref(safeDest));
}
