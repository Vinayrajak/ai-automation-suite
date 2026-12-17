"use client";

import * as React from "react";
import { normalizeUrl } from "@/lib/url-normalizer";
import { formatCents } from "@/lib/utils";
import {
  calculatePriceForRank,
  calculateRankForAmount,
  DEFAULT_PRICING_CONFIG,
  type LeaderboardEntry,
} from "@/lib/pricing";
import { TurnstileWidget } from "./turnstile-widget";
import { Crown, Sparkles, ArrowUpCircle, AlertCircle, Loader2 } from "lucide-react";

export interface ClaimFormCategory {
  id: string;
  slug: string;
  name: string;
}

interface ClaimFormProps {
  categories: ClaimFormCategory[];
  currentBoard: LeaderboardEntry[];
  initialUrl?: string;
  onSuccessRedirect?: (checkoutUrl: string) => void;
}

export function ClaimForm({
  categories,
  currentBoard,
  initialUrl = "",
  onSuccessRedirect,
}: ClaimFormProps) {
  // Form fields
  const [url, setUrl] = React.useState(initialUrl);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [categoryId, setCategoryId] = React.useState(categories[0]?.id || "");
  const [email, setEmail] = React.useState("");
  const [turnstileToken, setTurnstileToken] = React.useState("1x00000000000000000000AA");
  const [acceptedTerms, setAcceptedTerms] = React.useState(false);

  // Pricing & Rank calculation
  const [targetRank, setTargetRank] = React.useState<number>(1);
  const [customAmountDollars, setCustomAmountDollars] = React.useState<string>("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  // URL normalization state
  const normResult = React.useMemo(() => normalizeUrl(url), [url]);

  // Check if URL is existing on the board (Top-up mode)
  const existingListing = React.useMemo(() => {
    if (!normResult.isValid) return null;
    return currentBoard.find(
      (b: any) =>
        b.normalizedUrl === normResult.normalizedUrl || b.id === normResult.normalizedUrl
    );
  }, [normResult, currentBoard]);

  const currentPaidCents = existingListing ? existingListing.totalPaidCents : 0;
  const isTopUp = currentPaidCents > 0;

  // Calculate required amount to reach chosen target rank
  const rankCalc = React.useMemo(() => {
    return calculatePriceForRank({
      targetRank,
      board: currentBoard,
      currentPaidCents,
      excludeListingId: existingListing?.id,
      config: DEFAULT_PRICING_CONFIG,
    });
  }, [targetRank, currentBoard, currentPaidCents, existingListing]);

  // Synchronize custom amount if not manually changed
  React.useEffect(() => {
    if (!customAmountDollars || parseFloat(customAmountDollars) < rankCalc.amountToChargeCents / 100) {
      setCustomAmountDollars((rankCalc.amountToChargeCents / 100).toFixed(2));
    }
  }, [rankCalc.amountToChargeCents]);

  const parsedAmountCents = Math.round((parseFloat(customAmountDollars) || 0) * 100);

  // Predict where the user lands based on parsedAmountCents
  const rankPrediction = React.useMemo(() => {
    return calculateRankForAmount({
      amountCents: parsedAmountCents,
      currentPaidCents,
      board: currentBoard,
      listingId: existingListing?.id,
      config: DEFAULT_PRICING_CONFIG,
    });
  }, [parsedAmountCents, currentPaidCents, currentBoard, existingListing]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!normResult.isValid) {
      setFormError(normResult.error || "Please enter a valid website URL.");
      return;
    }

    if (!title.trim()) {
      setFormError("Title is required.");
      return;
    }

    if (!description.trim()) {
      setFormError("Description is required.");
      return;
    }

    if (!email.trim() || !email.includes("@")) {
      setFormError("A valid email address is required for your receipt.");
      return;
    }

    if (!acceptedTerms) {
      setFormError("You must acknowledge that all payments are final and non-refundable.");
      return;
    }

    if (!rankPrediction.isValid) {
      setFormError(rankPrediction.errorMessage || "Invalid payment amount.");
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawUrl: url,
          title: title.trim(),
          description: description.trim(),
          categoryId,
          email: email.trim(),
          amountCents: parsedAmountCents,
          turnstileToken,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Checkout session creation failed.");
      }

      if (data.checkoutUrl) {
        if (onSuccessRedirect) {
          onSuccessRedirect(data.checkoutUrl);
        } else {
          window.location.href = data.checkoutUrl;
        }
      }
    } catch (err: any) {
      setFormError(err.message || "An unexpected error occurred.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Top-up Notice */}
      {isTopUp && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
          <ArrowUpCircle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <strong className="font-bold text-foreground">Top-Up Detected!</strong>
            <p className="mt-1 text-muted-foreground">
              This URL has already paid{" "}
              <strong className="text-foreground font-mono">
                {formatCents(currentPaidCents)}
              </strong>
              . You only pay the difference to climb higher on the board!
            </p>
          </div>
        </div>
      )}

      {/* URL Input */}
      <div>
        <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
          Website or Product URL
        </label>
        <input
          type="text"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://example.com"
          required
          className="w-full rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm text-foreground placeholder-muted-foreground focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 font-mono"
        />
        {normResult.isValid && (
          <p className="mt-1 text-[11px] text-muted-foreground">
            Canonical URL: <span className="font-mono text-foreground">{normResult.normalizedUrl}</span>
          </p>
        )}
      </div>

      {/* Title & Description */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Title
            </label>
            <span className="text-[10px] text-muted-foreground">{title.length}/60</span>
          </div>
          <input
            type="text"
            maxLength={60}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. My Amazing SaaS"
            required
            className="w-full rounded-lg border border-border bg-card px-3.5 py-2 text-sm text-foreground placeholder-muted-foreground focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
          />
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
            Category
          </label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm text-foreground focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Description
          </label>
          <span className="text-[10px] text-muted-foreground">{description.length}/140</span>
        </div>
        <textarea
          rows={2}
          maxLength={140}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="One compelling sentence about what your product does..."
          required
          className="w-full rounded-lg border border-border bg-card px-3.5 py-2 text-sm text-foreground placeholder-muted-foreground focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
        />
      </div>

      {/* Live "Price to reach Rank N" Calculator */}
      <div className="rounded-xl border border-border bg-muted/40 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-foreground">
            Target Leaderboard Rank
          </span>
          <span className="text-xs text-muted-foreground">Quick Select:</span>
        </div>

        {/* Quick Rank Buttons */}
        <div className="grid grid-cols-4 gap-2">
          {[1, 2, 3, 5].map((r) => {
            const isSelected = targetRank === r;
            return (
              <button
                type="button"
                key={r}
                onClick={() => {
                  setTargetRank(r);
                  const calc = calculatePriceForRank({
                    targetRank: r,
                    board: currentBoard,
                    currentPaidCents,
                    excludeListingId: existingListing?.id,
                  });
                  setCustomAmountDollars((calc.amountToChargeCents / 100).toFixed(2));
                }}
                className={`flex flex-col items-center justify-center rounded-lg border py-2 text-xs font-bold transition ${
                  isSelected
                    ? "border-amber-500 bg-amber-500 text-black shadow-sm"
                    : "border-border bg-card text-foreground hover:bg-muted"
                }`}
              >
                <span className="flex items-center gap-1">
                  {r === 1 && <Crown className="h-3 w-3 fill-current" />}
                  Rank #{r}
                </span>
              </button>
            );
          })}
        </div>

        {/* Amount input & Live Preview */}
        <div className="pt-2 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
              Amount to Pay (USD)
            </label>
            <div className="relative w-36">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-muted-foreground font-bold">
                $
              </span>
              <input
                type="number"
                step="1"
                min={isTopUp ? "1.00" : "5.00"}
                value={customAmountDollars}
                onChange={(e) => setCustomAmountDollars(e.target.value)}
                className="w-full rounded-lg border border-border bg-card py-1.5 pl-7 pr-3 text-sm font-bold font-mono text-foreground focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Outcome Prediction Badge */}
          <div className="flex flex-col sm:items-end">
            <span className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">
              Live Projected Rank
            </span>
            <div className="mt-1 flex items-center gap-2">
              <span
                className={`rounded-lg px-2.5 py-1 text-xs font-black tabular-nums font-mono ${
                  rankPrediction.willTakeNumberOne
                    ? "bg-amber-500 text-black animate-pulseGlow"
                    : "bg-foreground text-background"
                }`}
              >
                Lands at Rank #{rankPrediction.predictedRank}
              </span>
              <span className="text-xs text-muted-foreground font-mono">
                (Total: {formatCents(rankPrediction.newTotalCents)})
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Buyer Email */}
      <div>
        <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
          Receipt Email
        </label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@domain.com"
          required
          className="w-full rounded-lg border border-border bg-card px-3.5 py-2 text-sm text-foreground placeholder-muted-foreground focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
        />
      </div>

      {/* Turnstile Bot Protection */}
      <TurnstileWidget onVerify={(token) => setTurnstileToken(token)} />

      {/* Non-Refundable Checkbox */}
      <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/20 p-3">
        <input
          type="checkbox"
          id="terms-check"
          checked={acceptedTerms}
          onChange={(e) => setAcceptedTerms(e.target.checked)}
          required
          className="h-4 w-4 rounded border-border text-amber-500 focus:ring-amber-500 mt-0.5"
        />
        <label htmlFor="terms-check" className="text-xs text-muted-foreground leading-normal">
          <strong className="text-foreground">I understand payments are final and non-refundable.</strong>{" "}
          Outbound links are sponsored and hold no SEO value. Rank is determined dynamically by total verified payments.
        </label>
      </div>

      {/* Error Message */}
      {formError && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      {/* Submit Button */}
      <button
        type="submit"
        disabled={isSubmitting || !acceptedTerms}
        className="w-full flex items-center justify-center gap-2 rounded-lg bg-amber-500 py-3 text-sm font-black text-black shadow-md transition hover:bg-amber-400 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Validating & Securing Spot...</span>
          </>
        ) : (
          <>
            <Sparkles className="h-4 w-4 fill-black" />
            <span>
              Proceed to Checkout — {formatCents(parsedAmountCents)}
            </span>
          </>
        )}
      </button>
    </form>
  );
}
