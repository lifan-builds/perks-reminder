// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  ArrowDownTrayIcon,
  ArrowRightIcon,
  CalendarDaysIcon,
  CheckIcon,
  LinkIcon,
  MagnifyingGlassIcon,
  ShareIcon,
  UserGroupIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import GuillocheRosette from '@/components/art/GuillocheRosette';
import InkStamp from '@/components/art/InkStamp';
import { cn } from '@/lib/utils';
import {
  chargeByDate,
  creditSafeByDate,
  daysUntil,
  DEFAULT_POSTING_BUFFER_DAYS,
  isSlowPostingCredit,
  POSTING_BUFFER_OPTIONS,
  RESCUE_WINDOW_LABEL,
  SLOW_POSTING_BUFFER_DAYS,
  type RescueWindow,
  type YearEndRescue,
} from '@/lib/year-end-rescue';
import {
  buildRescueCardSummary,
  buildRescueIcsCalendar,
  buildRescueShareUrl,
  formatRescueMoney,
  formatShortUtcDay,
  parseRescueQueryParams,
  renderRescueCardPngDataUrl,
  RESCUE_CARD_HEIGHT,
  RESCUE_CARD_WIDTH,
  RESCUE_WINDOW_ORDER,
  serializeRescueQueryParams,
  type RescuePlayerFilter,
  type RescueWalletSlot,
  type ScopedRescueCredit,
} from '@/lib/year-end-rescue-export';

interface PickerCard {
  catalogKey: string;
  name: string;
  issuer: string;
  imageUrl: string | null;
}

interface YearEndRescueClientProps {
  rescue: YearEndRescue;
  cards: PickerCard[];
  nowIso: string;
}

const QUICK_PICKS = [
  'card:american-express-platinum-card',
  'card:csr',
  'card:american-express-gold-card',
  'card:american-express-business-platinum-card',
  'card:hilton-honors-american-express-aspire-card',
  'card:citi-strata-elite',
];

const STORAGE_KEY = 'perks-reminder:year-end-rescue';
const emptySubscribe = () => () => {};

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function readInitialRescueState(
  cards: PickerCard[],
  hydrated: boolean,
  nowIso: string
): {
  now: Date;
  selected: string[];
  p2Selected: string[];
  householdOpen: boolean;
  playerFilter: RescuePlayerFilter;
  buffer: number;
  windowFilter: RescueWindow | 'all';
} {
  if (!hydrated) {
    return {
      now: new Date(nowIso),
      selected: [],
      p2Selected: [],
      householdOpen: false,
      playerFilter: 'ALL',
      buffer: DEFAULT_POSTING_BUFFER_DAYS,
      windowFilter: 'all',
    };
  }
  const known = new Set(cards.map((card) => card.catalogKey));
  const parsedUrl = parseRescueQueryParams(window.location.search, known);
  let fromStorage: { cards?: string[]; p2?: string[]; buffer?: number } = {};
  try {
    fromStorage = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}');
  } catch {
    fromStorage = {};
  }
  const selected = parsedUrl.hasCardsParam
    ? parsedUrl.selected
    : (fromStorage.cards ?? []).filter((key) => known.has(key));
  const p2Selected = parsedUrl.hasP2Param
    ? parsedUrl.p2Selected
    : parsedUrl.hasCardsParam
      ? []
      : (fromStorage.p2 ?? []).filter((key) => known.has(key));
  const storedBuffer = POSTING_BUFFER_OPTIONS.find((option) => option === fromStorage.buffer);

  return {
    now: new Date(),
    selected,
    p2Selected,
    householdOpen: p2Selected.length > 0 || parsedUrl.playerFilter !== 'ALL',
    playerFilter: parsedUrl.playerFilter,
    buffer: parsedUrl.buffer ?? storedBuffer ?? DEFAULT_POSTING_BUFFER_DAYS,
    windowFilter: parsedUrl.windowFilter,
  };
}

export default function YearEndRescueClient(props: YearEndRescueClientProps) {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  return <YearEndRescueContent key={hydrated ? 'client' : 'ssr'} {...props} hydrated={hydrated} />;
}

