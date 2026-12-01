"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { decideLeaveRequestAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";
import { desktopBridge } from "@/lib/desktop/bridge";

function messageOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const marker = message.lastIndexOf("Error: ");
  return marker >= 0 ? message.slice(marker + 7) : message;
}

function DecisionButtons({ t, saving = false }: { t: Dictionary; saving?: boolean }) {
  const { pending } = useFormStatus();
  const busy = pending || saving;
  return (
    <div className="flex gap-2">
      <button
        type="submit"
        name="decision"
        value="reject"
        disabled={busy}
        className={buttonClasses({ variant: "secondary", size: "sm", className: "text-danger" })}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
        {t.management.leave.reject}
      </button>
      <button
        type="submit"
        name="decision"
        value="approve"
        disabled={busy}
        className={buttonClasses({ variant: "success", size: "sm" })}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
        {t.management.leave.approve}
      </button>
    </div>
  );
}

export function LeaveDecisionForm({
  t,
  requestId,
  returnTo,
  onDecided,
}: {
  t: Dictionary;
  requestId: string;
  returnTo?: string;
  onDecided?: () => void;
}) {
  const [state, formAction] = useActionState<HrActionState, FormData>(
    decideLeaveRequestAction,
    initialHrState,
  );
  const [localState, setLocalState] = useState<HrActionState>(initialHrState);
  const [saving, setSaving] = useState(false);
  const errors = state.fieldErrors ?? localState.fieldErrors ?? {};

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    const bridge = desktopBridge();
    if (!bridge) return;
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const decision = submitter?.value === "reject" ? "reject" : "approve";
    const note = String(formData.get("decisionNote") ?? "").trim();
    setSaving(true);
    setLocalState(initialHrState);
    try {
      await bridge.decideLeaveRequest({ id: requestId, decision, note: note || null });
      onDecided?.();
    } catch (error) {
      setLocalState({ status: "error", message: messageOf(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form action={formAction} onSubmit={onSubmit} className="space-y-2.5" noValidate>
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="returnTo" value={returnTo ?? ""} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {localState.status === "error" && localState.message ? (
        <ActionErrorToast message={localState.message} />
      ) : null}
      <label htmlFor={`decision-${requestId}`} className="block text-[11.5px] font-medium text-muted">
        {t.management.leave.decideNote}
      </label>
      <Textarea
        id={`decision-${requestId}`}
        name="decisionNote"
        rows={2}
        placeholder={t.management.leave.decideNote}
        invalid={Boolean(errors.decisionNote)}
      />
      {errors.decisionNote?.[0] ? (
        <p role="alert" className="text-[11.5px] font-medium text-danger">
          {errors.decisionNote[0]}
        </p>
      ) : null}
      <DecisionButtons t={t} saving={saving} />
    </form>
  );
}
