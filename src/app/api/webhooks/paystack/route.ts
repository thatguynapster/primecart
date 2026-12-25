import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { Order } from "@prisma/client";

import {
  emailShop,
  notifyBuyerPaymentReceived,
  notifyNeedsReview,
  notifyNewOrder,
} from "@/lib/notifications/events";
import type { ReviewReason } from "@/lib/notifications/templates";
import {
  SUBSCRIPTION_REFERENCE_PREFIX,
  verifyAndApplySubscriptionPayment,
} from "@/lib/billing/subscription";
import { getStorefrontOrigin } from "@/lib/domain";
import { OversellError, reserveStock, restoreStock } from "@/lib/orders/stock";
import { metadataOf } from "@/lib/paystack";
import { prisma } from "@/lib/prisma";

/**
 * Paystack webhook — confirms storefront payments.
 *
 * Signature: Paystack sends `x-paystack-signature`, an HMAC-SHA512 of the raw
 * request body keyed with PAYSTACK_SECRET_KEY, hex-encoded. Verification must
 * run against the exact bytes received — `request.text()`, not the parsed
 * JSON, which could re-serialize differently and silently break every check.
 *
 * Never trust the redirect callback alone; this is the only place an order is
 * actually marked paid.
 */

function verifySignature(rawBody: string, signature: string, secret: string): boolean {
  const expected = createHmac("sha512", secret).update(rawBody).digest("hex");

  const expectedBuf = Buffer.from(expected, "utf8");
  const signatureBuf = Buffer.from(signature, "utf8");

  // timingSafeEqual throws on mismatched lengths rather than returning false —
  // an attacker-controlled header must never reach it without this check.
  if (expectedBuf.length !== signatureBuf.length) return false;
  return timingSafeEqual(expectedBuf, signatureBuf);
}

type PaystackEvent = {
  event?: string;
  data?: {
    reference?: string;
    status?: string;
    // Typed loosely on purpose: JSON.parse gives no runtime guarantee this
    // matches the number the docs and the transaction-verify API imply.
    // Coerced with Number() at the one place it's compared (confirmPaidOrder).
    amount?: number | string;
    currency?: string;
    channel?: string;
    // Echoed back from transaction/initialize. Paystack sometimes delivers
    // it as a JSON string rather than an object, so it's normalised before use.
    metadata?: unknown;
  };
};

/**
 * Storefront references are `PCART-<orderId>` for the first payment link and
 * `PCART-<orderId>-<n>` for each fresh "Pay now" (T10). The order id is
 * recoverable from either, so a payment made on an older link still settles.
 */
const STOREFRONT_REFERENCE = /^PCART-([0-9a-f]{24})(?:-[0-9]+)?$/;

/**
 * Tells the merchant and the buyer an order was paid. Call only after winning
 * the claim that marked it paid, so each email goes once.
 *
 * The payment is already recorded by then, so nothing here may throw: a
 * failure would make Paystack resend a webhook that has nothing left to do.
 */
async function announcePaid(order: Order): Promise<void> {
  try {
    const [merchant, customer] = await Promise.all([
      prisma.merchant.findUnique({
        where: { id: order.merchantId },
        select: { email: true, storefront: true },
      }),
      order.customerId
        ? prisma.customer.findUnique({ where: { id: order.customerId }, select: { email: true } })
        : null,
    ]);
    const storefront = merchant?.storefront;
    if (!storefront) return;

    await Promise.all([
      notifyNewOrder({
        merchantEmail: merchant.email,
        order,
        shopName: storefront.businessName,
        paid: true,
      }),
      customer?.email
        ? notifyBuyerPaymentReceived({
            buyerEmail: customer.email,
            order,
            shop: emailShop(storefront),
            receiptUrl: `${getStorefrontOrigin(storefront.subdomain)}/orders/${order.id}/invoice`,
          })
        : null,
    ]);
  } catch (error) {
    console.error(`Order ${order.id}: paid, but its emails could not be prepared:`, error);
  }
}

