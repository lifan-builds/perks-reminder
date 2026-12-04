// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { PRIMARY_SITE_URL } from './site';
import {
  chargeByDate,
  creditPostingBufferDays,
  creditSafeByDate,
  DEFAULT_POSTING_BUFFER_DAYS,
  isSlowPostingCredit,
  POSTING_BUFFER_OPTIONS,
  RESCUE_WINDOW_LABEL,
  type RescueCredit,
  type RescueWindow,
} from './year-end-rescue';

export type RescuePlayerFilter = 'ALL' | 'P1' | 'P2';
export type RescueWalletSlot = 'P1' | 'P2';

export interface ScopedRescueCredit extends RescueCredit {
  instanceKey: string;
  playerLabel: RescueWalletSlot | null;
}

export interface RescueQueryState {
  selected: readonly string[];
  p2Selected: readonly string[];
  playerFilter: RescuePlayerFilter;
  buffer: number;
  windowFilter: RescueWindow | 'all';
}

export interface ParsedRescueQuery {
  hasCardsParam: boolean;
  hasP2Param: boolean;
  hasBufferParam: boolean;
  selected: string[];
  p2Selected: string[];
  playerFilter: RescuePlayerFilter;
  buffer: number | null;
  windowFilter: RescueWindow | 'all';
}

export interface RescueCardCreditItem {
  instanceKey: string;
  cardName: string;
  shortCardName: string;
  description: string;
  amount: number;
  safeByDate: string;
  safeByLabel: string;
  isSlowPosting: boolean;
  playerLabel: RescueWalletSlot | null;
  endsForGood: boolean;
}

export interface RescueCardSummary {
  year: number;
  totalAmount: number;
  creditCount: number;
  cardCount: number;
  selectedCardNames: string[];
  topCredits: RescueCardCreditItem[];
  remainingCount: number;
  remainingAmount: number;
  earliestSafeByDate: string;
  earliestSafeByLabel: string;
  standardSafeByDate: string;
  standardSafeByLabel: string;
  slowPostingCount: number;
  isHousehold: boolean;
  playerFilter: RescuePlayerFilter;
  isPersonalized: boolean;
  shareUrl: string;
  footerDomain: string;
}

export const RESCUE_WINDOW_ORDER: readonly RescueWindow[] = [
  'december',
  'q4',
  'h2',
  'calendar-year',
];

export const RESCUE_CARD_WIDTH = 1200;
export const RESCUE_CARD_HEIGHT = 675;
export const RESCUE_FOOTER_URL = 'www.perks-reminder.com/expiring';

const CARD_PREFIX = 'card:';
const ICS_MAX_OCTETS = 75;
const UTF8_ENCODER = new TextEncoder();

export function catalogKeyToSlug(catalogKey: string): string {
  return catalogKey.startsWith(CARD_PREFIX) ? catalogKey.slice(CARD_PREFIX.length) : catalogKey;
}

export function slugToCatalogKey(slug: string): string {
  const trimmed = slug.trim();
  return trimmed.startsWith(CARD_PREFIX) ? trimmed : `${CARD_PREFIX}${trimmed}`;
}

export function formatRescueMoney(amount: number): string {
  return amount.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: amount % 1 ? 2 : 0,
  });
}

