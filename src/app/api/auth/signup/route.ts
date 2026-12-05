// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { createVerificationToken } from '@/lib/tokens';
import { sendEmail } from '@/lib/email';
import { SITE_NAME } from '@/lib/site';
import { sanitizeCallbackUrl } from '@/lib/auth-redirect';

async function sendVerificationEmail(email: string, callbackUrl?: string): Promise<boolean> {
  const token = await createVerificationToken(email);
  const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
  const safeCallbackUrl = sanitizeCallbackUrl(callbackUrl);
  const callbackQuery =
    safeCallbackUrl !== '/'
      ? `&callbackUrl=${encodeURIComponent(safeCallbackUrl)}`
      : '';
  const verifyUrl = `${baseUrl}/auth/verify-email?token=${token}${callbackQuery}`;

  return sendEmail({
    to: email,
    subject: `Verify your ${SITE_NAME} email`,
    html: `
        <div style="font-family: Georgia, 'Times New Roman', serif, sans-serif; max-width: 600px; margin: 0 auto;">
          <h1 style="color: #2B3A6E;">Welcome to ${SITE_NAME}!</h1>
          <p>Please verify your email address by clicking the button below:</p>
          <a href="${verifyUrl}" style="display: inline-block; background-color: #2B3A6E; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; margin: 16px 0;">
            Verify Email
          </a>
          <p style="color: #5B6478; font-size: 14px;">
            Or copy and paste this link in your browser:<br/>
            <a href="${verifyUrl}">${verifyUrl}</a>
          </p>
          <p style="color: #8A90A0; font-size: 12px;">This link expires in 24 hours.</p>
        </div>
      `,
    text: `Welcome to ${SITE_NAME}! Verify your email: ${verifyUrl}`,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, password, name, callbackUrl } = body;
    const safeCallbackUrl = sanitizeCallbackUrl(callbackUrl);

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required' },
        { status: 400 }
      );
    }

    const normalizedEmail = email.toLowerCase().trim();

    if (password.length < 8) {
      return NextResponse.json(
        { error: 'Password must be at least 8 characters' },
        { status: 400 }
      );
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      if (!existingUser.emailVerified && existingUser.password) {
        const passwordMatches = await bcrypt.compare(password, existingUser.password);
        if (passwordMatches) {
          const emailSent = await sendVerificationEmail(normalizedEmail, safeCallbackUrl);
          if (!emailSent) {
            return NextResponse.json(
              {
                error:
                  'Could not send the verification email right now. Please try again shortly.',
              },
              { status: 503 }
            );
          }

          return NextResponse.json({
            message:
              'Verification email resent! Please check your email to verify your address.',
            requiresVerification: true,
          });
        }
      }

      return NextResponse.json(
        { error: 'An account with this email already exists. Please sign in.' },
        { status: 409 }
      );
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    await prisma.user.create({
      data: {
        email: normalizedEmail,
        password: hashedPassword,
        name: name || null,
      },
    });

    const emailSent = await sendVerificationEmail(normalizedEmail, safeCallbackUrl);
    if (!emailSent) {
      return NextResponse.json(
        {
          error:
            'Account created, but we could not send the verification email right now. Please submit this form again shortly to resend it.',
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      message: 'Account created! Please check your email to verify your address.',
      requiresVerification: true,
    });
  } catch (error) {
    console.error('Signup error:', error);
    return NextResponse.json(
      { error: 'Something went wrong. Please try again.' },
      { status: 500 }
    );
  }
}
