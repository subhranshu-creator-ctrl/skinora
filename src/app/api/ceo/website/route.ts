import { NextResponse } from "next/server";
import { MAX_TEXT_JSON_BYTES, readJsonBodyWithLimit } from "@/lib/ai/security";
import {
  getPublicWebsiteSettings,
  requireCeoSession,
  updateCeoWebsiteSettings,
} from "@/lib/ceo/service";

export async function GET() {
  const guard = await requireCeoSession();
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, code: guard.code },
      { status: guard.status }
    );
  }

  const settings = await getPublicWebsiteSettings();
  return NextResponse.json({ settings }, { status: 200 });
}

export async function PATCH(request: Request) {
  const guard = await requireCeoSession();
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, code: guard.code },
      { status: guard.status }
    );
  }

  const bodyResult = await readJsonBodyWithLimit<{
    announcementEnabled?: unknown;
    announcementText?: unknown;
    maintenanceNoticeEnabled?: unknown;
    maintenanceNoticeText?: unknown;
    homepageNoticeText?: unknown;
    aboutTagline?: unknown;
    aboutIntroNote?: unknown;
    contactEmail?: unknown;
    supportHours?: unknown;
    publicReviewsVisible?: unknown;
  }>(request, MAX_TEXT_JSON_BYTES);

  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error },
      { status: bodyResult.status }
    );
  }

  const payload = bodyResult.data;
  const patch: Record<string, unknown> = {};
  if (typeof payload.announcementEnabled === "boolean") {
    patch.announcementEnabled = payload.announcementEnabled;
  }
  if (typeof payload.announcementText === "string") {
    patch.announcementText = payload.announcementText.slice(0, 280);
  }
  if (typeof payload.maintenanceNoticeEnabled === "boolean") {
    patch.maintenanceNoticeEnabled = payload.maintenanceNoticeEnabled;
  }
  if (typeof payload.maintenanceNoticeText === "string") {
    patch.maintenanceNoticeText = payload.maintenanceNoticeText.slice(0, 280);
  }
  if (typeof payload.homepageNoticeText === "string") {
    patch.homepageNoticeText = payload.homepageNoticeText.slice(0, 280);
  }
  if (typeof payload.aboutTagline === "string") {
    patch.aboutTagline = payload.aboutTagline.slice(0, 120);
  }
  if (typeof payload.aboutIntroNote === "string") {
    patch.aboutIntroNote = payload.aboutIntroNote.slice(0, 500);
  }
  if (typeof payload.contactEmail === "string") {
    patch.contactEmail = payload.contactEmail.slice(0, 120);
  }
  if (typeof payload.supportHours === "string") {
    patch.supportHours = payload.supportHours.slice(0, 120);
  }
  if (typeof payload.publicReviewsVisible === "boolean") {
    patch.publicReviewsVisible = payload.publicReviewsVisible;
  }

  const res = await updateCeoWebsiteSettings({
    actor: guard.user,
    settings: patch,
  });
  return NextResponse.json(res, { status: 200 });
}
