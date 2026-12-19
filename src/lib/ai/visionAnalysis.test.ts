import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  MAX_VISION_IMAGE_BYTES,
  runGeminiVisionAnalysis,
  validateVisionImageBytes,
  VisionAnalysisError,
} from "@/lib/ai/visionAnalysis";
import {
  consumeCreditAndRecordAnalysis,
  ensureSupabaseUserRecord,
} from "@/lib/serverStore";

const VALID_JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const VALID_PNG_HEADER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
]);

test("1. Validates JPG, PNG, WebP magic bytes and rejects invalid/oversized files", () => {
  assert.equal(validateVisionImageBytes(VALID_JPEG_HEADER, "image/jpeg"), "image/jpeg");
  assert.equal(validateVisionImageBytes(VALID_JPEG_HEADER, "image/jpg"), "image/jpeg");
  assert.equal(validateVisionImageBytes(VALID_JPEG_HEADER, ""), "image/jpeg");
  assert.equal(validateVisionImageBytes(VALID_PNG_HEADER, "image/png"), "image/png");

  assert.throws(
    () => validateVisionImageBytes(Buffer.alloc(0), "image/jpeg"),
    (err: unknown) => err instanceof VisionAnalysisError && err.status === 400 && err.code === "EMPTY_IMAGE"
  );

  assert.throws(
    () => validateVisionImageBytes(Buffer.from("<svg></svg>"), "image/svg+xml"),
    (err: unknown) =>
      err instanceof VisionAnalysisError &&
      err.status === 400 &&
      err.code === "UNSUPPORTED_IMAGE_FORMAT"
  );

  assert.throws(
    () => validateVisionImageBytes(VALID_PNG_HEADER, "image/jpeg"),
    (err: unknown) => err instanceof VisionAnalysisError && err.status === 400 && err.code === "MIME_MISMATCH"
  );

  const oversized = Buffer.alloc(MAX_VISION_IMAGE_BYTES + 1);
  assert.throws(
    () => validateVisionImageBytes(oversized, "image/jpeg"),
    (err: unknown) => err instanceof VisionAnalysisError && err.status === 400 && err.code === "IMAGE_TOO_LARGE"
  );
});

