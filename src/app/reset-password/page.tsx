import type { Metadata } from "next";
import { ResetPasswordClient } from "@/components/ResetPasswordClient";

export const metadata: Metadata = {
  title: "Reset Password — Skinbeauty4u",
  description:
    "Set a new password for your Skinbeauty4u account using your secure recovery link.",
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage() {
  return <ResetPasswordClient />;
}
