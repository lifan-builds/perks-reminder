// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Navbar from '../Navbar';
import { useSession } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import { setLandingViewMode } from '@/lib/landing-view-mode';

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
}));

jest.mock('next/navigation', () => ({
  usePathname: jest.fn(() => '/'),
}));

jest.mock('@/components/ui/ThemeToggle', () => ({
  __esModule: true,
  default: () => <button type="button">Theme</button>,
}));

const mockUseSession = jest.mocked(useSession);
const mockUsePathname = jest.mocked(usePathname);

describe('Navbar', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUsePathname.mockReturnValue('/');
    setLandingViewMode('human', { syncUrl: false });
    window.history.replaceState(null, '', '/');
  });

  it('shows agent-first navigation, Human | Agent .md toggle on /, and hides dead signed-in links when signed out', () => {
    mockUseSession.mockReturnValue({
      data: null,
      status: 'unauthenticated',
      update: jest.fn(),
    });

    render(<Navbar />);

    expect(screen.getByRole('link', { name: 'Perks Reminder' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Setup' })).toHaveAttribute('href', '/#setup');
    expect(screen.getByRole('link', { name: 'Supported cards' })).toHaveAttribute('href', '/#catalog');
    expect(screen.getByRole('link', { name: 'Local & Web' })).toHaveAttribute('href', '/#modes');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/auth/signin');
    expect(screen.getByRole('link', { name: 'Get started' })).toHaveAttribute('href', '/#setup');

    const humanBtn = screen.getByRole('button', { name: 'Human' });
    const agentBtn = screen.getByRole('button', { name: /agent\s*\.md/i });
    expect(humanBtn).toHaveAttribute('aria-pressed', 'true');
    expect(agentBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(agentBtn);
    expect(agentBtn).toHaveAttribute('aria-pressed', 'true');
    expect(humanBtn).toHaveAttribute('aria-pressed', 'false');

    expect(screen.queryByRole('link', { name: 'Benefits' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Cards' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Agents' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
  });

  it('hides Human | Agent .md toggle on non-landing signed-out routes', () => {
    mockUsePathname.mockReturnValue('/privacy');
    mockUseSession.mockReturnValue({
      data: null,
      status: 'unauthenticated',
      update: jest.fn(),
    });

    render(<Navbar />);

    expect(screen.queryByRole('group', { name: 'Page representation mode' })).not.toBeInTheDocument();
  });

  it('shows Operate links for signed-in users without legacy plan badges', () => {
    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: 'user-1',
          name: 'Test User',
          email: 'test@example.com',
          subscriptionTier: 'PRO',
          isBetaUser: true,
        },
        expires: '2026-12-31',
      },
      status: 'authenticated',
      update: jest.fn(),
    });

    render(<Navbar />);

    expect(screen.getByRole('link', { name: 'Benefits' })).toHaveAttribute('href', '/benefits');
    expect(screen.getByRole('link', { name: 'Cards' })).toHaveAttribute('href', '/cards');
    expect(screen.getByRole('link', { name: 'Agents' })).toHaveAttribute('href', '/settings/agents');
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();

    expect(screen.queryByRole('group', { name: 'Page representation mode' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '14 Tools' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '/onboarding.md' })).not.toBeInTheDocument();
    expect(screen.queryByText('Beta Pro')).not.toBeInTheDocument();
    expect(screen.queryByText('Pro')).not.toBeInTheDocument();
  });

  it('marks Agents active on /settings/agents without marking Settings active', () => {
    mockUsePathname.mockReturnValue('/settings/agents');
    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: 'user-1',
          name: 'Test User',
          email: 'test@example.com',
          subscriptionTier: 'FREE',
        },
        expires: '2026-12-31',
      },
      status: 'authenticated',
      update: jest.fn(),
    });

    render(<Navbar />);

    expect(screen.getByRole('link', { name: 'Agents' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Settings' })).not.toHaveAttribute('aria-current');
  });

  it('marks Settings active on nested settings routes other than /settings/agents', () => {
    mockUsePathname.mockReturnValue('/settings/notifications');
    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: 'user-1',
          name: 'Test User',
          email: 'test@example.com',
          subscriptionTier: 'FREE',
        },
        expires: '2026-12-31',
      },
      status: 'authenticated',
      update: jest.fn(),
    });

    render(<Navbar />);

    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Agents' })).not.toHaveAttribute('aria-current');
  });

  it('toggles the mobile menu with the active auth state links', () => {
    mockUseSession.mockReturnValue({
      data: null,
      status: 'unauthenticated',
      update: jest.fn(),
    });

    render(<Navbar />);

    const menuButton = screen.getByRole('button', { name: 'Open main menu' });
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(menuButton);
    expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    const mobileMenu = screen.getByRole('menu', { name: 'Mobile navigation menu' });
    expect(mobileMenu).toBeInTheDocument();
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Setup',
      'Supported cards',
      'Local & Web',
    ]);
  });

  it('signs out via POST to /api/force-signout (including domain step) instead of a GET link', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, callbackUrl: 'http://localhost/', nextStep: 'domain' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, callbackUrl: 'http://localhost/', nextStep: null }),
      });
    const originalFetch = global.fetch;
    global.fetch = fetchMock as unknown as typeof fetch;

    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: 'user-1',
          name: 'Test User',
          email: 'test@example.com',
          subscriptionTier: 'FREE',
        },
        expires: '2026-12-31',
      },
      status: 'authenticated',
      update: jest.fn(),
    });

    try {
      render(<Navbar />);

      expect(screen.queryByRole('link', { name: 'Sign out' })).not.toBeInTheDocument();
      const signOutButton = screen.getByRole('button', { name: 'Sign out' });
      fireEvent.click(signOutButton);

      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      expect(fetchMock).toHaveBeenNthCalledWith(
        1,
        '/api/force-signout',
        expect.objectContaining({
          method: 'POST',
          credentials: 'same-origin',
          body: JSON.stringify({ callbackUrl: '/' }),
        })
      );
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        '/api/force-signout',
        expect.objectContaining({
          method: 'POST',
          credentials: 'same-origin',
          body: JSON.stringify({ callbackUrl: '/', step: 'domain' }),
        })
      );
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('keeps signed-in navigation without flashing Sign in while session is loading', () => {
    mockUsePathname.mockReturnValue('/settings');
    mockUseSession.mockReturnValue({
      data: null,
      status: 'loading',
      update: jest.fn(),
    });

    render(<Navbar />);

    expect(screen.getByRole('link', { name: 'Benefits' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Get started' })).not.toBeInTheDocument();
  });

  it('returns to Human landing mode when clicking desktop Get started from Agent .md mode', () => {
    mockUsePathname.mockReturnValue('/');
    mockUseSession.mockReturnValue({
      data: null,
      status: 'unauthenticated',
      update: jest.fn(),
    });

    render(<Navbar />);

    fireEvent.click(screen.getByRole('button', { name: /agent\s*\.md/i }));
    expect(screen.getByRole('button', { name: /agent\s*\.md/i })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('link', { name: 'Get started' }));
    expect(screen.getByRole('button', { name: 'Human' })).toHaveAttribute('aria-pressed', 'true');
  });
});
