import assert from "node:assert/strict";
import test from "node:test";
import { SupportMailerError } from "@/lib/support/mailer";
import { SUPPORT_SUCCESS_MESSAGE } from "@/lib/support/constants";
import {
  clearSupportRateAndDuplicateStateForTests,
  processSupportEnquiry,
} from "@/lib/support/service";
import { SupportStorageError } from "@/lib/support/supabase";

const baseValidInput = (offsetMs = 5000) => ({
  name: "Alex Morgan",
  email: "alex.morgan@example.com",
  category: "AI Skin Analysis",
  message: "Testing SKINBEAUTY Contact Us enquiry workflow for skin care support.",
  website: "",
  formStartedAt: Date.now() - offsetMs,
});

test("1. Successful guest & authenticated enquiry saves to Supabase and delivers via Resend", async () => {
  clearSupportRateAndDuplicateStateForTests();
  const savedRows: unknown[] = [];
  const sentEmails: unknown[] = [];
  const statusUpdates: unknown[] = [];

  const deps = {
    saveEnquiry: async (row: unknown) => {
      savedRows.push(row);
      return { id: "enq-001", createdAt: "2026-12-06T13:20:00.000Z" };
    },
    sendEmail: async (payload: unknown) => {
      sentEmails.push(payload);
      return { provider: "resend" as const, id: "re_msg_001" };
    },
    updateStatus: async (id: string, status: string) => {
      statusUpdates.push({ id, status });
    },
    hasDbDuplicate: async () => false,
  };

  // Guest enquiry (userId = null)
  const guestRes = await processSupportEnquiry(
    baseValidInput(),
    { ip: "198.51.100.10", userId: null },
    deps
  );
  assert.equal(guestRes.status, 200);
  assert.equal(guestRes.body.ok, true);
  assert.equal(guestRes.body.id, "enq-001");
  assert.equal(guestRes.body.emailId, "re_msg_001");
  assert.equal(guestRes.body.message, SUPPORT_SUCCESS_MESSAGE);
  assert.equal(savedRows.length, 1);
  assert.equal(sentEmails.length, 1);
  assert.deepEqual(statusUpdates[0], { id: "enq-001", status: "emailed" });

  // Authenticated enquiry (userId set)
  const authRes = await processSupportEnquiry(
    {
      ...baseValidInput(),
      email: "member@example.com",
      message: "Authenticated user checking hair analysis follow-up guidance.",
    },
    { ip: "198.51.100.11", userId: "user-uuid-123" },
    deps
  );
  assert.equal(authRes.status, 200);
  assert.equal(authRes.body.ok, true);
});

test("2. Rejects empty fields, invalid email, and missing/invalid query category", async () => {
  clearSupportRateAndDuplicateStateForTests();

  const badName = await processSupportEnquiry(
    { ...baseValidInput(), name: " " },
    { ip: "198.51.100.20" }
  );
  assert.equal(badName.status, 400);
  assert.equal(badName.body.code, "INVALID_NAME");

  const badEmail = await processSupportEnquiry(
    { ...baseValidInput(), email: "not-an-email" },
    { ip: "198.51.100.21" }
  );
  assert.equal(badEmail.status, 400);
  assert.equal(badEmail.body.code, "INVALID_EMAIL");

  const badCategory = await processSupportEnquiry(
    { ...baseValidInput(), category: "" },
    { ip: "198.51.100.22" }
  );
  assert.equal(badCategory.status, 400);
  assert.equal(badCategory.body.code, "INVALID_CATEGORY");

  const shortMessage = await processSupportEnquiry(
    { ...baseValidInput(), message: "hi" },
    { ip: "198.51.100.23" }
  );
  assert.equal(shortMessage.status, 400);
  assert.equal(shortMessage.body.code, "INVALID_MESSAGE");
});

