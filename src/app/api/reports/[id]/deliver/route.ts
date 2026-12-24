import { NextResponse } from "next/server";
import { Resend } from "resend";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import { getSessionUser } from "@/lib/auth";
import { findAnalysisForUser, type StoredAnalysis } from "@/lib/serverStore";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { attemptWhatsAppReportDelivery } from "@/lib/whatsapp/service";

async function findOwnedAnalysis(
  userId: string,
  analysisId: string
): Promise<StoredAnalysis | null> {
  if (getSupabaseConfig().configured) {
    try {
      const supabase = await createClient();
      if (supabase) {
        const { data } = await supabase
          .from("analysis_records")
          .select("payload")
          .eq("id", analysisId)
          .eq("user_id", userId)
          .maybeSingle();
        if (data?.payload) {
          return data.payload as StoredAnalysis;
        }
      }
    } catch {
      // Fallback cleanly
    }
  }
  return findAnalysisForUser(userId, analysisId);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<{ channel?: unknown }>(
    request,
    MAX_TEXT_JSON_BYTES
  );
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, code: "BAD_REQUEST" },
      { status: bodyResult.status }
    );
  }

  const channel = bodyResult.data.channel;
  if (channel !== "email" && channel !== "whatsapp") {
    return NextResponse.json(
      { error: "Delivery channel must be 'email' or 'whatsapp'." },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  const analysis = await findOwnedAnalysis(user.id, id);
  if (!analysis) {
    return NextResponse.json(
      { error: "Matching report was not found under your account." },
      { status: 404 }
    );
  }

  const reportId =
    analysis.reportVerification?.reportId ??
    `SB4U-${analysis.id.slice(0, 8).toUpperCase()}`;

  if (channel === "whatsapp") {
    const waOutcome = await attemptWhatsAppReportDelivery({
      whatsappNumber: user.whatsappNumber,
      whatsappVerified: Boolean(user.whatsappVerified),
      reportId,
    });
    return NextResponse.json(
      {
        ok: waOutcome.ok,
        channel: "whatsapp",
        code: waOutcome.code,
        error: waOutcome.ok ? undefined : waOutcome.message,
        message: waOutcome.message,
      },
      { status: waOutcome.status }
    );
  }

  // Email delivery channel
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (!resendKey) {
    return NextResponse.json(
      {
        ok: false,
        channel: "email",
        code: "EMAIL_DELIVERY_UNCONFIGURED",
        error:
          "Automated report email dispatch is not configured in this environment. You can download your official PDF directly from My PDF Reports.",
      },
      { status: 503 }
    );
  }

  try {
    const resend = new Resend(resendKey);
    const fromAddr =
      process.env.RESEND_FROM_EMAIL?.trim() || "Skinbeauty4u <onboarding@resend.dev>";
    const result = await resend.emails.send({
      from: fromAddr,
      to: [user.email],
      subject: `Your Skinbeauty4u Report Summary (${reportId})`,
      text: [
        `Hello ${user.name},`,
        "",
        `Here is your Skinbeauty4u ${analysis.tier.toUpperCase()} AI Assessment summary (${reportId}):`,
        analysis.summary,
        "",
        "Sign in to your Skinbeauty4u Dashboard -> My PDF Reports anytime to download your full 5-page PDF.",
        "",
        "Warm regards,",
        "Skinbeauty4u",
      ].join("\n"),
    });

    if (result.error) {
      return NextResponse.json(
        {
          ok: false,
          channel: "email",
          code: "EMAIL_DISPATCH_FAILED",
          error: result.error.message || "Unable to send report email.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        channel: "email",
        reportId,
        recipient: user.email,
        message: `Report summary dispatched to ${user.email}.`,
      },
      { status: 200 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        channel: "email",
        code: "EMAIL_DISPATCH_FAILED",
        error:
          err instanceof Error
            ? err.message
            : "Unable to send report email right now.",
      },
      { status: 502 }
    );
  }
}
