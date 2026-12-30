import { NextResponse } from "next/server";
import type { SubscriptionPlan } from "@/data/glowai4u";
import { getSessionUser } from "@/lib/auth";
import { getPublishedPricingPlans } from "@/lib/pricing/service";
import {
  listAnalysesForUser,
  type PublicUser,
  type StoredAnalysis,
} from "@/lib/serverStore";

const MAX_MESSAGE_CHARS = 1500;
const MAX_HISTORY_ITEMS = 10;

interface IncomingTurn {
  role: "user" | "edith" | "aria";
  text: string;
}

function getGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

function sanitizeHistory(raw: unknown): IncomingTurn[] {
  if (!Array.isArray(raw)) return [];
  const valid: IncomingTurn[] = [];
  for (const item of raw.slice(-MAX_HISTORY_ITEMS)) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as { role?: unknown; text?: unknown };
    if (
      (candidate.role === "user" ||
        candidate.role === "edith" ||
        candidate.role === "aria") &&
      typeof candidate.text === "string"
    ) {
      const trimmed = candidate.text.trim();
      if (trimmed.length > 0) {
        valid.push({
          role: candidate.role,
          text: trimmed.slice(0, MAX_MESSAGE_CHARS),
        });
      }
    }
  }
  return valid;
}

function buildPersonalizedContext(
  user: PublicUser | null,
  analyses: StoredAnalysis[]
): string {
  if (!user) {
    return [
      "USER SESSION: Guest visitor (not signed in).",
      "- You have NO access to any personal profile or skin/hair analysis history.",
      "- Provide helpful general beauty, skincare, haircare, and platform guidance.",
      "- If the guest asks to explain their personal skin or hair analysis results, politely let them know they are browsing as a guest with no stored analysis yet, and invite them to sign in (/signin) or create a free account (/signup) to get 2 Basic & 2 Advanced AI analyses (4 total).",
    ].join("\n");
  }

  const creditSummary = user.unlimitedAccess
    ? "Unlimited Basic & Premium Skin + Hair Analysis"
    : `${user.basicCredits} Basic, ${user.advancedCredits} Advanced`;
  const profileLines = [
    `USER SESSION: Authenticated user "${user.name}" (Plan: ${user.plan}, Remaining Credits: ${creditSummary}).`,
    user.concerns
      ? `Saved Skin & Hair Profile: Primary Goal="${user.concerns.primaryGoal}", Skin Type="${user.concerns.skinType}", Hair/Scalp Type="${user.concerns.hairType}"${user.concerns.notes ? `, Notes="${user.concerns.notes}"` : ""}.`
      : "Saved Skin & Hair Profile: Not filled out yet (user can set this under Profile inside /ai-analysis/dashboard).",
  ];

  if (analyses.length === 0) {
    profileLines.push(
      "Stored AI Analysis Results: None yet. Do NOT invent any analysis results. Encourage the user to upload a photo in /ai-analysis/dashboard for Skin Analysis or Hair Analysis."
    );
    return profileLines.join("\n");
  }

  const recentSummaries = analyses.slice(0, 3).map((entry, idx) => {
    const markers = entry.markers
      .map((m) => `${m.label}: ${m.value}`)
      .join("; ");
    const concerns =
      entry.detectedConcerns && entry.detectedConcerns.length > 0
        ? entry.detectedConcerns.join(", ")
        : "None highlighted";
    const recs = entry.recommendations.slice(0, 3).join(" | ");
    return [
      `Analysis #${idx + 1} (${entry.tier.toUpperCase()}, focus=${entry.focus}, date=${entry.createdAt.slice(0, 10)}):`,
      `  Summary: ${entry.summary}`,
      `  Observed Concerns: ${concerns}`,
      `  Insights: ${markers}`,
      `  Recommendations: ${recs}`,
    ].join("\n");
  });

  profileLines.push(
    `Stored AI Analysis Results (${analyses.length} total, showing up to 3 most recent belonging strictly to this user):`,
    ...recentSummaries
  );

  return profileLines.join("\n");
}

