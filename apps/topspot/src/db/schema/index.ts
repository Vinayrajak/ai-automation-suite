import {
  pgTable,
  uuid,
  varchar,
  integer,
  timestamp,
  text,
  boolean,
  jsonb,
  index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// Categories Table
export const categories = pgTable("categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: varchar("slug", { length: 50 }).notNull().unique(),
  name: varchar("name", { length: 50 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// Listings Table
export const listings = pgTable(
  "listings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    normalizedUrl: varchar("normalized_url", { length: 500 }).notNull().unique(),
    displayUrl: varchar("display_url", { length: 500 }).notNull(),
    title: varchar("title", { length: 60 }).notNull(),
    description: varchar("description", { length: 140 }).notNull(),
    categoryId: uuid("category_id")
      .references(() => categories.id)
      .notNull(),
    faviconUrl: varchar("favicon_url", { length: 500 }),
    totalPaidCents: integer("total_paid_cents").notNull().default(0),
    firstPaidAt: timestamp("first_paid_at", { withTimezone: true }),
    lastPaidAt: timestamp("last_paid_at", { withTimezone: true }),
    clickCount: integer("click_count").notNull().default(0),
    status: varchar("status", { length: 20 }).notNull().default("active"), // 'active' | 'hidden' | 'removed'
    ownerTokenHash: varchar("owner_token_hash", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_listings_rank").on(table.totalPaidCents, table.firstPaidAt),
    index("idx_listings_status").on(table.status),
    index("idx_listings_category").on(table.categoryId),
  ]
);

// Payments Table
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listingId: uuid("listing_id").references(() => listings.id),
    provider: varchar("provider", { length: 50 }).notNull(),
    providerEventId: varchar("provider_event_id", { length: 255 }).notNull().unique(),
    amountCents: integer("amount_cents").notNull(),
    currency: varchar("currency", { length: 10 }).notNull().default("usd"),
    status: varchar("status", { length: 20 }).notNull().default("pending"), // 'pending' | 'paid' | 'failed'
    buyerEmail: varchar("buyer_email", { length: 255 }),
    rawEventJson: jsonb("raw_event_json"),
    rulesVersion: integer("rules_version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_payments_listing").on(table.listingId),
    index("idx_payments_status").on(table.status),
  ]
);

// Clicks Table
export const clicks = pgTable(
  "clicks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listingId: uuid("listing_id")
      .references(() => listings.id)
      .notNull(),
    ipHash: varchar("ip_hash", { length: 64 }).notNull(),
    userAgentClass: varchar("user_agent_class", { length: 50 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_clicks_listing_ip_time").on(table.listingId, table.ipHash, table.createdAt),
  ]
);

// Live Activity Table
export const activity = pgTable(
  "activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: varchar("type", { length: 50 }).notNull(), // 'new_listing' | 'took_first' | 'topup'
    listingId: uuid("listing_id")
      .references(() => listings.id)
      .notNull(),
    amountCents: integer("amount_cents").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_activity_created_at").on(table.createdAt),
  ]
);

// Reports Table
export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listingId: uuid("listing_id")
      .references(() => listings.id)
      .notNull(),
    reason: text("reason").notNull(),
    resolved: boolean("resolved").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_reports_resolved").on(table.resolved),
  ]
);

// Settings Table
export const settings = pgTable("settings", {
  key: varchar("key", { length: 100 }).primaryKey(),
  value: text("value").notNull(),
  description: text("description"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// Domain Blocklist Table (For content safety & moderation)
export const blocklist = pgTable("blocklist", {
  id: uuid("id").primaryKey().defaultRandom(),
  domainOrPattern: varchar("domain_or_pattern", { length: 255 }).notNull().unique(),
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// Relations
export const listingsRelations = relations(listings, ({ one, many }) => ({
  category: one(categories, {
    fields: [listings.categoryId],
    references: [categories.id],
  }),
  payments: many(payments),
  clicks: many(clicks),
  activity: many(activity),
  reports: many(reports),
}));

export const categoriesRelations = relations(categories, ({ many }) => ({
  listings: many(listings),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  listing: one(listings, {
    fields: [payments.listingId],
    references: [listings.id],
  }),
}));

export const activityRelations = relations(activity, ({ one }) => ({
  listing: one(listings, {
    fields: [activity.listingId],
    references: [listings.id],
  }),
}));
