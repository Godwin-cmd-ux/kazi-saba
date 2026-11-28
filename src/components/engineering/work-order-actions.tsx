"use client";

import { useActionState } from "react";
import {
  approveWorkOrderAction,
  cancelWorkOrderAction,
  completeWorkOrderAction,
  startWorkOrderAction,
} from "@/app/(app)/engineering/actions";
import { initialEngState, type EngActionState } from "@/lib/engineering/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

function ErrorAlert({ state }: { state: EngActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

export function WorkOrderApprovalActions({ t, orderId }: { t: Dictionary; orderId: string }) {
  const [approveState, approveAction] = useActionState<EngActionState, FormData>(
    approveWorkOrderAction,
    initialEngState,
  );
  const [cancelState, cancelAction] = useActionState<EngActionState, FormData>(
    cancelWorkOrderAction,
    initialEngState,
  );

  return (
    <div className="space-y-3">
      <ErrorAlert state={approveState} />
      <ErrorAlert state={cancelState} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <form action={approveAction}>
          <input type="hidden" name="orderId" value={orderId} />
          <SubmitButton pendingLabel={t.common.loading} variant="success" className="sm:w-44">
            {t.engineering.maintenance.approve}
          </SubmitButton>
        </form>
        <form action={cancelAction}>
          <input type="hidden" name="orderId" value={orderId} />
          <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="sm:w-48 text-danger">
            {t.engineering.maintenance.cancelRequest}
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}

export function StartWorkOrderForm({ t, orderId }: { t: Dictionary; orderId: string }) {
  const [state, formAction] = useActionState<EngActionState, FormData>(
    startWorkOrderAction,
    initialEngState,
  );

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      <ErrorAlert state={state} />
      <SubmitButton pendingLabel={t.common.loading} variant="navy" className="sm:w-48">
        {t.engineering.maintenance.start}
      </SubmitButton>
    </form>
  );
}

export function CompleteWorkOrderForm({ t, orderId }: { t: Dictionary; orderId: string }) {
  const [state, formAction] = useActionState<EngActionState, FormData>(
    completeWorkOrderAction,
    initialEngState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="orderId" value={orderId} />
      <ErrorAlert state={state} />
      <Field
        label={t.engineering.maintenance.resolution}
        htmlFor="resolution"
        required
        error={errors.resolution?.[0]}
      >
        <Textarea id="resolution" name="resolution" rows={3} invalid={Boolean(errors.resolution)} required />
      </Field>
      <Field label={t.engineering.maintenance.cost} htmlFor="costTzs" error={errors.costTzs?.[0]}>
        <Input
          id="costTzs"
          name="costTzs"
          type="number"
          step="0.01"
          min="0"
          inputMode="decimal"
          invalid={Boolean(errors.costTzs)}
        />
      </Field>
      <Field
        label={t.engineering.maintenance.payee}
        htmlFor="payee"
        hint={t.engineering.maintenance.costClearance}
        error={errors.payee?.[0]}
      >
        <Input
          id="payee"
          name="payee"
          type="text"
          maxLength={160}
          invalid={Boolean(errors.payee)}
        />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="success" className="sm:w-56">
        {t.engineering.maintenance.complete}
      </SubmitButton>
    </form>
  );
}
