import { hashPassword, verifyPassword } from "@/lib/auth";
import { normalizeUserGender, type UserGender } from "@/lib/memberId/gender";
import {
  findUserById,
  updateLocalUserPassword,
  updateLocalUserProfile,
  type PublicUser,
} from "@/lib/serverStore";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { normalizeAndValidateWhatsApp } from "@/lib/whatsapp/service";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export class ProfileValidationError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 400, code = "VALIDATION_ERROR") {
    super(message);
    this.name = "ProfileValidationError";
    this.status = status;
    this.code = code;
  }
}

function isMissingProfileSchemaError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  const code = error.code || "";
  const msg = (error.message || "").toLowerCase();
  return (
    code === "PGRST202" ||
    code === "PGRST205" ||
    code === "42883" ||
    code === "42P01" ||
    msg.includes("could not find the function") ||
    msg.includes("could not find the table") ||
    msg.includes("does not exist")
  );
}

export function validateProfilePasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (password.length > 128) {
    return "Password must be 128 characters or fewer.";
  }
  const hasLetter = /[A-Za-z]/.test(password);
  const hasDigitOrSymbol = /[0-9!@#$%^&*()_\-+={[}\]|\\:;"'<>,.?/~`]/.test(
    password
  );
  if (!hasLetter || !hasDigitOrSymbol) {
    return "Password must contain at least one letter and one number or special character.";
  }
  return null;
}

export async function updateAuthenticatedUserProfile(params: {
  user: PublicUser;
  fullName: string;
  email: string;
  gender?: unknown;
  whatsappNumber?: string | null;
  countryCodeHint?: string | null;
  preferredReportDelivery?: string | null;
}): Promise<{
  user: PublicUser;
  emailChanged: boolean;
}> {
  const cleanName = params.fullName.trim();
  if (cleanName.length < 2 || cleanName.length > 100) {
    throw new ProfileValidationError(
      "Full name must be between 2 and 100 characters.",
      400,
      "INVALID_FULL_NAME"
    );
  }

  const cleanEmail = params.email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(cleanEmail)) {
    throw new ProfileValidationError(
      "Please enter a valid email address.",
      400,
      "INVALID_EMAIL_FORMAT"
    );
  }

  const waResult = normalizeAndValidateWhatsApp(
    params.whatsappNumber ?? null,
    params.countryCodeHint ?? null
  );
  if (!waResult.valid) {
    throw new ProfileValidationError(
      waResult.error || "Invalid WhatsApp number.",
      400,
      "INVALID_WHATSAPP_NUMBER"
    );
  }

  const prefRaw = (params.preferredReportDelivery ?? "email").trim().toLowerCase();
  if (prefRaw !== "email" && prefRaw !== "whatsapp") {
    throw new ProfileValidationError(
      "Preferred report delivery must be 'email' or 'whatsapp'.",
      400,
      "INVALID_DELIVERY_PREFERENCE"
    );
  }
  const preferredReportDelivery: "email" | "whatsapp" = prefRaw;
  let validatedGender: UserGender | undefined;
  if (params.gender !== undefined) {
    const normalized = normalizeUserGender(params.gender);
    if (!normalized) {
      throw new ProfileValidationError(
        "Please select a valid gender (Male or Female).",
        400,
        "INVALID_GENDER"
      );
    }
    validatedGender = normalized;
  }
  const emailChanged = cleanEmail !== params.user.email.trim().toLowerCase();

  if (getSupabaseConfig().configured) {
    const supabase = await createClient();
    if (!supabase) {
      throw new ProfileValidationError(
        "Authentication session could not be verified.",
        401,
        "UNAUTHORIZED"
      );
    }

    let { data, error } = await supabase.rpc("update_own_user_profile", {
      p_full_name: cleanName,
      p_email: cleanEmail,
      p_whatsapp_number: waResult.normalized,
      p_preferred_delivery: preferredReportDelivery,
      ...(validatedGender ? { p_gender: validatedGender } : {}),
    });

    if (error && isMissingProfileSchemaError(error) && validatedGender) {
      const legacyRetry = await supabase.rpc("update_own_user_profile", {
        p_full_name: cleanName,
        p_email: cleanEmail,
        p_whatsapp_number: waResult.normalized,
        p_preferred_delivery: preferredReportDelivery,
      });
      data = legacyRetry.data;
      error = legacyRetry.error;
      if (!error) {
        await supabase.auth
          .updateUser({ data: { gender: validatedGender } })
          .catch(() => undefined);
      }
    }

    if (!error && data && typeof data === "object") {
      if (emailChanged) {
        await supabase.auth.refreshSession().catch(() => undefined);
      }
      const p = data as Record<string, unknown>;
      const resolvedGender =
        normalizeUserGender(p.gender) ?? validatedGender ?? params.user.gender ?? null;
      await updateLocalUserProfile({
        userId: params.user.id,
        fullName: cleanName,
        email: cleanEmail,
        gender: resolvedGender,
        whatsappNumber: waResult.normalized,
        whatsappVerified: Boolean(p.whatsappVerified),
        preferredReportDelivery,
      }).catch(() => undefined);

      return {
        emailChanged,
        user: {
          ...params.user,
          memberId:
            typeof p.memberId === "string" && p.memberId.trim()
              ? p.memberId.trim().toUpperCase()
              : params.user.memberId ?? null,
          gender: resolvedGender,
          name: cleanName,
          email: cleanEmail,
          whatsappNumber: waResult.normalized,
          whatsappVerified: Boolean(p.whatsappVerified),
          preferredReportDelivery,
        },
      };
    }

    if (error && !isMissingProfileSchemaError(error)) {
      const msg = error.message || "";
      if (msg.includes("INVALID_GENDER")) {
        throw new ProfileValidationError(
          "Please select a valid gender (Male or Female).",
          400,
          "INVALID_GENDER"
        );
      }
      if (msg.includes("EMAIL_ALREADY_IN_USE")) {
        throw new ProfileValidationError(
          "An account with this email address already exists.",
          409,
          "EMAIL_ALREADY_IN_USE"
        );
      }
      if (msg.includes("EMAIL_RESERVED")) {
        throw new ProfileValidationError(
          "This email address is reserved and cannot be assigned.",
          403,
          "EMAIL_RESERVED"
        );
      }
      if (msg.includes("INVALID_WHATSAPP_NUMBER")) {
        throw new ProfileValidationError(
          "Enter a valid WhatsApp number including country code.",
          400,
          "INVALID_WHATSAPP_NUMBER"
        );
      }
      throw new ProfileValidationError(
        msg || "Unable to update profile in Supabase.",
        400,
        "PROFILE_UPDATE_FAILED"
      );
    }

    // Migration not applied yet fallback:
    if (emailChanged) {
      throw new ProfileValidationError(
        "Direct email updates without confirmation require applying the user_profile_whatsapp SQL migration in Supabase Dashboard SQL Editor.",
        503,
        "PROFILE_MIGRATION_REQUIRED"
      );
    }

    const { error: metaErr } = await supabase.auth.updateUser({
      data: {
        name: cleanName,
        full_name: cleanName,
        ...(validatedGender ? { gender: validatedGender } : {}),
        whatsapp_number: waResult.normalized,
        preferred_report_delivery: preferredReportDelivery,
      },
    });
    if (metaErr) {
      throw new ProfileValidationError(
        metaErr.message || "Unable to update user metadata.",
        400,
        "PROFILE_UPDATE_FAILED"
      );
    }

    const resolvedGender = validatedGender ?? params.user.gender ?? null;
    await updateLocalUserProfile({
      userId: params.user.id,
      fullName: cleanName,
      email: cleanEmail,
      gender: resolvedGender,
      whatsappNumber: waResult.normalized,
      preferredReportDelivery,
    }).catch(() => undefined);

    return {
      emailChanged: false,
      user: {
        ...params.user,
        gender: resolvedGender,
        name: cleanName,
        whatsappNumber: waResult.normalized,
        whatsappVerified: false,
        preferredReportDelivery,
      },
    };
  }

  // Local store mode (offline / automated tests)
  try {
    const updated = await updateLocalUserProfile({
      userId: params.user.id,
      fullName: cleanName,
      email: cleanEmail,
      gender: validatedGender,
      whatsappNumber: waResult.normalized,
      preferredReportDelivery,
    });
    return { user: updated, emailChanged };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "EMAIL_ALREADY_IN_USE") {
      throw new ProfileValidationError(
        "An account with this email address already exists.",
        409,
        "EMAIL_ALREADY_IN_USE"
      );
    }
    if (msg === "EMAIL_RESERVED") {
      throw new ProfileValidationError(
        "This email address is reserved and cannot be assigned.",
        403,
        "EMAIL_RESERVED"
      );
    }
    throw new ProfileValidationError(
      msg || "Unable to update profile.",
      400,
      "PROFILE_UPDATE_FAILED"
    );
  }
}

