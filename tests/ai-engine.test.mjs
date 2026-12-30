import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import test from "node:test";
import { pathToFileURL } from "node:url";
import zlib from "node:zlib";

// Register Node 24 hook to resolve TypeScript @/* alias and stub Next/Supabase server imports for unit tests
const projectRoot = process.cwd();
const tmpStoreDir = await fs.mkdtemp(path.join(os.tmpdir(), "sb4u-node-test-"));
process.env.SKINBEAUTY_DATA_DIR = tmpStoreDir;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase/server") {
      return {
        url: "data:text/javascript,export async function createClient(){return null;}",
        shortCircuit: true,
      };
    }
    if (specifier === "next/headers") {
      return {
        url: "data:text/javascript,export async function cookies(){return {get:()=>undefined};}",
        shortCircuit: true,
      };
    }
    if (specifier === "next/server") {
      return {
        url: pathToFileURL(path.join(projectRoot, "node_modules/next/server.js")).href,
        shortCircuit: true,
      };
    }
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export {};", shortCircuit: true };
    }
    if (specifier.startsWith("@/")) {
      const targetNoExt = path.join(projectRoot, "src", specifier.slice(2));
      return { url: pathToFileURL(targetNoExt + ".ts").href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { validateAndInspectImageBytes, ImageValidationError } = await import(
  "../src/lib/ai/imagePrep.ts"
);
const {
  runGeminiVisionAnalysis,
  GeminiAnalysisError,
  extractJsonObjectFromModelText,
} = await import("../src/lib/ai/geminiVisionEngine.ts");
const {
  createFreePlanUser,
  ensureSupabaseUserRecord,
  consumeCreditAndRecordAnalysis,
  findUserById,
} = await import("../src/lib/serverStore.ts");
const { sanitizeDiagnosticText } = await import("../src/lib/ai/diagnostics.ts");
const { generateOfficialStoredAnalysisPdf } = await import("../src/lib/officialPdf.ts");
const { scrubUnsupportedClaims, buildStructuredReportPayload, computeImageQualitySummary } = await import(
  "../src/lib/ai/advancedReportBuilder.ts"
);

function makeMinimalPng(width = 320, height = 320) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const row = Buffer.alloc(1 + width * 4, 160);
  row[0] = 0;
  const raw = Buffer.concat(Array.from({ length: Math.min(height, 4) }, () => row));
  const compressed = zlib.deflateSync(raw);
  const chunk = (tag, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(tag, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(Buffer.concat([typeBuf, data])) >>> 0, 0);
    return Buffer.concat([len, typeBuf, data, crc]);
  };
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", compressed),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function makeMinimalJpeg(width = 640, height = 480) {
  const sof0 = Buffer.from([
    0xff, 0xc0, 0x00, 0x0b, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x11, 0x00,
  ]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    sof0,
    Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]),
    Buffer.from("FAKE_SCAN_BYTES_FOR_PARSER_TEST"),
    Buffer.from([0xff, 0xd9]),
  ]);
}

