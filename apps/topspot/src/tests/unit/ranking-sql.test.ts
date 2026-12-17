import { describe, it, expect, beforeEach } from "vitest";
import { createTestDatabase } from "@/tests/helpers/test-db";
import { listings, categories } from "@/db/schema";
import { getRankedListings, getLeaderboardStats } from "@/db/queries/rankings";
import { eq } from "drizzle-orm";

describe("SQL Ranking & Tie-Breaking (PostgreSQL Integration Tests)", () => {
  let db: any;
  let catDevToolsId: string;
  let catSaaSId: string;

  beforeEach(async () => {
    const testDb = await createTestDatabase();
    db = testDb.db;

    // Fetch category IDs
    const cats = await db.select().from(categories);
    catDevToolsId = cats.find((c: any) => c.slug === "dev-tools")!.id;
    catSaaSId = cats.find((c: any) => c.slug === "saas")!.id;
  });

  it("calculates ranks strictly by total_paid_cents DESC", async () => {
    // Insert Alpha ($20.00), Beta ($50.00), Gamma ($10.00)
    await db.insert(listings).values([
      {
        normalizedUrl: "alpha.com",
        displayUrl: "https://alpha.com",
        title: "Alpha",
        description: "Alpha site",
        categoryId: catDevToolsId,
        totalPaidCents: 2000,
        firstPaidAt: new Date("2026-01-01T10:00:00Z"),
        status: "active",
      },
      {
        normalizedUrl: "beta.com",
        displayUrl: "https://beta.com",
        title: "Beta",
        description: "Beta site",
        categoryId: catSaaSId,
        totalPaidCents: 5000,
        firstPaidAt: new Date("2026-01-01T11:00:00Z"),
        status: "active",
      },
      {
        normalizedUrl: "gamma.com",
        displayUrl: "https://gamma.com",
        title: "Gamma",
        description: "Gamma site",
        categoryId: catSaaSId,
        totalPaidCents: 1000,
        firstPaidAt: new Date("2026-01-01T12:00:00Z"),
        status: "active",
      },
    ]);

    const ranked = await getRankedListings(db);

    // Beta ($50.00) must be Rank 1
    expect(ranked[0].normalizedUrl).toBe("beta.com");
    expect(ranked[0].rank).toBe(1);

    // Alpha ($20.00) must be Rank 2
    expect(ranked[1].normalizedUrl).toBe("alpha.com");
    expect(ranked[1].rank).toBe(2);

    // Gamma ($10.00) must be Rank 3
    expect(ranked[2].normalizedUrl).toBe("gamma.com");
    expect(ranked[2].rank).toBe(3);

    // Founder listing ($1.00) is Rank 4
    expect(ranked[3].normalizedUrl).toBe("topspot.live");
    expect(ranked[3].rank).toBe(4);
  });

  it("breaks ties in favor of whoever paid earlier (first_paid_at ASC)", async () => {
    const earlyDate = new Date("2026-01-01T08:00:00Z");
    const laterDate = new Date("2026-01-01T12:00:00Z");

    // Two listings paid exact same $30.00 (3000 cents)
    await db.insert(listings).values([
      {
        normalizedUrl: "later-payer.com",
        displayUrl: "https://later-payer.com",
        title: "Later Payer",
        description: "Paid at noon",
        categoryId: catDevToolsId,
        totalPaidCents: 3000,
        firstPaidAt: laterDate,
        status: "active",
      },
      {
        normalizedUrl: "early-bird.com",
        displayUrl: "https://early-bird.com",
        title: "Early Bird",
        description: "Paid at 8am",
        categoryId: catDevToolsId,
        totalPaidCents: 3000,
        firstPaidAt: earlyDate,
        status: "active",
      },
    ]);

    const ranked = await getRankedListings(db);

    // Early Bird must beat Later Payer on tie
    expect(ranked[0].normalizedUrl).toBe("early-bird.com");
    expect(ranked[0].rank).toBe(1);

    expect(ranked[1].normalizedUrl).toBe("later-payer.com");
    expect(ranked[1].rank).toBe(2);
  });

  it("filters out hidden and removed listings from the active leaderboard", async () => {
    await db.insert(listings).values([
      {
        normalizedUrl: "hidden-scam.com",
        displayUrl: "https://hidden-scam.com",
        title: "Hidden Scam",
        description: "Spam",
        categoryId: catDevToolsId,
        totalPaidCents: 999999, // Highest paid, but status = hidden
        firstPaidAt: new Date(),
        status: "hidden",
      },
      {
        normalizedUrl: "removed-site.com",
        displayUrl: "https://removed-site.com",
        title: "Removed Site",
        description: "Removed",
        categoryId: catDevToolsId,
        totalPaidCents: 888888,
        firstPaidAt: new Date(),
        status: "removed",
      },
    ]);

    const ranked = await getRankedListings(db);

    // Neither hidden nor removed listings should appear
    expect(ranked.some((r) => r.normalizedUrl === "hidden-scam.com")).toBe(false);
    expect(ranked.some((r) => r.normalizedUrl === "removed-site.com")).toBe(false);
  });

  it("computes accurate aggregate leaderboard statistics", async () => {
    await db.insert(listings).values([
      {
        normalizedUrl: "stats-1.com",
        displayUrl: "https://stats-1.com",
        title: "Stats 1",
        description: "test",
        categoryId: catDevToolsId,
        totalPaidCents: 5000,
        clickCount: 25,
        firstPaidAt: new Date(),
        status: "active",
      },
      {
        normalizedUrl: "stats-2.com",
        displayUrl: "https://stats-2.com",
        title: "Stats 2",
        description: "test",
        categoryId: catDevToolsId,
        totalPaidCents: 2000,
        clickCount: 15,
        firstPaidAt: new Date(),
        status: "active",
      },
    ]);

    const stats = await getLeaderboardStats(db);

    // Founder listing: $1.00 (100 cents), 0 clicks
    // Plus stats-1 ($50.00, 25 clicks) + stats-2 ($20.00, 15 clicks)
    // Total listings: 3, total paid: 7100 cents ($71.00), total clicks: 40, leader: 5000 cents ($50.00)
    expect(stats.totalListings).toBe(3);
    expect(stats.totalPaidCents).toBe(7100);
    expect(stats.totalClicks).toBe(40);
    expect(stats.leaderPaidCents).toBe(5000);
  });
});
