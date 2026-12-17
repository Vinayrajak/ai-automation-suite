import { describe, it, expect } from "vitest";
import {
  calculatePriceForRank,
  calculateRankForAmount,
  DEFAULT_PRICING_CONFIG,
} from "@/lib/pricing";

describe("Pricing Rules Engine (Unit Tests)", () => {
  const baseConfig = DEFAULT_PRICING_CONFIG; // minNew: $5, rank1Premium: $5, minStep: $1

  const mockBoard = [
    { id: "site-1", totalPaidCents: 5000, firstPaidAt: new Date("2026-01-01T00:00:00Z") }, // Rank 1: $50.00
    { id: "site-2", totalPaidCents: 3000, firstPaidAt: new Date("2026-01-02T00:00:00Z") }, // Rank 2: $30.00
    { id: "site-3", totalPaidCents: 2000, firstPaidAt: new Date("2026-01-03T00:00:00Z") }, // Rank 3: $20.00
  ];

  describe("Rule: Minimum price for new listings", () => {
    it("enforces $5.00 minimum for new listings even if target rank is bottom of board", () => {
      const result = calculatePriceForRank({
        targetRank: 4,
        board: mockBoard,
        config: baseConfig,
      });

      expect(result.requiredTotalCents).toBe(500); // $5.00
      expect(result.amountToChargeCents).toBe(500);
      expect(result.isTopUp).toBe(false);
    });

    it("rejects payments below $5.00 for new listings", () => {
      const pred = calculateRankForAmount({
        amountCents: 499,
        board: mockBoard,
        config: baseConfig,
      });

      expect(pred.isValid).toBe(false);
      expect(pred.errorMessage).toContain("Minimum payment is $5.00");
    });
  });

  describe("Rule: Claiming #1 requires (Leader + $5.00)", () => {
    it("calculates price to take #1 from current leader ($50.00) as $55.00", () => {
      const result = calculatePriceForRank({
        targetRank: 1,
        board: mockBoard,
        config: baseConfig,
      });

      // Leader has $50.00 (5000 cents). Leader + $5.00 = $55.00 (5500 cents).
      expect(result.requiredTotalCents).toBe(5500);
      expect(result.amountToChargeCents).toBe(5500);
      expect(result.targetRank).toBe(1);
    });

    it("requires $5.00 if board is empty", () => {
      const result = calculatePriceForRank({
        targetRank: 1,
        board: [],
        config: baseConfig,
      });

      expect(result.requiredTotalCents).toBe(500);
      expect(result.amountToChargeCents).toBe(500);
    });

    it("falls back to rank #2 if payment exceeds leader but by less than $5.00 premium", () => {
      // Leader is $50.00. Buyer pays $52.00 (beats $50 by $2, but needs +$5).
      const pred = calculateRankForAmount({
        amountCents: 5200,
        board: mockBoard,
        config: baseConfig,
      });

      expect(pred.willTakeNumberOne).toBe(false);
      expect(pred.predictedRank).toBe(2);
    });

    it("successfully predicts rank #1 when paying at least (Leader + $5.00)", () => {
      const pred = calculateRankForAmount({
        amountCents: 5500,
        board: mockBoard,
        config: baseConfig,
      });

      expect(pred.willTakeNumberOne).toBe(true);
      expect(pred.predictedRank).toBe(1);
    });
  });

  describe("Rule: Taking Rank N (where N > 1) requires incumbent + $1.00 step", () => {
    it("calculates price to take rank 2 from incumbent ($30.00) as $31.00", () => {
      const result = calculatePriceForRank({
        targetRank: 2,
        board: mockBoard,
        config: baseConfig,
      });

      // Incumbent at rank 2 has 3000 cents. +100 cents = 3100 cents ($31.00).
      expect(result.requiredTotalCents).toBe(3100);
      expect(result.amountToChargeCents).toBe(3100);
    });

    it("calculates price to take rank 3 from incumbent ($20.00) as $21.00", () => {
      const result = calculatePriceForRank({
        targetRank: 3,
        board: mockBoard,
        config: baseConfig,
      });

      // Incumbent at rank 3 has 2000 cents. +100 cents = 2100 cents ($21.00).
      expect(result.requiredTotalCents).toBe(2100);
      expect(result.amountToChargeCents).toBe(2100);
    });
  });

  describe("Rule: Ties never displace earlier listings", () => {
    it("does not displace an incumbent if paying exact equal total", () => {
      // Paying exactly 3000 cents (same as rank 2) should land at rank 3, not rank 2
      const pred = calculateRankForAmount({
        amountCents: 3000,
        board: mockBoard,
        config: baseConfig,
      });

      // Site-1 ($50.00) is > $30.00 -> 1 ahead
      // Site-2 ($30.00) was paid earlier -> 1 ahead
      // So new bidder lands at rank 3!
      expect(pred.predictedRank).toBe(3);
    });
  });

  describe("Rule: Top-up charges only the difference", () => {
    it("charges only the delta when an existing listing tops up to reach #1", () => {
      // Existing listing has already paid $20.00 (2000 cents, currently rank 3)
      // Leader has $50.00 (5000 cents). Required total for #1 is $55.00 (5500 cents).
      const result = calculatePriceForRank({
        targetRank: 1,
        board: mockBoard,
        currentPaidCents: 2000,
        excludeListingId: "site-3",
        config: baseConfig,
      });

      expect(result.isTopUp).toBe(true);
      expect(result.requiredTotalCents).toBe(5500);
      expect(result.amountToChargeCents).toBe(3500); // 5500 - 2000 = $35.00
    });

    it("charges only the delta when topping up to reach rank 2", () => {
      // Currently has $20.00 (2000 cents). Incumbent at rank 2 has $30.00.
      // Required total = $31.00 (3100 cents).
      const result = calculatePriceForRank({
        targetRank: 2,
        board: mockBoard,
        currentPaidCents: 2000,
        excludeListingId: "site-3",
        config: baseConfig,
      });

      expect(result.requiredTotalCents).toBe(3100);
      expect(result.amountToChargeCents).toBe(1100); // 3100 - 2000 = $11.00
    });

    it("enforces minimum top-up step ($1.00)", () => {
      const pred = calculateRankForAmount({
        amountCents: 50, // only $0.50
        currentPaidCents: 2000,
        board: mockBoard,
        config: baseConfig,
      });

      expect(pred.isValid).toBe(false);
      expect(pred.errorMessage).toContain("Minimum payment is $1.00");
    });
  });
});