function makeMinimalWebp(width = 480, height = 360) {
  const buf = Buffer.alloc(32, 0);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(24, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8 ", 12, "ascii");
  buf.writeUInt32LE(12, 16);
  buf[23] = 0x9d;
  buf[24] = 0x01;
  buf[25] = 0x2a;
  buf.writeUInt16LE(width & 0x3fff, 26);
  buf.writeUInt16LE(height & 0x3fff, 28);
  return buf;
}

const VALID_AI_PAYLOAD = {
  summary: "Even light-reflectance appearance across visible frontal regions.",
  markers: [{ index: "01", label: "Texture", value: "Smooth visible finish" }],
  recommendations: ["Apply broad-spectrum SPF 50 daily"],
};

test("Image validation handles JPG, PNG, WEBP and rejects empty/corrupt/unsupported", () => {
  const jpg = validateAndInspectImageBytes(makeMinimalJpeg(640, 480), "image/jpeg");
  assert.equal(jpg.mimeType, "image/jpeg");
  assert.equal(jpg.width, 640);
  assert.equal(jpg.height, 480);

  const png = validateAndInspectImageBytes(makeMinimalPng(320, 240), "image/png");
  assert.equal(png.mimeType, "image/png");
  assert.equal(png.width, 320);
  assert.equal(png.height, 240);

  const webp = validateAndInspectImageBytes(makeMinimalWebp(480, 360), "image/webp");
  assert.equal(webp.mimeType, "image/webp");
  assert.equal(webp.width, 480);
  assert.equal(webp.height, 360);

  assert.throws(
    () => validateAndInspectImageBytes(Buffer.from("tiny", "utf8"), "image/jpeg"),
    (err) => err instanceof ImageValidationError && err.code === "EMPTY_IMAGE"
  );

  assert.throws(
    () =>
      validateAndInspectImageBytes(
        Buffer.from("%PDF-1.4\n1 0 obj fake document content over 32 bytes", "utf8"),
        "image/jpeg"
      ),
    (err) => err instanceof ImageValidationError && err.code === "UNSUPPORTED_IMAGE_FORMAT"
  );

  const corruptJpg = Buffer.alloc(48, 0);
  corruptJpg[0] = 0xff;
  corruptJpg[1] = 0xd8;
  corruptJpg[2] = 0xff;
  corruptJpg[3] = 0xe1;
  corruptJpg[4] = 0xff; // invalid block length > buffer size
  corruptJpg[5] = 0xfe;
  assert.throws(
    () => validateAndInspectImageBytes(corruptJpg, "image/jpeg"),
    (err) => err instanceof ImageValidationError && err.code === "CORRUPTED_IMAGE"
  );
});

test("Gemini vision engine handles 404 fallback, 429 exponential retry, 401/403 non-retry, timeout & JSON repair", async () => {
  const qualitySummary = {
    image_quality_score: 88,
    width: 640,
    height: 480,
    blur_status: "sharp",
    lighting_status: "even",
    white_balance_status: "balanced",
    shadow_status: "minimal",
    quality_status: "good",
    passed: true,
    reasons: [],
    quality_observations: [],
    warnings: [],
    guidance: [],
  };

  const calledUrls = [];
  const resOk = await runGeminiVisionAnalysis(
    {
      base64Data: "AAAA",
      mimeType: "image/jpeg",
      tier: "basic",
      focus: "facial-skin",
      categories: [],
      concerns: null,
      qualitySummary,
    },
    {
      apiKeyOverride: "test-key-1234",
      modelsOverride: ["dead-model", "gemini-3.5-flash-lite"],
      sleepImpl: async () => {},
      fetchImpl: async (url) => {
        calledUrls.push(String(url));
        if (String(url).includes("dead-model")) {
          return new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 });
        }
        const retryCalls = calledUrls.filter((u) => u.includes("gemini-3.5-flash-lite")).length;
        if (retryCalls === 1) {
          return new Response("rate limited", { status: 429, headers: { "retry-after": "1" } });
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    { text: "internal reasoning", thought: true },
                    { text: "```json\n" + JSON.stringify(VALID_AI_PAYLOAD) + "\n```" },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      },
    }
  );
  assert.equal(resOk.modelUsed, "gemini-3.5-flash-lite");
  assert.equal(resOk.retryCount, 1);
  assert.equal(resOk.output.summary, VALID_AI_PAYLOAD.summary);

  let authCalls = 0;
  await assert.rejects(
    () =>
      runGeminiVisionAnalysis(
        {
          base64Data: "AAAA",
          mimeType: "image/jpeg",
          tier: "basic",
          focus: "facial-skin",
          categories: [],
          concerns: null,
          qualitySummary,
        },
        {
          apiKeyOverride: "bad-key",
          modelsOverride: ["gemini-3.5-flash-lite"],
          sleepImpl: async () => {},
          fetchImpl: async () => {
            authCalls += 1;
            return new Response(
              JSON.stringify({ error: { status: "PERMISSION_DENIED" } }),
              { status: 403 }
            );
          },
        }
      ),
    (err) => err instanceof GeminiAnalysisError && err.code === "AI_INVALID_CREDENTIALS"
  );
  assert.equal(authCalls, 1);

  await assert.rejects(
    () =>
      runGeminiVisionAnalysis(
        {
          base64Data: "AAAA",
          mimeType: "image/jpeg",
          tier: "basic",
          focus: "facial-skin",
          categories: [],
          concerns: null,
          qualitySummary,
        },
        {
          apiKeyOverride: "test-key",
          modelsOverride: ["gemini-3.5-flash-lite"],
          sleepImpl: async () => {},
          fetchImpl: async () => {
            const err = new Error("The operation timed out");
            err.name = "TimeoutError";
            throw err;
          },
        }
      ),
    (err) => err instanceof GeminiAnalysisError && err.code === "AI_TIMEOUT"
  );

  const extracted = extractJsonObjectFromModelText('Here is JSON:\n{"ok": true, "n": 2}\nDone.');
  assert.deepEqual(extracted, { ok: true, n: 2 });
});

