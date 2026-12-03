/**
 * Grants the founding deal (D-18: 50% off any interval, for 12 months from
 * today) to one merchant. Write-once: a merchant who already has a deal is
 * left exactly as they are, so running this twice changes nothing.
 *
 *   npm run founding:grant -- <merchantId>
 *
 * Point DATABASE_URL at the database you want (production for real deals;
 * `npm run db:list-merchants` shows the ids). It prints the shop's name and
 * asks you to type "yes" before writing anything; `--yes` skips the question
 * (tests only). Needs network access to Atlas, so run it from your own
 * machine. Prints no emails or other personal data.
 *
 * No app code writes `foundingDeal`. Ending a deal early is a deliberate
 * edit in Atlas, never a side effect.
 */
import { createInterface } from "node:readline/promises";
import { PrismaClient } from "@prisma/client";

/** Keep in step with FOUNDING_DISCOUNT_PERCENT / FOUNDING_MONTHS in src/lib/billing/plans.ts. */
const PERCENT = 50;
const MONTHS = 12;

const args = process.argv.slice(2);
const skipQuestion = args.includes("--yes");
const id = args.find((arg) => !arg.startsWith("--"));

if (!id || !/^[0-9a-f]{24}$/i.test(id)) {
  console.error("Usage: npm run founding:grant -- <merchantId>   (24 characters, from npm run db:list-merchants)");
  process.exit(1);
}

/** Calendar months, clamped to month end. Mirrors addMonths in src/lib/billing/plans.ts. */
function addMonths(date, months) {
  const month = date.getUTCMonth() + months;
  const year = date.getUTCFullYear() + Math.floor(month / 12);
  const target = ((month % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, target + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      year,
      target,
      Math.min(date.getUTCDate(), lastDay),
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds()
    )
  );
}

const day = (date) => date.toISOString().slice(0, 10);
const prisma = new PrismaClient();

try {
  const merchant = await prisma.merchant.findUnique({
    where: { id },
    select: {
      foundingDeal: true,
      storefront: { select: { subdomain: true, businessName: true } },
    },
  });

  if (!merchant) {
    console.error(`No merchant with id ${id} in this database. Is DATABASE_URL the right one?`);
    process.exit(1);
  }
  if (!merchant.storefront) {
    console.error(`Merchant ${id} hasn't opened a shop yet. Grant the deal once they have.`);
    process.exit(1);
  }

  const shop = `${merchant.storefront.businessName} (${merchant.storefront.subdomain})`;
  if (merchant.foundingDeal) {
    const deal = merchant.foundingDeal;
    console.log(
      `${shop} already has the founding deal: ${deal.percent}% off until ${day(deal.endsAt)}, granted ${day(deal.grantedAt)}. Nothing changed.`
    );
    process.exit(0);
  }

  const now = new Date();
  const endsAt = addMonths(now, MONTHS);

  if (!skipQuestion) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(
      `Grant ${shop} ${PERCENT}% off for ${MONTHS} months, until ${day(endsAt)}? Type yes to confirm: `
    );
    rl.close();
    if (answer.trim().toLowerCase() !== "yes") {
      console.log("Nothing changed.");
      process.exit(0);
    }
  }

  // Only where there is no deal yet, checked in the same write, so two runs
  // at once can't both grant. $toInt: stored as the Int Prisma expects.
  const result = await prisma.$runCommandRaw({
    update: "Merchant",
    updates: [
      {
        q: { _id: { $oid: id }, foundingDeal: null, "storefront.subdomain": { $exists: true } },
        u: [
          {
            $set: {
              foundingDeal: {
                grantedAt: { $toDate: now.toISOString() },
                percent: { $toInt: PERCENT },
                months: { $toInt: MONTHS },
                endsAt: { $toDate: endsAt.toISOString() },
              },
            },
          },
        ],
      },
    ],
  });
  if (result.ok !== 1) throw new Error(`update failed: ${JSON.stringify(result)}`);

  if (result.nModified === 1) {
    console.log(`Granted: ${shop} pays ${100 - PERCENT}% of list price for periods starting before ${day(endsAt)}.`);
  } else {
    console.log(`${shop} got a founding deal from another run just now. Nothing changed.`);
  }
} finally {
  await prisma.$disconnect();
}
