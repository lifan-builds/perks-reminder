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

interface IssuerCardTheme {
  surface: string;
  label: string;
}

function getIssuerCardTheme(issuer?: string | null, cardName?: string): IssuerCardTheme {
  const normalized = (issuer ?? "").trim().toLowerCase();
  const normalizedName = (cardName ?? "").trim().toLowerCase();
  if (normalized.includes("american express") || normalized.includes("amex")) {
    if (normalizedName.includes("gold")) {
      return { surface: "bg-[#8E7138]", label: "American Express" };
    }
    if (normalizedName.includes("platinum")) {
      return { surface: "bg-[#4A5568]", label: "American Express" };
    }
    if (normalizedName.includes("green")) {
      return { surface: "bg-[#2E6B52]", label: "American Express" };
    }
    return { surface: "bg-[#2C4A7C]", label: "American Express" };
  }
  if (normalized.includes("chase")) {
    return { surface: "bg-[#1D3557]", label: "Chase" };
  }
  if (normalized.includes("capital one")) {
    return { surface: "bg-[#2E3440]", label: "Capital One" };
  }
  if (normalized.includes("citi")) {
    return { surface: "bg-[#1B5E8A]", label: "Citi" };
  }
  if (normalized.includes("bilt")) {
    return { surface: "bg-[#1E1E22]", label: "Bilt" };
  }
  if (normalized.includes("bank of america")) {
    return { surface: "bg-[#7A2E3A]", label: "Bank of America" };
  }
  if (normalized.includes("wells fargo")) {
    return { surface: "bg-[#6E3B2B]", label: "Wells Fargo" };
  }
  if (normalized.includes("u.s. bank") || normalized.includes("us bank")) {
    return { surface: "bg-[#243B6B]", label: "U.S. Bank" };
  }
  if (normalized.includes("barclays")) {
    return { surface: "bg-[#1F5673]", label: "Barclays" };
  }
  return {
    surface: "bg-[#37352F]",
    label: issuer?.trim() || "Card",
  };
}

export default function CardImageWell({
  alt,
  issuer,
  lastFourDigits,
  className,
}: CardImageWellProps) {
  const theme = getIssuerCardTheme(issuer, alt);

  return (
    <div
      role="img"
      aria-label={alt}
      className={cn(
        "relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-xl bg-secondary p-3",
        className,
      )}
    >
      <div
        className={cn(
          "relative flex h-full w-full max-w-[232px] flex-col justify-between overflow-hidden rounded-[10px] p-3.5 text-white",
          theme.surface,
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[11px] font-medium text-white/80">
            {theme.label}
          </span>
          <div className="flex shrink-0 items-center gap-2">
            {lastFourDigits && (
              <span className="text-[11px] font-medium tabular-nums text-white/85">
                •••• {lastFourDigits}
              </span>
            )}
            <span
              className="h-3.5 w-5 rounded-[3px] border border-white/30 bg-white/15"
              aria-hidden="true"
            />
          </div>
        </div>

        <p className="truncate text-[13px] font-semibold tracking-[-0.01em] text-white">
          {alt}
        </p>
      </div>
    </div>
  );
}
