# Build plan: receipts, invoices and emails

**Status:** ready to build. Written 22 December 2026, updated 23 December.
**Dates:** part 1 by Sunday 27 December. Part 2 on Monday 28 and Tuesday 29 December.
**Checked against:** `main` at `57d9278` (3 Dec 2026). If the code is ahead, check file paths and names before editing.

## Before you start

- Follow `CLAUDE.md` and `AGENTS.md`. Log this work in `docs/TASKS.md` the way earlier phases are logged.
- Build part 1 first and stop for the owner's review before part 2. The buyer's "View receipt" email button needs the part 1 page.
- Every new schema field is optional. Use `npm run db:push` on dev, never raw `npx prisma db push`.
- Don't push to production, run anything against the production database, or send email to real merchants or buyers. The owner does those steps.
- Items that need a real phone, a real inbox, paper or production settings are for the owner. List them at the end instead of ticking them.

---

## 1. Receipts and invoices

### What gets built

One page per order, with the merchant's logo and colour. It is an **invoice** while the order is unpaid and becomes a **receipt** once it's paid, at the same link. The merchant can send it on WhatsApp, or print it and put it in the package.

There is no PDF library: the browser's print screen already saves PDFs. There is no separate dashboard page either. Merchant and buyer open the same link.

### Decisions built into this plan

| Topic | Decision |
| --- | --- |
| Number | Use the existing order number. No second numbering system. |
| Which title | `UNPAID` → Invoice. `PAID` → Receipt. Cancelled, expired, refunded or partially paid → no document, including an expired order that was paid late and needs review. |
| Tax | Titled "Invoice" or "Receipt", never "Tax invoice". No VAT line. Footer: "This is not a VAT invoice." VAT-registered merchants still issue theirs through GRA's system. The registration threshold for goods is GHS 750,000 a year. |
| Payment details | One optional text box in settings, for example "MTN MoMo 024 400 0000, Ama Mensah". Shown only on unpaid orders that aren't paying through Paystack. |
| Paystack orders | The invoice links to the order page's Pay now button and never shows MoMo details, so nobody pays twice. |
| Privacy | Same access as today's order page: anyone with the link can open it. Never show cost price, profit or PrimeCart's fee. |

### Friday 25 or earlier: data

- [x] `prisma/schema.prisma`, both optional, no backfill:
  - `MerchantStorefront.paymentDetails String?`
  - `Order.paidAt DateTime?` There is no paid date today, and `updatedAt` changes with every edit, so a receipt can't show when payment was made without this.
- [x] Set `paidAt: new Date()` in **all seven places** an order becomes paid:
  - `src/app/api/webhooks/paystack/route.ts`: `settleFromPending`, both writes in `settleFromExpired`, and the final write in `confirmPaidOrder`
  - `src/app/(app)/dashboard/orders/actions.ts`: both writes in `markOrderPaid`, and `createManualOrder` when `markPaid` is ticked
- [x] Older paid orders have no `paidAt`. Show "Paid" without a date. Never guess one.
- [ ] `npm run db:push` on dev. Never raw `npx prisma db push`: it drops the storefront indexes.

### Saturday 26: the page

- [x] `src/lib/orders/document.ts`, pure, with tests:
  - `documentKind(order)` returns `"INVOICE"`, `"RECEIPT"` or `null`, using the table above
  - `showPaymentDetails(order)` is true only for an invoice where `paymentMethod !== "PAYSTACK"`
- [x] `src/app/store/[subdomain]/orders/[orderId]/invoice/page.tsx`. Look the order up by `merchantId` and `id`, as the order page does. Call `notFound()` when `documentKind` is null.
- [x] Contents, top to bottom:
  1. Logo (or shop name), WhatsApp number, "Invoice" or "Receipt"
  2. Order number, order date, and paid date and method on a receipt
  3. Buyer's name, phone and address, or pickup. Manual orders may only have a `customer`, so include it in the query and fall back to it, as the dashboard does.
  4. Items: name, variant, custom text, quantity, unit price, line total. Unit price is `price + (customizationFee ?? 0)`, so it matches the line total.
  5. Subtotal, delivery (reuse `deliveryLine` and `deliveryAmountText`), total
  6. "Amount due" with payment details, or "Paid"
  7. Returns policy link if set, then the VAT line and "Made with PrimeCart"
