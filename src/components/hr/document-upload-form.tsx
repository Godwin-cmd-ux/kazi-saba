"use client";

import { useActionState } from "react";
import {
  uploadContractDocumentAction,
  uploadEmployeeDocumentAction,
} from "@/app/(app)/management/actions";
import { uploadExternalContractDocumentAction } from "@/app/(app)/management/external-contracts/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { useDesktopOffline } from "./use-offline-save";

export function DocumentUploadForm({
  t,
  target,
  id,
}: {
  t: Dictionary;
  target: "employee" | "contract" | "externalContract";
  id: string;
}) {
  const action = target === "employee"
    ? uploadEmployeeDocumentAction
    : target === "externalContract"
      ? uploadExternalContractDocumentAction
      : uploadContractDocumentAction;
  const [state, formAction] = useActionState<HrActionState, FormData>(action, initialHrState);
  const errors = state.fieldErrors ?? {};
  const offline = useDesktopOffline();

  // Files are stored by the server, so the outbox cannot queue an upload.
  if (offline) {
    return (
      <p className="rounded-lg border border-line bg-canvas/40 p-4 text-[12.5px] text-muted">
        {t.management.needsConnection}
      </p>
    );
  }

  return (
    <form action={formAction} className="space-y-3" noValidate>
      <input
        type="hidden"
        name={target === "employee" ? "employeeId" : target === "externalContract" ? "externalContractId" : "contractId"}
        value={id}
      />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.management.documents.titleLabel} htmlFor={`document-title-${id}`} error={errors.title?.[0]}>
          <Input id={`document-title-${id}`} name="title" />
        </Field>
        <Field
          label={t.management.documents.upload}
          htmlFor={`document-file-${id}`}
          hint={t.management.documents.fileHint}
          error={errors.document?.[0]}
        >
          <input
            id={`document-file-${id}`}
            name="document"
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
            className="block w-full rounded-lg border border-line bg-white px-3 py-2 text-[12.5px] text-muted file:mr-3 file:rounded-md file:border-0 file:bg-navy file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-white hover:file:bg-navy-800"
          />
        </Field>
      </div>
      <div className="sm:w-52">
        <SubmitButton pendingLabel={t.common.loading}>{t.management.documents.upload}</SubmitButton>
      </div>
    </form>
  );
}
