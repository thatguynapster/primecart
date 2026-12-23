import { isClosed } from "@/lib/billing/status";
import type { DeliveryOption } from "@/lib/orders/delivery";
import { prisma } from "@/lib/prisma";

/**
 * Merchant lookups performed by the proxy on every request.
 *
 * These run in the request path for *all* storefront traffic, so they are
 * cached in memory for five minutes rather than hitting MongoDB each time.
 *
 * The cache is per-instance and non-distributed: a serverless deployment holds
 * one cache per warm instance, and entries simply expire. That is acceptable
 * because the cached facts change rarely (a merchant's subdomain, whether their
 * storefront is active). The cost is a delay of up to five minutes before a
 * change takes effect — so any code that mutates these fields must call the
 * matching invalidate function.
 *
 * Misses are cached too. Without that, requests for a non-existent subdomain —
 * exactly what a scanner or a typo produces — would hit the database on every
 * request.
 */

const CACHE_TTL_MS = 1000 * 60 * 5;

/**
 * For a shop closed by a lapse (D-24). The proxy and the pages hold separate
 * caches, so after the merchant pays one can say "open" while the other still
 * says "off". Short, so that a shop that has just paid isn't shown half open.
 */
const CLOSED_CACHE_TTL_MS = 1000 * 15;

type CacheEntry<T> = { data: T; expiresAt: number };

function readCache<T>(cache: Map<string, CacheEntry<T>>, key: string) {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return entry;
}

function writeCache<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
  data: T,
  ttlMs: number
) {
  cache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

// ---------------------------------------------------------------------------
// Storefront resolution: subdomain -> merchant
// ---------------------------------------------------------------------------

export type StorefrontMerchant = {
  id: string;
  subdomain: string;
  isActive: boolean;
  /** Branding, so a storefront page renders from one cached lookup. */
  businessName: string;
  logoUrl: string | null;
  primaryColor: string;
  description: string | null;
  /** Phase 14 hero content — all optional, the page falls back when unset. */
  heroHeadline: string | null;
  heroSubheading: string | null;
  heroImageUrl: string | null;
  /** Phase 14 mid-page banner — independent content from the hero's. */
  bannerHeadline: string | null;
  bannerSubheading: string | null;
  bannerImageUrl: string | null;
  /** Footer socials (14.20) — each optional, icon only renders once set. */
  facebookUrl: string | null;
  instagramUrl: string | null;
  whatsappNumber: string | null;
  /** D-23: the shop's own returns and refunds policy. */
  returnsPolicy: string | null;
  /**
   * How buyers pay the shop directly. Can be five minutes stale, and an old
   * MoMo number sends money to the wrong place, so the invoice page reads it
   * fresh instead. Never pass it to a client component.
   */
  paymentDetails: string | null;
  /**
   * D-18a checkout add-on. Cached like everything here, so it can be up to
   * five minutes stale on another instance: only ever used for labels. The
   * checkout action re-reads it fresh before deciding anything.
   */
  storefrontPaymentsEnabled: boolean;
  /** Same staleness rule: shown in the cart, re-read fresh at checkout. */
  deliveryOptions: DeliveryOption[];
  /** For `takesOrders` (D-24). Same staleness rule. */
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
};

const storefrontCache = new Map<string, CacheEntry<StorefrontMerchant | null>>();

/** Resolves a subdomain to its merchant, or null if no storefront claims it. */
export async function getMerchantBySubdomain(
  subdomain: string
): Promise<StorefrontMerchant | null> {
  const cached = readCache(storefrontCache, subdomain);
  if (cached) return cached.data;

  const merchant = await prisma.merchant.findFirst({
    where: { storefront: { is: { subdomain } } },
    select: {
      id: true,
      storefront: true,
      storefrontPaymentsEnabled: true,
      deliveryOptions: true,
      trialEndsAt: true,
      currentPeriodEnd: true,
    },
  });

  const data: StorefrontMerchant | null = merchant?.storefront
    ? {
        id: merchant.id,
        subdomain: merchant.storefront.subdomain,
        isActive: merchant.storefront.isActive,
        businessName: merchant.storefront.businessName,
        logoUrl: merchant.storefront.logoUrl,
        primaryColor: merchant.storefront.primaryColor,
        description: merchant.storefront.description,
        heroHeadline: merchant.storefront.heroHeadline,
        heroSubheading: merchant.storefront.heroSubheading,
        heroImageUrl: merchant.storefront.heroImageUrl,
        bannerHeadline: merchant.storefront.bannerHeadline,
        bannerSubheading: merchant.storefront.bannerSubheading,
        bannerImageUrl: merchant.storefront.bannerImageUrl,
        facebookUrl: merchant.storefront.facebookUrl,
        instagramUrl: merchant.storefront.instagramUrl,
        whatsappNumber: merchant.storefront.whatsappNumber,
        returnsPolicy: merchant.storefront.returnsPolicy,
        paymentDetails: merchant.storefront.paymentDetails,
        storefrontPaymentsEnabled: merchant.storefrontPaymentsEnabled === true,
        deliveryOptions: merchant.deliveryOptions,
        trialEndsAt: merchant.trialEndsAt,
        currentPeriodEnd: merchant.currentPeriodEnd,
      }
    : null;

  const closed = data != null && isClosed(data, new Date());
  writeCache(storefrontCache, subdomain, data, closed ? CLOSED_CACHE_TTL_MS : CACHE_TTL_MS);
  return data;
}

export function invalidateStorefront(subdomain: string) {
  storefrontCache.delete(subdomain);
}
