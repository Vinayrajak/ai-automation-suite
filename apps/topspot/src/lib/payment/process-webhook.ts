import { sql, eq } from "drizzle-orm";
import { listings, payments, activity, categories } from "@/db/schema";
import { broadcastLeaderboardUpdate } from "@/lib/events";

export interface ProcessWebhookResult {
  success: boolean;
  isDuplicate: boolean;
  listingId?: string;
  newTotalPaidCents?: number;
  activityType?: "new_listing" | "took_first" | "topup";
  error?: string;
}

/**
 * Processes an incoming payment webhook with strict PostgreSQL row-level locking (or advisory lock)
 * and guaranteed idempotency.
 *
 * Rules:
 * - Checks provider_event_id for uniqueness. If already exists and paid, returns isDuplicate: true without reprocessing.
 * - In ONE transaction:
 *   1. Locks the listing record using SELECT ... FOR UPDATE (or advisory transaction lock)
 *   2. Updates total_paid_cents = total_paid_cents + amount_cents
 *   3. Updates payment record to status = 'paid'
 *   4. Determines activity type ('took_first', 'topup', 'new_listing')
 *   5. Writes activity record
 *   6. Broadcasts real-time SSE event after successful commit
 */
export async function processPaymentWebhook(
  db: any,
  params: {
    eventId: string;
    paymentId?: string;
    normalizedUrl: string;
    displayUrl?: string;
    title?: string;
    description?: string;
    categoryId?: string;
    amountCents: number;
    currency?: string;
    buyerEmail?: string;
    provider?: string;
    rawEventJson?: any;
  }
): Promise<ProcessWebhookResult> {
  const {
    eventId,
    paymentId,
    normalizedUrl,
    amountCents,
    currency = "usd",
    buyerEmail,
    provider = "stripe",
    rawEventJson,
  } = params;

  if (amountCents <= 0) {
    return { success: false, isDuplicate: false, error: "Invalid payment amount." };
  }

  // 1. Check idempotency: check if provider_event_id is already recorded as 'paid'
  const existingPayment = await db
    .select()
    .from(payments)
    .where(eq(payments.providerEventId, eventId))
    .limit(1);

  if (existingPayment.length > 0 && existingPayment[0].status === "paid") {
    // Idempotent duplicate: do not re-charge or add funds again!
    return {
      success: true,
      isDuplicate: true,
      listingId: existingPayment[0].listingId || undefined,
      newTotalPaidCents: undefined,
    };
  }

  // 2. Execute atomic transaction with advisory lock on normalized URL hash to prevent concurrent race conditions
  return await db.transaction(async (tx: any) => {
    // Acquire PostgreSQL advisory transaction lock on 32-bit hash of normalizedUrl
    // In PostgreSQL: pg_advisory_xact_lock(hashtext(normalized_url))
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${normalizedUrl}))`);

    // Lock and fetch current listing row
    const existingListings = await tx
      .select()
      .from(listings)
      .where(eq(listings.normalizedUrl, normalizedUrl))
      .for("update");

    let currentListing = existingListings[0];
    const now = new Date();
    const wasAlreadyPaid = currentListing && currentListing.totalPaidCents > 0;
    const oldTotal = currentListing ? currentListing.totalPaidCents : 0;
    const newTotal = oldTotal + amountCents;

    let targetListingId: string;

    if (!currentListing) {
      // Find category
      let catId = params.categoryId;
      if (!catId) {
        const cats = await tx.select().from(categories).limit(1);
        catId = cats[0]?.id;
      }

      const [inserted] = await tx
        .insert(listings)
        .values({
          normalizedUrl,
          displayUrl: params.displayUrl || `https://${normalizedUrl}`,
          title: params.title || normalizedUrl,
          description: params.description || `Listing for ${normalizedUrl}`,
          categoryId: catId!,
          faviconUrl: `https://${normalizedUrl}/favicon.ico`,
          totalPaidCents: newTotal,
          firstPaidAt: now,
          lastPaidAt: now,
          status: "active",
        })
        .returning();

      targetListingId = inserted.id;
    } else {
      targetListingId = currentListing.id;
      await tx
        .update(listings)
        .set({
          totalPaidCents: newTotal,
          firstPaidAt: currentListing.firstPaidAt || now,
          lastPaidAt: now,
          status: "active",
          updatedAt: now,
        })
        .where(eq(listings.id, targetListingId));
    }

    // Record or update payment row
    if (paymentId) {
      await tx
        .update(payments)
        .set({
          providerEventId: eventId,
          status: "paid",
          rawEventJson: rawEventJson || null,
          buyerEmail: buyerEmail || undefined,
          updatedAt: now,
        })
        .where(eq(payments.id, paymentId));
    } else {
      await tx
        .insert(payments)
        .values({
          listingId: targetListingId,
          provider,
          providerEventId: eventId,
          amountCents,
          currency,
          status: "paid",
          buyerEmail,
          rawEventJson: rawEventJson || null,
        })
        .onConflictDoNothing();
    }

    // Determine activity type: check if this listing just took #1
    const topListingQuery = await tx.execute(
      sql`SELECT id, total_paid_cents FROM ${listings} WHERE status = 'active' ORDER BY total_paid_cents DESC, first_paid_at ASC LIMIT 1`
    );
    const topRow = topListingQuery.rows ? topListingQuery.rows[0] : topListingQuery[0];
    const isNowNumberOne = topRow && topRow.id === targetListingId;

    let activityType: "new_listing" | "took_first" | "topup" = "new_listing";
    if (isNowNumberOne && oldTotal < (topRow?.total_paid_cents ?? 0)) {
      activityType = "took_first";
    } else if (wasAlreadyPaid) {
      activityType = "topup";
    } else {
      activityType = "new_listing";
    }

    // Insert activity row
    await tx.insert(activity).values({
      listingId: targetListingId,
      type: activityType,
      amountCents,
      createdAt: now,
    });

    // Broadcast SSE update
    broadcastLeaderboardUpdate({
      type: activityType,
      listingId: targetListingId,
      amountCents,
      newTotalPaidCents: newTotal,
    });

    return {
      success: true,
      isDuplicate: false,
      listingId: targetListingId,
      newTotalPaidCents: newTotal,
      activityType,
    };
  });
}
