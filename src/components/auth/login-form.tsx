"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { loginAction } from "@/app/(auth)/actions";
import { useSketchPageLoader } from "@/components/loading/sketch-page-loader-provider";
import { initialAuthState, type AuthState } from "@/lib/auth/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { PasswordInput } from "@/components/auth/password-input";

export function LoginForm({
  labels,
  loadingLabel,
  next,
}: {
  labels: Dictionary["auth"]["login"];
  loadingLabel: string;
  next?: string;
}) {
  const [state, formAction] = useActionState<AuthState, FormData>(loginAction, initialAuthState);
  const errors = state.fieldErrors ?? {};
  const pageLoader = useSketchPageLoader();

  useEffect(() => {
    if (state.status === "error") pageLoader.cancel();
  }, [state.status, pageLoader]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight text-navy">{labels.title}</h1>
        <p className="mt-1.5 text-body text-muted">{labels.subtitle}</p>
      </div>

      <form
        action={formAction}
        className="space-y-4"
        noValidate
        onSubmitCapture={() => pageLoader.start()}
      >
        {next ? <input type="hidden" name="next" value={next} /> : null}

        {state.status === "error" && state.message ? (
          <ActionErrorToast message={state.message} />
        ) : null}

        <Field label={labels.email} htmlFor="email" required error={errors.email?.[0]}>
          <Input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder={labels.emailPlaceholder}
            defaultValue={state.values?.email}
            invalid={Boolean(errors.email)}
            required
          />
        </Field>

        <Field label={labels.password} htmlFor="password" required error={errors.password?.[0]}>
          <PasswordInput
            id="password"
            name="password"
            autoComplete="current-password"
            showLabel={labels.showPassword}
            hideLabel={labels.hidePassword}
            invalid={Boolean(errors.password)}
          />
        </Field>

        <div className="space-y-1.5">
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink">
            <input
              type="checkbox"
              name="remember"
              className="h-4 w-4 rounded border-line accent-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600/40"
            />
            {labels.remember}
          </label>
          <p className="text-hint text-muted">{labels.forgot}</p>
        </div>

        <SubmitButton pendingLabel={loadingLabel}>{labels.submit}</SubmitButton>
      </form>

      <p className="text-center text-[13px] text-muted">
        {labels.noAccount}{" "}
        <Link href="/signup" className="font-semibold text-orange-700 underline-offset-4 hover:underline">
          {labels.createAccount}
        </Link>
      </p>
    </div>
  );
}
