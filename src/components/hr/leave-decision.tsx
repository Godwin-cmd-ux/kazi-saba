"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { decideLeaveRequestAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";

function DecisionButtons({ t }: { t: Dictionary }) {
  const { pending } = useFormStatus();
  return (
    <div className="flex gap-2">
      <button
        type="submit"
        name="decision"
        value="reject"
        disabled={pending}
        className={buttonClasses({ variant: "secondary", size: "sm", className: "text-danger" })}
      >
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
        {t.management.leave.reject}
      </button>
      <button
        type="submit"
        name="decision"
        value="approve"
        disabled={pending}
        className={buttonClasses({ variant: "success", size: "sm" })}
      >
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
        {t.management.leave.approve}
      </button>
    </div>
  );
}

export function LeaveDecisionForm({ t, requestId, returnTo }: { t: Dictionary; requestId: string; returnTo?: string }) {
  const [state, formAction] = useActionState<HrActionState, FormData>(
    decideLeaveRequestAction,
    initialHrState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-2.5" noValidate>
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="returnTo" value={returnTo ?? ""} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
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
      <DecisionButtons t={t} />
    </form>
  );
}
