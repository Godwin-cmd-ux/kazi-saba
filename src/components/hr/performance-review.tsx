"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { reviewPerformanceAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";
import { desktopBridge } from "@/lib/desktop/bridge";

function messageOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const marker = message.lastIndexOf("Error: ");
  return marker >= 0 ? message.slice(marker + 7) : message;
}

function ReviewButtons({
  t,
  allowed,
  saving = false,
}: {
  t: Dictionary;
  allowed: { review: boolean; return: boolean };
  saving?: boolean;
}) {
  const { pending } = useFormStatus();
  const busy = pending || saving;
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
      {allowed.return ? (
        <button
          type="submit"
          name="decision"
          value="return"
          disabled={busy}
          className={buttonClasses({ variant: "secondary", className: "text-orange-700" })}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {t.management.performance.return}
        </button>
      ) : null}
      {allowed.review ? (
        <button type="submit" name="decision" value="review" disabled={busy} className={buttonClasses({ variant: "navy" })}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {t.management.performance.markReviewed}
        </button>
      ) : null}
    </div>
  );
}

export function PerformanceReviewForm({
  t,
  reportId,
  allowed,
  defaultComment,
  onReviewed,
}: {
  t: Dictionary;
  reportId: string;
  allowed: { review: boolean; return: boolean };
  defaultComment: string;
  onReviewed?: () => void;
}) {
  const [state, formAction] = useActionState<HrActionState, FormData>(
    reviewPerformanceAction,
    initialHrState,
  );
  const [localState, setLocalState] = useState<HrActionState>(initialHrState);
  const [saving, setSaving] = useState(false);
  const errors = state.fieldErrors ?? localState.fieldErrors ?? {};

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    const bridge = desktopBridge();
    if (!bridge) return;
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const decision = submitter?.value === "return" ? "return" : "review";
    const comment = String(formData.get("comment") ?? "").trim();
    setSaving(true);
    setLocalState(initialHrState);
    try {
      await bridge.reviewPerformanceReport({ id: reportId, decision, comment: comment || null });
      onReviewed?.();
    } catch (error) {
      setLocalState({ status: "error", message: messageOf(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form action={formAction} onSubmit={onSubmit} className="space-y-4" noValidate>
      <input type="hidden" name="reportId" value={reportId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {localState.status === "error" && localState.message ? (
        <ActionErrorToast message={localState.message} />
      ) : null}
      <Field
        label={t.management.performance.managementComment}
        htmlFor={`comment-${reportId}`}
        error={errors.comment?.[0]}
        hint={t.management.performance.returnNote}
      >
        <Textarea
          id={`comment-${reportId}`}
          name="comment"
          rows={3}
          defaultValue={defaultComment}
          placeholder={t.management.performance.commentPlaceholder}
          invalid={Boolean(errors.comment)}
        />
      </Field>
      <ReviewButtons t={t} allowed={allowed} saving={saving} />
    </form>
  );
}
