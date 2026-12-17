import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://topspot.live";
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/out/", "/admin/"],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
