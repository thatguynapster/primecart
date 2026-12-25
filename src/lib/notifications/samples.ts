import type { EmailContent, EmailOrder, EmailShop } from "./frame.ts";
import * as t from "./templates.ts";

/**
 * Made-up data for every email, used by the tests and `npm run email:preview`.
 * Never imported by the app.
 */

export type Sample = { name: string; to: "merchant" | "buyer" | "owner"; email: EmailContent };

const ORDER_ID = "0123456789abcdef01234567";

type Line = { name: string; variant?: string; price: number; quantity: number; custom?: string; fee?: number };

function order(
  lines: Line[],
  delivery: { kind: string | null; name?: string; fee: number | null },
  buyer = "Ama Mensah"
): EmailOrder {
  const lineItems = lines.map((line) => ({
    productName: line.name,
    variantName: line.variant ?? "Standard",
    quantity: line.quantity,
    price: line.price,
    subtotal: (line.price + (line.fee ?? 0)) * line.quantity,
    customization: line.custom ?? null,
    customizationLabel: line.custom ? "Name to print" : null,
    customizationFee: line.fee ?? null,
    // On real orders, and must never reach an email: the tests look for these.
    costPrice: 7654.32,
  }));
  const subtotal = lineItems.reduce((sum, item) => sum + item.subtotal, 0);
  const sample = {
    id: ORDER_ID,
    orderNumber: "PC-261228-7B50",
    subtotal,
    total: subtotal + (delivery.fee ?? 0),
    deliveryKind: delivery.kind,
    deliveryName: delivery.name ?? null,
    deliveryFee: delivery.fee,
    shippingAddress: { name: buyer, phone: "+233244000000" },
    lineItems,
    platformFee: 6543.21,
  };
  return sample;
}

const TEES: Line[] = [
  { name: "Custom Tee", variant: "Black / L", price: 110, fee: 10, quantity: 2, custom: "KOJO 10" },
  { name: "Plain Tee", variant: "White / M", price: 90, quantity: 1 },
];
const TEN_ITEMS: Line[] = Array.from({ length: 10 }, (_, i) => ({
  name: i === 3 ? "Extra long product name that keeps going so we can see how it wraps on a small phone" : `Phone case ${i + 1}`,
  variant: "Clear",
  price: 45.5,
  quantity: i + 1,
}));

/** Every kind of delivery an order can have. */
export const ORDERS: Record<string, EmailOrder> = {
  "delivery fee": order(TEES, { kind: "AREA", name: "Accra", fee: 30 }),
  "free delivery": order(TEES, { kind: "AREA", name: "Osu", fee: 0 }),
  pickup: order(TEES, { kind: "PICKUP", name: "Pickup", fee: 0 }),
  "delivery not agreed": order(TEES, { kind: "QUOTE", name: "Delivery fee agreed on WhatsApp", fee: null }),
  "no delivery choice": order(TEES, { kind: null, fee: null }),
  "10 items": order(TEN_ITEMS, { kind: "AREA", name: "Kumasi", fee: 60 }),
  "hostile names": order(
    [{ name: "<script>alert(1)</script>", variant: "\"><b>x</b>", price: 50, quantity: 1, custom: "<img src=x>" }],
    { kind: "AREA", name: "<i>Tema</i>", fee: 20 },
    "Ama\r\nBcc: x@example.com <script>"
  ),
};

const SHOP: EmailShop = { name: "Aura & Stone", color: "#7c3aed", whatsapp: "+233244000000" };
const PALE_SHOP: EmailShop = {
  name: "Nana Adwoa’s Handmade Beads, Bags and Accessories Enterprise, Makola Market Branch",
  color: "#fde68a",
  whatsapp: null,
};
const HOSTILE_SHOP: EmailShop = { name: "<script>alert(2)</script>", color: "red;}", whatsapp: "+233244000000" };

const ORDER_URL = `https://demo.primecart.app/orders/${ORDER_ID}`;
const LAPSED = new Date("2026-12-25T09:00:00Z");

function shopFor(name: string): EmailShop {
  if (name === "10 items") return PALE_SHOP;
  return name === "hostile names" ? HOSTILE_SHOP : SHOP;
}

