"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { reviewPerformanceAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";

function ReviewButtons({
  t,
  allowed,
}: {
  t: Dictionary;
  allowed: { review: boolean; approve: boolean; return: boolean };
}) {
  const { pending } = useFormStatus();
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
      {allowed.return ? (
        <button
          type="submit"
          name="decision"
          value="return"
          disabled={pending}
          className={buttonClasses({ variant: "secondary", className: "text-orange-700" })}
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {t.management.performance.return}
        </button>
      ) : null}
      {allowed.review ? (
        <button type="submit" name="decision" value="review" disabled={pending} className={buttonClasses({ variant: "navy" })}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {t.management.performance.markReviewed}
        </button>
      ) : null}
      {allowed.approve ? (
        <button
          type="submit"
          name="decision"
          value="approve"
          disabled={pending}
          className={buttonClasses({ variant: "success" })}
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {t.management.performance.approve}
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
}: {
  t: Dictionary;
  reportId: string;
  allowed: { review: boolean; approve: boolean; return: boolean };
  defaultComment: string;
}) {
  const [state, formAction] = useActionState<HrActionState, FormData>(
    reviewPerformanceAction,
    initialHrState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="reportId" value={reportId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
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
      <ReviewButtons t={t} allowed={allowed} />
    </form>
  );
}
