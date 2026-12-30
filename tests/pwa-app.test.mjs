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
  sanitizeAppTab,
  buildClientSkinComparison,
} = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/appSections.ts")).href
);

test("sanitizeAppTab validates 5 dedicated PWA tabs and defaults invalid inputs to home", () => {
  assert.equal(APP_TABS.length, 5);
  assert.deepEqual(
    APP_TABS.map((t) => t.id),
    ["home", "analysis", "progress", "routine", "profile"]
  );

  assert.equal(sanitizeAppTab("home"), "home");
  assert.equal(sanitizeAppTab("ANALYSIS"), "analysis");
  assert.equal(sanitizeAppTab(" progress "), "progress");
  assert.equal(sanitizeAppTab(["routine", "profile"]), "routine");
  assert.equal(sanitizeAppTab("profile"), "profile");
  assert.equal(sanitizeAppTab("unknown"), "home");
  assert.equal(sanitizeAppTab(undefined), "home");
  assert.equal(sanitizeAppTab(null), "home");
});

test("buildClientSkinComparison calculates real deltas and comparability notes without fabricated metrics", () => {
  const baseline = {
    id: "scan-1",
    createdAt: "2026-12-01T10:00:00Z",
    overallScore: 68,
    advancedReport: {
      summary: { image_quality_score: 76 },
      dimension_scores: [
        { dimension_id: "hydration", label: "Surface Hydration Look", available: true, score: 62 },
        { dimension_id: "acne", label: "Acne & Blemishes", available: true, score: 70 },
        { dimension_id: "under_eye", label: "Under-Eye Appearance", available: false, score: null },
      ],
    },
  };

  const current = {
    id: "scan-2",
    createdAt: "2026-12-15T10:00:00Z",
    overallScore: 76,
    advancedReport: {
      summary: { image_quality_score: 82 },
      dimension_scores: [
        { dimension_id: "hydration", label: "Surface Hydration Look", available: true, score: 74 },
        { dimension_id: "acne", label: "Acne & Blemishes", available: true, score: 75 },
        { dimension_id: "under_eye", label: "Under-Eye Appearance", available: true, score: 64 },
      ],
    },
  };

  const result = buildClientSkinComparison(baseline, current);
  assert.equal(result.baselineId, "scan-1");
  assert.equal(result.currentId, "scan-2");
  assert.equal(result.overallDelta, 8);
  assert.equal(result.comparableConditions, true);

  const hydration = result.dimensionDeltas.find((d) => d.dimension_id === "hydration");
  assert.deepEqual(hydration, {
    dimension_id: "hydration",
    label: "Surface Hydration Look",
    baselineScore: 62,
    currentScore: 74,
    delta: 12,
  });

  const underEye = result.dimensionDeltas.find((d) => d.dimension_id === "under_eye");
  assert.equal(underEye?.delta, null);
});

test("buildClientSkinComparison flags non-comparable lighting captures", () => {
  const baseline = {
    id: "scan-low",
    createdAt: "2026-12-01T10:00:00Z",
    overallScore: 55,
    advancedReport: {
      quality_metrics: { lighting_status: "dim" },
      dimension_scores: [],
    },
  };
  const current = {
    id: "scan-hi",
    createdAt: "2026-12-10T10:00:00Z",
    overallScore: 78,
    advancedReport: {
      quality_metrics: { lighting_status: "balanced daylight" },
      dimension_scores: [],
    },
  };

  const result = buildClientSkinComparison(baseline, current);
  assert.equal(result.comparableConditions, false);
  assert.match(result.comparabilityNote, /Lighting differed/i);
});

test("Dedicated /app architecture preserves Suspense/connection pattern and public homepage isolation", async () => {
  const [appPageSrc, authViewSrc, scannerSrc, shellSrc, ariaSrc, pwaProviderSrc] =
    await Promise.all([
      fs.readFile(path.join(projectRoot, "src/app/app/page.tsx"), "utf8"),
      fs.readFile(path.join(projectRoot, "src/components/pwa-app/AppAuthView.tsx"), "utf8"),
      fs.readFile(path.join(projectRoot, "src/components/pwa-app/AppSkinScanner.tsx"), "utf8"),
      fs.readFile(path.join(projectRoot, "src/components/pwa-app/SkinbeautyAppShell.tsx"), "utf8"),
      fs.readFile(path.join(projectRoot, "src/components/AriaAssistant.tsx"), "utf8"),
      fs.readFile(path.join(projectRoot, "src/components/PwaRuntimeProvider.tsx"), "utf8"),
    ]);

  // Next.js 16 cacheComponents Suspense + connection gate
  assert.match(appPageSrc, /<Suspense/);
  assert.match(appPageSrc, /await connection\(\)/);
  assert.match(appPageSrc, /index:\s*false/);

  // Reuses existing APIs and components without duplicating backends
  assert.match(authViewSrc, /\/api\/auth\/login/);
  assert.match(authViewSrc, /\/api\/auth\/signup/);
  assert.match(authViewSrc, /encodeURIComponent\("\/app"\)/);

  assert.match(scannerSrc, /PATCH"[\s\S]*\/api\/auth\/concerns|fetch\("\/api\/auth\/concerns"/);
  assert.match(scannerSrc, /\/api\/analysis/);
  assert.match(scannerSrc, /object-contain/);
  assert.match(scannerSrc, /SkinIntelligenceReport/);

  assert.match(shellSrc, /app-bottom-nav/);
  assert.match(shellSrc, /DigitalMemberIdCard/);
  assert.match(shellSrc, /AlbaModal/);
  assert.match(shellSrc, /\/api\/analysis\/\$\{encodeURIComponent\(id\)\}/);

  // Floating website chrome stays hidden only inside /app
  assert.match(ariaSrc, /pathname\?\.startsWith\("\/app"\)/);
  assert.match(pwaProviderSrc, /pathname\?\.startsWith\("\/app"\)/);
});
