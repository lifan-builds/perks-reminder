// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import Navbar from "@/components/Navbar";
import Providers from "@/components/Providers";
import Footer from "@/components/Footer";
import SkipLink from "@/components/ui/SkipLink";
import PathAwareTelemetry from "@/components/PathAwareTelemetry";
import { ErrorBoundary } from "@/lib/monitoring/errorBoundary";
import { PRIMARY_SITE_URL, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";

const geistSans = GeistSans;
const geistMono = GeistMono;

export const metadata: Metadata = {
  applicationName: SITE_NAME,
  title: {
    default: `${SITE_NAME} - Credit Card Benefits Tracker`,
    template: `%s | ${SITE_NAME}`
  },
  description: SITE_DESCRIPTION,
  authors: [{ name: `${SITE_NAME} Team` }],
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
    title: `${SITE_NAME} - Credit Card Benefits Tracker`,
    description: SITE_DESCRIPTION,
    url: PRIMARY_SITE_URL,
    siteName: SITE_NAME,
    images: [
      {
        url: '/hero-image.jpg',
        width: 1200,
        height: 630,
        alt: `${SITE_NAME} - Credit Card Benefits Tracker`,
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: `${SITE_NAME} - Credit Card Benefits Tracker`,
    description: SITE_DESCRIPTION,
    images: ['/hero-image.jpg'],
    creator: '@fantasy_c',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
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
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: SITE_NAME,
  alternateName: 'perks-reminder.com',
  url: PRIMARY_SITE_URL,
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  userScalable: true,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafafa" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0e14" },
  ],
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="shortcut icon" href="/favicon.png" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
        />

        {/* Google Search Console Verification */}
        {process.env.GOOGLE_SEARCH_CONSOLE_VERIFICATION && (
          <meta name="google-site-verification" content={process.env.GOOGLE_SEARCH_CONSOLE_VERIFICATION} />
        )}
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} font-sans antialiased`}
      >
        <Providers>
          <ErrorBoundary>
            <SkipLink />
            <div className="app-shell flex min-h-[100dvh] flex-col bg-background">
              <Navbar />
              <main 
                id="main-content" 
                className="container mx-auto flex-grow px-4 py-8"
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
