"use client";

import * as React from "react";
import { formatCents } from "@/lib/utils";
import { ArrowRight, Flame, Zap, Plus } from "lucide-react";

interface HeroClaimBarProps {
  leaderPaidCents: number;
  onlineCount: number;
  totalVolumeCents: number;
  onClaimUrl: (url: string) => void;
}

export function HeroClaimBar({
  leaderPaidCents,
  onlineCount,
  totalVolumeCents,
  onClaimUrl,
}: HeroClaimBarProps) {
  const [inputUrl, setInputUrl] = React.useState("");
  const priceToClaimRankOne = leaderPaidCents > 0 ? leaderPaidCents + 500 : 500;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputUrl.trim()) return;
    onClaimUrl(inputUrl.trim());
  };

  return (
    <div className="flex flex-col items-center justify-center pt-8 pb-10 text-center">
      {/* Top micro badges */}
      <div className="flex flex-wrap items-center justify-center gap-2 mb-6">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3.5 py-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75"></span>
            <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500"></span>
          </span>
          <Flame className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
          <span><strong className="tabular-nums">{onlineCount}</strong> Online</span>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground shadow-xs">
          <Zap className="h-3 w-3 text-amber-500 fill-amber-500" />
          <span><strong className="text-foreground tabular-nums">{formatCents(totalVolumeCents)}</strong> Total Volume</span>
        </div>

        <button
          onClick={() => onClaimUrl("")}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground shadow-xs hover:text-foreground transition"
        >
          <Plus className="h-3 w-3" />
          <span>Submit Listing</span>
        </button>
      </div>

      {/* Main Headline: Claim #1 for ~$10.00 -> */}
      <h1>
        <button
          onClick={() => onClaimUrl("")}
          className="group inline-flex items-center gap-2 text-3xl sm:text-4xl md:text-5xl font-black tracking-tight text-foreground transition-transform hover:scale-[1.01]"
        >
          <span>Claim #1 for</span>
          <span className="text-amber-500 dark:text-amber-400 underline decoration-amber-500/40 underline-offset-6 decoration-2 font-mono tabular-nums">
            ~{formatCents(priceToClaimRankOne)}
          </span>
          <ArrowRight className="h-7 w-7 text-amber-500 dark:text-amber-400 transition-transform group-hover:translate-x-1" />
        </button>
      </h1>

      {/* Quick Input Bar */}
      <form onSubmit={handleSubmit} className="mt-6 flex w-full max-w-lg items-center gap-2 px-4">
        <div className="relative flex-1">
          <input
            type="text"
            value={inputUrl}
            onChange={(e) => setInputUrl(e.target.value)}
            placeholder="Enter your URL (e.g. yoursite.com)"
            className="w-full rounded-full border border-border bg-card py-3 pl-5 pr-4 text-sm text-foreground placeholder-muted-foreground shadow-xs focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
          />
        </div>
        <button
          type="submit"
          className="rounded-full bg-amber-500 px-6 py-3 text-sm font-black text-black shadow-md transition hover:bg-amber-400 active:scale-95 shrink-0"
        >
          Claim Spot
        </button>
      </form>
    </div>
  );
}