- [x] If the delivery fee isn't agreed (`deliveryFeeUnagreed`), label the total "Total before delivery".
- [x] A Print button, which is a small client component calling `window.print()`.
- [x] Print styles: `print:hidden` on the store header, closed-shop banner, footer and Print button. Black text on white, readable on A4 and A5, and no item row split across pages.
- [x] Set the page to `noindex`.

The proxy already lets `/orders/...` through for lapsed shops, so buyers keep their receipts.

### Saturday 26: settings and buttons

- [x] Settings card "How buyers pay you": copy the returns policy pattern (`cleanReturnsPolicy`, `updateReturnsPolicy`, `updateStorefrontReturnsPolicy`, `ReturnsPolicyForm`). Limit 300 characters. Plain text only.
- [x] Add `paymentDetails` to `StorefrontMerchant` in `src/lib/merchant/lookup.ts`. Don't pass it to any client component or add it to `api/checkout-settings`.
- [x] Read `paymentDetails` fresh from the database on the invoice page. The shared lookup can be five minutes old, and an old MoMo number sends money to the wrong place.
- [x] Dashboard order page: "View invoice" or "View receipt", and "Send on WhatsApp" when there's a phone number, using `waMeLink`:
  - Invoice: "Hi [name], here's your invoice for order [number] from [shop]: [link]"
  - Receipt: "Hi [name], thanks for your payment. Here's your receipt for order [number] from [shop]: [link]"
- [x] `OrderActions` returns nothing when no action is left, such as on a delivered order. Put the new buttons outside it, so receipts are always reachable.
- [x] Storefront order page: the same "View invoice" or "View receipt" link.

### Sunday 27: test and ship

Ticked items were checked on 23 December in the running app, against a throwaway local database. The rest need the dev deployment, a phone or paper.

- [ ] Unpaid storefront order with checkout off: invoice with payment details
- [ ] Mark it paid by MoMo: the same link is now a receipt with date and method, and no payment details
- [x] Unpaid Paystack order: Pay now link, no MoMo details
- [ ] Paid Paystack test order: receipt has a paid date
- [ ] Manual order with no address, and one ticked paid at creation
- [x] Custom text with a surcharge: unit price × quantity equals the line total
- [x] Delivery with a fee, free, pickup, and still to be agreed
- [ ] Cancelled, expired and refunded orders: page not found, no buttons
- [x] Older paid order without `paidAt`: no date, no error
- [x] One shop's order opened on another shop's address: page not found
- [x] Page source contains no `costPrice` or `platformFee`
- [ ] Open the link from inside WhatsApp on a real Android phone and an iPhone. If Print does nothing there, add "Open in your browser to print or save."
- [ ] Print one on paper, with a long product name and 10 items
- [x] `npm test`, `npm run lint` and `npx tsc --noEmit` are clean
- [ ] Deploy to production, check one real order

### If the weekend runs short

Cut in this order: the storefront order page link, then A5 polish. **Don't cut** `paidAt`, the fresh read of payment details, or the test for Paystack orders.

### Not in this build

Attaching invoices to emails (part 2 adds a link to the receipt instead), PDF files, VAT calculation, part payments, credit notes, separate packing slips, custom templates.

## 2. Emails

Reviewed 22 December by rendering every template with sample data. Not yet checked in real inboxes.

### What's there now

There are 13 templates plus a plain error alert to you. All 13 share one frame (black "PrimeCart" bar, heading, text, button), escape names properly, and retry if sending fails. They are tidy and readable. The problems are missing information and missing emails.

