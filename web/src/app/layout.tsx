import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import type { ReactNode } from "react";

import { InstallAppBanner } from "@/components/InstallAppBanner";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair",
  display: "swap",
});

const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.SITE_URL ||
  "https://uttarakhand-daily.vercel.app"
).replace(/\/+$/, "");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "ShikharSetu (शिखरसेतु) — Uttarakhand News, Jobs, Travel & Education",
    template: "%s | ShikharSetu",
  },
  description:
    "Independent Uttarakhand portal for bilingual regional news, government job alerts, travel guides, and education resources across all 13 districts.",
  openGraph: {
    title: "ShikharSetu (शिखरसेतु) — Uttarakhand News & Job Alerts",
    description:
      "Independent Uttarakhand portal for regional news, government job alerts, travel guides, and education resources.",
    siteName: "ShikharSetu",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "ShikharSetu — Uttarakhand News, Jobs, Travel & Education",
    description:
      "Independent Uttarakhand portal for regional news, government job alerts, travel guides, and education resources.",
  },
  appleWebApp: {
    capable: true,
    title: "ShikharSetu",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F8FAFC" },
    { media: "(prefers-color-scheme: dark)", color: "#09090B" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${inter.variable} ${playfair.variable}`}
    >
      <body className="font-sans">
        <ThemeProvider>
          {children}
          <InstallAppBanner />
        </ThemeProvider>
      </body>
    </html>
  );
}
