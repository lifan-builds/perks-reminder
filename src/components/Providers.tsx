// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import { useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { getSession, SessionContext, SessionProvider } from 'next-auth/react';
import { ThemeProvider } from 'next-themes';
import { Session } from 'next-auth';
import { SESSION_HINT_COOKIE } from '@/lib/session-cookie';

interface ProvidersProps {
  children: React.ReactNode;
  session?: Session | null;
}

function hasClientSessionHint(): boolean {
  if (typeof document === 'undefined') return false;
  return document.cookie.split('; ').some((entry) => entry === `${SESSION_HINT_COOKIE}=1`);
}

function clearClientSessionHint(): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${SESSION_HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

function isProtectedAppRoute(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname === '/benefits' ||
    pathname.startsWith('/benefits/') ||
    pathname === '/cards' ||
    pathname.startsWith('/cards/') ||
    pathname === '/settings' ||
    pathname.startsWith('/settings/')
  );
}

const emptySubscribe = () => () => {};

function SessionHintSync({
  children,
  initialSession,
}: {
  children: React.ReactNode;
  initialSession?: Session | null;
}) {
  const pathname = usePathname();
  const baseContext = useContext(SessionContext);
  const [hydratedSession, setHydratedSession] = useState<Session | null>(null);
  const [sessionResolved, setSessionResolved] = useState(false);
  const protectedRoute = isProtectedAppRoute(pathname);
  const clientSessionHint = useSyncExternalStore(
    emptySubscribe,
    hasClientSessionHint,
    () => false,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.pathname === '/' && url.searchParams.has('signed_in')) {
      url.searchParams.delete('signed_in');
      const cleanUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(null, '', cleanUrl || '/');
      void fetch('/', { cache: 'reload', credentials: 'same-origin' }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (initialSession !== undefined || hydratedSession) return;
    const hasHint = hasClientSessionHint();
    if (!hasHint && !protectedRoute) return;

    let cancelled = false;
    getSession({ broadcast: false })
      .then((loaded) => {
        if (cancelled) return;
        if (loaded) {
          setHydratedSession(loaded);
          setSessionResolved(true);
        } else {
          setSessionResolved(true);
          if (hasHint) {
            // Stale or revoked session hint — clear the hint and zombie cookie
            // so subsequent visits do not get stranded in a half-signed-in state.
            clearClientSessionHint();
            fetch('/api/force-signout', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ callbackUrl: pathname || '/' }),
            }).catch(() => {});
          }
        }
      })
      .catch(() => {
        if (cancelled) return;
        setSessionResolved(true);
      });
    return () => {
      cancelled = true;
    };
  }, [initialSession, hydratedSession, pathname, protectedRoute]);

  if (SessionContext && baseContext) {
    const showLoading =
      initialSession === undefined &&
      !hydratedSession &&
      !sessionResolved &&
      (protectedRoute || clientSessionHint);
    const contextValue = hydratedSession
      ? {
          data: hydratedSession,
          status: 'authenticated' as const,
          update: baseContext.update,
        }
      : showLoading
        ? {
            data: null,
            status: 'loading' as const,
            update: baseContext.update,
          }
        : baseContext;
    return (
      <SessionContext.Provider value={contextValue}>
        {children}
      </SessionContext.Provider>
    );
  }

  return <>{children}</>;
}

export default function Providers({ children, session }: ProvidersProps) {
  return (
    <SessionProvider session={session ?? null} refetchOnWindowFocus={false}>
      <SessionHintSync initialSession={session}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          {children}
        </ThemeProvider>
      </SessionHintSync>
    </SessionProvider>
  );
}
