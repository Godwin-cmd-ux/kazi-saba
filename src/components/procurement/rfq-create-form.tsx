"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { createRfqAction } from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const marker = text.lastIndexOf("Error: ");
  return marker >= 0 ? text.slice(marker + 7) : text;
}

export function RfqCreateForm({ t, requisitionId }: { t: Dictionary; requisitionId: string }) {
  const r = t.procurement.requisitions;
  const router = useRouter();
  const [state, formAction] = useActionState<ProcActionState, FormData>(
    createRfqAction,
    initialProcState,
  );
  const { toast } = useToast();
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);

  return (
    <form
      action={formAction}
      className="space-y-3"
      onSubmit={(event) => {
        const bridge = desktopBridge();
        if (!bridge) return;
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const value = (key: string) => {
          const entry = data.get(key);
          return typeof entry === "string" ? entry : "";
        };
        void (async () => {
          try {
            const created = await bridge.saveRfq({
              requisitionId,
              deadline: value("deadline"),
              notes: value("notes"),
            });
            // Offline the RFQ file cannot be fetched, so confirm the local save
            // in place; the outbox uploads it when the connection returns.
            if (await desktopIsOffline()) {
              toast("success", t.procurement.savedOffline);
              return;
            }
            router.push(`/procurement/rfqs/${created.id}`);
          } catch (error) {
            setOfflineMessage(errorMessage(error));
          }
        })();
      }}
    >
      <input type="hidden" name="requisitionId" value={requisitionId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {offlineMessage ? <ActionErrorToast message={offlineMessage} /> : null}
      <Field label={t.procurement.rfqs.deadline} htmlFor="deadline">
        <Input id="deadline" name="deadline" type="date" />
      </Field>
      <Field label={t.procurement.rfqs.notes} htmlFor="rfqNotes">
        <Textarea id="rfqNotes" name="notes" rows={2} />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="navy">
        {r.createRfq}
      </SubmitButton>
    </form>
  );
}
