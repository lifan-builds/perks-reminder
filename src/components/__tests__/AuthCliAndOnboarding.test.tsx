// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useSearchParams } from 'next/navigation';
import { PERKS_TOOL_NAMES } from '@perks-reminder/core';
import CliAuthApprovalClient from '@/app/auth/cli/CliAuthApprovalClient';
import OAuthAuthorizeClient from '@/app/oauth/authorize/OAuthAuthorizeClient';
import VerifyEmailPage from '@/app/auth/verify-email/page';
import Navbar from '@/components/Navbar';
import AgentOnboardingCard from '@/components/home/AgentOnboardingCard';
import PublicLanding from '@/components/home/PublicLanding';
import WebMcpCatalogBridge from '@/components/home/WebMcpCatalogBridge';
import {
  AGENT_ONBOARDING_PROMPT,
  CLAUDE_CODE_SETUP_SNIPPET,
} from '@/lib/agent-onboarding-prompt';
import { setLandingViewMode } from '@/lib/landing-view-mode';

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(() => ({
    data: null,
    status: 'unauthenticated',
    update: jest.fn(),
  })),
}));

jest.mock('@/components/ui/ThemeToggle', () => ({
  __esModule: true,
  default: () => <button type="button">Theme</button>,
}));

jest.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useSearchParams: jest.fn(() => new URLSearchParams()),
}));

