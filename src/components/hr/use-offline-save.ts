"use client";

import { useToast } from "@/components/ui/toast";
import { desktopIsOffline } from "@/lib/desktop/bridge";

export { useDesktopOffline } from "@/lib/desktop/use-desktop-offline";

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
