"use client";

import * as React from "react";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, ArrowRight, Loader2, Sparkles, Trophy } from "lucide-react";
import { formatCents } from "@/lib/utils";

function ThanksContent() {
  const searchParams = useSearchParams();
  const paymentId = searchParams.get("payment_id") || "";
  const normalizedUrl = searchParams.get("url") || "";

  const [status, setStatus] = React.useState<"polling" | "confirmed" | "timeout">("polling");
  const [listingRank, setListingRank] = React.useState<number | null>(null);
  const [totalPaidCents, setTotalPaidCents] = React.useState<number | null>(null);
  const [secondsElapsed, setSecondsElapsed] = React.useState(0);

  React.useEffect(() => {
    let interval: NodeJS.Timeout;
    const startTime = Date.now();

    const checkStatus = async () => {
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      setSecondsElapsed(elapsed);

      if (elapsed > 30) {
        setStatus("timeout");
        return;
      }

      try {
        const res = await fetch(`/api/payment-status?url=${encodeURIComponent(normalizedUrl)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.confirmed) {
            setStatus("confirmed");
            setListingRank(data.rank);
            setTotalPaidCents(data.totalPaidCents);
            return;
          }
        }
      } catch (err) {
        // Continue polling
      }
    };

    // Poll every 2 seconds
    interval = setInterval(checkStatus, 2000);
    checkStatus();

    return () => clearInterval(interval);
  }, [normalizedUrl, paymentId]);

  return (
    <div className="flex min-h-screen flex-col">
      <Header />

      <main className="container mx-auto max-w-xl flex-1 px-4 sm:px-6 py-12 flex flex-col items-center justify-center text-center">
        {status === "confirmed" ? (
          <div className="rounded-2xl border border-emerald-500/30 bg-card p-8 shadow-lg max-w-md w-full">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500">
              <CheckCircle2 className="h-10 w-10" />
            </div>

            <h1 className="mt-5 text-2xl font-black tracking-tight text-foreground">
              Payment Confirmed!
            </h1>
            <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
              Your transaction has settled. Your website is now live on the public leaderboard.
            </p>

            <div className="my-6 rounded-xl border border-border bg-muted/30 p-4">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Your Current Position
              </span>
              <div className="mt-1 flex items-center justify-center gap-2">
                <Trophy className="h-5 w-5 text-amber-500" />
                <span className="text-3xl font-black text-foreground font-mono">
                  #{listingRank ?? 1}
                </span>
              </div>
              {totalPaidCents && (
                <span className="text-xs text-muted-foreground font-mono mt-1 block">
                  Total Invested: {formatCents(totalPaidCents)}
                </span>
              )}
            </div>

            <Link
              href="/"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 py-3 text-sm font-bold text-black transition hover:bg-amber-400 active:scale-95"
            >
              <span>View on Live Board</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : status === "polling" ? (
          <div className="rounded-2xl border border-border bg-card p-8 shadow-sm max-w-md w-full">
            <Loader2 className="mx-auto h-10 w-10 animate-spin text-amber-500" />
            <h1 className="mt-4 text-xl font-bold tracking-tight text-foreground">
              Awaiting Webhook Confirmation...
            </h1>
            <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
              We are waiting for payment provider verification. This usually takes just a few seconds ({secondsElapsed}s elapsed).
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-border bg-card p-8 shadow-sm max-w-md w-full">
            <Sparkles className="mx-auto h-10 w-10 text-amber-500" />
            <h1 className="mt-4 text-xl font-bold tracking-tight text-foreground">
              Payment Received
            </h1>
            <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
              Your payment is processing. The leaderboard will automatically update with your new rank within 1 minute.
            </p>
            <Link
              href="/"
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-foreground py-2.5 text-xs font-bold text-background transition hover:bg-foreground/90"
            >
              <span>Return to Leaderboard</span>
            </Link>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}

export default function ThanksPage() {
  return (
    <React.Suspense fallback={<div className="p-8 text-center">Loading...</div>}>
      <ThanksContent />
    </React.Suspense>
  );
}