test("Transactional & idempotent credits prevent duplicate charge and preserve Founder/CEO & Paid plans", async () => {
  const normal = await createFreePlanUser({
    name: "Regular User",
    email: `regular_${Date.now()}@example.com`,
    passwordHash: "hash",
  });
  assert.equal(normal.basicCredits, 2);
  assert.equal(normal.advancedCredits, 2);

  const [first, replay] = await Promise.all([
    consumeCreditAndRecordAnalysis({
      userId: normal.id,
      idempotencyKey: "idem-key-001",
      tier: "basic",
      focus: "facial-skin",
      summary: "Test summary",
      markers: VALID_AI_PAYLOAD.markers,
      recommendations: VALID_AI_PAYLOAD.recommendations,
      recommendedProductsNote: "Note",
    }),
    consumeCreditAndRecordAnalysis({
      userId: normal.id,
      idempotencyKey: "idem-key-001",
      tier: "basic",
      focus: "facial-skin",
      summary: "Test summary",
      markers: VALID_AI_PAYLOAD.markers,
      recommendations: VALID_AI_PAYLOAD.recommendations,
      recommendedProductsNote: "Note",
    }),
  ]);
  assert.equal(first.ok, true);
  assert.equal(replay.ok, true);
  if (first.ok && replay.ok) {
    assert.equal(replay.idempotentReplay, true);
    assert.equal(replay.user.basicCredits, 1);
    assert.equal(replay.analysis.id, first.analysis.id);
  }

  await consumeCreditAndRecordAnalysis({
    userId: normal.id,
    idempotencyKey: "idem-key-002",
    tier: "basic",
    focus: "facial-skin",
    summary: "Test 2",
    markers: VALID_AI_PAYLOAD.markers,
    recommendations: VALID_AI_PAYLOAD.recommendations,
    recommendedProductsNote: "Note",
  });
  const exhausted = await consumeCreditAndRecordAnalysis({
    userId: normal.id,
    idempotencyKey: "idem-key-003",
    tier: "basic",
    focus: "facial-skin",
    summary: "Test 3",
    markers: VALID_AI_PAYLOAD.markers,
    recommendations: VALID_AI_PAYLOAD.recommendations,
    recommendedProductsNote: "Note",
  });
  assert.equal(exhausted.ok, false);
  if (!exhausted.ok) {
    assert.equal(exhausted.code, "QUOTA_EXHAUSTED");
  }
  const afterNormal = await findUserById(normal.id);
  assert.equal(afterNormal?.basicCredits, 0);
  assert.equal(afterNormal?.advancedCredits, 2);

  const ceo = await ensureSupabaseUserRecord({
    id: "ceo-test-uid",
    name: "CEO",
    email: "skinbeauty.support@gmail.com",
    emailVerified: true,
  });
  assert.equal(ceo.unlimitedAccess, true);
  const ceoRun = await consumeCreditAndRecordAnalysis({
    userId: ceo.id,
    idempotencyKey: "ceo-idem-001",
    tier: "advanced",
    focus: "facial-skin",
    summary: "CEO Test",
    markers: VALID_AI_PAYLOAD.markers,
    recommendations: VALID_AI_PAYLOAD.recommendations,
    recommendedProductsNote: "Note",
  });
  assert.equal(ceoRun.ok, true);
  if (ceoRun.ok) {
    assert.equal(ceoRun.user.unlimitedAccess, true);
  }

  const sanitized = sanitizeDiagnosticText(
    "Failed with key=AIzaSyDummyKey123456 and aq.Ab8SecretToken999 for jane@example.com"
  );
  assert.equal(sanitized.includes("AIza"), false);
  assert.equal(sanitized.includes("Ab8Secret"), false);
  assert.equal(sanitized.includes("jane@example.com"), false);
});

