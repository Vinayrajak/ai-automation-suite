"use client";

import * as React from "react";
import { Header } from "@/components/header";
import { HeroClaimBar } from "@/components/hero-claim-bar";
import { RightSidebar } from "@/components/right-sidebar";
import { LeaderboardRow, type ListingRowData } from "@/components/leaderboard-row";
import { BottomStats } from "@/components/bottom-stats";
import { Footer } from "@/components/footer";
import { ClaimForm } from "@/components/claim-form";
import type { ActivityEvent } from "@/components/activity-ticker";
import { X, Search } from "lucide-react";

export default function HomePage() {
  const [listings, setListings] = React.useState<ListingRowData[]>([]);
  const [categories, setCategories] = React.useState<{ id: string; slug: string; name: string }[]>([]);
  const [events, setEvents] = React.useState<ActivityEvent[]>([]);
  const [stats, setStats] = React.useState({
    totalListings: 0,
    totalPaidCents: 0,
    totalClicks: 0,
    leaderPaidCents: 0,
  });

  const [selectedCategory, setSelectedCategory] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState<string>("");
  const [onlineCount, setOnlineCount] = React.useState<number>(14);
  const [isLoading, setIsLoading] = React.useState(true);

  // Modal State
  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const [modalInitialUrl, setModalInitialUrl] = React.useState("");

  const fetchData = React.useCallback(async () => {
    try {
      const res = await fetch("/api/listings");
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setListings(data.listings || []);
          setCategories(data.categories || []);
          setEvents(data.activity || []);
          setStats(data.stats || { totalListings: 0, totalPaidCents: 0, totalClicks: 0, leaderPaidCents: 0 });
        }
      }
    } catch (err) {
      console.error("Failed to load listings:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchData();

    // Connect to SSE Realtime stream
    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource("/api/realtime");

      eventSource.addEventListener("presence", (e) => {
        try {
          const payload = JSON.parse(e.data);
          if (payload.count) setOnlineCount(payload.count);
        } catch {}
      });

      eventSource.addEventListener("leaderboard_update", () => {
        fetchData();
      });

      eventSource.onerror = () => {
        if (eventSource) {
          eventSource.close();
          eventSource = null;
        }
      };
    } catch {}

    const pollInterval = setInterval(fetchData, 10000);
    return () => {
      if (eventSource) eventSource.close();
      clearInterval(pollInterval);
    };
  }, [fetchData]);

  // Filter listings
  const filteredListings = React.useMemo(() => {
    return listings.filter((item) => {
      const matchesCategory =
        !selectedCategory || item.categorySlug === selectedCategory;
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.normalizedUrl.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [listings, selectedCategory, searchQuery]);

  const topTen = filteredListings.slice(0, 10);
  const remaining = filteredListings.slice(10);

  const handleOpenClaim = (url = "") => {
    setModalInitialUrl(url);
    setIsModalOpen(true);
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Header
        onlineCount={onlineCount}
        onClaimClick={() => handleOpenClaim("")}
      />

      {/* Top Filter Chips Bar */}
      <div className="border-b border-border/60 bg-card/60 backdrop-blur">
        <div className="container mx-auto max-w-6xl px-4 sm:px-6 flex items-center justify-between gap-4 py-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-1 min-w-0 pr-2">
            <button
              onClick={() => setSelectedCategory(null)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                selectedCategory === null
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              All
            </button>
            {categories.map((c) => {
              const isSelected = selectedCategory === c.slug;
              return (
                <button
                  key={c.id}
                  onClick={() => setSelectedCategory(isSelected ? null : c.slug)}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    isSelected
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>

          <div className="relative w-44 sm:w-56 shrink-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search..."
              className="w-full rounded-full border border-border bg-background py-1 pl-8 pr-3 text-xs text-foreground placeholder-muted-foreground focus:border-primary focus:outline-none"
            />
          </div>
        </div>
      </div>

      <main className="container mx-auto max-w-6xl flex-1 px-4 sm:px-6 pb-16">
        {/* Outbound.lol Hero Section */}
        <HeroClaimBar
          leaderPaidCents={stats.leaderPaidCents}
          onlineCount={onlineCount}
          totalVolumeCents={stats.totalPaidCents}
          onClaimUrl={handleOpenClaim}
        />

        {/* Main Content Layout: Top 10 + Right Sidebar */}
        <div className="flex flex-col lg:flex-row items-start gap-8">
          {/* Left Column: Top 10 Listings */}
          <div className="flex-1 w-full space-y-3">
            {isLoading ? (
              <div className="space-y-3">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="h-20 animate-pulse rounded-2xl border border-border bg-card/60" />
                ))}
              </div>
            ) : topTen.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
                No listings found matching filter.
              </div>
            ) : (
              topTen.map((listing) => (
                <LeaderboardRow
                  key={listing.id}
                  listing={listing}
                  onTopUpClick={(item) => handleOpenClaim(item.normalizedUrl)}
                />
              ))
            )}
          </div>

          {/* Right Column: Gainers & Activity */}
          <RightSidebar activityEvents={events} />
        </div>

        {/* Subsequent Listings (#11+) */}
        {remaining.length > 0 && (
          <div className="mt-8 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground pt-4 pb-2 border-t border-border">
              Additional Ranked Listings
            </div>
            {remaining.map((listing) => (
              <LeaderboardRow
                key={listing.id}
                listing={listing}
                onTopUpClick={(item) => handleOpenClaim(item.normalizedUrl)}
              />
            ))}
          </div>
        )}

        {/* Outbound.lol Bottom Figures & Disclaimer */}
        <BottomStats
          totalClicks={stats.totalClicks}
          totalVolumeCents={stats.totalPaidCents}
          totalListings={stats.totalListings}
        />
      </main>

      {/* Claim / Top-Up Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="relative w-full max-w-xl rounded-2xl border border-border bg-background p-6 shadow-2xl my-8">
            <button
              onClick={() => setIsModalOpen(false)}
              className="absolute right-4 top-4 rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </button>

            <h2 className="text-xl font-black text-foreground mb-1">
              Claim or Boost a Spot
            </h2>
            <p className="text-xs text-muted-foreground mb-6">
              Enter your site URL, choose your target rank, and see your live projected position.
            </p>

            <ClaimForm
              categories={categories}
              currentBoard={listings}
              initialUrl={modalInitialUrl}
              onSuccessRedirect={(checkoutUrl) => {
                window.location.href = checkoutUrl;
              }}
            />
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
