// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { NextAuthOptions, DefaultSession } from 'next-auth';
import { PrismaAdapter } from '@auth/prisma-adapter';
import { prisma } from './prisma';
import GoogleProvider from 'next-auth/providers/google';
import GitHubProvider from 'next-auth/providers/github';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import { getCanonicalAuthUrl, getSharedCookieDomain } from './site';

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role?: 'USER' | 'MODERATOR' | 'ADMIN';
      subscriptionTier?: 'FREE' | 'PRO';
      isBetaUser?: boolean;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    sessionVersion?: string;
  }
}

export function computeSessionVersion(passwordHash: string | null | undefined): string {
  if (!passwordHash) return 'oauth';
  const secret = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  return secret
    ? createHmac('sha256', secret).update(passwordHash).digest('hex').slice(0, 32)
    : createHash('sha256').update(passwordHash).digest('hex').slice(0, 32);
}

function sessionVersionsMatch(actual: string, expected: string): boolean {
  const left = Buffer.from(actual);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

const canonicalNextAuthUrl = getCanonicalAuthUrl(process.env.NEXTAUTH_URL);

// NextAuth reads NEXTAUTH_URL internally when constructing OAuth redirect_uri.
// Keep production OAuth callbacks on the registered canonical www host even if
// the deployment environment is set to the apex domain.
if (canonicalNextAuthUrl) {
  process.env.NEXTAUTH_URL = canonicalNextAuthUrl;
}

const sharedCookieDomain = getSharedCookieDomain(canonicalNextAuthUrl);

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma),
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    GitHubProvider({
      clientId: process.env.GITHUB_CLIENT_ID!,
      clientSecret: process.env.GITHUB_CLIENT_SECRET!,
      authorization: {
        params: {
          scope: 'read:user user:email',
        },
      },
    }),
    CredentialsProvider({
      name: 'Email',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const user = await prisma.user.findUnique({
          where: { email: credentials.email.toLowerCase().trim() },
        });

        if (!user || !user.password) {
          return null;
        }

        const isValid = await bcrypt.compare(credentials.password, user.password);
        if (!isValid) {
          return null;
        }

        if (!user.emailVerified) {
          throw new Error('EMAIL_NOT_VERIFIED');
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
        };
      },
    }),
  ],
  session: {
    strategy: 'jwt',
  },
  pages: {
    signIn: '/auth/signin',
  },
  // Share session cookie across subdomains (www, loyalty, apex) in production
  cookies:
    process.env.NODE_ENV === 'production' &&
    sharedCookieDomain
      ? {
          sessionToken: {
            name: `__Secure-next-auth.session-token`,
            options: {
              httpOnly: true,
              sameSite: 'lax',
              path: '/',
              secure: true,
              domain: sharedCookieDomain,
            },
          },
          callbackUrl: {
            name: `__Secure-next-auth.callback-url`,
            options: {
              sameSite: 'lax',
              path: '/',
              secure: true,
              domain: sharedCookieDomain,
            },
          },
        }
      : undefined,
  callbacks: {
    async redirect({ url, baseUrl }) {
      if (url.startsWith('/') && !url.startsWith('//')) return `${baseUrl}${url}`;
      let target: URL;
      let baseOrigin: string;
      try {
        target = new URL(url);
        baseOrigin = new URL(baseUrl).origin;
      } catch {
        return baseUrl;
      }
      if (target.origin === baseOrigin) return url;
      // Allow redirects to loyalty subdomain (same app, shared auth)
      if (process.env.NEXTAUTH_URL) {
        try {
          const loyaltyBase = new URL(process.env.NEXTAUTH_URL);
          loyaltyBase.hostname = loyaltyBase.hostname.replace(/^(www\.)?/, 'loyalty.');
          if (target.origin === loyaltyBase.origin) return url;
        } catch {
          // invalid NEXTAUTH_URL
        }
      }
      if (
        process.env.NODE_ENV !== 'production' &&
        target.protocol === 'http:' &&
        target.hostname === 'loyalty.localhost'
      ) {
        return url;
      }
      return baseUrl;
    },
    async jwt({ token, user }) {
      const userId = user?.id ?? token.id;
      if (!userId) {
        throw new Error('SESSION_REVOKED');
      }

      const dbUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { password: true },
      });

      if (!dbUser) {
        throw new Error('SESSION_REVOKED');
      }

      const currentSessionVersion = computeSessionVersion(dbUser.password);

      if (user) {
        token.id = user.id;
        token.sessionVersion = currentSessionVersion;
        return token;
      }

      if (
        typeof token.sessionVersion !== 'string' ||
        !sessionVersionsMatch(token.sessionVersion, currentSessionVersion)
      ) {
        // Passwordless OAuth accounts have no password hash to rotate; upgrade
        // pre-sessionVersion OAuth JWTs in place instead of stranding users
        // with a revoked session cookie.
        if (!dbUser.password && token.sessionVersion === undefined) {
          token.sessionVersion = currentSessionVersion;
          return token;
        }
        throw new Error('SESSION_REVOKED');
      }

      return token;
    },
    async session({ session, token }) {
      if (!token?.id || typeof token.sessionVersion !== 'string') {
        return null as unknown as typeof session;
      }
      session.user.id = token.id as string;
      return session;
    },
  },
  debug: process.env.NODE_ENV === 'development',
}; 
