// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownTrayIcon,
  CheckIcon,
  LinkIcon,
  ShareIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import {
  canvasToPngBlob,
  drawRescueCardCanvas,
  formatRescueMoney,
  RESCUE_CARD_HEIGHT,
  RESCUE_CARD_WIDTH,
  shareRescueCard,
  triggerBlobDownload,
  type RescueCardSummary,
} from '@/lib/year-end-rescue-export';

interface RescueShareModalProps {
  open: boolean;
  onClose: () => void;
  summary: RescueCardSummary;
  shareUrl: string;
}

export default function RescueShareModal({
  open,
  onClose,
  summary,
  shareUrl,
}: RescueShareModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied'>('idle');
  const [isExportingPng, setIsExportingPng] = useState(false);

  const supportsWebShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  // Restore keyboard focus to the trigger button when the modal closes, and close on Escape.
  useEffect(() => {
    if (!open) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [open, onClose]);

  // Paint onto the mounted <canvas> immediately and repaint once web fonts settle unless cancelled.
  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    const paint = () => {
      if (cancelled || !canvasRef.current) return;
      try {
        drawRescueCardCanvas(canvasRef.current, summary);
      } catch {
        // Non-browser or headless JSDOM environments without 2D canvas context
      }
    };

    paint();
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) {
          paint();
        }
      });
    }

    return () => {
      cancelled = true;
    };
  }, [open, summary]);

  if (!open) return null;

  const pngFilename = `perks-reminder-dec31-rescue-card-${summary.year}.png`;

  const handleDownloadPng = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isExportingPng) return;
    setIsExportingPng(true);
    try {
      const blob = await canvasToPngBlob(canvas);
      triggerBlobDownload(blob, pngFilename);
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleWebShare = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isExportingPng) return;
    setIsExportingPng(true);
    try {
      await shareRescueCard({
        canvas,
        summary,
        filename: pngFilename,
      });
    } finally {
      setIsExportingPng(false);
    }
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
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus('idle');
      copyTimerRef.current = null;
    }, 2500);
  };

  const canvasAriaLabel = `Dec 31 Unclaimed Credits summary card: ${formatRescueMoney(summary.totalAmount)} across ${summary.cardCount} card${summary.cardCount === 1 ? '' : 's'}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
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
            ref={closeButtonRef}
            type="button"
            aria-label="Close share rescue card"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <XMarkIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-border bg-muted/40">
          <canvas
            ref={canvasRef}
            width={RESCUE_CARD_WIDTH}
            height={RESCUE_CARD_HEIGHT}
            role="img"
            aria-label={canvasAriaLabel}
            className="block h-auto w-full"
          />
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
            onClick={() => void handleCopyShareLink()}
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
          {supportsWebShare && (
            <button
              type="button"
              disabled={isExportingPng}
              onClick={() => void handleWebShare()}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 text-sm font-semibold text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ShareIcon className="h-4 w-4" aria-hidden="true" />
              <span>Share</span>
            </button>
          )}
          <button
            type="button"
            disabled={isExportingPng}
            onClick={() => void handleDownloadPng()}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm shadow-black/10 transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ArrowDownTrayIcon className="h-4 w-4" aria-hidden="true" />
            <span>Download PNG</span>
          </button>
        </div>
      </div>
    </div>
  );
}
