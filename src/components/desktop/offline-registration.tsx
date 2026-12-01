"use client";

import { useEffect } from "react";
import { desktopBridge } from "@/lib/desktop/bridge";

/**
 * Registers the offline page cache only inside the desktop client, so the
 * ordinary website keeps its normal network behaviour.
 */
export function OfflineRegistration() {
  useEffect(() => {
    if (!desktopBridge() || !("serviceWorker" in navigator)) return;
    const register = () => {
      void navigator.serviceWorker.register("/sw.js").catch(() => {
        // Offline caching is best-effort; the bridge and outbox still work.
      });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);

  return null;
}
