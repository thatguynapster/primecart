import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { OrderStatus, PaymentStatus } from "@prisma/client";

import {
  documentKind,
  documentUnitPrice,
  documentWhatsappMessage,
  showPaymentDetails,
} from "./document.ts";

const OPEN: OrderStatus[] = ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"];
const CLOSED: OrderStatus[] = ["CANCELLED", "EXPIRED"];
const PAYMENT: PaymentStatus[] = ["UNPAID", "PAID", "PARTIALLY_PAID", "REFUNDED"];

describe("documentKind", () => {
  it("is an invoice while unpaid and a receipt once paid, at every open status", () => {
    for (const status of OPEN) {
      assert.equal(documentKind({ status, paymentStatus: "UNPAID" }), "INVOICE");
      assert.equal(documentKind({ status, paymentStatus: "PAID" }), "RECEIPT");
    }
  });

  it("is nothing for a refunded or partly paid order", () => {
    for (const status of OPEN) {
      assert.equal(documentKind({ status, paymentStatus: "REFUNDED" }), null);
      assert.equal(documentKind({ status, paymentStatus: "PARTIALLY_PAID" }), null);
    }
  });

  it("is nothing for a cancelled or expired order, even one that was paid", () => {
    for (const status of CLOSED) {
      for (const paymentStatus of PAYMENT) {
        assert.equal(documentKind({ status, paymentStatus }), null);
      }
    }
  });
});

describe("showPaymentDetails", () => {
  it("shows them on an unpaid order that isn't paying through Paystack", () => {
    assert.equal(
      showPaymentDetails({ status: "PENDING", paymentStatus: "UNPAID", paymentMethod: null }),
      true
    );
  });

  it("never shows them on a Paystack order", () => {
    for (const status of [...OPEN, ...CLOSED]) {
      for (const paymentStatus of PAYMENT) {
        assert.equal(
          showPaymentDetails({ status, paymentStatus, paymentMethod: "PAYSTACK" }),
          false
        );
      }
    }
  });

  it("hides them once the order is paid or closed", () => {
    assert.equal(
      showPaymentDetails({ status: "CONFIRMED", paymentStatus: "PAID", paymentMethod: "MOMO" }),
      false
    );
    assert.equal(
      showPaymentDetails({ status: "CANCELLED", paymentStatus: "UNPAID", paymentMethod: null }),
      false
    );
  });
});

describe("documentUnitPrice", () => {
  it("includes the customisation surcharge, without a floating point tail", () => {
    assert.equal(documentUnitPrice({ price: 100, customizationFee: 20 }), 120);
    assert.equal(documentUnitPrice({ price: 0.1, customizationFee: 0.2 }), 0.3);
  });

  it("is the plain price when there's no surcharge", () => {
    assert.equal(documentUnitPrice({ price: 90, customizationFee: null }), 90);
  });
});

describe("documentWhatsappMessage", () => {
  const params = {
    customerName: "Ama",
    orderNumber: "PC-1",
    storeName: "Finale",
    url: "https://finale.primecart.app/orders/1/invoice",
  };

  it("words the invoice and the receipt differently", () => {
    assert.equal(
      documentWhatsappMessage({ ...params, kind: "INVOICE" }),
      "Hi Ama, here's your invoice for order PC-1 from Finale: https://finale.primecart.app/orders/1/invoice"
    );
    assert.equal(
      documentWhatsappMessage({ ...params, kind: "RECEIPT" }),
      "Hi Ama, thanks for your payment. Here's your receipt for order PC-1 from Finale: https://finale.primecart.app/orders/1/invoice"
    );
  });
});
