import type { MetadataRoute } from "next";

import { getSiteOrigin } from "@/lib/domain";

/** PrimeCart's own site. Shops have none, which lets search engines in. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/dashboard", "/onboarding", "/api/"] },
    sitemap: `${getSiteOrigin()}/sitemap.xml`,
  };
}
