import type { MetadataRoute } from "next";
import catalog from "@/data/catalog.json";
import { siteUrl } from "@/lib/site-url";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: siteUrl, changeFrequency: "daily", priority: 1 },
    ...catalog.stalls.map((s) => ({ url: `${siteUrl}/stall/${s.slug}`, changeFrequency: "daily" as const, priority: 0.8 })),
    { url: `${siteUrl}/help`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${siteUrl}/contact`, changeFrequency: "monthly", priority: 0.3 },
  ];
}
