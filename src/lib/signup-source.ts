/**
 * Which channel brought a merchant in (landing plan, item 4). Pure, so the
 * proxy, the onboarding action and the tests share it.
 *
 * A visitor who lands with `?utm_source=dm&utm_campaign=dec` gets a cookie;
 * when they finish onboarding it's saved on their record
 * (Merchant.signupSource). First touch wins: a second campaign link doesn't
 * replace the channel that brought them first.
 *
 * Our channels: whatsapp_status, x, snapchat, dm, walkin. Anything else in the
 * same shape is kept too, so a new channel needs no code change.
 */

export const SIGNUP_SOURCE_COOKIE = "pc_src";

/** Long enough to cover a 14-day think-it-over before signing up. */
export const SIGNUP_SOURCE_MAX_AGE = 60 * 60 * 24 * 30;

export type SignupSource = { source: string; campaign: string | null };

/**
 * Lowercase letters, digits, `_` and `-`, at most 40. Null for anything else:
 * the value comes from a URL anyone can type, and ends up in the database.
 */
export function cleanTag(value: string | null | undefined): string | null {
  const tag = value?.trim().toLowerCase();
  return tag && /^[a-z0-9_-]{1,40}$/.test(tag) ? tag : null;
}

/** From a landing URL's query. Null without a valid `utm_source`. */
export function sourceFromQuery(query: URLSearchParams): SignupSource | null {
  const source = cleanTag(query.get("utm_source"));
  return source ? { source, campaign: cleanTag(query.get("utm_campaign")) } : null;
}

/**
 * `dm` or `dm.dec`. Both parts are clean tags, so `.` can't appear in them, and
 * the value needs no encoding in a cookie.
 */
export function encodeSignupSource({ source, campaign }: SignupSource): string {
  return campaign ? `${source}.${campaign}` : source;
}

/** Null for a missing or tampered cookie. */
export function decodeSignupSource(value: string | null | undefined): SignupSource | null {
  if (!value) return null;
  const [rawSource, rawCampaign, ...rest] = value.split(".");
  const source = cleanTag(rawSource);
  if (!source || rest.length > 0) return null;
  if (rawCampaign === undefined) return { source, campaign: null };
  const campaign = cleanTag(rawCampaign);
  return campaign ? { source, campaign } : null;
}
