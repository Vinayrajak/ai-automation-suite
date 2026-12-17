import { formatCents, formatCompactNumber } from "@/lib/utils";
import { Globe, DollarSign, MousePointerClick, Trophy } from "lucide-react";

interface StatsStripProps {
  totalListings: number;
  totalPaidCents: number;
  totalClicks: number;
  leaderPaidCents: number;
}

export function StatsStrip({
  totalListings,
  totalPaidCents,
  totalClicks,
  leaderPaidCents,
}: StatsStripProps) {
  const minToBeatLeader = leaderPaidCents > 0 ? leaderPaidCents + 500 : 500;

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4 my-6">
      <div className="flex flex-col rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <Globe className="h-4 w-4 text-primary" />
          <span>Listed Sites</span>
        </div>
        <span className="mt-2 text-2xl font-black tabular-nums tracking-tight text-foreground">
          {formatCompactNumber(totalListings)}
        </span>
      </div>

      <div className="flex flex-col rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <DollarSign className="h-4 w-4 text-emerald-500" />
          <span>Total Pool</span>
        </div>
        <span className="mt-2 text-2xl font-black tabular-nums tracking-tight text-foreground">
          {formatCents(totalPaidCents)}
        </span>
      </div>

      <div className="flex flex-col rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <MousePointerClick className="h-4 w-4 text-blue-500" />
          <span>Total Clicks</span>
        </div>
        <span className="mt-2 text-2xl font-black tabular-nums tracking-tight text-foreground">
          {formatCompactNumber(totalClicks)}
        </span>
      </div>

      <div className="flex flex-col rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 shadow-sm">
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
          <Trophy className="h-4 w-4 text-amber-500" />
          <span>Price for #1</span>
        </div>
        <span className="mt-2 text-2xl font-black tabular-nums tracking-tight text-amber-600 dark:text-amber-400">
          {formatCents(minToBeatLeader)}
        </span>
      </div>
    </div>
  );
}
