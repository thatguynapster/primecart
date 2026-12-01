/**
 * D-18 (Phase 18, task 18.3 / brief T3). Runs on EVERY deploy via
 * `vercel-build`, so every step only matches documents not yet migrated —
 * a step that set a value unconditionally would reset merchants on each
 * deploy (e.g. switch checkout back off for someone who turned it on).
 *
 * Steps:
 *   1. Onboarded merchants with no subscription yet -> 14-day TRIAL from now.
 *      Merchants who haven't finished onboarding are left
 *      alone: onboarding starts their trial (src/app/(app)/onboarding/
 *      actions.ts), so the clock doesn't run before they have a shop.
 *   2. Any merchant with no checkout setting -> checkout off (D-18a).
 *      Existing paystackSubaccountCode values are kept, so switching checkout
 *      back on needs no payout setup.
 *   3. Founding deals stored the old way (priceOverridePercent and
 *      priceOverrideEndsAt, from the FOUNDING_MERCHANT_IDS deploys) are copied
 *      into `foundingDeal`, keeping their end date, where it isn't set yet.
 *      New deals are granted with scripts/grant-founding.mjs, not here, so a
 *      deploy never grants, changes or extends one.
 *
 * Open Paystack orders are not touched: they settle or expire as before.
 *
 * Exits non-zero if an onboarded merchant is still missing either field
 * afterwards, so a partial run fails the build (same guard as
 * backfill-customization.mjs).
 *
 * Locally: node --env-file=.env scripts/backfill-d18.mjs
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const TRIAL_DAYS = 14;
/** What the old-style deals were granted for (D-18). */
const OLD_DEAL_MONTHS = 12;

const ejsonDate = (date) => ({ $date: date.toISOString() });

// `field: null` matches both a missing field and an explicit null.
const ONBOARDED = { "storefront.subdomain": { $exists: true } };
const NO_CLOCK = { trialEndsAt: null, currentPeriodEnd: null };

async function count(query) {
  const result = await prisma.$runCommandRaw({ count: "Merchant", query });
  return result.n;
}

async function updateMany(q, u) {
  const result = await prisma.$runCommandRaw({
    update: "Merchant",
    updates: [{ q, u, multi: true }],
  });
  if (result.ok !== 1) throw new Error(`update failed: ${JSON.stringify(result)}`);
  return { matched: result.n, modified: result.nModified };
}

async function main() {
  const now = new Date();
  const summary = {};

  // 1. Trial for onboarded merchants without a D-18 clock. Keyed on the
  // dates, not subscriptionStatus: merchants created 13–24 Aug 2026 still
  // carry a Phase 13 status (enum default TRIAL, or EXPIRED) with no
  // trialEndsAt, and would otherwise be skipped and show as lapsed.
  // Idempotent: the update sets trialEndsAt, so a rerun matches nothing.
  summary.trialStarted = await updateMany(
    { ...ONBOARDED, ...NO_CLOCK },
    {
      $set: {
        subscriptionStatus: "TRIAL",
        trialEndsAt: ejsonDate(new Date(now.getTime() + TRIAL_DAYS * 864e5)),
      },
    }
  );
  // 2. Checkout off where never set (D-18a).
  summary.checkoutDefaultedOff = await updateMany(
    { storefrontPaymentsEnabled: null },
    { $set: { storefrontPaymentsEnabled: false } }
  );

  // 3. Old-style founding deals -> foundingDeal, same percent and end date.
  // grantedAt wasn't stored; the end date less the deal's 12 months is it.
  // An update pipeline, so each merchant's own values are copied. Only where
  // foundingDeal is missing: an existing deal is never rewritten.
  summary.foundingDealsCopied = await updateMany(
    {
      foundingDeal: null,
      priceOverridePercent: { $gt: 0, $lt: 100 },
      priceOverrideEndsAt: { $type: "date" },
    },
    [
      {
        $set: {
          foundingDeal: {
            grantedAt: {
              $dateSubtract: { startDate: "$priceOverrideEndsAt", unit: "month", amount: OLD_DEAL_MONTHS },
            },
            percent: { $toInt: "$priceOverridePercent" },
            months: { $toInt: OLD_DEAL_MONTHS },
            endsAt: "$priceOverrideEndsAt",
          },
        },
      },
    ]
  );
  summary.foundingDeals = await count({ foundingDeal: { $type: "object" } });

  const remaining = await count({
    ...ONBOARDED,
    $or: [{ subscriptionStatus: null }, NO_CLOCK, { storefrontPaymentsEnabled: null }],
  });
  summary.onboardedStillMissing = remaining;

  console.log(`D-18 backfill summary: ${JSON.stringify(summary)}`);

  if (remaining > 0) {
    throw new Error(
      `${remaining} onboarded merchant(s) still missing subscriptionStatus or storefrontPaymentsEnabled after backfill`
    );
  }
  if (process.env.FOUNDING_MERCHANT_IDS) {
    console.warn(
      "FOUNDING_MERCHANT_IDS is no longer used and was ignored: grant the deal with `npm run founding:grant` and remove the variable."
    );
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
