// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { Metadata } from "next";
import { Chakra_Petch, Geist, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar";
import Providers from "@/components/Providers";
import Footer from "@/components/Footer";
import SkipLink from "@/components/ui/SkipLink";
import PathAwareTelemetry from "@/components/PathAwareTelemetry";
import { ErrorBoundary } from "@/lib/monitoring/errorBoundary";
import { PRIMARY_SITE_URL, SITE_NAME } from "@/lib/site";

const chakraPetch = Chakra_Petch({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-chakra-petch",
  display: "swap",
});

const geistSans = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const PAGE_TITLE = `${SITE_NAME} — Credit Card Perks Ledger for AI Agents`;
const PAGE_DESCRIPTION =
  "Free open-source credit card perks ledger for AI agents and humans. Track statement credits, reset windows, household P1/P2 wallets, and annual-fee ROI across Local MCP/CLI and Web without bank logins.";

export const metadata: Metadata = {
  applicationName: SITE_NAME,
  title: {
    default: PAGE_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: PAGE_DESCRIPTION,
  authors: [{ name: `${SITE_NAME} Contributors` }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  formatDetection: {
    telephone: false,
  },
  metadataBase: new URL(PRIMARY_SITE_URL),
  alternates: {
    canonical: PRIMARY_SITE_URL,
  },
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: PRIMARY_SITE_URL,
    siteName: SITE_NAME,
    images: [
      {
        url: "/hero-image.jpg",
        width: 1200,
        height: 630,
        alt: PAGE_TITLE,
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    images: ["/hero-image.jpg"],
    creator: "@fantasy_c",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: {
      url: "/favicon.png",
      sizes: "any",
    },
    apple: {
      url: "/icons/apple-touch-icon.png",
      sizes: "180x180",
    },
  },
};

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  alternateName: "perks-reminder.com",
  url: PRIMARY_SITE_URL,
};

const softwareApplicationJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: SITE_NAME,
  applicationCategory: "FinanceApplication",
  operatingSystem: "macOS, Linux, Windows, Web",
  description: PAGE_DESCRIPTION,
  url: PRIMARY_SITE_URL,
  isAccessibleForFree: true,
  license: "https://www.gnu.org/licenses/agpl-3.0.html",
  codeRepository: "https://github.com/lifan-builds/perks-reminder",
  softwareHelp: `${PRIMARY_SITE_URL}/onboarding.md`,
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  userScalable: true,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#E7E5E1" },
    { media: "(prefers-color-scheme: dark)", color: "#0D0D0F" },
  ],
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${chakraPetch.variable} ${geistSans.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <link rel="shortcut icon" href="/favicon.png" />
        <link rel="alternate" type="text/markdown" href="/onboarding.md" />
        <link rel="describedby" href="/llms.txt" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareApplicationJsonLd) }}
        />

        {/* Google Search Console Verification */}
        {process.env.GOOGLE_SEARCH_CONSOLE_VERIFICATION && (
          <meta
            name="google-site-verification"
            content={process.env.GOOGLE_SEARCH_CONSOLE_VERIFICATION}
          />
        )}
      </head>
      <body className="font-sans antialiased">
        <Providers>
          <ErrorBoundary>
            <SkipLink />
            <div className="app-shell flex min-h-[100dvh] flex-col bg-background text-foreground">
              <Navbar />
              <main
                id="main-content"
                className="mx-auto w-full max-w-7xl flex-grow px-4 sm:px-6 lg:px-8"
                tabIndex={-1}
                role="main"
                aria-label="Main content"
              >
                {children}
              </main>
              <Footer />
              <PathAwareTelemetry />
            </div>
          </ErrorBoundary>
        </Providers>
      </body>
    </html>
  );
}
