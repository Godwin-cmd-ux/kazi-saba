"use client";

import { useActionState } from "react";
import {
  addCasualAssignmentAction,
  markCasualInactiveAction,
} from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

export function CasualAssignmentForm({
  t,
  workerId,
  today,
}: {
  t: Dictionary;
  workerId: string;
  today: string;
}) {
  const [state, formAction] = useActionState<HrActionState, FormData>(
    addCasualAssignmentAction,
    initialHrState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-3" noValidate>
      <input type="hidden" name="workerId" value={workerId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <div className="grid gap-3 sm:grid-cols-[160px_1fr_110px]">
        <Field label={t.management.casual.workDate} htmlFor={`workDate-${workerId}`} required error={errors.workDate?.[0]}>
          <Input
            id={`workDate-${workerId}`}
            name="workDate"
            type="date"
            defaultValue={today}
            invalid={Boolean(errors.workDate)}
            required
          />
        </Field>
        <Field
          label={t.management.casual.description}
          htmlFor={`description-${workerId}`}
          required
          error={errors.description?.[0]}
        >
          <Textarea
            id={`description-${workerId}`}
            name="description"
            rows={2}
            invalid={Boolean(errors.description)}
            required
          />
        </Field>
        <Field label={t.management.casual.days} htmlFor={`days-${workerId}`} required error={errors.days?.[0]}>
          <Input
            id={`days-${workerId}`}
            name="days"
            type="number"
            min="0.1"
            max="31"
            step="0.1"
            defaultValue="1"
            invalid={Boolean(errors.days)}
            required
          />
        </Field>
      </div>
      <div className="sm:w-56">
        <SubmitButton pendingLabel={t.common.loading} variant="navy">
          {t.management.casual.addAssignment}
        </SubmitButton>
      </div>
    </form>
  );
}

export function MarkCasualInactiveButton({
  t,
  workerId,
}: {
  t: Dictionary;
  workerId: string;
}) {
  const [state, formAction] = useActionState<HrActionState, FormData>(
    markCasualInactiveAction,
    initialHrState,
  );

  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="workerId" value={workerId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <div className="sm:w-44">
        <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
          {t.management.casual.markInactive}
        </SubmitButton>
      </div>
    </form>
  );
}
