import * as dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export const INITIAL_CATEGORIES = [
  { slug: "ai-tools", name: "AI Tools" },
  { slug: "saas", name: "SaaS" },
  { slug: "dev-tools", name: "Dev Tools" },
  { slug: "marketing", name: "Marketing" },
  { slug: "crypto", name: "Crypto & Web3" },
  { slug: "design", name: "Design & Creative" },
  { slug: "games", name: "Games" },
  { slug: "newsletters", name: "Newsletters" },
  { slug: "ecommerce", name: "E-Commerce" },
  { slug: "productivity", name: "Productivity" },
  { slug: "mobile-apps", name: "Mobile Apps" },
  { slug: "other", name: "Other" },
];

export const INITIAL_SETTINGS = [
  {
    key: "min_new_listing_cents",
    value: "500",
    description: "Minimum price for a new listing in cents ($5.00)",
  },
  {
    key: "rank_one_premium_cents",
    value: "500",
    description: "Surcharge required to overtake #1 in cents ($5.00 above current leader)",
  },
  {
    key: "min_step_cents",
    value: "100",
    description: "Minimum step between bids in cents ($1.00)",
  },
  {
    key: "rules_version",
    value: "1",
    description: "Current pricing rules engine version",
  },
];

export async function runSeed(dbInstance: any) {
  console.log("Seeding categories...");
  const categoryMap = new Map<string, string>();
  for (const cat of INITIAL_CATEGORIES) {
    const [inserted] = await dbInstance
      .insert(schema.categories)
      .values(cat)
      .onConflictDoUpdate({
        target: schema.categories.slug,
        set: { name: cat.name },
      })
      .returning();
    categoryMap.set(cat.slug, inserted.id);
  }

  console.log("Seeding system settings...");
  for (const setting of INITIAL_SETTINGS) {
    await dbInstance
      .insert(schema.settings)
      .values(setting)
      .onConflictDoUpdate({
        target: schema.settings.key,
        set: { value: setting.value, description: setting.description },
      });
  }

  console.log("Seeding founder listing...");
  const devToolsId = categoryMap.get("dev-tools") || Array.from(categoryMap.values())[0];
  const now = new Date();

  const [founderListing] = await dbInstance
    .insert(schema.listings)
    .values({
      normalizedUrl: "topspot.live",
      displayUrl: "https://topspot.live",
      title: "TopSpot (Founder)",
      description: "The 100% transparent pay-to-rank leaderboard for websites, products & builders.",
      categoryId: devToolsId,
      faviconUrl: "https://topspot.live/favicon.ico",
      totalPaidCents: 100, // $1.00 founder baseline
      firstPaidAt: now,
      lastPaidAt: now,
      clickCount: 0,
      status: "active",
    })
    .onConflictDoNothing()
    .returning();

  if (founderListing) {
    await dbInstance
      .insert(schema.activity)
      .values({
        type: "new_listing",
        listingId: founderListing.id,
        amountCents: 100,
        createdAt: now,
      })
      .onConflictDoNothing();
  }

  console.log("Seed completed successfully!");
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL is not set.");
    process.exit(1);
  }

  const client = postgres(connectionString, { max: 1 });
  const dbInstance = drizzle(client, { schema });
  try {
    await runSeed(dbInstance);
  } finally {
    await client.end();
  }
}

if (process.argv[1] && process.argv[1].includes("seed.ts")) {
  main().catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  });
}
