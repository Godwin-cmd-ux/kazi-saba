"use client";

import { useEffect, useState } from "react";
import { desktopIsOffline } from "@/lib/desktop/bridge";

/**
 * Tracks whether the desktop client currently has no working connection.
 *
 * The answer comes from the Electron bridge (not just `navigator.onLine`),
 * because the client keeps working from its snapshot while the operating
 * system still reports a network. Screens that cannot read or write without
 * the head office database use this to say so instead of failing a request.
 */
export function useDesktopOffline(): boolean {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const value = await desktopIsOffline();
      if (!cancelled) setOffline(value);
    };
    void check();
    window.addEventListener("online", check);
    window.addEventListener("offline", check);
    const timer = window.setInterval(() => void check(), 15_000);
    return () => {
      cancelled = true;
      window.removeEventListener("online", check);
      window.removeEventListener("offline", check);
      window.clearInterval(timer);
    };
  }, []);

  return offline;
}
