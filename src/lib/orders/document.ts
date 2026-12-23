import type { OrderStatus, PaymentStatus } from "@prisma/client";

import { addGhs } from "./delivery.ts";

/**
 * An order's invoice or receipt. Pure, so the order pages, the document page
 * and the tests share one set of rules.
 *
 * One link per order: an invoice while it's unpaid, a receipt once it's paid.
 */

export type DocumentKind = "INVOICE" | "RECEIPT";

/**
 * Null means no document. That includes an expired order that was paid late:
 * it still needs the merchant's review, so the buyer gets no receipt for it.
 */
export function documentKind(order: {
  status: OrderStatus;
  paymentStatus: PaymentStatus;
}): DocumentKind | null {
  if (order.status === "CANCELLED" || order.status === "EXPIRED") return null;
  if (order.paymentStatus === "UNPAID") return "INVOICE";
  if (order.paymentStatus === "PAID") return "RECEIPT";
  return null;
}

/**
 * Whether to show the shop's own MoMo or bank details. Never on a Paystack
 * order, which has its own Pay now button: showing both invites paying twice.
 */
export function showPaymentDetails(order: {
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: string | null;
}): boolean {
  return documentKind(order) === "INVOICE" && order.paymentMethod !== "PAYSTACK";
}

/** Per unit, with any customisation surcharge, so it multiplies to the line total. */
export function documentUnitPrice(item: {
  price: number;
  customizationFee: number | null;
}): number {
  return addGhs(item.price, item.customizationFee ?? 0);
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  PAYSTACK: "Paystack (online)",
  MOMO: "MoMo",
  CASH: "Cash",
  BANK: "Bank transfer",
  OTHER: "Other",
};

export function documentWhatsappMessage(params: {
  kind: DocumentKind;
  customerName: string;
  orderNumber: string;
  storeName: string;
  url: string;
}): string {
  const order = `order ${params.orderNumber} from ${params.storeName}: ${params.url}`;
  return params.kind === "RECEIPT"
    ? `Hi ${params.customerName}, thanks for your payment. Here's your receipt for ${order}`
    : `Hi ${params.customerName}, here's your invoice for ${order}`;
}
