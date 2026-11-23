import type { Metadata } from "next";
import { SignupForm } from "@/components/auth/signup-form";
import { getDictionary } from "@/lib/locale";
import { prisma } from "@/lib/db";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.auth.signup.title };
}

export default async function SignupPage() {
  const [{ t, locale }, departments] = await Promise.all([
    getDictionary(),
    prisma.department.findMany({
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, nameSw: true },
    }),
  ]);

  return (
    <SignupForm
      labels={t.auth.signup}
      loadingLabel={t.common.loading}
      departments={departments}
      locale={locale}
      showPasswordLabel={t.auth.login.showPassword}
      hidePasswordLabel={t.auth.login.hidePassword}
    />
  );
}