function YearEndRescueContent({
  rescue,
  cards,
  nowIso,
  hydrated,
}: YearEndRescueClientProps & { hydrated: boolean }) {
  const [initialState] = useState(() => readInitialRescueState(cards, hydrated, nowIso));
  const now = initialState.now;
  const [selected, setSelected] = useState<string[]>(initialState.selected);
  const [p2Selected, setP2Selected] = useState<string[]>(initialState.p2Selected);
  const [householdOpen, setHouseholdOpen] = useState<boolean>(initialState.householdOpen);
  const [editingWallet, setEditingWallet] = useState<RescueWalletSlot>('P1');
  const [playerFilter, setPlayerFilter] = useState<RescuePlayerFilter>(initialState.playerFilter);
  const [buffer, setBuffer] = useState<number>(initialState.buffer);
  const [windowFilter, setWindowFilter] = useState<RescueWindow | 'all'>(initialState.windowFilter);
  const [query, setQuery] = useState('');
  const [icsFeedback, setIcsFeedback] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied'>('idle');

  const hasHouseholdCards = householdOpen || p2Selected.length > 0;

  useEffect(() => {
    if (!hydrated) return;
    const params = serializeRescueQueryParams({
      selected,
      p2Selected,
      playerFilter,
      buffer,
      windowFilter,
    });
    const search = params.toString();
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${search ? `?${search}` : ''}`
    );
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ cards: selected, p2: p2Selected, buffer })
    );
  }, [hydrated, selected, p2Selected, playerFilter, buffer, windowFilter]);

  useEffect(() => {
    if (!shareOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShareOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shareOpen]);

  const chargeBy = chargeByDate(rescue.year, buffer);
  const daysToChargeBy = daysUntil(now, chargeBy);
  const daysToDeadline = daysUntil(now, `${rescue.year}-12-31`);

  const activeWalletList = editingWallet === 'P2' ? p2Selected : selected;
  const activeWalletSet = useMemo(() => new Set(activeWalletList), [activeWalletList]);
  const p1Set = useMemo(() => new Set(selected), [selected]);
  const p2Set = useMemo(() => new Set(p2Selected), [p2Selected]);
  const cardByKey = useMemo(() => new Map(cards.map((card) => [card.catalogKey, card])), [cards]);

  const anySelected = selected.length > 0 || p2Selected.length > 0;

  const scoped = useMemo((): ScopedRescueCredit[] => {
    if (!anySelected) {
      return rescue.credits.map((credit) => ({
        ...credit,
        instanceKey: credit.key,
        playerLabel: null,
      }));
    }

    if (!hasHouseholdCards) {
      return rescue.credits
        .filter((credit) => p1Set.has(credit.cardCatalogKey))
        .map((credit) => ({
          ...credit,
          instanceKey: credit.key,
          playerLabel: null,
        }));
    }

    const combined: ScopedRescueCredit[] = [];
    if (playerFilter === 'ALL' || playerFilter === 'P1') {
      for (const credit of rescue.credits) {
        if (p1Set.has(credit.cardCatalogKey)) {
          combined.push({
            ...credit,
            instanceKey: `P1:${credit.key}`,
            playerLabel: 'P1',
          });
        }
      }
    }
    if (playerFilter === 'ALL' || playerFilter === 'P2') {
      for (const credit of rescue.credits) {
        if (p2Set.has(credit.cardCatalogKey)) {
          combined.push({
            ...credit,
            instanceKey: `P2:${credit.key}`,
            playerLabel: 'P2',
          });
        }
      }
    }
    combined.sort(
      (left, right) =>
        right.amount - left.amount ||
        left.cardName.localeCompare(right.cardName) ||
        (left.playerLabel ?? '').localeCompare(right.playerLabel ?? '')
    );
    return combined;
  }, [anySelected, hasHouseholdCards, playerFilter, p1Set, p2Set, rescue.credits]);

  const visible = useMemo(
    () => scoped.filter((credit) => windowFilter === 'all' || credit.window === windowFilter),
    [scoped, windowFilter]
  );

  const total = scoped.reduce((sum, credit) => sum + credit.amount, 0);
  const cardCount = useMemo(() => {
    if (!anySelected) {
      return new Set(scoped.map((credit) => credit.cardCatalogKey)).size;
    }
    if (!hasHouseholdCards) {
      return new Set(scoped.map((credit) => credit.cardCatalogKey)).size;
    }
    return new Set(scoped.map((credit) => `${credit.playerLabel}:${credit.cardCatalogKey}`)).size;
  }, [anySelected, hasHouseholdCards, scoped]);

  const anniversaryCount = useMemo(() => {
    let sum = 0;
    if (!hasHouseholdCards || playerFilter === 'ALL' || playerFilter === 'P1') {
      sum += rescue.anniversaryCredits
        .filter((entry) => p1Set.has(entry.cardCatalogKey))
        .reduce((s, entry) => s + entry.count, 0);
    }
    if (hasHouseholdCards && (playerFilter === 'ALL' || playerFilter === 'P2')) {
      sum += rescue.anniversaryCredits
        .filter((entry) => p2Set.has(entry.cardCatalogKey))
        .reduce((s, entry) => s + entry.count, 0);
    }
    return sum;
  }, [hasHouseholdCards, playerFilter, p1Set, p2Set, rescue.anniversaryCredits]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return cards
      .filter((card) => !activeWalletSet.has(card.catalogKey))
      .filter((card) => `${card.name} ${card.issuer}`.toLowerCase().includes(needle))
      .slice(0, 6);
  }, [cards, query, activeWalletSet]);

  const toggle = (catalogKey: string, slot: RescueWalletSlot = editingWallet) => {
    const updater = (current: string[]) =>
      current.includes(catalogKey)
        ? current.filter((key) => key !== catalogKey)
        : [...current, catalogKey];
    if (slot === 'P2') {
      setP2Selected(updater);
    } else {
      setSelected(updater);
    }
  };

  const urgent = daysToChargeBy <= 7;
  const pastChargeBy = daysToChargeBy < 0;

  const shareOrigin = hydrated ? window.location.origin : undefined;
  const shareUrl = useMemo(
    () =>
      buildRescueShareUrl(
        {
          selected,
          p2Selected,
          playerFilter,
          buffer,
          windowFilter,
        },
        shareOrigin
      ),
    [selected, p2Selected, playerFilter, buffer, windowFilter, shareOrigin]
  );

  const selectedCardNames = useMemo(() => {
    const keys = hasHouseholdCards
      ? playerFilter === 'P1'
        ? selected
        : playerFilter === 'P2'
          ? p2Selected
          : [...selected, ...p2Selected]
      : selected;
    const seen = new Set<string>();
    const names: string[] = [];
    for (const key of keys) {
      if (seen.has(key)) continue;
      seen.add(key);
      const card = cardByKey.get(key);
      if (card) names.push(card.name);
    }
    return names;
  }, [hasHouseholdCards, playerFilter, selected, p2Selected, cardByKey]);

  const cardSummary = useMemo(
    () =>
      buildRescueCardSummary({
        credits: visible,
        year: rescue.year,
        baseBufferDays: buffer,
        selectedCardNames,
        shareUrl,
        isHousehold: hasHouseholdCards,
        playerFilter,
        isPersonalized: anySelected,
      }),
    [visible, rescue.year, buffer, selectedCardNames, shareUrl, hasHouseholdCards, playerFilter, anySelected]
  );

  const sharePngDataUrl = useMemo(() => {
    if (!hydrated || !shareOpen || visible.length === 0) return null;
    try {
      return renderRescueCardPngDataUrl(cardSummary);
    } catch {
      return null;
    }
  }, [hydrated, shareOpen, visible.length, cardSummary]);

  const slowPostingSafeDay = formatShortUtcDay(chargeByDate(rescue.year, Math.max(buffer, SLOW_POSTING_BUFFER_DAYS)));

  const handleExportIcs = () => {
    if (visible.length === 0) return;
    const ics = buildRescueIcsCalendar({
      credits: visible,
      year: rescue.year,
      baseBufferDays: buffer,
      shareUrl,
    });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    triggerBlobDownload(blob, `perks-reminder-dec31-rescue-${rescue.year}.ics`);
    setIcsFeedback(`Downloaded .ics with ${visible.length} reminder${visible.length === 1 ? '' : 's'}`);
  };

  const handleDownloadPng = () => {
    if (!sharePngDataUrl) return;
    const [, base64] = sharePngDataUrl.split(',');
    const binary = window.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: 'image/png' });
    triggerBlobDownload(blob, `perks-reminder-dec31-rescue-card-${rescue.year}.png`);
  };

  const handleCopyShareLink = async () => {
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied) {
      const input = document.createElement('textarea');
      input.value = shareUrl;
      input.setAttribute('readonly', '');
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
    }
    setCopyStatus('copied');
    window.setTimeout(() => setCopyStatus('idle'), 2500);
  };

  return (
    <div className="-mx-4 -my-8">
      <section className="security-paper relative overflow-hidden border-b border-border">
        <GuillocheRosette
          className="absolute -right-40 -top-24 h-[44rem] w-[44rem] text-primary/25 dark:text-foil/20 max-sm:-right-64 max-sm:-top-40"
          seed={0.7}
        />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 pb-12 pt-10 sm:px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-14 lg:px-8 lg:pb-16 lg:pt-14">
          <div>
            <h1 className="font-display max-w-[14ch] text-5xl leading-[1.02] text-foreground sm:text-6xl lg:text-7xl">
              What expires on 31&nbsp;December {rescue.year}
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg">
              Pick your cards. Every credit below resets at the end of Dec 31, and a purchase only counts once it
              <em className="not-italic font-semibold text-foreground"> posts</em>, so charge a few days early and let the
              post date land before Jan 1.
            </p>

            <div className="mt-8 max-w-xl">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="rescue-card-search" className="field-label">
                  Your cards
                </label>
                {!hasHouseholdCards ? (
                  <button
                    type="button"
                    onClick={() => {
                      setHouseholdOpen(true);
                      setEditingWallet('P2');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    <UserGroupIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    Add P2 household cards
                  </button>
                ) : (
                  <div
                    role="group"
                    aria-label="Choose cardholder wallet to edit"
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-card p-0.5 text-xs"
                  >
                    {(['P1', 'P2'] as const).map((slot) => {
                      const count = slot === 'P1' ? selected.length : p2Selected.length;
                      const active = editingWallet === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setEditingWallet(slot)}
                          className={cn(
                            'rounded-full px-2.5 py-0.5 font-semibold transition-colors',
                            active
                              ? 'bg-foreground text-background'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {slot} cards ({count})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="relative mt-2">
                <MagnifyingGlassIcon
                  className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  id="rescue-card-search"
                  type="search"
                  autoComplete="off"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && matches[0]) {
                      event.preventDefault();
                      toggle(matches[0].catalogKey);
                      setQuery('');
                    }
                  }}
                  placeholder={
                    hasHouseholdCards
                      ? `Search ${editingWallet} cards — Platinum, Sapphire Reserve, Aspire…`
                      : 'Search Platinum, Sapphire Reserve, Aspire…'
                  }
                  aria-controls="rescue-card-matches"
                  className="h-12 w-full rounded-lg border border-input bg-card pl-11 pr-4 text-base text-foreground shadow-sm shadow-black/[0.03] placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/25"
                />
                {matches.length > 0 && (
                  <ul
                    id="rescue-card-matches"
                    role="listbox"
                    aria-label="Matching cards"
                    className="absolute z-20 mt-2 w-full overflow-hidden rounded-lg border border-border bg-popover shadow-lg shadow-black/10"
                  >
                    {matches.map((card) => (
                      <li key={card.catalogKey} role="option" aria-selected={false}>
                        <button
                          type="button"
                          onClick={() => {
                            toggle(card.catalogKey);
                            setQuery('');
                          }}
                          className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm text-foreground hover:bg-accent focus-visible:bg-accent"
                        >
                          {card.imageUrl && (
                            <Image
                              src={card.imageUrl}
                              alt=""
                              width={44}
                              height={28}
                              className="h-7 w-11 rounded-[3px] object-cover"
                            />
                          )}
                          <span className="min-w-0 flex-1 truncate">{card.name}</span>
                          <span className="text-xs text-muted-foreground">{card.issuer}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div
                className="mt-4 flex flex-wrap gap-2"
                aria-label={activeWalletList.length ? 'Selected cards' : 'Popular cards'}
              >
                {(activeWalletList.length
                  ? activeWalletList
                  : QUICK_PICKS.filter((key) => cardByKey.has(key))
                ).map((key) => {
                  const card = cardByKey.get(key);
                  if (!card) return null;
                  const isSelected = activeWalletSet.has(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => toggle(key)}
                      className={cn(
                        'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
                        isSelected
                          ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90'
                          : 'border-border bg-card text-foreground hover:border-primary/40 hover:bg-accent'
                      )}
                    >
                      {isSelected ? (
                        <XMarkIcon className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <CheckIcon className="h-4 w-4 opacity-40" aria-hidden="true" />
                      )}
                      {hasHouseholdCards && isSelected ? `${editingWallet}: ` : ''}
                      {card.name.replace(/^American Express /, 'Amex ')}
                    </button>
                  );
                })}
                {activeWalletList.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      editingWallet === 'P2' ? setP2Selected([]) : setSelected([])
                    }
                    className="min-h-9 px-2 text-sm font-medium text-muted-foreground underline hover:text-foreground"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          <aside aria-label="Charge-by date" className="document-frame relative self-start rounded-xl p-6 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="field-label">Charge by</p>
                <p className="font-display mt-2 text-6xl leading-none text-foreground sm:text-7xl">
                  <time dateTime={chargeBy}>{formatShortUtcDay(chargeBy)}</time>
                </p>
                <p
                  className={cn(
                    'mt-3 text-sm font-semibold',
                    urgent ? 'text-stamp' : 'text-muted-foreground'
                  )}
                  aria-live="polite"
                >
                  {pastChargeBy
                    ? daysToDeadline >= 0
                      ? `Past the safe date — ${daysToDeadline === 0 ? 'the window closes tonight' : `${daysToDeadline} day${daysToDeadline === 1 ? '' : 's'} until the window closes`}. Charge today and keep the receipt.`
                      : 'This window has closed.'
                    : daysToChargeBy === 0
                      ? 'Today is the last safe day.'
                      : `${daysToChargeBy} day${daysToChargeBy === 1 ? '' : 's'} left · window closes Dec 31`}
                </p>
              </div>
              <InkStamp
                rim="CHARGE BY"
                center={chargeBy.slice(8)}
                caption={`DEC ${rescue.year}`}
                className="h-24 w-24 sm:h-28 sm:w-28"
              />
            </div>

            <fieldset className="mt-6">
              <legend className="field-label">Posting buffer</legend>
              <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg border border-border bg-muted p-1">
                {POSTING_BUFFER_OPTIONS.map((option) => (
                  <label
                    key={option}
                    className={cn(
                      'flex min-h-10 cursor-pointer items-center justify-center rounded-md text-sm font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                      buffer === option
                        ? 'bg-card text-foreground shadow-sm shadow-black/10'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <input
                      type="radio"
                      name="posting-buffer"
                      value={option}
                      checked={buffer === option}
                      onChange={() => setBuffer(option)}
                      className="sr-only"
                    />
                    {option} days
                  </label>
                ))}
              </div>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                Most purchases post in 1–3 business days; holiday weekends stretch that. Four days early (Dec 27) covers the usual case; seven is for merchants that post slowly.
              </p>
            </fieldset>

            <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-border pt-5">
              <div>
                <dt className="field-label">
                  {anySelected
                    ? hasHouseholdCards && playerFilter !== 'ALL'
                      ? `At stake for ${playerFilter}`
                      : 'At stake on your cards'
                    : 'Across the catalog'}
                </dt>
                <dd className="font-display mt-1 text-3xl text-foreground tabular">{formatRescueMoney(total)}</dd>
              </div>
              <div>
                <dt className="field-label">Credits</dt>
                <dd className="font-display mt-1 text-3xl text-foreground tabular">
                  {scoped.length}
                  <span className="ml-1.5 font-sans text-sm font-medium text-muted-foreground">
                    on {cardCount} card{cardCount === 1 ? '' : 's'}
                  </span>
                </dd>
              </div>
            </dl>

            <div className="mt-5 border-t border-border pt-5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={visible.length === 0}
                  onClick={handleExportIcs}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-3.5 text-sm font-semibold text-primary-foreground shadow-sm shadow-black/10 transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <CalendarDaysIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Export .ics Calendar</span>
                </button>
                <button
                  type="button"
                  disabled={visible.length === 0}
                  onClick={() => {
                    setCopyStatus('idle');
                    setShareOpen(true);
                  }}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-card px-3.5 text-sm font-semibold text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ShareIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Share Rescue Card</span>
                </button>
              </div>
              <p className="mt-2.5 text-xs leading-5 text-muted-foreground">
                Zero login · Slow-posting merchants (Saks, Dell, travel) auto-set to {slowPostingSafeDay} in your calendar.
              </p>
              {icsFeedback && (
                <p
                  role="status"
                  aria-live="polite"
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-visa"
                >
                  <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  {icsFeedback}
                </p>
              )}
            </div>
          </aside>
        </div>
      </section>

      <section aria-labelledby="rescue-list-heading" className="mx-auto max-w-7xl px-4 pb-16 pt-10 sm:px-6 lg:px-8">
        {hasHouseholdCards && anySelected && (
          <div
            role="group"
            aria-label="Filter by cardholder"
            className="mb-6 flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2"
          >
            <span className="mr-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <UserGroupIcon className="h-4 w-4" aria-hidden="true" />
              Cardholder
            </span>
            {([
              { value: 'ALL', label: 'All household', count: selected.length + p2Selected.length },
              { value: 'P1', label: 'P1', count: selected.length },
              { value: 'P2', label: 'P2', count: p2Selected.length },
            ] as const).map((item) => {
              const active = playerFilter === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPlayerFilter(item.value)}
                  className={cn(
                    'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                    active
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-border bg-background text-foreground hover:bg-accent'
                  )}
                >
                  <span>{item.label}</span>
                  <span className="tabular opacity-65">{item.count}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="rescue-list-heading" className="font-display text-3xl text-foreground sm:text-4xl">
              {anySelected ? 'Your Dec 31 credits' : 'Every Dec 31 credit in the catalog'}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              {anySelected
                ? 'Biggest first. Each one links to the usage guide that explains what qualifies.'
                : 'Pick your cards above to narrow this to what you actually hold.'}
            </p>
          </div>
          <div role="group" aria-label="Filter by window" className="flex flex-wrap gap-1.5">
            {(['all', ...RESCUE_WINDOW_ORDER] as const).map((value) => {
              const count =
                value === 'all'
                  ? scoped.length
                  : scoped.filter((credit) => credit.window === value).length;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={windowFilter === value}
                  disabled={count === 0 && value !== 'all'}
                  onClick={() => setWindowFilter(value)}
                  className={cn(
                    'min-h-9 rounded-full border px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                    windowFilter === value
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-border bg-card text-foreground hover:bg-accent'
                  )}
                >
                  {value === 'all' ? 'All' : RESCUE_WINDOW_LABEL[value]}
                  <span className="ml-1.5 tabular opacity-60">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="document-frame mt-8 rounded-xl p-8 text-center">
            <p className="font-display text-2xl text-foreground">Nothing on these cards closes on Dec 31.</p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
              Their credits reset on the card anniversary or in another month. Sign in to track each card&apos;s exact dates.
            </p>
          </div>
        ) : (
          <ol className="mt-8 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {visible.map((credit) => {
              const creditChargeBy = creditSafeByDate(credit, rescue.year, buffer);
              const slowPosting = isSlowPostingCredit(credit);
              return (
              <li
                key={credit.instanceKey}
                className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:p-5"
              >
                {credit.imageUrl ? (
                  <Image
                    src={credit.imageUrl}
                    alt=""
                    width={76}
                    height={48}
                    className="h-12 w-[76px] rounded-[5px] object-cover shadow-sm shadow-black/20"
                  />
                ) : (
                  <span className="h-12 w-[76px] rounded-[5px] bg-muted" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
                    <span>{credit.cardName}</span>
                    {credit.playerLabel && (
                      <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                        {credit.playerLabel}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 font-semibold leading-snug text-foreground">{credit.description}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                    <span className="field-label !text-[0.625rem]">{RESCUE_WINDOW_LABEL[credit.window]}</span>
                    <span className="text-muted-foreground">
                      Valid until <time dateTime={`${rescue.year}-12-31`}>Dec 31</time>
                    </span>
                    <span className={cn('font-semibold', urgent || slowPosting ? 'text-stamp' : 'text-foreground')}>
                      Charge by <time dateTime={creditChargeBy}>{formatShortUtcDay(creditChargeBy)}</time>
                      {slowPosting && (
                        <span className="ml-1 font-normal text-muted-foreground">(slow posting)</span>
                      )}
                    </span>
                    {credit.endsForGood && (
                      <span className="rounded-full border border-stamp/40 bg-stamp-wash px-2 py-0.5 font-semibold text-stamp">
                        Last time — not renewed in {rescue.year + 1}
                      </span>
                    )}
                  </div>
                  {credit.changeNote && (
                    <p className="mt-2 text-xs leading-5 text-muted-foreground">
                      From Jan 1: {credit.changeNote}
                    </p>
                  )}
                </div>
                <div className="col-span-2 flex items-center justify-between gap-4 border-t border-border pt-3 sm:col-span-1 sm:flex-col sm:items-end sm:border-0 sm:pt-0">
                  <p className="font-display text-2xl leading-none text-foreground tabular">
                    {credit.amount > 0 ? formatRescueMoney(credit.amount) : 'Certificate'}
                  </p>
                  {credit.usageGuide && (
                    <Link
                      href={`/benefits/how-to-use/${credit.usageGuide.slug}`}
                      className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      How to use
                      <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </li>
              );
            })}
          </ol>
        )}

        <div className="mt-10 grid gap-6 border-t border-border pt-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div>
            <h2 className="font-display text-2xl text-foreground">Already used some of these?</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              {anniversaryCount > 0
                ? `Your cards also carry ${anniversaryCount} anniversary credit${anniversaryCount === 1 ? '' : 's'} that reset on each card's open date, not Dec 31. `
                : ''}
              Track P1 and P2 household cards separately, upload a monthly statement PDF or CSV to auto-check posted credits, and get an email before each window closes. Free, no bank connection.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/auth/signup?callbackUrl=%2Fbenefits%3Frescue%3D1"
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm shadow-black/10 transition-colors hover:bg-primary/90"
            >
              Track my cards free
            </Link>
            <Link
              href="/benefits?reconcile=1"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-card px-5 text-sm font-semibold text-foreground transition-colors hover:bg-accent"
            >
              Reconcile a statement
            </Link>
          </div>
        </div>
      </section>

      {shareOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={(event) => {
            if (event.target === event.currentTarget) setShareOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rescue-share-dialog-title"
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="field-label">Shareable rescue card</p>
                <h2
                  id="rescue-share-dialog-title"
                  className="font-display mt-1 text-2xl text-foreground sm:text-3xl"
                >
                  Dec 31 Unclaimed Credits
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close share rescue card"
                onClick={() => setShareOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <XMarkIcon className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 overflow-hidden rounded-xl border border-border bg-muted/40">
              {sharePngDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- Client-generated data:image/png canvas preview.
                <img
                  src={sharePngDataUrl}
                  alt={`Dec 31 Unclaimed Credits summary card: ${formatRescueMoney(cardSummary.totalAmount)} across ${cardSummary.cardCount} card${cardSummary.cardCount === 1 ? '' : 's'}`}
                  width={RESCUE_CARD_WIDTH}
                  height={RESCUE_CARD_HEIGHT}
                  className="block h-auto w-full"
                />
              ) : (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  Unable to preview PNG in this browser.
                </div>
              )}
            </div>

            <div className="mt-4">
              <label htmlFor="rescue-share-url" className="field-label">
                Deep-link URL (pre-selects your cards)
              </label>
              <input
                id="rescue-share-url"
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(event) => event.currentTarget.select()}
                className="mt-1.5 h-10 w-full rounded-lg border border-input bg-muted/50 px-3 font-mono text-xs text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/25"
              />
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 text-sm font-semibold text-foreground transition-colors hover:bg-accent"
              >
                {copyStatus === 'copied' ? (
                  <>
                    <CheckIcon className="h-4 w-4 text-visa" aria-hidden="true" />
                    <span>Copied Share Link</span>
                  </>
                ) : (
                  <>
                    <LinkIcon className="h-4 w-4" aria-hidden="true" />
                    <span>Copy Share Link</span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={!sharePngDataUrl}
                onClick={handleDownloadPng}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm shadow-black/10 transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ArrowDownTrayIcon className="h-4 w-4" aria-hidden="true" />
                <span>Download PNG</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
