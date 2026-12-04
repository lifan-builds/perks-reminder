// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import GuillocheRosette from '@/components/art/GuillocheRosette';
import {
  chargeByDate,
  daysUntil,
  SLOW_POSTING_BUFFER_DAYS,
  type RescueWindow,
  type YearEndRescue,
} from '@/lib/year-end-rescue';
import {
  buildRescueCardSummary,
  buildRescueIcsCalendar,
  buildRescueShareUrl,
  computeRescueAnniversaryCount,
  formatShortUtcDay,
  readInitialRescueState,
  RESCUE_STORAGE_KEY,
  scopeRescueCredits,
  serializeRescueQueryParams,
  triggerBlobDownload,
  type RescuePlayerFilter,
  type RescueWalletSlot,
} from '@/lib/year-end-rescue-export';
import RescueCardPicker, { type PickerCard } from './RescueCardPicker';
import RescueCreditsList from './RescueCreditsList';
import RescueShareModal from './RescueShareModal';
import RescueSummaryAside from './RescueSummaryAside';

interface YearEndRescueClientProps {
  rescue: YearEndRescue;
  cards: PickerCard[];
  nowIso: string;
}

const emptySubscribe = () => () => {};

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
  const cardByKey = useMemo(() => new Map(cards.map((card) => [card.catalogKey, card])), [cards]);
  const [initialState] = useState(() =>
    readInitialRescueState(new Set(cardByKey.keys()), hydrated, nowIso)
  );
  const now = initialState.now;
  const [selected, setSelected] = useState<string[]>(initialState.selected);
  const [p2Selected, setP2Selected] = useState<string[]>(initialState.p2Selected);
  const [householdOpen, setHouseholdOpen] = useState<boolean>(initialState.householdOpen);
  const [editingWallet, setEditingWallet] = useState<RescueWalletSlot>(initialState.editingWallet);
  const [playerFilter, setPlayerFilter] = useState<RescuePlayerFilter>(initialState.playerFilter);
  const [buffer, setBuffer] = useState<number>(initialState.buffer);
  const [windowFilter, setWindowFilter] = useState<RescueWindow | 'all'>(initialState.windowFilter);
  const [icsBanner, setIcsBanner] = useState<{ signature: string; message: string } | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  const hasHouseholdCards = householdOpen || p2Selected.length > 0;
  const anySelected = selected.length > 0 || p2Selected.length > 0;

  const scoped = useMemo(
    () =>
      scopeRescueCredits(rescue.credits, {
        selected,
        p2Selected,
        hasHouseholdCards,
        playerFilter,
      }),
    [rescue.credits, selected, p2Selected, hasHouseholdCards, playerFilter]
  );

  const effectiveWindowFilter: RescueWindow | 'all' = useMemo(() => {
    if (windowFilter === 'all') return 'all';
    return scoped.some((credit) => credit.window === windowFilter) ? windowFilter : 'all';
  }, [scoped, windowFilter]);

  const visible = useMemo(
    () =>
      scoped.filter(
        (credit) => effectiveWindowFilter === 'all' || credit.window === effectiveWindowFilter
      ),
    [scoped, effectiveWindowFilter]
  );

  const stateSignature = `${selected.join(',')}|${p2Selected.join(',')}|${playerFilter}|${buffer}|${effectiveWindowFilter}`;
  const icsFeedback = icsBanner?.signature === stateSignature ? icsBanner.message : null;

  useEffect(() => {
    if (!hydrated) return;
    const params = serializeRescueQueryParams({
      selected,
      p2Selected,
      playerFilter,
      buffer,
      windowFilter: effectiveWindowFilter,
    });
    const search = params.toString();
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${search ? `?${search}` : ''}`
    );

    if (initialState.shouldPersistStorage) {
      try {
        window.localStorage.setItem(
          RESCUE_STORAGE_KEY,
          JSON.stringify({ cards: selected, p2: p2Selected, buffer })
        );
      } catch {
        // Ignore storage quota or private-browsing SecurityError
      }
    }
  }, [
    hydrated,
    initialState.shouldPersistStorage,
    selected,
    p2Selected,
    playerFilter,
    buffer,
    effectiveWindowFilter,
  ]);

  const resetStrandedWindowForNextScope = (
    nextSelected: readonly string[],
    nextP2Selected: readonly string[],
    nextHasHousehold: boolean,
    nextPlayerFilter: RescuePlayerFilter
  ) => {
    if (windowFilter === 'all') return;
    const nextScoped = scopeRescueCredits(rescue.credits, {
      selected: nextSelected,
      p2Selected: nextP2Selected,
      hasHouseholdCards: nextHasHousehold,
      playerFilter: nextPlayerFilter,
    });
    if (!nextScoped.some((credit) => credit.window === windowFilter)) {
      setWindowFilter('all');
    }
  };

  const handleToggleCard = (catalogKey: string, slot: RescueWalletSlot = editingWallet) => {
    const toggleList = (current: readonly string[]) =>
      current.includes(catalogKey)
        ? current.filter((key) => key !== catalogKey)
        : [...current, catalogKey];
    const nextSelected = slot === 'P1' ? toggleList(selected) : selected;
    const nextP2Selected = slot === 'P2' ? toggleList(p2Selected) : p2Selected;
    if (slot === 'P2') setP2Selected(nextP2Selected);
    else setSelected(nextSelected);
    resetStrandedWindowForNextScope(
      nextSelected,
      nextP2Selected,
      householdOpen || nextP2Selected.length > 0,
      playerFilter
    );
  };

  const handleClearActiveWallet = () => {
    const nextSelected = editingWallet === 'P1' ? [] : selected;
    const nextP2Selected = editingWallet === 'P2' ? [] : p2Selected;
    if (editingWallet === 'P2') setP2Selected([]);
    else setSelected([]);
    resetStrandedWindowForNextScope(
      nextSelected,
      nextP2Selected,
      householdOpen || nextP2Selected.length > 0,
      playerFilter
    );
  };

  const handlePlayerFilterChange = (nextFilter: RescuePlayerFilter) => {
    setPlayerFilter(nextFilter);
    resetStrandedWindowForNextScope(selected, p2Selected, hasHouseholdCards, nextFilter);
  };

  const chargeBy = chargeByDate(rescue.year, buffer);
  const daysToChargeBy = daysUntil(now, chargeBy);
  const daysToDeadline = daysUntil(now, `${rescue.year}-12-31`);
  const urgent = daysToChargeBy <= 7;
  const total = scoped.reduce((sum, credit) => sum + credit.amount, 0);

  const cardCount = useMemo(() => {
    if (!anySelected || !hasHouseholdCards) {
      return new Set(scoped.map((credit) => credit.cardCatalogKey)).size;
    }
    return new Set(scoped.map((credit) => `${credit.playerLabel}:${credit.cardCatalogKey}`)).size;
  }, [anySelected, hasHouseholdCards, scoped]);

  const anniversaryCount = useMemo(
    () =>
      computeRescueAnniversaryCount(rescue.anniversaryCredits, {
        selected,
        p2Selected,
        hasHouseholdCards,
        playerFilter,
      }),
    [rescue.anniversaryCredits, selected, p2Selected, hasHouseholdCards, playerFilter]
  );

  const shareOrigin = hydrated ? window.location.origin : undefined;
  const shareUrl = useMemo(
    () =>
      buildRescueShareUrl(
        { selected, p2Selected, playerFilter, buffer, windowFilter: effectiveWindowFilter },
        shareOrigin
      ),
    [selected, p2Selected, playerFilter, buffer, effectiveWindowFilter, shareOrigin]
  );

  const selectedCardNames = useMemo(() => {
    const keys = hasHouseholdCards
      ? playerFilter === 'P1'
        ? selected
        : playerFilter === 'P2'
          ? p2Selected
          : [...selected, ...p2Selected]
      : selected;
    return Array.from(new Set(keys))
      .map((key) => cardByKey.get(key)?.name)
      .filter((name): name is string => Boolean(name));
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

  const slowPostingSafeDay = formatShortUtcDay(
    chargeByDate(rescue.year, Math.max(buffer, SLOW_POSTING_BUFFER_DAYS))
  );

  const handleExportIcs = () => {
    if (visible.length === 0) return;
    const ics = buildRescueIcsCalendar({
      credits: visible,
      year: rescue.year,
      baseBufferDays: buffer,
      shareUrl,
    });
    triggerBlobDownload(
      new Blob([ics], { type: 'text/calendar;charset=utf-8' }),
      `perks-reminder-dec31-rescue-${rescue.year}.ics`
    );
    setIcsBanner({
      signature: stateSignature,
      message: `Downloaded .ics with ${visible.length} reminder${visible.length === 1 ? '' : 's'}`,
    });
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
            <RescueCardPicker
              cards={cards}
              cardByKey={cardByKey}
              selected={selected}
              p2Selected={p2Selected}
              hasHouseholdCards={hasHouseholdCards}
              editingWallet={editingWallet}
              onSelectEditingWallet={setEditingWallet}
              onEnableHousehold={() => {
                setHouseholdOpen(true);
                setEditingWallet('P2');
              }}
              onToggleCard={handleToggleCard}
              onClearActiveWallet={handleClearActiveWallet}
            />
          </div>
          <RescueSummaryAside
            year={rescue.year}
            chargeBy={chargeBy}
            daysToChargeBy={daysToChargeBy}
            daysToDeadline={daysToDeadline}
            urgent={urgent}
            buffer={buffer}
            onBufferChange={setBuffer}
            anySelected={anySelected}
            hasHouseholdCards={hasHouseholdCards}
            playerFilter={playerFilter}
            total={total}
            scopedCount={scoped.length}
            cardCount={cardCount}
            visibleCount={visible.length}
            slowPostingSafeDay={slowPostingSafeDay}
            icsFeedback={icsFeedback}
            onExportIcs={handleExportIcs}
            onOpenShare={() => setShareOpen(true)}
          />
        </div>
      </section>
      <RescueCreditsList
        year={rescue.year}
        buffer={buffer}
        urgent={urgent}
        anySelected={anySelected}
        hasHouseholdCards={hasHouseholdCards}
        selectedCount={selected.length}
        p2SelectedCount={p2Selected.length}
        playerFilter={playerFilter}
        onPlayerFilterChange={handlePlayerFilterChange}
        windowFilter={effectiveWindowFilter}
        onWindowFilterChange={setWindowFilter}
        scoped={scoped}
        visible={visible}
        anniversaryCount={anniversaryCount}
      />
      <RescueShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        summary={cardSummary}
        shareUrl={shareUrl}
      />
    </div>
  );
}
