"use client";

import { useActionState } from "react";
import { closeSafetyInspectionAction } from "@/app/(app)/engineering/actions";
import { initialEngState, type EngActionState } from "@/lib/engineering/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

export function SafetyCloseForm({ t, inspectionId }: { t: Dictionary; inspectionId: string }) {
  const [state, formAction] = useActionState<EngActionState, FormData>(
    closeSafetyInspectionAction,
    initialEngState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-3" noValidate>
      <input type="hidden" name="inspectionId" value={inspectionId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <Field label={t.engineering.safety.closeNote} htmlFor="closeNote" error={errors.closeNote?.[0]}>
        <Textarea id="closeNote" name="closeNote" rows={2} invalid={Boolean(errors.closeNote)} />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="success" className="sm:w-56">
        {t.engineering.safety.close}
      </SubmitButton>
    </form>
  );
}
