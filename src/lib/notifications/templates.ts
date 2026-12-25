import type { BillingReminderKind } from "../billing/reminder-due.ts";
import { INTERVALS, type BillingInterval } from "../billing/plans.ts";
import { GRACE_DAYS, OFFLINE_DAYS } from "../billing/status.ts";
import { getDashboardOrigin } from "../domain.ts";
import {
  formatDeadline,
  formatGhs,
  formatLongDate,
  formatRelativeDate,
  formatShortDate,
} from "../format.ts";
import { deliveryFeeUnagreed } from "../orders/delivery.ts";
import { waMeLink } from "../phone.ts";
import {
  button,
  buyerFrame,
  list,
  merchantFrame,
  orderBlock,
  text,
  type Block,
  type EmailContent,
  type EmailOrder,
  type EmailShop,
} from "./frame.ts";

/**
 * Every email PrimeCart sends, as subject, HTML and plain text. No sending and
 * no database here: events.ts does that. See them all with
 * `npm run email:preview`.
 *
 * Written for a busy seller on a phone: what happened, then what to do.
 */

const orderPage = (orderId: string) => `${getDashboardOrigin()}/dashboard/orders/${orderId}`;

function buyerName(order: EmailOrder): string {
  return order.shippingAddress?.name || "Guest";
}

// ---------------------------------------------------------------------------
// Orders, to the merchant
// ---------------------------------------------------------------------------

/** The merchant's opening WhatsApp message to a buyer. Shared with the dashboard. */
export function newOrderWhatsappMessage(params: {
  customerName: string;
  orderNumber: string;
  storeName: string | null;
  total: number;
  /** The total leaves out a delivery fee still to be agreed. */
  deliveryToAgree?: boolean;
}): string {
  const from = params.storeName ? ` from ${params.storeName}` : "";
  return `Hi ${params.customerName}, thanks for your order ${params.orderNumber}${from} (${formatGhs(params.total)}${params.deliveryToAgree ? " plus delivery" : ""}). I'm confirming it now. How would you like to pay?`;
}

export function newOrderEmail(params: {
  order: EmailOrder;
  shopName: string;
  paid: boolean;
}): EmailContent {
  const { order, shopName, paid } = params;
  const name = buyerName(order);
  const phone = order.shippingAddress?.phone || null;
  const unagreed = deliveryFeeUnagreed(order);
  const amount = `${formatGhs(order.total)}${unagreed ? " plus delivery" : ""}`;
  const viewUrl = orderPage(order.id);

  const blocks: Block[] = [
    text({ bold: name }, " placed order ", { bold: order.orderNumber }, paid ? " and paid online." : "."),
    orderBlock(order),
  ];

  if (paid) {
    blocks.push(button("View order", viewUrl));
    if (phone) {
      const message = `Hi ${name}, thanks for your order ${order.orderNumber} from ${shopName}. I've received your payment and I'm getting it ready.`;
      blocks.push(
        text(`${name}’s WhatsApp number is ${phone}. `, {
          link: "Message them on WhatsApp",
          href: waMeLink(phone, message),
        })
      );
    }
    if (unagreed) blocks.push(text("The delivery fee isn’t included. Agree it with them on WhatsApp."));
  } else {
    blocks.push(
      text(
        phone ? `Message ${name} on WhatsApp at ` : `Contact ${name}`,
        ...(phone ? [{ bold: phone }] : []),
        ` to confirm the order and arrange payment${unagreed ? " and the delivery fee" : ""}. The items stay on sale until you confirm the order or mark it paid.`
      )
    );
    if (phone) {
      const message = newOrderWhatsappMessage({
        customerName: name,
        orderNumber: order.orderNumber,
        storeName: shopName,
        total: order.total,
        deliveryToAgree: unagreed,
      });
      blocks.push(button("Message on WhatsApp", waMeLink(phone, message)));
      blocks.push(text({ link: "View order", href: viewUrl }));
    } else {
      blocks.push(button("View order", viewUrl));
    }
  }

  return merchantFrame({
    subject: `New order from ${name}: ${amount}, ${paid ? "paid" : "not paid yet"}`,
    preview: `Order ${order.orderNumber}. ${itemSummary(order)}`,
    heading: paid ? "You have a new paid order" : "You have a new order",
    blocks,
  });
}

