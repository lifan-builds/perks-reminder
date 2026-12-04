// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { formatRescueMoney, formatShortUtcDay } from './format-currency-date';
import {
  chargeByDate,
  creditSafeByDate,
  DEFAULT_POSTING_BUFFER_DAYS,
  isSlowPostingCredit,
} from './year-end-rescue';
import {
  RESCUE_FOOTER_URL,
  shortenCardName,
  type RescuePlayerFilter,
  type RescueWalletSlot,
  type ScopedRescueCredit,
} from './year-end-rescue-query';

export const RESCUE_CARD_WIDTH = 1200;
export const RESCUE_CARD_HEIGHT = 675;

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

  const totalAmount =
    Math.round(sorted.reduce((sum, credit) => sum + credit.amount, 0) * 100) / 100;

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
 * so PNG generation is zero-CORS and deterministic across browsers.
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

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0B1220');
  bg.addColorStop(0.55, '#111C30');
  bg.addColorStop(1, '#0E1729');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.08)';
  ctx.lineWidth = 1.25;
  for (let r = 110; r <= 270; r += 26) {
    ctx.beginPath();
    ctx.arc(W - 110, 90, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  traceRoundedRect(ctx, 20, 20, W - 40, H - 40, 18);
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  traceRoundedRect(ctx, 28, 28, W - 56, H - 56, 14);
  ctx.strokeStyle = 'rgba(250, 247, 240, 0.09)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#E5C158';
  ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText(`DEC 31 UNCLAIMED CREDITS · YEAR-END RESCUE ${summary.year}`, 56, 76);

  const headlineAmount =
    summary.totalAmount > 0 ? formatRescueMoney(summary.totalAmount) : 'Certificates';
  ctx.fillStyle = '#FAF7F0';
  ctx.font = '700 84px Georgia, "Times New Roman", serif';
  ctx.fillText(headlineAmount, 56, 166);

  const scopeLabel = summary.isPersonalized
    ? summary.isHousehold && summary.playerFilter !== 'ALL'
      ? `at risk for ${summary.playerFilter} before Dec 31 · ${summary.cardCount} card${summary.cardCount === 1 ? '' : 's'} · ${summary.creditCount} credit${summary.creditCount === 1 ? '' : 's'}`
      : `at risk before Dec 31 across ${summary.cardCount} card${summary.cardCount === 1 ? '' : 's'} · ${summary.creditCount} credit${summary.creditCount === 1 ? '' : 's'}`
    : `across ${summary.cardCount} catalog cards · ${summary.creditCount} Dec 31 credits`;

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(fitCanvasText(ctx, scopeLabel, 860), 56, 204);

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

  ctx.beginPath();
  ctx.moveTo(56, 256);
  ctx.lineTo(W - 56, 256);
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();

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

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const decodeDataUrlFallback = () => {
      try {
        const dataUrl = canvas.toDataURL('image/png');
        const [, base64 = ''] = dataUrl.split(',');
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i);
        }
        resolve(new Blob([bytes], { type: 'image/png' }));
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to encode rescue card PNG.'));
      }
    };

    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          decodeDataUrlFallback();
        }
      }, 'image/png');
      return;
    }

    decodeDataUrlFallback();
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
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

export async function shareRescueCard(options: {
  canvas: HTMLCanvasElement;
  summary: RescueCardSummary;
  filename: string;
}): Promise<'shared-file' | 'shared-url' | 'downloaded' | 'aborted'> {
  const { canvas, summary, filename } = options;
  const blob = await canvasToPngBlob(canvas);
  const title = `Dec 31 Unclaimed Credits (${summary.year})`;
  const headline =
    summary.totalAmount > 0 ? formatRescueMoney(summary.totalAmount) : 'Certificates';
  const text = `${headline} in expiring Dec 31 credit card perks — safe-post checklist`;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      if (typeof File === 'function') {
        const pngFile = new File([blob], filename, { type: 'image/png' });
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [pngFile] })) {
          await navigator.share({
            title,
            text,
            url: summary.shareUrl,
            files: [pngFile],
          });
          return 'shared-file';
        }
      }
      await navigator.share({
        title,
        text,
        url: summary.shareUrl,
      });
      return 'shared-url';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'aborted';
      }
    }
  }

  triggerBlobDownload(blob, filename);
  return 'downloaded';
}

export function renderRescueCardPngDataUrl(summary: RescueCardSummary): string {
  const canvas = document.createElement('canvas');
  drawRescueCardCanvas(canvas, summary);
  return canvas.toDataURL('image/png');
}
