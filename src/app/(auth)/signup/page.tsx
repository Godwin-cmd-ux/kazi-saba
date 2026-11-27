import type { Metadata } from "next";
import { SignupForm } from "@/components/auth/signup-form";
import { getDictionary } from "@/lib/locale";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.auth.signup.title };
}

export default async function SignupPage() {
  const { t } = await getDictionary();
  return <SignupForm labels={t.auth.signup} />;
}
