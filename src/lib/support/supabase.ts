import crypto from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { SupportQueryCategory } from "@/lib/support/constants";

export class SupportStorageError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 503, code = "CONTACT_DB_ERROR") {
    super(message);
    this.name = "SupportStorageError";
    this.status = status;
    this.code = code;
  }
}

export interface ContactEnquiryRecordInput {
  userId?: string | null;
  name: string;
  email: string;
  category: SupportQueryCategory;
  message: string;
  status: "received" | "emailed" | "email_failed";
  contentDigest: string;
}

export interface ContactEnquirySaved {
  id: string;
  createdAt: string;
}

function normalizeSupabaseOrigin(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/+$/, "");
  }
}

function getSupabaseServerConfig(): {
  url: string;
  key: string;
  isServiceRole: boolean;
} {
  const url = normalizeSupabaseOrigin(
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || ""
  );
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (url && serviceKey) {
    return { url, key: serviceKey, isServiceRole: true };
  }

  const publicKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  ).trim();

  return { url, key: publicKey, isServiceRole: false };
}

function createSupportSupabaseClient(): {
  client: SupabaseClient;
  isServiceRole: boolean;
} {
  const cfg = getSupabaseServerConfig();
  if (!cfg.url || !cfg.key) {
    throw new SupportStorageError(
      "Support enquiry storage is temporarily unavailable. Please try again shortly.",
      503,
      "SUPABASE_UNCONFIGURED"
    );
  }

  const client = createClient(cfg.url, cfg.key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  return { client, isServiceRole: cfg.isServiceRole };
}

export async function hasRecentSupabaseDuplicate(
  contentDigest: string,
  windowMinutes = 3
): Promise<boolean> {
  const cfg = getSupabaseServerConfig();
  if (!cfg.url || !cfg.key || !cfg.isServiceRole) {
    // When using anon/publishable RLS (no SELECT access for anon), rely on server digest cache.
    return false;
  }

  try {
    const { client } = createSupportSupabaseClient();
    const cutoff = new Date(Date.now() - windowMinutes * 60_000).toISOString();
    const { data, error } = await client
      .from("contact_enquiries")
      .select("id")
      .eq("content_digest", contentDigest)
      .gte("created_at", cutoff)
      .limit(1);

    if (error) return false;
    return Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

export async function saveContactEnquiry(
  input: ContactEnquiryRecordInput
): Promise<ContactEnquirySaved> {
  const { client } = createSupportSupabaseClient();
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  // Insert with `return: "minimal"` (no .select()) so INSERT-only anon RLS succeeds
  // without exposing SELECT permissions to public/anonymous callers.
  const { error } = await client.from("contact_enquiries").insert({
    id,
    user_id: input.userId ?? null,
    name: input.name,
    email: input.email,
    category: input.category,
    message: input.message,
    status: input.status,
    content_digest: input.contentDigest,
    created_at: createdAt,
  });

  if (error) {
    console.error("[support/supabase] Failed to persist enquiry:", error.code || "DB_ERROR");
    throw new SupportStorageError(
      "We could not record your enquiry right now. Please try again in a moment.",
      503,
      error.code || "SUPABASE_INSERT_FAILED"
    );
  }

  return { id, createdAt };
}

export async function updateContactEnquiryStatus(
  id: string,
  status: "received" | "emailed" | "email_failed"
): Promise<void> {
  const cfg = getSupabaseServerConfig();
  if (!cfg.isServiceRole) return;

  try {
    const { client } = createSupportSupabaseClient();
    await client.from("contact_enquiries").update({ status }).eq("id", id);
  } catch {
    // Non-fatal if status update fails after enquiry persisted
  }
}
