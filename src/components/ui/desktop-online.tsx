"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Info, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useDesktopOffline } from "@/lib/desktop/use-desktop-offline";

/**
 * Super Administrator screens read the head office database directly: the
 * approvals queue, the audit trail, backups and settings have no local
 * snapshot, and account creation or password reset is hashed by the server.
 *
 * Offline, those pages can still be shown from the service worker's copy, but
 * their buttons would fail silently. These guards state the requirement
 * instead, so an administrator never believes a backup ran or a decision was
 * recorded when the request never left the computer.
 */

function Notice({
  tone,
  className,
  children,
}: {
  tone: "warning" | "info";
  className?: string;
  children: ReactNode;
}) {
  const Icon = tone === "warning" ? WifiOff : Info;
  return (
    <div
      role="status"
      className={cn(
        "print-hidden flex items-start gap-2.5 rounded-lg px-3.5 py-3 text-[12.5px] font-medium leading-5 ring-1 ring-inset",
        tone === "warning"
          ? "bg-[#fdf6ef] text-[#9c5315] ring-[#f6d3b0]"
          : "bg-canvas text-muted ring-line",
        className,
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </div>
  );
}

/** Shown on a cached page whose figures were captured at the last connection. */
export function DesktopStaleNotice({
  message,
  className,
}: {
  message: string;
  className?: string;
}) {
  const offline = useDesktopOffline();
  if (!offline) return null;
  return (
    <Notice tone="info" className={className}>
      {message}
    </Notice>
  );
}

/** Hides a server-only control while offline and explains why. */
export function DesktopNeedsConnection({
  message,
  className,
  children,
}: {
  message: string;
  className?: string;
  children: ReactNode;
}) {
  const offline = useDesktopOffline();
  if (offline) {
    return (
      <Notice tone="warning" className={className}>
        {message}
      </Notice>
    );
  }
  return <>{children}</>;
}

/** Renders its children only when the desktop client can reach the server. */
export function DesktopOnlineOnly({ children }: { children: ReactNode }) {
  const offline = useDesktopOffline();
  return offline ? null : <>{children}</>;
}

/**
 * A control that needs the server even when the connection is up during this
 * page view: the desktop client has no offline path for it at all. The first
 * client render matches the server-rendered markup, so hydration is untouched.
 */
export function DesktopServerOnly({
  message,
  className,
  children,
}: {
  message: string;
  className?: string;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || !desktopBridge()) return <>{children}</>;
  return (
    <Notice tone="warning" className={className}>
      {message}
    </Notice>
  );
}
