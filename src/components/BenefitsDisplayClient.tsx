// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import { useState, useMemo } from 'react';
import BenefitCardClient from '@/components/BenefitCardClient';
import CategoryBenefitsGroup from '@/components/CategoryBenefitsGroup';
import PageHeader from '@/components/ui/PageHeader';
import HouseholdPlayerBar from '@/components/HouseholdPlayerBar';
import Link from 'next/link';
import {
  BellAlertIcon,
  CommandLineIcon,
  CreditCardIcon,
  MagnifyingGlassIcon,
  FunnelIcon,
  XMarkIcon,
  ChevronRightIcon,
} from '@heroicons/react/24/outline';
import {
  applyBenefitDashboardFilters,
  CUSTOM_BENEFITS_CARD_NAME,
  resolveBenefitClaimedValue,
  type CardLevelRoi,
  type DashboardCardSummary,
  type BenefitDashboardFrequency,
  type DisplayBenefitStatus,
} from '@/lib/benefit-dashboard-client';
import {
  ALL_PLAYERS_FILTER,
  matchesPlayerFilter,
  resolveCardPlayerLabel,
  summarizeHouseholdPlayers,
} from '@perks-reminder/core';
import type { BenefitTrackingMode } from '@perks-reminder/core';

interface BenefitsDisplayProps {
  upcomingBenefits: DisplayBenefitStatus[];
  completedBenefits: DisplayBenefitStatus[];
  ignoredBenefits?: DisplayBenefitStatus[];
  scheduledBenefits: DisplayBenefitStatus[];
  totalUnusedValue: number;
  totalUsedValue: number;
  totalAnnualFees: number;
  cardLevelRoi?: CardLevelRoi[];
  dashboardCards?: DashboardCardSummary[];
  cardCount?: number;
  notifyBenefitExpiration?: boolean;
  notifyExpirationDays?: number;
  nowIso?: string;
  initialPlayerFilter?: string;
}

