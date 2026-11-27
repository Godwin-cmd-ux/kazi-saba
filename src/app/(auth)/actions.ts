"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { z } from "zod";
import type { Dictionary } from "@/i18n";
import { getDictionary } from "@/lib/locale";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { clientInfoFromHeaders, createSession } from "@/lib/auth/session";
import type { AuthState } from "@/lib/auth/form-state";
import {
  clearFailures,
  isRateLimited,
  recordFailure,
} from "@/lib/rate-limit";

function loginSchema(t: Dictionary) {
  return z.object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, t.auth.validation.emailInvalid)
      .email(t.auth.validation.emailInvalid),
    password: z.string().min(1, t.auth.validation.passwordMin),
    remember: z.string().optional(),
  });
}

export async function loginAction(
  _previous: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const { t } = await getDictionary();
  const parsed = loginSchema(t).safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    remember: formData.get("remember") ?? undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      fieldErrors: parsed.error.flatten().fieldErrors,
      values: { email: String(formData.get("email") ?? "") },
    };
  }

  const { email, password, remember } = parsed.data;
  const headerStore = await headers();
  const { ipAddress, userAgent } = clientInfoFromHeaders(headerStore);
  const limitKey = `login:${email}:${ipAddress ?? "unknown"}`;

  if (isRateLimited(limitKey).limited) {
    return { status: "error", message: t.auth.validation.tooManyAttempts };
  }

  const user = await prisma.user.findUnique({
    where: { email },
    include: { roles: { include: { role: true } } },
  });

  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    recordFailure(limitKey);
    await recordAudit({
      actorEmail: email,
      action: "auth.login.failed",
      module: "auth",
      description: "Failed sign-in attempt",
      ipAddress,
    });
    return {
      status: "error",
      message: t.auth.validation.invalidCredentials,
      values: { email },
    };
  }

  if (user.status !== "ACTIVE") {
    await recordAudit({
      actorId: user.id,
      actorEmail: email,
      action: "auth.login.blocked",
      module: "auth",
      description: "Sign-in blocked because the account is not active",
      ipAddress,
    });
    return { status: "error", message: t.auth.validation.accountSuspended, values: { email } };
  }

  clearFailures(limitKey);
  await createSession(user.id, { remember: remember === "on" });
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "auth.login.success",
    module: "auth",
    description: "Signed in successfully",
    ipAddress,
    newValue: {
      userAgent: userAgent ?? null,
      remember: remember === "on",
    },
  });

  redirect("/dashboard");
}
