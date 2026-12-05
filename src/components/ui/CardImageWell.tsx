// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import Image from "next/image";
import { CreditCardIcon } from "@heroicons/react/24/outline";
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

export default function CardImageWell({
  imageUrl,
  alt,
  issuer,
  className,
  imageClassName,
  priority = false,
  sizes = "240px",
  unoptimized,
}: CardImageWellProps) {
  // Self-owned studio card art is pre-sized to crisp 682x430 ID-1 assets so
  // serving directly bypasses on-the-fly container image transcoding and hits
  // edge CDN cache immediately. Upgrade legacy .jpg DB rows to their transparent .png twin.
  const resolvedUrl =
    imageUrl && imageUrl.startsWith("/images/cards/") && imageUrl.endsWith(".jpg")
      ? `${imageUrl.slice(0, -4)}.png`
      : imageUrl;
  const serveDirect = unoptimized ?? Boolean(resolvedUrl?.startsWith("/images/cards/"));

  return (
    <div
      className={cn(
        "relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-lg border border-border/70 bg-muted/50 p-3.5",
        className
      )}
    >
      {resolvedUrl ? (
        <div className="relative h-full w-full max-w-[228px]">
          <Image
            src={resolvedUrl}
            alt={alt}
            fill
            className={cn(
              "object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.22)] transition-transform duration-200 group-hover:scale-[1.02]",
              imageClassName
            )}
            sizes={sizes}
            priority={priority}
            loading={priority ? undefined : "eager"}
            unoptimized={serveDirect}
          />
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex h-11 w-16 items-center justify-center rounded-md border border-border bg-card shadow-xs">
            <CreditCardIcon className="h-6 w-6 text-muted-foreground" />
          </div>
          {issuer && (
            <p className="max-w-[12rem] truncate text-xs font-medium text-muted-foreground">
              {issuer}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
