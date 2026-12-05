"use client";

/**
 * The online/offline guards live in the shared UI layer so every department can
 * use them; this module keeps the Super Administrator imports working.
 */
export {
  DesktopNeedsConnection,
  DesktopOnlineOnly,
  DesktopServerOnly,
  DesktopStaleNotice,
} from "@/components/ui/desktop-online";