describe('CLI auth UI, verify-email callbackUrl preservation, and landing agent experience', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setLandingViewMode('human', { syncUrl: false });
    window.history.replaceState(null, '', '/');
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

  it('preserves OAuth /oauth/authorize callback URL for cloud agents when signed out and authorizes when signed in', async () => {
    const callbackUrl =
      '/oauth/authorize?response_type=code&client_id=pr_cli_dots&redirect_uri=https%3A%2F%2Fchatgpt.com%2Fcb&code_challenge=abc123&code_challenge_method=S256';
    const consentView = {
      kind: 'consent' as const,
      clientId: 'pr_cli_dots',
      clientName: 'ChatGPT Dots',
      redirectUri: 'https://chatgpt.com/cb',
      redirectHost: 'chatgpt.com',
      codeChallenge: 'abc123',
      state: 'st_99',
      scope: 'mcp:tools ledger:read ledger:write',
      resource: 'https://www.perks-reminder.com/mcp',
    };

    const { unmount } = render(
      <OAuthAuthorizeClient
        view={consentView}
        signedInUser={null}
        currentCallbackUrl={callbackUrl}
      />,
    );

    expect(screen.getByRole('heading', { name: /connect chatgpt dots/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /sign in to existing account/i })).toHaveAttribute(
      'href',
      `/auth/signin?callbackUrl=${encodeURIComponent(callbackUrl)}`,
    );
    expect(screen.getByRole('link', { name: /create a new account/i })).toHaveAttribute(
      'href',
      `/auth/signup?callbackUrl=${encodeURIComponent(callbackUrl)}`,
    );
    unmount();

    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ redirectTo: 'https://chatgpt.com/cb?code=pr_ac_1&state=st_99' }),
    });

    render(
      <OAuthAuthorizeClient
        view={consentView}
        signedInUser={{ email: 'alice@example.com', name: 'Alice' }}
        currentCallbackUrl={callbackUrl}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /authorize chatgpt dots/i }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/oauth/authorize',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"clientId":"pr_cli_dots"'),
        }),
      );
    });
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

  it('copies the active client onboarding prompt or command on click with zero network calls', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(<AgentOnboardingCard showAuthActions />);

    expect(screen.getByRole('tab', { name: /copy prompt/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: /copy agent prompt/i }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(AGENT_ONBOARDING_PROMPT);
      expect(screen.getByRole('button', { name: /^copied$/i })).toBeInTheDocument();
    });

    // Switch to Claude Code tab and copy its command
    fireEvent.click(screen.getByRole('tab', { name: /claude code/i }));
    const claudeBtn = screen.getByRole('button', { name: /copy claude code command/i });
    fireEvent.click(claudeBtn);

    await waitFor(() => {
      expect(writeText).toHaveBeenLastCalledWith(CLAUDE_CODE_SETUP_SNIPPET);
    });

    expect(screen.getByRole('link', { name: /^sign in$/i })).toHaveAttribute(
      'href',
      '/auth/signin',
    );
    expect(screen.getByRole('link', { name: /create web account/i })).toHaveAttribute(
      'href',
      '/auth/signup',
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('renders full PublicLanding SSR content, interactive workspace preview, 14 tools, and Agent .md mode', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(
      <>
        <Navbar />
        <PublicLanding />
      </>,
    );

    // Direct display H1 + core setup copy
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /your ai remembers every credit card perk/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/45 cards/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/166 statement credits/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/34 usage guides/i).length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByText(/persistent benefit memory and context/i),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/muse/i).length).toBeGreaterThanOrEqual(1);

    // All 14 canonical MCP tools rendered directly in initial HTML
    const toolTable = screen.getByRole('table');
    for (const toolName of PERKS_TOOL_NAMES) {
      expect(within(toolTable).getByText(toolName)).toBeInTheDocument();
    }

    // Filter tool table to Read (4)
    fireEvent.click(screen.getByRole('button', { name: /read \(4\)/i }));
    expect(within(toolTable).getByText('list_catalog')).toBeInTheDocument();
    expect(within(toolTable).queryByText('add_cards')).not.toBeInTheDocument();

    // Filter static catalog lookup without any network call
    const catalogSearch = screen.getByRole('searchbox', { name: /search static card catalog/i });
    fireEvent.change(catalogSearch, { target: { value: 'Venture X' } });
    expect(screen.getByText(/capital one venture x/i)).toBeInTheDocument();

    // Interactive workspace preview scenarios with synthetic disclosure
    expect(screen.getByText(/example wallet · synthetic/i)).toBeInTheDocument();
    expect(screen.getByText(/compensatingAuditId/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /set up wallet/i }));
    expect(screen.getByText('$2,135 to go')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /match statement/i }));
    expect(screen.getByText(/hilton aspire resort credit/i)).toBeInTheDocument();

    // Local vs. Web comparison & zero-bank-login commitment
    expect(screen.getByRole('heading', { name: /perks reminder local/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /perks reminder web/i })).toBeInTheDocument();
    expect(screen.getByText(/zero bank logins, ever/i)).toBeInTheDocument();
    expect(screen.getByText(/browser-approved sign-in or sign-up/i)).toBeInTheDocument();

    // Switch Human | Agent .md mode from the single-row Navbar to inspect raw onboarding.md
    fireEvent.click(screen.getByRole('button', { name: /agent\s*\.md/i }));
    expect(
      screen.getByRole('heading', { level: 1, name: /onboarding\.md/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/# Perks Reminder — Agent Onboarding Runbook/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /copy markdown/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        expect.stringContaining('Perks Reminder — Agent Onboarding Runbook'),
      );
    });

    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('registers read-only search_perks_catalog on document.modelContext when supported and stays safe no-op otherwise', () => {
    // 1. Safe no-op when unsupported
    const { unmount: unmountUnsupported } = render(<WebMcpCatalogBridge />);
    unmountUnsupported();

    // 2. Registers tool when document.modelContext is available
    const unregisterTool = jest.fn();
    let registeredTool:
      | {
          name: string;
          annotations?: { readOnlyHint?: boolean };
          execute: (args?: { query?: string }) => { totalMatches: number; cards: Array<{ name: string }> };
        }
      | undefined;

    const registerTool = jest.fn((tool) => {
      registeredTool = tool;
    });

    Object.defineProperty(document, 'modelContext', {
      value: { registerTool, unregisterTool },
      configurable: true,
    });

    try {
      const { unmount } = render(<WebMcpCatalogBridge />);
      expect(registerTool).toHaveBeenCalledTimes(1);
      expect(registeredTool?.name).toBe('search_perks_catalog');
      expect(registeredTool?.annotations?.readOnlyHint).toBe(true);

      const result = registeredTool?.execute({ query: 'Venture X' });
      expect(result?.totalMatches).toBeGreaterThanOrEqual(1);
      expect(result?.cards.some((card) => card.name.includes('Venture X'))).toBe(true);

      unmount();
      expect(unregisterTool).toHaveBeenCalledWith('search_perks_catalog');
    } finally {
      delete (document as Document & { modelContext?: unknown }).modelContext;
    }
  });
});
