import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import Link from "next/link";
import { ArrowLeft, Check, ShieldAlert, DollarSign, Trophy, RefreshCw } from "lucide-react";

export default function RulesPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />

      <main className="container mx-auto max-w-3xl flex-1 px-4 sm:px-6 py-10">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors mb-6"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Leaderboard</span>
        </Link>

        <h1 className="text-3xl font-black tracking-tight text-foreground">
          Platform Rules & Transparent Ranking Math
        </h1>
        <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
          TopSpot is a 100% transparent pay-to-rank public directory. We operate on strict, immutable rules computed entirely by database code.
        </p>

        <div className="mt-8 space-y-8">
          <section className="rounded-xl border border-border bg-card p-6 shadow-sm">
            <div className="flex items-center gap-2.5 text-base font-bold text-foreground mb-3">
              <Trophy className="h-5 w-5 text-amber-500" />
              <h2>1. How Rank is Calculated</h2>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Rank is strictly calculated dynamically in SQL via:
            </p>
            <div className="my-3 rounded-lg bg-muted p-3 font-mono text-xs text-foreground">
              ROW_NUMBER() OVER (ORDER BY total_paid_cents DESC, first_paid_at ASC)
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              The listing with the highest verified dollars paid occupies position #1. Ranks are never stored statically—they are always computed on-the-fly.
            </p>
          </section>

          <section className="rounded-xl border border-border bg-card p-6 shadow-sm">
            <div className="flex items-center gap-2.5 text-base font-bold text-foreground mb-3">
              <DollarSign className="h-5 w-5 text-emerald-500" />
              <h2>2. Pricing & Surcharges</h2>
            </div>
            <ul className="space-y-2 text-xs text-muted-foreground">
              <li className="flex items-start gap-2">
                <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                <span><strong>Minimum New Listing:</strong> $5.00 minimum to add any new website.</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                <span><strong>Overtaking #1:</strong> Taking the #1 crown requires paying at least the current leader&apos;s total plus a $5.00 premium.</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                <span><strong>Minimum Bid Step:</strong> Minimum step between bids is $1.00.</span>
              </li>
            </ul>
          </section>

          <section className="rounded-xl border border-border bg-card p-6 shadow-sm">
            <div className="flex items-center gap-2.5 text-base font-bold text-foreground mb-3">
              <RefreshCw className="h-5 w-5 text-blue-500" />
              <h2>3. Top-Ups & Equal Totals (Ties)</h2>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              If your listing gets displaced down the leaderboard, re-entering your URL lets you top up. You only pay the difference needed to climb back!
            </p>
            <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
              <strong>Ties:</strong> Equal totals never displace an incumbent. If website A reaches $50.00 first, and website B later pays $50.00, website A keeps the higher rank because their payment was recorded earlier (<code className="text-foreground">first_paid_at ASC</code>).
            </p>
          </section>

          <section className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 shadow-sm">
            <div className="flex items-center gap-2.5 text-base font-bold text-destructive mb-3">
              <ShieldAlert className="h-5 w-5" />
              <h2>4. Final Payments & Sponsored Outbound Links</h2>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              <strong>No Refunds:</strong> All payments are final and non-refundable once processed. The ranking order is dynamically determined by the free market.
            </p>
            <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
              <strong>Sponsored Links:</strong> Every outbound link is marked with <code className="text-foreground">rel=&quot;sponsored noopener noreferrer&quot;</code> and carries zero SEO backlink value.
            </p>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
