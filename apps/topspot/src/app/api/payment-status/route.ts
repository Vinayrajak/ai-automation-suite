import { NextRequest, NextResponse } from "next/server";
import { store } from "@/db/store";

export async function GET(req: NextRequest) {
  const urlParam = req.nextUrl.searchParams.get("url");
  if (!urlParam) {
    return NextResponse.json({ confirmed: false, error: "URL is required" }, { status: 400 });
  }

  const cleanUrl = urlParam.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const listing = store.getListingByUrl(cleanUrl);

  if (!listing || listing.totalPaidCents === 0) {
    return NextResponse.json({ confirmed: false });
  }

  const allRanked = store.getRankedListings();
  const found = allRanked.find((r) => r.normalizedUrl === cleanUrl);

  return NextResponse.json({
    confirmed: true,
    rank: found ? found.rank : 1,
    totalPaidCents: listing.totalPaidCents,
  });
}
