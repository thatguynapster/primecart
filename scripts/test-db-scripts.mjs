/**
 * Integration test for scripts/backfill-d18.mjs, backup-db.mjs and
 * restore-db.mjs, against a throwaway in-memory MongoDB replica set started
 * here (the first run downloads a mongod binary). Never touches DATABASE_URL
 * or any real database.
 *
 *   npm run test:db
 *
 * Covers brief T13's "db:backfill-d18 run twice" and T0's restore test:
 * idempotent backfill, old founding deals copied with their end date, the
 * write-once founding grant, checkout-on stays on,
 * BSON types (double vs int, ObjectId, Date) survive backup -> restore, the
 * unique subdomain index is recreated, and restore refuses a non-empty target.
 */
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { registerHooks } from "node:module";
import { existsSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { BSON, Double, Int32, MongoClient, ObjectId } from "mongodb";

const PROJECT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BACKUP = join(tmpdir(), `primecart-test-backup-${process.pid}.ejson.gz`);
const { EJSON } = BSON;

let failures = 0;
const check = (cond, label) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}`);
  if (!cond) failures += 1;
};

function run(script, args, env, input) {
  const r = spawnSync(process.execPath, [join(PROJECT, script), ...args], {
    cwd: PROJECT,
    env: { ...process.env, ...env },
    encoding: "utf8",
    input,
  });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}

const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
const base = replSet.getUri(); // mongodb://127.0.0.1:port/?replicaSet=...
const withDb = (name) => base.replace("/?", `/${name}?`);
const SRC = withDb("primecart-test");
const DST = withDb("primecart-restore");

const client = new MongoClient(base);
await client.connect();
const src = client.db("primecart-test");

// ---------------------------------------------------------------- seed
const ids = { legacy: new ObjectId(), founding: new ObjectId(), notOnboarded: new ObjectId(), switchedOn: new ObjectId(), phase13: new ObjectId() };
const store = (sub) => ({ subdomain: sub, businessName: sub, primaryColor: "#000000", isActive: true, createdAt: new Date("2026-08-01T00:00:00Z") });
await src.collection("Merchant").insertMany([
  { _id: ids.legacy, clerkUserId: "u1", email: "a@x.test", name: "A", createdAt: new Date(), updatedAt: new Date(), storefront: store("legacy"), paystackSubaccountCode: "ACCT_legacy" },
  // Founding the old way (a FOUNDING_MERCHANT_IDS deploy): the backfill copies it into foundingDeal.
  { _id: ids.founding, clerkUserId: "u2", email: "b@x.test", name: "B", createdAt: new Date(), updatedAt: new Date(), storefront: store("founding"),
    plan: "FOUNDING", priceOverridePercent: new Int32(50), priceOverrideEndsAt: new Date("2027-11-20T00:00:00Z") },
  { _id: ids.notOnboarded, clerkUserId: "u3", email: "c@x.test", name: "C", createdAt: new Date(), updatedAt: new Date() },
  { _id: ids.switchedOn, clerkUserId: "u4", email: "d@x.test", name: "D", createdAt: new Date(), updatedAt: new Date(), storefront: store("switchedon"),
    subscriptionStatus: "TRIAL", plan: "STANDARD", trialEndsAt: new Date("2026-12-01T00:00:00Z"), storefrontPaymentsEnabled: true, paystackSubaccountCode: "ACCT_d" },
  // Signed up 13-24 Aug 2026 under the removed Phase 13 subscription: stale status, old trialExpiresAt, no D-18 dates.
  { _id: ids.phase13, clerkUserId: "u5", email: "e@x.test", name: "E", createdAt: new Date(), updatedAt: new Date(), storefront: store("phase13"),
    subscriptionStatus: "EXPIRED", trialExpiresAt: new Date("2026-09-15T00:00:00Z") },
]);
await src.collection("Merchant").createIndexes([
  { key: { "storefront.subdomain": 1 }, name: "storefront_subdomain_unique", unique: true, sparse: true },
]);
const productId = new ObjectId();
await src.collection("Product").insertOne({
  _id: productId, merchantId: ids.legacy, name: "Ring", images: [], isActive: true, isFeatured: false,
  allowCustomization: true, customizationFee: 5.5, createdAt: new Date(), updatedAt: new Date(),
  variants: [{ id: "v1", name: "Gold", price: new Double(50), stock: new Int32(3), lowStockThreshold: 5, attributes: { size: 7 }, isActive: true, imageUrls: [], costPrice: null }],
});
await src.collection("Order").insertOne({
  _id: new ObjectId(), merchantId: ids.legacy, orderNumber: "PC-1", status: "PENDING", source: "STOREFRONT", paymentStatus: "UNPAID",
  paymentRef: "PCART-x", subtotal: 100, total: 100, platformFee: null, reservedUntil: new Date(Date.now() + 1e6),
  lineItems: [{ productId: productId.toHexString(), variantId: "v1", productName: "Ring", variantName: "Gold", price: 50, quantity: 2, subtotal: 100 }],
  createdAt: new Date(), updatedAt: new Date(),
});
const openOrderBefore = EJSON.stringify(await src.collection("Order").findOne({}), { relaxed: false });

// ---------------------------------------------------------------- backfill twice
const env = { DATABASE_URL: SRC };
const r1 = run("scripts/backfill-d18.mjs", [], env);
console.log(r1.out.trim());
check(r1.code === 0, "backfill run 1 exits 0");
const after1 = Object.fromEntries((await src.collection("Merchant").find().toArray()).map((m) => [m._id.toHexString(), m]));

const L = after1[ids.legacy.toHexString()];
check(L.subscriptionStatus === "TRIAL" && L.foundingDeal === undefined, "legacy merchant -> TRIAL, no founding deal");
const trialDays = (L.trialEndsAt - Date.now()) / 864e5;
check(trialDays > 13.9 && trialDays <= 14, `legacy trial ~14 days (${trialDays.toFixed(3)})`);
check(L.storefrontPaymentsEnabled === false, "legacy merchant checkout off");
check(L.paystackSubaccountCode === "ACCT_legacy", "legacy subaccount kept");

const F = after1[ids.founding.toHexString()];
check(
  F.foundingDeal?.percent === 50 && F.foundingDeal.months === 12 &&
    F.foundingDeal.endsAt.toISOString() === "2027-11-20T00:00:00.000Z" &&
    F.foundingDeal.grantedAt.toISOString() === "2026-11-20T00:00:00.000Z",
  "old founding deal copied into foundingDeal, same end date"
);
const dealTypes = await src.collection("Merchant").aggregate([
  { $match: { _id: ids.founding } },
  { $project: { p: { $type: "$foundingDeal.percent" }, m: { $type: "$foundingDeal.months" }, e: { $type: "$foundingDeal.endsAt" }, g: { $type: "$foundingDeal.grantedAt" } } },
]).toArray();
check(JSON.stringify(dealTypes[0] && [dealTypes[0].p, dealTypes[0].m, dealTypes[0].e, dealTypes[0].g]) === '["int","int","date","date"]', "copied deal stored as int and date, as Prisma reads it");

const C = after1[ids.notOnboarded.toHexString()];
check(C.subscriptionStatus === undefined && C.trialEndsAt === undefined, "not-onboarded merchant gets no trial clock");
check(C.storefrontPaymentsEnabled === false, "not-onboarded merchant checkout off");

const P = after1[ids.phase13.toHexString()];
const pDays = (P.trialEndsAt - Date.now()) / 864e5;
check(P.subscriptionStatus === "TRIAL" && pDays > 13.9 && pDays <= 14, "stale Phase 13 status (EXPIRED, no D-18 dates) -> fresh 14-day TRIAL");
check(P.storefrontPaymentsEnabled === false, "stale Phase 13 merchant checkout off");

const D = after1[ids.switchedOn.toHexString()];
check(D.storefrontPaymentsEnabled === true, "merchant who switched checkout on stays on");
check(D.trialEndsAt.toISOString() === "2026-12-01T00:00:00.000Z", "existing trial date untouched");

await new Promise((r) => setTimeout(r, 1100)); // so a re-run would produce different dates
const r2 = run("scripts/backfill-d18.mjs", [], env);
console.log(r2.out.trim());
check(r2.code === 0, "backfill run 2 exits 0");
const after2 = Object.fromEntries((await src.collection("Merchant").find().toArray()).map((m) => [m._id.toHexString(), m]));
check(EJSON.stringify(after1, { relaxed: false }) === EJSON.stringify(after2, { relaxed: false }), "second run changes nothing (byte-identical merchants)");
check(/"modified":0[,}].*"modified":0[,}].*"modified":0[,}]/.test(r2.out.replace(/\s/g, "")), "second run reports 0 modified");
const openOrderAfter = EJSON.stringify(await src.collection("Order").findOne({}), { relaxed: false });
check(openOrderBefore === openOrderAfter, "open Paystack order untouched");

const stale = run("scripts/backfill-d18.mjs", [], { ...env, FOUNDING_MERCHANT_IDS: ids.legacy.toHexString() });
const legacyAfterStale = await src.collection("Merchant").findOne({ _id: ids.legacy });
check(stale.code === 0 && legacyAfterStale.foundingDeal === undefined && /no longer used/.test(stale.out), "a leftover FOUNDING_MERCHANT_IDS grants nothing and warns");

const listed = run("scripts/list-merchants.mjs", [], { DATABASE_URL: SRC });
check(listed.code === 0 && listed.out.includes(ids.founding.toHexString()) && listed.out.includes("FOUNDING until 2027-11-20"), "db:list-merchants shows ids and the founding plan");
check(!listed.out.includes(ids.notOnboarded.toHexString()), "db:list-merchants lists only merchants with a shop");
check(!/@x\.test/.test(listed.out), "db:list-merchants prints no emails");

// ---------------------------------------------------------------- founding grant
const grant = (id, input, extra = []) => run("scripts/grant-founding.mjs", [id, ...extra], { DATABASE_URL: SRC }, input);
const merchantDoc = (id) => src.collection("Merchant").findOne({ _id: id });
const legacyId = ids.legacy.toHexString();

const declined = grant(legacyId, "no\n");
check(declined.code === 0 && /Nothing changed/.test(declined.out) && (await merchantDoc(ids.legacy)).foundingDeal === undefined, "grant asks first, and anything but yes writes nothing");
check(declined.out.includes("legacy (legacy)") && !/@x\.test/.test(declined.out), "grant names the shop, prints no email");

const granted = grant(legacyId, "yes\n");
const G = (await merchantDoc(ids.legacy)).foundingDeal;
const grantedMonths = G && (G.endsAt.getUTCFullYear() - G.grantedAt.getUTCFullYear()) * 12 + G.endsAt.getUTCMonth() - G.grantedAt.getUTCMonth();
check(granted.code === 0 && /Granted/.test(granted.out) && G?.percent === 50 && G.months === 12 && grantedMonths === 12 && Date.now() - G.grantedAt < 60_000, "typing yes grants 50% for 12 months from now");
check((await merchantDoc(ids.legacy)).trialEndsAt.toISOString() === L.trialEndsAt.toISOString(), "granting keeps the trial date");

const dealBefore = EJSON.stringify((await merchantDoc(ids.legacy)).foundingDeal, { relaxed: false });
const twice = grant(legacyId, "", ["--yes"]);
check(twice.code === 0 && /already has/.test(twice.out) && EJSON.stringify((await merchantDoc(ids.legacy)).foundingDeal, { relaxed: false }) === dealBefore, "granting again changes nothing");
const copied = grant(ids.founding.toHexString(), "", ["--yes"]);
check(copied.code === 0 && /already has.*until 2027-11-20/.test(copied.out), "a copied old deal reads back through Prisma and isn't re-granted");

const noShop = grant(ids.notOnboarded.toHexString(), "", ["--yes"]);
check(noShop.code !== 0 && (await merchantDoc(ids.notOnboarded)).foundingDeal === undefined, "no deal for a merchant without a shop");
check(grant("not-an-id", "", ["--yes"]).code !== 0 && grant(new ObjectId().toHexString(), "", ["--yes"]).code !== 0, "a bad or unknown id fails");

const dealsBefore = EJSON.stringify(await src.collection("Merchant").find({}, { projection: { foundingDeal: 1 } }).sort({ _id: 1 }).toArray(), { relaxed: false });
const r3 = run("scripts/backfill-d18.mjs", [], env);
const dealsAfter = EJSON.stringify(await src.collection("Merchant").find({}, { projection: { foundingDeal: 1 } }).sort({ _id: 1 }).toArray(), { relaxed: false });
check(r3.code === 0 && dealsBefore === dealsAfter && /"foundingDeals":2/.test(r3.out.replace(/\s/g, "")), "a later deploy leaves every deal as it is");

// ---------------------------------------------------------------- backup -> restore
if (existsSync(BACKUP)) unlinkSync(BACKUP);
const skip = run("scripts/backup-db.mjs", [], { DATABASE_URL: SRC, VERCEL_ENV: "preview" });
check(skip.code === 0 && /skipped/.test(skip.out), "backup skipped on preview builds");
const failNoCreds = run("scripts/backup-db.mjs", [], { DATABASE_URL: SRC, VERCEL_ENV: "production", R2_ACCOUNT_ID: "", BACKUP_R2_ACCESS_KEY_ID: "" });
check(failNoCreds.code !== 0, "production backup without R2 creds exits non-zero (blocks the deploy)");
check(!failNoCreds.out.includes(SRC), "failure output doesn't print the connection string");

// A minPoolSize in the connection string, as production's has, must not stop it.
const b = run("scripts/backup-db.mjs", ["--out", BACKUP], { DATABASE_URL: `${SRC}&minPoolSize=5` });
console.log(b.out.trim());
check(b.code === 0 && existsSync(BACKUP), "backup --out writes a file");

const rs = run("scripts/restore-db.mjs", [BACKUP, `${DST}&minPoolSize=5`], {});
console.log(rs.out.trim());
check(rs.code === 0, "restore into empty db succeeds");

const dst = client.db("primecart-restore");
for (const name of ["Merchant", "Product", "Order"]) {
  const raw = { promoteValues: false };
  const a = await src.collection(name).find({}, raw).sort({ _id: 1 }).toArray();
  const z = await dst.collection(name).find({}, raw).sort({ _id: 1 }).toArray();
  check(EJSON.stringify(a, { relaxed: false }) === EJSON.stringify(z, { relaxed: false }), `${name}: restored documents identical (types included)`);
}
const types = await dst.collection("Product").aggregate([{ $project: { p: { $type: { $arrayElemAt: ["$variants.price", 0] } }, s: { $type: { $arrayElemAt: ["$variants.stock", 0] } } } }]).toArray();
check(types[0].p === "double" && types[0].s === "int", `50.0 stays a double, stock stays int (${types[0].p}/${types[0].s})`);
const idx = await dst.collection("Merchant").indexes();
check(idx.some((i) => i.name === "storefront_subdomain_unique" && i.unique && i.sparse), "unique sparse subdomain index recreated");

const again = run("scripts/restore-db.mjs", [BACKUP, DST], {});
check(again.code !== 0 && /already has/.test(again.out), "restore refuses a non-empty target");
const forced = run("scripts/restore-db.mjs", [BACKUP, DST, "--force"], {});
check(forced.code === 0, "restore --force upserts over it");
check((await dst.collection("Merchant").countDocuments()) === (await src.collection("Merchant").countDocuments()), "no duplicates after --force");

// ---------------------------------------------------------------- expiry sweep filter
// Prisma on MongoDB: `reservedUntil: { lt: now }` alone matches null too, which
// expired every checkout-off and manual order (found on dev 2026-11-18). Runs the
// real filter from src/lib/orders/expiry-filter.ts through Prisma.
{
  const EXP = withDb("primecart-expiry");
  const orders = client.db("primecart-expiry").collection("Order");
  const base = { merchantId: new ObjectId(), status: "PENDING", paymentStatus: "UNPAID", source: "STOREFRONT", lineItems: [], subtotal: 1, total: 1, createdAt: new Date(), updatedAt: new Date() };
  const past = new Date(Date.now() - 60_000);
  await orders.insertMany([
    { ...base, orderNumber: "OFF-NULL", reservedUntil: null, stockReserved: false },
    { ...base, orderNumber: "MANUAL-NULL", source: "MANUAL", reservedUntil: null, stockReserved: true },
    { ...base, orderNumber: "LEGACY-MISSING" },
    { ...base, orderNumber: "HOLD-PAST", reservedUntil: past, stockReserved: true },
    { ...base, orderNumber: "HOLD-FUTURE", reservedUntil: new Date(Date.now() + 3_600_000), stockReserved: true },
    { ...base, orderNumber: "PAID-PAST", paymentStatus: "PAID", reservedUntil: past },
  ]);
  process.env.DATABASE_URL = EXP;
  const { PrismaClient } = await import("@prisma/client");
  const { abandonedOrderWhere } = await import("../src/lib/orders/expiry-filter.ts");
  const prisma = new PrismaClient();
  const hits = (await prisma.order.findMany({ where: abandonedOrderWhere(new Date()), select: { orderNumber: true } })).map((o) => o.orderNumber);
  check(JSON.stringify(hits) === JSON.stringify(["HOLD-PAST"]), `expiry sweep matches only a lapsed hold (got ${JSON.stringify(hits)})`);
  const naive = (await prisma.order.findMany({ where: { status: "PENDING", paymentStatus: "UNPAID", reservedUntil: { lt: new Date() } }, select: { orderNumber: true } })).map((o) => o.orderNumber);
  check(naive.includes("OFF-NULL"), "guard still needed: bare `lt` matches null on this Prisma version");
  await prisma.$disconnect();
}

// ---------------------------------------------------------------- rate limit + email queue
// Runs the real modules. A resolve hook maps the "@/" alias, and RESEND_BASE_URL
// points the Resend SDK at a local fake, so nothing is ever sent.
{
  registerHooks({
    resolve(specifier, context, next) {
      if (!specifier.startsWith("@/")) return next(specifier, context);
      return next(pathToFileURL(join(PROJECT, "src", `${specifier.slice(2)}.ts`)).href, context);
    },
  });

  let up = false;
  const received = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (!up) {
        res.statusCode = 503;
        return res.end(JSON.stringify({ name: "application_error", message: "down" }));
      }
      received.push({ key: req.headers["idempotency-key"], ...JSON.parse(body) });
      res.end(JSON.stringify({ id: "fake" }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  process.env.DATABASE_URL = withDb("primecart-ops");
  process.env.RESEND_API_KEY = "re_fake";
  process.env.RESEND_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  const ops = client.db("primecart-ops");

  const push = spawnSync("npx prisma db push --skip-generate", { cwd: PROJECT, env: process.env, encoding: "utf8", shell: true });
  check(push.status === 0, "schema pushes to an empty database");
  const indexRun = run("prisma/indexes.mjs", [], { DATABASE_URL: process.env.DATABASE_URL });
  const indexRerun = run("prisma/indexes.mjs", [], { DATABASE_URL: process.env.DATABASE_URL });
  const ttl = (await ops.collection("RateLimit").indexes()).find((i) => i.name === "rate_limit_ttl");
  check(indexRun.code === 0 && indexRerun.code === 0 && ttl?.expireAfterSeconds === 0, "rate-limit TTL index created, and re-running is a no-op");

  const { prisma } = await import("../src/lib/prisma.ts");
  const { withinLimit } = await import("../src/lib/rate-limit.ts");
  // A 24h window, so a window boundary mid-test is very unlikely.
  const hit = (identifier) => withinLimit({ name: "t", identifier, limit: 5, windowMinutes: 1440 });
  const results = await Promise.all(Array.from({ length: 12 }, () => hit("0244000000")));
  check(results.filter(Boolean).length === 5, `12 concurrent attempts: exactly 5 allowed (got ${results.filter(Boolean).length})`);
  check(await hit("0244000001"), "another identifier has its own limit");
  const keys = (await ops.collection("RateLimit").find().toArray()).map((row) => row.key).join();
  check(!keys.includes("0244"), "identifiers are stored hashed");

  const { sendEmail, retryQueuedEmails } = await import("../src/lib/notifications/resend.ts");
  const queue = ops.collection("QueuedEmail");
  const makeDue = () => queue.updateMany({}, { $set: { nextAttemptAt: new Date(0) } });
  const quiet = console.error;
  console.error = () => {};
  await sendEmail({ to: "m@x.test", subject: "New order", html: "<p>hi</p>", text: "hi", replyTo: "help@x.test", fromName: "Aura via PrimeCart" });
  check((await queue.countDocuments()) === 1, "a failed email is queued, and the caller doesn't fail");
  await retryQueuedEmails();
  check((await queue.findOne()).failures === 1, "not retried before it's due");
  await makeDue();
  await retryQueuedEmails();
  check((await queue.findOne()).failures === 2, "a failed retry stays queued");
  up = true;
  await makeDue();
  const { idempotencyKey } = await queue.findOne();
  await Promise.all([retryQueuedEmails(), retryQueuedEmails()]);
  check(received.length === 1 && received[0].key === idempotencyKey && (await queue.countDocuments()) === 0, "delivered once by overlapping cron runs, then removed");
  check(received[0].text === "hi" && received[0].reply_to === "help@x.test" && received[0].from.startsWith('"Aura via PrimeCart" <'), "a retried email keeps its text, reply address and sender name");
  // Queued by the previous release, which didn't save those three.
  await queue.insertOne({ to: "m@x.test", subject: "Old", html: "<p>old</p>", idempotencyKey: "old", failures: 1, nextAttemptAt: new Date(0), createdAt: new Date() });
  await retryQueuedEmails();
  check(received.length === 2 && received[1].subject === "Old", "an email queued before those fields existed still sends");
  up = false;
  await sendEmail({ to: "m@x.test", subject: "New order", html: "<p>hi</p>" });
  for (let i = 0; i < 5; i += 1) {
    await makeDue();
    await retryQueuedEmails();
  }
  console.error = quiet;
  check((await queue.countDocuments()) === 0, "given up and removed after the last retry");

  // Payment reminder, on an order created the way checkout creates it: the
  // reminderSentAt field is missing, not null.
  up = true;
  received.length = 0;
  const reminded = await prisma.merchant.create({ data: { clerkUserId: "r1", email: "r1@x.test", name: "R", storefront: { subdomain: "remind", businessName: "Remind" } } });
  const remindBuyer = await prisma.customer.create({ data: { merchantId: reminded.id, name: "B", email: "b@x.test" } });
  await prisma.order.create({
    data: {
      merchantId: reminded.id, customerId: remindBuyer.id, orderNumber: "R1", source: "STOREFRONT", subtotal: 10, total: 10,
      lineItems: [{ productId: "p", variantId: "v", productName: "Tee", variantName: "L", price: 10, quantity: 1, subtotal: 10 }],
      paymentMethod: "PAYSTACK", stockReserved: true, reservedUntil: new Date(Date.now() + 3_600_000), createdAt: new Date(Date.now() - 3_600_000),
    },
  });
  const { sendPaymentReminders } = await import("../src/lib/orders/reminders.ts");
  await Promise.all([sendPaymentReminders(), sendPaymentReminders()]);
  await sendPaymentReminders();
  check(received.length === 1 && received[0].to === "b@x.test", `an unpaid order gets one payment reminder (got ${received.length})`);

  // Delivery fees: documents from before the fields existed, and revenue.
  const oldMerchant = new ObjectId();
  await ops.collection("Merchant").insertOne({ _id: oldMerchant, clerkUserId: "d1", email: "d1@x.test", name: "D", createdAt: new Date(), updatedAt: new Date(), storefront: store("delivery") });
  const where = { id: oldMerchant.toHexString() };
  check((await prisma.merchant.findUnique({ where })).deliveryOptions.length === 0, "a merchant without deliveryOptions loads with none");
  await prisma.merchant.update({ where, data: { deliveryOptions: { set: [{ id: "a", kind: "AREA", name: "Accra", fee: 25, note: null }] } } });
  check((await prisma.merchant.findUnique({ where })).deliveryOptions[0].fee === 25, "delivery options save and load");
  await prisma.merchant.update({ where, data: { deliveryOptions: { set: [] } } });
  check((await prisma.merchant.findUnique({ where })).deliveryOptions.length === 0, "delivery options can be cleared");

  const paid = { merchantId: oldMerchant, status: "CONFIRMED", source: "STOREFRONT", paymentStatus: "PAID", lineItems: [], createdAt: new Date(), updatedAt: new Date() };
  const buyer = new ObjectId();
  await ops.collection("Customer").insertOne({ _id: buyer, merchantId: oldMerchant, name: "B", createdAt: new Date(), updatedAt: new Date() });
  await ops.collection("Order").insertMany([
    { ...paid, customerId: buyer, orderNumber: "1", subtotal: 100, total: 100 },
    { ...paid, customerId: buyer, orderNumber: "2", subtotal: 50, total: 80, deliveryKind: "AREA", deliveryFee: 30 },
    { ...paid, customerId: buyer, orderNumber: "3", subtotal: 20, total: 20, deliveryKind: "QUOTE", deliveryFee: null },
  ]);
  const reports = await import("../src/lib/dashboard/queries.ts");
  const kpis = await reports.getOverviewKpis(where.id);
  check(kpis.revenue === 170 && kpis.orders === 3, `revenue leaves out delivery fees (got ${kpis.revenue})`);
  const sum = (bars) => bars.reduce((t, bar) => t + bar.value, 0);
  check(sum(await reports.getSalesSeries(where.id)) === 170 && sum(await reports.getMonthlyRevenue(where.id)) === 170, "sales charts leave out delivery fees");
  check((await reports.getAnalyticsKpis(where.id)).revenue === 170, "analytics revenue leaves out delivery fees");
  check((await reports.listCustomers(where.id))[0].spent === 170, "customer spend leaves out delivery fees");

  // First-day checklist: products with and without photos.
  const product = (name, extra) => ({ merchantId: oldMerchant, name, isActive: true, variants: [], createdAt: new Date(), updatedAt: new Date(), ...extra });
  await ops.collection("Product").insertMany([
    product("photo", { images: ["https://x.r2.dev/a.jpg"], createdAt: new Date(1) }),
    product("empty", { images: [] }),
    product("missing", {}),
    product("archived", { images: ["https://x.r2.dev/b.jpg"], isActive: false }),
  ]);
  const photographed = { merchantId: where.id, isActive: true, images: { isEmpty: false } };
  check((await prisma.product.count({ where: photographed })) === 1, "only active products with a photo count as photographed");
  const fresh = await prisma.merchant.findUnique({ where });
  check(fresh.shopSharedAt === null && fresh.setupHiddenAt === null, "existing merchants load with the checklist showing");

  await prisma.$disconnect();
  server.close();
}

await client.close();
await replSet.stop();
if (existsSync(BACKUP)) unlinkSync(BACKUP);
console.log(failures === 0 ? "\nALL PASSED" : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
