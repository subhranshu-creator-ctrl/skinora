import { proxyJsonToFastApi } from "@/lib/backendProxy";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const domain = searchParams.get("domain");
  const qs = domain ? `?domain=${encodeURIComponent(domain)}` : "";
  return proxyJsonToFastApi(`/api/analysis/history${qs}`, { method: "GET" });
}
