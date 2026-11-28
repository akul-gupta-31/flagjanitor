import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AppShell } from "@/components/layout/app-shell";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "FlagJanitor",
    template: "%s · FlagJanitor",
  },
  description:
    "Understand your Flagsmith feature flags: investigate their code dependencies, review the evidence, assess cleanup risks and prepare safer, developer-approved cleanup pull requests.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      // overflow-clip: the app frame is fixed-height and scrolls internally; the
      // document itself must never scroll (e.g. from anchor jumps).
      className={`${geistSans.variable} ${geistMono.variable} h-full overflow-clip antialiased`}
    >
      <body className="min-h-full font-sans">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
