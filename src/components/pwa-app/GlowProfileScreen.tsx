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
      className="flex flex-col min-h-full px-5 pt-6 pb-24 bg-[#FAF6F0]"
    >
      {/* Header matching prototype */}
      <div className="flex items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-[#FDECE5] text-[#D95D39] font-glow-serif font-bold text-xl flex items-center justify-center shrink-0">
            {(user.name || user.email || "G").charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h1 className="font-glow-serif text-xl font-semibold text-[#1C1A17] leading-tight truncate">
              {user.name}
            </h1>
            <p className="text-xs text-[#6E655F] truncate">
              {user.concerns?.skinType || "Skin Profile"} •{" "}
              {user.concerns?.age ? `Age ${user.concerns.age}` : user.email}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setEditingProfile((v) => !v)}
          className="cursor-pointer rounded-full bg-white border border-[#EDE5DC] px-3 py-1.5 text-[11px] font-semibold text-[#D95D39]"
        >
          {editingProfile ? "Cancel" : "Edit"}
        </button>
      </div>

      {editingProfile && (
        <form
          onSubmit={(e) => void handleSaveProfile(e)}
          className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] border border-[#EDE5DC] space-y-3 mb-4"
        >
          <p className="text-xs font-semibold text-[#1C1A17]">Edit Personal Information</p>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Full name"
            className="w-full rounded-xl border border-[#EDE5DC] bg-[#FAF6F0] px-3 py-2 text-xs text-[#1C1A17]"
          />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email address"
            className="w-full rounded-xl border border-[#EDE5DC] bg-[#FAF6F0] px-3 py-2 text-xs text-[#1C1A17]"
          />
          <input
            type="tel"
            value={whatsappNumber}
            onChange={(e) => setWhatsappNumber(e.target.value)}
            placeholder="WhatsApp number with country code (optional)"
            className="w-full rounded-xl border border-[#EDE5DC] bg-[#FAF6F0] px-3 py-2 text-xs text-[#1C1A17]"
          />
          <button
            type="submit"
            disabled={savingProfile}
            className="cursor-pointer w-full py-2.5 rounded-xl bg-[#D95D39] text-white text-xs font-semibold disabled:opacity-60"
          >
            {savingProfile ? "Saving..." : "Save Profile"}
          </button>
        </form>
      )}

      {/* Main Prototype Menu Card */}
      <div className="bg-white rounded-2xl shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] divide-y divide-[#EDE5DC]/60 text-xs mb-4">
        <button
          type="button"
          onClick={() => onNavigate(2)}
          className="cursor-pointer w-full p-4 flex items-center justify-between"
        >
          <span className="flex items-center gap-3 font-medium">
            <IconUser className="w-4 h-4 text-[#D95D39]" />
            <span>Skin Preferences</span>
          </span>
          <IconChevronRight className="text-[#6E655F]" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate(17)}
          className="cursor-pointer w-full p-4 flex items-center justify-between"
        >
          <span className="flex items-center gap-3 font-medium">
            <IconFileText className="text-[#D95D39]" />
            <span>Previous Reports</span>
          </span>
          <IconChevronRight className="text-[#6E655F]" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate(18)}
          className="cursor-pointer w-full p-4 flex items-center justify-between"
        >
          <span className="flex items-center gap-3 font-medium">
            <IconCrown className="text-[#D95D39]" />
            <span>Subscription</span>
          </span>
          <span className="text-[#D95D39] font-semibold">Manage</span>
        </button>

        <div className="w-full p-4 flex items-center justify-between">
          <span className="flex items-center gap-3 font-medium">
            <IconBell className="text-[#D95D39]" />
            <span>Routine Reminders</span>
          </span>
          <input
            type="checkbox"
            aria-label="Toggle routine reminders"
            checked={remindersEnabled}
            onChange={(e) => void handleToggleReminders(e.target.checked)}
            className="accent-[#D95D39] w-4 h-4 cursor-pointer"
          />
        </div>

        <button
          type="button"
          onClick={() => onNavigate(10)}
          className="cursor-pointer w-full p-4 flex items-center justify-between"
        >
          <span className="flex items-center gap-3 font-medium">
            <IconShieldCheck className="w-4 h-4 text-[#D95D39]" />
            <span>Privacy &amp; Data Controls</span>
          </span>
          <IconChevronRight className="text-[#6E655F]" />
        </button>

        <button
          type="button"
          onClick={() => setShowSupport((v) => !v)}
          className="cursor-pointer w-full p-4 flex items-center justify-between"
        >
          <span className="flex items-center gap-3 font-medium">
            <IconHelpCircle className="text-[#D95D39]" />
            <span>Help &amp; Support</span>
          </span>
          <IconChevronRight className="text-[#6E655F]" />
        </button>
      </div>

      {/* Expandable Member ID Card */}
      <div className="mb-4">
        <button
          type="button"
          onClick={() => setShowIdCard((v) => !v)}
          className="cursor-pointer w-full bg-white rounded-2xl p-3.5 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] text-xs font-semibold text-[#1C1A17] flex items-center justify-between"
        >
          <span>Digital Member ID Card ({user.memberId || "Active"})</span>
          <span className="text-[#D95D39]">{showIdCard ? "Hide" : "View"}</span>
        </button>
        {showIdCard && (
          <div className="mt-3">
            <DigitalMemberIdCard user={user} />
          </div>
        )}
      </div>

      {showSupport && (
        <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] mb-4">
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
          className="block w-full bg-white rounded-2xl p-3.5 shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] font-medium text-[#1C1A17] flex items-center justify-between"
        >
          <span>Open Full Web Dashboard</span>
          <IconChevronRight className="text-[#6E655F]" />
        </Link>
        {user.isCeo && (
          <Link
            href="/ceo"
            className="block w-full bg-[#FDECE5] rounded-2xl p-3.5 font-semibold text-[#D95D39] flex items-center justify-between"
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
        className="cursor-pointer w-full py-3 rounded-2xl bg-white text-[#E07A5F] font-semibold text-xs shadow-[0_4px_16px_-4px_rgba(28,26,23,0.04)] border border-[#EDE5DC] disabled:opacity-60"
      >
        {signingOut ? "Signing Out..." : "Log Out"}
      </button>
    </section>
  );
}
