"use client";

import { useToast } from "@/components/ui/toast";
import { desktopIsOffline } from "@/lib/desktop/bridge";

/**
 * Returns the acknowledgement for a save the desktop client queued locally.
 *
 * Answers true when the caller must stay on the page: offline, a client-side
 * navigation asks the server for a page it cannot deliver, which used to
 * replace the window with an error. The form is saved either way — the toast
 * is what tells the user the change is safe on this computer.
 */
export function useOfflineSaveNotice(message: string): () => Promise<boolean> {
  const { toast } = useToast();
  return async () => {
    if (!(await desktopIsOffline())) return false;
    toast("success", message);
    return true;
  };
}
