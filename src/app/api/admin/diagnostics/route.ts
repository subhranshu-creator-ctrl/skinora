import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getRecentDiagnosticEvents } from "@/lib/ai/diagnostics";
import {
  resolveConfiguredGeminiKey,
  resolveVisionCandidateModels,
} from "@/lib/ai/geminiVisionEngine";
import { getFastApiBaseUrl, getForwardedAuthHeaders } from "@/lib/backendProxy";
import { getSupabaseConfig } from "@/lib/supabase/config";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  if (!user.isFounder && !user.isCeo) {
    return NextResponse.json(
      { error: "Founder or CEO privileges required to access diagnostics." },
      { status: 403 }
    );
  }

  const geminiKey = resolveConfiguredGeminiKey();
  const configuredModels = resolveVisionCandidateModels();
  const supabaseConfigured = getSupabaseConfig().configured;
  const fastApiUrl = getFastApiBaseUrl();

  const fastApiHealth: {
    reachable: boolean;
    status: string;
    databaseBackend: string | null;
    events: unknown[];
  } = {
    reachable: false,
    status: "unreachable",
    databaseBackend: null,
    events: [],
  };

  try {
    const headers = await getForwardedAuthHeaders();
    const [healthRes, diagRes] = await Promise.all([
      fetch(`${fastApiUrl}/api/health`, {
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      }).catch(() => null),
      fetch(`${fastApiUrl}/api/admin/diagnostics`, {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      }).catch(() => null),
    ]);

    if (healthRes && healthRes.ok) {
      const hJson = (await healthRes.json()) as {
        status?: string;
        database_backend?: string;
      };
      fastApiHealth.reachable = true;
      fastApiHealth.status = hJson.status || "ok";
      fastApiHealth.databaseBackend = hJson.database_backend || null;
    }
    if (diagRes && diagRes.ok) {
      const dJson = (await diagRes.json()) as { events?: unknown[] };
      if (Array.isArray(dJson.events)) {
        fastApiHealth.events = dJson.events.slice(0, 20);
      }
    }
  } catch {
    // FastAPI optional in Vercel production
  }

  const events = getRecentDiagnosticEvents(30);
  const failedCount = events.filter((e) => !e.ok).length;

  return NextResponse.json(
    {
      readiness: {
        geminiConfigured: Boolean(geminiKey),
        primaryVisionModel: configuredModels[0] ?? null,
        fallbackModels: configuredModels.slice(1),
        supabaseConfigured,
        fastApiReachable: fastApiHealth.reachable,
        fastApiStatus: fastApiHealth.status,
        fastApiDatabaseBackend: fastApiHealth.databaseBackend,
      },
      summary: {
        totalBufferedEvents: events.length,
        recentFailures: failedCount,
      },
      events,
      fastApiEvents: fastApiHealth.events,
    },
    { status: 200 }
  );
}
