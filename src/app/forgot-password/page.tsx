import type { Metadata } from "next";
import { ForgotPasswordClient } from "@/components/ForgotPasswordClient";

export const metadata: Metadata = {
  title: "Forgot Password — Skinbeauty4u",
  description:
    "Request a secure password reset link for your Skinbeauty4u account.",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordClient />;
}
