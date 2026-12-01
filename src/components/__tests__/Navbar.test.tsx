// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
/**
 * Navbar tests
 */

import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Navbar from '../Navbar';
import { useSession } from 'next-auth/react';

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
}));

jest.mock('@/components/ui/ThemeToggle', () => ({
  __esModule: true,
  default: () => <button type="button">Theme</button>,
}));

const mockUseSession = jest.mocked(useSession);

describe('Navbar', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows an Account link for signed-in users without legacy plan badges', () => {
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

    expect(screen.getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/settings');
    expect(screen.queryByText('Beta Pro')).not.toBeInTheDocument();
    expect(screen.queryByText('Pro')).not.toBeInTheDocument();
  });

  it('hides the Account link for signed-out users', () => {
    mockUseSession.mockReturnValue({
      data: null,
      status: 'unauthenticated',
      update: jest.fn(),
    });

    render(<Navbar />);

    expect(screen.queryByRole('link', { name: 'Account' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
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
});