test("Official Next.js PDF renders dynamic BASIC vs ADVANCED reports with real photo, 6 pages, facial map, methodology & fixed typos", async () => {
  const realFacePath = path.join(projectRoot, "public", "images", "ai-face-analysis-preview.jpg");
  const realFaceBytes = await fs.readFile(realFacePath);

  const sampleVisionOutput = {
    summary: "Calm frontal surface tone with gentle shine along the nasal bridge and subtle slufate-free cleanser guidance.",
    skin_appearance_score: 82,
    visible_hair_appearance_score: 76,
    analysis_confidence_pct: 84,
    markers: [
      { index: "01", label: "Surface Sheen", value: "Mild T-zone reflectance" },
      { index: "02", label: "Tone Evenness", value: "Mostly uniform across cheeks" },
    ],
    dimension_scores: [
      { dimension_id: "texture_appearance", label: "Texture Appearance", score: 83, available: true, status_label: "Smooth visual finish" },
      { dimension_id: "tone_evenness", label: "Tone Uniformity", score: 81, available: true, status_label: "Balanced tone" },
    ],
    region_assessments: [
      { region_id: "forehead", label: "Forehead", visible: true, score: 80, severity_label: "Mild", confidence: 0.85, observations: ["Even frontal appearance"], suggested_care: "Gentle gel cleanser." },
      { region_id: "nose", label: "Nose", visible: true, score: 75, severity_label: "Mild", confidence: 0.82, observations: ["Mild central shine"], suggested_care: "Lightweight emulsion." },
      { region_id: "left_cheek", label: "Left Cheek", visible: true, score: 86, severity_label: "None", confidence: 0.86, observations: ["Balanced continuity"], suggested_care: "Broad-spectrum SPF 50." },
      { region_id: "right_cheek", label: "Right Cheek", visible: true, score: 85, severity_label: "None", confidence: 0.86, observations: ["Balanced continuity"], suggested_care: "Broad-spectrum SPF 50." },
      { region_id: "chin", label: "Chin", visible: true, score: 81, severity_label: "Mild", confidence: 0.80, observations: ["Minimal congestion cues"], suggested_care: "Avoid over-exfoliation." },
      { region_id: "jawline", label: "Jawline", visible: false, score: null, severity_label: "Not assessable", confidence: 0, observations: [], unavailable_reason: "Shadowed lower edge" },
      { region_id: "left_under_eye", label: "Left Under-Eye", visible: true, score: 78, severity_label: "Mild", confidence: 0.77, observations: ["Light tear-trough shadowing"], suggested_care: "Humectant serum." },
      { region_id: "right_under_eye", label: "Right Under-Eye", visible: true, score: 79, severity_label: "Mild", confidence: 0.77, observations: ["Light shadowing"], suggested_care: "Humectant serum." },
    ],
    structured_concerns: [
      { concern_id: "c1", concern_name: "Mild T-Zone Surface Shine", severity: "mild", location: "Forehead & Nose", why_identified: "Light reflection on central T-zone.", recommended_care: "Use a slufate-free gentle cleanser.", confidence: 0.82 },
    ],
    detailed_findings: [
      { characteristic_id: "overall", label: "Overall Visible Skin Appearance", status: "observed", assessment: "Calm even visual appearance.", supporting_evidence: "Balanced cheek lighting" },
    ],
    visible_hair_findings: [
      { characteristic_id: "frontal_hairline", label: "Frontal Hairline Appearance", status: "estimated", assessment: "Frontal hairline visible and softly framed.", supporting_evidence: "Upper forehead border" },
    ],
    morning_steps: [
      { step_number: 1, step_name: "Gentle Cleanser", category: "Cleanse", identified_observation: "Mild T-zone sheen", what_it_does: "Cleanses gently", product_characteristics: "slufate free non-stripping gel", how_to_use: "Massage 30s with lukewarm water", frequency_of_use: "Daily AM", precautions: "Avoid hot water." },
    ],
    evening_steps: [
      { step_number: 1, step_name: "Evening Cleanse & Moisturize", category: "Care", identified_observation: "Routine maintenance", what_it_does: "Supports evening calm feel", product_characteristics: "fragrance-free lotion", how_to_use: "Apply after cleansing", frequency_of_use: "Daily PM", precautions: "Patch test new products." },
    ],
    recommendations: ["Choose a sulpate-free gel cleanser and daily SPF 50."],
  };

  for (const tier of ["basic", "advanced"]) {
    const quality = computeImageQualitySummary({ width: 800, height: 1000 }, null);
    const built = buildStructuredReportPayload(sampleVisionOutput, {
      tier,
      focus: "facial-skin",
      quality,
      concerns: null,
    });

    const pdfBuf = generateOfficialStoredAnalysisPdf(
      {
        id: `test-${tier}-report-001`,
        userId: "user-1",
        tier,
        focus: "facial-skin",
        summary: built.summary,
        markers: sampleVisionOutput.markers,
        recommendations: sampleVisionOutput.recommendations,
        recommendedProductsNote: scrubUnsupportedClaims("Select slufate-free cleanser formulas."),
        advancedReport: built.advancedReport,
        createdAt: "2026-12-24T10:30:00.000Z",
      },
      "Test Member",
      { userImageBytes: realFaceBytes }
    );

    const text = pdfBuf.toString("latin1");
    assert.equal(text.startsWith("%PDF-1.4"), true);
    assert.equal(text.includes("/Count 6"), true, `${tier} PDF must be 6 pages`);
    assert.equal(text.includes("/ImUser"), true, `${tier} PDF must embed real client photograph`);
    assert.equal(
      text.includes(`${tier.toUpperCase()} SKIN & VISIBLE HAIR`),
      true,
      `${tier} PDF cover title must match tier`
    );
    assert.equal(
      text.includes(`${tier.toUpperCase()} AI ASSESSMENT REPORT`),
      true,
      `${tier} PDF header label must match tier`
    );
    assert.equal(text.includes("Assessment Tier: " + tier.toUpperCase()), true);
    assert.equal(text.includes("FACIAL-REGION VISUAL MAPPING"), true);
    assert.equal(text.includes("TRANSPARENT SCORING METHODOLOGY"), true);
    assert.equal(text.includes("sulfate-free"), true);
    assert.equal(/slufate|sulpate/i.test(text), false, "No sulfate typos allowed in PDF");
    assert.equal(text.includes("does not measure biological scalp health"), true);
    assert.equal(text.includes("NEVER measures biological scalp health"), true);
    assert.equal(text.includes("Jawline: Not assessable"), true, "Non-visible region must remain Not assessable");
    assert.equal(text.includes("OFFICIAL AI REPORT VERIFICATION"), true);
    assert.equal(text.includes("Report Status: System Generated"), true);
    assert.equal(text.includes("MEET THE LEADERSHIP BEHIND SKINBEAUTY4U"), true);
    assert.equal(text.includes("A Message From Our CEO"), true);
    assert.equal(text.includes("Thank you for trusting Skinbeauty4u with your skincare journey."), true);
    assert.equal(text.includes("YOUR SKIN, YOUR HAIR, OUR SCIENCE"), true);
    assert.equal(text.includes("Authorized By:"), false, "Must not claim CEO authorization");
    assert.equal(text.includes("Authorized CEO Signature"), false, "Must not use CEO signature as report authorization");
    assert.equal(text.includes("/ImSig"), true, `${tier} PDF must embed CEO signature image`);
    assert.equal(
      (text.match(/\/ImSig Do/g) || []).length,
      1,
      `${tier} PDF must draw CEO signature only once on the last page`
    );

    // Verify clean empty placeholder behavior when signature asset is temporarily absent
    const prevSigEnv = process.env.CEO_SIGNATURE_PATH;
    const origCwd = process.cwd();
    const emptyTmp = await fs.mkdtemp(path.join(os.tmpdir(), "sb4u-nosig-"));
    try {
      process.env.CEO_SIGNATURE_PATH = path.join(emptyTmp, "missing.png");
      process.chdir(emptyTmp);
      const noSigBuf = generateOfficialStoredAnalysisPdf(
        {
          id: `test-${tier}-nosig-001`,
          userId: "user-1",
          tier,
          focus: "facial-skin",
          summary: built.summary,
          markers: sampleVisionOutput.markers,
          recommendations: sampleVisionOutput.recommendations,
          recommendedProductsNote: "Gentle cleanser.",
          advancedReport: built.advancedReport,
          createdAt: "2026-12-24T10:30:00.000Z",
        },
        "Test Member",
        { userImageBytes: realFaceBytes }
      );
      const noSigText = noSigBuf.toString("latin1");
      assert.equal(noSigText.includes("/ImSig"), false, "Must not fabricate signature image when absent");
      assert.equal(noSigText.includes("CEO Signature"), true, "Must render empty signature placeholder box");
    } finally {
      process.chdir(origCwd);
      if (prevSigEnv === undefined) delete process.env.CEO_SIGNATURE_PATH;
      else process.env.CEO_SIGNATURE_PATH = prevSigEnv;
    }
  }

  const aboutSrc = await fs.readFile(
    path.join(process.cwd(), "src/components/AboutPageClient.tsx"),
    "utf8"
  );
  assert.equal(aboutSrc.includes("Subhranshu Sekhar Panda"), true);
  assert.equal(aboutSrc.includes("Co-Founder and CEO"), true);
});

