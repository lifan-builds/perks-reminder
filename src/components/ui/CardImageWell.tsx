// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { cn } from "@/lib/utils";

interface CardImageWellProps {
  imageUrl?: string | null;
  alt: string;
  issuer?: string | null;
  lastFourDigits?: string | null;
  className?: string;
  imageClassName?: string;
  priority?: boolean;
  sizes?: string;
  unoptimized?: boolean;
}

interface IssuerPlateTheme {
  plateBg: string;
  monogram: string;
  code: string;
}

function getIssuerPlateTheme(issuer?: string | null): IssuerPlateTheme {
  const normalized = (issuer ?? "").trim().toLowerCase();
  if (normalized.includes("american express") || normalized.includes("amex")) {
    return {
      plateBg: "bg-[#15171b]",
      monogram: "AMEX",
      code: "AXP",
    };
  }
  if (normalized.includes("chase")) {
    return {
      plateBg: "bg-[#14161a]",
      monogram: "CHASE",
      code: "JPM",
    };
  }
  if (normalized.includes("capital one")) {
    return {
      plateBg: "bg-[#191618]",
      monogram: "C1",
      code: "COF",
    };
  }
  if (normalized.includes("citi")) {
    return {
      plateBg: "bg-[#14181b]",
      monogram: "CITI",
      code: "CTI",
    };
  }
  if (normalized.includes("bilt")) {
    return {
      plateBg: "bg-[#101012]",
      monogram: "BILT",
      code: "BLT",
    };
  }
  if (normalized.includes("bank of america")) {
    return {
      plateBg: "bg-[#1a1516]",
      monogram: "BOFA",
      code: "BAC",
    };
  }
  if (normalized.includes("wells fargo")) {
    return {
      plateBg: "bg-[#1b1715]",
      monogram: "WF",
      code: "WFC",
    };
  }
  if (normalized.includes("u.s. bank") || normalized.includes("us bank")) {
    return {
      plateBg: "bg-[#15161c]",
      monogram: "USB",
      code: "USB",
    };
  }
  if (normalized.includes("barclays")) {
    return {
      plateBg: "bg-[#14191a]",
      monogram: "BARC",
      code: "BCS",
    };
  }
  const fallbackMonogram = (issuer ?? "CARD")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "CR";
  return {
    plateBg: "bg-[#1c1c20]",
    monogram: fallbackMonogram,
    code: fallbackMonogram.slice(0, 3),
  };
}

export default function CardImageWell({
  alt,
  issuer,
  lastFourDigits,
  className,
}: CardImageWellProps) {
  const plate = getIssuerPlateTheme(issuer);

  return (
    <div
      role="img"
      aria-label={alt}
      className={cn(
        "relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-[2px] border border-border bg-muted/60 p-3",
        className
      )}
    >
      <div
        className={cn(
          "relative flex h-full w-full max-w-[232px] flex-col justify-between overflow-hidden rounded-[2px] border border-white/15 p-3 text-[#f2f1ed] transition-colors duration-150 group-hover:border-white/30",
          plate.plateBg
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
          <span className="inline-flex items-center rounded-[2px] border border-white/20 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-[0.14em] text-[#f2f1ed]">
            {plate.monogram}
          </span>
          <div className="flex items-center gap-2">
            {lastFourDigits ? (
              <span className="font-mono text-[10px] font-medium tracking-[0.12em] tabular-nums text-white/75">
                ••••{lastFourDigits}
              </span>
            ) : (
              <span className="font-mono text-[10px] tracking-[0.16em] text-white/45">
                {plate.code}
              </span>
            )}
            <span
              className="flex h-3.5 w-5 flex-col justify-center rounded-[2px] border border-white/25 bg-white/[0.05] px-0.5"
              aria-hidden="true"
            >
              <span className="h-px w-full bg-white/25" />
            </span>
          </div>
        </div>
        <div className="min-w-0 pt-2">
          {issuer && (
            <p className="truncate font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-white/55">
              {issuer}
            </p>
          )}
          <p className="mt-0.5 truncate text-xs font-semibold leading-tight text-[#f2f1ed]">
            {alt}
          </p>
        </div>
      </div>
    </div>
  );
}
