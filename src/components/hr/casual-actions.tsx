"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { addCasualAssignmentAction, markCasualInactiveAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { desktopBridge } from "@/lib/desktop/bridge";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const marker = message.lastIndexOf("Error: ");
  return marker >= 0 ? message.slice(marker + 7) : message;
}

export function CasualAssignmentForm({
  t,
  workerId,
  today,
  onSaved,
}: {
  t: Dictionary;
  workerId: string;
  today: string;
  onSaved?: () => void;
}) {
  const router = useRouter();
  const [state, setState] = useState<HrActionState>(initialHrState);
  const [pending, setPending] = useState(false);
  const errors = state.fieldErrors ?? {};

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const bridge = desktopBridge();
    setPending(true);
    try {
      if (bridge) {
        await bridge.addCasualAssignment({
          workerId,
          workDate: String(formData.get("workDate") ?? ""),
          description: String(formData.get("description") ?? ""),
          days: Number(formData.get("days") ?? 1),
        });
        if (onSaved) onSaved();
        else router.refresh();
        return;
      }
      const result = await addCasualAssignmentAction(initialHrState, formData);
      if (result.status === "error") setState(result);
    } catch (error) {
      setState({ status: "error", message: errorMessage(error) });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3" noValidate>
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
          {pending ? t.common.loading : t.management.casual.addAssignment}
        </SubmitButton>
      </div>
    </form>
  );
}

export function MarkCasualInactiveButton({
  t,
  workerId,
  onSaved,
}: {
  t: Dictionary;
  workerId: string;
  onSaved?: () => void;
}) {
  const router = useRouter();
  const [state, setState] = useState<HrActionState>(initialHrState);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const bridge = desktopBridge();
    setPending(true);
    try {
      if (bridge) {
        await bridge.markCasualWorkerInactive({ id: workerId });
        if (onSaved) onSaved();
        else router.refresh();
        return;
      }
      const result = await markCasualInactiveAction(initialHrState, formData);
      if (result.status === "error") setState(result);
    } catch (error) {
      setState({ status: "error", message: errorMessage(error) });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <input type="hidden" name="workerId" value={workerId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <div className="sm:w-44">
        <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
          {pending ? t.common.loading : t.management.casual.markInactive}
        </SubmitButton>
      </div>
    </form>
  );
}
