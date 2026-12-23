/**
 * Which platform a buyer came to a shop from (WhatsApp, Instagram...). Pure, so
 * the proxy, checkout, the dashboard and the tests share it.
 *
 * Two signals, read when a buyer opens a shop page (src/proxy.ts):
 *
 *   1. The link's own tag, `?utm_source=whatsapp`. The dashboard's share
 *      buttons add it. This is the only one that works for the WhatsApp app,
 *      which doesn't tell a website where a visitor came from.
 *   2. Otherwise the referring site, for the platforms that send one.
 *
 * The answer is kept in a cookie on the shop's own subdomain and saved on the
 * order (Order.trafficSource). Last touch wins, unlike signup-source.ts: the
 * link that brought the buyer back is the one that made the sale. A visit with
 * neither signal leaves the earlier answer alone.
 */
import { sourceFromQuery, type SignupSource } from "../signup-source.ts";

export const TRAFFIC_COOKIE = "pc_from";

export const TRAFFIC_MAX_AGE = 60 * 60 * 24 * 30;

export type TrafficSource = SignupSource;

const LABELS: Record<string, string> = {
  whatsapp: "WhatsApp",
  whatsapp_status: "WhatsApp status",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  snapchat: "Snapchat",
  x: "X",
  google: "Google",
};

/** The platforms the dashboard offers a tagged link for. */
export const SHARE_CHANNELS = [
  "whatsapp",
  "whatsapp_status",
  "instagram",
  "facebook",
  "tiktok",
  "snapchat",
  "x",
] as const;

/** Short forms the platforms' own ad tools use. */
const ALIASES: Record<string, string> = {
  ig: "instagram",
  fb: "facebook",
  twitter: "x",
};

/** Registrable domains; subdomains (l.instagram.com, web.whatsapp.com) match too. */
const REFERRERS: [domain: string, source: string][] = [
  ["whatsapp.com", "whatsapp"],
  ["wa.me", "whatsapp"],
  ["instagram.com", "instagram"],
  ["facebook.com", "facebook"],
  ["tiktok.com", "tiktok"],
  ["snapchat.com", "snapchat"],
  ["x.com", "x"],
  ["twitter.com", "x"],
  ["t.co", "x"],
];

function sourceFromReferrer(referrer: string | null | undefined): string | null {
  if (!referrer) return null;
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return null;
  }
  // Search only: mail.google.com or docs.google.com is not a Google visit.
  if (/^(www\.)?google\.(com|com\.[a-z]{2}|co\.[a-z]{2}|[a-z]{2})$/.test(host)) {
    return "google";
  }
  const match = REFERRERS.find(
    ([domain]) => host === domain || host.endsWith(`.${domain}`)
  );
  return match ? match[1] : null;
}

/** Null when the visit says nothing about where it came from. */
export function trafficFromVisit(
  query: URLSearchParams,
  referrer: string | null | undefined
): TrafficSource | null {
  const tagged = sourceFromQuery(query);
  if (tagged) {
    // hasOwn: the tag comes from a URL, and "constructor" is a valid tag.
    const source = Object.hasOwn(ALIASES, tagged.source)
      ? ALIASES[tagged.source]
      : tagged.source;
    return { source, campaign: tagged.campaign };
  }
  const source = sourceFromReferrer(referrer);
  return source ? { source, campaign: null } : null;
}

/** "WhatsApp status". A tag we don't know is shown as written: "flyer_dec". */
export function trafficLabel(source: string): string {
  return Object.hasOwn(LABELS, source) ? LABELS[source] : source;
}

/** A shop or product link that says where it was posted. */
export function taggedLink(url: string, source: string): string {
  const tagged = new URL(url);
  tagged.searchParams.set("utm_source", source);
  return tagged.toString();
}
