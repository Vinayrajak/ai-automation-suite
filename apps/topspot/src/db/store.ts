import fs from "fs";
import path from "path";
import crypto from "crypto";
import { INITIAL_CATEGORIES } from "./seed";
import { broadcastLeaderboardUpdate } from "@/lib/events";

export interface StoredListing {
  id: string;
  normalizedUrl: string;
  displayUrl: string;
  title: string;
  description: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  faviconUrl: string | null;
  totalPaidCents: number;
  clickCount: number;
  firstPaidAt: string;
  lastPaidAt: string;
  status: "active" | "hidden" | "removed";
  rank?: number;
}

export interface StoredPayment {
  id: string;
  listingId: string;
  provider: string;
  providerEventId: string;
  amountCents: number;
  currency: string;
  status: "pending" | "paid" | "failed";
  buyerEmail?: string;
  createdAt: string;
}

export interface StoredActivity {
  id: string;
  type: "new_listing" | "took_first" | "topup";
  listingId: string;
  listingTitle: string;
  amountCents: number;
  createdAt: string;
}

export interface StoredClick {
  id: string;
  listingId: string;
  ipHash: string;
  createdAt: string;
}

interface DataStore {
  listings: StoredListing[];
  payments: StoredPayment[];
  activity: StoredActivity[];
  clicks: StoredClick[];
  categories: { id: string; slug: string; name: string }[];
  reports: { id: string; listingId: string; reason: string; resolved: boolean; createdAt: string }[];
  blocklist: string[];
}

const DATA_DIR = path.resolve(process.cwd(), ".data");
const DATA_FILE = path.resolve(DATA_DIR, "store.json");

function getInitialData(): DataStore {
  const cats = INITIAL_CATEGORIES.map((c, i) => ({
    id: `cat-${i + 1}`,
    slug: c.slug,
    name: c.name,
  }));

  const founderCat = cats.find((c) => c.slug === "dev-tools") || cats[0];
  const now = new Date().toISOString();

  // Founder listing at $5.00 -> Next person can seize #1 for exactly $10.00 ($5 + $5)
  const founderListing: StoredListing = {
    id: "founder-topspot-1",
    normalizedUrl: "topspot.live",
    displayUrl: "https://topspot.live",
    title: "TopSpot (Founder)",
    description: "The 100% transparent pay-to-rank live leaderboard for websites and builders.",
    categoryId: founderCat.id,
    categoryName: "Dev Tools",
    categorySlug: "dev-tools",
    faviconUrl: "https://topspot.live/favicon.ico",
    totalPaidCents: 500, // $5.00
    clickCount: 24,
    firstPaidAt: now,
    lastPaidAt: now,
    status: "active",
  };

  return {
    categories: cats,
    listings: [founderListing],
    payments: [],
    activity: [
      {
        id: "evt-1",
        type: "took_first",
        listingId: founderListing.id,
        listingTitle: founderListing.title,
        amountCents: 500,
        createdAt: now,
      },
    ],
    clicks: [],
    reports: [],
    blocklist: ["malware.com", "phishing.com"],
  };
}

class Store {
  private data: DataStore;

  constructor() {
    this.data = this.load();
  }

