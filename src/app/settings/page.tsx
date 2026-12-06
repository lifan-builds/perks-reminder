// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Metadata } from 'next';
import {
  BellIcon,
  ArrowDownTrayIcon,
  ChevronRightIcon,
  CommandLineIcon,
  CreditCardIcon,
  UserCircleIcon,
  ShieldCheckIcon,
  AdjustmentsHorizontalIcon,
  BanknotesIcon,
} from '@heroicons/react/24/outline';
import PageHeader from '@/components/ui/PageHeader';

export const metadata: Metadata = {
  title: "Settings - Manage Your Preferences",
  description: "Manage your Perks Reminder account settings, notification preferences, and data.",
  alternates: {
    canonical: '/settings',
  },
};

interface SettingsRowProps {
  href: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  badge?: string;
}

function SettingsRow({ href, icon, title, description, badge }: SettingsRowProps) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-muted/35"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border border-border bg-muted/60 text-foreground transition-colors group-hover:border-foreground/50">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground sm:text-base">
            {title}
          </h3>
          {badge && (
            <span className="rounded-[2px] border border-visa/35 bg-visa-wash px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-visa">
              {badge}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {description}
        </p>
      </div>
      <ChevronRightIcon
        className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
        aria-hidden="true"
      />
    </Link>
  );
}

export default async function SettingsPage() {
  const session = await getServerSession(authOptions);
  
  if (!session?.user?.id) {
    redirect('/auth/signin?callbackUrl=%2Fsettings');
  }

  const settingsItems = [
    {
      href: '/settings/agents',
      icon: <CommandLineIcon className="h-4 w-4" aria-hidden="true" />,
      title: 'Agents & CLI',
      badge: 'Active',
      description: 'Copy agent setup prompts, MCP configs, and manage CLI Personal Access Tokens.',
    },
    {
      href: '/settings/notifications',
      icon: <BellIcon className="h-4 w-4" aria-hidden="true" />,
      title: 'Notifications',
      description: 'Configure email alerts for expiring benefits and new cycles.',
    },
    {
      href: '/settings/data',
      icon: <ArrowDownTrayIcon className="h-4 w-4" aria-hidden="true" />,
      title: 'Import & Export Data',
      description: 'Export lossless ledger.json v2.0 backups or import from local MCP/CLI.',
    },
    {
      href: '/settings/benefit-tracking',
      icon: <AdjustmentsHorizontalIcon className="h-4 w-4" aria-hidden="true" />,
      title: 'Benefit Tracking',
      description: 'Review benefits you auto-claim or ignore, and return them to normal tracking.',
    },
  ];

  const quickActions = [
    {
      href: '/cards',
      icon: <CreditCardIcon className="h-4 w-4" aria-hidden="true" />,
      label: 'Manage Cards',
    },
    {
      href: '/benefits',
      icon: <BanknotesIcon className="h-4 w-4" aria-hidden="true" />,
      label: 'View Benefits',
    },
  ];

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader title="Settings" description="Manage your account preferences, connected agents, and portable ledger data.">
        <div className="flex flex-wrap gap-2">
          {quickActions.map((action) => (
            <Link
              key={action.href}
              href={action.href}
              className="tensegrity-btn-secondary min-h-9 px-3.5 text-xs"
            >
              {action.icon}
              {action.label}
            </Link>
          ))}
        </div>
      </PageHeader>

      <div className="tensegrity-panel mb-6 overflow-hidden">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <div className="shrink-0">
            {session.user.image ? (
              <Image
                src={session.user.image}
                alt={session.user.name || 'User'}
                width={56}
                height={56}
                className="h-14 w-14 rounded-[2px] border border-border object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-[2px] border border-border bg-muted text-muted-foreground">
                <UserCircleIcon className="h-8 w-8" aria-hidden="true" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold text-foreground">
              {session.user.name || 'User'}
            </h2>
            <p className="truncate font-mono text-xs text-muted-foreground">
              {session.user.email}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-visa/35 bg-visa-wash px-2.5 py-1 font-mono text-[11px] font-semibold text-visa">
              <ShieldCheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Verified
            </span>
            <span className="inline-flex items-center rounded-[2px] border border-border bg-muted px-2.5 py-1 font-mono text-[11px] font-medium text-foreground">
              Free Access
            </span>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-px border-t border-border bg-border text-sm sm:grid-cols-3">
          <div className="bg-card px-5 py-3.5">
            <p className="field-label">Access</p>
            <p className="mt-1 text-sm font-medium text-foreground">Free</p>
          </div>
          <div className="bg-card px-5 py-3.5">
            <p className="field-label">Included</p>
            <p className="mt-1 text-sm text-muted-foreground">Unlimited cards, reminders, and exports.</p>
          </div>
          <div className="bg-card px-5 py-3.5">
            <p className="field-label">Billing</p>
            <p className="mt-1 text-sm text-muted-foreground">No paid subscription.</p>
          </div>
        </div>
      </div>

      <section className="mb-6">
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Control Plane &amp; Preferences
        </h2>
        <div className="tensegrity-panel divide-y divide-border overflow-hidden">
          {settingsItems.map((item) => (
            <SettingsRow key={item.href} {...item} />
          ))}
        </div>
      </section>

      <div className="rounded-[2px] border border-border bg-card px-4 py-3.5">
        <div className="flex items-start gap-3">
          <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <p className="text-xs leading-5 text-muted-foreground">
            Your data is stored securely and never shared with third parties. Read our{' '}
            <Link
              href="/privacy"
              className="font-medium text-foreground underline decoration-border hover:decoration-stamp"
            >
              Privacy Policy
            </Link>{' '}
            to learn more.
          </p>
        </div>
      </div>
    </div>
  );
}