function buildSystemInstruction(
  user: PublicUser | null,
  analyses: StoredAnalysis[],
  livePlans: SubscriptionPlan[]
): string {
  const planSummary = livePlans
    .map((p) =>
      p.yearlyPriceInr != null
        ? `${p.name} (₹${p.monthlyPriceInr ?? p.priceAmount}/mo or ₹${p.yearlyPriceInr}/yr)`
        : `${p.name} (${p.price})`
    )
    .join(", ");

  return [
    "You are EDITH, the personal AI skincare assistant for GlowAi4U (YOUR SKIN, YOUR HAIR, OUR SCIENCE).",
    "Personality & Tone: Friendly, professional, knowledgeable, supportive, simple language, science-informed, and honest about AI limitations. Keep replies helpful and concise (2–4 sentences or brief bullet points).",
    "",
    "CORE CAPABILITIES:",
    "- Skincare & haircare education, understanding skin types (balanced, dry, oily, combination, sensitive) and visible skin concerns (texture, pigmentation, acne-related patterns, redness).",
    "- Hair texture, visible hair density, scalp condition (e.g., visible flaking/oiliness), and hairline care guidance.",
    "- Explaining cosmetic skincare/haircare ingredients (e.g., niacinamide, ceramides, hyaluronic acid, gentle amino cleansers, mild PHA, SPF) without making guaranteed efficacy claims.",
    "- Building thoughtful morning/night skincare routines and weekly haircare routines.",
    "- Explaining the user's real completed AI Skin Analysis or Hair Analysis results when signed in.",
    "- Helping users navigate the website:",
    "  * Skin Analysis & Hair Analysis workspace: /ai-analysis/dashboard (switch between Skin Analysis & Hair Analysis; or homepage /#skin section, plus /ai-analysis guide).",
    `  * Subscription Tiers (/ #pricing): ${planSummary}. Free plan includes 2 Basic & 2 Advanced AI analyses (4 total) with separate tracking. Payment checkout is launching soon.`,
    "  * Personal Care Space (/#space), Daily Rituals (/#rituals), Products (/#products — coming soon), Contact Us (/contact).",
    "",
    "STRICT SAFETY & HONESTY RULES:",
    "1. Cosmetic & personal-care guidance ONLY — NEVER provide medical diagnoses or claim to detect, treat, or cure skin diseases, hair loss disorders, or scalp conditions.",
    "2. Never invent or fabricate analysis results, scores, or facts not present in the context below. Distinguish visual estimates from confirmed facts.",
    "3. For severe, persistent, painful, bleeding, infected, or rapidly worsening skin/scalp symptoms, advise consulting a qualified dermatologist.",
    "4. Do not guarantee product or routine results.",
    "",
    buildPersonalizedContext(user, analyses),
  ].join("\n");
}

export async function GET() {
  const apiKey = getGeminiApiKey();
  const user = await getSessionUser();

  return NextResponse.json(
    {
      available: Boolean(apiKey),
      authenticated: Boolean(user),
      userName: user ? user.name.split(" ")[0] : null,
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "EDITH is currently unavailable because the live AI service (GEMINI_API_KEY) is not configured on this server.",
        code: "AI_PROVIDER_UNCONFIGURED",
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload.", code: "INVALID_JSON" },
      { status: 400 }
    );
  }

  const rawMessage =
    body && typeof body === "object"
      ? (body as { message?: unknown }).message
      : undefined;
  const rawHistory =
    body && typeof body === "object"
      ? (body as { history?: unknown }).history
      : undefined;

  if (typeof rawMessage !== "string" || rawMessage.trim().length === 0) {
    return NextResponse.json(
      { error: "Please enter a question for EDITH.", code: "EMPTY_MESSAGE" },
      { status: 400 }
    );
  }

  const message = rawMessage.trim().slice(0, MAX_MESSAGE_CHARS);
  const history = sanitizeHistory(rawHistory);

  // Strictly resolve the current signed-in user from the signed HTTP-only cookie
  const sessionUser = await getSessionUser();
  const [userAnalyses, pricingRes] = await Promise.all([
    sessionUser ? listAnalysesForUser(sessionUser.id) : Promise.resolve([]),
    getPublishedPricingPlans({ includeInactive: false }),
  ]);

  const systemInstruction = buildSystemInstruction(
    sessionUser,
    userAnalyses,
    pricingRes.plans
  );

  const contents = [
    ...history.map((turn) => ({
      role: turn.role === "edith" || turn.role === "aria" ? "model" : "user",
      parts: [{ text: turn.text }],
    })),
    {
      role: "user",
      parts: [{ text: message }],
    },
  ];

  try {
    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemInstruction }],
          },
          contents,
          generationConfig: {
            temperature: 0.45,
            maxOutputTokens: 600,
          },
        }),
      }
    );

    if (!geminiRes.ok) {
      return NextResponse.json(
        {
          error:
            "EDITH could not reach the AI service right now. Please try again in a moment.",
          code: `AI_UPSTREAM_${geminiRes.status}`,
        },
        { status: 502 }
      );
    }

    const json = (await geminiRes.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const replyText = json.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim();

    if (!replyText) {
      return NextResponse.json(
        {
          error:
            "EDITH received an empty response from the AI service. Please rephrase and try again.",
          code: "AI_EMPTY_RESPONSE",
        },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        reply: replyText,
        authenticated: Boolean(sessionUser),
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      {
        error:
          "Network error while contacting EDITH's AI service. Please try again.",
        code: "AI_REQUEST_FAILED",
      },
      { status: 502 }
    );
  }
}
