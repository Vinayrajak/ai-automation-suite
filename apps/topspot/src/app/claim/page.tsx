"use client";

import * as React from "react";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { ClaimForm, type ClaimFormCategory } from "@/components/claim-form";
import type { LeaderboardEntry } from "@/lib/pricing";
import { ArrowLeft, ShieldCheck, Zap, Lock } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

const CATEGORIES: ClaimFormCategory[] = [
  { id: "1", slug: "ai-tools", name: "AI Tools" },
  { id: "2", slug: "saas", name: "SaaS" },
  { id: "3", slug: "dev-tools", name: "Dev Tools" },
  { id: "4", slug: "marketing", name: "Marketing" },
  { id: "5", slug: "crypto", name: "Crypto & Web3" },
  { id: "6", slug: "design", name: "Design & Creative" },
  { id: "7", slug: "games", name: "Games" },
  { id: "8", slug: "newsletters", name: "Newsletters" },
  { id: "9", slug: "ecommerce", name: "E-Commerce" },
  { id: "10", slug: "productivity", name: "Productivity" },
  { id: "11", slug: "mobile-apps", name: "Mobile Apps" },
  { id: "12", slug: "other", name: "Other" },
];

function ClaimPageContent() {
  const searchParams = useSearchParams();
  const initialUrl = searchParams.get("url") || "";

  // Mock current board snapshot (in production, loaded via server action or API)
  const currentBoard: LeaderboardEntry[] = [
    { id: "founder-topspot-1", totalPaidCents: 100, firstPaidAt: new Date().toISOString() },
    { id: "sample-listing-2", totalPaidCents: 50, firstPaidAt: new Date().toISOString() },
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <Header />

      <main className="container mx-auto max-w-2xl flex-1 px-4 sm:px-6 py-8">
        <div className="mb-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Leaderboard</span>
          </Link>
          <h1 className="mt-3 text-2xl sm:text-3xl font-black tracking-tight text-foreground">
            Claim or Top-Up a Spot
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
            Enter your URL, choose your target rank, and complete checkout. Your site goes live on the board the instant payment confirms.
          </p>
        </div>

        {/* Feature Badges */}
        <div className="grid grid-cols-3 gap-2 py-3 mb-6 border-y border-border text-center">
          <div className="flex flex-col items-center gap-1">
            <Zap className="h-4 w-4 text-amber-500" />
            <span className="text-[11px] font-bold text-foreground">Instant Real-Time</span>
            <span className="text-[10px] text-muted-foreground">Live webhook updates</span>
          </div>
          <div className="flex flex-col items-center gap-1">
            <Lock className="h-4 w-4 text-emerald-500" />
            <span className="text-[11px] font-bold text-foreground">Server Validated</span>
            <span className="text-[10px] text-muted-foreground">Tamper-proof math</span>
          </div>
          <div className="flex flex-col items-center gap-1">
            <ShieldCheck className="h-4 w-4 text-blue-500" />
            <span className="text-[11px] font-bold text-foreground">SSRF Protected</span>
            <span className="text-[10px] text-muted-foreground">Safe reachability check</span>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <ClaimForm
            categories={CATEGORIES}
            currentBoard={currentBoard}
            initialUrl={initialUrl}
          />
        </div>
      </main>

      <Footer />
    </div>
  );
}

export default function ClaimPage() {
  return (
    <React.Suspense fallback={<div className="p-8 text-center">Loading claim form...</div>}>
      <ClaimPageContent />
    </React.Suspense>
  );
}
