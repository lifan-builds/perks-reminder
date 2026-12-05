// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useState, useMemo } from 'react';
import { Bars3Icon, XMarkIcon } from '@heroicons/react/24/outline';
import ThemeToggle from '@/components/ui/ThemeToggle';
import { cn } from '@/lib/utils';

interface NavItem {
  name: string;
  href: string;
  authRequired?: boolean;
}

const mainNavigation: NavItem[] = [
  { name: 'Dashboard', href: '/' },
  { name: 'Cards', href: '/cards' },
  { name: 'Benefits', href: '/benefits' },
  { name: 'Notifications', href: '/settings/notifications', authRequired: true },
  { name: 'Account', href: '/settings', authRequired: true },
];

function isNavItemActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  if (href === '/settings') return pathname === '/settings' || pathname === '/settings/data' || pathname === '/settings/benefit-tracking';
  return pathname === href || pathname.startsWith(`${href}/`);
}

const Navbar = () => {
  const pathname = usePathname();
  const { data: session } = useSession();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const navigation = useMemo(() => {
    return mainNavigation.filter((item) => {
      if (item.authRequired && !session) return false;
      return true;
    });
  }, [session]);

  const signOutCallbackUrl = '/';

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
    <header role="banner" className="sticky top-0 z-40 border-b border-border/80 bg-background/85 backdrop-blur-md">
      <nav role="navigation" aria-label="Main navigation">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-15 items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-6">
              <Link href="/" className="flex min-w-0 items-center gap-2.5 text-sm font-semibold tracking-tight text-foreground">
                <Image
                  src="/favicon.png"
                  alt="Perks Reminder Logo"
                  width={28}
                  height={28}
                  unoptimized
                  className="rounded-lg"
                />
                <span className="truncate text-[0.95rem] font-semibold">Perks Reminder</span>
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
                        'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-accent text-foreground font-semibold'
                          : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
                      )}
                      onClick={() => setIsMobileMenuOpen(false)}
                    >
                      {item.name}
                    </Link>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="hidden lg:block">
                <ThemeToggle />
              </div>

              <div className="hidden lg:flex lg:items-center">
                {session ? (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    disabled={isSigningOut}
                    className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                  >
                    Sign out
                  </button>
                ) : (
                  <Link
                    href="/auth/signin"
                    className="rounded-lg bg-primary px-3.5 py-1.5 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
                  >
                    Sign in
                  </Link>
                )}
              </div>

              <div className="flex items-center lg:hidden">
                <ThemeToggle />
                <button
                  onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                  className="ml-1.5 inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring/30"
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
          <div className="border-t border-border bg-background lg:hidden" id="mobile-menu" role="menu" aria-label="Mobile navigation menu">
            <div className="space-y-1 px-4 py-3">
              {navigation.map((item) => {
                const isActive = isNavItemActive(pathname, item.href);
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={cn(
                      'flex items-center gap-2 rounded-lg px-3 py-2.5 text-base font-medium transition-colors',
                      isActive
                        ? 'bg-accent text-foreground font-semibold'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    )}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => setIsMobileMenuOpen(false)}
                    role="menuitem"
                  >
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
                  className="block w-full rounded-lg border border-border bg-card px-3 py-2.5 text-center text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                >
                  Sign out
                </button>
              ) : (
                <Link
                  href="/auth/signin"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="block w-full rounded-lg bg-primary px-3 py-2.5 text-center text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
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
