"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import { desktopBridge } from "@/lib/desktop/bridge";

export function hrActionErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const marker = message.lastIndexOf("Error: ");
  return marker >= 0 ? message.slice(marker + 7) : message;
}

/**
 * Submits an HR form through the desktop bridge when the client is installed
 * (so the register keeps working without a connection), and through the server
 * action otherwise.
 *
 * Every HR action ends with `redirect()`, which throws a control-flow error on
 * the client. That error has to reach the Next.js router: reporting it as a
 * failed save is what made a registration that had already been stored look
 * broken.
 */
export function useHrAction(
  onlineAction: (state: HrActionState, formData: FormData) => Promise<HrActionState>,
) {
  const router = useRouter();
  const [state, setState] = useState<HrActionState>(initialHrState);
  const [pending, setPending] = useState(false);

  async function submit(
    event: React.FormEvent<HTMLFormElement>,
    options: {
      /** Desktop write. Return true to stay on the form (saved offline). */
      local: (formData: FormData) => Promise<boolean>;
      /** Where the desktop client goes once the write is queued. */
      next: string;
    },
  ): Promise<void> {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setPending(true);
    try {
      if (desktopBridge()) {
        if (await options.local(formData)) return;
        router.push(options.next);
        return;
      }
      const result = await onlineAction(initialHrState, formData);
      if (result.status === "error") setState(result);
    } catch (error) {
      const digest = (error as { digest?: unknown } | null)?.digest;
      if (
        typeof digest === "string" &&
        (digest.startsWith("NEXT_REDIRECT") || digest === "NEXT_NOT_FOUND")
      ) {
        throw error;
      }
      setState({ status: "error", message: hrActionErrorMessage(error) });
    } finally {
      setPending(false);
    }
  }

  return { state, setState, pending, submit };
}
