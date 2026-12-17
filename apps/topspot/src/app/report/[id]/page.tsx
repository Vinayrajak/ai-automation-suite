"use client";

import * as React from "react";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import Link from "next/link";
import { ArrowLeft, Flag, CheckCircle2 } from "lucide-react";
import { useParams } from "next/navigation";

export default function ReportPage() {
  const params = useParams();
  const listingId = params.id as string;
  const [reason, setReason] = React.useState("");
  const [submitted, setSubmitted] = React.useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return;
    setSubmitted(true);
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Header />

      <main className="container mx-auto max-w-xl flex-1 px-4 sm:px-6 py-12">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors mb-6"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Leaderboard</span>
        </Link>

        {submitted ? (
          <div className="rounded-2xl border border-emerald-500/30 bg-card p-8 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
            <h1 className="mt-4 text-xl font-bold text-foreground">Report Received</h1>
            <p className="mt-2 text-xs text-muted-foreground">
              Thank you for keeping the community safe. Our administrators will review the reported listing against our safety guidelines within 24 hours.
            </p>
            <Link
              href="/"
              className="mt-6 inline-flex rounded-lg bg-foreground px-4 py-2 text-xs font-bold text-background transition hover:bg-foreground/90"
            >
              Back to Leaderboard
            </Link>
          </div>
        ) : (
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <div className="flex items-center gap-2 text-destructive mb-2">
              <Flag className="h-5 w-5" />
              <h1 className="text-xl font-black text-foreground">Report Listing</h1>
            </div>
            <p className="text-xs text-muted-foreground mb-6">
              Listing ID: <code className="font-mono text-foreground">{listingId}</code>
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                  Reason for Report
                </label>
                <textarea
                  rows={4}
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Explain why this listing violates platform guidelines (malware, phishing, scam, adult content, impersonation)..."
                  className="w-full rounded-lg border border-border bg-background p-3 text-xs text-foreground placeholder-muted-foreground focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>

              <button
                type="submit"
                className="w-full rounded-lg bg-destructive py-2.5 text-xs font-bold text-destructive-foreground transition hover:bg-destructive/90"
              >
                Submit Report
              </button>
            </form>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
