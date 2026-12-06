import { proxyJsonToFastApi } from "@/lib/backendProxy";

export async function GET() {
  return proxyJsonToFastApi("/api/health", { method: "GET" });
}
