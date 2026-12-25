import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getFastApiBaseUrl, getForwardedAuthHeaders } from "@/lib/backendProxy";
import { listAnalysesForUser } from "@/lib/serverStore";

interface NormalizedHistoryItem {
  id: string;
  domain: "skin" | "hair";
  analysis_record_id: string;
  image_id: string | null;
  tier: "basic" | "advanced";
  title: string;
  summary: string;
  status: "pending" | "completed" | "failed";
  transaction_id: string | null;
  created_at: string;
  completed_at: string | null;
}

export async function GET(request: Request) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { searchParams } = new URL(request.url);
  const domainParam = searchParams.get("domain");
  const domainFilter =
    domainParam === "skin" || domainParam === "hair" ? domainParam : null;
  const format = searchParams.get("format");
  const limitRaw = Number(searchParams.get("limit") || "50");
  const offsetRaw = Number(searchParams.get("offset") || "0");
  const limit = Number.isFinite(limitRaw)
    ? Math.max(1, Math.min(100, Math.floor(limitRaw)))
    : 50;
  const offset = Number.isFinite(offsetRaw)
    ? Math.max(0, Math.floor(offsetRaw))
    : 0;

  const qs = domainFilter ? `?domain=${encodeURIComponent(domainFilter)}` : "";

  const [storedList, fastApiRows] = await Promise.all([
    listAnalysesForUser(sessionUser.id),
    (async (): Promise<NormalizedHistoryItem[]> => {
      try {
        const authHeaders = await getForwardedAuthHeaders();
        const res = await fetch(`${getFastApiBaseUrl()}/api/analysis/history${qs}`, {
          method: "GET",
          headers: authHeaders,
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) return [];
        const parsed = (await res.json()) as unknown;
        if (!Array.isArray(parsed)) return [];
        return parsed.map((row) => {
          const r = row as Record<string, unknown>;
          const recId = String(r.analysis_record_id || r.id || "");
          return {
            id: recId,
            domain: r.domain === "hair" ? "hair" : "skin",
            analysis_record_id: recId,
            image_id: typeof r.image_id === "string" ? r.image_id : null,
            tier: r.tier === "advanced" ? "advanced" : "basic",
            title: String(r.title || "AI Analysis"),
            summary: String(r.summary || ""),
            status: "completed" as const,
            transaction_id: null,
            created_at: String(r.created_at || ""),
            completed_at: String(r.created_at || ""),
          };
        });
      } catch {
        return [];
      }
    })(),
  ]);

  const byId = new Map<string, NormalizedHistoryItem>();
  for (const s of storedList) {
    const dom: "skin" | "hair" =
      s.analysisType === "hair" || s.focus === "hair-and-scalp"
        ? "hair"
        : "skin";
    if (domainFilter && dom !== domainFilter) continue;
    byId.set(s.id, {
      id: s.id,
      domain: dom,
      analysis_record_id: s.id,
      image_id: s.imageStorageKey ?? null,
      tier: s.tier,
      title: `${s.tier === "advanced" ? "Advanced" : "Basic"} ${dom === "hair" ? "Hair & Scalp" : "Skin"} Analysis`,
      summary: s.summary,
      status: s.status ?? "completed",
      transaction_id: s.transactionId ?? null,
      created_at: s.createdAt,
      completed_at: s.completedAt ?? s.createdAt,
    });
  }

  for (const row of fastApiRows) {
    if (!row.analysis_record_id || byId.has(row.analysis_record_id)) continue;
    if (domainFilter && row.domain !== domainFilter) continue;
    byId.set(row.analysis_record_id, row);
  }

  const sorted = Array.from(byId.values()).sort((a, b) =>
    b.created_at.localeCompare(a.created_at)
  );
  const sliced = sorted.slice(offset, offset + limit);

  if (format === "paged") {
    return NextResponse.json(
      {
        items: sliced,
        total: sorted.length,
        limit,
        offset,
        hasMore: offset + sliced.length < sorted.length,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(sliced, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