| Email | Goes to | Verdict |
| --- | --- | --- |
| New order, paid | Merchant | **Fix:** doesn't list what was bought or the buyer's number |
| New order, unpaid | Merchant | **Fix:** doesn't list what was bought. WhatsApp button is good |
| Order received (checkout off) | Buyer | **Fix:** looks like it's from PrimeCart, not the shop |
| Payment reminder | Buyer | **Fix:** same, and doesn't list the items |
| Payment needs review | Merchant | **Reword:** "its reservation had already expired" means nothing to a seller |
| Low stock | Merchant | **Reword:** "threshold: 5" |
| Trial ends in 3 days / tomorrow | Merchant | Good. Add the price |
| Plan ends in 7 days / tomorrow | Merchant | Good. Add the price |
| Plan expired, shop closing | Merchant | **Shorten:** the key dates are buried in a long paragraph |
| Dormant shops, error alert | You | Fine. Leave them |

**Missing**

| Email | Why it matters |
| --- | --- |
| Subscription payment needs checking → you | When a merchant's subscription payment doesn't match, the code marks it `REVIEW` and gives them no time. It only writes to the server log, so nobody is told. |
| Payment received → buyer | After paying online, the buyer gets Paystack's receipt but nothing from the shop with the items and order link. |
| Subscription payment received → merchant | They pay and PrimeCart never confirms it or says how long they're covered. |
| Welcome → merchant | Nothing after sign-up to bring them back to add products. |

**Totals checked 23 December: the sums are right, the layout is confusing.** In the preview, 240 is the line total for 2 Custom Tees, not an order total. The order is 240 + 90 (Plain Tee) + 30 (delivery) = 360, and every order email says 360. The code adds items and delivery when the order is saved, and the emails print that saved total. The merchant emails cause the confusion: they show 360 and 30 without the item prices or whether delivery is included.

### Decisions built into this plan

- **Buyer emails belong to the shop.** Shop name at the top in the shop's colour, small "Sent by PrimeCart for [shop]" at the bottom. Sender name: "[Shop] via PrimeCart", from the same verified address.
- **Merchant emails belong to PrimeCart.** Same frame as now, with the logo.
- **Don't use the merchant's sign-up email as the reply address.** It would show their private email to every buyer. Buyer emails say "Please don't reply. Message [shop] on WhatsApp" when the shop has a number. Merchant emails reply to `SUPPORT_EMAIL`.
- **No shipped or delivered emails yet.** Sellers handle that on WhatsApp, and every extra email uses the daily limit.
- **No email library.** Fifteen or so short emails don't need one.

### Monday 28: frame and missing pieces

- [x] Split building from sending: `src/lib/notifications/templates.ts` returns `{ subject, html, text }` for each email, with no sending or database code. `events.ts` keeps the sending.
- [x] Two frames, `merchantFrame` and `buyerFrame`: full HTML document, 600px maximum width, table-based layout with inline styles, 16px text, hidden preview line, footer. Use `brand.ts` to pick readable text on the shop's colour.
- [x] Always show the shop name as text. Shop logos are usually WebP, which some email apps don't show, so don't rely on the logo.
- [x] One main button per email. A second action is a text link below it. Add a plain-text version of every email.
- [x] `resend.ts`: accept `text`, `replyTo` and `fromName`. Add the same three optional fields to `QueuedEmail` and use them on retry, or a retried email loses its sender name and reply address. Strip quotes, angle brackets and line breaks from the shop name before using it as a sender.
- [x] One shared items block: quantity, name, variant, custom text, line total, then delivery and total. Use it in both new-order emails, the order received email, the reminder and the new payment received email.
- [x] Lay the amounts out so anyone can add them up: amounts lined up on the right, unit price shown when the quantity is more than 1 ("2 × GH₵120.00"), then **Items subtotal**, **Delivery**, **Total**. For the preview order that reads 330, 30, 360. Use the saved `order.subtotal` and `order.total`; don't recalculate them in the email.
- [x] When the delivery fee isn't agreed yet (`deliveryFeeUnagreed`), say "Total before delivery" in every order email. Today the buyer's email says only "Total", and the merchant's shows the bare amount.
- [x] Paid new-order email: add the buyer's WhatsApp number and a link to message them.
- [x] **New: subscription payment needs checking.** Send it to `ADMIN_NOTIFICATION_EMAIL` from `markReview` in `src/lib/billing/subscription.ts`, only when the update changed a row, with the reference and reason.
- [x] **New: payment received, to the buyer.** Send it from `settleFromPending` and the success path of `settleFromExpired` in the Paystack webhook, after the claim succeeds. Include the items, total and a "View receipt" button to the part 1 page. Skip it if the order has no email.
- [x] **New: subscription payment received.** Amount, plan and "Your plan now runs until [date]". Send it only from the run that marks the payment `SUCCESS`, because the webhook and the billing page can both reach that code.
- [x] **New: welcome.** Sent once, when onboarding finishes. Shop link, then one button: "Add your first product".

