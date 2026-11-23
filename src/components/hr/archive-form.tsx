"use client";

import Link from "next/link";
import { useActionState } from "react";
import { archiveEmployeeAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";

export function ArchiveEmployeeForm({
  t,
  employeeId,
  backHref,
}: {
  t: Dictionary;
  employeeId: string;
  backHref: string;
}) {
  const [state, formAction] = useActionState<HrActionState, FormData>(
    archiveEmployeeAction,
    initialHrState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="employeeId" value={employeeId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <Field
        label={t.management.employees.archiveReason}
        htmlFor="archiveReason"
        required
        error={errors.archiveReason?.[0]}
      >
        <Textarea
          id="archiveReason"
          name="archiveReason"
          rows={4}
          invalid={Boolean(errors.archiveReason)}
          required
        />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={backHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-56">
          <SubmitButton pendingLabel={t.common.loading}>{t.management.employees.archiveConfirm}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