  private load(): DataStore {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, "utf-8");
        return JSON.parse(raw);
      }
    } catch {
      // fallback
    }
    const initial = getInitialData();
    this.save(initial);
    return initial;
  }

  private save(dataToSave?: DataStore) {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(DATA_FILE, JSON.stringify(dataToSave || this.data, null, 2), "utf-8");
    } catch (err) {
      console.error("Failed to persist data store:", err);
    }
  }

  getCategories() {
    return this.data.categories;
  }

  getRankedListings(options?: { categorySlug?: string | null; searchQuery?: string | null }): StoredListing[] {
    const active = this.data.listings.filter((l) => l.status === "active");

    const sorted = [...active].sort((a, b) => {
      if (b.totalPaidCents !== a.totalPaidCents) {
        return b.totalPaidCents - a.totalPaidCents;
      }
      return new Date(a.firstPaidAt).getTime() - new Date(b.firstPaidAt).getTime();
    });

    const ranked = sorted.map((item, index) => ({
      ...item,
      rank: index + 1,
    }));

    return ranked.filter((item) => {
      if (options?.categorySlug && item.categorySlug !== options.categorySlug) {
        return false;
      }
      if (options?.searchQuery) {
        const q = options.searchQuery.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.normalizedUrl.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }

  getStats() {
    const ranked = this.getRankedListings();
    const totalPaid = ranked.reduce((sum, l) => sum + l.totalPaidCents, 0);
    const totalClicks = ranked.reduce((sum, l) => sum + l.clickCount, 0);
    const leaderPaid = ranked[0]?.totalPaidCents || 0;

    return {
      totalListings: ranked.length,
      totalPaidCents: totalPaid,
      totalClicks,
      leaderPaidCents: leaderPaid,
    };
  }

  getActivity(limit = 20): StoredActivity[] {
    return [...this.data.activity]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, limit);
  }

  getListingByUrl(normalizedUrl: string): StoredListing | undefined {
    return this.data.listings.find((l) => l.normalizedUrl === normalizedUrl);
  }

  getListingById(id: string): StoredListing | undefined {
    return this.data.listings.find((l) => l.id === id);
  }

  processPayment(params: {
    eventId: string;
    normalizedUrl: string;
    displayUrl?: string;
    title: string;
    description: string;
    categoryId: string;
    amountCents: number;
    buyerEmail?: string;
    provider?: string;
  }) {
    const existingPayment = this.data.payments.find((p) => p.providerEventId === params.eventId);
    if (existingPayment && existingPayment.status === "paid") {
      return { success: true, isDuplicate: true };
    }

    const now = new Date().toISOString();
    let listing = this.data.listings.find((l) => l.normalizedUrl === params.normalizedUrl);
    const wasAlreadyPaid = listing && listing.totalPaidCents > 0;
    const oldTotal = listing ? listing.totalPaidCents : 0;
    const newTotal = oldTotal + params.amountCents;

    let targetListingId: string;
    const cat = this.data.categories.find((c) => c.id === params.categoryId) || this.data.categories[0];

    if (!listing) {
      targetListingId = `list_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
      listing = {
        id: targetListingId,
        normalizedUrl: params.normalizedUrl,
        displayUrl: params.displayUrl || `https://${params.normalizedUrl}`,
        title: params.title,
        description: params.description,
        categoryId: cat.id,
        categoryName: cat.name,
        categorySlug: cat.slug,
        faviconUrl: `https://${params.normalizedUrl}/favicon.ico`,
        totalPaidCents: newTotal,
        clickCount: 0,
        firstPaidAt: now,
        lastPaidAt: now,
        status: "active",
      };
      this.data.listings.push(listing);
    } else {
      targetListingId = listing.id;
      listing.totalPaidCents = newTotal;
      listing.lastPaidAt = now;
      listing.status = "active";
      if (params.title) listing.title = params.title;
      if (params.description) listing.description = params.description;
      if (cat) {
        listing.categoryId = cat.id;
        listing.categoryName = cat.name;
        listing.categorySlug = cat.slug;
      }
    }

    this.data.payments.push({
      id: `pay_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
      listingId: targetListingId,
      provider: params.provider || "stripe",
      providerEventId: params.eventId,
      amountCents: params.amountCents,
      currency: "usd",
      status: "paid",
      buyerEmail: params.buyerEmail,
      createdAt: now,
    });

    const rankedNow = this.getRankedListings();
    const isNowLeader = rankedNow[0]?.id === targetListingId;

    let activityType: "new_listing" | "took_first" | "topup" = "new_listing";
    if (isNowLeader && (oldTotal < (rankedNow[0]?.totalPaidCents || 0))) {
      activityType = "took_first";
    } else if (wasAlreadyPaid) {
      activityType = "topup";
    } else {
      activityType = "new_listing";
    }

    this.data.activity.unshift({
      id: `evt_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
      type: activityType,
      listingId: targetListingId,
      listingTitle: listing.title,
      amountCents: params.amountCents,
      createdAt: now,
    });

    this.save();

    broadcastLeaderboardUpdate({
      type: activityType,
      listingId: targetListingId,
      amountCents: params.amountCents,
      newTotalPaidCents: newTotal,
    });

    return {
      success: true,
      isDuplicate: false,
      listingId: targetListingId,
      newTotalPaidCents: newTotal,
      activityType,
    };
  }

  recordClick(listingId: string, ip: string, userAgent?: string): boolean {
    const listing = this.data.listings.find((l) => l.id === listingId);
    if (!listing) return false;

    const today = new Date().toISOString().slice(0, 10);
    const ipHash = crypto.createHash("sha256").update(ip + today + (process.env.CLICK_HASH_SALT || "topspot_salt")).digest("hex");

    const oneHourAgo = Date.now() - 60 * 60 * 1000;
    const recentClick = this.data.clicks.find(
      (c) => c.listingId === listingId && c.ipHash === ipHash && new Date(c.createdAt).getTime() > oneHourAgo
    );

    if (recentClick) {
      return false;
    }

    this.data.clicks.push({
      id: `clk_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
      listingId,
      ipHash,
      createdAt: new Date().toISOString(),
    });

    listing.clickCount += 1;
    this.save();
    return true;
  }
}

declare global {
  var __topspot_store_instance: Store | undefined;
}

export const store = globalThis.__topspot_store_instance || (globalThis.__topspot_store_instance = new Store());