export default function BenefitsDisplayClient({
  upcomingBenefits,
  completedBenefits,
  ignoredBenefits = [],
  scheduledBenefits,
  totalUnusedValue,
  totalUsedValue,
  totalAnnualFees,
  cardLevelRoi = [],
  dashboardCards = [],
  cardCount = 0,
  notifyBenefitExpiration = false,
  notifyExpirationDays = 7,
  nowIso,
  initialPlayerFilter = ALL_PLAYERS_FILTER,
}: BenefitsDisplayProps) {
  const [activeTab, setActiveTab] = useState('upcoming');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterCardId, setFilterCardId] = useState('');
  const [filterFrequency, setFilterFrequency] = useState<BenefitDashboardFrequency>('ALL');
  const [freeNightOnly, setFreeNightOnly] = useState(false);
  const [playerFilter, setPlayerFilter] = useState<string>(initialPlayerFilter);
  const [showFilters, setShowFilters] = useState(false);
  const [showRoiBreakdown, setShowRoiBreakdown] = useState(false);
  const [isReminderPromptDismissed, setIsReminderPromptDismissed] = useState(false);

  const [viewMode, setViewMode] = useState<'category' | 'card'>('card');
  const [now] = useState(() => (nowIso ? new Date(nowIso) : new Date()));
  const [sortMode, setSortMode] = useState<'expires' | 'value' | 'card'>('expires');
  const [localUpcomingBenefits, setLocalUpcomingBenefits] = useState(upcomingBenefits);
  const [localCompletedBenefits, setLocalCompletedBenefits] = useState(completedBenefits);
  const [localIgnoredBenefits, setLocalIgnoredBenefits] = useState(ignoredBenefits);
  const [localScheduledBenefits, setLocalScheduledBenefits] = useState(scheduledBenefits);
  const [localTotalUnusedValue, setLocalTotalUnusedValue] = useState(totalUnusedValue);
  const [localTotalUsedValue, setLocalTotalUsedValue] = useState(totalUsedValue);

  const effectiveDashboardCards = useMemo((): DashboardCardSummary[] => {
    if (dashboardCards.length > 0) return dashboardCards;
    const byId = new Map<string, DashboardCardSummary>();
    for (const status of [
      ...localUpcomingBenefits,
      ...localCompletedBenefits,
      ...localScheduledBenefits,
      ...localIgnoredBenefits,
    ]) {
      const card = status.benefit.creditCard;
      if (!card || byId.has(card.id)) continue;
      byId.set(card.id, {
        id: card.id,
        name: card.name,
        displayName: card.displayName,
        issuer: card.issuer,
        lastFourDigits: card.lastFourDigits ?? null,
        nickname: card.nickname ?? null,
        playerLabel: resolveCardPlayerLabel(card),
        annualFee: card.annualFeeAmount ?? 0,
      });
    }
    return Array.from(byId.values());
  }, [
    dashboardCards,
    localUpcomingBenefits,
    localCompletedBenefits,
    localScheduledBenefits,
    localIgnoredBenefits,
  ]);

  const householdSummary = useMemo(
    () => summarizeHouseholdPlayers(effectiveDashboardCards),
    [effectiveDashboardCards]
  );

  const playerScopedUpcoming = useMemo(
    () => localUpcomingBenefits.filter((b) => matchesPlayerFilter(b.benefit.creditCard, playerFilter)),
    [localUpcomingBenefits, playerFilter]
  );
  const playerScopedCompleted = useMemo(
    () => localCompletedBenefits.filter((b) => matchesPlayerFilter(b.benefit.creditCard, playerFilter)),
    [localCompletedBenefits, playerFilter]
  );
  const playerScopedScheduled = useMemo(
    () => localScheduledBenefits.filter((b) => matchesPlayerFilter(b.benefit.creditCard, playerFilter)),
    [localScheduledBenefits, playerFilter]
  );
  const playerScopedIgnored = useMemo(
    () => localIgnoredBenefits.filter((b) => matchesPlayerFilter(b.benefit.creditCard, playerFilter)),
    [localIgnoredBenefits, playerFilter]
  );

  const displayedUnusedValue = useMemo(() => {
    if (playerFilter === ALL_PLAYERS_FILTER) return localTotalUnusedValue;
    return playerScopedUpcoming.reduce((sum, status) => {
      const max = Math.max(0, status.benefit.maxAmount ?? 0);
      const used = Math.max(0, status.usedAmount ?? 0);
      return sum + Math.max(0, max - used);
    }, 0);
  }, [playerFilter, localTotalUnusedValue, playerScopedUpcoming]);

  const displayedUsedValue = useMemo(() => {
    if (playerFilter === ALL_PLAYERS_FILTER) return localTotalUsedValue;
    return [...playerScopedUpcoming, ...playerScopedCompleted].reduce(
      (sum, status) => sum + resolveBenefitClaimedValue(status),
      0
    );
  }, [playerFilter, localTotalUsedValue, playerScopedUpcoming, playerScopedCompleted]);

  const displayedAnnualFees = useMemo(() => {
    if (playerFilter === ALL_PLAYERS_FILTER) return totalAnnualFees;
    if (effectiveDashboardCards.length > 0) {
      return effectiveDashboardCards
        .filter((card) => matchesPlayerFilter(card, playerFilter))
        .reduce((sum, card) => sum + card.annualFee, 0);
    }
    return cardLevelRoi
      .filter((row) => row.cardId !== null && matchesPlayerFilter(row, playerFilter))
      .reduce((sum, row) => sum + row.annualFee, 0);
  }, [playerFilter, totalAnnualFees, effectiveDashboardCards, cardLevelRoi]);

  // Recompute per-card claimed value from local benefits so ROI breakdown updates when user marks complete
  const cardLevelRoiLive = useMemo(() => {
    if (cardLevelRoi.length === 0) return [];
    const claimedByCard = new Map<string, number>();
    let customClaimed = 0;
    for (const status of [...localUpcomingBenefits, ...localCompletedBenefits]) {
      const used = resolveBenefitClaimedValue(status);
      const cardId = status.benefit.creditCard?.id;
      if (!cardId) {
        customClaimed += used;
        continue;
      }
      claimedByCard.set(cardId, (claimedByCard.get(cardId) ?? 0) + used);
    }
    return cardLevelRoi
      .filter((row) =>
        playerFilter === ALL_PLAYERS_FILTER
          ? true
          : row.cardId !== null && matchesPlayerFilter(row, playerFilter)
      )
      .map((row) => {
        const claimedValue = row.cardId ? (claimedByCard.get(row.cardId) ?? 0) : customClaimed;
        const netRoi = claimedValue - row.annualFee;
        return { ...row, claimedValue, netRoi };
      })
      .sort((a, b) => b.netRoi - a.netRoi || b.claimedValue - a.claimedValue);
  }, [cardLevelRoi, localUpcomingBenefits, localCompletedBenefits, playerFilter]);

  const nowMs = now.getTime();
  const reminderWindowDays = Math.max(1, notifyExpirationDays || 7);
  const reminderWindowEnd = nowMs + reminderWindowDays * 24 * 60 * 60 * 1000;
  const expiringReminderBenefitCount = localUpcomingBenefits.filter((status) => {
    const endTime = new Date(status.cycleEndDate).getTime();
    return Number.isFinite(endTime) && endTime >= nowMs && endTime <= reminderWindowEnd;
  }).length;
  const shouldShowReminderPrompt = cardCount > 0 && !notifyBenefitExpiration && expiringReminderBenefitCount > 0 && !isReminderPromptDismissed;

  const handleStatusChange = (statusId: string, newIsCompleted: boolean, newUsedAmount?: number) => {
    if (newIsCompleted) {
      // Moving from upcoming to completed
      const benefitToMove = localUpcomingBenefits.find(b => b.id === statusId);
      if (benefitToMove) {
        const maxAmount = benefitToMove.benefit.maxAmount || 0;
        const previousUsedAmount = benefitToMove.usedAmount ?? 0;
        const finalUsedAmount = newUsedAmount ?? maxAmount; // Default to full completion
        
        const updatedBenefit = { 
          ...benefitToMove, 
          isCompleted: true, 
          completedAt: new Date(),
          usedAmount: finalUsedAmount,
        };
        setLocalUpcomingBenefits(prev => prev.filter(b => b.id !== statusId));
        setLocalCompletedBenefits(prev => [...prev, updatedBenefit]);
        
        // Update totals: add the difference in usedAmount to totalUsedValue
        const addedValue = finalUsedAmount - previousUsedAmount;
        // Upcoming loses the remaining value, Used gains the added value
        setLocalTotalUnusedValue(prev => prev - (maxAmount - previousUsedAmount));
        setLocalTotalUsedValue(prev => prev + addedValue);
      }
    } else {
      // Moving from completed to upcoming (reset)
      const benefitToMove = localCompletedBenefits.find(b => b.id === statusId);
      if (benefitToMove) {
        const maxAmount = benefitToMove.benefit.maxAmount || 0;
        const previousUsedAmount = benefitToMove.usedAmount ?? maxAmount;
        
        const updatedBenefit = { 
          ...benefitToMove, 
          isCompleted: false, 
          completedAt: null,
          usedAmount: 0, // Reset to 0 when uncompleting
        };
        setLocalCompletedBenefits(prev => prev.filter(b => b.id !== statusId));
        setLocalUpcomingBenefits(prev => [...prev, updatedBenefit]);
        
        // Update totals
        setLocalTotalUsedValue(prev => prev - previousUsedAmount);
        setLocalTotalUnusedValue(prev => prev + maxAmount); // Full amount is now unused
      }
    }
  };

  // Handler for partial completion updates (doesn't move between tabs)
  const handlePartialCompletionChange = (statusId: string, newUsedAmount: number, isNowComplete: boolean) => {
    if (isNowComplete) {
      // Move to completed if now fully complete
      handleStatusChange(statusId, true, newUsedAmount);
    } else {
      const benefitToUpdate = localUpcomingBenefits.find((b) => b.id === statusId);
      if (!benefitToUpdate) return;
      const previousUsedAmount = benefitToUpdate.usedAmount ?? 0;
      const addedValue = newUsedAmount - previousUsedAmount;

      setLocalUpcomingBenefits((prev) =>
        prev.map((b) => (b.id === statusId ? { ...b, usedAmount: newUsedAmount } : b))
      );
      setLocalTotalUsedValue((v) => v + addedValue);
      setLocalTotalUnusedValue((v) => v - addedValue);
    }
  };

  const handleDeleteBenefit = (benefitId: string) => {
    // Remove from all lists based on benefit ID
    const findAndRemove = (list: DisplayBenefitStatus[]) => 
      list.filter(b => b.benefit.id !== benefitId);
    
    // Find the benefit to get its value for updating totals
    const allBenefits = [...localUpcomingBenefits, ...localCompletedBenefits, ...localIgnoredBenefits];
    const deletedBenefit = allBenefits.find(b => b.benefit.id === benefitId);
    
    if (deletedBenefit) {
      const maxAmount = deletedBenefit.benefit.maxAmount || 0;
      const usedAmount = deletedBenefit.usedAmount ?? 0;
      
      if (localUpcomingBenefits.some(b => b.benefit.id === benefitId)) {
        setLocalUpcomingBenefits(findAndRemove);
        // For upcoming: remove remaining unused value and any partial used value
        setLocalTotalUnusedValue(prev => prev - (maxAmount - usedAmount));
        setLocalTotalUsedValue(prev => prev - usedAmount);
      } else if (localCompletedBenefits.some(b => b.benefit.id === benefitId)) {
        setLocalCompletedBenefits(findAndRemove);
        // For completed: remove the used amount
        setLocalTotalUsedValue(prev => prev - usedAmount);
      }
    }
  };

  /**
   * Mirror the server-side tracking transition immediately in the dashboard.
   * AUTO_CLAIM claims the currently open row and moves it to Claimed; IGNORE
   * moves the row into the Ignored tab. Restoring an ignored row puts it back
   * into the tab dictated by its current cycle state.
   */
  const handleTrackingModeChange = (
    statusId: string,
    _previousMode: BenefitTrackingMode,
    mode: BenefitTrackingMode,
  ) => {
    const upcoming = localUpcomingBenefits.find((benefit) => benefit.id === statusId);
    const completed = localCompletedBenefits.find((benefit) => benefit.id === statusId);
    const ignored = localIgnoredBenefits.find((benefit) => benefit.id === statusId);
    const scheduled = localScheduledBenefits.find((benefit) => benefit.id === statusId);
    const status = upcoming ?? completed ?? ignored ?? scheduled;
    if (!status) return;

    const maxAmount = Math.max(0, status.benefit.maxAmount ?? 0);
    const usedAmount = Math.max(0, status.usedAmount ?? 0);
    const claimedAmount = resolveBenefitClaimedValue(status);

    if (mode === 'IGNORE') {
      setLocalUpcomingBenefits((items) => items.filter((item) => item.id !== statusId));
      setLocalCompletedBenefits((items) => items.filter((item) => item.id !== statusId));
      setLocalScheduledBenefits((items) => items.filter((item) => item.id !== statusId));
      setLocalIgnoredBenefits((items) => [...items.filter((item) => item.id !== statusId), { ...status, trackingMode: mode }]);

      if (upcoming) {
        setLocalTotalUnusedValue((value) => value - Math.max(0, maxAmount - usedAmount));
        setLocalTotalUsedValue((value) => value - usedAmount);
      } else if (completed) {
        setLocalTotalUsedValue((value) => value - claimedAmount);
      }
      return;
    }

    if (ignored) {
      const restoredStatus = { ...ignored, trackingMode: mode };
      setLocalIgnoredBenefits((items) => items.filter((item) => item.id !== statusId));
      let restoredToTrackedTab = false;
      const cycleStart = new Date(restoredStatus.cycleStartDate).getTime();
      const cycleEnd = new Date(restoredStatus.cycleEndDate).getTime();
      const cycleIsOpen = cycleStart <= Date.now() && cycleEnd >= Date.now();
      if (mode === 'AUTO_CLAIM' && !restoredStatus.isCompleted && cycleIsOpen) {
        setLocalCompletedBenefits((items) => [...items, {
          ...restoredStatus,
          isCompleted: true,
          completedAt: new Date(),
          usedAmount: maxAmount,
        }]);
        restoredToTrackedTab = true;
        setLocalTotalUnusedValue((value) => value - Math.max(0, maxAmount - usedAmount));
        setLocalTotalUsedValue((value) => value + Math.max(0, maxAmount - usedAmount));
      } else if (restoredStatus.isCompleted) {
        setLocalCompletedBenefits((items) => [...items, restoredStatus]);
        restoredToTrackedTab = true;
      } else if (cycleStart > Date.now()) {
        setLocalScheduledBenefits((items) => [...items, restoredStatus]);
        // Scheduled benefits do not contribute to current totals yet.
      } else if (cycleEnd >= Date.now()) {
        setLocalUpcomingBenefits((items) => [...items, restoredStatus]);
        restoredToTrackedTab = true;
      }
      if (restoredStatus.isCompleted) {
        setLocalTotalUsedValue((value) => value + claimedAmount);
      } else if (restoredToTrackedTab && mode !== 'AUTO_CLAIM') {
        setLocalTotalUnusedValue((value) => value + Math.max(0, maxAmount - usedAmount));
        setLocalTotalUsedValue((value) => value + usedAmount);
      }
      return;
    }

    // AUTO_CLAIM only changes the currently open cycle. Scheduled rows remain
    // scheduled until their cycle opens and the server materializes the claim.
    if (mode === 'AUTO_CLAIM' && upcoming && !status.isCompleted) {
      const claimedStatus: DisplayBenefitStatus = {
        ...status,
        isCompleted: true,
        completedAt: new Date(),
        usedAmount: maxAmount,
        trackingMode: mode,
      };
      setLocalUpcomingBenefits((items) => items.filter((item) => item.id !== statusId));
      setLocalCompletedBenefits((items) => [...items, claimedStatus]);
      setLocalTotalUnusedValue((value) => value - Math.max(0, maxAmount - usedAmount));
      setLocalTotalUsedValue((value) => value + Math.max(0, maxAmount - usedAmount));
      return;
    }

    // Keep the mode in the local row when no list transition is needed.
    const updateMode = (items: DisplayBenefitStatus[]) =>
      items.map((item) => item.id === statusId ? { ...item, trackingMode: mode } : item);
    setLocalUpcomingBenefits(updateMode);
    setLocalCompletedBenefits(updateMode);
    setLocalScheduledBenefits(updateMode);
  };



  const setCategoryView = () => setViewMode('category');
  const setCardView = () => setViewMode('card');

  // Filter benefits by search and filters
  const filterBenefits = (benefits: DisplayBenefitStatus[]): DisplayBenefitStatus[] => {
    return benefits.filter((status) => {
      const descMatch =
        !searchQuery.trim() ||
        status.benefit.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (status.benefit.creditCard?.name?.toLowerCase().includes(searchQuery.toLowerCase()) ?? false) ||
        (status.benefit.creditCard?.displayName?.toLowerCase().includes(searchQuery.toLowerCase()) ?? false) ||
        (status.benefit.creditCard?.lastFourDigits?.includes(searchQuery.trim()) ?? false) ||
        status.benefit.category.toLowerCase().includes(searchQuery.toLowerCase());
      const categoryMatch = !filterCategory || status.benefit.category === filterCategory;
      const cardKey = status.benefit.creditCard?.id ?? CUSTOM_BENEFITS_CARD_NAME;
      const cardMatch = !filterCardId || cardKey === filterCardId;
      return descMatch && categoryMatch && cardMatch;
    });
  };

  const sortBenefits = (benefits: DisplayBenefitStatus[]): DisplayBenefitStatus[] => {
    return [...benefits].sort((a, b) => {
      if (sortMode === 'value') {
        return (b.benefit.maxAmount || 0) - (a.benefit.maxAmount || 0)
          || new Date(a.cycleEndDate).getTime() - new Date(b.cycleEndDate).getTime();
      }

      if (sortMode === 'card') {
        const aCard = a.benefit.creditCard?.displayName ?? 'Custom Benefits';
        const bCard = b.benefit.creditCard?.displayName ?? 'Custom Benefits';
        return aCard.localeCompare(bCard)
          || new Date(a.cycleEndDate).getTime() - new Date(b.cycleEndDate).getTime();
      }

      return new Date(a.cycleEndDate).getTime() - new Date(b.cycleEndDate).getTime()
        || (b.benefit.maxAmount || 0) - (a.benefit.maxAmount || 0);
    });
  };

  // Get unique categories and cards from all benefits for filter dropdowns
  const allBenefitsForTab = useMemo(() => {
    switch (activeTab) {
      case 'upcoming':
        return playerScopedUpcoming;
      case 'completed':
        return playerScopedCompleted;
      case 'scheduled':
        return playerScopedScheduled;
      case 'ignored':
        return playerScopedIgnored;
      default:
        return [];
    }
  }, [activeTab, playerScopedUpcoming, playerScopedCompleted, playerScopedScheduled, playerScopedIgnored]);

  const uniqueCategories = useMemo(
    () => Array.from(new Set(allBenefitsForTab.map((b) => b.benefit.category))).sort(),
    [allBenefitsForTab]
  );
  const uniqueCards = useMemo(() => {
    const cards = new Map<string, string>();
    for (const benefit of allBenefitsForTab) {
      const card = benefit.benefit.creditCard;
      if (!card) {
        cards.set(CUSTOM_BENEFITS_CARD_NAME, CUSTOM_BENEFITS_CARD_NAME);
        continue;
      }
      cards.set(card.id, card.displayName);
    }

    return Array.from(cards.entries())
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => {
        if (a.id === CUSTOM_BENEFITS_CARD_NAME) return -1;
        if (b.id === CUSTOM_BENEFITS_CARD_NAME) return 1;
        return a.label.localeCompare(b.label);
      });
  }, [allBenefitsForTab]);

  const hasActiveFilters =
    searchQuery.trim() ||
    filterCategory ||
    filterCardId ||
    filterFrequency !== 'ALL' ||
    freeNightOnly ||
    playerFilter !== ALL_PLAYERS_FILTER;
  const clearFilters = () => {
    setSearchQuery('');
    setFilterCategory('');
    setFilterCardId('');
    setFilterFrequency('ALL');
    setFreeNightOnly(false);
    setPlayerFilter(ALL_PLAYERS_FILTER);
  };

  const applyPowerUserFilters = (benefits: DisplayBenefitStatus[]): DisplayBenefitStatus[] => {
    return applyBenefitDashboardFilters(benefits, {
      frequency: filterFrequency,
      freeNightOnly,
      playerFilter,
    });
  };

  // Group benefits by category
  const groupBenefitsByCategory = (benefits: DisplayBenefitStatus[]) => {
    const grouped = benefits.reduce((acc, benefit) => {
      const category = benefit.benefit.category;
      if (!acc[category]) {
        acc[category] = [];
      }
      acc[category].push(benefit);
      return acc;
    }, {} as Record<string, DisplayBenefitStatus[]>);

    // Sort categories by total value (descending)
    return Object.entries(grouped).sort(([, a], [, b]) => {
      const aTotal = a.reduce((sum, benefit) => sum + (benefit.benefit.maxAmount || 0), 0);
      const bTotal = b.reduce((sum, benefit) => sum + (benefit.benefit.maxAmount || 0), 0);
      return bTotal - aTotal;
    });
  };

  // Group benefits by credit card (handles null creditCard for custom benefits).
  // Use card IDs as group keys so multiple copies of the same card stay distinct even
  // if they share the same card name or nickname.
  const groupBenefitsByCard = (benefits: DisplayBenefitStatus[]) => {
    const grouped = benefits.reduce((acc, benefit) => {
      const card = benefit.benefit.creditCard;
      const cardGroupKey = card?.id ?? CUSTOM_BENEFITS_CARD_NAME;
      const cardGroupLabel = card?.displayName || CUSTOM_BENEFITS_CARD_NAME;
      if (!acc[cardGroupKey]) {
        acc[cardGroupKey] = { label: cardGroupLabel, benefits: [] };
      }
      acc[cardGroupKey].benefits.push(benefit);
      return acc;
    }, {} as Record<string, { label: string; benefits: DisplayBenefitStatus[] }>);

    // Keep card groups stable as benefits move between dashboard tabs.
    return Object.entries(grouped).sort(([keyA, a], [keyB, b]) => {
      if (keyA === CUSTOM_BENEFITS_CARD_NAME) return -1;
      if (keyB === CUSTOM_BENEFITS_CARD_NAME) return 1;
      return a.label.localeCompare(b.label) || keyA.localeCompare(keyB);
    });
  };

  const renderScheduledBenefitsList = (benefits: DisplayBenefitStatus[]) => {
    if (benefits.length === 0) {
      return (
        <div className="tensegrity-panel px-6 py-10 text-center">
          <p className="text-sm text-muted-foreground">No scheduled benefits.</p>
        </div>
      );
    }

    // Sort by start date (soonest first)
    const sortedBenefits = [...benefits].sort((a, b) => 
      new Date(a.cycleStartDate).getTime() - new Date(b.cycleStartDate).getTime()
    );

    return (
      <div className="tensegrity-panel divide-y divide-border overflow-hidden">
        {sortedBenefits.map(status => (
          <BenefitCardClient 
            key={status.id} 
            status={status} 
            onStatusChange={handleStatusChange} 
            onDelete={handleDeleteBenefit}
            onPartialCompletionChange={handlePartialCompletionChange}
            onTrackingModeChange={handleTrackingModeChange}
            isScheduled={true}
          />
        ))}
      </div>
    );
  };

  const renderEmptyBenefitsState = () => {
    if (activeTab === 'upcoming' && cardCount === 0) {
      return (
        <div className="tensegrity-panel overflow-hidden">
          <div className="border-b border-border px-5 py-4">
            <h2 className="font-display text-lg font-semibold text-foreground">
              Add your first card
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Connect an AI agent to import statements and manage perks automatically, or add cards manually.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-px bg-border sm:grid-cols-2">
            <div className="flex flex-col justify-between gap-4 bg-card p-5">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <CommandLineIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span>Connect an AI agent</span>
                </div>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  Authorize the local CLI or MCP server via browser approval so your agent can track and reconcile credits for you.
                </p>
              </div>
              <div>
                <Link
                  href="/settings/agents"
                  className="tensegrity-btn-primary min-h-9 px-4 text-xs"
                >
                  Connect an AI agent
                </Link>
              </div>
            </div>
            <div className="flex flex-col justify-between gap-4 bg-card p-5">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <CreditCardIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span>Add cards manually</span>
                </div>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  Choose cards from the catalog to generate recurring benefit checklists, reset windows, and reminders.
                </p>
              </div>
              <div>
                <Link
                  href="/cards/new"
                  className="tensegrity-btn-secondary min-h-9 px-4 text-xs"
                >
                  Add your first card
                </Link>
              </div>
            </div>
          </div>
        </div>
      );
    }

    const copyByTab: Record<string, { title: string; description: string; showAddAction?: boolean }> = {
      upcoming: {
        title: 'No upcoming benefits',
        description: "You don't have any upcoming benefits. Add some credit cards to get started!",
        showAddAction: true,
      },
      completed: {
        title: 'No completed benefits yet',
        description: 'Mark benefits as complete when you use them to track your ROI.',
      },
      ignored: {
        title: 'No ignored benefits',
        description: 'Benefits you choose to ignore will appear here for review and restoration.',
      },
    };
    const copy = copyByTab[activeTab] || copyByTab.upcoming;

    return (
      <div className="tensegrity-panel px-6 py-10 text-center">
        <h3 className="text-base font-semibold text-foreground">{copy.title}</h3>
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-muted-foreground">
          {copy.description}
        </p>
        {copy.showAddAction && (
          <div className="mt-5">
            <Link href="/cards/new" className="tensegrity-btn-primary min-h-9 px-4 text-xs">
              Add Credit Card
            </Link>
          </div>
        )}
      </div>
    );
  };

  const renderCategoryView = (benefits: DisplayBenefitStatus[]) => {
    if (benefits.length === 0) {
      return renderEmptyBenefitsState();
    }

    const categorizedBenefits = groupBenefitsByCategory(benefits);
    
    return (
      <div className="space-y-4">
        {categorizedBenefits.map(([category, categoryBenefits]) => (
          <CategoryBenefitsGroup
            key={category}
            category={category}
            benefits={categoryBenefits}
            onStatusChange={handleStatusChange}
            onDelete={handleDeleteBenefit}
            onPartialCompletionChange={handlePartialCompletionChange}
            onTrackingModeChange={handleTrackingModeChange}
            isIgnoredView={activeTab === 'ignored'}
          />
        ))}
      </div>
    );
  };

  const renderCardView = (benefits: DisplayBenefitStatus[]) => {
    if (benefits.length === 0) {
      return renderEmptyBenefitsState();
    }

    const cardGroupedBenefits = groupBenefitsByCard(benefits);
    
    return (
      <div className="space-y-4">
        {cardGroupedBenefits.map(([cardKey, group]) => (
          <CategoryBenefitsGroup
            key={cardKey}
            category={group.label}
            iconCategory="credit_card"
            benefits={group.benefits}
            onStatusChange={handleStatusChange}
            onDelete={handleDeleteBenefit}
            onPartialCompletionChange={handlePartialCompletionChange}
            onTrackingModeChange={handleTrackingModeChange}
            isIgnoredView={activeTab === 'ignored'}
          />
        ))}
      </div>
    );
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Benefits Dashboard"
        description="Prioritize what expires soon, record claimed value, and keep annual fees honest."
      >
        <Link
          href="/settings/agents"
          className="inline-flex min-h-10 items-center gap-2 rounded-[2px] border border-border bg-card px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
        >
          <CommandLineIcon className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Agent Sync &amp; CLI</span>
        </Link>
        <Link
          href="/benefits/custom"
          className="tensegrity-btn-primary min-h-10 px-4"
        >
          Add custom
        </Link>
      </PageHeader>

      <HouseholdPlayerBar
        summary={householdSummary}
        activePlayer={playerFilter}
        onSelectPlayer={(next) => {
          setPlayerFilter(next);
          setFilterCardId('');
        }}
        className="mb-4"
      />

      {shouldShowReminderPrompt && (
        <div className="mb-4 rounded-[2px] border border-stamp/40 bg-stamp-wash/50 p-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[2px] border border-stamp/35 bg-card text-stamp">
              <BellAlertIcon className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-foreground">
                Turn on benefit expiration reminders
              </h2>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">
                You have <span className="font-mono font-semibold text-stamp tabular-nums">{expiringReminderBenefitCount}</span> benefit{expiringReminderBenefitCount === 1 ? '' : 's'} expiring in the next <span className="font-mono tabular-nums">{reminderWindowDays}</span> day{reminderWindowDays === 1 ? '' : 's'}. Enable reminder emails so they do not slip by.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link
                  href="/settings/notifications#notifyBenefitExpiration"
                  className="tensegrity-btn-primary !min-h-8 !px-3.5 !py-1 !text-xs"
                >
                  Enable reminders
                </Link>
                <button
                  type="button"
                  onClick={() => setIsReminderPromptDismissed(true)}
                  className="tensegrity-btn-secondary !min-h-8 !px-3.5 !py-1 !text-xs"
                >
                  Dismiss
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsReminderPromptDismissed(true)}
              className="rounded-[2px] p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Dismiss reminder prompt"
            >
              <XMarkIcon className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Equilibrium Verdict Strip */}
      <div className="mb-4 overflow-hidden rounded-[2px] border border-border bg-border">
        <div className="grid grid-cols-2 gap-px lg:grid-cols-4">
          {(() => {
            const fmt = (n: number) =>
              `$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
            const netRoi = displayedUsedValue - displayedAnnualFees;
            return [
              {
                label: 'Claimed YTD',
                value: fmt(displayedUsedValue),
                detail: 'Recorded as used this year',
                tone: 'text-visa',
              },
              {
                label: 'Remaining',
                value: fmt(displayedUnusedValue),
                detail: 'Open in current cycles',
                tone: 'text-foreground',
              },
              {
                label: 'Annual Fees',
                value: fmt(displayedAnnualFees),
                detail: 'Tracked annual card load',
                tone: 'text-foreground',
              },
              {
                label: 'Net ROI',
                value: `${netRoi >= 0 ? '+' : '\u2212'}${fmt(netRoi)}`,
                detail: `${fmt(displayedUsedValue)} claimed vs ${fmt(displayedAnnualFees)} fees`,
                tone: netRoi > 0 ? 'text-visa' : 'text-foreground',
              },
            ].map((metric) => (
              <div key={metric.label} className="bg-card px-4 py-3.5">
                <p className="field-label">{metric.label}</p>
                <p className={`font-display mt-1 text-xl font-semibold tabular-nums tracking-tight sm:text-2xl ${metric.tone}`}>
                  {metric.value}
                </p>
                <p className="mt-1 font-mono text-[11px] tabular-nums text-muted-foreground">
                  {metric.detail}
                </p>
              </div>
            ));
          })()}
        </div>
      </div>

      {/* Card-level ROI breakdown (collapsible) */}
      {cardLevelRoiLive.length > 0 && (
        <div className="tensegrity-panel mb-4 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowRoiBreakdown(prev => !prev)}
            className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors hover:bg-muted/40"
            aria-expanded={showRoiBreakdown}
            aria-controls="roi-by-card-list"
          >
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h2 className="text-sm font-semibold text-foreground">ROI by card</h2>
              <p className="text-xs text-muted-foreground">Claimed value vs annual fee per card</p>
            </div>
            <ChevronRightIcon
              className={`h-4 w-4 text-muted-foreground transition-transform duration-150 ${showRoiBreakdown ? 'rotate-90' : ''}`}
            />
          </button>
          {showRoiBreakdown && (
            <ul id="roi-by-card-list" className="divide-y divide-border border-t border-border" role="region" aria-label="ROI by card breakdown">
              {cardLevelRoiLive.map((row) => (
                <li key={row.cardName} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <span className="truncate font-medium text-foreground">{row.cardDisplayName}</span>
                  <div className="flex items-center gap-4 font-mono text-xs tabular-nums sm:text-[13px]">
                    <span className="text-muted-foreground">
                      ${row.claimedValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} claimed
                    </span>
                    <span className="text-muted-foreground">
                      ${row.annualFee.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} fee
                    </span>
                    <span
                      className={`font-semibold ${
                        row.netRoi > 0 ? 'text-visa' : 'text-foreground'
                      }`}
                    >
                      {row.netRoi >= 0 ? '+' : '\u2212'}${Math.abs(row.netRoi).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Tabs + View mode toggle */}
      <div className="mb-4 flex flex-col gap-3 border-b border-border sm:flex-row sm:items-center sm:justify-between">
        <div className="overflow-x-auto">
          <nav className="-mb-px flex min-w-max gap-5" aria-label="Tabs">
            <button
              type="button"
              onClick={() => setActiveTab('upcoming')}
              className={`flex-shrink-0 border-b-2 px-1 py-2.5 text-sm font-semibold tabular-nums transition-colors ${
                activeTab === 'upcoming'
                  ? 'border-foreground text-foreground'
                  : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
              }`}
            >
              Upcoming ({playerScopedUpcoming.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('completed')}
              className={`flex-shrink-0 border-b-2 px-1 py-2.5 text-sm font-semibold tabular-nums transition-colors ${
                activeTab === 'completed'
                  ? 'border-foreground text-foreground'
                  : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
              }`}
            >
              Claimed ({playerScopedCompleted.length})
            </button>
            {playerScopedScheduled.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('scheduled')}
                className={`flex-shrink-0 border-b-2 px-1 py-2.5 text-sm font-semibold tabular-nums transition-colors ${
                  activeTab === 'scheduled'
                    ? 'border-foreground text-foreground'
                    : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
                }`}
              >
                Scheduled ({playerScopedScheduled.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('ignored')}
              className={`flex-shrink-0 border-b-2 px-1 py-2.5 text-sm font-semibold tabular-nums transition-colors ${
                activeTab === 'ignored'
                  ? 'border-foreground text-foreground'
                  : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
              }`}
            >
              Ignored ({playerScopedIgnored.length})
            </button>
          </nav>
        </div>

        <div className="mb-2 inline-flex self-start rounded-[2px] border border-border bg-muted p-0.5 sm:mb-1.5 sm:self-auto" role="group" aria-label="Group benefits">
          <button
            type="button"
            aria-pressed={viewMode === 'card'}
            onClick={setCardView}
            className={`rounded-[2px] px-3 py-1.5 text-xs font-semibold transition-colors ${
              viewMode === 'card'
                ? 'bg-card text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Group by Card
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'category'}
            onClick={setCategoryView}
            className={`rounded-[2px] px-3 py-1.5 text-xs font-semibold transition-colors ${
              viewMode === 'category'
                ? 'bg-card text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Group by Category
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="tensegrity-panel mb-5 space-y-3 p-3">
        <div className="flex flex-col gap-2 lg:flex-row">
          <div className="relative flex-1">
            <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search benefits, cards, categories..."
              className="h-10 w-full rounded-[2px] border border-input bg-background pl-9 pr-4 text-base text-foreground placeholder:text-muted-foreground focus:border-stamp focus:outline-none focus:ring-1 focus:ring-stamp/30 sm:text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <label htmlFor="sort-benefits" className="sr-only">Sort benefits</label>
            <select
              id="sort-benefits"
              aria-label="Sort benefits"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as typeof sortMode)}
              className="h-10 rounded-[2px] border border-input bg-background px-3 text-base text-foreground focus:border-stamp focus:outline-none focus:ring-1 focus:ring-stamp/30 sm:text-sm"
            >
              <option value="expires">Expires soon</option>
              <option value="value">Highest value</option>
              <option value="card">Card name</option>
            </select>
            <label htmlFor="filter-frequency" className="sr-only">Filter by frequency</label>
            <select
              id="filter-frequency"
              aria-label="Filter by frequency"
              value={filterFrequency}
              onChange={(e) => setFilterFrequency(e.target.value as BenefitDashboardFrequency)}
              className="h-10 rounded-[2px] border border-input bg-background px-3 text-base text-foreground focus:border-stamp focus:outline-none focus:ring-1 focus:ring-stamp/30 sm:text-sm"
            >
              <option value="ALL">All cycles</option>
              <option value="WEEKLY">Weekly</option>
              <option value="MONTHLY">Monthly</option>
              <option value="QUARTERLY">Quarterly</option>
              <option value="YEARLY">Yearly</option>
              <option value="ONE_TIME">One-time</option>
            </select>
            <button
              type="button"
              onClick={() => setFreeNightOnly((value) => !value)}
              className={`inline-flex h-10 items-center justify-center rounded-[2px] border px-3 text-sm font-medium transition-colors ${
                freeNightOnly
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-foreground hover:border-foreground/50 hover:bg-muted/60'
              }`}
              aria-pressed={freeNightOnly}
            >
              Free Night / Cert
            </button>
            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-[2px] border px-3.5 text-sm font-medium transition-colors ${
                showFilters || hasActiveFilters
                  ? 'border-foreground/60 bg-accent text-foreground'
                  : 'border-border bg-background text-foreground hover:border-foreground/50 hover:bg-muted/60'
              }`}
            >
              <FunnelIcon className="h-4 w-4" />
              Filters
              {hasActiveFilters && (
                <span className="inline-flex items-center justify-center rounded-[2px] bg-primary px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-primary-foreground">
                  on
                </span>
              )}
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex h-10 items-center justify-center rounded-[2px] border border-transparent px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground"
                title="Clear filters"
              >
                <XMarkIcon className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
        {showFilters && (
          <div className="grid gap-3 rounded-[2px] border border-border bg-muted/40 p-3 sm:grid-cols-2">
            <div>
              <label htmlFor="filter-category" className="field-label mb-1.5 block">
                Category
              </label>
              <select
                id="filter-category"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="block h-10 w-full rounded-[2px] border border-input bg-background px-3 text-base text-foreground focus:border-stamp focus:outline-none focus:ring-1 focus:ring-stamp/30 sm:text-sm"
              >
                <option value="">All categories</option>
                {uniqueCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="filter-card" className="field-label mb-1.5 block">
                Card
              </label>
              <select
                id="filter-card"
                value={filterCardId}
                onChange={(e) => setFilterCardId(e.target.value)}
                className="block h-10 w-full rounded-[2px] border border-input bg-background px-3 text-base text-foreground focus:border-stamp focus:outline-none focus:ring-1 focus:ring-stamp/30 sm:text-sm"
              >
                <option value="">All cards</option>
                {uniqueCards.map((card) => (
                  <option key={card.id} value={card.id}>
                    {card.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Tab Content */}
      <div>
        {activeTab === 'upcoming' && (
          <section>
            {viewMode === 'category' ? renderCategoryView(sortBenefits(applyPowerUserFilters(filterBenefits(playerScopedUpcoming)))) : renderCardView(sortBenefits(applyPowerUserFilters(filterBenefits(playerScopedUpcoming))))}
          </section>
        )}
        {activeTab === 'completed' && (
          <section>
            {viewMode === 'category' ? renderCategoryView(sortBenefits(applyPowerUserFilters(filterBenefits(playerScopedCompleted)))) : renderCardView(sortBenefits(applyPowerUserFilters(filterBenefits(playerScopedCompleted))))}
          </section>
        )}
        {activeTab === 'scheduled' && (
          <section>
            <div className="mb-4 rounded-[2px] border border-border bg-card px-4 py-3">
              <p className="text-sm text-muted-foreground">
                These benefits are scheduled to start in the future. They will appear in &quot;Upcoming&quot; once their start date arrives.
              </p>
            </div>
            {renderScheduledBenefitsList(sortBenefits(applyPowerUserFilters(filterBenefits(playerScopedScheduled))))}
          </section>
        )}
        {activeTab === 'ignored' && (
          <section>
            <div className="mb-4 rounded-[2px] border border-border bg-card px-4 py-3">
              <p className="text-sm text-muted-foreground">
                These benefits are excluded from tracking and totals. Choose a different tracking mode on a benefit to restore it.
              </p>
            </div>
            {viewMode === 'category'
              ? renderCategoryView(sortBenefits(applyPowerUserFilters(filterBenefits(playerScopedIgnored))))
              : renderCardView(sortBenefits(applyPowerUserFilters(filterBenefits(playerScopedIgnored))))}
          </section>
        )}
      </div>
    </div>
  );
}
