import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { SwRegistrar } from "@/components/SwRegistrar";
import { UiLangProvider } from "@/lib/i18n";
import "./globals.css";

export const metadata: Metadata = {
  title: "စာအုပ်စင် · Sar Oak Sin",
  description:
    "EPUB နဲ့ PDF စာအုပ်များကို မြန်မာဘာသာဖြင့် သက်တောင့်သက်သာ ဖတ်ရှုနိုင်သော ကိုယ်ပိုင်စာအုပ်စင်",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#265d49",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="my" data-theme="paper" suppressHydrationWarning>
      <body className="min-h-dvh antialiased selection:bg-[var(--accent-soft)] selection:text-[var(--ink)]">
        <Script src="/theme-init.js" strategy="beforeInteractive" />
        <UiLangProvider>
          <SwRegistrar />
          {children}
        </UiLangProvider>
      </body>
    </html>
  );
}
