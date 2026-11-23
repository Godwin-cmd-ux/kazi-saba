"use client";

import { useActionState } from "react";
import type { Dictionary } from "@/i18n";
import { resetPasswordAction } from "@/app/(app)/system/users/actions";
import { initialAdminState, type AdminActionState } from "@/lib/system/form-state";
import { Field, Input } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

export function PasswordResetForm({ t, userId }: { t: Dictionary; userId: string }) {
  const [state, formAction] = useActionState<AdminActionState, FormData>(
    resetPasswordAction,
    initialAdminState,
  );
  const errors = state.fieldErrors ?? {};
  const u = t.system.users;

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.status === "error" && state.message ? (
        <ActionErrorToast message={state.message} />
      ) : null}
      <input type="hidden" name="id" value={userId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={u.fields.password} htmlFor="reset-password" required error={errors.password?.[0]}>
          <Input
            id="reset-password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={72}
            required
            invalid={Boolean(errors.password)}
          />
        </Field>
        <Field
          label={u.fields.confirmPassword}
          htmlFor="reset-confirm"
          required
          error={errors.confirmPassword?.[0]}
        >
          <Input
            id="reset-confirm"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={72}
            required
            invalid={Boolean(errors.confirmPassword)}
          />
        </Field>
      </div>
      <div className="flex justify-end">
        <div className="w-full sm:w-52">
          <SubmitButton pendingLabel={t.common.loading} variant="navy">
            {u.resetAction}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
