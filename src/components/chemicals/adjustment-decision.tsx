"use client";

import { useActionState, useId, useState } from "react";
import { approveAdjustmentAction, rejectAdjustmentAction } from "@/app/(app)/chemicals/actions";
import { initialChemState, type ChemActionState } from "@/lib/chemicals/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { desktopBridge } from "@/lib/desktop/bridge";

function ErrorAlert({ state }: { state: ChemActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const marker = text.lastIndexOf("Error: ");
  return marker >= 0 ? text.slice(marker + 7) : text;
}

export function AdjustmentDecision({
  t,
  adjustmentId,
  returnTo,
  onDecided,
}: {
  t: Dictionary;
  adjustmentId: string;
  returnTo?: string;
  onDecided?: (decision: "approve" | "reject") => void;
}) {
  const [approveState, approveAction] = useActionState<ChemActionState, FormData>(
    approveAdjustmentAction,
    initialChemState,
  );
  const [rejectState, rejectAction] = useActionState<ChemActionState, FormData>(
    rejectAdjustmentAction,
    initialChemState,
  );
  const [offlineState, setOfflineState] = useState<ChemActionState>(initialChemState);
  const noteId = useId();
  const message = offlineState.status === "error" ? offlineState.message : undefined;

  async function decide(decision: "approve" | "reject", note: string | null) {
    const bridge = desktopBridge();
    if (!bridge) return false;
    try {
      await bridge.decideChemicalAdjustment({ id: adjustmentId, decision, note });
      onDecided?.(decision);
      return true;
    } catch (error) {
      setOfflineState({ status: "error", message: errorMessage(error) });
      return false;
    }
  }

  return (
    <div className="space-y-4">
      {message ? <ActionErrorToast message={message} /> : null}
      <form
        action={approveAction}
        onSubmit={(event) => {
          if (!desktopBridge()) return;
          event.preventDefault();
          void decide("approve", null);
        }}
        className="space-y-3"
      >
        <input type="hidden" name="adjustmentId" value={adjustmentId} />
        <input type="hidden" name="returnTo" value={returnTo ?? ""} />
        <ErrorAlert state={approveState} />
        <SubmitButton pendingLabel={t.common.loading} variant="success">
          {t.chemicals.adjustments.approve}
        </SubmitButton>
      </form>

      <form
        action={rejectAction}
        onSubmit={(event) => {
          if (!desktopBridge()) return;
          event.preventDefault();
          const note = new FormData(event.currentTarget).get("decisionNote");
          void decide("reject", typeof note === "string" && note.trim() ? note.trim() : null);
        }}
        className="space-y-3 border-t border-line pt-4"
      >
        <input type="hidden" name="adjustmentId" value={adjustmentId} />
        <input type="hidden" name="returnTo" value={returnTo ?? ""} />
        <ErrorAlert state={rejectState} />
        <Field label={t.chemicals.adjustments.rejectNote} htmlFor={noteId}>
          <Textarea id={noteId} name="decisionNote" rows={2} />
        </Field>
        <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
          {t.chemicals.adjustments.reject}
        </SubmitButton>
      </form>
    </div>
  );
}
