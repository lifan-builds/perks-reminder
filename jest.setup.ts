// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import '@testing-library/jest-dom';
import { webcrypto } from 'node:crypto';
import { TextDecoder, TextEncoder } from 'node:util';

Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
Object.assign(globalThis, { TextDecoder, TextEncoder });

// Mock NextAuth adapter that's causing ESM issues
jest.mock('@auth/prisma-adapter', () => ({
  PrismaAdapter: jest.fn(() => ({
    createUser: jest.fn(),
    getUser: jest.fn(),
    getUserByEmail: jest.fn(),
    getUserByAccount: jest.fn(),
    updateUser: jest.fn(),
    deleteUser: jest.fn(),
    linkAccount: jest.fn(),
    unlinkAccount: jest.fn(),
    createSession: jest.fn(),
    getSessionAndUser: jest.fn(),
    updateSession: jest.fn(),
    deleteSession: jest.fn(),
    createVerificationToken: jest.fn(),
    useVerificationToken: jest.fn(),
  })),
}));

// Mock next-auth session functions
jest.mock('next-auth/next', () => ({
  getServerSession: jest.fn(),
}));

// Mock Prisma client globally
jest.mock('@/lib/prisma', () => {
  const prisma: any = {
    benefitStatus: {
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      upsert: jest.fn(),
      create: jest.fn(),
      createMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    creditCard: {
      count: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
    },
    creditCardEvent: {
      create: jest.fn(),
    },
    user: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    benefit: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
    },
    predefinedCard: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    predefinedBenefit: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    // Absent preferences mean every benefit is TRACKed, which is the default
    // any suite that does not care about tracking modes should see.
    benefitTrackingPreference: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    benefitUsageWay: {
      findMany: jest.fn(),
    },
    loyaltyProgram: {
      findUnique: jest.fn(),
    },
    loyaltyAccount: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    loyaltyCertificate: {
      findMany: jest.fn(),
      createMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    statementCreditClaim: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      createMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    $queryRaw: jest.fn().mockResolvedValue([]),
    $executeRaw: jest.fn().mockResolvedValue(0),
    $executeRawUnsafe: jest.fn().mockResolvedValue(0),
  };
  prisma.$transaction = jest.fn(async (operation: any) => {
    if (typeof operation === 'function') return operation(prisma);
    return Promise.all(operation);
  });
  return { prisma };
});

// Mock Vercel Analytics
jest.mock('@vercel/analytics', () => ({
  Analytics: () => null,
  track: jest.fn(),
}));

// Mock Next.js navigation hooks
jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    forward: jest.fn(),
    refresh: jest.fn(),
    prefetch: jest.fn(),
  }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  redirect: jest.fn(),
}));

// Mock Next.js cache functions
jest.mock('next/cache', () => ({
  revalidatePath: jest.fn(),
  revalidateTag: jest.fn(),
  unstable_cache: jest.fn(),
}));

// Global test environment setup
global.fetch = jest.fn();

function copyHeaders(target: Map<string, string>, headers: any) {
  if (!headers) return;

  if (typeof headers.forEach === 'function') {
    headers.forEach((value: string, key: string) => {
      target.set(key.toLowerCase(), value);
    });
    return;
  }

  if (typeof headers[Symbol.iterator] === 'function') {
    for (const [key, value] of headers) {
      target.set(String(key).toLowerCase(), String(value));
    }
    return;
  }

  Object.entries(headers).forEach(([key, value]) => {
    target.set(key.toLowerCase(), value as string);
  });
}

function createMockHeaders(init?: any): Map<string, string> & { append(key: string, value: string): void } {
  const headers = new Map<string, string>() as Map<string, string> & { append(key: string, value: string): void };
  headers.append = (key: string, value: string) => {
    const normalized = key.toLowerCase();
    const existing = headers.get(normalized);
    headers.set(normalized, existing ? `${existing}, ${value}` : value);
  };
  copyHeaders(headers, init);
  return headers;
}

// Mock Next.js Request and Response objects for API tests
global.Request = class Request {
  private _url: string;
  method: string;
  headers: Map<string, string>;
  body?: any;

  constructor(url: string, init?: any) {
    this._url = url;
    this.method = init?.method || 'GET';
    this.headers = createMockHeaders(init?.headers);

    this.body = init?.body;
  }

  get url() {
    return this._url;
  }

  async json() {
    return JSON.parse(this.body || '{}');
  }
} as any;

global.Response = class Response {
  status: number;
  statusText: string;
  headers: Map<string, string>;
  body: any;

  constructor(body?: any, init?: any) {
    this.status = init?.status || 200;
    this.statusText = init?.statusText || 'OK';
    this.headers = createMockHeaders(init?.headers);
    this.body = body;
  }

  async json() {
    return typeof this.body === 'string' ? JSON.parse(this.body) : this.body;
  }

  async text() {
    return typeof this.body === 'string' ? this.body : JSON.stringify(this.body);
  }
} as any;

// Silence console.log/error during tests unless explicitly testing them
const originalConsole = { ...console };
beforeEach(() => {
  // Silence console output unless NODE_ENV=test-verbose
  if (process.env.NODE_ENV !== 'development') {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  }
});

afterEach(() => {
  // Restore console
  Object.assign(console, originalConsole);
});
