import { formatCents, formatCompactNumber } from "@/lib/utils";

interface BottomStatsProps {
  totalClicks: number;
  totalVolumeCents: number;
  totalListings: number;
}

export function BottomStats({
  totalClicks,
  totalVolumeCents,
  totalListings,
}: BottomStatsProps) {
  return (
    <div className="mt-16 pt-12 border-t border-border/80 text-center space-y-8">
      {/* 3-Col Big Figures */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 max-w-2xl mx-auto">
        <div>
          <div className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-foreground tabular-nums">
            ~ {formatCompactNumber(totalClicks || 24)}
          </div>
          <div className="mt-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Outbound Clicks
          </div>
        </div>

        <div>
          <div className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-amber-500 tabular-nums">
            {formatCents(totalVolumeCents)}
          </div>
          <div className="mt-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Total Paid Volume
          </div>
        </div>

        <div>
          <div className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-foreground tabular-nums">
            {totalListings}
          </div>
          <div className="mt-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Websites Ranked
          </div>
        </div>
      </div>

      {/* Signature bottom disclaimer */}
      <div className="max-w-xl mx-auto pt-6 text-[11px] leading-relaxed text-muted-foreground font-medium">
        Links carry <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-foreground">rel=&quot;sponsored noopener noreferrer&quot;</code> and have no SEO value. All payments are non-refundable. Rankings are governed strictly by total verified dollars paid.
      </div>
    </div>
  );
}
