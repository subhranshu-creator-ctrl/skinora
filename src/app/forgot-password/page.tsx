import type { Metadata } from "next";
import { ForgotPasswordClient } from "@/components/ForgotPasswordClient";

export const metadata: Metadata = {
  title: "Forgot Password — SKINBEAUTY",
  description:
    "Request a secure password reset link for your SKINBEAUTY account.",
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordClient />;
}
