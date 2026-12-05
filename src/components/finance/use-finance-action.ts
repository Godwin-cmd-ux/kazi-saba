"use client";

import { useState } from "react";
import { initialFinanceState, type FinanceActionState } from "@/lib/finance/form-state";
import { desktopBridge } from "@/lib/desktop/bridge";

export function financeActionErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const marker = message.lastIndexOf("Error: ");
  return marker >= 0 ? message.slice(marker + 7) : message;
}

/**
 * Submits a Finance form either to the server action (website) or to the
 * desktop bridge (offline). Both paths report errors the same way.
 */
export function useFinanceAction(
  onlineAction: (state: FinanceActionState, formData: FormData) => Promise<FinanceActionState>,
) {
  const [state, setState] = useState<FinanceActionState>(initialFinanceState);
  const [pending, setPending] = useState(false);

  async function submit(
    event: React.FormEvent<HTMLFormElement>,
    offline: (formData: FormData) => Promise<unknown>,
  ): Promise<void> {
    event.preventDefault();
    // A clicked submit button is not part of a form's entry list unless it is
    // passed as the submitter, which drops intents carried as name/value.
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const formData = new FormData(
      event.currentTarget,
      submitter instanceof HTMLElement ? submitter : undefined,
    );
    setPending(true);
    try {
      if (desktopBridge()) {
        await offline(formData);
        setState(initialFinanceState);
      } else {
        const result = await onlineAction(initialFinanceState, formData);
        if (result.status === "error") setState(result);
      }
    } catch (error) {
      // Server actions redirect (and can call notFound) by throwing; those
      // control-flow errors must reach the Next.js router, not the form.
      const digest = (error as { digest?: unknown } | null)?.digest;
      if (typeof digest === "string" && (digest.startsWith("NEXT_REDIRECT") || digest === "NEXT_NOT_FOUND")) {
        throw error;
      }
      setState({ status: "error", message: financeActionErrorMessage(error) });
    } finally {
      setPending(false);
    }
  }

  return { state, setState, pending, submit };
}
