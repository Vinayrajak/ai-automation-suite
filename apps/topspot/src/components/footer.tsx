import Link from "next/link";
import { Flame } from "lucide-react";

export function Footer() {
  return (
    <footer className="mt-auto border-t border-border bg-card/50 py-10 text-xs text-muted-foreground">
      <div className="container mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          {/* Brand & Disclosure */}
          <div className="space-y-2 max-w-md">
            <div className="flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded bg-amber-500 text-black font-black">
                <Flame className="h-4 w-4 fill-black" />
              </div>
              <span className="text-sm font-bold text-foreground">TopSpot</span>
            </div>
            <p className="text-xs leading-relaxed">
              The 100% transparent pay-to-rank leaderboard. All outbound links use{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground">
                rel=&quot;sponsored noopener noreferrer&quot;
              </code>{" "}
              and carry no search-engine rank manipulation value. Click counts are self-reported by TopSpot&apos;s direct redirect tracker.
            </p>
          </div>

          {/* Links */}
          <div className="flex flex-wrap gap-x-6 gap-y-2 font-medium">
            <Link href="/rules" className="hover:text-foreground transition-colors">
              Rules & Pricing
            </Link>
            <Link href="/about" className="hover:text-foreground transition-colors">
              About
            </Link>
            <Link href="/terms" className="hover:text-foreground transition-colors">
              Terms of Service
            </Link>
            <Link href="/privacy" className="hover:text-foreground transition-colors">
              Privacy Policy
            </Link>
            <Link href="/refund-policy" className="hover:text-foreground transition-colors">
              Refund Policy
            </Link>
            <Link href="/admin" className="hover:text-foreground transition-colors opacity-70">
              Admin
            </Link>
          </div>
        </div>

        <div className="mt-8 border-t border-border pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px]">
          <span>&copy; {new Date().getFullYear()} TopSpot. All payments are non-refundable.</span>
          <span>Rank is calculated dynamically in SQL via total verified dollars paid.</span>
        </div>
      </div>
    </footer>
  );
}
