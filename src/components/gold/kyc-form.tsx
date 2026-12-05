"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { createKycAction } from "@/app/(app)/gold/actions";
import { initialGoldState, type GoldActionState } from "@/lib/gold/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const marker = text.lastIndexOf("Error: ");
  return marker >= 0 ? text.slice(marker + 7) : text;
}

export function KycForm({ t }: { t: Dictionary }) {
  const k = t.gold.kyc;
  const router = useRouter();
  const { toast } = useToast();
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);
  const [state, formAction] = useActionState<GoldActionState, FormData>(
    createKycAction,
    initialGoldState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form
      action={formAction}
      className="space-y-5"
      noValidate
      onSubmit={(event) => {
        const bridge = desktopBridge();
        if (!bridge) return;
        event.preventDefault();
        const element = event.currentTarget;
        const data = new FormData(element);
        const value = (key: string) => {
          const entry = data.get(key);
          return typeof entry === "string" ? entry : "";
        };
        void (async () => {
          try {
            await bridge.saveKyc({
              legalName: value("legalName"),
              sellerType: value("sellerType"),
              idType: value("idType"),
              idNumber: value("idNumber"),
              phone: value("phone"),
              email: value("email"),
              address: value("address"),
              beneficialOwner: value("beneficialOwner"),
              licenceRef: value("licenceRef"),
              sourceNotes: value("sourceNotes"),
              riskRating: value("riskRating"),
              pepStatus: data.get("pepStatus") !== null,
              sanctionsChecked: data.get("sanctionsChecked") !== null,
              notes: value("notes"),
            });
            // Offline the seller register cannot be fetched, so confirm the
            // local save in place; the outbox uploads it when the connection returns.
            if (await desktopIsOffline()) {
              toast("success", t.gold.savedOffline);
              element.reset();
              return;
            }
            router.push("/gold/kyc?created=1");
          } catch (error) {
            setOfflineMessage(errorMessage(error));
          }
        })();
      }}
    >
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {offlineMessage ? <ActionErrorToast message={offlineMessage} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={k.legalName} htmlFor="legalName" required error={errors.legalName?.[0]} className="sm:col-span-2">
            <Input id="legalName" name="legalName" invalid={Boolean(errors.legalName)} required maxLength={160} />
          </Field>
          <Field label={k.sellerType} htmlFor="sellerType" required error={errors.sellerType?.[0]}>
            <Select id="sellerType" name="sellerType" defaultValue="INDIVIDUAL" invalid={Boolean(errors.sellerType)}>
              {(Object.keys(t.gold.sellerTypes) as Array<keyof typeof t.gold.sellerTypes>).map((key) => (
                <option key={key} value={key}>
                  {t.gold.sellerTypes[key]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={k.riskRating} htmlFor="riskRating" required error={errors.riskRating?.[0]}>
            <Select id="riskRating" name="riskRating" defaultValue="MEDIUM" invalid={Boolean(errors.riskRating)}>
              {(Object.keys(t.gold.riskRatings) as Array<keyof typeof t.gold.riskRatings>).map((key) => (
                <option key={key} value={key}>
                  {t.gold.riskRatings[key]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={k.idType} htmlFor="idType" required error={errors.idType?.[0]}>
            <Select id="idType" name="idType" defaultValue="NIDA" invalid={Boolean(errors.idType)}>
              {(Object.keys(t.gold.idTypes) as Array<keyof typeof t.gold.idTypes>).map((key) => (
                <option key={key} value={key}>
                  {t.gold.idTypes[key]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={k.idNumber} htmlFor="idNumber" required error={errors.idNumber?.[0]}>
            <Input id="idNumber" name="idNumber" invalid={Boolean(errors.idNumber)} required maxLength={60} />
          </Field>
          <Field label={k.phone} htmlFor="phone" required error={errors.phone?.[0]}>
            <Input id="phone" name="phone" type="tel" invalid={Boolean(errors.phone)} required maxLength={30} />
          </Field>
          <Field label={k.email} htmlFor="email" error={errors.email?.[0]}>
            <Input id="email" name="email" type="email" invalid={Boolean(errors.email)} maxLength={160} />
          </Field>
          <Field label={k.address} htmlFor="address" required error={errors.address?.[0]} className="sm:col-span-2">
            <Input id="address" name="address" invalid={Boolean(errors.address)} required maxLength={240} />
          </Field>
          <Field label={k.beneficialOwner} htmlFor="beneficialOwner" error={errors.beneficialOwner?.[0]}>
            <Input id="beneficialOwner" name="beneficialOwner" maxLength={160} />
          </Field>
          <Field label={k.licenceRef} htmlFor="licenceRef" error={errors.licenceRef?.[0]}>
            <Input id="licenceRef" name="licenceRef" maxLength={120} />
          </Field>
          <Field label={k.sourceNotes} htmlFor="sourceNotes" error={errors.sourceNotes?.[0]} className="sm:col-span-2">
            <Textarea id="sourceNotes" name="sourceNotes" rows={2} maxLength={600} />
          </Field>
          <Field label={k.notes} htmlFor="notes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={2} maxLength={600} />
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{k.checks}</h2>
        </div>
        <div className="space-y-3 p-5 sm:p-6">
          <label className="flex items-start gap-2.5 text-[13px] text-ink">
            <input type="checkbox" name="sanctionsChecked" className="mt-0.5 h-4 w-4 accent-[#DC7824]" />
            <span>{k.sanctionsChecked}</span>
          </label>
          <label className="flex items-start gap-2.5 text-[13px] text-ink">
            <input type="checkbox" name="pepStatus" className="mt-0.5 h-4 w-4 accent-[#DC7824]" />
            <span>{k.pepStatus}</span>
          </label>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href="/gold/kyc" className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>{k.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
