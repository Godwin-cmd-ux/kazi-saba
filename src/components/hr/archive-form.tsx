"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { archiveEmployeeAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useOfflineSaveNotice } from "./use-offline-save";

export function ArchiveEmployeeForm({
  t,
  employeeId,
  backHref,
}: {
  t: Dictionary;
  employeeId: string;
  backHref: string;
}) {
  const router = useRouter();
  const confirmOfflineSave = useOfflineSaveNotice(t.management.savedOffline);
  const [state, setState] = useState<HrActionState>(initialHrState);
  const errors = state.fieldErrors ?? {};

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const bridge = desktopBridge();
    if (bridge) {
      const reason = String(formData.get("archiveReason") ?? "").trim();
      try {
        await bridge.archiveEmployee({ id: employeeId, reason });
        if (await confirmOfflineSave()) return;
        router.push("/management/employees");
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const marker = message.lastIndexOf("Error: ");
        setState({ status: "error", message: marker >= 0 ? message.slice(marker + 7) : message });
      }
      return;
    }
    const result = await archiveEmployeeAction(initialHrState, formData);
    if (result.status === "error") setState(result);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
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
