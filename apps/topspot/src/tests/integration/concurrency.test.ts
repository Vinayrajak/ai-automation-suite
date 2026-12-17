import { describe, it, expect, beforeEach } from "vitest";
import { createTestDatabase } from "@/tests/helpers/test-db";
import { processPaymentWebhook } from "@/lib/payment/process-webhook";
import { listings, payments, activity } from "@/db/schema";
import { eq } from "drizzle-orm";

describe("Webhook Concurrency & Idempotency Integration Tests", () => {
  let db: any;

  beforeEach(async () => {
    const testDb = await createTestDatabase();
    db = testDb.db;
  });

  it("handles 50 simultaneous payments on the same URL with zero lost updates", async () => {
    const testUrl = "concurrent-product.io";
    const paymentAmountCents = 500; // $5.00 per payment
    const totalSimultaneousPayments = 50;
    const expectedTotalCents = paymentAmountCents * totalSimultaneousPayments; // 25,000 cents ($250.00)

    // Generate 50 unique payment events
    const paymentTasks = Array.from({ length: totalSimultaneousPayments }).map((_, index) => {
      const eventId = `evt_concurrency_test_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 7)}`;
      return processPaymentWebhook(db, {
        eventId,
        normalizedUrl: testUrl,
        displayUrl: `https://${testUrl}`,
        title: "Concurrent Product",
        description: "High concurrency testing product",
        amountCents: paymentAmountCents,
        currency: "usd",
        buyerEmail: `buyer_${index}@example.com`,
      });
    });

    // Execute all 50 webhook payments in parallel
    const results = await Promise.all(paymentTasks);

    // Verify all 50 returned success
    expect(results.length).toBe(totalSimultaneousPayments);
    for (const res of results) {
      expect(res.success).toBe(true);
      expect(res.isDuplicate).toBe(false);
    }

    // Query database for final listing total
    const listingRows = await db
      .select()
      .from(listings)
      .where(eq(listings.normalizedUrl, testUrl));

    expect(listingRows.length).toBe(1);
    const finalListing = listingRows[0];

    // Mathematical verification: total must be exact 25,000 cents
    expect(finalListing.totalPaidCents).toBe(expectedTotalCents);

    // Verify that exactly 50 distinct paid payment records exist
    const paymentRecords = await db
      .select()
      .from(payments)
      .where(eq(payments.listingId, finalListing.id));
    expect(paymentRecords.length).toBe(totalSimultaneousPayments);

    // Verify that exactly 50 activity rows were written
    const activityRows = await db
      .select()
      .from(activity)
      .where(eq(activity.listingId, finalListing.id));
    expect(activityRows.length).toBe(totalSimultaneousPayments);
  });

  it("guarantees idempotency: replaying the same event does not double charge", async () => {
    const testUrl = "idempotent-product.io";
    const eventId = "evt_idempotent_single_charge_123";
    const amountCents = 1000; // $10.00

    // First attempt
    const firstAttempt = await processPaymentWebhook(db, {
      eventId,
      normalizedUrl: testUrl,
      title: "Idempotent Product",
      amountCents,
    });

    expect(firstAttempt.success).toBe(true);
    expect(firstAttempt.isDuplicate).toBe(false);
    expect(firstAttempt.newTotalPaidCents).toBe(1000);

    // Replay attempt with identical eventId
    const replayAttempt = await processPaymentWebhook(db, {
      eventId,
      normalizedUrl: testUrl,
      title: "Idempotent Product",
      amountCents,
    });

    expect(replayAttempt.success).toBe(true);
    expect(replayAttempt.isDuplicate).toBe(true);

    // Total must still be 1000, NOT 2000!
    const listing = await db
      .select()
      .from(listings)
      .where(eq(listings.normalizedUrl, testUrl));

    expect(listing[0].totalPaidCents).toBe(1000);
  });
});