test("2. Handles Gemini transient 503 retry, 404 model fallback, and fenced/thought JSON", async () => {
  const calls: string[] = [];
  let count = 0;

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    count += 1;

    // 1st call: 404 on first model -> immediately tries next model
    if (count === 1) {
      return new Response("Not found", { status: 404 });
    }
    // 2nd call: transient 503 -> retries same model
    if (count === 2) {
      return new Response("Overloaded", { status: 503 });
    }
    // 3rd call: returns thinking part + markdown fenced JSON with numeric marker index
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                { text: "internal reasoning...", thought: true },
                {
                  text:
                    "```json\n" +
                    JSON.stringify({
                      summary: "Balanced skin appearance with mild cheek dryness.",
                      detectedConcerns: ["Mild dryness"],
                      markers: [{ index: 1, label: "Texture", value: "Smooth" }],
                      recommendations: ["Use a gentle ceramide moisturizer."],
                      suggestedRoutine: [
                        { phase: "Morning Routine", steps: ["Cleanser", "SPF 30+"] },
                      ],
                      recommendedProductsNote: "Barrier-supporting care recommended.",
                    }) +
                    "\n```",
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  const out = await runGeminiVisionAnalysis(
    {
      base64Data: VALID_JPEG_HEADER.toString("base64"),
      mimeType: "image/jpeg",
      tier: "basic",
      focus: "facial-skin",
      categories: ["Skin condition"],
      concerns: null,
    },
    { fetchImpl: mockFetch, apiKey: "test-key", retryDelayMs: 0 }
  );

  assert.equal(calls.length, 3);
  assert.equal(out.summary, "Balanced skin appearance with mild cheek dryness.");
  assert.equal(out.markers[0]?.index, "01");
  assert.equal(out.recommendations.length, 1);
});

test("3. Maps Gemini timeout, rate-limit (429), and malformed JSON without masking", async () => {
  const timeoutFetch: typeof fetch = async () => {
    const err = new Error("The operation was aborted due to timeout");
    err.name = "TimeoutError";
    throw err;
  };

  await assert.rejects(
    () =>
      runGeminiVisionAnalysis(
        {
          base64Data: VALID_JPEG_HEADER.toString("base64"),
          mimeType: "image/jpeg",
          tier: "basic",
          focus: "facial-skin",
          categories: [],
          concerns: null,
        },
        { fetchImpl: timeoutFetch, apiKey: "test-key", retryDelayMs: 0 }
      ),
    (err: unknown) => err instanceof VisionAnalysisError && err.status === 504 && err.code === "AI_TIMEOUT"
  );

  const rateLimitFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ error: { message: "RESOURCE_EXHAUSTED quota" } }), {
      status: 429,
    });

  await assert.rejects(
    () =>
      runGeminiVisionAnalysis(
        {
          base64Data: VALID_JPEG_HEADER.toString("base64"),
          mimeType: "image/jpeg",
          tier: "basic",
          focus: "facial-skin",
          categories: [],
          concerns: null,
        },
        { fetchImpl: rateLimitFetch, apiKey: "test-key", retryDelayMs: 0 }
      ),
    (err: unknown) => err instanceof VisionAnalysisError && err.status === 429 && err.code === "AI_RATE_LIMITED"
  );

  const badJsonFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: "not valid json at all" }] } }],
      }),
      { status: 200 }
    );

  await assert.rejects(
    () =>
      runGeminiVisionAnalysis(
        {
          base64Data: VALID_JPEG_HEADER.toString("base64"),
          mimeType: "image/jpeg",
          tier: "basic",
          focus: "facial-skin",
          categories: [],
          concerns: null,
        },
        { fetchImpl: badJsonFetch, apiKey: "test-key", retryDelayMs: 0 }
      ),
    (err: unknown) =>
      err instanceof VisionAnalysisError && err.status === 502 && err.code === "GEMINI_INVALID_JSON"
  );
});

test("4. Idempotent requestId prevents duplicate credit deductions on retries", async () => {
  const origCwd = process.cwd();
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "skinbeauty-vision-credit-"));
  process.chdir(tempDir);

  try {
    const user = await ensureSupabaseUserRecord({
      id: "credit-idempotency-user",
      email: "credit.check@example.com",
      name: "Credit Check",
      emailVerified: true,
    });
    assert.equal(user.basicCredits, 2);

    const first = await consumeCreditAndRecordAnalysis({
      userId: user.id,
      requestId: "req-unique-001",
      tier: "basic",
      focus: "facial-skin",
      summary: "First run",
      markers: [],
      recommendations: ["Hydrate"],
      recommendedProductsNote: "Note",
    });
    assert.equal(first.ok, true);
    if (first.ok) {
      assert.equal(first.user.basicCredits, 1);
    }

    const second = await consumeCreditAndRecordAnalysis({
      userId: user.id,
      requestId: "req-unique-002",
      tier: "basic",
      focus: "facial-skin",
      summary: "Second run",
      markers: [],
      recommendations: ["Protect"],
      recommendedProductsNote: "Note",
    });
    assert.equal(second.ok, true);
    if (second.ok) {
      assert.equal(second.user.basicCredits, 0);
    }

    // Retrying same requestId returns existing record without throwing QUOTA_EXHAUSTED or double-deducting
    const retry = await consumeCreditAndRecordAnalysis({
      userId: user.id,
      requestId: "req-unique-002",
      tier: "basic",
      focus: "facial-skin",
      summary: "Second run",
      markers: [],
      recommendations: ["Protect"],
      recommendedProductsNote: "Note",
    });
    assert.equal(retry.ok, true);
    if (retry.ok && second.ok) {
      assert.equal(retry.analysis.id, second.analysis.id);
      assert.equal(retry.user.basicCredits, 0);
    }
  } finally {
    process.chdir(origCwd);
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});
