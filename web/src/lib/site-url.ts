/** The live address (NEXT_PUBLIC_SITE_URL, e.g. https://openskyfoodpark.com), used for share previews and the sitemap. */
export const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
