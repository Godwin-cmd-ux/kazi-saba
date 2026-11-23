"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { Info } from "lucide-react";
import { signupAction } from "@/app/(auth)/actions";
import { useSketchPageLoader } from "@/components/loading/sketch-page-loader-provider";
import { initialAuthState, type AuthState } from "@/lib/auth/form-state";
import type { Dictionary, Locale } from "@/i18n";
import { Field, Input, Select } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { PasswordInput } from "@/components/auth/password-input";

type Department = { id: string; name: string; nameSw: string };

export function SignupForm({
  labels,
  loadingLabel,
  departments,
  locale,
  showPasswordLabel,
  hidePasswordLabel,
}: {
  labels: Dictionary["auth"]["signup"];
  loadingLabel: string;
  departments: Department[];
  locale: Locale;
  showPasswordLabel: string;
  hidePasswordLabel: string;
}) {
  const [state, formAction] = useActionState<AuthState, FormData>(signupAction, initialAuthState);
  const errors = state.fieldErrors ?? {};
  const pageLoader = useSketchPageLoader();

  useEffect(() => {
    if (state.status === "error") pageLoader.cancel();
  }, [state.status, pageLoader]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight text-navy">{labels.title}</h1>
        <p className="mt-1.5 max-w-md text-body text-muted">{labels.subtitle}</p>
      </div>

      <form
        action={formAction}
        className="space-y-4"
        noValidate
        onSubmitCapture={() => pageLoader.start()}
      >
        {state.status === "error" && state.message ? (
          <ActionErrorToast message={state.message} />
        ) : null}

        <Field label={labels.fullName} htmlFor="fullName" required error={errors.fullName?.[0]}>
          <Input
            id="fullName"
            name="fullName"
            autoComplete="name"
            placeholder={labels.fullNamePlaceholder}
            defaultValue={state.values?.fullName}
            invalid={Boolean(errors.fullName)}
            required
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={labels.email} htmlFor="signup-email" required error={errors.email?.[0]}>
            <Input
              id="signup-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              defaultValue={state.values?.email}
              invalid={Boolean(errors.email)}
              required
            />
          </Field>
          <Field label={labels.phone} htmlFor="phone" error={errors.phone?.[0]}>
            <Input
              id="phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder={labels.phonePlaceholder}
              defaultValue={state.values?.phone}
              invalid={Boolean(errors.phone)}
            />
          </Field>
        </div>

        <Field label={labels.department} htmlFor="departmentId" required error={errors.departmentId?.[0]}>
          <Select
            id="departmentId"
            name="departmentId"
            defaultValue=""
            invalid={Boolean(errors.departmentId)}
            required
          >
            <option value="" disabled>
              {labels.departmentPlaceholder}
            </option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {locale === "sw" ? department.nameSw : department.name}
              </option>
            ))}
          </Select>
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={labels.password} htmlFor="signup-password" required error={errors.password?.[0]}>
            <PasswordInput
              id="signup-password"
              name="password"
              autoComplete="new-password"
              showLabel={showPasswordLabel}
              hideLabel={hidePasswordLabel}
              invalid={Boolean(errors.password)}
            />
          </Field>
          <Field
            label={labels.confirmPassword}
            htmlFor="confirmPassword"
            required
            error={errors.confirmPassword?.[0]}
          >
            <PasswordInput
              id="confirmPassword"
              name="confirmPassword"
              autoComplete="new-password"
              showLabel={showPasswordLabel}
              hideLabel={hidePasswordLabel}
              invalid={Boolean(errors.confirmPassword)}
            />
          </Field>
        </div>

        <div>
          <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-5 text-ink">
            <input
              type="checkbox"
              name="terms"
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-line accent-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600/40"
            />
            {labels.terms}
          </label>
          {errors.terms?.[0] ? (
            <p role="alert" className="mt-1.5 text-hint font-medium text-danger">
              {errors.terms[0]}
            </p>
          ) : null}
        </div>

        <SubmitButton pendingLabel={loadingLabel}>{labels.submit}</SubmitButton>
      </form>

      <div className="flex items-start gap-2.5 rounded-lg bg-navy-100/40 px-3.5 py-3 text-[12.5px] leading-5 text-navy">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-navy-600" aria-hidden />
        <span>{labels.note}</span>
      </div>

      <p className="text-center text-[13px] text-muted">
        {labels.haveAccount}{" "}
        <Link href="/login" className="font-semibold text-orange-700 underline-offset-4 hover:underline">
          {labels.signIn}
        </Link>
      </p>
    </div>
  );
}