test("3. Enforces spam protection (honeypot, dwell time, link spam) and IP rate limiting", async () => {
  clearSupportRateAndDuplicateStateForTests();

  const honeypot = await processSupportEnquiry(
    { ...baseValidInput(), website: "https://spam.bot" },
    { ip: "198.51.100.30" }
  );
  assert.equal(honeypot.status, 400);
  assert.equal(honeypot.body.code, "SPAM_REJECTED");

  const tooFast = await processSupportEnquiry(
    { ...baseValidInput(100) },
    { ip: "198.51.100.31" }
  );
  assert.equal(tooFast.status, 400);
  assert.equal(tooFast.body.code, "SPAM_REJECTED");

  const linkSpam = await processSupportEnquiry(
    {
      ...baseValidInput(),
      message: "Check https://a.com https://b.com https://c.com https://d.com",
    },
    { ip: "198.51.100.32" }
  );
  assert.equal(linkSpam.status, 400);
  assert.equal(linkSpam.body.code, "SPAM_REJECTED");

  // Trigger rate limit on 6th attempt from same IP
  let lastStatus = 0;
  let lastCode = "";
  for (let i = 0; i < 6; i += 1) {
    const res = await processSupportEnquiry(
      { ...baseValidInput(), name: "" },
      { ip: "198.51.100.99" }
    );
    lastStatus = res.status;
    lastCode = res.body.code ?? "";
  }
  assert.equal(lastStatus, 429);
  assert.equal(lastCode, "RATE_LIMIT_EXCEEDED");
});

test("4. Handles email failure cleanly without faking success and allows retry", async () => {
  clearSupportRateAndDuplicateStateForTests();
  const statusUpdates: unknown[] = [];
  let shouldFailEmail = true;

  const deps = {
    saveEnquiry: async () => ({ id: "enq-err-1", createdAt: "2026-12-06T13:20:00.000Z" }),
    sendEmail: async () => {
      if (shouldFailEmail) {
        throw new SupportMailerError(
          "Unable to deliver your enquiry right now. Please try again in a moment.",
          502,
          "EMAIL_DELIVERY_FAILED"
        );
      }
      return { provider: "resend" as const, id: "re_retry_ok" };
    },
    updateStatus: async (id: string, status: string) => {
      statusUpdates.push({ id, status });
    },
    hasDbDuplicate: async () => false,
  };

  const failedRes = await processSupportEnquiry(
    baseValidInput(),
    { ip: "198.51.100.40" },
    deps
  );
  assert.equal(failedRes.status, 502);
  assert.equal(failedRes.body.ok, undefined);
  assert.equal(failedRes.body.code, "EMAIL_DELIVERY_FAILED");
  assert.deepEqual(statusUpdates[0], { id: "enq-err-1", status: "email_failed" });

  // Retry succeeds once provider recovers (duplicate cache did NOT lock failed submission)
  shouldFailEmail = false;
  const retryRes = await processSupportEnquiry(
    baseValidInput(),
    { ip: "198.51.100.40" },
    deps
  );
  assert.equal(retryRes.status, 200);
  assert.equal(retryRes.body.ok, true);
  assert.equal(retryRes.body.message, SUPPORT_SUCCESS_MESSAGE);
});

test("5. Handles Supabase DB failure cleanly and prevents duplicate successful submissions", async () => {
  clearSupportRateAndDuplicateStateForTests();

  const dbErrRes = await processSupportEnquiry(
    { ...baseValidInput(), email: "db.err@example.com" },
    { ip: "198.51.100.50" },
    {
      saveEnquiry: async () => {
        throw new SupportStorageError(
          "We could not record your enquiry right now. Please try again in a moment.",
          503,
          "SUPABASE_INSERT_FAILED"
        );
      },
      sendEmail: async () => {
        throw new Error("Should not send email if Supabase failed");
      },
      hasDbDuplicate: async () => false,
    }
  );
  assert.equal(dbErrRes.status, 503);
  assert.equal(dbErrRes.body.ok, undefined);
  assert.equal(dbErrRes.body.code, "SUPABASE_INSERT_FAILED");

  // Successful submit followed by immediate identical duplicate -> 409 Conflict
  const depsOk = {
    saveEnquiry: async () => ({ id: "enq-dup-1", createdAt: "2026-12-06T13:20:00.000Z" }),
    sendEmail: async () => ({ provider: "resend" as const, id: "re_dup_ok" }),
    updateStatus: async () => {},
    hasDbDuplicate: async () => false,
  };
  const first = await processSupportEnquiry(
    { ...baseValidInput(), email: "dup.check@example.com" },
    { ip: "198.51.100.51" },
    depsOk
  );
  assert.equal(first.status, 200);

  const dup = await processSupportEnquiry(
    { ...baseValidInput(), email: "dup.check@example.com" },
    { ip: "198.51.100.52" },
    depsOk
  );
  assert.equal(dup.status, 409);
  assert.equal(dup.body.code, "DUPLICATE_SUBMISSION");
});