test("Gemini vision engine enforces max 3 exponential-backoff retries across 429/500/502/503/504 and preserves credits on failure", async () => {
  const qualitySummary = computeImageQualitySummary({ width: 640, height: 480 }, null);
  const recordedSleeps = [];
  let transientAttempts = 0;

  const recovered = await runGeminiVisionAnalysis(
    {
      base64Data: "AAAA",
      mimeType: "image/jpeg",
      tier: "basic",
      focus: "facial-skin",
      categories: [],
      gender: "female",
      concerns: null,
      qualitySummary,
    },
    {
      apiKeyOverride: "test-key-1234",
      modelsOverride: ["gemini-2.5-flash", "gemini-3.5-flash-lite"],
      sleepImpl: async (ms) => {
        recordedSleeps.push(ms);
      },
      fetchImpl: async (url) => {
        if (String(url).includes("gemini-2.5-flash")) {
          return new Response(
            JSON.stringify({ error: { code: 404, status: "NOT_FOUND" } }),
            { status: 404 }
          );
        }
        transientAttempts += 1;
        if (transientAttempts === 1) {
          return new Response(JSON.stringify({ error: { status: "UNAVAILABLE" } }), { status: 503 });
        }
        if (transientAttempts === 2) {
          return new Response(JSON.stringify({ error: { status: "INTERNAL" } }), { status: 500 });
        }
        if (transientAttempts === 3) {
          return new Response(JSON.stringify({ error: { status: "BAD_GATEWAY" } }), { status: 502 });
        }
        return new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: JSON.stringify(VALID_AI_PAYLOAD) }] } },
            ],
          }),
          { status: 200 }
        );
      },
    }
  );

  assert.equal(recovered.modelUsed, "gemini-3.5-flash-lite");
  assert.equal(recovered.retryCount, 3, "Must allow up to 3 automatic retries on transient failures");
  assert.equal(recordedSleeps.length, 3);
  assert.ok(recordedSleeps[1] > recordedSleeps[0] * 0.8, "Backoff delays should grow exponentially");
  assert.ok(recordedSleeps[2] > recordedSleeps[1] * 0.8, "Backoff delays should grow exponentially");

  // Persistent 503 across all attempts on a single model must stop cleanly at 1 + 3 = 4 calls with friendly message
  let failAttempts = 0;
  await assert.rejects(
    () =>
      runGeminiVisionAnalysis(
        {
          base64Data: "AAAA",
          mimeType: "image/jpeg",
          tier: "basic",
          focus: "facial-skin",
          categories: [],
          gender: "male",
          concerns: null,
          qualitySummary,
        },
        {
          apiKeyOverride: "test-key-1234",
          modelsOverride: ["gemini-3.5-flash-lite"],
          sleepImpl: async () => {},
          fetchImpl: async () => {
            failAttempts += 1;
            return new Response(JSON.stringify({ error: { status: "UNAVAILABLE" } }), { status: 503 });
          },
        }
      ),
    (err) =>
      err instanceof GeminiAnalysisError &&
      err.code === "AI_UPSTREAM_UNAVAILABLE" &&
      err.retryCount === 3 &&
      err.message.toLowerCase().includes("no credit was deducted")
  );
  assert.equal(failAttempts, 4, "1 initial attempt + max 3 retries = 4 total calls");
});

