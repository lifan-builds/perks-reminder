// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useSearchParams } from 'next/navigation';
import CliAuthApprovalClient from '@/app/auth/cli/CliAuthApprovalClient';
import VerifyEmailPage from '@/app/auth/verify-email/page';
import AgentOnboardingCard from '@/components/home/AgentOnboardingCard';
import { AGENT_ONBOARDING_PROMPT } from '@/lib/agent-onboarding-prompt';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useSearchParams: jest.fn(() => new URLSearchParams()),
}));

describe('CLI auth UI, verify-email callbackUrl preservation, and landing agent card', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows Sign in and Create a new account links preserving /auth/cli callbackUrl when logged out', () => {
    render(
      <CliAuthApprovalClient
        initialCode="K7MP-4WQX"
        sessionView={{
          kind: 'session',
          userCode: 'K7MP-4WQX',
          clientName: 'Perks Reminder CLI',
          status: 'PENDING',
          expiresAtIso: '2026-12-05T15:00:00.000Z',
        }}
        signedInUser={null}
      />,
    );

    expect(screen.getByTestId('cli-user-code')).toHaveTextContent('K7MP-4WQX');

    const signInLink = screen.getByRole('link', { name: /sign in to existing account/i });
    const signUpLink = screen.getByRole('link', { name: /create a new account/i });
    expect(signInLink).toHaveAttribute(
      'href',
      '/auth/signin?callbackUrl=%2Fauth%2Fcli%3Fcode%3DK7MP-4WQX',
    );
    expect(signUpLink).toHaveAttribute(
      'href',
      '/auth/signup?callbackUrl=%2Fauth%2Fcli%3Fcode%3DK7MP-4WQX',
    );
  });

  it('approves CLI access with 1 click when logged in', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: 'approved', tokenPrefix: 'pr_pat_12345' }),
    });

    render(
      <CliAuthApprovalClient
        initialCode="K7MP-4WQX"
        sessionView={{
          kind: 'session',
          userCode: 'K7MP-4WQX',
          clientName: 'Perks Reminder CLI',
          status: 'PENDING',
          expiresAtIso: '2026-12-05T15:00:00.000Z',
        }}
        signedInUser={{ email: 'alice@example.com', name: 'Alice' }}
      />,
    );

    expect(screen.getByText(/alice@example.com/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /approve access/i }));

    await waitFor(() => {
      expect(screen.getByText(/access approved/i)).toBeInTheDocument();
    });
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/auth/cli/approve',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ userCode: 'K7MP-4WQX' }),
      }),
    );
  });

  it('preserves safe /auth/cli callbackUrl on /auth/verify-email and strips external open redirects', async () => {
    (useSearchParams as jest.Mock).mockReturnValue(
      new URLSearchParams('token=tok-123&callbackUrl=%2Fauth%2Fcli%3Fcode%3DK7MP-4WQX'),
    );
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ message: 'Email verified successfully' }),
    });

    const { unmount } = render(<VerifyEmailPage />);

    const link = await screen.findByRole('link', {
      name: /sign in & continue to cli approval/i,
    });
    expect(link).toHaveAttribute(
      'href',
      '/auth/signin?callbackUrl=%2Fauth%2Fcli%3Fcode%3DK7MP-4WQX',
    );
    unmount();

    // Reject external open redirect
    (useSearchParams as jest.Mock).mockReturnValue(
      new URLSearchParams('token=tok-456&callbackUrl=https%3A%2F%2Fevil.com%2Fphish'),
    );
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ message: 'Email verified successfully' }),
    });

    render(<VerifyEmailPage />);
    const safeLink = await screen.findByRole('link', { name: /^sign in$/i });
    expect(safeLink).toHaveAttribute('href', '/auth/signin');
  });

  it('copies the agent onboarding prompt on click with zero network calls', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(<AgentOnboardingCard />);
    expect(screen.getByText(/paste this prompt into your ai agent/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /copy ai agent setup prompt/i }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(AGENT_ONBOARDING_PROMPT);
      expect(screen.getByText(/copied!/i)).toBeInTheDocument();
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
