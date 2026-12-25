import { onBrandColor, safeBrandColor } from "../storefront/brand.ts";
import { getSiteOrigin } from "../domain.ts";
import { formatGhs } from "../format.ts";
import {
  deliveryAmountText,
  deliveryFeeUnagreed,
  deliveryLine,
  type OrderDelivery,
} from "../orders/delivery.ts";
import { documentUnitPrice } from "../orders/document.ts";

/**
 * The building blocks every email is made of. An email is described once, as
 * blocks, and rendered twice: HTML and plain text. Pure: no sending, no
 * database.
 *
 * Email apps ignore most modern CSS, hence tables and inline styles. All text
 * is escaped here, in one place, so a template can't forget to.
 */

export type Inline = string | { bold: string } | { link: string; href: string };

export type Block =
  | { type: "text"; parts: Inline[] }
  | { type: "list"; items: Inline[][] }
  | { type: "order"; order: EmailOrder }
  | { type: "button"; label: string; href: string };

export type EmailContent = { subject: string; html: string; text: string };

/** What an email needs from an order. A Prisma `Order` fits as it is. */
export type EmailOrder = OrderDelivery & {
  id: string;
  orderNumber: string;
  subtotal: number;
  total: number;
  shippingAddress: { name: string; phone: string } | null;
  lineItems: {
    productName: string;
    variantName: string;
    quantity: number;
    price: number;
    subtotal: number;
    customization: string | null;
    customizationLabel: string | null;
    customizationFee: number | null;
  }[];
};

export type EmailShop = {
  name: string;
  color: string | null;
  whatsapp: string | null;
};

export const text = (...parts: Inline[]): Block => ({ type: "text", parts });
export const list = (...items: Inline[][]): Block => ({ type: "list", items });
export const button = (label: string, href: string): Block => ({ type: "button", label, href });
export const orderBlock = (order: EmailOrder): Block => ({ type: "order", order });

/** Subjects hold names people typed, and Resend rejects one with a line break. */
export function oneLine(value: string): string {
  return value.replace(/[\s\p{Cc}]+/gu, " ").trim();
}

