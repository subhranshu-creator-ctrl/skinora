import type { Metadata } from "next";
import { ForgotPasswordClient } from "@/components/ForgotPasswordClient";

export const metadata: Metadata = {
  title: "Forgot Password — GlowAi4U",
  description:
    "Request a secure password reset link for your GlowAi4U account.",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordClient />;
}
