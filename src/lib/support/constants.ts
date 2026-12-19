export const SUPPORT_EMAIL = "skinbeauty.support@gmail.com";

export const SUPPORT_SUCCESS_MESSAGE =
  "Thank you for contacting Skinbeauty4u! Your enquiry has been submitted successfully. We'll get back to you soon.";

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
