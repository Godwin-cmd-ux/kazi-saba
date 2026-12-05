"use client";

import { useActionState, useState } from "react";
import {
  archiveExternalContractAction,
  createExternalContractExpenseAction,
  setExternalContractStatusAction,
} from "@/app/(app)/management/external-contracts/actions";
import type { Dictionary } from "@/i18n";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { toDateInput, todayUtc } from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useDesktopOffline } from "./use-offline-save";

function messageOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const marker = message.lastIndexOf("Error: ");
  return marker >= 0 ? message.slice(marker + 7) : message;
}

export function ExternalContractClaimForm({
  t,
  contractId,
  remaining,
}: {
  t: Dictionary;
  contractId: string;
  remaining: number;
}) {
  const x = t.management.externalContracts;
  const [state, formAction] = useActionState<HrActionState, FormData>(
    createExternalContractExpenseAction,
    initialHrState,
  );
  const errors = state.fieldErrors ?? {};
  const offline = useDesktopOffline();

  // A payment claim raises a Finance clearance and can only be recorded by the
  // server, so offer it once the connection is back instead of failing offline.
  if (offline) {
    return (
      <p className="rounded-lg border border-line bg-canvas/40 p-4 text-[12.5px] text-muted">
        {t.management.needsConnection}
      </p>
    );
  }

  return (
    <form action={formAction} className="card p-5" noValidate>
      <input type="hidden" name="contractId" value={contractId} />
      <h2 className="section-title">{x.claimTitle}</h2>
      <p className="mt-1 text-[12px] leading-5 text-muted">{x.claimBody}</p>
      <ActionErrorToast message={state.message} />
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label={x.claimAmount} htmlFor={`claim-amount-${contractId}`} required error={errors.amount?.[0]}>
          <Input
            id={`claim-amount-${contractId}`}
            name="amount"
            type="number"
            min="0.01"
            max={remaining.toFixed(2)}
            step="0.01"
            required
            invalid={Boolean(errors.amount)}
          />
        </Field>
        <Field label={x.claimDate} htmlFor={`claim-date-${contractId}`} required error={errors.expenseDate?.[0]}>
          <Input
            id={`claim-date-${contractId}`}
            name="expenseDate"
            type="date"
            defaultValue={toDateInput(todayUtc())}
            required
            invalid={Boolean(errors.expenseDate)}
          />
        </Field>
        <Field
          label={x.claimDescription}
          htmlFor={`claim-description-${contractId}`}
          required
          error={errors.description?.[0]}
          className="sm:col-span-2"
        >
          <Textarea
            id={`claim-description-${contractId}`}
            name="description"
            rows={3}
            maxLength={500}
            required
            invalid={Boolean(errors.description)}
          />
        </Field>
      </div>
      <div className="mt-4 flex justify-end">
        <SubmitButton pendingLabel={t.common.loading} variant="navy">{x.submitClaim}</SubmitButton>
      </div>
    </form>
  );
}

export function ExternalContractControls({
  t,
  id,
  status,
  onSaved,
}: {
  t: Dictionary;
  id: string;
  status: "DRAFT" | "ACTIVE" | "COMPLETED" | "TERMINATED";
  onSaved?: (message: string) => void;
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
  const [statusSaving, setStatusSaving] = useState(false);
  const [archiveSaving, setArchiveSaving] = useState(false);
  const [localStatusState, setLocalStatusState] = useState<HrActionState>(initialHrState);
  const [localArchiveState, setLocalArchiveState] = useState<HrActionState>(initialHrState);
  const archiveErrors = archiveState.fieldErrors ?? localArchiveState.fieldErrors ?? {};

  async function submitStatus(event: React.FormEvent<HTMLFormElement>) {
    const bridge = desktopBridge();
    if (!bridge) return;
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setStatusSaving(true);
    setLocalStatusState(initialHrState);
    try {
      const next = String(formData.get("status") ?? "");
      await bridge.setExternalContractStatus({ id, status: next });
      onSaved?.(x.statusSaved);
    } catch (error) {
      setLocalStatusState({ status: "error", message: messageOf(error) });
    } finally {
      setStatusSaving(false);
    }
  }

  async function submitArchive(event: React.FormEvent<HTMLFormElement>) {
    const bridge = desktopBridge();
    if (!bridge) return;
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const reason = String(formData.get("archiveReason") ?? "").trim();
    if (reason.length < 3) {
      setLocalArchiveState({
        status: "error",
        fieldErrors: { archiveReason: [x.archiveReason] },
      });
      return;
    }
    setArchiveSaving(true);
    setLocalArchiveState(initialHrState);
    try {
      await bridge.archiveExternalContract({ id, reason });
      onSaved?.(x.archived);
    } catch (error) {
      setLocalArchiveState({ status: "error", message: messageOf(error) });
    } finally {
      setArchiveSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <form action={statusAction} onSubmit={submitStatus} className="card p-5" noValidate>
        <input type="hidden" name="id" value={id} />
        <h2 className="section-title">{x.statusTitle}</h2>
        <p className="mt-1 text-[12px] leading-5 text-muted">{x.statusHint}</p>
        <ActionErrorToast message={localStatusState.message ?? statusState.message} />
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label={x.status} htmlFor={`status-${id}`} className="flex-1">
            <Select id={`status-${id}`} name="status" defaultValue={status}>
              {(["DRAFT", "ACTIVE", "COMPLETED", "TERMINATED"] as const).map((value) => (
                <option key={value} value={value}>{x.statuses[value]}</option>
              ))}
            </Select>
          </Field>
          <div className="sm:w-48">
            <SubmitButton pendingLabel={t.common.loading} variant="navy">
              {statusSaving ? t.common.loading : t.common.save}
            </SubmitButton>
          </div>
        </div>
      </form>

      <form action={archiveAction} onSubmit={submitArchive} className="card border-danger/20 p-5" noValidate>
        <input type="hidden" name="id" value={id} />
        <h2 className="section-title text-danger">{x.archiveTitle}</h2>
        <p className="mt-1 text-[12px] leading-5 text-muted">{x.archiveHint}</p>
        <ActionErrorToast message={localArchiveState.message ?? archiveState.message} />
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label={x.archiveReason} htmlFor={`archive-reason-${id}`} required error={archiveErrors.archiveReason?.[0]} className="flex-1">
            <Input id={`archive-reason-${id}`} name="archiveReason" required invalid={Boolean(archiveErrors.archiveReason)} />
          </Field>
          <div className="sm:w-48">
            <SubmitButton pendingLabel={t.common.loading} variant="danger">
              {archiveSaving ? t.common.loading : x.archive}
            </SubmitButton>
          </div>
        </div>
      </form>
    </div>
  );
}
