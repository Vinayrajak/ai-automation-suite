export interface PricingConfig {
  minNewListingCents: number; // default: 500 ($5.00)
  rankOnePremiumCents: number; // default: 500 ($5.00)
  minStepCents: number; // default: 100 ($1.00)
  rulesVersion: number; // default: 1
}

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  minNewListingCents: 500,
  rankOnePremiumCents: 500,
  minStepCents: 100,
  rulesVersion: 1,
};

export interface LeaderboardEntry {
  id: string;
  totalPaidCents: number;
  firstPaidAt?: Date | string | null;
}

export interface PriceCalculationResult {
  targetRank: number;
  requiredTotalCents: number;
  amountToChargeCents: number;
  minimumAllowedChargeCents: number;
  isTopUp: boolean;
  isValid: boolean;
  errorMessage?: string;
}

/**
 * Calculates the exact price and charge required to claim or climb to a target rank.
 *
 * Rules:
 * - Minimum price for a new listing: $5.00 (minNewListingCents)
 * - Claiming #1 requires paying at least (current leader's total + $5.00)
 * - To take rank N (where N > 1), one must pay at least (listing at rank N total + $1.00)
 * - If target rank N is beyond the bottom of the board, required total is minNewListingCents
 * - Equal totals never displace an earlier listing (strict > needed, hence +minStepCents)
 * - Top-up: re-entering an existing URL lets the owner add money; only the added amount is charged
 */
export function calculatePriceForRank(params: {
  targetRank: number;
  board: LeaderboardEntry[];
  currentPaidCents?: number;
  config?: Partial<PricingConfig>;
  excludeListingId?: string; // If topping up existing listing, exclude itself from displacement target
}): PriceCalculationResult {
  const config = { ...DEFAULT_PRICING_CONFIG, ...params.config };
  const currentPaid = Math.max(0, params.currentPaidCents || 0);
  const isTopUp = currentPaid > 0;
  const targetRank = Math.max(1, Math.floor(params.targetRank));

  // Filter out the listing itself if it's already on the board
  const board = params.excludeListingId
    ? params.board.filter((b) => b.id !== params.excludeListingId)
    : params.board;

  let requiredTotalCents: number;

  if (targetRank === 1) {
    const leader = board[0];
    if (leader && leader.totalPaidCents > 0) {
      // Must beat leader's total by at least rankOnePremiumCents
      requiredTotalCents = Math.max(
        leader.totalPaidCents + config.rankOnePremiumCents,
        config.minNewListingCents
      );
    } else {
      requiredTotalCents = config.minNewListingCents;
    }
  } else {
    // Target rank N > 1: to displace whoever is currently at rank N, must exceed their total by minStepCents
    const targetIndex = targetRank - 1; // 0-indexed
    if (targetIndex < board.length) {
      const incumbent = board[targetIndex];
      requiredTotalCents = Math.max(
        incumbent.totalPaidCents + config.minStepCents,
        config.minNewListingCents
      );
    } else {
      // Target rank is below all existing listings
      requiredTotalCents = config.minNewListingCents;
    }
  }

  // Calculate amount to charge
  let amountToChargeCents = Math.max(0, requiredTotalCents - currentPaid);

  // Minimum charge enforcement:
  // For new listing: cannot charge less than minNewListingCents
  // For top-up: cannot charge less than minStepCents
  const minimumAllowedChargeCents = isTopUp ? config.minStepCents : config.minNewListingCents;

  if (amountToChargeCents < minimumAllowedChargeCents) {
    amountToChargeCents = minimumAllowedChargeCents;
    requiredTotalCents = currentPaid + amountToChargeCents;
  }

  return {
    targetRank,
    requiredTotalCents,
    amountToChargeCents,
    minimumAllowedChargeCents,
    isTopUp,
    isValid: true,
  };
}

/**
 * Predicts the resulting rank for a given payment amount against the current board.
 * Rank = ORDER BY total_paid_cents DESC, first_paid_at ASC.
 * Ties go to whoever reached that amount first (equal totals never displace an earlier listing).
 */
export function calculateRankForAmount(params: {
  amountCents: number;
  currentPaidCents?: number;
  board: LeaderboardEntry[];
  listingId?: string;
  config?: Partial<PricingConfig>;
}): {
  predictedRank: number;
  newTotalCents: number;
  willTakeNumberOne: boolean;
  isValid: boolean;
  errorMessage?: string;
} {
  const config = { ...DEFAULT_PRICING_CONFIG, ...params.config };
  const currentPaid = Math.max(0, params.currentPaidCents || 0);
  const isTopUp = currentPaid > 0;
  const newTotalCents = currentPaid + params.amountCents;

  const minCharge = isTopUp ? config.minStepCents : config.minNewListingCents;
  if (params.amountCents < minCharge) {
    return {
      predictedRank: params.board.length + 1,
      newTotalCents,
      willTakeNumberOne: false,
      isValid: false,
      errorMessage: `Minimum payment is $${(minCharge / 100).toFixed(2)}.`,
    };
  }

  // Filter out existing listing if present on board
  const otherListings = params.listingId
    ? params.board.filter((b) => b.id !== params.listingId)
    : params.board;

  // Compute rank: number of listings with strictly greater total,
  // PLUS listings with equal total that were first_paid_at earlier (all existing listings are earlier than this new bid)
  let rank = 1;
  for (const item of otherListings) {
    // Because incumbent reached this total earlier, even if newTotalCents == item.totalPaidCents,
    // incumbent wins the tie!
    if (item.totalPaidCents >= newTotalCents) {
      rank++;
    }
  }

  // Check special rule for #1:
  // Even if total > leader, did it beat leader by rankOnePremiumCents?
  // If not, rank cannot be #1 if leader exists.
  const leader = otherListings[0];
  let willTakeNumberOne = false;
  if (leader && leader.totalPaidCents > 0) {
    if (newTotalCents >= leader.totalPaidCents + config.rankOnePremiumCents) {
      willTakeNumberOne = rank === 1;
    } else if (rank === 1) {
      // Fell short of #1 surcharge: lands at #2
      rank = 2;
    }
  } else {
    willTakeNumberOne = true;
  }

  return {
    predictedRank: rank,
    newTotalCents,
    willTakeNumberOne,
    isValid: true,
  };
}
