// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import Link from 'next/link';

const AGENT_SURFACE_LINKS = [
  { label: '/onboarding.md', href: '/onboarding.md' },
  { label: '/llms.txt', href: '/llms.txt' },
  { label: '/catalog.json', href: '/catalog.json' },
  { label: '/.well-known/mcp/server-card.json', href: '/.well-known/mcp/server-card.json' },
] as const;

function FooterMark() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="h-5 w-5 shrink-0 text-foreground"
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

const Footer = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer
      className="border-t border-border bg-background"
      role="contentinfo"
      aria-label="Site footer"
    >
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-sm">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-foreground transition-opacity hover:opacity-85"
            >
              <FooterMark />
              <span className="font-display text-sm font-semibold tracking-tight">
                Perks Reminder
              </span>
            </Link>
            <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
              Open-source credit card perks ledger for AI agents and humans. No bank logins required.
            </p>
          </div>

          <div className="flex flex-col gap-5 sm:flex-row sm:gap-12">
            <nav aria-label="Agent endpoints">
              <p className="text-xs font-semibold uppercase tracking-wider text-foreground">
                Agent surfaces
              </p>
              <ul className="mt-2.5 space-y-1.5">
                {AGENT_SURFACE_LINKS.map((item) => (
                  <li key={item.href}>
                    <a
                      href={item.href}
                      className="font-mono text-xs text-muted-foreground transition-colors hover:text-foreground hover:underline hover:decoration-stamp"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <nav aria-label="Project and legal">
              <p className="text-xs font-semibold uppercase tracking-wider text-foreground">
                Project
              </p>
              <ul className="mt-2.5 space-y-1.5 text-sm">
                <li>
                  <a
                    href="https://github.com/lifan-builds/perks-reminder"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-muted-foreground transition-colors hover:text-foreground hover:underline hover:decoration-stamp"
                  >
                    GitHub
                  </a>
                </li>
                <li>
                  <Link
                    href="/privacy"
                    className="text-muted-foreground transition-colors hover:text-foreground hover:underline hover:decoration-stamp"
                  >
                    Privacy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/terms"
                    className="text-muted-foreground transition-colors hover:text-foreground hover:underline hover:decoration-stamp"
                  >
                    Terms
                  </Link>
                </li>
              </ul>
            </nav>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-hairline pt-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            Based on Perks Reminder by lifan-builds (
            <a
              href="https://github.com/lifan-builds/perks-reminder"
              target="_blank"
              rel="noopener noreferrer"
              className="text-foreground underline decoration-border transition-colors hover:decoration-stamp"
            >
              https://github.com/lifan-builds/perks-reminder
            </a>
            )
          </p>
          <p className="tabular-nums">
            &copy; {currentYear} lifan-builds and contributors · Apache-2.0 Local / AGPL-3.0-only Web
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
