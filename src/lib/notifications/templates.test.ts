import assert from "node:assert/strict";
import { test } from "node:test";

import { ORDERS, OTHER_SAMPLES, allSamples, orderSamples } from "./samples.ts";
import { senderAddress } from "./sender.ts";
import { lowStockEmail, newOrderEmail, orderReceivedEmail } from "./templates.ts";

const SHOP = { name: "Aura", color: "#7c3aed", whatsapp: null };
const pesewas = (value: string) => Math.round(Number(value.replace(/[^\d.]/g, "")) * 100);

test("every email has a one-line subject, HTML and text", () => {
  for (const { name, email } of allSamples()) {
    assert.ok(email.subject.length > 0, name);
    assert.doesNotMatch(email.subject, /[\r\n]/, name);
    assert.match(email.html, /^<!DOCTYPE html>/, name);
    assert.ok(email.text.length > 40, name);
    assert.doesNotMatch(email.html + email.text, /undefined|\[object|NaN|Invalid Date/, name);
    // One main button, except the owner's two, which are for reading.
    const buttons = email.html.match(/padding:13px 24px/g)?.length ?? 0;
    assert.ok(buttons <= 1, name);
    // Gmail cuts off anything over 102 KB.
    assert.ok(email.html.length < 90_000, name);
  }
});

test("names are escaped, and a bad shop colour never reaches the HTML", () => {
  for (const { name, email } of orderSamples("hostile names")) {
    assert.doesNotMatch(email.html, /<script|<img src=x|<i>|<b>/, name);
    assert.match(email.html, /&lt;script&gt;/, name);
    assert.doesNotMatch(email.html, /red;\}/, name);
  }
});

test("cost price and PrimeCart's fee never appear", () => {
  for (const { name, email } of allSamples()) {
    assert.doesNotMatch(email.html + email.text, /7,?654\.32|6,?543\.21|costPrice|platformFee/, name);
  }
});

test("the amounts in every order email add up", () => {
  for (const orderName of Object.keys(ORDERS)) {
    for (const { name, email } of orderSamples(orderName)) {
      const lines = email.text.split("\n");
      const at = lines.findIndex((line) => line.startsWith("Items subtotal: "));
      const items = lines.slice(0, at).filter((line) => /^- .*: GH₵[\d,.]+$/.test(line));
      assert.equal(items.length, ORDERS[orderName].lineItems.length, name);

      const amountOf = (line: string) => pesewas(line.slice(line.lastIndexOf(": ") + 2));
      const subtotal = amountOf(lines[at]);
      assert.equal(items.reduce((sum, line) => sum + amountOf(line), 0), subtotal, name);

      const totalLine = lines.find((line) => /^Total( before delivery)?: /.test(line))!;
      const deliveryRow = lines[at + 1] === totalLine ? null : lines[at + 1];
      const delivery = deliveryRow && /GH₵/.test(deliveryRow) ? amountOf(deliveryRow) : 0;
      assert.equal(subtotal + delivery, amountOf(totalLine), name);

      // Unit price times quantity is the line total too.
      for (const line of email.text.matchAll(/: GH₵([\d,.]+)\n {2}(\d+) × GH₵([\d,.]+)/g)) {
        assert.equal(Number(line[2]) * pesewas(line[3]), pesewas(line[1]), name);
      }
      // The HTML shows the same figures.
      const amounts = [...email.text.matchAll(/GH₵[\d,.]*\d/g)].map((match) => match[0]);
      for (const amount of amounts) assert.ok(email.html.includes(amount), `${name}: ${amount}`);
    }
  }
});

test("the plan's preview order reads 330, 30, 360", () => {
  const { text } = newOrderEmail({ order: ORDERS["delivery fee"], shopName: "Aura", paid: false });
  assert.match(text, /Items subtotal: GH₵330\.00\nDelivery: Accra: GH₵30\.00\nTotal: GH₵360\.00/);
  assert.match(text, /2 × GH₵120\.00/);
});