export function formatShortUtcDay(isoDay: string): string {
  return new Date(`${isoDay}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function shortenCardName(cardName: string): string {
  return cardName
    .replace(/^American Express /, 'Amex ')
    .replace(/ World Elite Mastercard$/, '')
    .replace(/ American Express Card$/, ' Amex');
}

function dedupeKeys(keys: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const key of keys) {
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(key);
  }
  return result;
}

export function serializeRescueQueryParams(state: RescueQueryState): URLSearchParams {
  const params = new URLSearchParams();
  const p1 = dedupeKeys(state.selected);
  const p2 = dedupeKeys(state.p2Selected);

  if (p1.length > 0) params.set('cards', p1.map(catalogKeyToSlug).join(','));
  if (p2.length > 0) params.set('p2', p2.map(catalogKeyToSlug).join(','));
  if (p2.length > 0 && state.playerFilter !== 'ALL') {
    params.set('player', state.playerFilter);
  }
  if (state.buffer !== DEFAULT_POSTING_BUFFER_DAYS) {
    params.set('buffer', String(state.buffer));
  }
  if (state.windowFilter !== 'all') {
    params.set('window', state.windowFilter);
  }
  return params;
}

export function buildRescueShareUrl(
  state: RescueQueryState,
  origin: string = PRIMARY_SITE_URL
): string {
  const base = origin.replace(/\/+$/, '');
  const search = serializeRescueQueryParams(state).toString();
  return `${base}/expiring${search ? `?${search}` : ''}`;
}

export function parseRescueQueryParams(
  search: string | URLSearchParams,
  knownCardKeys: ReadonlySet<string>
): ParsedRescueQuery {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const rawCards = params.get('cards');
  const rawP2 = params.get('p2');

  const parseList = (raw: string | null) =>
    dedupeKeys(
      (raw ?? '')
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
        .map(slugToCatalogKey)
        .filter((key) => knownCardKeys.has(key))
    );

  const selected = parseList(rawCards);
  const p2Selected = parseList(rawP2);

  const rawPlayer = params.get('player')?.toUpperCase();
  const playerFilter: RescuePlayerFilter =
    rawPlayer === 'P1' || rawPlayer === 'P2' ? rawPlayer : 'ALL';

  const rawBuffer = params.get('buffer');
  const parsedBuffer = rawBuffer ? Number(rawBuffer) : NaN;
  const validBuffer = POSTING_BUFFER_OPTIONS.find((option) => option === parsedBuffer) ?? null;

  const rawWindow = params.get('window') as RescueWindow | null;
  const windowFilter: RescueWindow | 'all' =
    rawWindow && RESCUE_WINDOW_ORDER.includes(rawWindow) ? rawWindow : 'all';

  return {
    hasCardsParam: rawCards !== null,
    hasP2Param: rawP2 !== null,
    hasBufferParam: validBuffer !== null,
    selected,
    p2Selected,
    playerFilter,
    buffer: validBuffer,
    windowFilter,
  };
}

/** RFC 5545 §3.3.11 TEXT escaping. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/** RFC 5545 §3.1 line folding at 75 UTF-8 octets with CRLF + single space continuation. */
export function foldIcsLine(line: string): string {
  if (UTF8_ENCODER.encode(line).length <= ICS_MAX_OCTETS) {
    return line;
  }

  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  let limit = ICS_MAX_OCTETS;

  for (const char of line) {
    const charBytes = UTF8_ENCODER.encode(char).length;
    if (currentBytes + charBytes > limit && current.length > 0) {
      chunks.push(current);
      current = char;
      currentBytes = charBytes;
      limit = ICS_MAX_OCTETS - 1; // Reserve 1 octet for the leading space on continuation lines.
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks.join('\r\n ');
}

export function formatIcsDate(isoDay: string): string {
  return isoDay.replace(/-/g, '');
}

export function nextIsoDay(isoDay: string): string {
  const date = new Date(`${isoDay}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function formatIcsUtcTimestamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

function sanitizeIcsUidToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export interface BuildRescueIcsOptions {
  credits: readonly ScopedRescueCredit[];
  year: number;
  baseBufferDays?: number;
  shareUrl?: string;
  now?: Date;
}

/**
 * Generates an RFC 5545 compliant .ics calendar containing actionable safe-post
 * deadline events and VALARM reminders for each expiring Dec 31 credit.
 */
export function buildRescueIcsCalendar({
  credits,
  year,
  baseBufferDays = DEFAULT_POSTING_BUFFER_DAYS,
  shareUrl = `${PRIMARY_SITE_URL}/expiring`,
  now = new Date(),
}: BuildRescueIcsOptions): string {
  const dtstamp = formatIcsUtcTimestamp(now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Perks Reminder//Year-End Rescue//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`Dec 31 Credit Rescue (${year})`)}`,
    `X-WR-CALDESC:${escapeIcsText(`Safe-post deadlines for Dec 31 expiring credit card perks from ${RESCUE_FOOTER_URL}`)}`,
  ];

  for (const credit of credits) {
    const slowPosting = isSlowPostingCredit(credit);
    const effectiveBuffer = creditPostingBufferDays(credit, baseBufferDays);
    const safeDay = creditSafeByDate(credit, year, baseBufferDays);
    const safeDayEnd = nextIsoDay(safeDay);
    const safeDayShort = formatShortUtcDay(safeDay);
    const amountLabel = credit.amount > 0 ? formatRescueMoney(credit.amount) : 'Certificate';
    const shortCard = shortenCardName(credit.cardName);
    const playerPrefix = credit.playerLabel ? `[${credit.playerLabel}] ` : '';

    const summary = `${playerPrefix}Use ${amountLabel} — ${shortCard}: ${credit.description}`;
    const guideUrl = credit.usageGuide
      ? `${PRIMARY_SITE_URL}/benefits/how-to-use/${credit.usageGuide.slug}`
      : shareUrl;

    const descriptionParts: string[] = [
      `Card: ${credit.cardName}${credit.playerLabel ? ` (${credit.playerLabel})` : ''}`,
      `Value: ${amountLabel} (${RESCUE_WINDOW_LABEL[credit.window]} — expires Dec 31, ${year})`,
      slowPosting
        ? `Safe-by charge date: ${safeDayShort}, ${year} (${effectiveBuffer}-day slow-posting buffer so the charge posts before Jan 1).`
        : `Safe-by charge date: ${safeDayShort}, ${year} (${effectiveBuffer}-day posting buffer so the charge posts before Jan 1).`,
      credit.triggerInstructions
        ? `How to trigger: ${credit.triggerInstructions}`
        : 'How to trigger: Enroll if required, pay directly with the eligible card, and keep your receipt until the credit posts.',
    ];

    if (credit.endsForGood) {
      descriptionParts.push(`Warning: Last chance — this credit is not renewed in ${year + 1}.`);
    }
    if (credit.changeNote) {
      descriptionParts.push(`From Jan 1: ${credit.changeNote}`);
    }
    if (credit.usageGuide) {
      descriptionParts.push(`Usage guide: ${guideUrl}`);
    }
    descriptionParts.push(`Rescue checklist: ${shareUrl}`);

    const uid = `rescue-${year}-${sanitizeIcsUidToken(credit.instanceKey)}@perks-reminder.com`;
    const categories = ['Credit Card Perks', 'Year-End Rescue', credit.category]
      .filter(Boolean)
      .map(escapeIcsText)
      .join(',');

    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${formatIcsDate(safeDay)}`,
      `DTEND;VALUE=DATE:${formatIcsDate(safeDayEnd)}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`,
      `URL:${guideUrl}`,
      `CATEGORIES:${categories}`,
      'STATUS:CONFIRMED',
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:-P2D',
      `DESCRIPTION:${escapeIcsText(`${summary} — 2 days until safe-post deadline (${safeDayShort})`)}`,
      'END:VALARM',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:PT9H',
      `DESCRIPTION:${escapeIcsText(`${summary} — last safe day to charge so it posts before Dec 31`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

export interface BuildRescueCardSummaryOptions {
  credits: readonly ScopedRescueCredit[];
  year: number;
  baseBufferDays?: number;
  selectedCardNames: readonly string[];
  shareUrl: string;
  isHousehold?: boolean;
  playerFilter?: RescuePlayerFilter;
  isPersonalized?: boolean;
  maxTopCredits?: number;
}

export function buildRescueCardSummary({
  credits,
  year,
  baseBufferDays = DEFAULT_POSTING_BUFFER_DAYS,
  selectedCardNames,
  shareUrl,
  isHousehold = false,
  playerFilter = 'ALL',
  isPersonalized = true,
  maxTopCredits = 5,
}: BuildRescueCardSummaryOptions): RescueCardSummary {
  const sorted = [...credits].sort(
    (left, right) =>
      right.amount - left.amount ||
      left.cardName.localeCompare(right.cardName) ||
      (left.playerLabel ?? '').localeCompare(right.playerLabel ?? '')
  );

  const totalAmount = Math.round(sorted.reduce((sum, credit) => sum + credit.amount, 0) * 100) / 100;

  const uniqueCardKeys = new Set(
    sorted.map((credit) =>
      isHousehold && credit.playerLabel
        ? `${credit.playerLabel}:${credit.cardCatalogKey}`
        : credit.cardCatalogKey
    )
  );
  const cardCount = uniqueCardKeys.size;

  const standardSafeByDate = chargeByDate(year, baseBufferDays);
  let earliestSafeByDate = standardSafeByDate;
  let slowPostingCount = 0;

  const enriched: RescueCardCreditItem[] = sorted.map((credit) => {
    const slow = isSlowPostingCredit(credit);
    if (slow) slowPostingCount += 1;
    const safeDay = creditSafeByDate(credit, year, baseBufferDays);
    if (safeDay < earliestSafeByDate) earliestSafeByDate = safeDay;
    return {
      instanceKey: credit.instanceKey,
      cardName: credit.cardName,
      shortCardName: shortenCardName(credit.cardName),
      description: credit.description,
      amount: credit.amount,
      safeByDate: safeDay,
      safeByLabel: formatShortUtcDay(safeDay),
      isSlowPosting: slow,
      playerLabel: credit.playerLabel,
      endsForGood: credit.endsForGood,
    };
  });

  const topCredits = enriched.slice(0, maxTopCredits);
  const overflow = enriched.slice(maxTopCredits);
  const remainingAmount =
    Math.round(overflow.reduce((sum, item) => sum + item.amount, 0) * 100) / 100;

  return {
    year,
    totalAmount,
    creditCount: sorted.length,
    cardCount,
    selectedCardNames: selectedCardNames.map(shortenCardName),
    topCredits,
    remainingCount: overflow.length,
    remainingAmount,
    earliestSafeByDate,
    earliestSafeByLabel: formatShortUtcDay(earliestSafeByDate),
    standardSafeByDate,
    standardSafeByLabel: formatShortUtcDay(standardSafeByDate),
    slowPostingCount,
    isHousehold,
    playerFilter,
    isPersonalized,
    shareUrl,
    footerDomain: RESCUE_FOOTER_URL,
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

/**
 * Generates a self-contained high-contrast SVG summary card (1200x675) in Perks Reminder's
 * security-printed passport aesthetic. Zero external asset URLs.
 */
export function renderRescueCardSvg(summary: RescueCardSummary): string {
  const headlineAmount = summary.totalAmount > 0 ? formatRescueMoney(summary.totalAmount) : 'Certificates';
  const scopeLabel = summary.isPersonalized
    ? summary.isHousehold && summary.playerFilter !== 'ALL'
      ? `at risk for ${summary.playerFilter} before Dec 31 · ${summary.cardCount} card${summary.cardCount === 1 ? '' : 's'} · ${summary.creditCount} credit${summary.creditCount === 1 ? '' : 's'}`
      : `at risk before Dec 31 across ${summary.cardCount} card${summary.cardCount === 1 ? '' : 's'} · ${summary.creditCount} credit${summary.creditCount === 1 ? '' : 's'}`
    : `across ${summary.cardCount} catalog cards · ${summary.creditCount} Dec 31 credits`;

  const eyebrow = `DEC 31 UNCLAIMED CREDITS · YEAR-END RESCUE ${summary.year}`;
  const stampDay = summary.earliestSafeByDate.slice(8);

  const creditRowsSvg = summary.topCredits
    .map((item, index) => {
      const y = 310 + index * 54;
      const prefix = item.playerLabel ? `[${item.playerLabel}] ` : '';
      const label = truncateText(`${prefix}${item.description}`, 54);
      const subLabel = truncateText(item.shortCardName, 36);
      const amount = item.amount > 0 ? formatRescueMoney(item.amount) : 'Cert';
      const pillBg = item.isSlowPosting ? '#3D1E1B' : '#1E293B';
      const pillStroke = item.isSlowPosting ? '#E05A3F' : '#475569';
      const pillText = item.isSlowPosting ? '#FCA5A5' : '#E2E8F0';
      const badgeLabel = `Safe by ${item.safeByLabel}`;

      return `
    <g transform="translate(56, ${y})">
      <rect x="0" y="0" width="1088" height="44" rx="8" fill="#172033" stroke="#28354E" stroke-width="1" />
      <text x="16" y="20" fill="#FAF7F0" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="16" font-weight="600">${escapeXml(label)}</text>
      <text x="16" y="36" fill="#94A3B8" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="12" font-weight="500">${escapeXml(subLabel)}</text>
      <rect x="780" y="9" width="156" height="26" rx="13" fill="${pillBg}" stroke="${pillStroke}" stroke-width="1" />
      <text x="858" y="26" text-anchor="middle" fill="${pillText}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="600">${escapeXml(badgeLabel)}</text>
      <text x="1072" y="29" text-anchor="end" fill="#FAF7F0" font-family="Georgia, 'Times New Roman', serif" font-size="22" font-weight="700">${escapeXml(amount)}</text>
    </g>`;
    })
    .join('');

  const overflowNote =
    summary.remainingCount > 0
      ? `<text x="56" y="596" fill="#CBD5E1" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="500">+ ${summary.remainingCount} more expiring credit${summary.remainingCount === 1 ? '' : 's'} worth ${escapeXml(formatRescueMoney(summary.remainingAmount))}</text>`
      : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${RESCUE_CARD_WIDTH}" height="${RESCUE_CARD_HEIGHT}" viewBox="0 0 ${RESCUE_CARD_WIDTH} ${RESCUE_CARD_HEIGHT}" role="img" aria-label="${escapeXml(`Dec 31 Unclaimed Credits: ${headlineAmount} ${scopeLabel}`)}">
  <defs>
    <linearGradient id="rescue-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0B1220" />
      <stop offset="55%" stop-color="#111C30" />
      <stop offset="100%" stop-color="#0E1729" />
    </linearGradient>
  </defs>
  <rect width="${RESCUE_CARD_WIDTH}" height="${RESCUE_CARD_HEIGHT}" fill="url(#rescue-bg)" />
  <rect x="20" y="20" width="1160" height="635" rx="18" fill="none" stroke="#D4AF37" stroke-opacity="0.35" stroke-width="1.5" />
  <rect x="28" y="28" width="1144" height="619" rx="14" fill="none" stroke="#FAF7F0" stroke-opacity="0.08" stroke-width="1" />

  <text x="56" y="76" fill="#E5C158" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14" font-weight="700" letter-spacing="2.4">${escapeXml(eyebrow)}</text>
  <text x="56" y="170" fill="#FAF7F0" font-family="Georgia, 'Times New Roman', serif" font-size="88" font-weight="700">${escapeXml(headlineAmount)}</text>
  <text x="56" y="208" fill="#CBD5E1" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="21" font-weight="500">${escapeXml(scopeLabel)}</text>

  <g transform="translate(1038, 122) rotate(-8)">
    <circle cx="0" cy="0" r="64" fill="#2A1415" stroke="#E05A3F" stroke-width="3" />
    <circle cx="0" cy="0" r="52" fill="none" stroke="#E05A3F" stroke-width="1.25" stroke-dasharray="3 3" />
    <text x="0" y="-22" text-anchor="middle" fill="#FCA5A5" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" font-weight="700" letter-spacing="1.8">CHARGE BY</text>
    <text x="0" y="14" text-anchor="middle" fill="#FAF7F0" font-family="Georgia, 'Times New Roman', serif" font-size="38" font-weight="700">${escapeXml(stampDay)}</text>
    <text x="0" y="34" text-anchor="middle" fill="#FCA5A5" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" font-weight="700" letter-spacing="1.6">DEC ${summary.year}</text>
  </g>

  <line x1="56" y1="244" x2="1144" y2="244" stroke="#D4AF37" stroke-opacity="0.3" stroke-width="1" />
  <text x="56" y="282" fill="#E5C158" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700" letter-spacing="2">TOP EXPIRING CREDITS &amp; SAFE-BY POST DATES</text>
  ${creditRowsSvg}
  ${overflowNote}

  <line x1="56" y1="612" x2="1144" y2="612" stroke="#FAF7F0" stroke-opacity="0.14" stroke-width="1" />
  <text x="56" y="640" fill="#FAF7F0" font-family="Georgia, 'Times New Roman', serif" font-size="17" font-weight="700">Perks Reminder</text>
  <text x="206" y="640" fill="#94A3B8" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="500">Zero-login Dec 31 Rescue Checklist</text>
  <text x="1144" y="640" text-anchor="end" fill="#E5C158" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16" font-weight="700">${escapeXml(summary.footerDomain)}</text>
</svg>`;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function fitCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(`${text.slice(0, mid).trimEnd()}…`).width <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return `${text.slice(0, Math.max(1, low)).trimEnd()}…`;
}

/**
 * Draws a crisp, high-contrast 1200x675 rescue summary card directly onto an HTML5 Canvas
 * so PNG generation is synchronous, zero-CORS, and deterministic across browsers.
 */
export function drawRescueCardCanvas(
  canvas: HTMLCanvasElement,
  summary: RescueCardSummary
): void {
  canvas.width = RESCUE_CARD_WIDTH;
  canvas.height = RESCUE_CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas context for rescue card rendering');
  }

  const W = RESCUE_CARD_WIDTH;
  const H = RESCUE_CARD_HEIGHT;

  // Background gradient (passport cover at night)
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0B1220');
  bg.addColorStop(0.55, '#111C30');
  bg.addColorStop(1, '#0E1729');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle geometric guilloche corner arcs
  ctx.save();
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.08)';
  ctx.lineWidth = 1.25;
  for (let r = 110; r <= 270; r += 26) {
    ctx.beginPath();
    ctx.arc(W - 110, 90, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Outer foil-gold & inner hairline document borders
  traceRoundedRect(ctx, 20, 20, W - 40, H - 40, 18);
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  traceRoundedRect(ctx, 28, 28, W - 56, H - 56, 14);
  ctx.strokeStyle = 'rgba(250, 247, 240, 0.09)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Eyebrow
  ctx.fillStyle = '#E5C158';
  ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText(`DEC 31 UNCLAIMED CREDITS · YEAR-END RESCUE ${summary.year}`, 56, 76);

  // Hero dollar total
  const headlineAmount =
    summary.totalAmount > 0 ? formatRescueMoney(summary.totalAmount) : 'Certificates';
  ctx.fillStyle = '#FAF7F0';
  ctx.font = '700 84px Georgia, "Times New Roman", serif';
  ctx.fillText(headlineAmount, 56, 166);

  // Subtitle
  const scopeLabel = summary.isPersonalized
    ? summary.isHousehold && summary.playerFilter !== 'ALL'
      ? `at risk for ${summary.playerFilter} before Dec 31 · ${summary.cardCount} card${summary.cardCount === 1 ? '' : 's'} · ${summary.creditCount} credit${summary.creditCount === 1 ? '' : 's'}`
      : `at risk before Dec 31 across ${summary.cardCount} card${summary.cardCount === 1 ? '' : 's'} · ${summary.creditCount} credit${summary.creditCount === 1 ? '' : 's'}`
    : `across ${summary.cardCount} catalog cards · ${summary.creditCount} Dec 31 credits`;

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(fitCanvasText(ctx, scopeLabel, 860), 56, 204);

  // Selected card pills (up to 4)
  if (summary.selectedCardNames.length > 0) {
    let chipX = 56;
    const chipY = 216;
    const displayedCards = summary.selectedCardNames.slice(0, 4);
    const extraCards = summary.selectedCardNames.length - displayedCards.length;
    const chips = extraCards > 0 ? [...displayedCards, `+${extraCards} more`] : displayedCards;

    ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    for (const chip of chips) {
      const text = fitCanvasText(ctx, chip, 210);
      const chipW = Math.ceil(ctx.measureText(text).width) + 22;
      if (chipX + chipW > 930) break;
      traceRoundedRect(ctx, chipX, chipY, chipW, 24, 12);
      ctx.fillStyle = 'rgba(250, 247, 240, 0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(text, chipX + 11, chipY + 16);
      chipX += chipW + 8;
    }
  }

  // Circular vermilion ink-stamp badge
  ctx.save();
  ctx.translate(1038, 128);
  ctx.rotate((-8 * Math.PI) / 180);

  ctx.beginPath();
  ctx.arc(0, 0, 66, 0, Math.PI * 2);
  ctx.fillStyle = '#2A1415';
  ctx.fill();
  ctx.strokeStyle = '#E05A3F';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 54, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(224, 90, 63, 0.75)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FCA5A5';
  ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText('SAFE BY', 0, -24);

  ctx.fillStyle = '#FAF7F0';
  ctx.font = '700 38px Georgia, "Times New Roman", serif';
  ctx.fillText(summary.earliestSafeByDate.slice(8), 0, 13);

  ctx.fillStyle = '#FCA5A5';
  ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`DEC ${summary.year}`, 0, 34);
  ctx.restore();

  // Divider
  ctx.beginPath();
  ctx.moveTo(56, 256);
  ctx.lineTo(W - 56, 256);
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Section header
  ctx.textAlign = 'left';
  ctx.fillStyle = '#E5C158';
  ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText('TOP EXPIRING CREDITS & SAFE-BY POST DATES', 56, 286);

  if (summary.slowPostingCount > 0) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FCA5A5';
    ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(
      `Slow-posting merchants set to ${summary.earliestSafeByLabel} · Standard: ${summary.standardSafeByLabel}`,
      W - 56,
      286
    );
  }

  // Top credits list (up to 5 rows)
  const rowX = 56;
  const rowW = W - 112;
  const rowH = 48;
  const rowGap = 8;

  summary.topCredits.forEach((item, index) => {
    const y = 300 + index * (rowH + rowGap);
    traceRoundedRect(ctx, rowX, y, rowW, rowH, 8);
    ctx.fillStyle = '#172033';
    ctx.fill();
    ctx.strokeStyle = '#28354E';
    ctx.lineWidth = 1;
    ctx.stroke();

    const prefix = item.playerLabel ? `[${item.playerLabel}] ` : '';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FAF7F0';
    ctx.font = '600 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(fitCanvasText(ctx, `${prefix}${item.description}`, 700), rowX + 16, y + 21);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(fitCanvasText(ctx, item.shortCardName, 500), rowX + 16, y + 39);

    // Safe-by date pill
    const pillX = rowX + 754;
    const pillY = y + 11;
    const pillW = 166;
    const pillH = 26;
    traceRoundedRect(ctx, pillX, pillY, pillW, pillH, 13);
    ctx.fillStyle = item.isSlowPosting ? '#3D1E1B' : '#1E293B';
    ctx.fill();
    ctx.strokeStyle = item.isSlowPosting ? '#E05A3F' : '#475569';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = item.isSlowPosting ? '#FCA5A5' : '#E2E8F0';
    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`Safe by ${item.safeByLabel}`, pillX + pillW / 2, pillY + 17);

    // Amount
    const amountLabel = item.amount > 0 ? formatRescueMoney(item.amount) : 'Cert';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FAF7F0';
    ctx.font = '700 22px Georgia, "Times New Roman", serif';
    ctx.fillText(amountLabel, rowX + rowW - 16, y + 31);
  });

  if (summary.remainingCount > 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(
      `+ ${summary.remainingCount} more expiring credit${summary.remainingCount === 1 ? '' : 's'} worth ${formatRescueMoney(summary.remainingAmount)}`,
      56,
      596
    );
  }

  // Footer
  ctx.beginPath();
  ctx.moveTo(56, 610);
  ctx.lineTo(W - 56, 610);
  ctx.strokeStyle = 'rgba(250, 247, 240, 0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FAF7F0';
  ctx.font = '700 18px Georgia, "Times New Roman", serif';
  ctx.fillText('Perks Reminder', 56, 639);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('Zero-login Dec 31 Rescue Checklist', 208, 639);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#E5C158';
  ctx.font = '700 16px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(summary.footerDomain, W - 56, 639);
}

export function renderRescueCardPngDataUrl(summary: RescueCardSummary): string {
  const canvas = document.createElement('canvas');
  drawRescueCardCanvas(canvas, summary);
  return canvas.toDataURL('image/png');
}