/** The emails that list an order, for one order. */
export function orderSamples(name: string): Sample[] {
  const o = ORDERS[name];
  const shop = shopFor(name);
  return [
    { name: `New order, not paid (${name})`, to: "merchant", email: t.newOrderEmail({ order: o, shopName: shop.name, paid: false }) },
    { name: `New order, paid (${name})`, to: "merchant", email: t.newOrderEmail({ order: o, shopName: shop.name, paid: true }) },
    { name: `Order received (${name})`, to: "buyer", email: t.orderReceivedEmail({ order: o, shop, orderUrl: ORDER_URL }) },
    {
      name: `Payment reminder (${name})`,
      to: "buyer",
      email: t.paymentReminderEmail({ order: o, shop, orderUrl: ORDER_URL, reservedUntil: new Date("2026-12-29T14:05:00Z") }),
    },
    { name: `Payment received (${name})`, to: "buyer", email: t.paymentReceivedEmail({ order: o, shop, receiptUrl: `${ORDER_URL}/invoice` }) },
  ];
}

const review = (name: string, reason: t.ReviewReason): Sample => ({
  name: `Payment needs review: ${name}`,
  to: "merchant",
  email: t.needsReviewEmail({ orderId: ORDER_ID, orderNumber: "PC-261228-7B50", customerName: "Ama Mensah", reason }),
});

const lowStock = (stock: number, lowStockThreshold: number): Sample => ({
  name: `Low stock: ${stock} left, alert at ${lowStockThreshold}`,
  to: "merchant",
  email: t.lowStockEmail({ productId: ORDER_ID, productName: "Custom Tee", variantName: "Black / L", stock, lowStockThreshold }),
});

const billing = (
  name: string,
  kind: Parameters<typeof t.billingReminderEmail>[0]["kind"],
  daysLeft: number,
  price: Parameters<typeof t.billingReminderEmail>[0]["price"],
  trial = false
): Sample => ({
  name,
  to: "merchant",
  email: t.billingReminderEmail({ kind, daysLeft, price, trial, date: LAPSED }),
});

const MONTHLY = { interval: "MONTHLY", pesewas: 8900 } as const;
const FOUNDING = { interval: "MONTHLY", pesewas: 4450 } as const;
const QUARTERLY = { interval: "QUARTERLY", pesewas: 26700 } as const;

/** The emails that don't list an order. */
export const OTHER_SAMPLES: Sample[] = [
  review("sold out", { kind: "sold-out" }),
  review("paid twice", { kind: "paid-twice", reference: `PCART-${ORDER_ID}-2` }),
  review("cancelled", { kind: "cancelled" }),
  review("unexpected", { kind: "unexpected" }),
  lowStock(3, 5),
  lowStock(1, 2),
  lowStock(0, 5),
  billing("Trial ends in 3 days", "trial-3", 3, MONTHLY, true),
  billing("Trial ends tomorrow, founding price", "trial-1", 1, FOUNDING, true),
  billing("Plan ends in 7 days", "renew-7", 7, QUARTERLY),
  billing("Plan ends tomorrow", "renew-1", 1, { interval: "YEARLY", pesewas: 89000 }),
  billing("Plan ended", "expired", 0, MONTHLY),
  billing("Trial ended", "expired", 0, MONTHLY, true),
  billing("Shop closing soon", "closing-1", 0, MONTHLY),
  {
    name: "Subscription payment received",
    to: "merchant",
    email: t.subscriptionReceivedEmail({ amount: 267, interval: "QUARTERLY", periodEnd: new Date("2027-03-25T09:00:00Z") }),
  },
  { name: "Welcome", to: "merchant", email: t.welcomeEmail({ shopName: SHOP.name, shopUrl: "https://aurastone.primecart.app" }) },
  {
    name: "Subscription payment needs checking",
    to: "owner",
    email: t.subscriptionReviewEmail({
      reference: `PCSUB-${ORDER_ID}-1766650000000`,
      reason: "paid 8900 but quoted 26700",
      merchant: { name: SHOP.name, email: "merchant@example.com" },
    }),
  },
  {
    name: "Dormant shops",
    to: "owner",
    email: t.dormantShopsEmail([
      { businessName: "Aura & Stone", subdomain: "aurastone", email: "merchant@example.com", lastPaidOrderAt: null },
    ]),
  },
];

export function allSamples(): Sample[] {
  return [...Object.keys(ORDERS).flatMap(orderSamples), ...OTHER_SAMPLES];
}
