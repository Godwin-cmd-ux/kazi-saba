import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { SketchPageLoaderProvider } from "@/components/loading/sketch-page-loader-provider";
import { ToastProvider } from "@/components/ui/toast";
import { getDictionary } from "@/lib/locale";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#26374A",
  width: "device-width",
  initialScale: 1,
};

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return {
    title: {
      default: t.meta.title,
      template: `%s · ${t.meta.title}`,
    },
    description: t.meta.description,
    applicationName: t.meta.title,
    robots: { index: false, follow: false },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { t, locale } = await getDictionary();
  return (
    <html lang={locale === "sw" ? "sw" : "en"} className={inter.variable}>
      <body className="font-sans antialiased">
        <SketchPageLoaderProvider label={t.common.pageLoading}>
          <ToastProvider closeLabel={t.common.close}>{children}</ToastProvider>
        </SketchPageLoaderProvider>
      </body>
    </html>
  );
}
