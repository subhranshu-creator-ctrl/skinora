import assert from "node:assert/strict";
import test from "node:test";
import { SUPPORT_QUERY_CATEGORIES, SUPPORT_SUCCESS_MESSAGE } from "@/lib/support/constants";
import {
  clearEmailJsClientStateForTests,
  sendEnquiryViaEmailJs,
  validateAndSanitizeEnquiry,
} from "@/lib/support/emailjs";

const now = 1_765_000_000_000;

test("1. Validates mandatory fields, email format, empty messages, and sanitization", () => {
  const emptyName = validateAndSanitizeEnquiry(
    {
      name: "  ",
      email: "user@example.com",
      category: SUPPORT_QUERY_CATEGORIES[0],
      message: "Hello skinbeauty support team.",
      formStartedAt: now - 5000,
    },
    now
  );
  assert.equal(emptyName.ok, false);

  const badEmail = validateAndSanitizeEnquiry(
    {
      name: "Alex",
      email: "not-an-email",
      category: SUPPORT_QUERY_CATEGORIES[0],
      message: "Hello skinbeauty support team.",
      formStartedAt: now - 5000,
    },
    now
  );
  assert.equal(badEmail.ok, false);

  const emptyMessage = validateAndSanitizeEnquiry(
    {
      name: "Alex",
      email: "alex@example.com",
      category: SUPPORT_QUERY_CATEGORIES[0],
      message: "   ",
      formStartedAt: now - 5000,
    },
    now
  );
  assert.equal(emptyMessage.ok, false);

  const sanitized = validateAndSanitizeEnquiry(
    {
      name: "  Alex\u0007 Morgan  ",
      email: " alex@example.com ",
      category: "AI Skin Analysis",
      message: "  Need help\u0000 with analysis results.  ",
      website: "",
      formStartedAt: now - 5000,
    },
    now
  );
  assert.equal(sanitized.ok, true);
  if (sanitized.ok) {
    assert.equal(sanitized.params.name, "Alex Morgan");
    assert.equal(sanitized.params.email, "alex@example.com");
    assert.equal(sanitized.params.message, "Need help with analysis results.");
    assert.match(sanitized.params.submitted_at, /UTC$/);
  }
});

test("2. Validates all 7 required query categories and rejects invalid category", () => {
  for (const cat of SUPPORT_QUERY_CATEGORIES) {
    const res = validateAndSanitizeEnquiry(
      {
        name: "Alex Morgan",
        email: "alex@example.com",
        category: cat,
        message: "Testing valid enquiry category selection cleanly.",
        formStartedAt: now - 5000,
      },
      now
    );
    assert.equal(res.ok, true, `Expected category "${cat}" to pass`);
  }

  const badCat = validateAndSanquirySafeCheck();
  assert.equal(badCat.ok, false);
});

function validateAndSanquirySafeCheck() {
  return validateAndSanitizeEnquiry(
    {
      name: "Alex Morgan",
      email: "alex@example.com",
      category: "Unknown Category",
      message: "Testing invalid category rejection cleanly.",
      formStartedAt: now - 5000,
    },
    now
  );
}

test("3. Enforces honeypot, dwell-time, duplicate prevention, and client-side throttling", async () => {
  clearEmailJsClientStateForTests();

  const honeypot = validateAndSanitizeEnquiry(
    {
      name: "Bot",
      email: "bot@example.com",
      category: "General Enquiry",
      message: "Spam bot message payload test.",
      website: "https://bot.example",
      formStartedAt: now - 5000,
    },
    now
  );
  assert.equal(honeypot.ok, false);

  const tooFast = validateAndSanitizeEnquiry(
    {
      name: "Fast Bot",
      email: "fast@example.com",
      category: "General Enquiry",
      message: "Instant bot submission test.",
      formStartedAt: now - 200,
    },
    now
  );
  assert.equal(tooFast.ok, false);

  const envOverride = {
    publicKey: "pub_test",
    serviceId: "srv_test",
    templateId: "tpl_test",
  };
  const okSender = async () => ({ status: 200, text: "OK" });

  // 1st valid submission succeeds
  const first = await sendEnquiryViaEmailJs(
    {
      name: "Alex",
      email: "alex@example.com",
      category: "General Enquiry",
      message: "First enquiry checking support response.",
      formStartedAt: now - 5000,
    },
    { sendFn: okSender, nowMs: now, envOverride }
  );
  assert.equal(first.ok, true);
  assert.equal(first.message, SUPPORT_SUCCESS_MESSAGE);

  // Immediate duplicate blocked even later
  await assert.rejects(
    () =>
      sendEnquiryViaEmailJs(
        {
          name: "Alex",
          email: "alex@example.com",
          category: "General Enquiry",
          message: "First enquiry checking support response.",
          formStartedAt: now - 5000,
        },
        { sendFn: okSender, nowMs: now + 20_000, envOverride }
      ),
    /already been submitted/i
  );

  // Rapid different message within 15s cooldown throttled
  await assert.rejects(
    () =>
      sendEnquiryViaEmailJs(
        {
          name: "Alex",
          email: "alex@example.com",
          category: "Technical Support",
          message: "Second rapid enquiry sent 2 seconds later.",
          formStartedAt: now - 5000,
        },
        { sendFn: okSender, nowMs: now + 2000, envOverride }
      ),
    /wait \d+ seconds/i
  );
});

test("4. Handles EmailJS service error and network failure without falsely recording success", async () => {
  clearEmailJsClientStateForTests();
  const envOverride = {
    publicKey: "pub_test",
    serviceId: "srv_test",
    templateId: "tpl_test",
  };

  // Service error (403 origin / invalid config)
  await assert.rejects(
    () =>
      sendEnquiryViaEmailJs(
        {
          name: "Alex",
          email: "alex@example.com",
          category: "Account & Login",
          message: "Testing service error handling and retry.",
          formStartedAt: now - 5000,
        },
        {
          sendFn: async () => {
            throw { status: 403, text: "Origin not allowed" };
          },
          nowMs: now,
          envOverride,
        }
      ),
    /rejected this request/i
  );

  // Network failure (TypeError)
  await assert.rejects(
    () =>
      sendEnquiryViaEmailJs(
        {
          name: "Alex",
          email: "alex@example.com",
          category: "Account & Login",
          message: "Testing service error handling and retry.",
          formStartedAt: now - 5000,
        },
        {
          sendFn: async () => {
            throw new TypeError("Failed to fetch");
          },
          nowMs: now + 1000,
          envOverride,
        }
      ),
    /network error/i
  );

  // Retry succeeds because failed attempts did not trigger duplicate lock or cooldown
  const retry = await sendEnquiryViaEmailJs(
    {
      name: "Alex",
      email: "alex@example.com",
      category: "Account & Login",
      message: "Testing service error handling and retry.",
      formStartedAt: now - 5000,
    },
    {
      sendFn: async () => ({ status: 200, text: "OK" }),
      nowMs: now + 2000,
      envOverride,
    }
  );
  assert.equal(retry.ok, true);
  assert.equal(retry.message, SUPPORT_SUCCESS_MESSAGE);
});
