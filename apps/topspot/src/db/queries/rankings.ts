import { sql, eq } from "drizzle-orm";
import { listings, categories } from "@/db/schema";
import type { Database } from "@/db";

export interface RankedListing {
  id: string;
  rank: number;
  normalizedUrl: string;
  displayUrl: string;
  title: string;
  description: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  faviconUrl: string | null;
  totalPaidCents: number;
  firstPaidAt: Date | null;
  lastPaidAt: Date | null;
  clickCount: number;
  status: string;
}

/**
 * Executes dynamic SQL ranking with window function ROW_NUMBER().
 * Rank is NEVER stored in database columns.
 * Formula: ROW_NUMBER() OVER (ORDER BY total_paid_cents DESC, first_paid_at ASC)
 */
export async function getRankedListings(
  db: any,
  options?: {
    categorySlug?: string | null;
    searchQuery?: string | null;
    limit?: number;
    offset?: number;
  }
): Promise<RankedListing[]> {
  const limit = options?.limit || 50;
  const offset = options?.offset || 0;

  // Raw SQL with dynamic row_number() window function joined with categories
  const query = sql`
    WITH ranked AS (
      SELECT 
        l.id,
        ROW_NUMBER() OVER (
          ORDER BY l.total_paid_cents DESC, l.first_paid_at ASC
        )::int as rank,
        l.normalized_url,
        l.display_url,
        l.title,
        l.description,
        l.category_id,
        c.name as category_name,
        c.slug as category_slug,
        l.favicon_url,
        l.total_paid_cents,
        l.first_paid_at,
        l.last_paid_at,
        l.click_count,
        l.status
      FROM ${listings} l
      JOIN ${categories} c ON l.category_id = c.id
      WHERE l.status = 'active'
    )
    SELECT * FROM ranked
    WHERE 1=1
    ${options?.categorySlug ? sql`AND category_slug = ${options.categorySlug}` : sql``}
    ${
      options?.searchQuery
        ? sql`AND (title ILIKE ${`%${options.searchQuery}%`} OR description ILIKE ${`%${options.searchQuery}%`} OR normalized_url ILIKE ${`%${options.searchQuery}%`})`
        : sql``
    }
    ORDER BY rank ASC
    LIMIT ${limit} OFFSET ${offset}
  `;

  const results = await db.execute(query);
  const rows = results.rows ? results.rows : results;

  return rows.map((r: any) => ({
    id: r.id,
    rank: Number(r.rank),
    normalizedUrl: r.normalized_url || r.normalizedUrl,
    displayUrl: r.display_url || r.displayUrl,
    title: r.title,
    description: r.description,
    categoryId: r.category_id || r.categoryId,
    categoryName: r.category_name || r.categoryName,
    categorySlug: r.category_slug || r.categorySlug,
    faviconUrl: r.favicon_url || r.faviconUrl,
    totalPaidCents: Number(r.total_paid_cents ?? r.totalPaidCents ?? 0),
    firstPaidAt: r.first_paid_at ? new Date(r.first_paid_at) : null,
    lastPaidAt: r.last_paid_at ? new Date(r.last_paid_at) : null,
    clickCount: Number(r.click_count ?? r.clickCount ?? 0),
    status: r.status,
  }));
}

/**
 * Retrieves aggregate board statistics in a single performant SQL call.
 */
export async function getLeaderboardStats(db: any) {
  const query = sql`
    SELECT 
      COUNT(*)::int as total_listings,
      COALESCE(SUM(total_paid_cents), 0)::bigint as total_paid_cents,
      COALESCE(SUM(click_count), 0)::bigint as total_clicks,
      COALESCE(MAX(total_paid_cents), 0)::int as leader_paid_cents
    FROM ${listings}
    WHERE status = 'active'
  `;

  const results = await db.execute(query);
  const row = (results.rows ? results.rows[0] : results[0]) || {};

  return {
    totalListings: Number(row.total_listings ?? 0),
    totalPaidCents: Number(row.total_paid_cents ?? 0),
    totalClicks: Number(row.total_clicks ?? 0),
    leaderPaidCents: Number(row.leader_paid_cents ?? 0),
  };
}