/** Tells the merchant money arrived for an order that needs them to look. */
async function askForReview(order: Order, reason: ReviewReason): Promise<void> {
  try {
    const merchant = await prisma.merchant.findUnique({
      where: { id: order.merchantId },
      select: { email: true },
    });
    if (!merchant) return;
    await notifyNeedsReview({
      merchantEmail: merchant.email,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerName: order.shippingAddress?.name ?? "Guest",
      reason,
    });
  } catch (error) {
    console.error(`Order ${order.id}: needs review, but the email could not be prepared:`, error);
  }
}

/**
 * A payment confirmed while its order was still PENDING — the ordinary case.
 * The `where` clause is the whole guard: idempotent against a redelivered
 * webhook (`paymentStatus: "UNPAID"`), and race-safe against the expiry cron
 * claiming the same order in the same instant (`status: "PENDING"`). If that
 * race is lost, `count` is 0 and the caller re-reads and re-dispatches.
 */
async function settleFromPending(order: Order, reference: string): Promise<boolean> {
  const claimed = await prisma.order.updateMany({
    where: { id: order.id, status: "PENDING", paymentStatus: "UNPAID" },
    // paymentRef records the reference that actually paid, which may be an
    // older link than the latest one (T10). A second payment under any other
    // reference is then recognisable as a duplicate.
    data: {
      paymentStatus: "PAID",
      paidAt: new Date(),
      status: "CONFIRMED",
      reservedUntil: null,
      paymentRef: reference,
      paymentMethod: "PAYSTACK",
    },
  });

  if (claimed.count > 0) await announcePaid(order);

  return claimed.count > 0;
}

/**
 * A payment confirmed *after* its order had already expired — the reservation
 * lapsed and the cron already put the stock back, but the customer's payment
 * still went through moments too late to catch it.
 *
 * Recovers automatically where it safely can: attempts to re-reserve the same
 * stock through the exact oversell-safe path a normal checkout uses. If that
 * stock is still there — the common case, since most late webhooks are only
 * a few minutes behind — the order completes exactly as if it had never
 * expired. If the stock is gone (sold to someone else in the interim), the
 * payment is recorded (`paymentStatus: PAID`) but `status` is deliberately
 * left at `EXPIRED` rather than advanced — the money must never be lost track
 * of, but the order must not silently claim stock that does not exist. That
 * state is surfaced dashboard-side by task 10.8's "Needs review" view, and
 * here by notifyNeedsReview — an operator should not have to be staring at
 * the dashboard to find out a payment needs attention.
 */
async function settleFromExpired(order: Order, reference: string): Promise<void> {
  const lineItems = order.lineItems.map((item) => ({
    productId: item.productId,
    variantId: item.variantId,
    quantity: item.quantity,
  }));

  try {
    await reserveStock(order.merchantId, lineItems);
  } catch (error) {
    if (!(error instanceof OversellError)) throw error;

    console.error(
      `Order ${order.id}: payment confirmed after its reservation expired, ` +
        `and the stock is no longer available (${error.message}). Payment is ` +
        `recorded; the order needs manual review to fulfil or refund.`
    );
    const recorded = await prisma.order.updateMany({
      where: { id: order.id, paymentStatus: "UNPAID" },
      // status intentionally stays EXPIRED
      data: {
        paymentStatus: "PAID",
        paidAt: new Date(),
        paymentRef: reference,
        paymentMethod: "PAYSTACK",
      },
    });

    if (recorded.count > 0) await askForReview(order, { kind: "sold-out" });
    return;
  }

  const claimed = await prisma.order.updateMany({
    where: { id: order.id, status: "EXPIRED", paymentStatus: "UNPAID" },
    data: {
      status: "CONFIRMED",
      paymentStatus: "PAID",
      paidAt: new Date(),
      reservedUntil: null,
      stockReserved: true,
      paymentRef: reference,
      paymentMethod: "PAYSTACK",
    },
  });

  if (claimed.count === 0) {
    // Something else changed the order between the reservation above and this
    // write (another delivery of the same webhook racing this one). The
    // reservation this call just made has no order to attach to any more —
    // release it rather than leak a hold nobody will ever clear.
    await restoreStock(order.merchantId, lineItems).catch((rollbackError: unknown) => {
      console.error(`Order ${order.id}: failed to release a stray late-payment reservation:`, rollbackError);
    });
    return;
  }

  await announcePaid(order);
}

