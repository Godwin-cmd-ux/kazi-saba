"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { desktopIsOffline } from "@/lib/desktop/bridge";

/**
 * Returns a check to run after a desktop save. It answers true when the caller
 * must stay on the page: offline, a client-side navigation asks the server for
 * a page it cannot deliver, which used to replace the window with an error.
 */
export function useOfflineSaveNotice(message: string): () => Promise<boolean> {
  const { toast } = useToast();
  return async () => {
    if (!(await desktopIsOffline())) return false;
    toast("success", message);
    return true;
  };
}

/**
 * Tracks the desktop client's connection. A few writes (documents, contractor
 * payment claims) are server-only and cannot be queued in the outbox, so the
 * form they live in tells the user to wait instead of failing the submission.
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