test("PDF download utility uses Skinbeauty4u filenames, validates PDF magic bytes, and Report UI provides non-vibrating slides", async () => {
  const { buildOfficialPdfFilename } = await import("../src/lib/pdfDownload.ts");
  assert.equal(buildOfficialPdfFilename("skin"), "Skinbeauty4u_Skin_Analysis_Report.pdf");
  assert.equal(buildOfficialPdfFilename("hair"), "Skinbeauty4u_Hair_Analysis_Report.pdf");

  const reportSrc = await fs.readFile(
    path.join(process.cwd(), "src/components/SkinIntelligenceReport.tsx"),
    "utf8"
  );
  assert.equal(reportSrc.includes("REPORT_SLIDES"), true, "Report must organize content into clean slides");
  assert.equal(reportSrc.includes("DownloadPdfButton"), true);
  assert.equal(
    (reportSrc.match(/Surface Shine Assessment/g) || []).length,
    1,
    "Duplicate Surface Shine blocks must be removed"
  );
  assert.equal(
    (reportSrc.match(/Detailed Skin Observations/g) || []).length,
    1,
    "Duplicate Detailed Observations blocks must be removed"
  );

  const btnSrc = await fs.readFile(
    path.join(process.cwd(), "src/components/DownloadPdfButton.tsx"),
    "utf8"
  );
  assert.equal(btnSrc.includes("btn-3d-tactile"), false, "Download button must not use 3D perspective bounce CSS");
  assert.equal(btnSrc.includes("Preparing PDF..."), true);

  const dashSrc = await fs.readFile(
    path.join(process.cwd(), "src/components/AiAnalysisDashboard.tsx"),
    "utf8"
  );
  assert.equal(dashSrc.includes("pdfDownloadLockRef.current"), true, "Must guard rapid clicks synchronously");
});

