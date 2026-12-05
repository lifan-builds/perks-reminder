// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { cn } from "@/lib/utils";

interface CardImageWellProps {
  imageUrl?: string | null;
  alt: string;
  issuer?: string | null;
  className?: string;
  imageClassName?: string;
  priority?: boolean;
  sizes?: string;
  unoptimized?: boolean;
}

interface IssuerTheme {
  surface: string;
  accent: string;
  monogram: string;
}

function getIssuerTheme(issuer?: string | null): IssuerTheme {
  const normalized = (issuer ?? "").trim().toLowerCase();
  if (normalized.includes("american express") || normalized.includes("amex")) {
    return {
      surface: "from-sky-900 via-blue-900 to-slate-900 text-white",
      accent: "bg-sky-300/20 text-sky-100 border-sky-200/25",
      monogram: "AMEX",
    };
  }
  if (normalized.includes("chase")) {
    return {
      surface: "from-blue-900 via-indigo-900 to-slate-900 text-white",
      accent: "bg-blue-300/20 text-blue-100 border-blue-200/25",
      monogram: "CHASE",
    };
  }
  if (normalized.includes("capital one")) {
    return {
      surface: "from-slate-900 via-zinc-900 to-rose-950 text-white",
      accent: "bg-rose-400/20 text-rose-100 border-rose-300/25",
      monogram: "C1",
    };
  }
  if (normalized.includes("citi")) {
    return {
      surface: "from-cyan-900 via-sky-900 to-slate-900 text-white",
      accent: "bg-cyan-300/20 text-cyan-100 border-cyan-200/25",
      monogram: "CITI",
    };
  }
  if (normalized.includes("bilt")) {
    return {
      surface: "from-zinc-900 via-neutral-900 to-black text-white",
      accent: "bg-white/15 text-zinc-100 border-white/20",
      monogram: "BILT",
    };
  }
  if (normalized.includes("bank of america")) {
    return {
      surface: "from-red-900 via-rose-950 to-slate-900 text-white",
      accent: "bg-red-300/20 text-red-100 border-red-200/25",
      monogram: "BOFA",
    };
  }
  if (normalized.includes("wells fargo")) {
    return {
      surface: "from-red-900 via-amber-950 to-stone-900 text-white",
      accent: "bg-amber-300/20 text-amber-100 border-amber-200/25",
      monogram: "WF",
    };
  }
  if (normalized.includes("u.s. bank") || normalized.includes("us bank")) {
    return {
      surface: "from-indigo-950 via-blue-950 to-slate-900 text-white",
      accent: "bg-indigo-300/20 text-indigo-100 border-indigo-200/25",
      monogram: "USB",
    };
  }
  if (normalized.includes("barclays")) {
    return {
      surface: "from-teal-900 via-cyan-950 to-slate-900 text-white",
      accent: "bg-teal-300/20 text-teal-100 border-teal-200/25",
      monogram: "BARC",
    };
  }
  const fallbackMonogram = (issuer ?? "CARD")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "CR";
  return {
    surface: "from-slate-800 via-slate-900 to-zinc-950 text-white",
    accent: "bg-white/15 text-slate-100 border-white/20",
    monogram: fallbackMonogram,
  };
}

export default function CardImageWell({
  alt,
  issuer,
  className,
}: CardImageWellProps) {
  const theme = getIssuerTheme(issuer);

  return (
    <div
      role="img"
      aria-label={alt}
      className={cn(
        "relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-lg border border-border/70 bg-muted/40 p-3.5",
        className
      )}
    >
      <div
        className={cn(
          "relative flex h-full w-full max-w-[228px] flex-col justify-between overflow-hidden rounded-lg border border-white/15 bg-gradient-to-br p-3 shadow-sm transition-transform duration-200 group-hover:scale-[1.01]",
          theme.surface
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              "inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider",
              theme.accent
            )}
          >
            {theme.monogram}
          </span>
          <span className="h-3.5 w-5 rounded-[3px] border border-amber-200/40 bg-amber-100/20" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          {issuer && (
            <p className="truncate text-[10px] font-medium uppercase tracking-wider text-white/70">
              {issuer}
            </p>
          )}
          <p className="truncate text-xs font-semibold leading-tight text-white">
            {alt}
          </p>
        </div>
      </div>
    </div>
  );
}
