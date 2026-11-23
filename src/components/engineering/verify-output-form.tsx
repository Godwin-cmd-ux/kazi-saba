"use client";

import { useActionState } from "react";
import { verifyElutionJobAction } from "@/app/(app)/engineering/actions";
import { initialEngState, type EngActionState } from "@/lib/engineering/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

export function VerifyOutputForm({ t, jobId }: { t: Dictionary; jobId: string }) {
  const [state, formAction] = useActionState<EngActionState, FormData>(
    verifyElutionJobAction,
    initialEngState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="jobId" value={jobId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <Field
        label={t.engineering.elution.actual}
        htmlFor="actualVerifiedOutput"
        required
        hint={t.engineering.elution.actualHint}
        error={errors.actualVerifiedOutput?.[0]}
      >
        <Input
          id="actualVerifiedOutput"
          name="actualVerifiedOutput"
          type="number"
          step="0.001"
          min="0"
          inputMode="decimal"
          invalid={Boolean(errors.actualVerifiedOutput)}
          required
        />
      </Field>
      <Field
        label={t.engineering.elution.verificationNote}
        htmlFor="verificationNote"
        error={errors.verificationNote?.[0]}
      >
        <Textarea id="verificationNote" name="verificationNote" rows={2} invalid={Boolean(errors.verificationNote)} />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="success" className="sm:w-56">
        {t.engineering.elution.verify}
      </SubmitButton>
    </form>
  );
}
