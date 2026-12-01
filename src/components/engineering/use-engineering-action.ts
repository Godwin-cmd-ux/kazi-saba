"use client";

import { useState } from "react";
import { initialEngState, type EngActionState } from "@/lib/engineering/form-state";
import { desktopBridge } from "@/lib/desktop/bridge";

export function actionErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const marker = message.lastIndexOf("Error: ");
  return marker >= 0 ? message.slice(marker + 7) : message;
}

/**
 * Submits an Engineering form either to the server action (website) or to the
 * desktop bridge (offline). Both paths report errors the same way.
 */
export function useEngineeringAction(
  onlineAction: (state: EngActionState, formData: FormData) => Promise<EngActionState>,
) {
  const [state, setState] = useState<EngActionState>(initialEngState);
  const [pending, setPending] = useState(false);

  async function submit(
    event: React.FormEvent<HTMLFormElement>,
    offline: (formData: FormData) => Promise<unknown>,
  ): Promise<void> {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setPending(true);
    try {
      if (desktopBridge()) {
        await offline(formData);
        setState(initialEngState);
      } else {
        const result = await onlineAction(initialEngState, formData);
        if (result.status === "error") setState(result);
      }
    } catch (error) {
      // Server actions redirect (and can call notFound) by throwing; those
      // control-flow errors must reach the Next.js router, not the form.
      const digest = (error as { digest?: unknown } | null)?.digest;
      if (typeof digest === "string" && (digest.startsWith("NEXT_REDIRECT") || digest === "NEXT_NOT_FOUND")) {
        throw error;
      }
      setState({ status: "error", message: actionErrorMessage(error) });
    } finally {
      setPending(false);
    }
  }

  return { state, setState, pending, submit };
}
