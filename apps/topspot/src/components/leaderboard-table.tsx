"use client";

import { LeaderboardRow, type ListingRowData } from "./leaderboard-row";
import { PlusCircle, SearchX } from "lucide-react";

interface LeaderboardTableProps {
  listings: ListingRowData[];
  isLoading?: boolean;
  onTopUpClick?: (listing: ListingRowData) => void;
  onClaimClick?: () => void;
}

export function LeaderboardTable({
  listings,
  isLoading,
  onTopUpClick,
  onClaimClick,
}: LeaderboardTableProps) {
  if (isLoading) {
    return (
      <div className="space-y-3">
        {[...Array(5)].map((_, i) => (
          <div
            key={i}
            className="flex h-24 animate-pulse rounded-xl border border-border bg-card/60 p-4"
          >
            <div className="flex items-center gap-4 w-full">
              <div className="h-10 w-10 rounded-lg bg-muted shrink-0" />
              <div className="h-10 w-10 rounded-lg bg-muted shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-1/3 rounded bg-muted" />
                <div className="h-3 w-2/3 rounded bg-muted" />
              </div>
              <div className="h-8 w-24 rounded bg-muted shrink-0" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (listings.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 py-16 px-4 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <SearchX className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-base font-bold text-foreground">
          No listings found
        </h3>
        <p className="mt-1 max-w-sm text-xs text-muted-foreground">
          No websites matched your filter criteria or search query.
        </p>
        {onClaimClick && (
          <button
            onClick={onClaimClick}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-black hover:bg-amber-400 transition"
          >
            <PlusCircle className="h-4 w-4" />
            <span>Be the first to claim this spot</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {listings.map((listing) => (
        <LeaderboardRow
          key={listing.id}
          listing={listing}
          onTopUpClick={onTopUpClick}
        />
      ))}
    </div>
  );
}
