// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { NextConfig } from "next";
import path from "path";
import { fileURLToPath } from "url";
import { PrismaPlugin } from '@prisma/nextjs-monorepo-workaround-plugin';

const appDir = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  // Lock workspace root so container/Next builds don't pick a parent lockfile
  outputFileTracingRoot: appDir,
  output: 'standalone',
  transpilePackages: ['@perks-reminder/core', 'perks-reminder'],
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.plugins = [...config.plugins, new PrismaPlugin()];
    }
    return config;
  },
  compress: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  generateEtags: true,

  // Image optimization (avoid on-the-fly AVIF encoding on single-CPU container hosts)
  images: {
    formats: ['image/webp'],
    minimumCacheTTL: 31536000,
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'avatars.githubusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'graph.facebook.com',
      },
    ],
  },

  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'origin-when-cross-origin',
          },
        ],
      },
    ];
  },

  // Redirects for zero-CPU anonymous route gating
  async redirects() {
    const anonymousSessionMissing = [
      { type: 'cookie' as const, key: 'next-auth.session-token' },
      { type: 'cookie' as const, key: '__Secure-next-auth.session-token' },
    ];
    return [
      {
        source: '/home',
        destination: '/',
        permanent: true,
      },
      {
        source: '/cards',
        missing: anonymousSessionMissing,
        destination: '/auth/signin?callbackUrl=%2Fcards',
        permanent: false,
      },
      {
        source: '/cards/new',
        missing: anonymousSessionMissing,
        destination: '/auth/signin?callbackUrl=%2Fcards%2Fnew',
        permanent: false,
      },
    ];
  },

  // Zero-CPU anonymous root rewrite to static /landing
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/',
          missing: [
            { type: 'cookie', key: 'next-auth.session-token' },
            { type: 'cookie', key: '__Secure-next-auth.session-token' },
          ],
          destination: '/landing',
        },
      ],
    };
  },
};

export default nextConfig;
