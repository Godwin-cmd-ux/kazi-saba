"use client";

import { useState } from "react";
import { updateMachineStatusAction } from "@/app/(app)/engineering/actions";
import { initialEngState, type EngActionState } from "@/lib/engineering/form-state";
import type { Dictionary } from "@/i18n";
import { Select } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";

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
  const { toast } = useToast();
  const [state, setState] = useState<EngActionState>(initialEngState);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState(currentStatus);

  function errorMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    const marker = message.lastIndexOf("Error: ");
    return marker >= 0 ? message.slice(marker + 7) : message;
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const bridge = desktopBridge();
    if (bridge) {
      setPending(true);
      try {
        const next = String(formData.get("status") ?? "");
        await bridge.setMachineStatus({ id: machineId, status: next });
        setStatus(next);
        setState(initialEngState);
        toast(
          "success",
          (await desktopIsOffline())
            ? t.engineering.machines.savedOffline
            : t.engineering.machines.statusSaved,
        );
      } catch (error) {
        setState({ status: "error", message: errorMessage(error) });
      } finally {
        setPending(false);
      }
      return;
    }
    setPending(true);
    try {
      const result = await updateMachineStatusAction(initialEngState, formData);
      if (result.status === "error") setState(result);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3" noValidate>
      <input type="hidden" name="machineId" value={machineId} />
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <Select
        name="status"
        value={status}
        onChange={(event) => setStatus(event.currentTarget.value)}
        aria-label={t.engineering.machines.status}
      >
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
