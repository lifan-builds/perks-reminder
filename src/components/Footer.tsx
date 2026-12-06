// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import Link from 'next/link';

const AGENT_SURFACE_LINKS = [
  { label: '/onboarding.md', href: '/onboarding.md' },
  { label: '/llms.txt', href: '/llms.txt' },
  { label: '/catalog.json', href: '/catalog.json' },
  { label: '/openapi.json', href: '/openapi.json' },
  { label: '/.well-known/mcp/server-card.json', href: '/.well-known/mcp/server-card.json' },
] as const;

function FooterMark() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 26 26"
      fill="none"
      aria-hidden="true"
      className="h-5 w-5 shrink-0"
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

const Footer = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer
      className="border-t border-border bg-background"
      role="contentinfo"
      aria-label="Site footer"
    >
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-10 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-sm">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-foreground transition-opacity hover:opacity-80"
            >
              <FooterMark />
              <span className="text-sm font-semibold tracking-[-0.015em]">
                Perks Reminder
              </span>
            </Link>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Free, open-source credit card perks memory for your AI assistant and household—no
              bank logins required.
            </p>
          </div>

          <div className="flex flex-col gap-8 sm:flex-row sm:gap-16">
            <nav aria-label="Agent endpoints">
              <p className="text-xs font-semibold text-foreground">For AI agents</p>
              <ul className="mt-3 space-y-2">
                {AGENT_SURFACE_LINKS.map((item) => (
                  <li key={item.href}>
                    <a
                      href={item.href}
                      className="font-mono text-xs text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <nav aria-label="Project and legal">
              <p className="text-xs font-semibold text-foreground">Project</p>
              <ul className="mt-3 space-y-2 text-sm">
                <li>
                  <a
                    href="https://github.com/lifan-builds/perks-reminder"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-muted-foreground transition-colors hover:text-foreground"
                  >
                    GitHub
                  </a>
                </li>
                <li>
                  <Link
                    href="/privacy"
                    className="text-muted-foreground transition-colors hover:text-foreground"
                  >
                    Privacy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/terms"
                    className="text-muted-foreground transition-colors hover:text-foreground"
                  >
                    Terms
                  </Link>
                </li>
              </ul>
            </nav>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            Based on Perks Reminder by lifan-builds (
            <a
              href="https://github.com/lifan-builds/perks-reminder"
              target="_blank"
              rel="noopener noreferrer"
              className="text-foreground underline decoration-border transition-colors hover:decoration-foreground"
            >
              https://github.com/lifan-builds/perks-reminder
            </a>
            )
          </p>
          <p className="tabular-nums">
            &copy; {currentYear} lifan-builds and contributors · Apache-2.0 Local · AGPL-3.0-only Web
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
