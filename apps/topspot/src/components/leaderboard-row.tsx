"use client";

import Image from "next/image";
import { formatCents } from "@/lib/utils";
import { ExternalLink, ArrowUpCircle } from "lucide-react";
import * as React from "react";

export interface ListingRowData {
  id: string;
  rank: number;
  normalizedUrl: string;
  displayUrl: string;
  title: string;
  description: string;
  categoryName: string;
  categorySlug: string;
  faviconUrl?: string | null;
  totalPaidCents: number;
  clickCount: number;
  firstPaidAt?: string | null;
}

interface LeaderboardRowProps {
  listing: ListingRowData;
  onTopUpClick?: (listing: ListingRowData) => void;
}

export function LeaderboardRow({ listing, onTopUpClick }: LeaderboardRowProps) {
  const isRankOne = listing.rank === 1;
  const [imgError, setImgError] = React.useState(false);

  const fallbackInitial = listing.title.charAt(0).toUpperCase();

  return (
    <div
      className={`group relative flex items-center justify-between gap-3 sm:gap-4 rounded-2xl border p-4 transition-all duration-200 ${
        isRankOne
          ? "border-amber-500/70 bg-amber-500/[0.04] dark:border-amber-500/50 dark:bg-amber-500/[0.06] shadow-sm ring-1 ring-amber-500/20"
          : "border-border bg-card hover:border-border/80 hover:shadow-xs"
      }`}
    >
      {/* Left: Rank, Logo, Info */}
      <div className="flex items-center gap-3.5 sm:gap-4 flex-1 min-w-0">
        {/* Rank Number */}
        <div className="flex w-7 sm:w-8 shrink-0 items-center justify-center font-mono text-sm sm:text-base font-bold text-muted-foreground tabular-nums">
          #{listing.rank}
        </div>

        {/* Logo / Favicon */}
        <div className="relative h-10 w-10 sm:h-11 sm:w-11 shrink-0 overflow-hidden rounded-xl border border-border/80 bg-background flex items-center justify-center shadow-xs">
          {listing.faviconUrl && !imgError ? (
            <Image
              src={listing.faviconUrl}
              alt=""
              width={44}
              height={44}
              className="h-full w-full object-cover"
              onError={() => setImgError(true)}
              unoptimized
            />
          ) : (
            <span className="text-base font-extrabold text-foreground">
              {fallbackInitial}
            </span>
          )}
        </div>

        {/* Text Details */}
        <div className="flex-1 min-w-0 pr-2">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <h3 className="text-sm sm:text-base font-bold text-foreground truncate max-w-[200px] sm:max-w-md">
              {listing.title}
            </h3>

            {isRankOne && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                Reigning #1
              </span>
            )}

            <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              {listing.categoryName}
            </span>
          </div>

          <p className="mt-0.5 text-xs text-muted-foreground truncate max-w-xl">
            {listing.description}
          </p>
        </div>
      </div>

      {/* Right: Price & Quick Action Buttons */}
      <div className="flex items-center gap-3 shrink-0">
        {/* Total Paid in Golden Amber Font */}
        <div className="text-right">
          <span className="text-sm sm:text-base font-black font-mono tracking-tight text-amber-600 dark:text-amber-400 tabular-nums">
            {formatCents(listing.totalPaidCents)}
          </span>
          <div className="text-[10px] text-muted-foreground font-mono">
            {listing.clickCount} clicks
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5 opacity-90 sm:opacity-0 group-hover:opacity-100 transition-opacity">
          {onTopUpClick && (
            <button
              onClick={() => onTopUpClick(listing)}
              title="Top up to outrank"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted transition"
            >
              <ArrowUpCircle className="h-4 w-4 text-amber-500" />
            </button>
          )}

          <a
            href={`/out/${listing.id}`}
            target="_blank"
            rel="sponsored noopener noreferrer"
            title="Visit Website"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-foreground text-background hover:bg-foreground/90 transition"
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </div>
    </div>
  );
}
