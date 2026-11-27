import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { getDictionary } from "@/lib/locale";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.auth.login.title };
}

export default async function LoginPage() {
  const { t } = await getDictionary();
  return <LoginForm labels={t.auth.login} loadingLabel={t.common.loading} />;
}
