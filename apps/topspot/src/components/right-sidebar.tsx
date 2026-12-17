"use client";

import { formatCents } from "@/lib/utils";
import { Flame, Zap } from "lucide-react";
import type { ActivityEvent } from "./activity-ticker";

interface RightSidebarProps {
  activityEvents: ActivityEvent[];
}

export function RightSidebar({ activityEvents }: RightSidebarProps) {
  return (
    <aside className="w-full lg:w-72 shrink-0 space-y-6">
      {/* Top Gainers */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">
          <Flame className="h-3.5 w-3.5 text-amber-500 fill-amber-500" />
          <span>Top Gainers (24h)</span>
        </div>

        <div className="space-y-2.5">
          {activityEvents.length > 0 ? (
            activityEvents.slice(0, 3).map((item, idx) => (
              <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-amber-500/10 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                    {item.listingTitle.charAt(0)}
                  </span>
                  <span className="font-semibold text-foreground truncate max-w-[110px]">
                    {item.listingTitle}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400">
                    +{idx === 0 ? "1" : "2"}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-muted-foreground tabular-nums">
                    {formatCents(item.amountCents)}
                  </span>
                </div>
              </div>
            ))
          ) : (
            <div className="text-xs text-muted-foreground py-2 text-center">
              New gainers will appear here.
            </div>
          )}
        </div>
      </div>

      {/* Live Activity Ticker List */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">
          <Zap className="h-3.5 w-3.5 text-amber-500 fill-amber-500" />
          <span>Live Activity</span>
        </div>

        <div className="space-y-3">
          {activityEvents.slice(0, 5).map((evt) => (
            <div key={evt.id} className="flex flex-col gap-0.5 text-xs border-b border-border/50 pb-2.5 last:border-0 last:pb-0">
              <div className="flex items-center justify-between">
                <span className="font-bold text-foreground truncate max-w-[120px]">
                  {evt.listingTitle}
                </span>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums text-[11px]">
                  {formatCents(evt.amountCents)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                <span className="capitalize">
                  {evt.type === "took_first" ? "Seized #1 Spot" : evt.type === "topup" ? "Topped up" : "New listing"}
                </span>
                <span>Just now</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
