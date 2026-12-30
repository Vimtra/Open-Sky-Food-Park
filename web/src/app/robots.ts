import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

// Personal pages stay out of search results. The staff pages are not listed here, because this file is public:
// they carry a noindex tag and header instead (see next.config.ts).
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/account", "/cart", "/orders"] },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