/** "2 × Custom Tee, 1 × Plain Tee" for the inbox preview line. */
function itemSummary(order: EmailOrder): string {
  const shown = order.lineItems.slice(0, 3).map((item) => `${item.quantity} × ${item.productName}`);
  const more = order.lineItems.length - shown.length;
  return `${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
}

/** Why money arrived for an order that couldn't simply be confirmed. */
export type ReviewReason =
  /** Paid after the hold ended, and the stock has gone. */
  | { kind: "sold-out" }
  /** A second payment, under a different Paystack reference. */
  | { kind: "paid-twice"; reference: string }
  | { kind: "cancelled" }
  /** Any other status. Shouldn't happen, but money must never go unnoticed. */
  | { kind: "unexpected" };

export function needsReviewEmail(params: {
  orderId: string;
  orderNumber: string;
  customerName: string;
  reason: ReviewReason;
}): EmailContent {
  const { orderNumber, customerName: name, reason } = params;
  const order = { bold: orderNumber };

  const body: Record<ReviewReason["kind"], () => Block[]> = {
    "sold-out": () => [
      text(
        `${name} paid for order `,
        order,
        `, but the payment came in late and the items have since sold out. Send the items if you still have them, or refund ${name}.`
      ),
    ],
    "paid-twice": () => [
      text("Order ", order, " has been paid twice. Check your payouts and refund the extra payment."),
      text(`Paystack reference for the extra payment: ${"reference" in reason ? reason.reference : ""}`),
    ],
    cancelled: () => [
      text(
        `${name} paid for order `,
        order,
        ` after it was cancelled. Send the items if you still have them, or refund ${name}.`
      ),
    ],
    unexpected: () => [
      text(
        `${name} paid for order `,
        order,
        ", but we couldn’t confirm the order automatically. Check it before you send anything."
      ),
    ],
  };

  return merchantFrame({
    subject: `Check a payment for order ${orderNumber}`,
    preview:
      reason.kind === "paid-twice"
        ? "This order has been paid twice."
        : `${name} paid, but the order needs you to check it.`,
    heading: "A payment needs your attention",
    blocks: [...body[reason.kind](), button("Open order", orderPage(params.orderId))],
  });
}

/** ProductVariant.lowStockThreshold's default in prisma/schema.prisma. */
const DEFAULT_LOW_STOCK = 5;

export function lowStockEmail(params: {
  productId: string;
  productName: string;
  variantName: string;
  stock: number;
  lowStockThreshold: number;
}): EmailContent {
  const item = `${params.productName} (${params.variantName})`;
  const soldOut = params.stock <= 0;
  const headline = soldOut ? "Sold out" : `Only ${params.stock} left`;
  const why =
    params.lowStockThreshold === DEFAULT_LOW_STOCK
      ? `We alert you when it reaches ${DEFAULT_LOW_STOCK}.`
      : `You asked us to tell you when it reaches ${params.lowStockThreshold}.`;

  return merchantFrame({
    subject: `${headline}: ${item}`,
    preview: soldOut ? "Buyers can’t order it until you add stock." : why,
    heading: headline,
    blocks: [
      soldOut
        ? text({ bold: item }, " has sold out. Buyers can’t order it until you add stock.")
        : text("You have ", { bold: `${params.stock} left` }, " of ", { bold: item }, `. ${why}`),
      button("Update stock", `${getDashboardOrigin()}/dashboard/products/${params.productId}`),
    ],
  });
}

// ---------------------------------------------------------------------------
// Orders, to the buyer
// ---------------------------------------------------------------------------

/** Nobody reads replies, and the merchant's own email address is private. */
function contactLine(shop: EmailShop, orderNumber: string): Block {
  return shop.whatsapp
    ? text("Please don’t reply to this email. ", {
        link: `Message ${shop.name} on WhatsApp`,
        href: waMeLink(shop.whatsapp, `Hi ${shop.name}, I have a question about my order ${orderNumber}.`),
      })
    : text("Please don’t reply to this email.");
}

/** A checkout-off order: nothing else would give the buyer their link back. */
export function orderReceivedEmail(params: {
  order: EmailOrder;
  shop: EmailShop;
  orderUrl: string;
}): EmailContent {
  const { order, shop, orderUrl } = params;
  return buyerFrame(
    {
      subject: `${shop.name} received your order ${order.orderNumber}`,
      preview: "You haven’t been charged. The shop will message you on WhatsApp.",
      heading: "We’ve received your order",
      blocks: [
        text(
          `${shop.name} will message you on WhatsApp to confirm order `,
          { bold: order.orderNumber },
          ` and arrange payment${deliveryFeeUnagreed(order) ? " and the delivery fee" : ""}. You haven’t been charged.`
        ),
        orderBlock(order),
        button("View your order", orderUrl),
        contactLine(shop, order.orderNumber),
      ],
    },
    shop
  );
}

/** T10: the one reminder for a checkout-on order that hasn't been paid. */
export function paymentReminderEmail(params: {
  order: EmailOrder;
  shop: EmailShop;
  orderUrl: string;
  reservedUntil: Date;
}): EmailContent {
  const { order, shop, orderUrl } = params;
  const until = formatDeadline(params.reservedUntil);
  return buyerFrame(
    {
      subject: `Your order from ${shop.name} is waiting for payment`,
      preview: `We’re holding your items until ${until}.`,
      heading: "Your order is waiting for payment",
      blocks: [
        text(
          "We’re holding order ",
          { bold: order.orderNumber },
          " for you until ",
          { bold: until },
          ". After that, the items go back on sale."
        ),
        orderBlock(order),
        button("Pay now", orderUrl),
        contactLine(shop, order.orderNumber),
      ],
    },
    shop
  );
}

export function paymentReceivedEmail(params: {
  order: EmailOrder;
  shop: EmailShop;
  receiptUrl: string;
}): EmailContent {
  const { order, shop, receiptUrl } = params;
  return buyerFrame(
    {
      subject: `${shop.name} received your payment for order ${order.orderNumber}`,
      preview: `${formatGhs(order.total)} paid. Your receipt is inside.`,
      heading: "Thank you, we’ve received your payment",
      blocks: [
        text(
          "You paid ",
          { bold: formatGhs(order.total) },
          " for order ",
          { bold: order.orderNumber },
          ` from ${shop.name}.${deliveryFeeUnagreed(order) ? " The delivery fee isn’t included." : ""}`
        ),
        orderBlock(order),
        button("View receipt", receiptUrl),
        contactLine(shop, order.orderNumber),
      ],
    },
    shop
  );
}

// ---------------------------------------------------------------------------
// The merchant's plan
// ---------------------------------------------------------------------------

const PERIOD: Record<BillingInterval, string> = {
  MONTHLY: "a month",
  QUARTERLY: "for 3 months",
  YEARLY: "for a year",
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function billingReminderEmail(params: {
  kind: BillingReminderKind;
  /** When the trial or plan ends, or ended. */
  date: Date;
  daysLeft: number;
  /** For "expired" and "closing-1": it was the trial that ended, not a plan. */
  trial: boolean;
  /** What this merchant would pay, any founding discount included. */
  price: { interval: BillingInterval; pesewas: number };
}): EmailContent {
  const { kind, date } = params;
  const url = `${getDashboardOrigin()}/dashboard/billing`;
  const when = { bold: formatLongDate(date) };
  const days = `${params.daysLeft} ${params.daysLeft === 1 ? "day" : "days"}`;
  const closes = formatShortDate(new Date(date.getTime() + GRACE_DAYS * DAY_MS));
  const goesOff = formatShortDate(new Date(date.getTime() + OFFLINE_DAYS * DAY_MS));

  const cost = `${formatGhs(params.price.pesewas / 100)} ${PERIOD[params.price.interval]}`;
  const planCost = text("Plans start at ", { bold: cost }, ".");
  const renewCost = text("Renewing costs ", { bold: cost }, ".");
  const [lapsedCost, lapsedCta] = params.trial
    ? [planCost, "Choose a plan"]
    : [renewCost, "Renew"];
  const plan = params.trial ? "free trial" : "plan";

  const copy: Record<BillingReminderKind, () => { subject: string; preview: string; heading: string; body: Block[]; cta: string }> = {
    "trial-3": () => ({
      subject: `Your PrimeCart trial ends in ${days}`,
      preview: `Plans start at ${cost}.`,
      heading: `Your free trial ends in ${days}`,
      body: [
        text("Your trial ends on ", when, ". Choose a plan to keep managing your shop."),
        planCost,
        text("If you pay now, your paid time starts when the trial ends, so you don’t lose any days."),
      ],
      cta: "Choose a plan",
    }),
    "trial-1": () => ({
      subject: "Your PrimeCart trial ends tomorrow",
      preview: `Plans start at ${cost}.`,
      heading: "Your free trial ends tomorrow",
      body: [
        text(
          "Your trial ends on ",
          when,
          `. After that your shop keeps taking orders for ${GRACE_DAYS} more days, but you’ll need a plan to change products and settings.`
        ),
        planCost,
      ],
      cta: "Choose a plan",
    }),
    "renew-7": () => ({
      subject: `Your PrimeCart plan ends in ${days}`,
      preview: `Renewing costs ${cost}.`,
      heading: `Your plan ends in ${days}`,
      body: [
        text("Your paid time runs until ", when, ". Renew any time: the new time is added after your current plan ends."),
        renewCost,
      ],
      cta: "Renew",
    }),
    "renew-1": () => ({
      subject: "Your PrimeCart plan ends tomorrow",
      preview: `Renewing costs ${cost}.`,
      heading: "Your plan ends tomorrow",
      body: [
        text(
          "Your paid time ends on ",
          when,
          `. Renew now to keep managing your shop without a break. If you don’t, it stops taking new orders ${GRACE_DAYS} days later.`
        ),
        renewCost,
      ],
      cta: "Renew",
    }),
    expired: () => ({
      subject: `Your PrimeCart ${params.trial ? "trial" : "plan"} has ended`,
      preview: `Your shop stops taking new orders on ${closes}.`,
      heading: `Your ${plan} has ended`,
      body: [
        text(`Your ${plan} ended on ${formatShortDate(date)}. Your shop is still open, but not for long.`),
        list(
          [{ bold: closes }, ": your shop stops taking new orders"],
          [{ bold: goesOff }, ": your shop page goes offline"]
        ),
        text("You can still handle existing orders."),
        lapsedCost,
      ],
      cta: lapsedCta,
    }),
    "closing-1": () => ({
      subject: "Your shop stops taking orders soon",
      preview: `${params.trial ? "Choose a plan" : "Renew"} to keep it open.`,
      heading: "Your shop stops taking orders soon",
      body: [
        text(`Your ${plan} ended on ${formatShortDate(date)}. ${params.trial ? "Choose a plan" : "Renew"} now to keep your shop open.`),
        list(
          [{ bold: closes }, ": your shop stops taking new orders"],
          [{ bold: goesOff }, ": your shop page goes offline"]
        ),
        text("You can still handle existing orders."),
        lapsedCost,
      ],
      cta: lapsedCta,
    }),
  };

  const message = copy[kind]();
  return merchantFrame({
    subject: message.subject,
    preview: message.preview,
    heading: message.heading,
    blocks: [...message.body, button(message.cta, url)],
  });
}

export function subscriptionReceivedEmail(params: {
  amount: number;
  interval: BillingInterval;
  periodEnd: Date;
}): EmailContent {
  const until = formatLongDate(params.periodEnd);
  return merchantFrame({
    subject: `Payment received: ${formatGhs(params.amount)} for PrimeCart`,
    preview: `Your plan now runs until ${until}.`,
    heading: "We’ve received your payment",
    blocks: [
      text(
        "Thank you. You paid ",
        { bold: formatGhs(params.amount) },
        ` for the ${INTERVALS[params.interval].label.toLowerCase()} plan.`
      ),
      text("Your plan now runs until ", { bold: until }, "."),
      button("View billing", `${getDashboardOrigin()}/dashboard/billing`),
    ],
  });
}

export function welcomeEmail(params: { shopName: string; shopUrl: string }): EmailContent {
  return merchantFrame({
    subject: `${params.shopName} is open on PrimeCart`,
    preview: "Add your first product so people can start ordering.",
    heading: "Welcome to PrimeCart",
    blocks: [
      text({ bold: params.shopName }, " is open. This is your shop link: ", {
        link: params.shopUrl.replace(/^https?:\/\//, ""),
        href: params.shopUrl,
      }),
      text("Add your first product, then share the link on WhatsApp and social media."),
      button("Add your first product", `${getDashboardOrigin()}/dashboard/products/new`),
    ],
  });
}

// ---------------------------------------------------------------------------
// To the owner
// ---------------------------------------------------------------------------

/** Money arrived for a subscription and the merchant got no time for it. */
export function subscriptionReviewEmail(params: {
  reference: string;
  reason: string;
  merchant: { name: string; email: string } | null;
}): EmailContent {
  return merchantFrame({
    subject: `Check a subscription payment: ${params.merchant?.name ?? params.reference}`,
    preview: params.reason,
    heading: "A subscription payment needs checking",
    blocks: [
      text("A merchant paid, but their plan was not extended. Check the payment in Paystack, then fix it by hand."),
      list(
        ...(params.merchant ? [[{ bold: "Shop: " }, `${params.merchant.name}, ${params.merchant.email}`]] : []),
        [{ bold: "Reference: " }, params.reference],
        [{ bold: "Reason: " }, params.reason]
      ),
    ],
  });
}

/** D-17: a list to follow up on, never an action. */
export function dormantShopsEmail(
  merchants: { businessName: string; subdomain: string; email: string; lastPaidOrderAt: Date | null }[]
): EmailContent {
  return merchantFrame({
    subject: `${merchants.length} dormant ${merchants.length === 1 ? "shop" : "shops"} this week`,
    preview: "Shops with no sales in 30+ days.",
    heading: "Shops with no sales in 30+ days",
    blocks: [
      text("Worth a check-in. These merchants may be stuck."),
      list(
        ...merchants.map((merchant) => [
          { bold: merchant.businessName },
          ` (${merchant.subdomain}): ${
            merchant.lastPaidOrderAt
              ? `last sale ${formatRelativeDate(merchant.lastPaidOrderAt)}`
              : "never sold anything"
          }, ${merchant.email}`,
        ])
      ),
    ],
  });
}
