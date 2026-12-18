import type { Metadata } from "next";
import { ResetPasswordClient } from "@/components/ResetPasswordClient";

export const metadata: Metadata = {
  title: "Reset Password — SKINBEAUTY",
  description:
    "Set a new password for your SKINBEAUTY account using your secure recovery link.",
};

export default function ResetPasswordPage() {
  return <ResetPasswordClient />;
}
