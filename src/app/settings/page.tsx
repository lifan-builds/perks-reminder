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
  CreditCardIcon,
  UserCircleIcon,
  ShieldCheckIcon,
  SparklesIcon,
  PuzzlePieceIcon,
  AdjustmentsHorizontalIcon,
} from '@heroicons/react/24/outline';
import PageHeader from '@/components/ui/PageHeader';

export const metadata: Metadata = {
  title: "Settings - Manage Your Preferences",
  description: "Manage your Perks Reminder account settings, notification preferences, and data.",
  alternates: {
    canonical: '/settings',
  },
};

interface SettingsCardProps {
  href: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  badge?: string;
}

function SettingsCard({ href, icon, title, description, badge }: SettingsCardProps) {
  return (
    <Link
      href={href}
      className="group relative flex items-start gap-4 rounded-lg border border-gray-200 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md dark:border-gray-700 dark:bg-gray-800 dark:hover:border-blue-600"
    >
      <div className="flex-shrink-0 rounded-lg bg-blue-50 p-3 transition-colors group-hover:bg-blue-100 dark:bg-blue-900/30 dark:group-hover:bg-blue-900/50">
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
            {title}
          </h3>
          {badge && (
            <span className="px-2 py-0.5 text-xs font-medium bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 rounded-full">
              {badge}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          {description}
        </p>
      </div>
      <div className="flex-shrink-0 self-center">
        <svg className="h-5 w-5 text-gray-400 group-hover:text-blue-500 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
      </div>
    </Link>
  );
}

export default async function SettingsPage() {
  const session = await getServerSession(authOptions);
  
  if (!session?.user?.id) {
    redirect('/api/auth/signin?callbackUrl=/settings');
  }

  const settingsItems = [
    {
      href: '/settings/notifications',
      icon: <BellIcon className="h-6 w-6 text-blue-600 dark:text-blue-400" />,
      title: 'Notifications',
      description: 'Configure email alerts for expiring benefits and new cycles.',
    },
    {
      href: '/settings/data',
      icon: <ArrowDownTrayIcon className="h-6 w-6 text-blue-600 dark:text-blue-400" />,
      title: 'Import & Export Data',
      description: 'Backup your data or import from a previous export.',
    },
    {
      href: '/settings/benefit-tracking',
      icon: <AdjustmentsHorizontalIcon className="h-6 w-6 text-blue-600 dark:text-blue-400" />,
      title: 'Benefit Tracking',
      description: 'Review benefits you auto-claim or ignore, and return them to normal tracking.',
    },
    {
      href: '/integrations/chase-sync/setup',
      icon: <PuzzlePieceIcon className="h-6 w-6 text-blue-600 dark:text-blue-400" />,
      title: 'Chase & Amex extension setup',
      description: 'Install Chrome Extension v2.0 to inspect Chase credits, Chase Offers, and Amex benefits locally.',
      badge: 'New',
    },
    {
      href: '/integrations/amex-sync/setup',
      icon: <PuzzlePieceIcon className="h-6 w-6 text-blue-600 dark:text-blue-400" />,
      title: 'Amex reader setup',
      description: 'Install the Greasy Fork reader and review the manual, local-only scan flow.',
      badge: 'Optional',
    },
  ];

  const quickActions = [
    {
      href: '/cards',
      icon: <CreditCardIcon className="h-5 w-5" />,
      label: 'Manage Cards',
    },
    {
      href: '/benefits',
      icon: <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1" />
      </svg>,
      label: 'View Benefits',
    },
    {
      href: '/loyalty',
      icon: <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
      </svg>,
      label: 'Loyalty Programs',
    },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader title="Settings" description="Manage your account preferences and data." />

      {/* Account and Access */}
      <div className="mb-8 rounded-lg border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="mb-5 flex items-center gap-2">
          <SparklesIcon className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            Account
          </h2>
        </div>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex-shrink-0">
            {session.user.image ? (
              <Image
                src={session.user.image}
                alt={session.user.name || 'User'}
                width={64}
                height={64}
                className="h-16 w-16 rounded-full ring-4 ring-white dark:ring-gray-800"
              />
            ) : (
              <UserCircleIcon className="h-16 w-16 text-blue-400" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white truncate">
              {session.user.name || 'User'}
            </h2>
            <p className="text-sm text-gray-600 dark:text-gray-400 truncate">
              {session.user.email}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 sm:ml-auto sm:flex-col sm:items-end">
            <div className="px-3 py-1 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center gap-2">
              <ShieldCheckIcon className="h-4 w-4 text-green-600 dark:text-green-400" />
              <span className="text-sm font-medium text-green-700 dark:text-green-300">
                Verified
              </span>
            </div>
            <div className="px-3 py-1 bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center gap-2">
              <span className="text-sm font-medium text-blue-700 dark:text-blue-300">
                Free Access
              </span>
            </div>
          </div>
        </div>
        <div className="mt-5 grid gap-3 border-t border-blue-100 pt-5 text-sm dark:border-blue-800 sm:grid-cols-3">
          <div>
            <p className="font-medium text-gray-900 dark:text-white">Access</p>
            <p className="mt-1 text-gray-600 dark:text-gray-400">Free</p>
          </div>
          <div>
            <p className="font-medium text-gray-900 dark:text-white">Included</p>
            <p className="mt-1 text-gray-600 dark:text-gray-400">Unlimited cards, reminders, and exports.</p>
          </div>
          <div>
            <p className="font-medium text-gray-900 dark:text-white">Billing</p>
            <p className="mt-1 text-gray-600 dark:text-gray-400">No paid subscription.</p>
          </div>
        </div>
      </div>

      {/* Settings Grid */}
      <div className="space-y-4 mb-8">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
          Preferences
        </h2>
        <div className="grid gap-4">
          {settingsItems.map((item) => (
            <SettingsCard key={item.href} {...item} />
          ))}
        </div>
      </div>

      {/* Quick Actions */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
          Quick Actions
        </h2>
        <div className="flex flex-wrap gap-3">
          {quickActions.map((action) => (
            <Link
              key={action.href}
              href={action.href}
              className="inline-flex items-center gap-2 px-4 py-2 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium"
            >
              {action.icon}
              {action.label}
            </Link>
          ))}
        </div>
      </div>

      {/* Privacy Notice */}
      <div className="mt-12 p-4 bg-gray-50 dark:bg-gray-800/50 rounded-lg border border-gray-200 dark:border-gray-700">
        <div className="flex items-start gap-3">
          <ShieldCheckIcon className="h-5 w-5 text-gray-400 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Your data is stored securely and never shared with third parties.
              Read our{' '}
              <Link href="/privacy" className="text-blue-600 dark:text-blue-400 hover:underline">
                Privacy Policy
              </Link>{' '}
              to learn more.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
