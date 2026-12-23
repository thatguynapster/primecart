import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { isShopOffline } from "@/lib/billing/state";
import { formatGhs, formatLongDate, isPast } from "@/lib/format";
import { getMerchantBySubdomain } from "@/lib/merchant/lookup";
import {
  deliveryAmountText,
  deliveryFeeUnagreed,
  deliveryLine,
} from "@/lib/orders/delivery";
import {
  PAYMENT_METHOD_LABELS,
  documentKind,
  documentUnitPrice,
  showPaymentDetails,
} from "@/lib/orders/document";
import { waMeLink } from "@/lib/phone";
import { isObjectId } from "@/lib/db/object-id";
import { prisma } from "@/lib/prisma";
import { PrintButton } from "./print-button";

export const metadata = {
  title: "Invoice or receipt",
  robots: { index: false, follow: false },
};

/**
 * An order's invoice, which becomes its receipt once it's paid. The merchant
 * and the buyer open the same link, with the same access as the order page:
 * anyone who has it. So it never shows cost price, profit or PrimeCart's fee.
 *
 * Not a tax invoice: VAT-registered merchants issue theirs through GRA.
 */
export default async function OrderDocumentPage({
  params,
}: PageProps<"/store/[subdomain]/orders/[orderId]/invoice">) {
  const { subdomain, orderId } = await params;
  if (!isObjectId(orderId)) notFound();

  const merchant = await getMerchantBySubdomain(subdomain);
  if (!merchant) notFound();

  const order = await prisma.order.findFirst({
    where: { merchantId: merchant.id, id: orderId },
    include: { customer: true },
  });
  if (!order) notFound();

  const kind = documentKind(order);
  if (!kind) notFound();
  const isReceipt = kind === "RECEIPT";

  const paymentDetails = showPaymentDetails(order)
    ? await freshPaymentDetails(merchant.id)
    : null;
  // The same conditions the order page needs to offer its Pay now button.
  const canPayOnline =
    !isReceipt &&
    order.paymentMethod === "PAYSTACK" &&
    order.status === "PENDING" &&
    order.stockReserved === true &&
    order.reservedUntil != null &&
    !isPast(order.reservedUntil);

  // Manual orders may have a customer but no address.
  const shipping = order.shippingAddress;
  const buyerName = shipping?.name ?? order.customer?.name ?? "Guest";
  const buyerPhone = shipping?.phone ?? order.customer?.phone ?? null;
  const isPickup = order.deliveryKind === "PICKUP";
  const address = shipping
    ? [shipping.address, shipping.city, shipping.region].filter(Boolean).join(", ")
    : "";

  const delivery = deliveryLine(order);
  const beforeDelivery = deliveryFeeUnagreed(order);
  // "Other" says nothing useful on a receipt.
  const paidBy =
    isReceipt && order.paymentMethod && order.paymentMethod !== "OTHER"
      ? (PAYMENT_METHOD_LABELS[order.paymentMethod] ?? null)
      : null;

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 text-[14px] sm:px-6 sm:py-12 print:max-w-none print:p-0 print:**:text-black!">
      <div className="flex items-center justify-between gap-4 print:hidden">
        <Link
          href={`/orders/${order.id}`}
          className="text-[13.5px] text-neutral-500 underline underline-offset-4 hover:text-neutral-900"
        >
          ← Order details
        </Link>
        <PrintButton />
      </div>

      <header
        className="mt-6 flex items-start justify-between gap-6 border-t-4 pt-6 print:mt-0"
        style={{ borderColor: "var(--brand)" }}
      >
        <div className="min-w-0">
          {merchant.logoUrl && (
            <Image
              src={merchant.logoUrl}
              alt=""
              width={64}
              height={64}
              // Must be there when the page is printed straight away.
              loading="eager"
              className="mb-3 size-16 rounded-lg object-contain"
            />
          )}
          <p className="text-[16px] font-semibold wrap-anywhere">
            {merchant.businessName}
          </p>
          {merchant.whatsappNumber && (
            <p className="mt-0.5 text-[13px] text-neutral-600">
              WhatsApp:{" "}
              <a href={waMeLink(merchant.whatsappNumber)}>{merchant.whatsappNumber}</a>
            </p>
          )}
        </div>
        <h1 className="shrink-0 text-2xl font-semibold tracking-tight">
          {isReceipt ? "Receipt" : "Invoice"}
        </h1>
      </header>

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)_auto] gap-6">
        <div className="min-w-0">
          <h2 className="text-[12.5px] text-neutral-500">
            {isReceipt ? "Received from" : "Billed to"}
          </h2>
          <p className="mt-1 font-medium wrap-anywhere">{buyerName}</p>
          {buyerPhone && <p className="text-neutral-600">{buyerPhone}</p>}
          {isPickup ? (
            <p className="text-neutral-600 wrap-anywhere">
              Pickup{order.deliveryNote ? `: ${order.deliveryNote}` : ""}
            </p>
          ) : (
            address && <p className="text-neutral-600 wrap-anywhere">{address}</p>
          )}
        </div>

        <dl className="space-y-1 text-right">
          <Detail label="Order" value={order.orderNumber} />
          <Detail label="Ordered" value={formatLongDate(order.createdAt)} />
          {/* Orders paid before paidAt existed have no date to show. */}
          {isReceipt && order.paidAt && (
            <Detail label="Paid" value={formatLongDate(order.paidAt)} />
          )}
          {paidBy && <Detail label="Paid by" value={paidBy} />}
        </dl>
      </div>

      <ul className="mt-8 divide-y divide-neutral-200 border-y border-neutral-300">
        {order.lineItems.map((item, index) => (
          <li
            key={index}
            className="flex items-start justify-between gap-6 py-3 break-inside-avoid print:py-2"
          >
            <div className="min-w-0">
              <p className="font-medium wrap-anywhere">{item.productName}</p>
              <p className="text-[13px] text-neutral-600 wrap-anywhere">
                {item.variantName}
              </p>
              {item.customization && (
                <p className="text-[13px] text-neutral-600 wrap-anywhere">
                  {item.customizationLabel ?? "Personalisation"}: &ldquo;
                  {item.customization}&rdquo;
                </p>
              )}
              <p className="text-[13px] text-neutral-600 tabular-nums">
                {item.quantity} × {formatGhs(documentUnitPrice(item))}
              </p>
            </div>
            <p className="shrink-0 font-medium tabular-nums">
              {formatGhs(item.subtotal)}
            </p>
          </li>
        ))}
      </ul>

      <div className="break-inside-avoid">
        <dl className="mt-4 ml-auto max-w-xs space-y-1.5">
          <Amount label="Subtotal" value={formatGhs(order.subtotal)} />
          {delivery && (
            <Amount
              label={delivery.label}
              value={deliveryAmountText(delivery.amount, formatGhs)}
            />
          )}
          <Amount
            label={beforeDelivery ? "Total before delivery" : "Total"}
            value={formatGhs(order.total)}
            strong
          />
        </dl>

        <section className="mt-8 rounded-xl border border-neutral-300 p-4">
          <p className="flex justify-between gap-6 text-[16px] font-semibold">
            <span>{isReceipt ? "Paid" : "Amount due"}</span>
            <span className="shrink-0 tabular-nums">{formatGhs(order.total)}</span>
          </p>
          {beforeDelivery && (
            <p className="mt-1 text-[13px] text-neutral-600">
              {isReceipt
                ? "The delivery fee isn\u2019t included."
                : "Plus delivery, still to be agreed."}
            </p>
          )}
          {!isReceipt &&
            (canPayOnline ? (
              <Link
                href={`/orders/${order.id}`}
                className="mt-4 inline-flex w-full items-center justify-center rounded-xl px-6 py-3 font-medium print:hidden"
                style={{ background: "var(--brand)", color: "var(--on-brand)" }}
              >
                Pay now
              </Link>
            ) : paymentDetails ? (
              <div className="mt-3">
                <h2 className="text-[12.5px] text-neutral-500">How to pay</h2>
                <p className="mt-1 whitespace-pre-line wrap-anywhere">
                  {paymentDetails}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-[13px] text-neutral-600">
                {merchant.businessName} will arrange payment with you directly.
              </p>
            ))}
        </section>
      </div>

      <footer className="mt-8 space-y-1 text-[12.5px] text-neutral-500 print:mt-4">
        {/* An offline shop's policy page isn't reachable. */}
        {merchant.returnsPolicy && !isShopOffline(merchant) && (
          <p>
            <Link href="/returns" className="underline underline-offset-4">
              Returns and refunds policy
            </Link>
          </p>
        )}
        <p>This is not a VAT invoice.</p>
        <p>Made with PrimeCart</p>
      </footer>
    </div>
  );
}

/**
 * Straight from the database: the shared shop lookup can be five minutes old,
 * and an old MoMo number sends the buyer's money to the wrong place.
 */
async function freshPaymentDetails(merchantId: string): Promise<string | null> {
  const merchant = await prisma.merchant.findUnique({
    where: { id: merchantId },
    select: { storefront: true },
  });
  return merchant?.storefront?.paymentDetails ?? null;
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="inline text-neutral-500">{label}: </dt>
      <dd className="inline font-medium whitespace-nowrap">{value}</dd>
    </div>
  );
}

function Amount({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div
      className={`flex justify-between gap-6 ${strong ? "border-t border-neutral-300 pt-2 text-[16px] font-semibold" : ""}`}
    >
      <dt className="min-w-0 wrap-anywhere">{label}</dt>
      <dd className="shrink-0 tabular-nums">{value}</dd>
    </div>
  );
}
