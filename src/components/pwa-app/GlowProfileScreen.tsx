"use client";

import Link from "next/link";
import { useState } from "react";
import { DigitalMemberIdCard } from "@/components/DigitalMemberIdCard";
import { PushNotificationsSettingsCard } from "@/components/PushNotificationsSettingsCard";
import { PwaInstallButton } from "@/components/PwaInstallButton";
import { SupportEnquiryForm } from "@/components/SupportEnquiryForm";
import {
  IconBell,
  IconChevronRight,
  IconCrown,
  IconFileText,
  IconHelpCircle,
  IconShieldCheck,
  IconUser,
} from "@/components/pwa-app/GlowIcons";
import type { GlowScreenId } from "@/lib/appSections";
import type { PublicUser } from "@/lib/serverStore";

interface GlowProfileScreenProps {
  user: PublicUser;
  onNavigate: (screen: GlowScreenId) => void;
  onUserUpdated: (updated: PublicUser) => void;
  onSignOut: () => Promise<void> | void;
  onToast: (message: string) => void;
}

export function GlowProfileScreen({
  user,
  onNavigate,
  onUserUpdated,
  onSignOut,
  onToast,
}: GlowProfileScreenProps) {
  const [editingProfile, setEditingProfile] = useState(false);
  const [fullName, setFullName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [whatsappNumber, setWhatsappNumber] = useState(user.whatsappNumber || "");
  const [savingProfile, setSavingProfile] = useState(false);

  const [remindersEnabled, setRemindersEnabled] = useState<boolean>(
    user.concerns?.routineRemindersEnabled ?? true
  );
  const [showIdCard, setShowIdCard] = useState(false);
  const [showSupport, setShowSupport] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          whatsappNumber: whatsappNumber.trim() || null,
          preferredReportDelivery: user.preferredReportDelivery ?? "email",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: PublicUser;
        error?: string;
        message?: string;
      };
      if (!res.ok || !data.user) {
        onToast(data.error || "Unable to update profile.");
        return;
      }
      onUserUpdated(data.user);
      setEditingProfile(false);
      onToast(data.message || "Profile saved");
    } catch {
      onToast("Network error while saving profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleToggleReminders = async (checked: boolean) => {
    setRemindersEnabled(checked);
    try {
      const res = await fetch("/api/auth/concerns", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ routineRemindersEnabled: checked }),
      });
      const data = (await res.json().catch(() => ({}))) as { user?: PublicUser };
      if (res.ok && data.user) {
        onUserUpdated(data.user);
      }
      onToast(checked ? "Routine reminders enabled" : "Routine reminders paused");
    } catch {
      onToast("Could not update reminder preference.");
    }
  };

  return (
    <section
      data-testid="glow-screen-19"
      className="flex flex-col min-h-full px-5 pt-6 pb-24 bg-[#FAF7F1]"
    >
      {/* Profile Header Card */}
      <div className="flex items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-[#241F1A] border border-[#C5A477]/65 text-[#E6C896] font-glow-serif font-bold text-xl flex items-center justify-center shrink-0 shadow-sm">
            {(user.name || user.email || "G").charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h1 className="font-glow-serif text-xl font-semibold text-[#241F1A] leading-tight truncate">
              {user.name}
            </h1>
            <p className="text-xs text-[#6E6559] truncate">
              {user.concerns?.skinType || "Skin Profile"} •{" "}
              {user.concerns?.age ? `Age ${user.concerns.age}` : user.email}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setEditingProfile((v) => !v)}
          className="cursor-pointer rounded-full bg-white border border-[#E6DEC8] hover:border-[#C5A477] px-3.5 py-1.5 text-[11px] font-semibold text-[#8D6E42] transition"
        >
          {editingProfile ? "Cancel" : "Edit"}
        </button>
      </div>

      {editingProfile && (
        <form
          onSubmit={(e) => void handleSaveProfile(e)}
          className="bg-white rounded-3xl p-4 shadow-[0_8px_24px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8] space-y-3 mb-4"
        >
          <p className="text-xs font-semibold text-[#241F1A]">Edit Personal Information</p>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Full name"
            className="w-full rounded-xl border border-[#E6DEC8] bg-[#FAF7F1] px-3 py-2 text-xs text-[#241F1A] focus:border-[#B69156] focus:outline-none"
          />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email address"
            className="w-full rounded-xl border border-[#E6DEC8] bg-[#FAF7F1] px-3 py-2 text-xs text-[#241F1A] focus:border-[#B69156] focus:outline-none"
          />
          <input
            type="tel"
            value={whatsappNumber}
            onChange={(e) => setWhatsappNumber(e.target.value)}
            placeholder="WhatsApp number with country code (optional)"
            className="w-full rounded-xl border border-[#E6DEC8] bg-[#FAF7F1] px-3 py-2 text-xs text-[#241F1A] focus:border-[#B69156] focus:outline-none"
          />
          <button
            type="submit"
            disabled={savingProfile}
            className="cursor-pointer w-full py-2.5 rounded-xl bg-[#241F1A] text-[#FAF7F1] border border-[#C5A477]/45 text-xs font-semibold disabled:opacity-60"
          >
            {savingProfile ? "Saving..." : "Save Profile"}
          </button>
        </form>
      )}

      {/* Main Navigation Menu Card */}
      <div className="bg-white rounded-3xl shadow-[0_8px_24px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8] divide-y divide-[#E6DEC8]/70 text-xs mb-4 overflow-hidden">
        <button
          type="button"
          onClick={() => onNavigate(2)}
          className="cursor-pointer w-full p-4 flex items-center justify-between hover:bg-[#FAF7F1]/70 transition"
        >
          <span className="flex items-center gap-3 font-medium text-[#241F1A]">
            <IconUser className="w-4 h-4 text-[#8D6E42]" />
            <span>Skin Preferences</span>
          </span>
          <IconChevronRight className="text-[#6E6559]" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate(17)}
          className="cursor-pointer w-full p-4 flex items-center justify-between hover:bg-[#FAF7F1]/70 transition"
        >
          <span className="flex items-center gap-3 font-medium text-[#241F1A]">
            <IconFileText className="w-4 h-4 text-[#8D6E42]" />
            <span>Previous Reports</span>
          </span>
          <IconChevronRight className="text-[#6E6559]" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate(18)}
          className="cursor-pointer w-full p-4 flex items-center justify-between hover:bg-[#FAF7F1]/70 transition"
        >
          <span className="flex items-center gap-3 font-medium text-[#241F1A]">
            <IconCrown className="w-4 h-4 text-[#8D6E42]" />
            <span>Subscription</span>
          </span>
          <span className="text-[#8D6E42] font-semibold">Manage</span>
        </button>

        <div className="w-full p-4 flex items-center justify-between">
          <span className="flex items-center gap-3 font-medium text-[#241F1A]">
            <IconBell className="w-4 h-4 text-[#8D6E42]" />
            <span>Routine Reminders</span>
          </span>
          <input
            type="checkbox"
            aria-label="Toggle routine reminders"
            checked={remindersEnabled}
            onChange={(e) => void handleToggleReminders(e.target.checked)}
            className="accent-[#9E7B42] w-4 h-4 cursor-pointer"
          />
        </div>

        <button
          type="button"
          onClick={() => onNavigate(10)}
          className="cursor-pointer w-full p-4 flex items-center justify-between hover:bg-[#FAF7F1]/70 transition"
        >
          <span className="flex items-center gap-3 font-medium text-[#241F1A]">
            <IconShieldCheck className="w-4 h-4 text-[#8D6E42]" />
            <span>Privacy &amp; Data Controls</span>
          </span>
          <IconChevronRight className="text-[#6E6559]" />
        </button>

        <button
          type="button"
          onClick={() => setShowSupport((v) => !v)}
          className="cursor-pointer w-full p-4 flex items-center justify-between hover:bg-[#FAF7F1]/70 transition"
        >
          <span className="flex items-center gap-3 font-medium text-[#241F1A]">
            <IconHelpCircle className="w-4 h-4 text-[#8D6E42]" />
            <span>Help &amp; Support</span>
          </span>
          <IconChevronRight className="text-[#6E6559]" />
        </button>
      </div>

      {/* Expandable Member ID Card */}
      <div className="mb-4">
        <button
          type="button"
          onClick={() => setShowIdCard((v) => !v)}
          className="cursor-pointer w-full bg-white rounded-2xl p-3.5 shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border border-[#E6DEC8] text-xs font-semibold text-[#241F1A] flex items-center justify-between hover:border-[#C5A477] transition"
        >
          <span>Digital Member ID Card ({user.memberId || "Active"})</span>
          <span className="text-[#8D6E42]">{showIdCard ? "Hide" : "View"}</span>
        </button>
        {showIdCard && (
          <div className="mt-3">
            <DigitalMemberIdCard user={user} />
          </div>
        )}
      </div>

      {showSupport && (
        <div className="bg-white rounded-2xl p-4 shadow-[0_8px_22px_-12px_rgba(36,31,26,0.08)] border border-[#E6DEC8] mb-4">
          <SupportEnquiryForm
            onSuccessDone={() => {
              setShowSupport(false);
              onToast("Support enquiry submitted");
            }}
            onCancel={() => setShowSupport(false)}
          />
        </div>
      )}

      {/* PWA Install & Push Notifications */}
      <div className="space-y-3 mb-4">
        <PwaInstallButton variant="settings" />
        <PushNotificationsSettingsCard />
      </div>

      {/* Web Links */}
      <div className="space-y-2 mb-4 text-xs">
        <Link
          href="/dashboard"
          className="w-full bg-white rounded-2xl p-3.5 shadow-[0_6px_18px_-10px_rgba(36,31,26,0.08)] border border-[#E6DEC8] font-medium text-[#241F1A] flex items-center justify-between hover:border-[#C5A477] transition"
        >
          <span>Open Full Web Dashboard</span>
          <IconChevronRight className="text-[#6E6559]" />
        </Link>
        {user.isCeo && (
          <Link
            href="/ceo"
            className="w-full bg-[#FBF6EC] border border-[#C5A477]/65 rounded-2xl p-3.5 font-semibold text-[#8D6E42] flex items-center justify-between"
          >
            <span>CEO Control Center</span>
            <IconChevronRight />
          </Link>
        )}
      </div>

      <button
        type="button"
        disabled={signingOut}
        onClick={async () => {
          setSigningOut(true);
          try {
            await onSignOut();
          } finally {
            setSigningOut(false);
          }
        }}
        className="cursor-pointer w-full py-3 rounded-2xl bg-white text-[#8E4722] font-semibold text-xs shadow-sm border border-[#E6DEC8] hover:border-[#B86A3A]/50 disabled:opacity-60 transition"
      >
        {signingOut ? "Signing Out..." : "Log Out"}
      </button>
    </section>
  );
}
