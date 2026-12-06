export const SUPPORT_EMAIL = "skinbeauty.support@gmail.com";
export const SUPPORT_EMAIL_SUBJECT = "SKINBEAUTY Support Query";
export const SUPPORT_MAILTO_HREF = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
  SUPPORT_EMAIL_SUBJECT
)}`;

export const SUPPORT_QUERY_CATEGORIES = [
  "General Enquiry",
  "AI Skin Analysis",
  "AI Hair Analysis",
  "Account & Login",
  "Subscription & Payment",
  "Technical Support",
  "Other",
] as const;

export type SupportQueryCategory = (typeof SUPPORT_QUERY_CATEGORIES)[number];
