// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useState } from 'react';
import { Bars3Icon, XMarkIcon } from '@heroicons/react/24/outline';
import ThemeToggle from '@/components/ui/ThemeToggle';
import { useLandingViewMode } from '@/lib/landing-view-mode';
import { cn } from '@/lib/utils';

interface NavItem {
  name: string;
  href: string;
}

const SIGNED_OUT_NAV: NavItem[] = [
  { name: 'Setup', href: '/#setup' },
  { name: 'Supported cards', href: '/#catalog' },
  { name: 'Local & Web', href: '/#modes' },
];

const SIGNED_IN_NAV: NavItem[] = [
  { name: 'Benefits', href: '/benefits' },
  { name: 'Cards', href: '/cards' },
  { name: 'Agents', href: '/settings/agents' },
  { name: 'Settings', href: '/settings' },
];

function isNavItemActive(pathname: string, href: string): boolean {
  if (href.startsWith('/#')) return false;
  if (href === '/settings') {
    return (
      pathname === '/settings' ||
      (pathname.startsWith('/settings/') && !pathname.startsWith('/settings/agents'))
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function BrandMark() {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 26 26"
      fill="none"
      aria-hidden="true"
      className="h-6 w-6 shrink-0"
    >
      <rect width="26" height="26" rx="7" className="fill-primary" />
      <rect
        x="5.5"
        y="7.5"
        width="15"
        height="11"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="1.6"
        className="text-primary-foreground"
      />
      <path
        d="M5.5 11.25H20.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeOpacity="0.45"
        className="text-primary-foreground"
      />
      <path
        d="M14.2 14.9L15.6 16.2L18.1 13.7"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-primary-foreground"
      />
    </svg>
  );
}

const Navbar = () => {
  const pathname = usePathname() || '/';
  const { data: session, status } = useSession();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [landingViewMode, setLandingViewMode] = useLandingViewMode();

  const isSignedInView = Boolean(session) || status === 'loading';
  const navigation = isSignedInView ? SIGNED_IN_NAV : SIGNED_OUT_NAV;
  const showLandingModeToggle = !isSignedInView && (pathname === '/' || pathname === '/landing');
  const signOutCallbackUrl = '/';

  const handleReturnToHumanLanding = () => {
    setIsMobileMenuOpen(false);
    if (showLandingModeToggle && landingViewMode !== 'human') {
      setLandingViewMode('human');
    }
  };

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    setIsMobileMenuOpen(false);
    try {
      const response = await fetch('/api/force-signout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callbackUrl: signOutCallbackUrl }),
      });
      const data = response.ok
        ? ((await response.json().catch(() => null)) as {
            callbackUrl?: string;
            nextStep?: string | null;
          } | null)
        : null;
      if (data?.nextStep === 'domain') {
        await fetch('/api/force-signout', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ callbackUrl: signOutCallbackUrl, step: 'domain' }),
        });
      }
      window.location.assign(data?.callbackUrl || signOutCallbackUrl);
    } catch {
      window.location.assign(signOutCallbackUrl);
    }
  };

  return (
    <header
      role="banner"
      className="sticky top-0 z-40 border-b border-border/80 bg-background/90 backdrop-blur-md"
    >
      <nav role="navigation" aria-label="Main navigation">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-6">
              <Link
                href="/"
                onClick={handleReturnToHumanLanding}
                className="flex min-w-0 items-center gap-2.5 text-foreground transition-opacity hover:opacity-80"
              >
                <BrandMark />
                <span className="truncate text-[0.95rem] font-semibold tracking-[-0.015em]">
                  Perks Reminder
                </span>
              </Link>

              <div className="hidden lg:flex lg:items-center lg:gap-1">
                {navigation.map((item) => {
                  const isActive = isNavItemActive(pathname, item.href);
                  return (
                    <Link
                      key={item.name}
                      href={item.href}
                      aria-current={isActive ? 'page' : undefined}
                      className={cn(
                        'inline-flex items-center rounded-lg px-3 py-1.5 text-sm transition-colors',
                        isActive
                          ? 'bg-secondary font-medium text-foreground'
                          : 'font-normal text-muted-foreground hover:bg-secondary/70 hover:text-foreground',
                      )}
                      onClick={handleReturnToHumanLanding}
                    >
                      {item.name}
                    </Link>
                  );
                })}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {showLandingModeToggle && (
                <div
                  role="group"
                  aria-label="Page representation mode"
                  className="inline-flex h-8 items-center rounded-lg bg-secondary p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={landingViewMode === 'human'}
                    onClick={() => setLandingViewMode('human')}
                    className={cn(
                      'inline-flex h-full cursor-pointer items-center rounded-[6px] px-2.5 text-xs font-medium transition-colors',
                      landingViewMode === 'human'
                        ? 'bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    Human
                  </button>
                  <button
                    type="button"
                    aria-pressed={landingViewMode === 'agent'}
                    onClick={() => setLandingViewMode('agent')}
                    className={cn(
                      'inline-flex h-full cursor-pointer items-center rounded-[6px] px-2.5 text-xs font-medium transition-colors',
                      landingViewMode === 'agent'
                        ? 'bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <span>
                      <span className="sr-only sm:not-sr-only">Agent&nbsp;</span>.md
                    </span>
                  </button>
                </div>
              )}

              <div className="hidden lg:block">
                <ThemeToggle />
              </div>

              <div className="hidden lg:flex lg:items-center lg:gap-2">
                {isSignedInView ? (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    disabled={isSigningOut || status === 'loading'}
                    className="btn-secondary h-8.5 cursor-pointer px-3 py-0 text-sm"
                  >
                    Sign out
                  </button>
                ) : (
                  <>
                    <Link
                      href="/auth/signin"
                      className="inline-flex h-8.5 items-center rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                    >
                      Sign in
                    </Link>
                    <Link
                      href="/#setup"
                      onClick={handleReturnToHumanLanding}
                      className="btn-primary h-8.5 px-3.5 py-0 text-sm"
                    >
                      Get started
                    </Link>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1 lg:hidden">
                <ThemeToggle />
                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                  aria-expanded={isMobileMenuOpen}
                  aria-controls="mobile-menu"
                >
                  <span className="sr-only">Open main menu</span>
                  {isMobileMenuOpen ? (
                    <XMarkIcon className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Bars3Icon className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {isMobileMenuOpen && (
          <div
            className="border-t border-border bg-background lg:hidden"
            id="mobile-menu"
            role="menu"
            aria-label="Mobile navigation menu"
          >
            <div className="space-y-1 px-4 py-3">
              {navigation.map((item) => {
                const isActive = isNavItemActive(pathname, item.href);
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={cn(
                      'flex items-center rounded-lg px-3 py-2 text-sm transition-colors',
                      isActive
                        ? 'bg-secondary font-medium text-foreground'
                        : 'text-muted-foreground hover:bg-secondary/70 hover:text-foreground',
                    )}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={handleReturnToHumanLanding}
                    role="menuitem"
                  >
                    {item.name}
                  </Link>
                );
              })}
            </div>

            <div className="flex flex-col gap-2 border-t border-border px-4 py-3">
              {isSignedInView ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={isSigningOut || status === 'loading'}
                  className="btn-secondary w-full cursor-pointer py-2 text-center text-sm"
                >
                  Sign out
                </button>
              ) : (
                <>
                  <Link
                    href="/auth/signin"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="btn-secondary w-full py-2 text-center text-sm"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/#setup"
                    onClick={handleReturnToHumanLanding}
                    className="btn-primary w-full py-2 text-center text-sm"
                  >
                    Get started
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </nav>
    </header>
  );
};

export default Navbar;