test("Phase 1: 10 skin metrics, uncertainty gating, documented methodology, and OpenCV bridge", async () => {
  const {
    TEN_SKIN_METRIC_SPECS,
    PHASE1_SCORING_VERSION,
    buildDocumentedScoringMethodology,
    validateTenSkinMetricsAndIndex,
  } = await import("../src/lib/ai/advancedReportBuilder.ts");
  const { inspectSkinWithOpenCvBridge } = await import("../src/lib/ai/cvBridge.ts");

  assert.equal(TEN_SKIN_METRIC_SPECS.length, 10);
  const weightSum = TEN_SKIN_METRIC_SPECS.reduce((acc, item) => acc + item.weight, 0);
  assert.ok(Math.abs(weightSum - 1.0) < 0.001, `Weights must sum to 1.0, got ${weightSum}`);

  const methodology = buildDocumentedScoringMethodology();
  assert.equal(methodology.version, PHASE1_SCORING_VERSION);
  assert.ok(methodology.confidence_gating.length >= 3);
  assert.ok(methodology.normalization.length >= 2);

  // Sharp, even daylight quality allows validated 10-metric calculation with uncertainty intervals
  const goodQuality = computeImageQualitySummary(
    { width: 800, height: 800 },
    { sharpnessScore: 110, lightingStatus: "even", warnings: [] }
  );
  const rawTen = TEN_SKIN_METRIC_SPECS.map((s) => ({
    dimension_id: s.dimension_id,
    label: s.label,
    score: 80,
    available: true,
    confidence: 0.85,
  }));
  const validOut = validateTenSkinMetricsAndIndex(rawTen, goodQuality, null);
  assert.equal(validOut.dimensions.length, 10);
  assert.equal(validOut.skin_index.available, true);
  assert.equal(validOut.skin_index.score, 80);
  assert.ok(validOut.dimensions.every((d) => typeof d.uncertainty_margin === "number"));

  // Blurry photo MUST withhold sharp-focus metrics and withhold composite Skin Index (<6 valid metrics)
  const blurryQuality = computeImageQualitySummary(
    { width: 640, height: 640 },
    { sharpnessScore: 15, lightingStatus: "even", warnings: ["Blurry"] }
  );
  const blurryOut = validateTenSkinMetricsAndIndex(rawTen, blurryQuality, null);
  const blurryById = new Map(blurryOut.dimensions.map((d) => [d.dimension_id, d]));
  assert.equal(blurryById.get("texture_appearance").available, false);
  assert.equal(blurryById.get("texture_appearance").score, null);
  assert.equal(blurryById.get("pore_appearance").available, false);
  assert.equal(blurryById.get("fine_lines_appearance").available, false);
  assert.equal(blurryOut.skin_index.available, false);
  assert.equal(blurryOut.skin_index.score, null);

  // OpenCV bridge handles 422 quality rejection cleanly before deducting credits
  await assert.rejects(
    () =>
      inspectSkinWithOpenCvBridge({
        bytes: Uint8Array.from([1, 2, 3, 4]),
        mimeType: "image/jpeg",
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              detail: {
                error: "Quality check failed",
                quality_metrics: { failure_reasons: ["No face detected in photograph."] },
              },
            }),
            { status: 422 }
          ),
      }),
    (err) => err instanceof ImageValidationError && err.httpStatus === 422
  );

  // OpenCV bridge gracefully degrades to null when backend unreachable
  const offlineCv = await inspectSkinWithOpenCvBridge({
    bytes: Uint8Array.from([1, 2, 3, 4]),
    mimeType: "image/jpeg",
    fetchImpl: async () => {
      throw new Error("ECONNREFUSED");
    },
  });
  assert.equal(offlineCv, null);
});