/** "Total before delivery" while a delivery fee is still to be agreed. */
export function totalLabel(order: OrderDelivery): string {
  return deliveryFeeUnagreed(order) ? "Total before delivery" : "Total";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

type Message = {
  subject: string;
  /** The grey line an inbox shows after the subject. */
  preview: string;
  heading: string;
  blocks: Block[];
};

/** Emails from PrimeCart: to merchants, and to the owner. */
export function merchantFrame(message: Message): EmailContent {
  return render(message, {
    color: "#111111",
    name: "PrimeCart",
    logo: `${getSiteOrigin()}/logo.png`,
    footer: "Sent by PrimeCart. Reply to this email if you need help.",
  });
}

/**
 * Emails to a shop's buyer: the shop's name and colour. The name is always
 * text, because shop logos are usually WebP, which some email apps don't show.
 */
export function buyerFrame(message: Message, shop: EmailShop): EmailContent {
  return render(message, {
    color: safeBrandColor(shop.color),
    name: shop.name,
    logo: null,
    footer: `Sent by PrimeCart for ${shop.name}`,
  });
}

type Frame = { color: string; name: string; logo: string | null; footer: string };

const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
const TABLE = `role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"`;
const WRAP = "word-break:break-word;overflow-wrap:anywhere;";

function render(message: Message, frame: Frame): EmailContent {
  const onColor = onBrandColor(frame.color);
  const subject = oneLine(message.subject);
  const logo = frame.logo
    ? `<td width="40" style="padding-right:12px;"><img src="${escapeHtml(frame.logo)}" width="28" height="28" alt="" style="display:block;background:#ffffff;border-radius:6px;padding:2px;"></td>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(oneLine(message.preview))}</div>
<table ${TABLE} style="background:#f4f4f5;"><tr><td align="center" style="padding:16px 8px;">
<table ${TABLE} style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;${FONT}color:#111111;">
<tr><td style="background:${frame.color};color:${onColor};padding:16px 24px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${logo}<td style="${FONT}${WRAP}color:${onColor};font-size:18px;line-height:1.3;font-weight:600;">${escapeHtml(frame.name)}</td></tr></table>
</td></tr>
<tr><td style="${FONT}${WRAP}padding:28px 24px 12px;font-size:16px;line-height:1.55;color:#111111;">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:600;">${escapeHtml(message.heading)}</h1>
${message.blocks.map((block) => blockHtml(block, frame.color, onColor)).join("\n")}
</td></tr>
<tr><td style="${FONT}${WRAP}padding:16px 24px 24px;border-top:1px solid #e4e4e7;font-size:13px;line-height:1.5;color:#52525b;">${escapeHtml(frame.footer)}</td></tr>
</table>
</td></tr></table>
</body>
</html>`;

  const plain = [
    frame.name,
    message.heading,
    ...message.blocks.map(blockText),
    `--\n${frame.footer}`,
  ].join("\n\n");

  return { subject, html, text: plain };
}

// ---- HTML ------------------------------------------------------------------

function inlineHtml(part: Inline): string {
  if (typeof part === "string") return escapeHtml(part);
  if ("bold" in part) return `<strong>${escapeHtml(part.bold)}</strong>`;
  return `<a href="${escapeHtml(part.href)}" style="color:#111111;text-decoration:underline;">${escapeHtml(part.link)}</a>`;
}

function blockHtml(block: Block, color: string, onColor: string): string {
  switch (block.type) {
    case "text":
      return `<p style="margin:0 0 16px;">${block.parts.map(inlineHtml).join("")}</p>`;
    case "list":
      return `<ul style="margin:0 0 16px;padding-left:22px;">${block.items
        .map((item) => `<li style="margin:0 0 6px;">${item.map(inlineHtml).join("")}</li>`)
        .join("")}</ul>`;
    case "button":
      return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px;"><tr><td style="background:${color};border-radius:8px;"><a href="${escapeHtml(block.href)}" style="${FONT}display:inline-block;padding:13px 24px;font-size:16px;font-weight:600;color:${onColor};text-decoration:none;border-radius:8px;">${escapeHtml(block.label)}</a></td></tr></table>`;
    case "order":
      return orderHtml(block.order);
  }
}

function orderHtml(order: EmailOrder): string {
  const { items, amounts } = orderRows(order);
  const cell = `${FONT}font-size:16px;line-height:1.45;color:#111111;vertical-align:top;`;
  const right = `${cell}text-align:right;white-space:nowrap;padding-left:16px;`;

  const itemRows = items
    .map(
      (item) =>
        `<tr><td style="${cell}${WRAP}padding-top:12px;padding-bottom:12px;border-bottom:1px solid #e4e4e7;">${escapeHtml(item.title)}${item.details
          .map((line) => `<br><span style="font-size:14px;color:#52525b;">${escapeHtml(line)}</span>`)
          .join("")}</td><td style="${right}padding-top:12px;padding-bottom:12px;border-bottom:1px solid #e4e4e7;">${escapeHtml(item.amount)}</td></tr>`
    )
    .join("");
  const amountRows = amounts
    .map((row, index) => {
      const last = index === amounts.length - 1;
      const extra = `padding-top:${index === 0 ? 12 : 4}px;${last ? "font-weight:700;" : ""}`;
      return `<tr><td style="${cell}${WRAP}${extra}">${escapeHtml(row.label)}</td><td style="${right}${extra}">${escapeHtml(row.amount)}</td></tr>`;
    })
    .join("");

  return `<table ${TABLE} style="margin:0 0 20px;border-top:1px solid #e4e4e7;">${itemRows}${amountRows}</table>`;
}

// ---- Plain text ----------------------------------------------------------------

function inlineText(part: Inline): string {
  if (typeof part === "string") return part;
  if ("bold" in part) return part.bold;
  return `${part.link}: ${part.href}`;
}

function blockText(block: Block): string {
  switch (block.type) {
    case "text":
      return block.parts.map(inlineText).join("");
    case "list":
      return block.items.map((item) => `- ${item.map(inlineText).join("")}`).join("\n");
    case "button":
      return `${block.label}: ${block.href}`;
    case "order": {
      const { items, amounts } = orderRows(block.order);
      return [
        ...items.map((item) =>
          [`- ${item.title}: ${item.amount}`, ...item.details.map((line) => `  ${line}`)].join("\n")
        ),
        "",
        ...amounts.map((row) => `${row.label}: ${row.amount}`),
      ].join("\n");
    }
  }
}

// ---- The order's items and amounts, shared by both ---------------------------------

/** Prints the saved amounts. Nothing is worked out again here. */
function orderRows(order: EmailOrder) {
  const items = order.lineItems.map((item) => ({
    title: `${item.productName} (${item.variantName})`,
    details: [
      item.quantity > 1
        ? `${item.quantity} × ${formatGhs(documentUnitPrice(item))}`
        : "Quantity: 1",
      ...(item.customization
        ? [`${item.customizationLabel ?? "Personalisation"}: “${item.customization}”`]
        : []),
    ],
    amount: formatGhs(item.subtotal),
  }));

  const delivery = deliveryLine(order);
  const amounts = [
    { label: "Items subtotal", amount: formatGhs(order.subtotal) },
    ...(delivery
      ? [{ label: delivery.label, amount: deliveryAmountText(delivery.amount, formatGhs) }]
      : []),
    { label: totalLabel(order), amount: formatGhs(order.total) },
  ];

  return { items, amounts };
}
