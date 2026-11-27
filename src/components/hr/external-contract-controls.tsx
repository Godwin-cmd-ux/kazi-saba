"use client";

import { useActionState } from "react";
import {
  archiveExternalContractAction,
  setExternalContractStatusAction,
} from "@/app/(app)/management/external-contracts/actions";
import type { Dictionary } from "@/i18n";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import { Field, Input, Select } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

export function ExternalContractControls({
  t,
  id,
  status,
}: {
  t: Dictionary;
  id: string;
  status: "DRAFT" | "ACTIVE" | "COMPLETED" | "TERMINATED";
}) {
  const x = t.management.externalContracts;
  const [statusState, statusAction] = useActionState<HrActionState, FormData>(
    setExternalContractStatusAction,
    initialHrState,
  );
  const [archiveState, archiveAction] = useActionState<HrActionState, FormData>(
    archiveExternalContractAction,
    initialHrState,
  );
  const archiveErrors = archiveState.fieldErrors ?? {};

  return (
    <div className="space-y-5">
      <form action={statusAction} className="card p-5" noValidate>
        <input type="hidden" name="id" value={id} />
        <h2 className="section-title">{x.statusTitle}</h2>
        <p className="mt-1 text-[12px] leading-5 text-muted">{x.statusHint}</p>
        <ActionErrorToast message={statusState.message} />
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label={x.status} htmlFor={`status-${id}`} className="flex-1">
            <Select id={`status-${id}`} name="status" defaultValue={status}>
              {(["DRAFT", "ACTIVE", "COMPLETED", "TERMINATED"] as const).map((value) => (
                <option key={value} value={value}>{x.statuses[value]}</option>
              ))}
            </Select>
          </Field>
          <div className="sm:w-48">
            <SubmitButton pendingLabel={t.common.loading} variant="navy">{t.common.save}</SubmitButton>
          </div>
        </div>
      </form>

      <form action={archiveAction} className="card border-danger/20 p-5" noValidate>
        <input type="hidden" name="id" value={id} />
        <h2 className="section-title text-danger">{x.archiveTitle}</h2>
        <p className="mt-1 text-[12px] leading-5 text-muted">{x.archiveHint}</p>
        <ActionErrorToast message={archiveState.message} />
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label={x.archiveReason} htmlFor={`archive-reason-${id}`} required error={archiveErrors.archiveReason?.[0]} className="flex-1">
            <Input id={`archive-reason-${id}`} name="archiveReason" required invalid={Boolean(archiveErrors.archiveReason)} />
          </Field>
          <div className="sm:w-48">
            <SubmitButton pendingLabel={t.common.loading} variant="danger">{x.archive}</SubmitButton>
          </div>
        </div>
      </form>
    </div>
  );
}