/**
 * Marks an order paid, once, from whatever state it is actually in.
 *
 * Always re-reads the order's current status rather than trusting a value the
 * caller might be holding stale — the whole point of this function is to
 * handle the case where that status changed underneath the payment.
 */
async function findOrderForReference(reference: string): Promise<Order | null> {
  const byRef = await prisma.order.findFirst({ where: { paymentRef: reference } });
  if (byRef) return byRef;

  // T10: a payment on an older link, after "Pay now" issued a newer one and
  // overwrote paymentRef. The signature is already verified, so the order id
  // in our own reference format can be trusted.
  const match = STOREFRONT_REFERENCE.exec(reference);
  if (!match) return null;
  return prisma.order.findFirst({ where: { id: match[1], source: "STOREFRONT" } });
}

async function confirmPaidOrder(reference: string, amountPesewas?: number | string) {
  const order = await findOrderForReference(reference);
  if (!order) {
    console.error(`Paystack webhook: no order for reference ${reference}`);
    return;
  }

  if (order.paymentStatus !== "UNPAID") {
    // The same reference again is just a redelivered webhook.
    if (order.paymentRef === reference) return;

    // A different reference paying an order that's already paid: the buyer
    // paid two links, or paid online after the merchant marked it paid by
    // hand (markOrderPaid clears paymentRef for exactly this). Real money
    // arrived twice, so it must not be dropped silently.
    console.error(
      `Order ${order.id}: duplicate payment — reference ${reference} arrived ` +
        `but the order is already ${order.paymentStatus} (paymentRef ${order.paymentRef}).`
    );
    await askForReview(order, { kind: "paid-twice", reference });
    return;
  }

  if (amountPesewas !== undefined) {
    const expected = Math.round(order.total * 100);
    // Number() rather than a strict ===: verified live that a genuine Paystack
    // webhook delivery can carry `amount` as a numeric string even though the
    // transaction-verify REST API returns the same field as a number for the
    // identical transaction — a real production bug found via the pre-deploy
    // smoke test, not a hypothetical. A strict number comparison silently
    // treated every real payment as a mismatch and never confirmed the order.
    const actual = Number(amountPesewas);
    if (expected !== actual) {
      // Flag for a human rather than confirm a payment for the wrong amount.
      console.error(
        `Paystack webhook: amount mismatch for order ${order.id}. ` +
          `Expected ${expected}, got ${amountPesewas} (typeof ${typeof amountPesewas}).`
      );
      return;
    }
  }

  if (order.status === "PENDING") {
    if (await settleFromPending(order, reference)) return;

    // Lost a race with the expiry cron between the read above and the write —
    // re-check what the order actually is now rather than give up.
    const refreshed = await prisma.order.findUnique({ where: { id: order.id } });
    if (!refreshed || refreshed.paymentStatus !== "UNPAID") return;
    return confirmPaidOrder(reference, amountPesewas); // one re-dispatch, on fresh state
  }

  if (order.status === "EXPIRED") {
    return settleFromExpired(order, reference);
  }

  // CANCELLED, or any other status reached with paymentStatus still UNPAID —
  // should not happen under current business logic, but the payment still
  // arrived and must not be lost track of. Flag without touching status or
  // stock: a cancelled order was a deliberate merchant decision, not a lapsed
  // reservation, so auto-reserving behind them would be wrong.
  console.error(
    `Order ${order.id}: payment confirmed while status was ${order.status}. ` +
      `Flagging paymentStatus only — needs manual review.`
  );
  const recorded = await prisma.order.updateMany({
    where: { id: order.id, paymentStatus: "UNPAID" },
    data: {
      paymentStatus: "PAID",
      paidAt: new Date(),
      paymentRef: reference,
      paymentMethod: "PAYSTACK",
    },
  });

  if (recorded.count > 0) {
    await askForReview(order, {
      kind: order.status === "CANCELLED" ? "cancelled" : "unexpected",
    });
  }
}

