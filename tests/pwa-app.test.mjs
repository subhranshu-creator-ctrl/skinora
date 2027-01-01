import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { registerHooks } from "node:module";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const targetNoExt = path.join(projectRoot, "src", specifier.slice(2));
      return { url: pathToFileURL(targetNoExt + ".ts").href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const {
  APP_TABS,
  GLOW_SCREENS,
  mapTabToGlowScreen,
  sanitizeAppTab,
  sanitizeGlowScreen,
  buildClientSkinComparison,
} = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/appSections.ts")).href
);

test("GLOW_SCREENS defines all 19 prototype screens and navigation helpers", () => {
  assert.equal(GLOW_SCREENS.length, 19);
  assert.equal(GLOW_SCREENS[0].id, 1);
  assert.equal(GLOW_SCREENS[18].id, 19);

  assert.equal(APP_TABS.length, 5);
  assert.equal(sanitizeGlowScreen("14"), 14);
  assert.equal(sanitizeGlowScreen("99", 13), 13);
  assert.equal(sanitizeGlowScreen(undefined, 1), 1);

  assert.equal(mapTabToGlowScreen(sanitizeAppTab("home")), 13);
  assert.equal(mapTabToGlowScreen(sanitizeAppTab("analysis")), 11);
  assert.equal(mapTabToGlowScreen(sanitizeAppTab("progress")), 17);
  assert.equal(mapTabToGlowScreen(sanitizeAppTab("routine")), 15);
  assert.equal(mapTabToGlowScreen(sanitizeAppTab("profile")), 19);
});

test("buildClientSkinComparison calculates real deltas and comparability notes", () => {
  const baseline = {
    id: "scan-1",
    createdAt: "2026-12-01T10:00:00Z",
    overallScore: 68,
    advancedReport: {
      quality_metrics: { lighting_status: "balanced daylight" },
      dimension_scores: [
        { dimension_id: "hydration", label: "Hydration", available: true, score: 62 },
        { dimension_id: "acne", label: "Acne", available: true, score: 70 },
      ],
    },
  };

  const current = {
    id: "scan-2",
    createdAt: "2026-12-15T10:00:00Z",
    overallScore: 76,
    advancedReport: {
      quality_metrics: { lighting_status: "balanced daylight" },
      dimension_scores: [
        { dimension_id: "hydration", label: "Hydration", available: true, score: 74 },
        { dimension_id: "acne", label: "Acne", available: true, score: 75 },
      ],
    },
  };

  const result = buildClientSkinComparison(baseline, current);
  assert.equal(result.overallDelta, 8);
  assert.equal(result.comparableConditions, true);
  assert.equal(result.dimensionDeltas[0]?.delta, 12);
});

test("GlowAi4U 19-screen architecture uses real APIs and hides website floating chrome inside /app", async () => {
  const [
    appPageSrc,
    authViewSrc,
    onboardingSrc,
    scannerSrc,
    dashboardSrc,
    profileSrc,
    shellSrc,
    edithSrc,
    pwaProviderSrc,
  ] = await Promise.all([
    fs.readFile(path.join(projectRoot, "src/app/app/page.tsx"), "utf8"),
    fs.readFile(path.join(projectRoot, "src/components/pwa-app/AppAuthView.tsx"), "utf8"),
    fs.readFile(path.join(projectRoot, "src/components/pwa-app/GlowOnboardingFlow.tsx"), "utf8"),
    fs.readFile(path.join(projectRoot, "src/components/pwa-app/GlowScannerFlow.tsx"), "utf8"),
    fs.readFile(path.join(projectRoot, "src/components/pwa-app/GlowDashboardScreens.tsx"), "utf8"),
    fs.readFile(path.join(projectRoot, "src/components/pwa-app/GlowProfileScreen.tsx"), "utf8"),
    fs.readFile(path.join(projectRoot, "src/components/pwa-app/GlowAi4UAppShell.tsx"), "utf8"),
    fs.readFile(path.join(projectRoot, "src/components/EdithAssistant.tsx"), "utf8"),
    fs.readFile(path.join(projectRoot, "src/components/PwaRuntimeProvider.tsx"), "utf8"),
  ]);

  assert.match(appPageSrc, /<Suspense/);
  assert.match(appPageSrc, /await connection\(\)/);
  assert.match(appPageSrc, /GlowAi4U/);

  assert.match(authViewSrc, /GlowAi4U/);
  assert.match(authViewSrc, /\/api\/auth\/login/);
  assert.match(authViewSrc, /\/api\/auth\/signup/);
  assert.match(authViewSrc, /encodeURIComponent\("\/app"\)/);

  assert.match(onboardingSrc, /\/api\/auth\/concerns/);
  assert.match(onboardingSrc, /onboardingCompleted/);
  assert.match(onboardingSrc, /syncConsolidatedOnboardingInBackground/);
  assert.match(onboardingSrc, /getOnboardingQuestionMeta/);
  assert.match(onboardingSrc, /scheduleAutoAdvance/);
  assert.match(onboardingSrc, /glow-card-enter-forward/);
  assert.match(onboardingSrc, /Question \{q\.questionNumber\} of \{q\.totalQuestions\}/);

  assert.match(scannerSrc, /\/api\/analysis/);
  assert.match(scannerSrc, /object-contain/);
  assert.match(scannerSrc, /getUserMedia/);

  assert.match(dashboardSrc, /\/api\/edith/);
  assert.match(dashboardSrc, /\/api\/subscription\/manage/);
  assert.match(dashboardSrc, /GlowModal/);
  assert.match(dashboardSrc, /DownloadPdfButton/);

  assert.match(profileSrc, /\/api\/profile/);
  assert.match(profileSrc, /DigitalMemberIdCard/);
  assert.match(profileSrc, /PwaInstallButton/);
  assert.match(profileSrc, /PushNotificationsSettingsCard/);

  assert.match(shellSrc, /app-bottom-nav/);
  assert.match(shellSrc, /EDITH/);
  assert.match(dashboardSrc, /EDITH/);
  assert.match(edithSrc, /EDITH/);
  assert.match(edithSrc, /pathname\?\.startsWith\("\/app"\)/);
  assert.match(pwaProviderSrc, /pathname\?\.startsWith\("\/app"\)/);
});
