"use client";

import { formatCents } from "@/lib/utils";
import { Zap, Crown, Sparkles } from "lucide-react";

export interface ActivityEvent {
  id: string;
  type: "new_listing" | "took_first" | "topup" | string;
  listingTitle: string;
  amountCents: number;
  createdAt: string;
}

interface ActivityTickerProps {
  events: ActivityEvent[];
}

export function ActivityTicker({ events }: ActivityTickerProps) {
  if (!events || events.length === 0) {
    return null;
  }

  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-border bg-card/70 py-2.5 px-3 shadow-inner my-2">
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1.5 rounded bg-amber-500/10 px-2 py-0.5 text-[11px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 shrink-0">
          <Zap className="h-3 w-3 fill-amber-500 text-amber-500" />
          <span>Live Ticker</span>
        </div>

        <div className="flex items-center gap-6 overflow-x-auto no-scrollbar scroll-smooth text-xs text-muted-foreground whitespace-nowrap">
          {events.slice(0, 10).map((event) => {
            const isRank1 = event.type === "took_first";
            return (
              <div
                key={event.id}
                className={`inline-flex items-center gap-1.5 transition-all ${
                  isRank1
                    ? "font-bold text-amber-600 dark:text-amber-400 animate-pulseGlow"
                    : "text-foreground"
                }`}
              >
                {isRank1 ? (
                  <Crown className="h-3.5 w-3.5 text-amber-500 fill-amber-500 inline" />
                ) : event.type === "new_listing" ? (
                  <Sparkles className="h-3.5 w-3.5 text-blue-500 inline" />
                ) : (
                  <Zap className="h-3.5 w-3.5 text-emerald-500 inline" />
                )}

                <span className="font-semibold">{event.listingTitle}</span>
                <span className="text-muted-foreground">
                  {event.type === "took_first"
                    ? "seized #1 with"
                    : event.type === "topup"
                    ? "topped up"
                    : "joined with"}
                </span>
                <span className="font-mono font-bold text-foreground tabular-nums">
                  {formatCents(event.amountCents)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
