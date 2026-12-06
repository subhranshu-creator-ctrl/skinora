import { proxyJsonToFastApi } from "@/lib/backendProxy";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return proxyJsonToFastApi(`/api/analysis/${encodeURIComponent(id)}`, {
    method: "GET",
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return proxyJsonToFastApi(`/api/analysis/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
