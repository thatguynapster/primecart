import type { DormantMerchant } from "@/lib/admin/dormancy";
import { supportEmail } from "@/lib/legal";
import type { EmailContent, EmailOrder, EmailShop } from "@/lib/notifications/frame";
import { sendEmail } from "@/lib/notifications/resend";
import * as templates from "@/lib/notifications/templates";
import { prisma } from "@/lib/prisma";

/**
 * One function per platform event, per docs/NOTIFICATIONS.md. What each email
 * says is in templates.ts; this file only sends.
 *
 * Named for the event, not a generic `notify(type, payload)` dispatcher, so
 * "did we wire up every event" can be answered by reading this file.
 *
 * Every function here swallows its own failures. A payment confirming or
 * stock reserving must never fail because Resend is unreachable: an unsent
 * email is a missed alert, not a broken order.
 */

async function send(
  event: string,
  to: string,
  build: () => EmailContent,
  sender: { fromName?: string; replyTo?: string }
): Promise<void> {
  try {
    await sendEmail({ to, ...build(), ...sender });
  } catch (error) {
    console.error(`${event} failed:`, error);
  }
}

/** From PrimeCart; a merchant who replies reaches support. */
const fromPrimeCart = () => ({ replyTo: supportEmail() });

/**
 * From the shop, at our address. No reply address: the only one we have is the
 * merchant's private sign-up email.
 */
const fromShop = (shop: EmailShop) => ({ fromName: `${shop.name} via PrimeCart` });

export function emailShop(storefront: {
  businessName: string;
  primaryColor: string | null;
  whatsappNumber: string | null;
}): EmailShop {
  return {
    name: storefront.businessName,
    color: storefront.primaryColor,
    whatsapp: storefront.whatsappNumber,
  };
}

/**
 * A new order, to the merchant. Paid: only once the webhook has confirmed the
 * payment, never at order creation, which would fire on every abandoned
 * checkout. Unpaid (D-18, checkout off): as soon as the order is placed.
 */
export function notifyNewOrder(params: {
  merchantEmail: string;
  order: EmailOrder;
  shopName: string;
  paid: boolean;
}): Promise<void> {
  return send(
    `notifyNewOrder for order ${params.order.id}`,
    params.merchantEmail,
    () => templates.newOrderEmail(params),
    fromPrimeCart()
  );
}

/** The buyer's copy of a checkout-off order. */
export function notifyBuyerOrderReceived(params: {
  buyerEmail: string;
  order: EmailOrder;
  shop: EmailShop;
  orderUrl: string;
}): Promise<void> {
  return send(
    `notifyBuyerOrderReceived for order ${params.order.id}`,
    params.buyerEmail,
    () => templates.orderReceivedEmail(params),
    fromShop(params.shop)
  );
}

/** The buyer paid online. Paystack sends its own receipt, without the items. */
export function notifyBuyerPaymentReceived(params: {
  buyerEmail: string;
  order: EmailOrder;
  shop: EmailShop;
  receiptUrl: string;
}): Promise<void> {
  return send(
    `notifyBuyerPaymentReceived for order ${params.order.id}`,
    params.buyerEmail,
    () => templates.paymentReceivedEmail(params),
    fromShop(params.shop)
  );
}

/**
 * T10: the buyer's one payment reminder. Links to the order page, which has a
 * fresh "Pay now", never to a Paystack link that may have gone stale. The
 * caller claims `Order.reminderSentAt` first, so this sends once.
 */
export function notifyPaymentReminder(params: {
  buyerEmail: string;
  order: EmailOrder;
  shop: EmailShop;
  orderUrl: string;
  reservedUntil: Date;
}): Promise<void> {
  return send(
    `notifyPaymentReminder for order ${params.order.id}`,
    params.buyerEmail,
    () => templates.paymentReminderEmail(params),
    fromShop(params.shop)
  );
}

/** Money arrived for an order that could not simply be confirmed. */
export function notifyNeedsReview(params: {
  merchantEmail: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  reason: templates.ReviewReason;
}): Promise<void> {
  return send(
    `notifyNeedsReview for order ${params.orderId}`,
    params.merchantEmail,
    () => templates.needsReviewEmail(params),
    fromPrimeCart()
  );
}

/**
 * A sale took a variant to its low-stock number. The caller (reserveStock)
 * makes sure it's once per crossing, via ProductVariant.lowStockAlertedAt.
 */
export function notifyLowStock(params: {
  merchantEmail: string;
  productId: string;
  productName: string;
  variantName: string;
  stock: number;
  lowStockThreshold: number;
}): Promise<void> {
  return send(
    `notifyLowStock for product ${params.productId}`,
    params.merchantEmail,
    () => templates.lowStockEmail(params),
    fromPrimeCart()
  );
}

/** D-18 §6. The caller (billing/reminders.ts) claims each one first. */
export function notifyBillingReminder(
  params: { merchantEmail: string } & Parameters<typeof templates.billingReminderEmail>[0]
): Promise<void> {
  return send(
    `notifyBillingReminder (${params.kind})`,
    params.merchantEmail,
    () => templates.billingReminderEmail(params),
    fromPrimeCart()
  );
}

export function notifySubscriptionReceived(
  params: { merchantEmail: string } & Parameters<typeof templates.subscriptionReceivedEmail>[0]
): Promise<void> {
  return send(
    "notifySubscriptionReceived",
    params.merchantEmail,
    () => templates.subscriptionReceivedEmail(params),
    fromPrimeCart()
  );
}

/** To the owner: a merchant paid for their plan and got no time for it. */
export async function notifySubscriptionNeedsReview(params: {
  reference: string;
  reason: string;
  merchantId: string | null;
}): Promise<void> {
  const to = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (!to) {
    console.error("ADMIN_NOTIFICATION_EMAIL is not set: nobody was told about", params.reference);
    return;
  }

  // Nice to have. The email must go even if this fails.
  const merchant = params.merchantId
    ? await prisma.merchant
        .findUnique({
          where: { id: params.merchantId },
          select: { name: true, email: true, storefront: true },
        })
        .catch(() => null)
    : null;

  return send(
    `notifySubscriptionNeedsReview for ${params.reference}`,
    to,
    () =>
      templates.subscriptionReviewEmail({
        ...params,
        merchant: merchant && {
          name: merchant.storefront?.businessName ?? merchant.name,
          email: merchant.email,
        },
      }),
    {}
  );
}

/** Once, when a shop first opens. */
export function notifyWelcome(params: {
  merchantEmail: string;
  shopName: string;
  shopUrl: string;
}): Promise<void> {
  return send(
    "notifyWelcome",
    params.merchantEmail,
    () => templates.welcomeEmail(params),
    fromPrimeCart()
  );
}

/** D-17: the weekly dormant-shop digest, to the owner, never to a merchant. */
export function notifyDormantMerchants(params: {
  adminEmail: string;
  merchants: DormantMerchant[];
}): Promise<void> {
  return send(
    "notifyDormantMerchants",
    params.adminEmail,
    () => templates.dormantShopsEmail(params.merchants),
    {}
  );
}
