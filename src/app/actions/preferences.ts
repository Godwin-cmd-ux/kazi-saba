"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { isLocale } from "@/i18n";
import { LOCALE_COOKIE, LOCALE_TTL_SECONDS } from "@/lib/constants";
import { getSessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";

export async function setLocaleAction(formData: FormData): Promise<void> {
  const value = formData.get("locale");
  if (!isLocale(typeof value === "string" ? value : undefined)) return;
  const locale = value === "sw" ? "sw" : "en";

  const store = await cookies();
  store.set(LOCALE_COOKIE, locale, {
    path: "/",
    sameSite: "lax",
    maxAge: LOCALE_TTL_SECONDS,
    httpOnly: false,
  });

  const user = await getSessionUser();
  if (user && user.locale !== locale.toUpperCase()) {
    await prisma.user.update({
      where: { id: user.id },
      data: { locale: locale === "sw" ? "SW" : "EN" },
    });
  }

  revalidatePath("/", "layout");
}
