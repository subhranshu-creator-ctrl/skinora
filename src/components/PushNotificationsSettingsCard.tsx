"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { usePwa } from "@/components/PwaRuntimeProvider";

interface PushConfigPayload {
  configured: boolean;
  publicKey: string | null;
  subscribed?: boolean;
  subscriptionCount?: number;
  storageReady?: boolean;
}

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const bytes = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    bytes[i] = rawData.charCodeAt(i);
  }
  return bytes.buffer;
}

function subscribeNoop() {
  return () => {};
}

function getPushSupportSnapshot() {
  return (
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

function getInitialNotificationPermission(): NotificationPermission {
  return "Notification" in window ? window.Notification.permission : "default";
}

export function PushNotificationsSettingsCard() {
  const { isStandalone, isIosSafari } = usePwa();
  const supported = useSyncExternalStore(
    subscribeNoop,
    getPushSupportSnapshot,
    () => false
  );
  const initialPermission = useSyncExternalStore(
    subscribeNoop,
    getInitialNotificationPermission,
    () => "default" as NotificationPermission
  );
  const [permissionOverride, setPermissionOverride] =
    useState<NotificationPermission | null>(null);
  const permission = permissionOverride ?? initialPermission;
  const [config, setConfig] = useState<PushConfigPayload | null>(null);
  const [deviceSubscribed, setDeviceSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const refreshAsyncPushState = useCallback(async () => {
    try {
      const res = await fetch("/api/push/config", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as PushConfigPayload;
        setConfig(json);
      }
    } catch {
      // Ignore transient network errors when checking push status
    }

    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window
    ) {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        setDeviceSubscribed(Boolean(sub));
      } catch {
        setDeviceSubscribed(false);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch("/api/push/config", { cache: "no-store" });
        if (active && res.ok) {
          const json = (await res.json()) as PushConfigPayload;
          setConfig(json);
        }
      } catch {
        // Ignore transient network errors
      }

      if (
        active &&
        typeof window !== "undefined" &&
        "Notification" in window &&
        "serviceWorker" in navigator &&
        "PushManager" in window
      ) {
        try {
          const reg = await navigator.serviceWorker.ready;
          const sub = await reg.pushManager.getSubscription();
          if (active) {
            setDeviceSubscribed(Boolean(sub));
          }
        } catch {
          if (active) {
            setDeviceSubscribed(false);
          }
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const handleEnable = async () => {
    setMessage(null);
    if (!supported) {
      setMessage({
        type: "info",
        text: isIosSafari && !isStandalone
          ? "On iPhone or iPad, add Skinbeauty4u to your Home Screen first to enable notifications."
          : "Web Push notifications are not supported in this browser.",
      });
      return;
    }

    if (!config?.configured || !config.publicKey) {
      setMessage({
        type: "info",
        text: "Push notifications are awaiting server VAPID configuration.",
      });
      return;
    }

    setBusy(true);
    try {
      const requested = await window.Notification.requestPermission();
      setPermissionOverride(requested);

      if (requested !== "granted") {
        setMessage({
          type: "error",
          text:
            requested === "denied"
              ? "Notifications are blocked in your browser settings. Allow notifications for Skinbeauty4u and retry."
              : "Notification permission was dismissed.",
        });
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(config.publicKey),
        });
      }

      const payload = subscription.toJSON();
      const saveRes = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const saveJson = (await saveRes.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!saveRes.ok) {
        setMessage({
          type: "error",
          text: saveJson.error || "Unable to enable notifications right now.",
        });
        return;
      }

      setDeviceSubscribed(true);
      await refreshAsyncPushState();
      setMessage({
        type: "success",
        text: "Notifications enabled for this device.",
      });
    } catch {
      setMessage({
        type: "error",
        text: "Could not register push notifications on this device.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    setBusy(true);
    setMessage(null);
    try {
      let endpoint: string | undefined;
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          endpoint = sub.endpoint;
          await sub.unsubscribe();
        }
      }

      await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(endpoint ? { endpoint } : {}),
      });

      setDeviceSubscribed(false);
      await refreshAsyncPushState();
      setMessage({
        type: "info",
        text: "Push notifications have been turned off for this device.",
      });
    } catch {
      setMessage({
        type: "error",
        text: "Unable to unsubscribe right now.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleTestNotification = async () => {
    setTesting(true);
    setMessage(null);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        sent?: number;
      };
      if (!res.ok) {
        setMessage({
          type: "error",
          text: json.error || "Unable to send a test notification.",
        });
        return;
      }
      setMessage({
        type: "success",
        text: `Test notification sent (${json.sent ?? 1} device).`,
      });
    } catch {
      setMessage({
        type: "error",
        text: "Network error while sending test notification.",
      });
    } finally {
      setTesting(false);
    }
  };

  const iosBrowserWarning = isIosSafari && !isStandalone;
  const serverReady = Boolean(config?.configured);

  return (
    <section
      data-testid="dashboard-push-settings-card"
      className="rounded-2xl border border-[#E4DFD4] bg-[#FFFFFF] p-6 flex flex-col gap-4"
    >
      <div>
        <span className="font-label text-[10px] uppercase tracking-[0.12em] text-[#0F3D2E]">
          Notifications
        </span>
        <h3 className="font-display text-[22px] text-[#27211C] mt-0.5">
          Analysis &amp; Report Alerts
        </h3>
        <p className="font-body text-[13.5px] text-[#5D584F] mt-1 leading-relaxed">
          Receive a private browser notification on this device when your AI skin or hair report is ready. You stay in complete control.
        </p>
      </div>

      {iosBrowserWarning ? (
        <p className="rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] p-3 font-body text-[12.5px] text-[#5D584F]">
          To receive notifications on iPhone or iPad, add Skinbeauty4u to your Home Screen first and open it from the app icon.
        </p>
      ) : !supported ? (
        <p className="font-body text-[12.5px] text-[#6B655D]">
          Push notifications are not supported by this browser.
        </p>
      ) : !serverReady ? (
        <p className="rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] p-3 font-body text-[12.5px] text-[#6B655D]">
          Notification alerts are optional and require VAPID keys on the deployment server before enabling.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {deviceSubscribed && permission === "granted" ? (
            <>
              <button
                type="button"
                disabled={testing || busy}
                onClick={() => void handleTestNotification()}
                className="cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] px-4 py-2 font-body text-[13px] font-medium hover:bg-[#3A312A] disabled:opacity-60"
              >
                {testing ? "Sending..." : "Send Test Notification"}
              </button>
              <button
                type="button"
                disabled={busy || testing}
                onClick={() => void handleDisable()}
                className="cursor-pointer rounded-full border border-[#D8C5B8] bg-[#FDF3F2] px-4 py-2 font-body text-[13px] font-medium text-[#7D2B2B] hover:bg-[#F9E3E1] disabled:opacity-60"
              >
                {busy ? "Updating..." : "Turn Off Notifications"}
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleEnable()}
              className="cursor-pointer rounded-full bg-[#27211C] text-[#FAF8F2] border border-[#C5A477]/70 px-5 py-2 font-body text-[13px] font-medium hover:bg-[#3A312A] disabled:opacity-60"
            >
              {busy ? "Enabling..." : "Enable Notifications"}
            </button>
          )}
        </div>
      )}

      {message && (
        <p
          role="status"
          className={`font-body text-[12.5px] ${
            message.type === "error"
              ? "text-[#7D2B2B]"
              : message.type === "success"
                ? "text-[#0F3D2E]"
                : "text-[#5D584F]"
          }`}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}