// ---------------------------------------------------------------------------
// Subscriptions (D-18)
// ---------------------------------------------------------------------------

/**
 * A subscription payment, not a storefront order: branched on *before*
 * `confirmPaidOrder`, so it never touches orders, and storefront payments
 * never reach this. Identified by metadata, with the reference prefix as a
 * fallback in case metadata ever arrives unparseable.
 */
function isSubscriptionEvent(data: NonNullable<PaystackEvent["data"]>): boolean {
  return (
    metadataOf(data.metadata).type === "subscription" ||
    (data.reference?.startsWith(SUBSCRIPTION_REFERENCE_PREFIX) ?? false)
  );
}

export async function POST(request: Request) {
  // Logged before any validation, deliberately — this is the one line that
  // answers "did Paystack actually hit this URL at all" from Vercel's
  // function logs, independent of whether the request goes on to pass
  // signature verification. Added 2026-08-16 after the pre-deploy smoke test
  // found dev.primecart.app had no webhook URL registered with Paystack at
  // all: every payment succeeded on Paystack's side and nothing ever arrived
  // here, which looked identical to "the code is broken" from the dashboard
  // until it was diagnosed. This line is what would have shown that
  // immediately — no request row, at any log level, means "not registered
  // or not reaching this host," not "reached and failed."
  console.log(`Paystack webhook: request received at ${new Date().toISOString()}`);

  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) {
    console.error("PAYSTACK_SECRET_KEY is not set — webhook cannot be verified.");
    return NextResponse.json({ error: "Not configured" }, { status: 500 });
  }

  const signature = request.headers.get("x-paystack-signature");
  if (!signature) {
    console.error("Paystack webhook: request had no x-paystack-signature header — rejecting.");
    return NextResponse.json({ error: "Missing signature" }, { status: 401 });
  }

  const rawBody = await request.text();
  if (!verifySignature(rawBody, signature, secret)) {
    console.error("Paystack webhook: signature did not verify — rejecting.");
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let event: PaystackEvent;
  try {
    event = JSON.parse(rawBody);
  } catch {
    console.error("Paystack webhook: signature verified but body is not valid JSON — rejecting.");
    return NextResponse.json({ error: "Malformed payload" }, { status: 400 });
  }

  console.log(
    `Paystack webhook: verified event "${event.event}"` +
      (event.data?.reference ? `, reference ${event.data.reference}` : "")
  );

  if (event.event === "charge.success" && event.data?.reference) {
    if (isSubscriptionEvent(event.data)) {
      // Re-verified server-side against Paystack, idempotent on the
      // reference. A mismatch is logged and acknowledged (200), so the
      // billing page's return path and "Check payment" are the second chance
      // for anything this doesn't apply. A thrown error (e.g. the database
      // is down) returns 500, which earns a Paystack retry.
      const outcome = await verifyAndApplySubscriptionPayment(event.data.reference);
      console.log(`Paystack webhook: subscription ${event.data.reference} -> ${outcome}`);
    } else {
      await confirmPaidOrder(event.data.reference, event.data.amount);
    }
  }

  // Every other event is acknowledged without action — nothing else needs a
  // reaction, and a non-2xx here just earns a Paystack retry.
  return NextResponse.json({ received: true });
}
