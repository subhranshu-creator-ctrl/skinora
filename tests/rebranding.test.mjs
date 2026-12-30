import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export {};", shortCircuit: true };
    }
    if (specifier === "next/headers") {
      return {
        url: "data:text/javascript,export async function cookies(){return {get:()=>undefined,set:()=>{},delete:()=>{}};}",
        shortCircuit: true,
      };
    }
    if (specifier === "next/server") {
      return nextResolve("next/server.js", context);
    }
    if (specifier.startsWith("@/")) {
      const targetNoExt = path.join(projectRoot, "src", specifier.slice(2));
      const tsPath = targetNoExt + ".ts";
      if (fs.existsSync(tsPath)) {
        return { url: pathToFileURL(tsPath).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

test("GlowAi4U visual assets and favicon exist and legacy brand assets are removed", () => {
  assert.equal(
    fs.existsSync(path.join(projectRoot, "public/images/glowai4u-logo.png")),
    true
  );
  assert.equal(
    fs.existsSync(path.join(projectRoot, "public/images/glowai4u-emblem.png")),
    true
  );
  const icoBuf = fs.readFileSync(path.join(projectRoot, "src/app/favicon.ico"));
  assert.equal(icoBuf.readUInt16LE(2), 1); // ICO type
  assert.equal(icoBuf.readUInt16LE(4), 3); // 3 icon resolutions

  for (const legacyPath of [
    "public/images/skinbeauty-logo.png",
    "public/images/skinbeauty-emblem.png",
    "src/data/alba.ts",
    "src/components/AlbaModal.tsx",
    "src/components/AriaAssistant.tsx",
    "src/components/pwa-app/SkinbeautyAppShell.tsx",
  ]) {
    assert.equal(
      fs.existsSync(path.join(projectRoot, legacyPath)),
      false,
      `${legacyPath} should have been removed/refactored`
    );
  }
});

test("EDITH AI assistant endpoints (/api/edith and backward-compatible /api/aria) respond and enforce EDITH identity", async () => {
  const edithRoute = await import("../src/app/api/edith/route.ts");
  const ariaCompatRoute = await import("../src/app/api/aria/route.ts");

  const resEdith = await edithRoute.GET();
  assert.equal(resEdith.status, 200);
  const bodyEdith = await resEdith.json();
  assert.equal(typeof bodyEdith.available, "boolean");
  assert.equal(typeof bodyEdith.authenticated, "boolean");

  const resAria = await ariaCompatRoute.GET();
  assert.equal(resAria.status, 200);

  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test-key";
  try {
    const emptyRes = await edithRoute.POST(
      new Request("http://localhost/api/edith", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "   " }),
      })
    );
    assert.equal(emptyRes.status, 400);
    const emptyBody = await emptyRes.json();
    assert.match(emptyBody.error, /EDITH/);
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  }
});

test("All active UI, prompt, metadata, email, and backend files use GlowAi4U and EDITH without visible old branding", () => {
  const filesToCheck = [
    "src/components/EdithAssistant.tsx",
    "src/components/Navbar.tsx",
    "src/components/LandingNavbar.tsx",
    "src/components/LandingHeroSection.tsx",
    "src/components/Footer.tsx",
    "src/components/GlowModal.tsx",
    "src/components/pwa-app/GlowDashboardScreens.tsx",
    "src/components/pwa-app/GlowAi4UAppShell.tsx",
    "src/components/SupportEnquiryForm.tsx",
    "src/components/CeoControlCentre.tsx",
    "src/lib/ai/prompts.ts",
    "src/lib/ai/analysis.ts",
    "src/lib/seo.ts",
    "src/lib/founder.ts",
    "src/lib/support/constants.ts",
    "src/app/api/edith/route.ts",
    "src/app/layout.tsx",
    "src/app/manifest.ts",
  ];

  for (const rel of filesToCheck) {
    const content = fs.readFileSync(path.join(projectRoot, rel), "utf8");
    assert.equal(
      /skinbeauty/i.test(content),
      false,
      `${rel} should not contain SkinBeauty references`
    );
    assert.equal(
      /\balba\b/i.test(content),
      false,
      `${rel} should not contain ALBA references`
    );
    assert.equal(
      /glow ai/i.test(content),
      false,
      `${rel} should not contain old 'Glow Ai' assistant name`
    );
  }

  const ceoSrc = fs.readFileSync(
    path.join(projectRoot, "src/lib/founder.ts"),
    "utf8"
  );
  const supportSrc = fs.readFileSync(
    path.join(projectRoot, "src/lib/support/constants.ts"),
    "utf8"
  );
  const seoSrc = fs.readFileSync(
    path.join(projectRoot, "src/lib/seo.ts"),
    "utf8"
  );
  assert.match(ceoSrc, /glowai4u\.support@gmail\.com/);
  assert.match(supportSrc, /glowai4u\.support@gmail\.com/);
  assert.match(seoSrc, /@care\.glowai4u/);
  assert.match(seoSrc, /glowai4u-logo\.png/);
});

test("normalizeWebsiteSettingsBrand normalizes legacy SkinBeauty brand copy and support email", async () => {
  const { normalizeWebsiteSettingsBrand } = await import(
    "../src/lib/serverStore.ts"
  );
  const normalized = normalizeWebsiteSettingsBrand({
    announcementEnabled: true,
    announcementText: "Welcome to SkinBeauty4u Studio",
    maintenanceNoticeEnabled: false,
    maintenanceNoticeText: "SkinBeauty maintenance complete",
    homepageNoticeText: "SkinBeauty4U skin scan live",
    aboutTagline: "SkinBeauty — YOUR SKIN, YOUR HAIR, OUR SCIENCE",
    aboutIntroNote: "Built by SkinBeauty4u.",
    contactEmail: "skinbeauty.support@gmail.com",
    supportHours: "Mon-Sat, 10:00 AM - 6:00 PM IST",
    publicReviewsVisible: true,
    updatedBy: null,
    updatedAt: "2026-12-24T00:00:00.000Z",
  });

  assert.equal(normalized.announcementText, "Welcome to GlowAi4U Studio");
  assert.equal(
    normalized.maintenanceNoticeText,
    "GlowAi4U maintenance complete"
  );
  assert.equal(normalized.homepageNoticeText, "GlowAi4U skin scan live");
  assert.equal(
    normalized.aboutTagline,
    "GlowAi4U — YOUR SKIN, YOUR HAIR, OUR SCIENCE"
  );
  assert.equal(normalized.aboutIntroNote, "Built by GlowAi4U.");
  assert.equal(normalized.contactEmail, "glowai4u.support@gmail.com");
});
