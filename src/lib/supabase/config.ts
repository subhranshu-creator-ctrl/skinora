export function normalizeSupabaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed
      .replace(/\/+(?:rest|auth|storage|realtime|functions)\/v1\/?.*$/i, "")
      .replace(/\/+$/, "");
  }
}

export function getSupabaseConfig(): {
  url: string;
  publishableKey: string;
  configured: boolean;
} {
  const url = normalizeSupabaseUrl(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
  );
  const publishableKey = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    ""
  ).trim();

  return {
    url,
    publishableKey,
    configured: Boolean(url && publishableKey),
  };
}
