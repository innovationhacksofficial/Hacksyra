import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { AuthProvider } from "@/components/providers/AuthProvider";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { WorkspaceDataWarmup } from "@/components/providers/WorkspaceDataWarmup";
import { Toaster } from "@/components/ui/Toaster";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: {
    default: "HACKSYRA — Discover, Build & Host Hackathons",
    template: "%s | HACKSYRA",
  },
  description:
    "Discover global hackathons, form dream teams, ship projects, and host events in minutes. An Innovation Hacks product.",
  keywords: [
    "hackathon",
    "hackathons",
    "India hackathons",
    "developer competitions",
    "host hackathon",
    "builders",
    "Innovation Hacks",
  ],
  authors: [{ name: "Innovation Hacks", url: "https://innovationhacks.in" }],
  creator: "Innovation Hacks",
  publisher: "Innovation Hacks",
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-video-preview": -1, "max-image-preview": "large" },
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    siteName: "HACKSYRA",
    title: "HACKSYRA — Discover, Build & Host Hackathons",
    description: "Discover global hackathons, build in teams, and host events in minutes.",
  },
  twitter: {
    card: "summary_large_image",
    title: "HACKSYRA — Discover, Build & Host Hackathons",
    description: "Discover global hackathons, build in teams, and host events in minutes.",
  },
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
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased bg-white text-slate-900">
        <ThemeProvider>
          <AuthProvider>
            <QueryProvider>
              <WorkspaceDataWarmup />
              {children}
              <Toaster />
            </QueryProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
