import assert from "node:assert/strict";
import { test } from "node:test";

import { paymentCovers } from "./payment-amount.ts";

test("accepts the exact amount, as a number or a string", () => {
  assert.equal(paymentCovers({ amount: 2500, currency: "GHS" }, 2500), true);
  assert.equal(paymentCovers({ amount: "2500", currency: "GHS" }, 2500), true);
});

test("accepts a payment with Paystack's fee added on top", () => {
  assert.equal(paymentCovers({ amount: 2550, currency: "GHS" }, 2500), true);
});

test("refuses a payment that is short, even by one pesewa", () => {
  assert.equal(paymentCovers({ amount: 2499, currency: "GHS" }, 2500), false);
});

test("refuses another currency", () => {
  assert.equal(paymentCovers({ amount: 2500, currency: "NGN" }, 2500), false);
});

test("refuses a missing or unreadable amount", () => {
  assert.equal(paymentCovers({ currency: "GHS" }, 2500), false);
  assert.equal(paymentCovers({ amount: null, currency: "GHS" }, 2500), false);
  assert.equal(paymentCovers({ amount: "abc", currency: "GHS" }, 2500), false);
});
