import type { MetadataRoute } from "next";

import { getSiteOrigin } from "@/lib/domain";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/sell-online", "/privacy", "/terms"].map((path) => ({
    url: new URL(path, getSiteOrigin()).href,
  }));
}
