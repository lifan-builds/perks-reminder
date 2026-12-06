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
  staticFile?: boolean;
}

const SIGNED_OUT_NAV: NavItem[] = [
  { name: '14 Tools', href: '/#tools' },
  { name: 'Local & Web', href: '/#modes' },
  { name: '/onboarding.md', href: '/onboarding.md', staticFile: true },
];

const SIGNED_IN_NAV: NavItem[] = [
  { name: 'Benefits', href: '/benefits' },
  { name: 'Cards', href: '/cards' },
  { name: 'Agents', href: '/settings/agents' },
  { name: 'Settings', href: '/settings' },
];

function isNavItemActive(pathname: string, href: string): boolean {
  if (href.startsWith('/#') || href.endsWith('.md')) return false;
  if (href === '/settings') {
    return (
      pathname === '/settings' ||
      (pathname.startsWith('/settings/') && !pathname.startsWith('/settings/agents'))
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function TensegrityMark() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="h-6 w-6 shrink-0 text-foreground"
    >
      <path
        d="M5 11V20M19 4V13M5 11L19 13"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
        strokeOpacity="0.35"
      />
      <path
        d="M5 11L19 4M5 20L19 13"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
      />
      <circle cx="12" cy="12" r="2.2" fill="var(--stamp)" />
    </svg>
  );
}

const Navbar = () => {
  const pathname = usePathname() || '/';
  const { data: session } = useSession();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [landingViewMode, setLandingViewMode] = useLandingViewMode();

  const navigation = session ? SIGNED_IN_NAV : SIGNED_OUT_NAV;
  const showLandingModeToggle = !session && (pathname === '/' || pathname === '/landing');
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
    <header role="banner" className="sticky top-0 z-40 border-b border-border bg-background">
      <nav role="navigation" aria-label="Main navigation">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-14 items-center justify-between gap-2 sm:gap-4">
            <div className="flex min-w-0 items-center gap-4 lg:gap-6">
              <Link
                href="/"
                onClick={handleReturnToHumanLanding}
                className="flex min-w-0 items-center gap-2 text-foreground transition-opacity hover:opacity-85 sm:gap-2.5"
              >
                <TensegrityMark />
                <span className="font-display truncate text-[0.9375rem] font-semibold tracking-tight sm:text-[1.02rem]">
                  Perks Reminder
                </span>
              </Link>

              <div className="hidden h-5 w-px bg-hairline lg:block" aria-hidden="true" />

              <div className="hidden lg:flex lg:items-center lg:gap-1">
                {navigation.map((item) => {
                  const isActive = isNavItemActive(pathname, item.href);
                  const linkClass = cn(
                    'inline-flex items-center gap-2 px-3 py-1.5 text-sm transition-colors',
                    item.staticFile && 'font-mono text-[0.8125rem]',
                    isActive
                      ? 'font-semibold text-foreground'
                      : 'font-medium text-muted-foreground hover:text-foreground'
                  );

                  if (item.staticFile) {
                    return (
                      <a
                        key={item.name}
                        href={item.href}
                        className={linkClass}
                        onClick={() => setIsMobileMenuOpen(false)}
                      >
                        {item.name}
                      </a>
                    );
                  }

                  return (
                    <Link
                      key={item.name}
                      href={item.href}
                      aria-current={isActive ? 'page' : undefined}
                      className={linkClass}
                      onClick={handleReturnToHumanLanding}
                    >
                      {isActive && (
                        <span className="tensegrity-node tensegrity-node-active" aria-hidden="true" />
                      )}
                      {item.name}
                    </Link>
                  );
                })}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
              {showLandingModeToggle && (
                <div
                  role="group"
                  aria-label="Page representation mode"
                  className="inline-flex h-9 items-center rounded-[2px] border border-border bg-card p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={landingViewMode === 'human'}
                    onClick={() => setLandingViewMode('human')}
                    className={cn(
                      'inline-flex h-full cursor-pointer items-center gap-1.5 rounded-[1px] px-2 text-[0.72rem] font-semibold transition-colors sm:px-2.5 sm:text-xs',
                      landingViewMode === 'human'
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <span
                      className={cn(
                        'tensegrity-node hidden sm:inline-block',
                        landingViewMode === 'human' && 'tensegrity-node-active',
                      )}
                      aria-hidden="true"
                    />
                    <span>Human</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={landingViewMode === 'agent'}
                    onClick={() => setLandingViewMode('agent')}
                    className={cn(
                      'inline-flex h-full cursor-pointer items-center gap-1.5 rounded-[1px] px-2 font-mono text-[0.72rem] font-semibold transition-colors sm:px-2.5 sm:text-xs',
                      landingViewMode === 'agent'
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <span
                      className={cn(
                        'tensegrity-node hidden sm:inline-block',
                        landingViewMode === 'agent' && 'tensegrity-node-active',
                      )}
                      aria-hidden="true"
                    />
                    <span>
                      <span className="sr-only sm:not-sr-only">Agent&nbsp;</span>.md
                    </span>
                  </button>
                </div>
              )}

              <div className="hidden lg:block">
                <ThemeToggle />
              </div>

              <div className="hidden lg:flex lg:items-center">
                {session ? (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    disabled={isSigningOut}
                    className="tensegrity-btn-secondary h-9 px-3.5 py-0 text-sm font-medium"
                  >
                    Sign out
                  </button>
                ) : (
                  <Link
                    href="/auth/signin"
                    className="tensegrity-btn-secondary h-9 px-3.5 py-0 text-sm font-medium"
                  >
                    Sign in
                  </Link>
                )}
              </div>

              <div className="flex items-center gap-1.5 lg:hidden">
                <ThemeToggle />
                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-[2px] border border-border bg-card text-muted-foreground transition-colors hover:border-foreground/60 hover:text-foreground"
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
            className="border-t border-border bg-card lg:hidden"
            id="mobile-menu"
            role="menu"
            aria-label="Mobile navigation menu"
          >
            <div className="divide-y divide-hairline px-4 py-2">
              {navigation.map((item) => {
                const isActive = isNavItemActive(pathname, item.href);
                const mobileClass = cn(
                  'flex items-center gap-2 py-2.5 text-sm transition-colors',
                  item.staticFile && 'font-mono text-[0.8125rem]',
                  isActive
                    ? 'font-semibold text-foreground'
                    : 'font-medium text-muted-foreground hover:text-foreground'
                );

                if (item.staticFile) {
                  return (
                    <a
                      key={item.name}
                      href={item.href}
                      className={mobileClass}
                      onClick={() => setIsMobileMenuOpen(false)}
                      role="menuitem"
                    >
                      {item.name}
                    </a>
                  );
                }

                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={mobileClass}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={handleReturnToHumanLanding}
                    role="menuitem"
                  >
                    {isActive && (
                      <span className="tensegrity-node tensegrity-node-active" aria-hidden="true" />
                    )}
                    {item.name}
                  </Link>
                );
              })}
            </div>

            <div className="border-t border-border px-4 py-3">
              {session ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={isSigningOut}
                  className="tensegrity-btn-secondary w-full py-2 text-center text-sm font-medium"
                >
                  Sign out
                </button>
              ) : (
                <Link
                  href="/auth/signin"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="tensegrity-btn-secondary w-full py-2 text-center text-sm font-medium"
                >
                  Sign in
                </Link>
              )}
            </div>
          </div>
        )}
      </nav>
    </header>
  );
};

export default Navbar;
