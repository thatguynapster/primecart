import type { Metadata } from "next";

/**
 * Link previews for PrimeCart's own pages. The card is src/app/opengraph-image.tsx.
 * Shops have their own (src/lib/storefront/preview.ts).
 */

export const SITE_CARD_ALT =
  "PrimeCart: stop guessing what's in stock. GHS 89 a month, 14 days free.";

export const SITE_OPEN_GRAPH = {
  type: "website",
  siteName: "PrimeCart",
  locale: "en_GH",
} as const;

/**
 * For a page that sets its own title. Next replaces the whole `openGraph`
 * block of the layout, card included, so it's all repeated here.
 */
export function sitePagePreview(path: string, title: string, description: string): Metadata {
  const images = [{ url: "/opengraph-image", width: 1200, height: 630, alt: SITE_CARD_ALT }];
  return {
    title,
    description,
    openGraph: { ...SITE_OPEN_GRAPH, url: path, title, description, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
