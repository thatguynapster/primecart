/**
 * Read-only: lists merchants who have a shop, with the `_id` that
 * `npm run founding:grant` needs. No emails or other personal data are printed.
 *
 *   node --env-file=.env scripts/list-merchants.mjs        (npm run db:list-merchants)
 *
 * Point DATABASE_URL at the database you want (production for real deals).
 * Needs network access to Atlas, so run it from your own machine.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

try {
  const merchants = await prisma.merchant.findMany({
    where: { storefront: { isNot: null } },
    select: {
      id: true,
      createdAt: true,
      foundingDeal: { select: { endsAt: true } },
      signupSource: { select: { source: true, campaign: true } },
      storefront: { select: { subdomain: true, businessName: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  const rows = merchants.map((m) => ({
    id: m.id,
    subdomain: m.storefront?.subdomain ?? "",
    shop: m.storefront?.businessName ?? "",
    joined: m.createdAt.toISOString().slice(0, 10),
    plan: m.foundingDeal
      ? `FOUNDING until ${m.foundingDeal.endsAt.toISOString().slice(0, 10)}`
      : "STANDARD",
    // The campaign link they came in on (src/lib/signup-source.ts).
    source: m.signupSource
      ? [m.signupSource.source, m.signupSource.campaign].filter(Boolean).join(" / ")
      : "—",
  }));

  console.table(rows);
  console.log(`${rows.length} merchant(s) with a shop.`);
  console.log("To grant the founding deal: npm run founding:grant -- <id>");
} finally {
  await prisma.$disconnect();
}
