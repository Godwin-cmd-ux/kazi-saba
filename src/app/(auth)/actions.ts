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

function safeNextPath(value: FormDataEntryValue | null): string | undefined {
  if (typeof value !== "string") return undefined;
  if (!value.startsWith("/") || value.startsWith("//")) return undefined;
  return value;
}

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
    next: z.string().optional(),
  });
}

function signupSchema(t: Dictionary) {
  return z
    .object({
      fullName: z.string().trim().min(3, t.auth.validation.fullNameMin).max(120),
      email: z
        .string()
        .trim()
        .toLowerCase()
        .min(1, t.auth.validation.emailInvalid)
        .email(t.auth.validation.emailInvalid),
      phone: z
        .string()
        .trim()
        .optional()
        .refine(
          (value) => !value || /^\+?[0-9][0-9\s()-]{6,19}$/.test(value),
          t.auth.validation.phoneInvalid,
        ),
      departmentId: z.string().trim().min(1, t.auth.validation.departmentRequired),
      password: z
        .string()
        .min(8, t.auth.validation.passwordMin)
        .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, t.auth.validation.passwordComplexity),
      confirmPassword: z.string(),
      terms: z.literal("on", { errorMap: () => ({ message: t.auth.validation.termsRequired }) }),
    })
    .superRefine((data, ctx) => {
      if (data.password !== data.confirmPassword) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["confirmPassword"],
          message: t.auth.validation.passwordMismatch,
        });
      }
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
    next: formData.get("next") ?? undefined,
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

  redirect(safeNextPath(formData.get("next")) ?? "/dashboard");
}

export async function signupAction(
  _previous: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const { t } = await getDictionary();
  const parsed = signupSchema(t).safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    phone: formData.get("phone") || undefined,
    departmentId: formData.get("departmentId") ?? "",
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
    terms: formData.get("terms") ?? undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      fieldErrors: parsed.error.flatten().fieldErrors,
      values: {
        fullName: String(formData.get("fullName") ?? ""),
        email: String(formData.get("email") ?? ""),
        phone: String(formData.get("phone") ?? ""),
      },
    };
  }

  const { fullName, email, phone, departmentId, password } = parsed.data;
  const headerStore = await headers();
  const { ipAddress } = clientInfoFromHeaders(headerStore);

  const [existing, department, readOnlyRole] = await Promise.all([
    prisma.user.findUnique({ where: { email } }),
    prisma.department.findUnique({ where: { id: departmentId } }),
    prisma.role.findUnique({ where: { key: "read_only" } }),
  ]);

  if (existing) {
    return {
      status: "error",
      message: t.auth.validation.emailTaken,
      fieldErrors: { email: [t.auth.validation.emailTaken] },
      values: { fullName, email, phone: phone ?? "" },
    };
  }
  if (!department) {
    return {
      status: "error",
      fieldErrors: { departmentId: [t.auth.validation.departmentRequired] },
      values: { fullName, email, phone: phone ?? "" },
    };
  }
  if (!readOnlyRole) {
    return { status: "error", message: t.auth.validation.generic };
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        fullName,
        email,
        phone: phone || null,
        passwordHash,
        departmentId: department.id,
        status: "ACTIVE",
        roles: { create: { roleId: readOnlyRole.id } },
        notifications: {
          create: {
            type: "account.welcome",
            title: "Welcome to KAZI SABA IMS",
            body: "Your read-only account is active. An administrator can grant departmental permissions.",
          },
        },
      },
    });
    return created;
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "auth.signup",
    module: "auth",
    entityType: "User",
    entityId: user.id,
    description: `Self-registration created a read-only account for ${department.name}`,
    newValue: { email: user.email, department: department.code, role: "read_only" },
    ipAddress,
  });

  await createSession(user.id);
  redirect("/dashboard");
}
