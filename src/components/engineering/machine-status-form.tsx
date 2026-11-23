"use client";

import { useActionState } from "react";
import { updateMachineStatusAction } from "@/app/(app)/engineering/actions";
import { initialEngState, type EngActionState } from "@/lib/engineering/form-state";
import type { Dictionary } from "@/i18n";
import { Select } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

const STATUSES = ["OPERATIONAL", "UNDER_MAINTENANCE", "OUT_OF_SERVICE", "RETIRED"] as const;

export function MachineStatusForm({
  t,
  machineId,
  currentStatus,
}: {
  t: Dictionary;
  machineId: string;
  currentStatus: string;
}) {
  const [state, formAction] = useActionState<EngActionState, FormData>(
    updateMachineStatusAction,
    initialEngState,
  );

  return (
    <form action={formAction} className="space-y-3" noValidate>
      <input type="hidden" name="machineId" value={machineId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <Select name="status" defaultValue={currentStatus} aria-label={t.engineering.machines.status}>
        {STATUSES.map((status) => (
          <option key={status} value={status}>
            {t.engineering.machines.statuses[status]}
          </option>
        ))}
      </Select>
      <SubmitButton pendingLabel={t.common.loading} className="sm:w-44" variant="navy">
        {t.common.save}
      </SubmitButton>
    </form>
  );
}
