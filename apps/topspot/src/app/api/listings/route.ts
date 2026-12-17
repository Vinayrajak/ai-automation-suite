import { NextRequest, NextResponse } from "next/server";
import { store } from "@/db/store";

export async function GET(req: NextRequest) {
  try {
    const category = req.nextUrl.searchParams.get("category");
    const search = req.nextUrl.searchParams.get("q");

    const listings = store.getRankedListings({
      categorySlug: category || null,
      searchQuery: search || null,
    });
    const stats = store.getStats();
    const activity = store.getActivity(10);
    const categories = store.getCategories();

    return NextResponse.json({
      success: true,
      listings,
      stats,
      activity,
      categories,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500 }
    );
  }
}