### Tuesday 29: wording and testing

Write for a busy seller on a phone: what happened, then what to do. Use short sentences and no system words.

| Email | New wording |
| --- | --- |
| New order, unpaid | Subject: "New order from Ama: GH₵360.00, not paid yet". Heading: "You have a new order" |
| New order, paid | Subject: "New order from Ama: GH₵360.00, paid". Heading: "You have a new paid order" |
| Payment needs review, sold out | "Ama paid for order PC-…, but the payment came in late and the items have since sold out. Send the items if you still have them, or refund Ama." |
| Payment needs review, paid twice | "Order PC-… has been paid twice. Check your payouts and refund the extra payment." |
| Low stock | Subject: "Only 3 left: Custom Tee (Black / L)". Text: "You asked us to tell you when it reaches 5." Handle 0 as "Sold out" |
| Plan expired | "Your plan ended on 25 Dec. Your shop is still open, but not for long." Then a list: "1 Jan: your shop stops taking new orders" and "4 Jan: your shop page goes offline". Then: "You can still handle existing orders." |

- [x] The low-stock number has a default of 5, so say "You asked us" only if the merchant changed it. Otherwise: "We alert you when it reaches 5."
- [x] Reminder emails: show the price that merchant will pay, using `pricePesewas`, so a merchant with a discount sees their own price, not the list price.
- [x] A dev-only script that writes every template to one HTML page, using sample data: long shop name, `<script>` in a name, 10 items, custom text, delivery not agreed, pickup.
- [x] Test the amounts: in every order email, line totals add up to the subtotal, and subtotal plus delivery equals the total. Cover a delivery fee, free delivery, pickup, delivery not agreed, and custom text with a surcharge.
- [x] Tests: every template has a subject, HTML and text; names are escaped in the HTML; no `costPrice` or `platformFee` anywhere.
- [ ] Send every template to a real inbox. Check Gmail on Android, Gmail on the web, and Mail on iPhone, in light and dark mode. Tap every button.
- [ ] Place one checkout-off order and one Paystack test order on dev. Each email arrives once, including after the webhook is sent again.
- [ ] Check they don't land in spam. Confirm SPF, DKIM and DMARC are set for `primecart.app` (in `docs/PRODUCTION_DEPLOY.md`).
- [ ] Confirm `ADMIN_NOTIFICATION_EMAIL`, `SUPPORT_EMAIL` and `NOTIFICATIONS_FROM_EMAIL` are set in production.
- [x] Update `docs/NOTIFICATIONS.md`, which still says buyers get no emails.

### Sending limit

Each order sends two emails, sometimes three or four with a reminder or low-stock alert. **The free limit of 100 a day is roughly 25 to 50 orders across all shops together.** Failed emails retry for under a day and are then dropped. Move to Resend Pro ($20 a month) when you pass 50 emails on a normal day, and check the count weekly.

### If time runs short

Must be done before the first new merchant: items in new-order emails, shop name on buyer emails, the payment-needs-checking alert to you, and the reworded messages. The welcome and subscription received emails can follow within the week.
