// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import { useState, useMemo } from 'react';
import BenefitCardClient from '@/components/BenefitCardClient';
import CategoryBenefitsGroup from '@/components/CategoryBenefitsGroup';
import EmptyState from '@/components/ui/EmptyState';
import PageHeader from '@/components/ui/PageHeader';
import HouseholdPlayerBar from '@/components/HouseholdPlayerBar';
import StatementReconcilerDrawer from '@/components/StatementReconcilerDrawer';
import Link from 'next/link';
import { BellAlertIcon, MagnifyingGlassIcon, FunnelIcon, XMarkIcon, ChevronRightIcon, DocumentArrowUpIcon } from '@heroicons/react/24/outline';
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
} from '@/lib/household-players';
import type { BenefitTrackingMode } from '@/lib/benefit-tracking-modes';
import type { StatementReconcileApplyResult } from '@/lib/statement-reconciler/types';
import YearEndRescueBanner, { summarizeYearEndRescue } from '@/components/YearEndRescueBanner';
import { closesAtYearEnd } from '@/lib/year-end-rescue';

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
  initialRescueOnly?: boolean;
  initialPlayerFilter?: string;
  initialReconcilerOpen?: boolean;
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
  initialRescueOnly = false,
  initialPlayerFilter = ALL_PLAYERS_FILTER,
  initialReconcilerOpen = false,
}: BenefitsDisplayProps) {
  const [activeTab, setActiveTab] = useState('upcoming');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterCardId, setFilterCardId] = useState('');
  const [filterFrequency, setFilterFrequency] = useState<BenefitDashboardFrequency>('ALL');
  const [freeNightOnly, setFreeNightOnly] = useState(false);
  const [playerFilter, setPlayerFilter] = useState<string>(initialPlayerFilter);
  const [showReconciler, setShowReconciler] = useState<boolean>(initialReconcilerOpen);
  const [showFilters, setShowFilters] = useState(false);
  const [showRoiBreakdown, setShowRoiBreakdown] = useState(false);
  const [isReminderPromptDismissed, setIsReminderPromptDismissed] = useState(false);

  const [viewMode, setViewMode] = useState<'category' | 'card'>('card');
  const [rescueOnly, setRescueOnly] = useState(initialRescueOnly);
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



  const handleReconcilerAppliedClaims = (
    updatedStatuses: StatementReconcileApplyResult['updatedStatuses']
  ) => {
    for (const updated of updatedStatuses) {
      if (updated.isCompleted) {
        handleStatusChange(updated.benefitStatusId, true, updated.usedAmount);
      } else {
        handlePartialCompletionChange(updated.benefitStatusId, updated.usedAmount, false);
      }
    }
  };

  const rescueSummary = useMemo(
    () => summarizeYearEndRescue(playerScopedUpcoming, now),
    [playerScopedUpcoming, now]
  );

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
      const rescueMatch = !rescueOnly || closesAtYearEnd(status.cycleEndDate, now.getUTCFullYear());
      return descMatch && categoryMatch && cardMatch && rescueMatch;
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
        <div className="text-center py-12">
          <p className="text-muted-foreground">No scheduled benefits.</p>
        </div>
      );
    }

    // Sort by start date (soonest first)
    const sortedBenefits = [...benefits].sort((a, b) => 
      new Date(a.cycleStartDate).getTime() - new Date(b.cycleStartDate).getTime()
    );

    return (
      <div className="space-y-4">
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

  const renderCategoryView = (benefits: DisplayBenefitStatus[]) => {
    if (benefits.length === 0) {
      const emptyStateProps = {
        upcoming: cardCount === 0 ? {
          icon: 'credit-card' as const,
          title: 'Add your first card',
          description: 'Choose a card to create your benefit checklist. Recurring credits, reset windows, and reminders will appear here.',
          actionLabel: 'Add your first card',
          actionHref: '/cards/new',
          secondaryActionLabel: 'Browse supported cards',
          secondaryActionHref: '/cards/browse',
        } : {
          icon: 'clock' as const,
          title: 'No upcoming benefits',
          description: 'Add credit cards with benefits to start tracking your rewards and credits.',
          actionLabel: 'Add Your First Card',
          actionHref: '/cards/new',
        },
        completed: {
          icon: 'check' as const,
          title: 'No completed benefits yet',
          description: 'Mark benefits as complete when you use them to track your ROI.',
        },
        ignored: {
          icon: 'clock' as const,
          title: 'No ignored benefits',
          description: 'Benefits you choose to ignore will appear here for review and restoration.',
        },
      };
      const props = emptyStateProps[activeTab as keyof typeof emptyStateProps] || emptyStateProps.upcoming;
      return <EmptyState {...props} />;
    }

    const categorizedBenefits = groupBenefitsByCategory(benefits);
    
    return (
      <div className="space-y-6">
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
      const emptyStateProps = {
        upcoming: cardCount === 0 ? {
          icon: 'credit-card' as const,
          title: 'Add your first card',
          description: 'Choose a card to create your benefit checklist. Recurring credits, reset windows, and reminders will appear here.',
          actionLabel: 'Add your first card',
          actionHref: '/cards/new',
          secondaryActionLabel: 'Browse supported cards',
          secondaryActionHref: '/cards/browse',
        } : {
          icon: 'credit-card' as const,
          title: 'No Benefits Available',
          description: "You don't have any upcoming benefits. Add some credit cards to get started!",
          actionLabel: 'Add Credit Card',
          actionHref: '/cards/new',
        },
        completed: {
          icon: 'check' as const,
          title: 'No Benefits Available',
          description: 'No completed benefits yet. Start using your credit card benefits!',
        },
        ignored: {
          icon: 'clock' as const,
          title: 'No ignored benefits',
          description: 'Benefits you choose to ignore will appear here for review and restoration.',
        },
      };
      const props = emptyStateProps[activeTab as keyof typeof emptyStateProps] || emptyStateProps.upcoming;
      return <EmptyState {...props} />;
    }

    const cardGroupedBenefits = groupBenefitsByCard(benefits);
    
    return (
      <div className="space-y-6">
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
        <button
          type="button"
          onClick={() => setShowReconciler(true)}
          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-sm font-semibold text-foreground shadow-xs transition-colors hover:bg-muted"
        >
          <DocumentArrowUpIcon className="h-4 w-4" aria-hidden="true" />
          Reconcile statement
        </button>
        <Link
          href="/benefits/how-to-use"
          className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border bg-card px-3.5 text-sm font-semibold text-foreground shadow-xs transition-colors hover:bg-muted"
        >
          How-to guides
        </Link>
        <Link
          href="/benefits/custom"
          className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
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
        className="mb-5"
      />

      {rescueSummary && (
        <YearEndRescueBanner
          summary={rescueSummary}
          rescueOnly={rescueOnly}
          activePlayer={playerFilter}
          onOpenReconciler={() => setShowReconciler(true)}
          onToggle={() => {
            setRescueOnly((current) => !current);
            setActiveTab('upcoming');
          }}
        />
      )}

      {shouldShowReminderPrompt && (
        <div className="mb-5 rounded-xl border border-amber-500/30 bg-amber-500/8 p-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300">
              <BellAlertIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-foreground">
                Turn on benefit expiration reminders
              </h2>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">
                You have {expiringReminderBenefitCount} benefit{expiringReminderBenefitCount === 1 ? '' : 's'} expiring in the next {reminderWindowDays} day{reminderWindowDays === 1 ? '' : 's'}. Enable reminder emails so they do not slip by.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link
                  href="/settings/notifications#notifyBenefitExpiration"
                  className="inline-flex min-h-9 items-center justify-center rounded-lg bg-primary px-3.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  Enable reminders
                </Link>
                <button
                  type="button"
                  onClick={() => setIsReminderPromptDismissed(true)}
                  className="inline-flex min-h-9 items-center justify-center rounded-lg border border-border bg-card px-3.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
                >
                  Dismiss
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsReminderPromptDismissed(true)}
              className="rounded-lg p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Dismiss reminder prompt"
            >
              <XMarkIcon className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {(() => {
          const fmt = (n: number) =>
            `$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
          const netRoi = displayedUsedValue - displayedAnnualFees;
          return [
            {
              label: 'Upcoming Benefits',
              value: fmt(displayedUnusedValue),
              detail: 'Still available this cycle',
              tone: 'text-foreground',
            },
            {
              label: 'Claimed Benefits',
              value: fmt(displayedUsedValue),
              detail: 'Recorded as used this year',
              tone: 'text-visa',
            },
            {
              label: 'Annual Fee ROI',
              value: `${netRoi >= 0 ? '+' : '−'}${fmt(netRoi)}`,
              detail: `${fmt(displayedUsedValue)} claimed vs ${fmt(displayedAnnualFees)} fees`,
              tone: netRoi >= 0 ? 'text-visa' : 'text-stamp',
            },
          ].map((metric) => (
            <div key={metric.label} className="rounded-xl border border-border bg-card p-4 shadow-xs">
              <p className="text-xs font-medium text-muted-foreground">{metric.label}</p>
              <p className={`mt-1.5 text-2xl font-bold tabular-nums tracking-tight ${metric.tone}`}>
                {metric.value}
              </p>
              <p className="mt-1.5 text-xs text-muted-foreground tabular">{metric.detail}</p>
            </div>
          ));
        })()}
      </div>

      {/* Card-level ROI breakdown (collapsible) */}
      {cardLevelRoiLive.length > 0 && (
        <div className="mb-5 overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          <button
            type="button"
            onClick={() => setShowRoiBreakdown(prev => !prev)}
            className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-muted/40"
            aria-expanded={showRoiBreakdown}
            aria-controls="roi-by-card-list"
          >
            <div>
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
                <li key={row.cardName} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm tabular">
                  <span className="truncate font-medium text-foreground">{row.cardDisplayName}</span>
                  <div className="flex items-center gap-4 text-xs sm:text-sm">
                    <span className="text-muted-foreground">
                      ${row.claimedValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} claimed
                    </span>
                    <span className="text-muted-foreground">
                      ${row.annualFee.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} fee
                    </span>
                    <span
                      className={`font-semibold ${
                        row.netRoi >= 0 ? 'text-visa' : 'text-stamp'
                      }`}
                    >
                      {row.netRoi >= 0 ? '+' : '−'}${Math.abs(row.netRoi).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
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
              className={`flex-shrink-0 border-b-2 px-1 py-3 text-sm font-semibold transition-colors ${
                activeTab === 'upcoming'
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
              }`}
            >
              Upcoming ({playerScopedUpcoming.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('completed')}
              className={`flex-shrink-0 border-b-2 px-1 py-3 text-sm font-semibold transition-colors ${
                activeTab === 'completed'
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
              }`}
            >
              Claimed ({playerScopedCompleted.length})
            </button>
            {playerScopedScheduled.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('scheduled')}
                className={`flex-shrink-0 border-b-2 px-1 py-3 text-sm font-semibold transition-colors ${
                  activeTab === 'scheduled'
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
                }`}
              >
                Scheduled ({playerScopedScheduled.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('ignored')}
              className={`flex-shrink-0 border-b-2 px-1 py-3 text-sm font-semibold transition-colors ${
                activeTab === 'ignored'
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
              }`}
            >
              Ignored ({playerScopedIgnored.length})
            </button>
          </nav>
        </div>

        <div className="mb-2 inline-flex self-start rounded-lg border border-border bg-muted p-0.5 sm:mb-1.5 sm:self-auto" role="group" aria-label="Group benefits">
          <button
            type="button"
            aria-pressed={viewMode === 'card'}
            onClick={setCardView}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              viewMode === 'card'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Group by Card
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'category'}
            onClick={setCategoryView}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              viewMode === 'category'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Group by Category
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="mb-5 space-y-3 rounded-xl border border-border bg-card p-3 shadow-xs">
        <div className="flex flex-col gap-2.5 lg:flex-row">
          <div className="relative flex-1">
            <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search benefits, cards, categories..."
              className="h-10 w-full rounded-lg border border-input bg-background pl-9 pr-4 text-base text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/25 sm:text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <label htmlFor="sort-benefits" className="sr-only">Sort benefits</label>
            <select
              id="sort-benefits"
              aria-label="Sort benefits"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as typeof sortMode)}
              className="h-10 rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/25"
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
              className="h-10 rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/25"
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
              className={`inline-flex h-10 items-center justify-center rounded-lg border px-3 text-sm font-medium transition-colors ${
                freeNightOnly
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-foreground hover:bg-muted'
              }`}
              aria-pressed={freeNightOnly}
            >
              Free Night / Cert
            </button>
            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border px-3.5 text-sm font-medium transition-colors ${
                showFilters || hasActiveFilters
                  ? 'border-primary bg-accent text-foreground'
                  : 'border-border bg-background text-foreground hover:bg-muted'
              }`}
            >
              <FunnelIcon className="h-4 w-4" />
              Filters
              {hasActiveFilters && (
                <span className="inline-flex items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                  on
                </span>
              )}
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex h-10 items-center justify-center rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                title="Clear filters"
              >
                <XMarkIcon className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
        {showFilters && (
          <div className="grid gap-3 rounded-lg border border-border bg-muted/40 p-3 sm:grid-cols-2">
            <div>
              <label htmlFor="filter-category" className="mb-1 block text-xs font-medium text-muted-foreground">
                Category
              </label>
              <select
                id="filter-category"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="block h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground"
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
              <label htmlFor="filter-card" className="mb-1 block text-xs font-medium text-muted-foreground">
                Card
              </label>
              <select
                id="filter-card"
                value={filterCardId}
                onChange={(e) => setFilterCardId(e.target.value)}
                className="block h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground"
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
            <div className="mb-4 rounded-xl border border-border bg-card p-4 shadow-sm shadow-black/[0.03]">
              <p className="text-sm text-muted-foreground">
                These benefits are scheduled to start in the future. They will appear in &quot;Upcoming&quot; once their start date arrives.
              </p>
            </div>
            {renderScheduledBenefitsList(sortBenefits(applyPowerUserFilters(filterBenefits(playerScopedScheduled))))}
          </section>
        )}
        {activeTab === 'ignored' && (
          <section>
            <div className="mb-4 rounded-xl border border-border bg-card p-4 shadow-sm shadow-black/[0.03]">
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

      <StatementReconcilerDrawer
        open={showReconciler}
        onClose={() => setShowReconciler(false)}
        cards={effectiveDashboardCards}
        householdSummary={householdSummary}
        initialPlayerFilter={playerFilter}
        onAppliedClaims={handleReconcilerAppliedClaims}
      />
    </div>
  );
}
