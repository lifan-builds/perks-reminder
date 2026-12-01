// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { prisma } from '@/lib/prisma';
import { hashToken } from '@/lib/tokens';
import { GET } from '../route';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (data: unknown, init?: ResponseInit) => new Response(JSON.stringify(data), init),
  },
}));
jest.mock('@/lib/prisma', () => ({
  prisma: {
    emailVerificationToken: {
      findUnique: jest.fn(),
      deleteMany: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

const rawToken = 'verify-token-secret';
const hashedToken = hashToken(rawToken);
const email = 'user@example.com';
const now = new Date('2026-07-15T12:00:00.000Z');
const future = new Date('2026-07-16T12:00:00.000Z');
const past = new Date('2026-07-14T12:00:00.000Z');

const txDeleteMany = jest.fn();
const txUpdateMany = jest.fn();

function verify(token: string | null) {
  const url = token === null
    ? 'http://localhost/api/auth/verify-email'
    : `http://localhost/api/auth/verify-email?token=${encodeURIComponent(token)}`;
  return GET(new Request(url));
}

describe('GET /api/auth/verify-email', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(now);
    txDeleteMany.mockResolvedValue({ count: 1 });
    txUpdateMany.mockResolvedValue({ count: 1 });
    (prisma.$transaction as jest.Mock).mockImplementation(async (operation) =>
      operation({
        emailVerificationToken: { deleteMany: txDeleteMany },
        user: { updateMany: txUpdateMany },
      })
    );
  });

  afterEach(() => jest.useRealTimers());

  it('verifies a hashed token and updates emailVerified atomically', async () => {
    (prisma.emailVerificationToken.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'tok-1',
      email,
      token: hashedToken,
      expires: future,
    });

    const response = await verify(rawToken);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ message: 'Email verified successfully' });
    expect(prisma.emailVerificationToken.findUnique).toHaveBeenCalledWith({
      where: { token: hashedToken },
    });
    expect(txDeleteMany).toHaveBeenCalledWith({
      where: { id: 'tok-1', expires: { gt: now } },
    });
    expect(txUpdateMany).toHaveBeenCalledWith({
      where: { email },
      data: { emailVerified: now },
    });
  });

  it('supports backward-compatible lookup of in-flight legacy unhashed tokens', async () => {
    (prisma.emailVerificationToken.findUnique as jest.Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'tok-legacy',
        email,
        token: rawToken,
        expires: future,
      });

    const response = await verify(rawToken);

    expect(response.status).toBe(200);
    expect(prisma.emailVerificationToken.findUnique).toHaveBeenNthCalledWith(1, {
      where: { token: hashedToken },
    });
    expect(prisma.emailVerificationToken.findUnique).toHaveBeenNthCalledWith(2, {
      where: { token: rawToken },
    });
  });

  it('returns 400 instead of 500 on concurrent scanner prefetch / double-consume', async () => {
    (prisma.emailVerificationToken.findUnique as jest.Mock).mockResolvedValue({
      id: 'tok-1',
      email,
      token: hashedToken,
      expires: future,
    });
    txDeleteMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });

    const [first, second] = await Promise.all([verify(rawToken), verify(rawToken)]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(400);
    expect(await second.json()).toEqual({ error: 'Invalid or already used token' });
    expect(txUpdateMany).toHaveBeenCalledTimes(1);
  });

  it('handles Prisma P2025 cleanly with 400 instead of 500', async () => {
    (prisma.emailVerificationToken.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'tok-1',
      email,
      token: hashedToken,
      expires: future,
    });
    (prisma.$transaction as jest.Mock).mockRejectedValueOnce(
      Object.assign(new Error('Record to delete does not exist'), { code: 'P2025' })
    );

    const response = await verify(rawToken);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Invalid or already used token' });
  });

  it('deletes expired tokens via deleteMany and returns 400', async () => {
    (prisma.emailVerificationToken.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'tok-expired',
      email,
      token: hashedToken,
      expires: past,
    });
    (prisma.emailVerificationToken.deleteMany as jest.Mock).mockResolvedValueOnce({ count: 0 });

    const response = await verify(rawToken);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Token has expired' });
    expect(prisma.emailVerificationToken.deleteMany).toHaveBeenCalledWith({
      where: { id: 'tok-expired' },
    });
  });
});
