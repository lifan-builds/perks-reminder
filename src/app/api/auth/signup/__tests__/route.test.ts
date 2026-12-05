// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import bcrypt from 'bcryptjs';
import { sendEmail } from '@/lib/email';
import { prisma } from '@/lib/prisma';
import { POST } from '../route';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (data: unknown, init?: ResponseInit) => new Response(JSON.stringify(data), init),
  },
}));
jest.mock('@/lib/email', () => ({ sendEmail: jest.fn() }));
jest.mock('@/lib/tokens', () => ({ createVerificationToken: jest.fn().mockResolvedValue('test-token') }));
jest.mock('bcryptjs', () => ({
  hash: jest.fn().mockResolvedValue('hashed-password'),
  compare: jest.fn(),
}));

const email = 'user@example.com';

function signup() {
  return POST(new Request('http://localhost/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'test-password', name: 'Test User' }),
  }));
}

describe('POST /api/auth/signup', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (sendEmail as jest.Mock).mockResolvedValue(true);
    (bcrypt.compare as jest.Mock).mockResolvedValue(false);
  });

  it.each([
    ['verified passwordless OAuth user', { password: null, emailVerified: new Date() }],
    ['verified password user', { password: 'existing-hash', emailVerified: new Date() }],
    ['unverified passwordless OAuth user', { password: null, emailVerified: null }],
    ['unverified password user with wrong password', { password: 'existing-hash', emailVerified: null }],
  ])('rejects signup for an existing %s', async (_, user) => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(user);

    const response = await signup();

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'An account with this email already exists. Please sign in.',
    });
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('resends verification for an unverified password account when the password matches', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
      password: 'existing-hash',
      emailVerified: null,
    });
    (bcrypt.compare as jest.Mock).mockResolvedValueOnce(true);

    const response = await signup();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      message: 'Verification email resent! Please check your email to verify your address.',
      requiresVerification: true,
    });
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: email,
      text: expect.stringContaining('/auth/verify-email?token=test-token'),
    }));
  });

  it('returns 503 when resending verification for an unverified account fails to send email', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
      password: 'existing-hash',
      emailVerified: null,
    });
    (bcrypt.compare as jest.Mock).mockResolvedValueOnce(true);
    (sendEmail as jest.Mock).mockResolvedValueOnce(false);

    const response = await signup();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: 'Could not send the verification email right now. Please try again shortly.',
    });
  });

  it('creates a new user and sends the verification email', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(null);

    const response = await signup();

    expect(response.status).toBe(200);
    expect(prisma.user.create).toHaveBeenCalledWith({
      data: { email, password: 'hashed-password', name: 'Test User' },
    });
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: email,
      text: expect.stringContaining('/auth/verify-email?token=test-token'),
    }));
  });

  it('returns 503 instead of false 200 when initial verification email delivery returns false', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(null);
    (sendEmail as jest.Mock).mockResolvedValueOnce(false);

    const response = await signup();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error:
        'Account created, but we could not send the verification email right now. Please submit this form again shortly to resend it.',
    });
    expect(prisma.user.create).toHaveBeenCalledTimes(1);
  });

  it('preserves safe relative callbackUrl (e.g. /auth/cli) in the verification email link', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(null);

    const response = await POST(
      new Request('http://localhost/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password: 'test-password',
          name: 'Test User',
          callbackUrl: '/auth/cli?code=K7MP-4WQX',
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: email,
        text: expect.stringContaining(
          '/auth/verify-email?token=test-token&callbackUrl=%2Fauth%2Fcli%3Fcode%3DK7MP-4WQX',
        ),
      }),
    );
  });

  it('strips unsafe external callbackUrl values from the verification email link', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(null);

    const response = await POST(
      new Request('http://localhost/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password: 'test-password',
          name: 'Test User',
          callbackUrl: 'https://evil.example/phish',
        }),
      }),
    );

    expect(response.status).toBe(200);
    const sentCall = (sendEmail as jest.Mock).mock.calls[0][0];
    expect(sentCall.text).toContain('/auth/verify-email?token=test-token');
    expect(sentCall.text).not.toContain('evil.example');
    expect(sentCall.text).not.toContain('callbackUrl=');
  });
});
