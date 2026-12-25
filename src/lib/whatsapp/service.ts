export interface WhatsAppValidationResult {
  valid: boolean;
  normalized: string | null;
  error?: string;
}

export interface WhatsAppIntegrationStatus {
  configured: boolean;
  provider: "whatsapp_cloud" | "twilio_whatsapp" | null;
  reason: string;
}

export const COMMON_COUNTRY_CODES = [
  { code: "+91", label: "India (+91)" },
  { code: "+1", label: "US / Canada (+1)" },
  { code: "+44", label: "UK (+44)" },
  { code: "+971", label: "UAE (+971)" },
  { code: "+65", label: "Singapore (+65)" },
  { code: "+61", label: "Australia (+61)" },
  { code: "+49", label: "Germany (+49)" },
  { code: "+33", label: "France (+33)" },
  { code: "+81", label: "Japan (+81)" },
] as const;

const E164_PATTERN = /^\+[1-9][0-9]{6,14}$/;

/**
 * Validates and normalizes an optional WhatsApp number with international country code.
 * Empty input is always valid because WhatsApp is strictly optional.
 */
export function normalizeAndValidateWhatsApp(
  raw: string | null | undefined,
  countryCodeHint?: string | null
): WhatsAppValidationResult {
  if (!raw || typeof raw !== "string" || raw.trim().length === 0) {
    return { valid: true, normalized: null };
  }

  const stripped = raw.trim().replace(/[\s\-().]/g, "");
  let candidate = stripped;

  if (!candidate.startsWith("+")) {
    const cleanCode = (countryCodeHint ?? "").trim().replace(/[^\d+]/g, "");
    const prefix = cleanCode
      ? cleanCode.startsWith("+")
        ? cleanCode
        : `+${cleanCode}`
      : "";
    if (!prefix) {
      return {
        valid: false,
        normalized: null,
        error:
          "Include an international country code (for example +919876543210) or select a country code.",
      };
    }
    const localDigits = candidate.replace(/^0+/, "");
    candidate = `${prefix}${localDigits}`;
  }

  if (!E164_PATTERN.test(candidate)) {
    return {
      valid: false,
      normalized: null,
      error:
        "Enter a valid WhatsApp number with country code (7 to 15 digits total, e.g., +919876543210).",
    };
  }

  return { valid: true, normalized: candidate };
}

export function getWhatsAppDeliveryStatus(): WhatsAppIntegrationStatus {
  const cloudToken = process.env.WHATSAPP_CLOUD_API_TOKEN?.trim();
  const cloudPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (cloudToken && cloudPhoneId) {
    return {
      configured: true,
      provider: "whatsapp_cloud",
      reason: "WhatsApp Cloud API credentials configured.",
    };
  }

  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twilioFrom = process.env.TWILIO_WHATSAPP_FROM?.trim();
  if (twilioSid && twilioToken && twilioFrom) {
    return {
      configured: true,
      provider: "twilio_whatsapp",
      reason: "Twilio WhatsApp gateway configured.",
    };
  }

  return {
    configured: false,
    provider: null,
    reason:
      "WhatsApp delivery is not yet configured on this server. Your number is safely stored and email report delivery remains active.",
  };
}

export async function attemptWhatsAppReportDelivery(params: {
  whatsappNumber: string | null | undefined;
  whatsappVerified: boolean;
  reportId: string;
}): Promise<{
  ok: boolean;
  status: number;
  code: string;
  message: string;
}> {
  const integration = getWhatsAppDeliveryStatus();
  if (!integration.configured) {
    return {
      ok: false,
      status: 501,
      code: "WHATSAPP_NOT_CONFIGURED",
      message:
        "WhatsApp delivery is not yet available because WhatsApp integration is not configured on this server. No WhatsApp message was sent.",
    };
  }

  const cleanNumber = params.whatsappNumber?.trim() || "";
  if (!cleanNumber) {
    return {
      ok: false,
      status: 400,
      code: "WHATSAPP_NUMBER_MISSING",
      message:
        "Add a WhatsApp number in Edit Profile before requesting WhatsApp report delivery.",
    };
  }

  if (!params.whatsappVerified) {
    return {
      ok: false,
      status: 403,
      code: "WHATSAPP_NUMBER_NOT_VERIFIED",
      message:
        "Reports cannot be sent until your WhatsApp number is verified and authorized for delivery.",
    };
  }

  // Gateway webhook integration hook when verified + configured
  return {
    ok: false,
    status: 501,
    code: "WHATSAPP_GATEWAY_PENDING",
    message: `WhatsApp delivery adapter (${integration.provider}) requires template approval before dispatching report ${params.reportId}.`,
  };
}
