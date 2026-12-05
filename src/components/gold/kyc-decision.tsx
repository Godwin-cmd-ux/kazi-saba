"use client";

import { useActionState, useId, useState } from "react";
import { rejectKycAction, verifyKycAction } from "@/app/(app)/gold/actions";
import { initialGoldState, type GoldActionState } from "@/lib/gold/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { desktopBridge } from "@/lib/desktop/bridge";

function ErrorAlert({ state }: { state: GoldActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const marker = text.lastIndexOf("Error: ");
  return marker >= 0 ? text.slice(marker + 7) : text;
}

export function KycDecision({
  t,
  kycId,
  returnTo,
  onDecided,
}: {
  t: Dictionary;
  kycId: string;
  returnTo?: string;
  onDecided?: (decision: "verify" | "reject") => void;
}) {
  const k = t.gold.kyc;
  const [verifyState, verifyAction] = useActionState<GoldActionState, FormData>(
    verifyKycAction,
    initialGoldState,
  );
  const [rejectState, rejectAction] = useActionState<GoldActionState, FormData>(
    rejectKycAction,
    initialGoldState,
  );
  const verifyNoteId = useId();
  const rejectNoteId = useId();
  const [verifyNote, setVerifyNote] = useState("");
  const [rejectNote, setRejectNote] = useState("");
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);

  const decide = async (decision: "verify" | "reject", note: string) => {
    const bridge = desktopBridge();
    if (!bridge) return false;
    try {
      await bridge.decideKyc({ id: kycId, decision, note });
      onDecided?.(decision);
      return true;
    } catch (error) {
      setOfflineMessage(errorMessage(error));
      return true;
    }
  };

  return (
    <div className="space-y-4">
      {offlineMessage ? <ActionErrorToast message={offlineMessage} /> : null}
      <form
        action={verifyAction}
        className="space-y-3"
        onSubmit={(event) => {
          if (!desktopBridge()) return;
          event.preventDefault();
          void decide("verify", verifyNote);
        }}
      >
        <input type="hidden" name="kycId" value={kycId} />
        <input type="hidden" name="returnTo" value={returnTo ?? ""} />
        <ErrorAlert state={verifyState} />
        <Field label={k.reviewNote} htmlFor={verifyNoteId}>
          <Textarea
            id={verifyNoteId}
            name="reviewNote"
            rows={2}
            maxLength={600}
            value={verifyNote}
            onChange={(event) => setVerifyNote(event.currentTarget.value)}
          />
        </Field>
        <SubmitButton pendingLabel={t.common.loading} variant="success">
          {k.verify}
        </SubmitButton>
      </form>

      <form
        action={rejectAction}
        className="space-y-3 border-t border-line pt-4"
        onSubmit={(event) => {
          if (!desktopBridge()) return;
          event.preventDefault();
          void decide("reject", rejectNote);
        }}
      >
        <input type="hidden" name="kycId" value={kycId} />
        <input type="hidden" name="returnTo" value={returnTo ?? ""} />
        <ErrorAlert state={rejectState} />
        <Field
          label={k.reviewNote}
          htmlFor={rejectNoteId}
          required
          error={rejectState.fieldErrors?.reviewNote?.[0]}
        >
          <Textarea
            id={rejectNoteId}
            name="reviewNote"
            rows={2}
            maxLength={600}
            minLength={3}
            required
            value={rejectNote}
            onChange={(event) => setRejectNote(event.currentTarget.value)}
          />
        </Field>
        <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
          {k.reject}
        </SubmitButton>
      </form>
    </div>
  );
}
