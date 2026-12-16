// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
/**
 * Optional provenance and lifecycle metadata for Catalog definitions.
 *
 * `effectiveFrom`, `sunsetAfter`, and the patch fields of `upcomingChanges` are
 * what `resolveCatalogForDate` evaluates to project the Catalog in effect on a
 * given UTC day; the rest is descriptive. `npm run catalog:freshness` reads it
 * to flag stale verification and scheduled issuer changes before they land.
 */

export type CatalogIsoDate = string;

/** Card fields an issuer change may rewrite in place. */
export interface CatalogCardPatch {
  annualFee?: number;
}

/** Benefit fields an issuer change may rewrite in place (same catalogKey). */
export interface CatalogBenefitPatch {
  maxAmount?: number;
  description?: string;
  usageTips?: readonly string[];
}

/**
 * An issuer change scheduled for `effectiveOn`. Its patch fields replace the
 * definition's fields from that day on; an entry without patch fields is a
 * notice that lapses on that day.
 */
export type CatalogScheduledChange<TPatch extends object = CatalogCardPatch & CatalogBenefitPatch> = {
  /** First day (UTC) the issuer change applies. */
  effectiveOn: CatalogIsoDate;
  summary: string;
  sourceUrl?: string;
} & TPatch;

export interface CatalogLifecycleMetadata<TPatch extends object = CatalogCardPatch & CatalogBenefitPatch> {
  issuerSourceUrl?: string;
  lastVerifiedAt?: CatalogIsoDate;
  /** First day the definition is valid; earlier it is scheduled, not active. */
  effectiveFrom?: CatalogIsoDate;
  /** Last day (UTC, inclusive) the definition is valid. */
  sunsetAfter?: CatalogIsoDate;
  upcomingChanges?: readonly CatalogScheduledChange<TPatch>[];
  /**
   * Known issuer drift that cannot be applied in place (for example a cycle
   * alignment change that would collide with stored Benefit Statuses). Stays
   * on the freshness report until a reviewed migration resolves it.
   */
  openDrift?: string;
  /**
   * Product is closed or unlisted for new applications while existing
   * cardholders continue receiving active benefits.
   */
  closedToNewApplicants?: string;
}

export type CatalogLifecycleState = 'active' | 'scheduled' | 'expired';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isCatalogIsoDate(value: unknown): value is CatalogIsoDate {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** UTC calendar day of an instant, as YYYY-MM-DD. */
export function catalogDay(instant: Date): CatalogIsoDate {
  return instant.toISOString().slice(0, 10);
}

export function nextCatalogDay(day: CatalogIsoDate): CatalogIsoDate {
  return catalogDay(new Date(Date.parse(`${day}T00:00:00.000Z`) + 24 * 60 * 60 * 1000));
}

function changePatch<TPatch extends object>(change: CatalogScheduledChange<TPatch>): Partial<TPatch> {
  const { effectiveOn: _effectiveOn, summary: _summary, sourceUrl: _sourceUrl, ...patch } = change;
  return patch as Partial<TPatch>;
}

/** The definition as of `asOf`: due changes applied in date order, only pending ones kept. */
export function applyScheduledChanges<T extends { upcomingChanges?: readonly CatalogScheduledChange<object>[] }>(
  definition: T,
  asOf: CatalogIsoDate,
): T {
  const changes = definition.upcomingChanges ?? [];
  if (!changes.some((change) => change.effectiveOn <= asOf)) return definition;
  const { upcomingChanges: _upcomingChanges, ...current } = definition;
  const pending = changes.filter((change) => change.effectiveOn > asOf);
  const patches = changes
    .filter((change) => change.effectiveOn <= asOf)
    .sort((left, right) => left.effectiveOn.localeCompare(right.effectiveOn))
    .map(changePatch);
  return Object.assign(current, ...patches, pending.length ? { upcomingChanges: pending } : {}) as T;
}

export function catalogLifecycleState(
  metadata: CatalogLifecycleMetadata,
  today: CatalogIsoDate,
): CatalogLifecycleState {
  if (metadata.effectiveFrom && today < metadata.effectiveFrom) return 'scheduled';
  if (metadata.sunsetAfter && today > metadata.sunsetAfter) return 'expired';
  return 'active';
}

export function assertCatalogLifecycle(key: string, metadata: CatalogLifecycleMetadata): void {
  for (const field of ['lastVerifiedAt', 'effectiveFrom', 'sunsetAfter'] as const) {
    const value = metadata[field];
    if (value !== undefined && !isCatalogIsoDate(value)) {
      throw new Error(`Invalid ${field} for ${key}; expected YYYY-MM-DD.`);
    }
  }
  if (metadata.issuerSourceUrl !== undefined && !/^https:\/\//.test(metadata.issuerSourceUrl)) {
    throw new Error(`issuerSourceUrl for ${key} must be an https URL.`);
  }
  if (metadata.effectiveFrom && metadata.sunsetAfter && metadata.sunsetAfter < metadata.effectiveFrom) {
    throw new Error(`sunsetAfter precedes effectiveFrom for ${key}.`);
  }
  if (metadata.openDrift !== undefined && !metadata.openDrift.trim()) {
    throw new Error(`openDrift for ${key} must describe the drift.`);
  }
  if (metadata.closedToNewApplicants !== undefined && !metadata.closedToNewApplicants.trim()) {
    throw new Error(`closedToNewApplicants for ${key} must describe the status.`);
  }
  assertScheduledChanges(key, metadata.upcomingChanges ?? [], metadata.sunsetAfter);
}

export function assertScheduledChanges<TPatch extends object>(
  key: string,
  changes: readonly CatalogScheduledChange<TPatch>[],
  sunsetAfter?: CatalogIsoDate,
): void {
  for (const change of changes) {
    if (!isCatalogIsoDate(change.effectiveOn) || !change.summary.trim()) {
      throw new Error(`Invalid upcoming change for ${key}; expected effectiveOn YYYY-MM-DD and a summary.`);
    }
    if (change.sourceUrl !== undefined && !/^https:\/\//.test(change.sourceUrl)) {
      throw new Error(`Upcoming change sourceUrl for ${key} must be an https URL.`);
    }
    if (sunsetAfter && change.effectiveOn > sunsetAfter && Object.keys(changePatch(change)).length > 0) {
      throw new Error(`Upcoming change for ${key} patches fields after its sunsetAfter ${sunsetAfter}.`);
    }
  }
}
