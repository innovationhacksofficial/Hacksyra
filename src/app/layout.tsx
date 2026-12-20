import type { Metadata, Viewport } from "next";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/space-grotesk";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import "@fontsource/poppins/800.css";
import "./globals.css";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { AuthProvider } from "@/components/providers/AuthProvider";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { WorkspaceDataWarmup } from "@/components/providers/WorkspaceDataWarmup";
import { Toaster } from "@/components/ui/Toaster";
import { AnalyticsProvider } from "@/components/analytics/AnalyticsProvider";
import {
  buildOrganizationJsonLd,
  buildSoftwareAppJsonLd,
  buildWebsiteJsonLd,
  getActiveSeoYears,
  getSiteUrl,
  GLOBAL_SEO_KEYWORDS,
  PARENT_COMPANY_LEGAL_NAME,
  PARENT_COMPANY_URL,
  serializeJsonLd,
} from "@/lib/seo";

const siteUrl = getSiteUrl();
const { current: currentYear, next: nextYear } = getActiveSeoYears();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: `HACKSYRA — Global Hackathon Platform (${currentYear} & ${nextYear}) | Discover, Build & Host`,
    template: "%s | HACKSYRA",
  },
  description:
    `HACKSYRA by ${PARENT_COMPANY_LEGAL_NAME} is a global hackathon platform. Discover online & global hackathons, build in teams, showcase projects, get judged, and host live hackathons in minutes.`,
  applicationName: "HACKSYRA",
  category: "technology",
  classification: "Global Innovation Platform & Hackathon Ecosystem",
  keywords: GLOBAL_SEO_KEYWORDS,
  authors: [{ name: PARENT_COMPANY_LEGAL_NAME, url: PARENT_COMPANY_URL }],
  creator: PARENT_COMPANY_LEGAL_NAME,
  publisher: PARENT_COMPANY_LEGAL_NAME,
  alternates: {
    canonical: "/",
    types: {
      "text/plain": "/llms.txt",
    },
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-snippet": -1,
      "max-video-preview": -1,
      "max-image-preview": "large",
    },
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    alternateLocale: ["en_IN", "en_GB"],
    url: siteUrl,
    siteName: "HACKSYRA — Global Innovation Platform",
    title: "HACKSYRA — Global Innovation & 1st Hackathon Platform",
    description:
      "Discover global hackathons, join coding sprints worldwide, showcase winning projects, and host your own hackathon in minutes on Innovation Hacks.",
    images: [
      {
        url: `${siteUrl}/opengraph-image`,
        width: 1200,
        height: 630,
        alt: "HACKSYRA — Global Innovation & Hackathon Platform by Innovation Hacks",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "HACKSYRA — Global Innovation & 1st Hackathon Platform",
    description:
      "Discover global hackathons, form dream teams, ship projects, and host live events worldwide in minutes.",
    images: [`${siteUrl}/opengraph-image`],
  },
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || process.env.NEXT_PUBLIC_BING_VERIFICATION
    ? {
        verification: {
          ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
            ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION }
            : {}),
          ...(process.env.NEXT_PUBLIC_BING_VERIFICATION
            ? { other: { "msvalidate.01": process.env.NEXT_PUBLIC_BING_VERIFICATION } }
            : {}),
        },
      }
    : {}),
  icons: {
    icon: [
      { url: "/logos/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/logos/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#1565D8",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const structuredData = [
    buildOrganizationJsonLd(),
    buildWebsiteJsonLd(),
    buildSoftwareAppJsonLd(),
  ];

  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased bg-white text-slate-900">
        {structuredData.map((schema, i) => (
          <script
            key={i}
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: serializeJsonLd(schema) }}
          />
        ))}
        <ThemeProvider>
          <QueryProvider>
            <AuthProvider>
              <WorkspaceDataWarmup />
              {children}
              <Toaster />
              <AnalyticsProvider />
            </AuthProvider>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
