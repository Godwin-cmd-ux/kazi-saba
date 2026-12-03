"use client";

import { useActionState, useId, useState } from "react";
import {
  approveRequisitionAction,
  rejectRequisitionAction,
} from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { desktopBridge } from "@/lib/desktop/bridge";

function ErrorAlert({ state }: { state: ProcActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const marker = text.lastIndexOf("Error: ");
  return marker >= 0 ? text.slice(marker + 7) : text;
}

export function RequisitionDecision({
  t,
  requisitionId,
  returnTo,
  onDecided,
}: {
  t: Dictionary;
  requisitionId: string;
  returnTo?: string;
  onDecided?: (decision: "approve" | "reject") => void;
}) {
  const r = t.procurement.requisitions;
  const [offlineState, setOfflineState] = useState<ProcActionState>(initialProcState);
  const [approveState, approveAction] = useActionState<ProcActionState, FormData>(
    approveRequisitionAction,
    initialProcState,
  );
  const [rejectState, rejectAction] = useActionState<ProcActionState, FormData>(
    rejectRequisitionAction,
    initialProcState,
  );
  const noteId = useId();
  const offlineMessage = offlineState.status === "error" ? offlineState.message : undefined;

  async function decide(decision: "approve" | "reject", note: string | null) {
    const bridge = desktopBridge();
    if (!bridge) return;
    try {
      await bridge.decideRequisition({ id: requisitionId, decision, note });
      onDecided?.(decision);
    } catch (error) {
      setOfflineState({ status: "error", message: errorMessage(error) });
    }
  }

  return (
    <div className="space-y-4">
      {offlineMessage ? <ActionErrorToast message={offlineMessage} /> : null}
      <form
        action={approveAction}
        className="space-y-3"
        onSubmit={(event) => {
          if (!desktopBridge()) return;
          event.preventDefault();
          void decide("approve", null);
        }}
      >
        <input type="hidden" name="requisitionId" value={requisitionId} />
        <input type="hidden" name="returnTo" value={returnTo ?? ""} />
        <ErrorAlert state={approveState} />
        <SubmitButton pendingLabel={t.common.loading} variant="success">
          {r.approve}
        </SubmitButton>
      </form>

      <form
        action={rejectAction}
        className="space-y-3 border-t border-line pt-4"
        onSubmit={(event) => {
          if (!desktopBridge()) return;
          event.preventDefault();
          const note = new FormData(event.currentTarget).get("decisionNote");
          void decide("reject", typeof note === "string" && note.trim() ? note.trim() : null);
        }}
      >
        <input type="hidden" name="requisitionId" value={requisitionId} />
        <input type="hidden" name="returnTo" value={returnTo ?? ""} />
        <ErrorAlert state={rejectState} />
        <Field label={r.rejectNote} htmlFor={noteId}>
          <Textarea id={noteId} name="decisionNote" rows={2} />
        </Field>
        <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
          {r.reject}
        </SubmitButton>
      </form>
    </div>
  );
}