export async function changeAuthenticatedUserPassword(params: {
  user: PublicUser;
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ ok: true }> {
  const { currentPassword, newPassword, confirmPassword } = params;

  if (!currentPassword) {
    throw new ProfileValidationError(
      "Please enter your current password.",
      400,
      "CURRENT_PASSWORD_REQUIRED"
    );
  }

  const strengthErr = validateProfilePasswordStrength(newPassword);
  if (strengthErr) {
    throw new ProfileValidationError(strengthErr, 400, "WEAK_PASSWORD");
  }

  if (newPassword !== confirmPassword) {
    throw new ProfileValidationError(
      "New password and confirmation do not match.",
      400,
      "PASSWORD_MISMATCH"
    );
  }

  if (currentPassword === newPassword) {
    throw new ProfileValidationError(
      "Please choose a new password that differs from your current password.",
      400,
      "PASSWORD_UNCHANGED"
    );
  }

  if (getSupabaseConfig().configured) {
    const supabase = await createClient();
    if (!supabase) {
      throw new ProfileValidationError(
        "Authentication session required.",
        401,
        "UNAUTHORIZED"
      );
    }

    // Verify current credentials against Supabase before mutating password
    const { error: verifyErr } = await supabase.auth.signInWithPassword({
      email: params.user.email,
      password: currentPassword,
    });
    if (verifyErr) {
      throw new ProfileValidationError(
        "Current password is incorrect.",
        403,
        "INVALID_CURRENT_PASSWORD"
      );
    }

    const { error: updateErr } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (updateErr) {
      throw new ProfileValidationError(
        updateErr.message || "Unable to update password.",
        400,
        "PASSWORD_UPDATE_FAILED"
      );
    }

    return { ok: true };
  }

  const stored = await findUserById(params.user.id);
  if (!stored) {
    throw new ProfileValidationError("Account not found.", 404, "USER_NOT_FOUND");
  }

  if (!verifyPassword(currentPassword, stored.passwordHash)) {
    throw new ProfileValidationError(
      "Current password is incorrect.",
      403,
      "INVALID_CURRENT_PASSWORD"
    );
  }

  const newHash = hashPassword(newPassword);
  await updateLocalUserPassword({
    userId: params.user.id,
    passwordHash: newHash,
  });

  return { ok: true };
}
