import { proxyJsonToFastApi } from "@/lib/backendProxy";

export async function POST(request: Request) {
  const body = await request.text();
  return proxyJsonToFastApi("/api/recommendations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}
