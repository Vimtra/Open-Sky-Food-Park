import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

// Staff pages and personal pages stay out of search results.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/partner", "/api/", "/account", "/cart", "/orders"] },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