test("every order email says when delivery isn't in the total", () => {
  for (const { name, email } of orderSamples("delivery not agreed")) {
    assert.match(email.text, /Total before delivery: /, name);
    assert.match(email.text, /Delivery: To be agreed/, name);
  }
  for (const { name, email } of orderSamples("delivery fee")) {
    assert.doesNotMatch(email.text, /before delivery/, name);
  }
});

test("new order subjects say who, how much and whether it's paid", () => {
  const params = { order: ORDERS["delivery fee"], shopName: "Aura" };
  assert.equal(newOrderEmail({ ...params, paid: false }).subject, "New order from Ama Mensah: GH₵360.00, not paid yet");
  assert.equal(newOrderEmail({ ...params, paid: true }).subject, "New order from Ama Mensah: GH₵360.00, paid");
  assert.match(newOrderEmail({ ...params, paid: true }).html, /https:\/\/wa\.me\/233244000000/);
});

test("buyer emails are the shop's, with WhatsApp only when it has a number", () => {
  const params = { order: ORDERS.pickup, orderUrl: "https://a.primecart.app/orders/1" };
  const without = orderReceivedEmail({ ...params, shop: SHOP });
  assert.match(without.text, /^Aura\n/);
  assert.match(without.text, /Sent by PrimeCart for Aura$/);
  assert.match(without.text, /Please don’t reply/);
  assert.doesNotMatch(without.html, /wa\.me/);
  assert.match(orderReceivedEmail({ ...params, shop: { ...SHOP, whatsapp: "0244000000" } }).html, /wa\.me\/233244000000/);
});

test("low stock: sold out, and who chose the number", () => {
  const base = { productId: "1", productName: "Tee", variantName: "L" };
  assert.equal(lowStockEmail({ ...base, stock: 3, lowStockThreshold: 5 }).subject, "Only 3 left: Tee (L)");
  assert.match(lowStockEmail({ ...base, stock: 3, lowStockThreshold: 5 }).text, /We alert you when it reaches 5/);
  assert.match(lowStockEmail({ ...base, stock: 3, lowStockThreshold: 4 }).text, /You asked us to tell you when it reaches 4/);
  assert.equal(lowStockEmail({ ...base, stock: 0, lowStockThreshold: 5 }).subject, "Sold out: Tee (L)");
});

test("plan emails show the merchant's own price and the right dates", () => {
  const find = (name: string) => OTHER_SAMPLES.find((sample) => sample.name === name)!.email.text;
  assert.match(find("Trial ends tomorrow, founding price"), /GH₵44\.50 a month/);
  assert.match(find("Plan ends in 7 days"), /GH₵267\.00 for 3 months/);
  assert.match(find("Plan ended"), /Your plan ended on 25 Dec\./);
  assert.match(find("Plan ended"), /- 1 Jan: your shop stops taking new orders\n- 4 Jan: your shop page goes offline/);
  assert.match(find("Trial ended"), /Your free trial ended on 25 Dec\./);
});

test("the sender keeps our address whatever the shop is called", () => {
  const ours = "PrimeCart <noreply@primecart.app>";
  assert.equal(senderAddress(ours), '"PrimeCart" <noreply@primecart.app>');
  assert.equal(senderAddress("noreply@primecart.app"), '"PrimeCart" <noreply@primecart.app>');
  assert.equal(senderAddress(ours, "Aura via PrimeCart"), '"Aura via PrimeCart" <noreply@primecart.app>');
  assert.equal(
    senderAddress(ours, 'A" <evil@x.com>\r\nBcc: y@x.com via PrimeCart'),
    '"A evil@x.com Bcc: y@x.com via PrimeCart" <noreply@primecart.app>'
  );
  assert.equal(senderAddress(ours, '"<>'), '"PrimeCart" <noreply@primecart.app>');
});
