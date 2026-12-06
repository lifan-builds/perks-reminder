// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import Link from 'next/link';
import {
  CreditCardIcon,
  ClockIcon,
  GiftIcon,
  StarIcon,
  CheckCircleIcon,
  XCircleIcon,
  CalendarIcon,
  BellIcon,
  PlusIcon,
} from '@heroicons/react/24/outline';

type IconType =
  | 'credit-card'
  | 'clock'
  | 'gift'
  | 'star'
  | 'check'
  | 'x-circle'
  | 'calendar'
  | 'bell';

interface EmptyStateProps {
  icon?: IconType;
  title: string;
  description: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  secondaryActionHref?: string;
  className?: string;
}

const iconMap = {
  'credit-card': CreditCardIcon,
  'clock': ClockIcon,
  'gift': GiftIcon,
  'star': StarIcon,
  'check': CheckCircleIcon,
  'x-circle': XCircleIcon,
  'calendar': CalendarIcon,
  'bell': BellIcon,
};

export default function EmptyState({
  icon = 'gift',
  title,
  description,
  actionLabel,
  actionHref,
  onAction,
  secondaryActionLabel,
  secondaryActionHref,
  className = '',
}: EmptyStateProps) {
  const IconComponent = iconMap[icon];

  return (
    <div className={`surface-card border-dashed p-8 text-center sm:p-10 ${className}`}>
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
        <IconComponent className="h-6 w-6" strokeWidth={1.5} aria-hidden="true" />
      </div>

      <h3 className="mb-2 text-base font-semibold text-foreground">
        {title}
      </h3>

      <p className="mx-auto mb-6 max-w-sm text-sm leading-6 text-muted-foreground">
        {description}
      </p>

      <div className="flex flex-col items-center justify-center gap-2.5 sm:flex-row">
        {actionLabel && (actionHref || onAction) && (
          actionHref ? (
            <Link href={actionHref} className="btn-primary min-h-10 px-4">
              <PlusIcon className="h-4 w-4" aria-hidden="true" />
              {actionLabel}
            </Link>
          ) : (
            <button type="button" onClick={onAction} className="btn-primary min-h-10 cursor-pointer px-4">
              <PlusIcon className="h-4 w-4" aria-hidden="true" />
              {actionLabel}
            </button>
          )
        )}

        {secondaryActionLabel && secondaryActionHref && (
          <Link href={secondaryActionHref} className="btn-secondary min-h-10 px-4">
            {secondaryActionLabel}
          </Link>
        )}
      </div>
    </div>
  );
}
