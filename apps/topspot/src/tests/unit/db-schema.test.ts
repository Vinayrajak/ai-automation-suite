import { describe, it, expect } from "vitest";
import { createTestDatabase } from "@/tests/helpers/test-db";
import { listings, categories, settings } from "@/db/schema";
import { eq } from "drizzle-orm";

describe("Database Schema & Seed", () => {
  it("initializes tables and seeds categories, settings, and founder listing", async () => {
    const { db } = await createTestDatabase();

    // Check categories
    const allCategories = await db.select().from(categories);
    expect(allCategories.length).toBe(12);

    // Check settings
    const minPriceSetting = await db
      .select()
      .from(settings)
      .where(eq(settings.key, "min_new_listing_cents"));
    expect(minPriceSetting.length).toBe(1);
    expect(minPriceSetting[0].value).toBe("500");

    // Check founder listing
    const founder = await db
      .select()
      .from(listings)
      .where(eq(listings.normalizedUrl, "topspot.live"));
    expect(founder.length).toBe(1);
    expect(founder[0].totalPaidCents).toBe(100);
    expect(founder[0].status).toBe("active");
  });
});
